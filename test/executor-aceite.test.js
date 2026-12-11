// Testes de conteúdo (texto): fase de aceite adaptativo (0.19.0) e <frentes> no refinador.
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

test('executor SKILL.md: gancho da Fase 6b e < 20000 bytes', () => {
  const s = ler(`${EXEC}/SKILL.md`);
  assert.ok(s.includes('referencia/aceite.md'));
  assert.ok(s.includes('Fase 6b'));
  assert.ok(s.includes('decisor'));
  assert.ok(Buffer.byteLength(s) < 20_000);
});

test('dispatch.md: papel decisor e nomes aceite-e1..e3', () => {
  const s = ler(`${EXEC}/referencia/dispatch.md`);
  for (const t of ['decisor', 'aceite-e1', 'aceite-e2', 'aceite-e3']) assert.ok(s.includes(t), `dispatch.md deve citar ${t}`);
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

test('release 0.19.0', () => {
  assert.equal(JSON.parse(ler('package.json')).version, '0.19.0');
  assert.equal(ler('base/VERSAO').trim(), '0.19.0');
  assert.match(ler('CHANGELOG.md'), /## \[0\.19\.0\] - 2026-12-11/);
});
