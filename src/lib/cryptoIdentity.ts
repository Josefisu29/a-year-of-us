export type PublicSigningIdentity = { algorithm: 'ECDSA-P256'; publicKey: JsonWebKey; fingerprint: string };
type StoredIdentity = { id: 'local-signing-identity-v1'; keyPair: CryptoKeyPair; publicIdentity: PublicSigningIdentity };
export type SignedPayload<T extends Record<string, unknown>> = T & { signature: string; signer: PublicSigningIdentity };

const DB_NAME = 'ayou-identity';
const STORE = 'keys';
const ID = 'local-signing-identity-v1';

function openIdentityDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window) || !crypto?.subtle) return reject(new Error('Secure browser cryptography is unavailable. Use a supported browser on HTTPS or localhost.'));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open the identity key store.'));
  });
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map(key => `${JSON.stringify(key)}:${stableStringify(object[key])}`).join(',')}}`;
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const normalised = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalised + '='.repeat((4 - normalised.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function fingerprint(publicKey: JsonWebKey): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stableStringify(publicKey)));
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 32).match(/.{1,4}/g)?.join('-') ?? '';
}

export async function getOrCreateSigningIdentity(): Promise<{ keyPair: CryptoKeyPair; publicIdentity: PublicSigningIdentity }> {
  const db = await openIdentityDb();
  try {
    const existing = await new Promise<StoredIdentity | undefined>((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(ID);
      request.onsuccess = () => resolve(request.result as StoredIdentity | undefined);
      request.onerror = () => reject(request.error);
    });
    if (existing?.keyPair?.privateKey && existing?.keyPair?.publicKey && existing?.publicIdentity) return { keyPair: existing.keyPair, publicIdentity: existing.publicIdentity };

    // Generate an exportable pair once, then re-import only the private key as
    // non-extractable before it is persisted. The public key remains shareable.
    const generated = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const publicJwk = await crypto.subtle.exportKey('jwk', generated.publicKey);
    const privateBytes = await crypto.subtle.exportKey('pkcs8', generated.privateKey);
    const privateKey = await crypto.subtle.importKey('pkcs8', privateBytes, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const keyPair: CryptoKeyPair = { publicKey: generated.publicKey, privateKey };
    const publicIdentity: PublicSigningIdentity = { algorithm: 'ECDSA-P256', publicKey: publicJwk, fingerprint: await fingerprint(publicJwk) };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ id: ID, keyPair, publicIdentity } satisfies StoredIdentity);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not persist the local signing key.'));
      tx.onabort = () => reject(tx.error || new Error('Saving the local signing key was interrupted.'));
    });
    return { keyPair, publicIdentity };
  } finally { db.close(); }
}

export async function signPayload<T extends Record<string, unknown>>(payload: T): Promise<SignedPayload<T>> {
  const { keyPair, publicIdentity } = await getOrCreateSigningIdentity();
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, new TextEncoder().encode(stableStringify(payload)));
  return { ...payload, signature: base64Url(new Uint8Array(signature)), signer: publicIdentity };
}

export async function verifySignedPayload(value: unknown): Promise<{ valid: boolean; fingerprint?: string; reason?: string }> {
  try {
    if (!value || typeof value !== 'object') return { valid: false, reason: 'The package is not an object.' };
    const item = value as Record<string, unknown>;
    const signer = item.signer as PublicSigningIdentity | undefined;
    if (typeof item.signature !== 'string' || !signer || signer.algorithm !== 'ECDSA-P256' || !signer.publicKey || typeof signer.fingerprint !== 'string') {
      return { valid: false, reason: 'The package does not contain a supported digital signature.' };
    }
    const computedFingerprint = await fingerprint(signer.publicKey);
    if (computedFingerprint !== signer.fingerprint) return { valid: false, reason: 'The public-key fingerprint does not match the invitation/package.' };
    const publicKey = await crypto.subtle.importKey('jwk', signer.publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
    const unsigned = { ...item };
    delete unsigned.signature;
    delete unsigned.signer;
    const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, fromBase64Url(item.signature), new TextEncoder().encode(stableStringify(unsigned)));
    return valid ? { valid: true, fingerprint: signer.fingerprint } : { valid: false, reason: 'The package signature is invalid or the content was changed.' };
  } catch {
    return { valid: false, reason: 'The package signature could not be verified in this browser.' };
  }
}

export async function getSigningFingerprint(): Promise<string> {
  return (await getOrCreateSigningIdentity()).publicIdentity.fingerprint;
}
