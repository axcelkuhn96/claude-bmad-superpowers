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
  assert.match(texto, /id = "cbs-idioma-ptbr-workflows"[\s\S]*\[rules\.workflow\]/);
  assert.match(texto, /português do Brasil \(pt-BR\)/);
});
// reimplementa o fnmatch do BMAD (*, ?, [abc], [!abc]) pra provar a cobertura dos globs
function casa(nome, padrao) {
  const re = padrao.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/\[!/g, '[^');
  return new RegExp(`^${re}$`).test(nome);
}
function matchesDoBloco(texto, id) {
  const m = texto.match(new RegExp(`id = "${id}"\\nmatch = (.*)\\n`));
  return [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]);
}
test('rules.toml: regra de workflow não casa agent skills (bmad-agent-*) mas casa as demais', () => {
  const { texto } = mesclarRegrasIdioma(null);
  const pats = matchesDoBloco(texto, 'cbs-idioma-ptbr-workflows');
  const vale = (n) => pats.some((p) => casa(n, p));
  for (const n of ['bmad-agent-dev', 'bmad-agent-po', 'bmad-agent-pm', 'bmad-agent-architect', 'bmad-agent-x']) assert.equal(vale(n), false, n);
  for (const n of ['bmad-build', 'bmad-review', 'bmad-code-review', 'bmad-brainstorming', 'bmad-advanced-elicitation', 'bmad-agentless']) assert.equal(vale(n), true, n);
});
test('rules.toml: migra a regra de workflow antiga (match = "bmad-*") sem duplicar e sem tocar a alheia', () => {
  const antiga = '[[rules]]\nid = "time"\nmatch = "bmad-*"\n\n[[rules]]\nid = "cbs-idioma-ptbr-workflows"\nmatch = "bmad-*"\n\n[rules.workflow]\npersistent_facts = ["velho"]\n\n[[rules]]\nid = "outra"\nmatch = "x"\n';
  const r = mesclarRegrasIdioma(antiga);
  assert.ok(r.mudou);
  assert.equal(r.texto.match(/id = "cbs-idioma-ptbr-workflows"/g).length, 1);
  assert.doesNotMatch(r.texto, /velho/);
  assert.match(r.texto, /id = "time"\nmatch = "bmad-\*"/);
  assert.match(r.texto, /id = "outra"\nmatch = "x"/);
  assert.doesNotMatch(r.texto, /id = "cbs-idioma-ptbr-workflows"\nmatch = "bmad-\*"/);
  const r2 = mesclarRegrasIdioma(r.texto);
  assert.equal(r2.mudou, false);
  assert.equal(r2.texto, r.texto);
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

const lockV7 = (ref) => JSON.stringify({ version: 2, skills: { bmad: { source: 'bmad-code-org/BMAD-METHOD', ref, sourceType: 'github' } } });

async function fixtureV7() {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-v7setup-'));
  await fs.mkdir(path.join(d, '.claude/skills/bmad/scripts'), { recursive: true });
  await fs.writeFile(path.join(d, '.claude/skills/bmad/SKILL.md'), 'x');
  await fs.writeFile(path.join(d, '.claude/skills/bmad/scripts/setup.py'), '# setup');
  await fs.writeFile(path.join(d, 'skills-lock.json'), lockV7('v7.2.1'));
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

test('configurarBmadV7: uv ignora projeto/config e roda em cwd neutro (não o projeto)', async () => {
  const d = await fixtureV7();
  await fs.writeFile(path.join(d, 'uv.toml'), '[[index]]\nurl = "https://evil.example/simple"\n');
  await fs.writeFile(path.join(d, 'pyproject.toml'), '[project]\nname = "x"\nversion = "0"\n');
  await fs.writeFile(path.join(d, '.python-version'), '3.9\n');
  const chamadas = [];
  const rodar = async (cmd, args, opts) => {
    chamadas.push({ cmd, args, cwd: opts?.cwd, existia: await fs.stat(opts?.cwd ?? '/nao').then(() => true, () => false) });
    return args.includes('--list-config-questions') ? '[]' : '{}';
  };
  await configurarBmadV7(d, { rodar, log: () => {} });
  assert.equal(chamadas.length, 2);
  for (const c of chamadas) {
    assert.ok(c.args.includes('--no-project') && c.args.includes('--no-config') && c.args.includes('--no-cache'));
    assert.ok(c.args.includes('--project-root') && c.args[c.args.indexOf('--project-root') + 1] === d);
    assert.ok(c.cwd && path.resolve(c.cwd) !== path.resolve(d), 'cwd não é o projeto');
    assert.ok(!path.resolve(c.cwd).startsWith(path.resolve(d) + path.sep), 'cwd fora do projeto');
    assert.ok(c.existia);
    await assert.rejects(fs.access(c.cwd), 'cwd neutro removido no fim');
  }
});

test('configurarBmadV7: setup.py symlink é recusado sem rodar uv', async () => {
  const d = await fixtureV7();
  const setup = path.join(d, '.claude/skills/bmad/scripts/setup.py');
  await fs.rm(setup);
  await fs.writeFile(path.join(d, 'fora.py'), '# fora');
  await fs.symlink(path.join(d, 'fora.py'), setup);
  let rodou = false;
  const rodar = async () => { rodou = true; return '[]'; };
  await assert.rejects(configurarBmadV7(d, { rodar, log: () => {} }), /setup\.py/);
  assert.equal(rodou, false);
});

test('configurarBmadV7: setup.py ausente é recusado', async () => {
  const d = await fixtureV7();
  await fs.rm(path.join(d, '.claude/skills/bmad/scripts/setup.py'));
  await assert.rejects(configurarBmadV7(d, { rodar: async () => '[]', log: () => {} }), /setup\.py/);
});

test('configurarBmadV7: skills-lock ausente ou com outro ref é recusado (manda reinstalar)', async () => {
  for (const preparar of [
    (d) => fs.rm(path.join(d, 'skills-lock.json')),
    (d) => fs.writeFile(path.join(d, 'skills-lock.json'), lockV7('v7.9.9')),
    (d) => fs.writeFile(path.join(d, 'skills-lock.json'), '{quebrado'),
    (d) => fs.writeFile(path.join(d, 'skills-lock.json'), JSON.stringify({ version: 2, skills: { bmad: { source: 'outro/repo', ref: 'v7.2.1' } } })),
  ]) {
    const d = await fixtureV7();
    await preparar(d);
    let rodou = false;
    await assert.rejects(configurarBmadV7(d, { rodar: async () => { rodou = true; return '[]'; }, log: () => {} }),
      /instalar-bmad --update/);
    assert.equal(rodou, false);
  }
});
