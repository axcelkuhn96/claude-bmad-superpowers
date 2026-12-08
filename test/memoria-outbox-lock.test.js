import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createOutbox } from '../base/memoria/outbox.mjs';
import { inspectConfiguration } from '../base/memoria/provider.mjs';
import { writeLocalTrust, trustTuple } from '../base/memoria/trust.mjs';
import { RUNTIME_PINS } from '../base/memoria/runtime.mjs';

const temp = () => fs.mkdtemp(path.join(os.tmpdir(), 'cbs-outbox-lock-'));

test('marcador cbs-kernel-lock-v1 com dev:ino antigo e regravado atomicamente', async t => {
  const dir = await temp(); t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await createOutbox(dir).cursor('claude', 's');
  const lock = path.join(dir, 'outbox', 'lock');
  const kernel = await fs.stat(path.join(dir, 'outbox', '.kernel-lock'));
  await fs.writeFile(lock, 'cbs-kernel-lock-v1 66308:14479578\n', { mode: 0o600 });
  assert.equal((await createOutbox(dir).cursor('claude', 's')).ackedEnd, 0);
  assert.equal(await fs.readFile(lock, 'utf8'), `cbs-kernel-lock-v1 ${kernel.dev}:${kernel.ino}\n`);
  assert.equal((await fs.stat(lock)).mode & 0o777, 0o600);
  assert.deepEqual((await fs.readdir(path.join(dir, 'outbox'))).filter(n => n.endsWith('.tmp')), []);
});

test('marcador em formato desconhecido ou legado continua lancando', async t => {
  const dir = await temp(); t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await createOutbox(dir).cursor('claude', 's');
  const lock = path.join(dir, 'outbox', 'lock');
  await fs.writeFile(lock, 'qualquer-coisa\n', { mode: 0o600 });
  await assert.rejects(createOutbox(dir).cursor('claude', 's'), /outbox_legacy_lock/);
  await fs.writeFile(lock, 'cbs-kernel-lock-v1 lixo\n', { mode: 0o600 });
  await assert.rejects(createOutbox(dir).cursor('claude', 's'), /outbox_lock_identity_changed/);
  assert.equal(await fs.readFile(lock, 'utf8'), 'cbs-kernel-lock-v1 lixo\n');
});

test('status e check acusam falha do outbox em vez de ready', async t => {
  const home = await temp(); t.after(() => fs.rm(home, { recursive: true, force: true }));
  const project = path.join(home, 'project');
  await fs.mkdir(path.join(project, '.cbs'), { recursive: true });
  assert.equal(spawnSync('git', ['init', '-q', project]).status, 0);
  await fs.writeFile(path.join(project, '.cbs', 'memoria.json'), JSON.stringify({ provider: 'mem0', project_id: 'p',
    qdrant: { url: 'https://qdrant.internal', collection: 'cbs-p', api_key_env: 'CBS_STATUS_TEST_KEY', address: '10.8.0.3' },
    embedding: { model: 'multilingual-e5-small', dimension: 384,
      fingerprint: `${RUNTIME_PINS.modelSha256}:${RUNTIME_PINS.tokenizerSha256}` } }));
  const stateRoot = path.join(home, '.local', 'state', 'cbs', 'memoria');
  const resolution = await inspectConfiguration(project, { stateRoot });
  await writeLocalTrust(resolution.stateDir, trustTuple(resolution));
  const cli = new URL('../bin/cli.js', import.meta.url).pathname;
  const run = action => spawnSync(process.execPath, [cli, 'memoria', action, '--project', project],
    { encoding: 'utf8', env: { ...process.env, HOME: home, CBS_STATUS_TEST_KEY: '' } });
  await createOutbox(resolution.stateDir).cursor('claude', 's');
  for (const action of ['status', 'check']) {
    const ok = run(action);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.equal(JSON.parse(ok.stdout).outbox, 'ok');
  }
  await fs.writeFile(path.join(resolution.stateDir, 'outbox', 'lock'), 'legado\n', { mode: 0o600 });
  for (const action of ['status', 'check']) {
    const bad = run(action);
    assert.equal(bad.status, 1);
    const out = JSON.parse(bad.stdout);
    assert.equal(out.outbox, 'failed');
    assert.match(out.outboxError, /outbox_legacy_lock/);
  }
});
