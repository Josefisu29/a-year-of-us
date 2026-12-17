const ITERATIONS = 310_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type EncryptedPackage = {
  format: 'a-year-of-us-encrypted-package';
  version: 1;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error('The encrypted backup contains malformed binary data.');
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  if (passphrase.length < 12) throw new Error('Use a backup passphrase of at least 12 characters.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptPackage(plainText: string, passphrase: string): Promise<EncryptedPackage> {
  if (!globalThis.crypto?.subtle) throw new Error('Secure encryption is unavailable. Use HTTPS or localhost in a supported browser.');
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, encoder.encode(plainText));
  return {
    format: 'a-year-of-us-encrypted-package', version: 1, algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256', iterations: ITERATIONS,
    salt: bytesToBase64(salt), iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    createdAt: new Date().toISOString(),
  };
}

export async function decryptPackage(value: unknown, passphrase: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Secure decryption is unavailable. Use HTTPS or localhost in a supported browser.');
  if (!value || typeof value !== 'object') throw new Error('This encrypted package is invalid.');
  const item = value as Partial<EncryptedPackage>;
  if (item.format !== 'a-year-of-us-encrypted-package' || item.version !== 1 || item.algorithm !== 'AES-256-GCM' || item.kdf !== 'PBKDF2-SHA256') {
    throw new Error('This encrypted package format is not supported.');
  }
  if (!Number.isInteger(item.iterations) || (item.iterations as number) < 100_000 || (item.iterations as number) > 1_000_000) throw new Error('The backup KDF settings are invalid.');
  if (typeof item.salt !== 'string' || typeof item.iv !== 'string' || typeof item.ciphertext !== 'string') throw new Error('The encrypted backup is missing required data.');
  if (item.salt.length > 64 || item.iv.length > 64 || item.ciphertext.length > 550_000_000) throw new Error('The encrypted backup exceeds the supported size.');
  const salt = base64ToBytes(item.salt);
  const iv = base64ToBytes(item.iv);
  const ciphertext = base64ToBytes(item.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) throw new Error('The encrypted backup data is incomplete.');
  const key = await deriveKey(passphrase, salt, item.iterations as number);
  try {
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, ciphertext);
    return decoder.decode(decrypted);
  } catch {
    throw new Error('The passphrase is incorrect or this backup has been changed or damaged.');
  }
}

export function isEncryptedPackage(value: unknown): value is EncryptedPackage {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return item.format === 'a-year-of-us-encrypted-package' && item.version === 1;
}
