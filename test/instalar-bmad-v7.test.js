import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// HOME isolado ANTES de importar o CBS (caminhos.js resolve ~/.claude na importação)
const home = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-ibmad-home-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
const { instalarBmad } = await import('../src/instalar-bmad.js');
const { argvBmadV6, argvBmadV7 } = await import('../src/bmad.js');
const { ARQ_PROJETOS_BMAD } = await import('../src/caminhos.js');

const existe = (p) => fs.access(p).then(() => true, () => false);
const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'cbs-ibmad-'));
async function escrever(dir, rel, txt = 'x') {
  const p = path.join(dir, rel);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, txt);
}
const fazerV6 = async (d) => {
  await escrever(d, '_bmad/_config/manifest.yaml', 'installation:\n  version: 6.12.4\n');
  await escrever(d, '.claude/skills/bmad-prd/SKILL.md');
};
const fazerV7 = async (d) => {
  await escrever(d, '.claude/skills/bmad/SKILL.md');
  await escrever(d, '.claude/skills/bmod-method/bmod.toml', '[bmod]\nversion = "7.2.1"\n');
};

// executa instalarBmad com deps falsas; `efeito` simula o que o instalador gravaria
async function rodarInstalar(args, dir, { efeito, preflight, falhaEm } = {}) {
  const spawns = [];
  const configs = [];
  const logs = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  console.log = (...a) => logs.push(a.join(' '));
  console.error = (...a) => logs.push(a.join(' '));
  console.warn = (...a) => logs.push(a.join(' '));
  process.exitCode = 0;
  try {
    await instalarBmad(args, {
      cwd: dir,
      tty: false,
      rodar: async (cmd, a) => {
        spawns.push([cmd, a]);
        if (falhaEm && a.includes(falhaEm)) throw new Error('exit 1');
        if (efeito) await efeito(dir, a);
      },
      preflight: preflight ?? (async () => ({ erro: null })),
      configurar: async (d) => { configs.push(d); },
    });
  } finally {
    Object.assign(console, orig);
  }
  const code = process.exitCode ?? 0;
  process.exitCode = 0;
  return { spawns, configs, out: logs.join('\n'), code };
}
const registrados = async () => ((await existe(ARQ_PROJETOS_BMAD)) ? (await fs.readFile(ARQ_PROJETOS_BMAD, 'utf8')).split('\n').filter(Boolean) : []);

test('dir vazio: instala v7 fixado, roda setup e registra; cita Sofia/Amelia e skills-lock.json', async () => {
  const d = await tmp();
  const r = await rodarInstalar([], d, { efeito: fazerV7 });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(r.spawns, [['npx', argvBmadV7(d)]]);
  assert.deepEqual(r.configs, [d]);
  assert.ok((await registrados()).includes(d));
  assert.match(r.out, /Sofia/);
  assert.match(r.out, /Amelia/);
  assert.match(r.out, /skills-lock\.json/);
});

test('v6 + --update: argv v6 update, nunca v7', async () => {
  const d = await tmp();
  await fazerV6(d);
  let pre = 0;
  const r = await rodarInstalar(['--update'], d, { preflight: async () => { pre++; return { erro: null }; } });
  assert.deepEqual(r.spawns, [['npx', argvBmadV6('update', d)]]);
  assert.deepEqual(r.configs, []);
  assert.equal(pre, 0);
  assert.equal(r.code, 0, r.out);
});

test('v6 sem flag e sem TTY: pula e só registra', async () => {
  const d = await tmp();
  await fazerV6(d);
  const r = await rodarInstalar([], d);
  assert.deepEqual(r.spawns, []);
  assert.ok((await registrados()).includes(d));
});

test('v7 + --update: reinstala v7 fixado e roda setup', async () => {
  const d = await tmp();
  await fazerV7(d);
  const r = await rodarInstalar(['--update'], d);
  assert.deepEqual(r.spawns, [['npx', argvBmadV7(d)]]);
  assert.deepEqual(r.configs, [d]);
});

test('v7 + --force: recusa, nada apagado', async () => {
  const d = await tmp();
  await fazerV7(d);
  const r = await rodarInstalar(['--force', '-y'], d);
  assert.equal(r.code, 1);
  assert.deepEqual(r.spawns, []);
  assert.match(r.out, /BMAD 7 não tem uninstall/);
  assert.match(r.out, /npx skills remove/);
  assert.ok(await existe(path.join(d, '.claude/skills/bmad/SKILL.md')));
});

test('v6 + --force -y com uninstall que falha: NÃO apaga _bmad/', async () => {
  const d = await tmp();
  await fazerV6(d);
  await escrever(d, '_bmad/custom/config.toml', 'meu = 1');
  const r = await rodarInstalar(['--force', '-y'], d, { falhaEm: 'uninstall' });
  assert.equal(r.code, 1);
  assert.ok(await existe(path.join(d, '_bmad/custom/config.toml')));
  assert.ok(await existe(path.join(d, '.claude/skills/bmad-prd/SKILL.md')));
  assert.equal(r.spawns.length, 1, 'não segue pro install depois de falhar');
});

test('v6 + --force -y com uninstall que sai 0 e deixa resto: varre o resto e reinstala v6', async () => {
  const d = await tmp();
  await fazerV6(d);
  const r = await rodarInstalar(['--force', '-y'], d, {
    efeito: async (dir, a) => { if (a.includes('install')) await fazerV6(dir); },
  });
  assert.equal(r.spawns[0][1][2], 'uninstall');
  assert.equal(r.spawns[1][1][2], 'install');
  assert.ok(r.spawns[1][1].includes('--communication-language'));
  assert.equal(r.code, 0, r.out);
});

test('v7: flags removidas do usuário são descartadas com aviso', async () => {
  const d = await tmp();
  const r = await rodarInstalar(['--set', 'a=b', '--user-name=Zé', '--no-telemetry-x'], d, { efeito: fazerV7 });
  const argv = r.spawns[0][1].join(' ');
  assert.ok(!argv.includes('--set') && !argv.includes('a=b') && !argv.includes('--user-name'));
  assert.match(r.out, /--set/);
  assert.match(r.out, /--user-name/);
  assert.match(r.out, /descartad/i);
});

test('--v6 em dir vazio instala BMAD 6 fixado', async () => {
  const d = await tmp();
  const r = await rodarInstalar(['--v6'], d, { efeito: fazerV6 });
  assert.deepEqual(r.spawns, [['npx', argvBmadV6('install', d)]]);
  assert.deepEqual(r.configs, []);
  assert.equal(r.code, 0, r.out);
});

test('preflight falho: exit 1 com a mensagem, sem spawn', async () => {
  const d = await tmp();
  const r = await rodarInstalar([], d, { preflight: async () => ({ erro: 'BMAD 7 exige Node 22 ou superior' }) });
  assert.equal(r.code, 1);
  assert.deepEqual(r.spawns, []);
  assert.match(r.out, /Node 22/);
});

test('--migrar-v7 delega à migração: projeto já v7 é recusado com exit 1, sem spawn', async () => {
  const d = await tmp();
  await fazerV7(d);
  const r = await rodarInstalar(['--migrar-v7'], d);
  assert.equal(r.code, 1);
  assert.deepEqual(r.spawns, []);
  assert.match(r.out, /já é v7/);
});
