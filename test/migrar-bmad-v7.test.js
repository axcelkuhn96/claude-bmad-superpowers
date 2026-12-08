import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// HOME isolado ANTES de importar o CBS (registro de projetos fica sob ~/.claude)
const home = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-migr-home-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
const { migrarBmadV7 } = await import('../src/migrar-bmad-v7.js');
const { argvBmadV7 } = await import('../src/bmad.js');
const { DIR_BACKUPS_BMAD } = await import('../src/caminhos.js');

const existe = (p) => fs.access(p).then(() => true, () => false);
async function escrever(dir, rel, txt = 'x') {
  const p = path.join(dir, rel);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, txt);
}
const git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { stdio: 'pipe' });

// projeto v6 num repo git com commit inicial
async function projetoV6({ epics = false } = {}) {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-migr-'));
  git(d, 'init', '-q');
  await escrever(d, '_bmad/_config/manifest.yaml', 'installation:\n  version: 6.12.4\n');
  await escrever(d, '_bmad-output/planning/prd.md', '# prd');
  if (epics) {
    await escrever(d, '_bmad-output/planning/epics.md', '# e');
    await escrever(d, '_bmad-output/implementation/sprint-status.yaml', 'a: 1');
  }
  await escrever(d, '.claude/skills/bmad-prd/SKILL.md');
  await escrever(d, 'codigo.js', '1');
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'init');
  return d;
}

async function migrar(d, { preflight, falhaInstall } = {}) {
  const spawns = [];
  const configs = [];
  const logs = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  console.log = (...a) => logs.push(a.join(' '));
  console.error = (...a) => logs.push(a.join(' '));
  console.warn = (...a) => logs.push(a.join(' '));
  let ok;
  try {
    ok = await migrarBmadV7(d, {
      rodar: async (cmd, a, o) => {
        spawns.push([cmd, a, o]);
        if (falhaInstall) throw new Error('exit 1');
      },
      preflight: preflight ?? (async () => ({ erro: null })),
      configurar: async (x) => { configs.push(x); },
    });
  } finally {
    Object.assign(console, orig);
  }
  return { ok, spawns, configs, out: logs.join('\n') };
}

test('recusa o que não é v6 (v7 / sem BMAD)', async () => {
  const d7 = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-migr-'));
  await escrever(d7, '.claude/skills/bmad/SKILL.md');
  const r1 = await migrar(d7);
  assert.equal(r1.ok, false);
  assert.match(r1.out, /já é v7/);
  const r2 = await migrar(await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-migr-')));
  assert.equal(r2.ok, false);
  assert.match(r2.out, /sem BMAD/);
  assert.deepEqual(r1.spawns.concat(r2.spawns), []);
});

test('recusa com alterações não commitadas em _bmad/_bmad-output/skills; nada copiado nem spawnado', async () => {
  const d = await projetoV6();
  await escrever(d, '_bmad-output/planning/prd.md', '# prd editado');
  const antes = (await existe(DIR_BACKUPS_BMAD)) ? await fs.readdir(DIR_BACKUPS_BMAD) : [];
  const r = await migrar(d);
  assert.equal(r.ok, false);
  assert.deepEqual(r.spawns, []);
  assert.match(r.out, /_bmad-output\/planning\/prd\.md/);
  const depois = (await existe(DIR_BACKUPS_BMAD)) ? await fs.readdir(DIR_BACKUPS_BMAD) : [];
  assert.deepEqual(depois, antes);
});

test('alteração fora do escopo (codigo.js) não bloqueia', async () => {
  const d = await projetoV6();
  await escrever(d, 'codigo.js', '2');
  const r = await migrar(d);
  assert.equal(r.ok, true, r.out);
});

test('preflight falho: recusa sem copiar nem spawnar', async () => {
  const d = await projetoV6();
  const r = await migrar(d, { preflight: async () => ({ erro: 'BMAD 7 exige Node 22' }) });
  assert.equal(r.ok, false);
  assert.deepEqual(r.spawns, []);
  assert.match(r.out, /Node 22/);
});

test('caminho feliz: backup, install v7, setup, instruções (com contagem de epics)', async () => {
  const d = await projetoV6({ epics: true });
  const r = await migrar(d);
  assert.equal(r.ok, true, r.out);
  assert.deepEqual(r.spawns, [['npx', argvBmadV7(d), { cwd: d }]]);
  assert.deepEqual(r.configs, [d]);
  const nomes = await fs.readdir(DIR_BACKUPS_BMAD);
  const bk = nomes.find((n) => n.startsWith(path.basename(d) + '-'));
  assert.ok(bk, 'backup <nome>-<ts>');
  const raiz = path.join(DIR_BACKUPS_BMAD, bk);
  assert.ok(await existe(path.join(raiz, '_bmad/_config/manifest.yaml')));
  assert.ok(await existe(path.join(raiz, '_bmad-output/planning/prd.md')));
  assert.ok(await existe(path.join(raiz, '.claude/skills/bmad-prd/SKILL.md')));
  // nada é apagado pelo CBS
  assert.ok(await existe(path.join(d, '_bmad/_config/manifest.yaml')));
  assert.match(r.out, /bmad setup/);
  assert.match(r.out, /bmad migrate method/);
  assert.match(r.out, /2 arquivo\(s\)/);
  assert.ok(r.out.includes(raiz));
});

test('sem epics/sprint-status: não manda migrar artefatos', async () => {
  const d = await projetoV6();
  const r = await migrar(d);
  assert.equal(r.ok, true, r.out);
  assert.doesNotMatch(r.out, /bmad migrate method/);
});

test('falha do install v7: não roda setup, mostra backup e o aviso de restauração', async () => {
  const d = await projetoV6();
  const r = await migrar(d, { falhaInstall: true });
  assert.equal(r.ok, false);
  assert.deepEqual(r.configs, []);
  assert.match(r.out, /projeto continua v6/);
  assert.match(r.out, /restaure de .*\.claude\/skills/);
  assert.ok(r.out.includes(DIR_BACKUPS_BMAD));
});
