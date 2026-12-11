// Testes de conteúdo (texto): fase de aceite adaptativo (0.19.1) e <frentes> no refinador.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8');
const EXEC = 'base/skills/executor-bmad-superpowers';

test('aceite.md: 3 exames, viewports, skills, Playwright, decisor em Opus, flags e limpeza', () => {
  const s = ler(`${EXEC}/referencia/aceite.md`);
  for (const t of ['Exame 1', 'Exame 2', 'Exame 3', '390', '1440', 'impeccable', 'anti-ui-slop', 'Playwright',
    'decisor-', 'Opus', 'norma', 'conta', 'aceite=off', 'aceite=1,3', 'down -v --remove-orphans',
    'aceite-e1', 'aceite-e2', 'aceite-e3', 'aceite-exame1-funciona.md', 'aceite-exame2-telas.md', 'aceite-exame3-dado.md',
    'pulada (sem tela nem dado exibido)', 'agent-browser']) {
    assert.ok(s.includes(t), `aceite.md deve citar ${t}`);
  }
});

test('aceite.md: modelo de 3 exames (titular/sub-usuário/isolamento, critique, trocas literais, fix, ordem)', () => {
  const s = ler(`${EXEC}/referencia/aceite.md`);
  for (const t of ['impeccable/reference/critique.md', 'DEGRADED', 'sub-usuário SEM permissão', 'isolamento', 'cada registro criado',
    'lista literal de trocas', 'alternativa mínima', 'Questions skipped: gate automático', 'aceite-e2-fix', 'aceite-exame2-fix.md',
    'recusa um item com motivo explícito', 'não pode mandar preencher campo', 'nada vai ao dono', '25 min']) {
    assert.ok(s.includes(t), `aceite.md deve citar ${t}`);
  }
  assert.ok(!s.includes('AskUserQuestion'), 'sem design de perguntas ao usuário');
});

test('executor SKILL.md: gancho da Fase 6b e < 20000 bytes', () => {
  const s = ler(`${EXEC}/SKILL.md`);
  assert.ok(s.includes('referencia/aceite.md'));
  assert.ok(s.includes('Fase 6b'));
  assert.ok(s.includes('decisor'));
  assert.ok(Buffer.byteLength(s) < 20_000);
});

test('dispatch.md: papel decisor e nomes aceite-e1..e3', () => {
  const s = ler(`${EXEC}/referencia/dispatch.md`);
  for (const t of ['decisor', 'aceite-e1', 'aceite-e2', 'aceite-e2-fix', 'aceite-e3']) assert.ok(s.includes(t), `dispatch.md deve citar ${t}`);
});

test('entrega.md: veredito por exame e caminho', () => {
  const s = ler(`${EXEC}/referencia/entrega.md`);
  assert.match(s, /## Aceite/);
  for (const t of ['Exame 1', 'Exame 2', 'Exame 3', 'aceite-exame']) assert.ok(s.includes(t), `entrega.md deve citar ${t}`);
});

test('models.yml: papel decisor opcional (opus)', () => {
  const s = ler('base/config/models.yml');
  assert.match(s, /^decisor:[^\n]*\n(?:[ \t]+[^\n]*\n?)*?[ \t]+claude:\s*opus\b/m);
});

test('commands executar e piloto documentam aceite=', () => {
  for (const c of ['executar', 'piloto']) {
    const s = ler(`base/commands/${c}.md`);
    assert.ok(s.includes('aceite=off') && s.includes('aceite=1,3'), `${c}.md deve documentar aceite=`);
  }
});

test('refinador: template tem <frentes>; paralelo.md usa <frentes>', () => {
  const r = ler('base/skills/refinador-de-prompt/SKILL.md');
  assert.ok(r.includes('<frentes>') && r.includes('</frentes>'));
  assert.ok(r.includes('depende de:'));
  assert.ok(ler(`${EXEC}/referencia/paralelo.md`).includes('<frentes>'));
});

test('release 0.19.1', () => {
  assert.equal(JSON.parse(ler('package.json')).version, '0.19.1');
  assert.equal(ler('base/VERSAO').trim(), '0.19.1');
  assert.match(ler('CHANGELOG.md'), /## \[0\.19\.0\] - 2026-12-11/);
});

test('paralelo: padrão 3, configurável em models.yml, precedência flag > models.yml > 3', () => {
  for (const f of ['base/commands/executar.md', 'base/commands/piloto.md', `${EXEC}/SKILL.md`, `${EXEC}/referencia/paralelo.md`, 'README.md']) {
    const s = ler(f);
    assert.ok(!/paralelo=4|padrão 4|limite padrão 4/.test(s), `${f}: sem padrão 4`);
  }
  for (const f of ['base/commands/executar.md', 'base/commands/piloto.md', `${EXEC}/referencia/paralelo.md`]) {
    assert.ok(/padrão (`paralelo=3`|3)/.test(ler(f)), `${f}: padrão 3`);
  }
  const sk = ler(`${EXEC}/SKILL.md`);
  assert.ok(sk.includes('padrão 3') && sk.includes('paralelo: N'));
  assert.ok(Buffer.byteLength(sk) < 20_000);
  assert.match(ler('base/config/models.yml'), /^#\s*paralelo:\s*3/m);
  const p = ler(`${EXEC}/referencia/paralelo.md`);
  assert.ok(p.includes('cbs-overrides/models.yml') && p.includes('paralelismo sugerido'));
  assert.ok(ler(`${EXEC}/referencia/dispatch.md`).includes('paralelo: N'));
});

test('refinador: frentes com arquivos de registro, sub-frentes e paralelismo sugerido', () => {
  const r = ler('base/skills/refinador-de-prompt/SKILL.md');
  for (const t of ['registro:', 'paralelismo sugerido:', 'sub-frentes']) assert.ok(r.includes(t), `refinador deve citar ${t}`);
  assert.ok(ler(`${EXEC}/referencia/paralelo.md`).includes('paralelismo sugerido'));
});

test('fix round 1: Opus explícito, ciclo do app, PENDENTE e caminhos completos', () => {
  const a = ler(`${EXEC}/referencia/aceite.md`);
  for (const t of ['model: opus', 'uma vez', 'aceite: ambiente limpo', 'PENDENTE', 'sem app rodando',
    '.superpowers/sdd/<plano>/aceite-exame1-funciona.md', '.superpowers/sdd/<plano>/aceite-exame3-dado.md',
    'branch integrada', 'seeders']) assert.ok(a.includes(t), `aceite.md deve citar ${t}`);
  assert.ok(ler(`${EXEC}/referencia/dispatch.md`).includes('model: opus'));
  assert.ok(ler(`${EXEC}/SKILL.md`).includes('model: opus'));
  assert.ok(Buffer.byteLength(ler(`${EXEC}/SKILL.md`)) < 20_000);
  const e = ler(`${EXEC}/referencia/entrega.md`);
  assert.ok(e.includes('.superpowers/sdd/<plano>/aceite-exame2-telas.md') && e.includes('PENDENTE'));
  assert.ok(!/`<plano>\/aceite-exame/.test(a + e));
});
