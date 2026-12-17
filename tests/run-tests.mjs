import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let ts;
try { ts = require('typescript'); }
catch {
  const globalTs = '/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript/lib/typescript.js';
  if (!fs.existsSync(globalTs)) throw new Error('TypeScript is not installed. Run npm install before tests.');
  ts = require(globalTs);
}
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayou-tests-'));
let calendar;
let cryptoModule;
let storageModule;
let seedModule;
let identityModule;
let encrypted;

function compileModule(relativePath, outputName) {
  const sourcePath = path.join(root, relativePath);
  const source = fs.readFileSync(sourcePath, 'utf8');
  const result = ts.transpileModule(source, {
    fileName: sourcePath,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022, strict: true },
  });
  const errors = (result.diagnostics ?? []).filter(item => item.category === ts.DiagnosticCategory.Error);
  if (errors.length) throw new Error(errors.map(item => ts.flattenDiagnosticMessageText(item.messageText, '\n')).join('\n'));
  const outputPath = path.join(tempDir, outputName);
  fs.writeFileSync(outputPath, result.outputText);
  return outputPath;
}

before(async () => {
  if (!globalThis.crypto?.subtle || typeof btoa !== 'function' || typeof atob !== 'function') {
    throw new Error('Node Web Crypto and Base64 APIs are required to run encryption tests.');
  }
  const calendarPath = compileModule('src/lib/calendar.ts', 'calendar.mjs');
  const cryptoPath = compileModule('src/lib/backupCrypto.ts', 'backupCrypto.mjs');
  const storagePath = compileModule('src/lib/localStore.ts', 'localStore.mjs');
  const identityPath = compileModule('src/lib/cryptoIdentity.ts', 'cryptoIdentity.mjs');
  const seedPath = compileModule('src/data/seed.ts', 'seed.mjs');
  calendar = await import(pathToFileURL(calendarPath).href);
  cryptoModule = await import(pathToFileURL(cryptoPath).href);
  storageModule = await import(pathToFileURL(storagePath).href);
  identityModule = await import(pathToFileURL(identityPath).href);
  seedModule = await import(pathToFileURL(seedPath).href);
  encrypted = await cryptoModule.encryptPackage(JSON.stringify({ format: 'fixture', text: 'A Year of Us backup' }), 'correct horse battery staple');
});

test('valid local dates are parsed without UTC day shifts', () => {
  assert.equal(calendar.toLocalDateKey(calendar.parseLocalDate('2024-02-29')), '2024-02-29');
});

test('invalid dates are rejected rather than normalised', () => {
  assert.equal(calendar.parseLocalDate('2025-02-29'), null);
  assert.equal(calendar.parseLocalDate('2025-02-30'), null);
  assert.equal(calendar.parseLocalDate('25-02-2025'), null);
});

test('yearly recurrence handles leap-day anniversaries safely', () => {
  const next = calendar.nextRecurringDate('2024-02-29', 'yearly', new Date(2025, 0, 1, 12));
  assert.equal(calendar.toLocalDateKey(next), '2025-02-28');
});

test('monthly recurrence retains the original day anchor', () => {
  const february = calendar.nextRecurringDate('2025-01-31', 'monthly', new Date(2025, 1, 1, 12));
  const march = calendar.nextRecurringDate('2025-01-31', 'monthly', new Date(2025, 2, 1, 12));
  assert.equal(calendar.toLocalDateKey(february), '2025-02-28');
  assert.equal(calendar.toLocalDateKey(march), '2025-03-31');
});

test('weekly recurrence finds the next matching weekday', () => {
  const next = calendar.nextRecurringDate('2025-01-06', 'weekly', new Date(2025, 0, 22, 12));
  assert.equal(calendar.toLocalDateKey(next), '2025-01-27');
});

