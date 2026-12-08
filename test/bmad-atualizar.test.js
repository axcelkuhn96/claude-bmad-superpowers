import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { atualizarBmadEmProjeto, argvBmadV6, argvBmadV7 } from '../src/bmad.js';

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'cbs-atu-'));
async function escrever(dir, rel, txt = 'x') {
  const p = path.join(dir, rel);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, txt);
}
const fazerV6 = (d) => escrever(d, '_bmad/_config/manifest.yaml', 'installation:\n  version: 6.12.4\n');
const fazerV7 = async (d) => {
  await escrever(d, '.claude/skills/bmad/SKILL.md');
  await escrever(d, '.claude/skills/bmod-method/bmod.toml', '[bmod]\nversion = "7.2.1"\n');
};

async function atualizar(dir, { preflight } = {}) {
  const spawns = [];
  const configs = [];
  const logs = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  console.log = (...a) => logs.push(a.join(' '));
  console.error = (...a) => logs.push(a.join(' '));
  console.warn = (...a) => logs.push(a.join(' '));
  let ok;
  try {
    ok = await atualizarBmadEmProjeto(dir, {
      rodar: async (cmd, a, o) => { spawns.push([cmd, a, o]); },
      preflight: preflight ?? (async () => ({ erro: null })),
      configurar: async (d) => { configs.push(d); },
    });
  } finally {
    Object.assign(console, orig);
  }
  return { ok, spawns, configs, out: logs.join('\n') };
}

test('v6: update fixado em 6.12.4 + dica de migração opcional', async () => {
  const d = await tmp();
  await fazerV6(d);
  const r = await atualizar(d);
  assert.equal(r.ok, true);
  assert.deepEqual(r.spawns, [['npx', argvBmadV6('update', d), { cwd: d }]]);
  assert.deepEqual(r.configs, []);
  assert.match(r.out, /migração opcional: `cbs instalar-bmad --migrar-v7`/);
});

test('v7: reinstala fixado e roda setup', async () => {
  const d = await tmp();
  await fazerV7(d);
  const r = await atualizar(d);
  assert.equal(r.ok, true);
  assert.deepEqual(r.spawns, [['npx', argvBmadV7(d), { cwd: d }]]);
  assert.deepEqual(r.configs, [d]);
  assert.doesNotMatch(r.out, /bmad setup/);
});

test('misto (v7 + resto de v6): atualiza v7 e avisa pra limpar o v6', async () => {
  const d = await tmp();
  await fazerV6(d);
  await fazerV7(d);
  const r = await atualizar(d);
  assert.equal(r.ok, true);
  assert.deepEqual(r.spawns[0][1], argvBmadV7(d));
  assert.match(r.out, /rode 'bmad setup' no projeto pra limpar o v6/);
});

test('estado indeterminado ({major:null}): pula com aviso', async () => {
  const d = await tmp();
  await fs.mkdir(path.join(d, '_bmad'));
  const r = await atualizar(d);
  assert.equal(r.ok, false);
  assert.deepEqual(r.spawns, []);
  assert.match(r.out, /indeterminad/);
});

test('diretório inexistente e sem BMAD: pula', async () => {
  const r1 = await atualizar(path.join(os.tmpdir(), 'cbs-nao-existe-' + Date.now()));
  assert.equal(r1.ok, false);
  assert.match(r1.out, /não existe mais/);
  const r2 = await atualizar(await tmp());
  assert.equal(r2.ok, false);
  assert.match(r2.out, /BMAD não detectado/);
  assert.deepEqual(r1.spawns.concat(r2.spawns), []);
});

test('v7 com preflight falho: pula o projeto sem spawn', async () => {
  const d = await tmp();
  await fazerV7(d);
  const r = await atualizar(d, { preflight: async () => ({ erro: 'BMAD 7 exige Node 22' }) });
  assert.equal(r.ok, false);
  assert.deepEqual(r.spawns, []);
  assert.match(r.out, /Node 22/);
});

test('falha do spawn: devolve false e segue (não lança)', async () => {
  const d = await tmp();
  await fazerV6(d);
  const logs = [];
  const orig = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  let ok;
  try {
    ok = await atualizarBmadEmProjeto(d, { rodar: async () => { throw new Error('exit 1'); } });
  } finally {
    console.log = orig;
  }
  assert.equal(ok, false);
  assert.match(logs.join('\n'), /Falha em/);
});
