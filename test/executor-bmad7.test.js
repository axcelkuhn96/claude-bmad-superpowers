// Testes de conteúdo (texto) das skills/commands/guias para BMAD 7 e Superpowers 7.0.2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8');
const EXEC = 'base/skills/executor-bmad-superpowers';

test('executor SKILL.md: BMAD 7 e Superpowers 7.0.2', () => {
  const s = ler(`${EXEC}/SKILL.md`);
  for (const proibido of ['bmad-create-epics-and-stories', 'bmad-spec', 'bmad-prd', 'bmad-architecture', 'BMAD 6.12']) {
    assert.ok(!s.includes(proibido), `SKILL.md não deve citar ${proibido}`);
  }
  for (const exigido of ['referencia/bmad.md', 'bmad-agent-po', 'Superpowers ≥ 7.0.2', 'references/final-review.md', 'bmad-build', 'bmad-build-auto']) {
    assert.ok(s.includes(exigido), `SKILL.md deve citar ${exigido}`);
  }
  assert.match(s, /Nunca[^\n]*bmad-build-auto|bmad-build-auto[^\n]*(proib|nunca)/i);
});

test('executor SKILL.md fica abaixo de 20000 bytes', () => {
  assert.ok(Buffer.byteLength(ler(`${EXEC}/SKILL.md`)) < 20_000);
});

test('referencia/bmad.md: seções v7 e v6 legado e caminhos', () => {
  const s = ler(`${EXEC}/referencia/bmad.md`);
  assert.match(s, /^#+ .*BMAD 7/m);
  assert.match(s, /^#+ .*BMAD 6\.12 \(legado\)/m);
  for (const t of ['.claude/skills/bmad-agent-po/assets/story-template.md', 'backlog/story-', '_bmad/scripts/render_skill.py', 'uv']) {
    assert.ok(s.includes(t), `bmad.md deve citar ${t}`);
  }
});

test('persona-dev.md: contrato v7 com nota de legado v6', () => {
  const s = ler(`${EXEC}/referencia/persona-dev.md`);
  assert.ok(s.includes('REQ') && s.includes('Verification'));
  assert.match(s, /Legado v6/);
  assert.ok(!/Atualize \*\*File List\*\* e \*\*Dev Agent Record\*\* na story/.test(s));
  assert.ok(!/status → \*\*Ready for Review\*\*/.test(s.split(/Legado v6/)[0]));
});

test('entrega.md: valores de BMAD incluem v6-legado', () => {
  assert.ok(ler(`${EXEC}/referencia/entrega.md`).includes('BMAD: skill | template | simulado | v6-legado'));
});

test('dispatch.md: todo cabeçalho de task casa o contrato do task-brief 7.0.2', () => {
  const linhas = ler(`${EXEC}/referencia/dispatch.md`).split('\n').filter((l) => /^### Task/.test(l));
  assert.ok(linhas.length >= 1);
  for (const l of linhas) assert.match(l, /^### Task \S+:/);
});

const DOCS = [
  'base/skills/refinador-de-prompt/SKILL.md', 'base/commands/instalar-bmad.md',
  'base/commands/atualizar.md', 'README.md', 'INSTALL.md',
];

test('docs: sem flags/argv v6 nem uninstall sem @6', () => {
  for (const f of DOCS) {
    const s = ler(f);
    assert.ok(!s.includes('--communication-language'), `${f}: --communication-language`);
    assert.ok(!s.includes('--modules bmm,core'), `${f}: --modules bmm,core`);
    assert.ok(!/bmad-method uninstall/.test(s), `${f}: uninstall sem @6`);
    if (f !== 'README.md') assert.ok(!s.includes('bmad-create-epics-and-stories'), `${f}: bmad-create-epics-and-stories`);
  }
  const r = ler('README.md');
  const i = r.indexOf('bmad-create-epics-and-stories');
  const leg = r.indexOf('Legado v6');
  assert.ok(leg !== -1 && r.indexOf('bmad-create-epics-and-stories') > leg, 'README só cita bmad-create-epics-and-stories após a seção Legado v6');
});

test('INSTALL.md cita Node 22 e uv; atualizar.md cita a chave canônica', () => {
  const i = ler('INSTALL.md');
  assert.ok(i.includes('Node 22') && i.includes('uv'));
  assert.ok(ler('base/commands/atualizar.md').includes('superpowers@claude-plugins-official'));
});

test('paralelo.md: trilhas, worktree, matriz, merge, review e limpeza', () => {
  const s = ler(`${EXEC}/referencia/paralelo.md`);
  for (const t of ['trilha', 'worktree', 'matriz de arquivos', 'paralelo=', 'paralelo=4', 'Merge **sequencial**', 'Review por trilha', 'review final da branch integrada',
    'git worktree remove', 'git branch -d', 'git worktree prune', 'docker compose -p', 'down -v --remove-orphans', 'limpa (worktree, branch, docker)']) {
    assert.ok(s.toLowerCase().includes(t.toLowerCase()), `paralelo.md deve citar ${t}`);
  }
});

test('executor SKILL.md e commands documentam paralelo=', () => {
  const s = ler(`${EXEC}/SKILL.md`);
  assert.ok(s.includes('referencia/paralelo.md') && s.includes('paralelo='));
  assert.ok(Buffer.byteLength(s) < 20_000);
  assert.ok(!s.includes('**Sem worktree** — trabalhe na branch'));
  for (const f of ['base/commands/executar.md', 'base/commands/piloto.md']) {
    const c = ler(f);
    assert.ok(c.includes('paralelo=N') && c.includes('paralelo=off'), `${f}: paralelo=N/off`);
  }
});

test('domínio database carrega a skill dba (opcional na instalação)', () => {
  const db = ler('base/personas/dominios/database.md');
  assert.ok(db.includes('~/.claude/skills/dba/SKILL.md') && db.includes('references/'));
  assert.ok(!db.includes('não há skill oficial'));
  const d = ler(`${EXEC}/referencia/dispatch.md`);
  assert.match(d, /Domínio `database`: depois do rulebook `database\.md`, leia a skill `[^`]*dba\/SKILL\.md`/);
  assert.match(ler(`${EXEC}/referencia/roteamento.md`), /\| `database` \|[^\n]*`dba`/);
  const r = ler('base/skills/revisor/SKILL.md');
  assert.match(r, /domínio `database`[^\n]*skill `dba`/);
  for (const t of [db, d, r]) assert.match(t, /não existir na instalação|ausente/);
});

test('paralelo.md: reconciliação com o SDD, review único, ledger único e retomada', () => {
  const s = ler(`${EXEC}/referencia/paralelo.md`);
  for (const t of ['único controlador', 'sem subagentes-controladores', 'Nunca 2 implementers no mesmo worktree', 'git worktree add -b feat/<slug>-<trilha>',
    'um** review por trilha', 'exatamente **um** review final', 'único** ledger', '.superpowers/sdd/<plano>/progress.md', 'integrada e não limpa', 'primeira task sem `complete`']) {
    assert.ok(s.includes(t), `paralelo.md deve citar ${t}`);
  }
  const k = ler(`${EXEC}/SKILL.md`);
  assert.ok(k.includes('único controlador') && k.includes('modo sequencial; no paralelo'));
  assert.ok(Buffer.byteLength(k) < 20_000);
});

test('dispatch.md: task reviewer de task database lê a skill dba por caminho', () => {
  const l = ler(`${EXEC}/referencia/dispatch.md`).split('\n').find((x) => x.startsWith('| task reviewer'));
  assert.match(l, /database[^|]*dba\/SKILL\.md[^|]*ausente/);
});
