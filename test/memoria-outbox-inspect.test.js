import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createReadonlyMcp } from '../base/memoria/mcp-readonly.mjs';
import { inspectOutbox } from '../base/memoria/outbox.mjs';
import { inspectConfiguration } from '../base/memoria/provider.mjs';
import { writeLocalTrust, trustTuple } from '../base/memoria/trust.mjs';
import { RUNTIME_PINS } from '../base/memoria/runtime.mjs';

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-outbox-inspect-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'project');
  const stateRoot = path.join(dir, 'state');
  await fs.mkdir(path.join(root, '.cbs'), { recursive: true });
  assert.equal(spawnSync('git', ['-C', root, 'init', '-q']).status, 0);
  await fs.writeFile(path.join(root, '.cbs', 'memoria.json'), JSON.stringify({ provider: 'mem0',
    project_id: 'project-one', qdrant: { url: 'https://mem.example.org/', address: '157.230.226.207',
      allow_public: true, collection: 'cbs-project-one', api_key_env: 'CBS_TEST_KEY' },
    embedding: { model: 'multilingual-e5-small', dimension: 384,
      fingerprint: `${RUNTIME_PINS.modelSha256}:${RUNTIME_PINS.tokenizerSha256}` } }));
  const resolution = await inspectConfiguration(root, { stateRoot });
  await writeLocalTrust(resolution.stateDir, trustTuple(resolution));
  return { root, stateRoot, resolution, outbox: path.join(resolution.stateDir, 'outbox') };
}
const novo = f => createReadonlyMcp({ cwd: f.root, cli: 'claude', stateRoot: f.stateRoot,
  verifyNative: async () => ({ kind: 'verified' }), owner: async () => ({ ownerId: 'axcel-local' }),
  autoPublish: async () => null });
async function lockSaudavel(outbox, marcador) {
  await fs.mkdir(outbox, { recursive: true, mode: 0o700 });
  await fs.chmod(outbox, 0o700);
  const kernel = path.join(outbox, '.kernel-lock');
  await fs.writeFile(kernel, '', { mode: 0o600 });
  const st = await fs.stat(kernel);
  await fs.writeFile(path.join(outbox, 'lock'), marcador ?? `cbs-kernel-lock-v1 ${st.dev}:${st.ino}\n`, { mode: 0o600 });
}
async function snapshot(dir) {
  const out = {};
  for (const name of (await fs.readdir(dir)).sort()) {
    const st = await fs.lstat(path.join(dir, name));
    out[name] = { mtimeMs: st.mtimeMs, ino: st.ino, size: st.size,
      bytes: st.isFile() ? (await fs.readFile(path.join(dir, name))).toString('hex') : null };
  }
  return out;
}

test('MCP status com marcador stale reporta stale sem tocar no outbox', async t => {
  const f = await fixture(t);
  await lockSaudavel(f.outbox, 'cbs-kernel-lock-v1 1:2\n');
  const antes = await snapshot(f.outbox);
  const mcp = novo(f);
  const r = await mcp.call('status');
  await mcp.close();
  assert.equal(r.kind, 'ready');
  assert.equal(r.outbox, 'stale');
  assert.match(r.outboxHint, /cbs memoria check/);
  assert.deepEqual(await snapshot(f.outbox), antes, 'bytes/mtime/arquivos inalterados');
});

test('MCP status com outbox saudável: ok e sem escrita; sem outbox: sem o campo', async t => {
  const f = await fixture(t);
  let mcp = novo(f);
  assert.equal((await mcp.call('status')).outbox, undefined);
  await mcp.close();
  await lockSaudavel(f.outbox);
  const antes = await snapshot(f.outbox);
  mcp = novo(f);
  const r = await mcp.call('status');
  await mcp.close();
  assert.equal(r.kind, 'ready');
  assert.equal(r.outbox, 'ok');
  assert.deepEqual(await snapshot(f.outbox), antes);
});

test('inspectOutbox: classifica sem escrever', async t => {
  const f = await fixture(t);
  assert.deepEqual(await inspectOutbox(f.resolution.stateDir), { ok: true, absent: true });
  await lockSaudavel(f.outbox, 'lixo qualquer\n');
  assert.deepEqual(await inspectOutbox(f.resolution.stateDir), { error: 'outbox_legacy_lock' });
  await fs.writeFile(path.join(f.outbox, 'lock'), 'cbs-kernel-lock-v1 1:2\n');
  assert.deepEqual(await inspectOutbox(f.resolution.stateDir), { error: 'outbox_lock_stale' });
  await fs.rm(path.join(f.outbox, '.kernel-lock'));
  assert.deepEqual(await inspectOutbox(f.resolution.stateDir), { error: 'outbox_lock_missing' });
  await fs.chmod(f.outbox, 0o775);
  assert.deepEqual(await inspectOutbox(f.resolution.stateDir), { error: 'unsafe_outbox_dir' });
});