test('monthly event expansion does not drift after short months', () => {
  const rows = calendar.expandRecurringEvent(
    { id: 'anniversary', title: 'Monthly moment', date: '2025-01-31', type: 'Occasion', recurrence: 'monthly' },
    new Date(2025, 0, 1, 12), new Date(2025, 3, 30, 12),
  );
  assert.deepEqual(rows.map(row => row.date), ['2025-01-31', '2025-02-28', '2025-03-31', '2025-04-30']);
});

test('recurring event expansion respects the requested range', () => {
  const rows = calendar.expandRecurringEvent(
    { id: 'weekly', title: 'Weekly', date: '2025-01-06', type: 'Occasion', recurrence: 'weekly' },
    new Date(2025, 0, 20, 12), new Date(2025, 1, 2, 12),
  );
  assert.deepEqual(rows.map(row => row.date), ['2025-01-20', '2025-01-27']);
});

test('occursOnDate recognises a recurrence and rejects the wrong date', () => {
  assert.equal(calendar.occursOnDate('2024-02-29', 'yearly', new Date(2025, 1, 28, 12)), true);
  assert.equal(calendar.occursOnDate('2024-02-29', 'yearly', new Date(2025, 2, 1, 12)), false);
});

test('ICS export and import preserve punctuation and newlines', () => {
  const event = { id: 'event-1', title: 'Dinner, then stories; together', date: '2025-06-14', type: 'Celebration', description: 'First line\nSecond line; still here' };
  const parsed = calendar.parseIcs(calendar.createIcs([event], 'Family, friends'));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, event.title);
  assert.equal(parsed[0].date, event.date);
  assert.equal(parsed[0].description, event.description);
});

test('malformed ICS dates are ignored', () => {
  const text = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20250230\r\nSUMMARY:Invalid\r\nEND:VEVENT\r\nEND:VCALENDAR';
  assert.deepEqual(calendar.parseIcs(text), []);
});

test('encrypted backup package decrypts to the original data', async () => {
  const plain = await cryptoModule.decryptPackage(encrypted, 'correct horse battery staple');
  assert.deepEqual(JSON.parse(plain), { format: 'fixture', text: 'A Year of Us backup' });
});

test('encrypted backup rejects weak passphrases', async () => {
  await assert.rejects(() => cryptoModule.encryptPackage('data', 'short'), /at least 12 characters/);
});

test('encrypted backup rejects an incorrect passphrase', async () => {
  await assert.rejects(() => cryptoModule.decryptPackage(encrypted, 'incorrect passphrase'), /incorrect or this backup/);
});

test('encrypted backup rejects modified ciphertext', async () => {
  const changed = { ...encrypted, ciphertext: encrypted.ciphertext.slice(0, -4) + 'AAAA' };
  await assert.rejects(() => cryptoModule.decryptPackage(changed, 'correct horse battery staple'));
});

test('encrypted backup rejects out-of-range KDF settings', async () => {
  const changed = { ...encrypted, iterations: 10 };
  await assert.rejects(() => cryptoModule.decryptPackage(changed, 'correct horse battery staple'), /KDF settings/);
});

test('encrypted backup rejects malformed base64 fields', async () => {
  const changed = { ...encrypted, salt: 'not valid base64!' };
  await assert.rejects(() => cryptoModule.decryptPackage(changed, 'correct horse battery staple'), /malformed binary/);
});


test('v2 workspace migration adds new collections without changing existing records', () => {
  const legacy = {
    people: [{ id: 'person-1', name: 'A Person' }], experiences: [], memories: [], occasions: [],
    circles: [], letters: [], inbox: [], campaigns: [], templates: [], workspaceName: 'My Archive',
  };
  const migrated = storageModule.migrateWorkspace(legacy);
  assert.ok(migrated);
  assert.equal(migrated.people[0].id, 'person-1');
  assert.equal(migrated.workspaceName, 'My Archive');
  assert.deepEqual(migrated.albums, []);
  assert.deepEqual(migrated.folders, []);
  assert.deepEqual(migrated.mediaAssets, []);
  assert.deepEqual(migrated.celebrations, []);
  assert.deepEqual(migrated.journalEntries, []);
  assert.deepEqual(migrated.designs, []);
});

