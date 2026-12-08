import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { mesclarRegrasIdioma, respostasPadrao, configurarBmadV7 } from '../src/bmad-v7.js';

test('rules.toml: cria do zero com 2 regras pt-BR', () => {
  const { texto, mudou } = mesclarRegrasIdioma(null);
  assert.ok(mudou);
  assert.match(texto, /id = "cbs-idioma-ptbr-agentes"[\s\S]*match = "bmad-agent-\*"[\s\S]*\[rules\.agent\]/);
  assert.match(texto, /id = "cbs-idioma-ptbr-workflows"[\s\S]*match = "bmad-\*"[\s\S]*\[rules\.workflow\]/);
  assert.match(texto, /português do Brasil \(pt-BR\)/);
});
test('rules.toml: idempotente e preserva regra alheia', () => {
  const alheio = '[[rules]]\nid = "time"\nmatch = "bmad-*"\n';
  const r1 = mesclarRegrasIdioma(alheio);
  assert.ok(r1.texto.startsWith(alheio));
  assert.ok(r1.mudou);
  assert.equal(mesclarRegrasIdioma(r1.texto).mudou, false);
  assert.equal(mesclarRegrasIdioma(r1.texto).texto, r1.texto);
});
test('respostas só das perguntas pendentes, com o default', () => {
  const t = respostasPadrao([{ module: 'method', key: 'repo_topology', default: 'monorepo' },
                             { module: 'core-tools', key: 'design_system', default: '' }]);
  assert.match(t, /\[modules\."method"\]\n"repo_topology" = "monorepo"/);
  assert.match(t, /\[modules\."core-tools"\]\n"design_system" = ""/);
  assert.equal(respostasPadrao([]), null);
});
test('respostas escapam aspas e barra invertida', () => {
  const t = respostasPadrao([{ module: 'm', key: 'k', default: 'a"b\\c' }]);
  assert.match(t, /"k" = "a\\"b\\\\c"/);
});

async function fixtureV7() {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-v7setup-'));
  await fs.mkdir(path.join(d, '.claude/skills/bmad/scripts'), { recursive: true });
  await fs.writeFile(path.join(d, '.claude/skills/bmad/SKILL.md'), 'x');
  return d;
}

test('configurarBmadV7: lista perguntas, roda setup com respostas, grava rules', async () => {
  const d = await fixtureV7();
  const chamadas = [];
  let respostasArq = null;
  let conteudoRespostas = null;
  let modo = null;
  let modoDir = null;
  const rodar = async (cmd, args) => {
    chamadas.push([cmd, ...args]);
    if (args.includes('--module-answers')) {
      respostasArq = args[args.indexOf('--module-answers') + 1];
      conteudoRespostas = await fs.readFile(respostasArq, 'utf8');
      modo = (await fs.stat(respostasArq)).mode & 0o777;
      modoDir = (await fs.stat(path.dirname(respostasArq))).mode & 0o777;
    }
    return args.includes('--list-config-questions')
      ? '[{"module":"method","key":"repo_topology","default":"monorepo"}]'
      : '{"status":"created"}';
  };
  const logs = [];
  await configurarBmadV7(d, { rodar, log: (m) => logs.push(m) });
  assert.equal(chamadas.length, 2);
  assert.equal(chamadas[0][0], 'uv');
  assert.ok(chamadas[0].includes('--list-config-questions'));
  assert.ok(chamadas[1].includes('--module-answers'));
  assert.ok(!chamadas[1].includes('--list-config-questions'));
  assert.match(conteudoRespostas, /"repo_topology" = "monorepo"/);
  await assert.rejects(fs.access(respostasArq), 'arquivo de respostas apagado');
  await assert.rejects(fs.access(path.dirname(respostasArq)), 'dir privado apagado');
  if (process.platform !== 'win32') {
    assert.equal(modo, 0o600);
    assert.equal(modoDir, 0o700);
  }
  const rules = await fs.readFile(path.join(d, '_bmad/custom/rules.toml'), 'utf8');
  assert.match(rules, /cbs-idioma-ptbr-agentes/);
  assert.match(logs.join('\n'), /repo_topology/);
  assert.match(logs.join('\n'), /bmad, mudar configuração/);
});

test('configurarBmadV7: sem perguntas pendentes não passa --module-answers', async () => {
  const d = await fixtureV7();
  const chamadas = [];
  const rodar = async (cmd, args) => {
    chamadas.push(args);
    return args.includes('--list-config-questions') ? '[]' : '{"status":"updated"}';
  };
  await configurarBmadV7(d, { rodar, log: () => {} });
  assert.ok(!chamadas[1].includes('--module-answers'));
});

test('configurarBmadV7: erro do setup lança e não grava rules', async () => {
  const d = await fixtureV7();
  const rodar = async (cmd, args) => {
    if (args.includes('--list-config-questions')) return '[]';
    throw new Error('exit code 1');
  };
  await assert.rejects(configurarBmadV7(d, { rodar, log: () => {} }), /setup/i);
  await assert.rejects(fs.access(path.join(d, '_bmad/custom/rules.toml')));
});

test('configurarBmadV7: preserva rules.toml existente (idempotente)', async () => {
  const d = await fixtureV7();
  await fs.mkdir(path.join(d, '_bmad/custom'), { recursive: true });
  await fs.writeFile(path.join(d, '_bmad/custom/rules.toml'), '[[rules]]\nid = "time"\nmatch = "bmad-*"\n');
  const rodar = async (cmd, args) => (args.includes('--list-config-questions') ? '[]' : '{}');
  await configurarBmadV7(d, { rodar, log: () => {} });
  const um = await fs.readFile(path.join(d, '_bmad/custom/rules.toml'), 'utf8');
  assert.ok(um.startsWith('[[rules]]\nid = "time"'));
  await configurarBmadV7(d, { rodar, log: () => {} });
  assert.equal(await fs.readFile(path.join(d, '_bmad/custom/rules.toml'), 'utf8'), um);
});
