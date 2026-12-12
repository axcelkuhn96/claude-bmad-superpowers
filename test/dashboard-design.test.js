// Skill de terceiros dashboard-design (MIT) embarcada por padrão (0.19.2). HOME temporário: nunca toca no ~/.claude real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(raiz, 'bin', 'cli.js');
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8');
const MARC = 'claude-bmad-superpowers:base';
const SK = 'base/skills/dashboard-design';

function cli(home, args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home }, cwd: home, input: '' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
const novoHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cbs-dd-'));

test('skill vendorizada: frontmatter na linha 1, name, LICENSE MIT, references', () => {
  const s = ler(`${SK}/SKILL.md`);
  assert.ok(s.startsWith('---\n'));
  assert.match(s, /^name: dashboard-design$/m);
  assert.match(s, /^description: .+/m);
  assert.match(ler(`${SK}/LICENSE`), /MIT License/);
  assert.ok(fs.existsSync(path.join(raiz, SK, 'references', 'qa.md')));
});

test('roteamento, aceite, dispatch, refinador, status e README citam dashboard-design', () => {
  assert.match(ler('base/personas/dominios/frontend.md'), /~\/\.claude\/skills\/dashboard-design\/SKILL\.md/);
  assert.match(ler('base/skills/executor-bmad-superpowers/referencia/aceite.md'), /skills\/dashboard-design\/references\/qa\.md/);
  assert.match(ler('base/skills/executor-bmad-superpowers/referencia/dispatch.md'), /`dashboard-design`/);
  assert.match(ler('base/skills/executor-bmad-superpowers/referencia/roteamento.md'), /frontend\/dashboard/);
  assert.match(ler('base/skills/refinador-de-prompt/SKILL.md'), /dashboard-design/);
  assert.match(ler('src/status.js'), /nome: 'dashboard-design'/);
  assert.match(ler('README.md'), /abdiraimov-otabek\/dashboard-design-skill/);
  assert.ok(JSON.parse(ler('package.json')).files.includes('base/'));
});

test('instalar: marcador no fim (frontmatter intacto), LICENSE marcada; remover apaga tudo', () => {
  const home = novoHome();
  assert.equal(cli(home, ['instalar', '--apenas-global', '--skip-superpowers', '--sem-hooks']).code, 0);
  const d = path.join(home, '.claude', 'skills', 'dashboard-design');
  const s = fs.readFileSync(path.join(d, 'SKILL.md'), 'utf8');
  assert.ok(s.startsWith('---\nname: dashboard-design\n') && s.includes(MARC));
  assert.ok(fs.readFileSync(path.join(d, 'LICENSE'), 'utf8').includes(MARC));
  assert.ok(cli(home, ['status']).out.includes('✓ dashboard-design'));
  cli(home, ['remover', '--sim']);
  assert.ok(!fs.existsSync(path.join(d, 'SKILL.md')));
});

test('instalar: cópia pré-existente idêntica sem marcador é adotada; divergente é preservada com aviso', () => {
  const home = novoHome();
  const d = path.join(home, '.claude', 'skills', 'dashboard-design');
  fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(path.join(raiz, SK, 'SKILL.md'), path.join(d, 'SKILL.md'));
  fs.writeFileSync(path.join(d, 'LICENSE'), 'minha licença\n');
  const r = cli(home, ['instalar', '--apenas-global', '--skip-superpowers', '--sem-hooks']);
  assert.equal(r.code, 0);
  assert.ok(fs.readFileSync(path.join(d, 'SKILL.md'), 'utf8').includes(MARC), 'idêntico: adotado');
  assert.equal(fs.readFileSync(path.join(d, 'LICENSE'), 'utf8'), 'minha licença\n', 'divergente: preservado');
  assert.match(r.out, /preservado/);
});