test('workspace migration rejects malformed legacy records instead of replacing them', () => {
  const malformed = { people: [], experiences: [], occasions: [], circles: [], letters: [], inbox: [], campaigns: [], templates: [] };
  assert.equal(storageModule.migrateWorkspace(malformed), null);
});

test('workspace migration normalises notification settings safely', () => {
  const legacy = {
    people: [], experiences: [], memories: [], occasions: [], circles: [], letters: [], inbox: [], campaigns: [], templates: [],
    notificationSettings: { enabled: true, time: '29:99', lastDelivered: ['bad'] },
  };
  const migrated = storageModule.migrateWorkspace(legacy);
  assert.ok(migrated);
  assert.equal(migrated.notificationSettings.enabled, true);
  assert.equal(migrated.notificationSettings.time, '09:00');
  assert.deepEqual(migrated.notificationSettings.lastDelivered, {});
});


test('workspace migration normalises incomplete celebration and memory records', () => {
  const legacy = {
    people: [], experiences: [], memories: [{ id: 'm1', title: 'Legacy memory' }], occasions: [],
    circles: [], letters: [], inbox: [], campaigns: [], templates: [],
    celebrations: [{ id: 'c1', title: 'Family day', guests: null, guestbook: null }],
  };
  const migrated = storageModule.migrateWorkspace(legacy);
  assert.ok(migrated);
  assert.deepEqual(migrated.memories[0].people, []);
  assert.deepEqual(migrated.memories[0].mediaIds, []);
  assert.deepEqual(migrated.celebrations[0].guests, []);
  assert.deepEqual(migrated.celebrations[0].guestbook, []);
});


test('signed Circle payload verifies against its included public-key fingerprint', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const stable = value => value === null || typeof value !== 'object'
    ? JSON.stringify(value) ?? 'null'
    : Array.isArray(value) ? `[${value.map(stable).join(',')}]`
      : `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stable(publicKey)));
  const fingerprint = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 32).match(/.{1,4}/g).join('-');
  const payload = { format: 'a-year-of-us-circle-contribution', version: 1, title: 'A family memory', message: 'A signed contribution.' };
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(stable(payload)));
  const signatureBase64Url = btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const signed = { ...payload, signature: signatureBase64Url, signer: { algorithm: 'ECDSA-P256', publicKey, fingerprint } };
  const result = await identityModule.verifySignedPayload(signed);
  assert.equal(result.valid, true);
  assert.equal(result.fingerprint, fingerprint);
});

test('signed Circle payload rejects changed content', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const stable = value => value === null || typeof value !== 'object'
    ? JSON.stringify(value) ?? 'null'
    : Array.isArray(value) ? `[${value.map(stable).join(',')}]`
      : `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stable(publicKey)));
  const fingerprint = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 32).match(/.{1,4}/g).join('-');
  const payload = { format: 'a-year-of-us-circle-contribution', version: 1, message: 'Original message' };
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(stable(payload)));
  const signatureBase64Url = btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const signed = { ...payload, signature: signatureBase64Url, signer: { algorithm: 'ECDSA-P256', publicKey, fingerprint } };
  const result = await identityModule.verifySignedPayload({ ...signed, message: 'Tampered message' });
  assert.equal(result.valid, false);
});


test('new workspace starts empty and does not inject demo records', () => {
  const workspace = seedModule.createEmptyWorkspace();
  for (const collection of ['people', 'experiences', 'memories', 'occasions', 'circles', 'letters', 'inbox', 'campaigns', 'templates', 'sharedSpaces', 'albums', 'folders', 'mediaAssets', 'celebrations', 'journalEntries', 'designs']) {
    assert.deepEqual(workspace[collection], [], `${collection} should start empty`);
  }
  assert.equal(workspace.demoMode, false);
});
