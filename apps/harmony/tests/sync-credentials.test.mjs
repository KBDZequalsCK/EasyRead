import test from 'node:test';
import assert from 'node:assert/strict';
import { SyncPasswordVault } from '../entry/src/main/ets/model/SyncPasswordVault.ts';

const encode = (value) => Buffer.from(value, 'utf8').toString('base64');
const decode = (value) => {
  try {
    return Buffer.from(value, 'base64').toString('utf8');
  } catch {
    return '';
  }
};

class MockSecretBackend {
  secret = null;
  readFails = false;
  writeFails = false;
  removeFails = false;
  reads = 0;
  writes = 0;
  removes = 0;

  readSecret() {
    this.reads += 1;
    if (this.readFails) throw new Error('asset unavailable');
    return this.secret;
  }

  writeSecret(value) {
    this.writes += 1;
    if (this.writeFails) throw new Error('asset write failed');
    this.secret = value;
  }

  removeSecret() {
    this.removes += 1;
    if (this.removeFails) throw new Error('asset remove failed');
    this.secret = null;
  }
}

test('legacy Base64 password migrates to Asset Store once and leaves no Base64 in file', () => {
  const backend = new MockSecretBackend();
  const vault = new SyncPasswordVault(backend);
  const legacy = encode('坚果密码🔐');

  const first = vault.load(legacy, decode, encode);
  assert.equal(first.password, '坚果密码🔐');
  assert.equal(first.rewriteFile, true);
  assert.equal(first.base64ForFile, '');
  assert.equal(backend.secret, '坚果密码🔐');
  assert.equal(backend.writes, 1);
  // Simulated sync.json rewrite stores the empty placeholder.
  const filePasswordAfterFirst = first.base64ForFile;

  const second = vault.load(filePasswordAfterFirst, decode, encode);
  assert.equal(second.password, '坚果密码🔐');
  assert.equal(second.rewriteFile, false);
  assert.equal(second.base64ForFile, '');
  assert.equal(backend.writes, 1, 'second load must not re-run migration');

  // Asset Store is authoritative over a stale leftover file field.
  backend.secret = 'asset-newer';
  const third = vault.load(encode('stale-file'), decode, encode);
  assert.equal(third.password, 'asset-newer');
  assert.equal(third.rewriteFile, true);
});

test('saving with a healthy Asset Store never writes Base64 to sync.json and clear deletes the entry', () => {
  const backend = new MockSecretBackend();
  const vault = new SyncPasswordVault(backend);
  vault.load('', decode, encode);

  const saved = vault.store('app-password', encode);
  assert.equal(saved.base64ForFile, '');
  assert.equal(backend.secret, 'app-password');

  const cleared = vault.store('', encode);
  assert.equal(cleared.base64ForFile, '');
  assert.equal(backend.secret, null);
  assert.equal(backend.removes, 1);
});

test('Asset Store failures fall back consistently to memory and Base64 file storage', () => {
  const backend = new MockSecretBackend();
  const vault = new SyncPasswordVault(backend);
  vault.load('', decode, encode);
  backend.readFails = true;
  backend.writeFails = true;

  const saved = vault.store('fallback-pass', encode);
  assert.equal(saved.base64ForFile, encode('fallback-pass'));
  assert.equal(vault.usesAssetStore(), false);

  // Even if the file was later read again in this process, fallback returns the same secret.
  const loaded = vault.load(saved.base64ForFile, decode, encode);
  assert.equal(loaded.password, 'fallback-pass');
  assert.equal(loaded.base64ForFile, saved.base64ForFile);

  // Memory cache also bridges a missing file password during a temporary outage.
  const memoryOnly = vault.load('', decode, encode);
  assert.equal(memoryOnly.password, 'fallback-pass');
  assert.equal(memoryOnly.rewriteFile, true);

  // Once Asset Store recovers on save, Base64 is removed again.
  backend.readFails = false;
  backend.writeFails = false;
  const recovered = vault.store('fallback-pass', encode);
  assert.equal(recovered.base64ForFile, '');
  assert.equal(backend.secret, 'fallback-pass');
});

test('failed Asset Store delete after clear cannot resurrect the old secret in-process', () => {
  const backend = new MockSecretBackend();
  backend.secret = 'old-secret';
  const vault = new SyncPasswordVault(backend);
  vault.load('', decode, encode);

  backend.removeFails = true;
  vault.clear();
  const reloaded = vault.load('', decode, encode);
  assert.equal(reloaded.password, '');
});
