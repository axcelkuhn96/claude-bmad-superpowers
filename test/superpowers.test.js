// Superpowers: chave canônica, detecção exata e piso 7.0.2 — HOME temporário, sem rede.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(RAIZ, 'bin', 'cli.js');
const SP = path.join(RAIZ, 'src', 'superpowers.js');
const OFICIAL = 'superpowers@claude-plugins-official';
const MKT = 'superpowers@superpowers-marketplace';

let home;

function entrada(version, scope = 'user', projectPath) {
  return { scope, version, installPath: '/x', ...(projectPath ? { projectPath } : {}) };
}

async function montar(plugins, enabled) {
  await fs.mkdir(path.join(home, '.claude', 'plugins'), { recursive: true });
  await fs.writeFile(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins }));
  await fs.writeFile(path.join(home, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: enabled }));
}

function status() {
  const r = spawnSync(process.execPath, [CLI, 'status'], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home }, cwd: home, input: '' });
  return (r.stdout || '') + (r.stderr || '');
}

function js(codigo) {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codigo], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

before(async () => { home = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-sp-')); });
after(async () => { await fs.rm(home, { recursive: true, force: true }); });

test('constante canônica e instruções de instalar/atualizar usam a constante', async () => {
  const m = await import(SP);
  assert.equal(m.SUPERPOWERS_CANONICO, OFICIAL);
  assert.equal(m.SUPERPOWERS_PISO, '7.0.2');
  const src = await fs.readFile(SP, 'utf8');
  assert.ok(!src.includes('superpowers-marketplace'), 'nenhuma chave do marketplace do autor hardcoded');
  assert.ok(!src.includes('marketplace add'));
});

test('plugInstalado/versoesPlugin: nome exato, superpowers-chrome sozinho não casa', async () => {
  await montar({ 'superpowers-chrome@superpowers-marketplace': [entrada('1.0.0')] }, {});
  const q = `import { plugInstalado, versoesPlugin } from ${JSON.stringify(SP)};
    console.log(JSON.stringify([await plugInstalado('superpowers'), (await versoesPlugin('superpowers')).length, await plugInstalado('superpowers-chrome')]));`;
  assert.equal(js(q), '[false,0,true]');
  await montar({ 'superpowers-chrome@superpowers-marketplace': [entrada('1.0.0')], [MKT]: [entrada('7.0.2')] }, {});
  assert.equal(js(q), '[true,1,true]');
  await montar({ [OFICIAL]: [entrada('7.0.2')] }, {});
  assert.equal(js(q), '[true,1,false]');
});

test('compararVersao: semver simples', async () => {
  const { compararVersao } = await import(SP);
  assert.ok(compararVersao('7.0.0', '7.0.2') < 0);
  assert.equal(compararVersao('7.0.2', '7.0.2'), 0);
  assert.ok(compararVersao('7.1', '7.0.2') > 0);
  assert.ok(compararVersao('6.3.0', '7.0.2') < 0);
  assert.ok(compararVersao('10.0.0', '7.0.2') > 0);
});

test('status: mostra a chave habilitada e fica limpo com 7.0.2', async () => {
  await montar({ [OFICIAL]: [entrada('7.0.2')], [MKT]: [entrada('7.0.0')] }, { [OFICIAL]: true, [MKT]: false });
  const out = status();
  assert.match(out, new RegExp(`Plugin Superpowers: ✓ 7\\.0\\.2 \\(${OFICIAL}`));
  assert.match(out, new RegExp(`chave habilitada: ${OFICIAL}`));
  assert.doesNotMatch(out, /< 7\.0\.2/);
  assert.doesNotMatch(out, /mais de uma chave/);
});

test('status: avisa < 7.0.2, duas chaves habilitadas e entradas de projeto antigas', async () => {
  await montar(
    { [MKT]: [entrada('7.0.0'), entrada('6.3.0', 'project', '/proj/a')], [OFICIAL]: [entrada('7.0.2')] },
    { [OFICIAL]: true, [MKT]: true },
  );
  const out = status();
  assert.match(out, /mais de uma chave superpowers@\* habilitada/);
  assert.match(out, /entrada de projeto 6\.3\.0 < 7\.0\.2 .*\/proj\/a/);
  await montar({ [MKT]: [entrada('7.0.0')] }, { [MKT]: true });
  const out2 = status();
  assert.match(out2, /7\.0\.0 < 7\.0\.2 \(mínimo\)/);
  assert.match(out2, new RegExp(`chave habilitada: ${MKT}`));
  assert.match(out2, new RegExp(`/plugin install ${OFICIAL} e desabilite ${MKT}`));
  assert.doesNotMatch(out2, new RegExp(`/plugin update ${MKT}`));
  await montar({ [OFICIAL]: [entrada('7.0.0')] }, { [OFICIAL]: true });
  assert.match(status(), new RegExp(`/plugin update ${OFICIAL}`));
});
