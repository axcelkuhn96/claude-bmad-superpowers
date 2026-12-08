import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// HOME isolado ANTES de importar o CBS (caminhos.js resolve ~/.claude na importação)
const home = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-inst-falha-home-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
const { instalar } = await import('../src/instalar.js');

async function rodar(instalarBmad) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-inst-falha-'));
  const antigoCwd = process.cwd();
  const antigoExit = process.exitCode;
  const logs = [];
  const logOrig = console.log;
  const errOrig = console.error;
  console.log = (...a) => logs.push(a.join(' '));
  console.error = (...a) => logs.push(a.join(' '));
  process.chdir(cwd);
  process.exitCode = undefined;
  try {
    await instalar(['--skip-superpowers', '--sem-hooks'], { instalarBmad });
    return { saida: logs.join('\n'), codigo: process.exitCode };
  } finally {
    console.log = logOrig;
    console.error = errOrig;
    process.chdir(antigoCwd);
    process.exitCode = antigoExit;
  }
}

test('instalar: falha do BMAD (exitCode 1) não imprime "Instalação concluída"', async () => {
  const r = await rodar(async () => { process.exitCode = 1; });
  assert.doesNotMatch(r.saida, /Instalação concluída/);
  assert.match(r.saida, /instalar-bmad --v6/);
  assert.match(r.saida, /uv/);
  assert.match(r.saida, /Node 22/);
  assert.equal(r.codigo, 1);
  assert.doesNotMatch(r.saida, /O instalador é interativo/);
});

test('instalar: BMAD ok mantém "Instalação concluída" e exit limpo', async () => {
  const r = await rodar(async () => {});
  assert.match(r.saida, /Instalação concluída/);
  assert.notEqual(r.codigo, 1);
});
