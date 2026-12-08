// BMAD 7: setup headless (`bmad setup` sem agente) e idioma pt-BR via _bmad/custom/rules.toml
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { argvSetupV7, detectarBmad, BMAD_V7_REF } from './bmad.js';

const ID_AGENTES = 'cbs-idioma-ptbr-agentes';
const ID_WORKFLOWS = 'cbs-idioma-ptbr-workflows';
const FATO_IDIOMA = 'Converse com o usuário e escreva todos os documentos gerados em português do Brasil (pt-BR), '
  + 'salvo se o usuário pedir outro idioma. Mantenha em inglês só código, identificadores, caminhos e comandos.';

function toml(s) {
  return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

// o glob do BMAD (fnmatch) não tem negação: "bmad-* menos bmad-agent-*" vira classes de caractere
// (agent skills têm [workflow] sem as mesmas chaves e gerariam `unmatched-rule-key` no --check)
const MATCH_WORKFLOWS = ['bmad-[!a]*', 'bmad-a[!g]*', 'bmad-ag[!e]*', 'bmad-age[!n]*', 'bmad-agen[!t]*', 'bmad-agent[!-]*'];

function blocoRegra(id, match, tabela) {
  const casa = Array.isArray(match) ? `[${match.map(toml).join(', ')}]` : toml(match);
  return `[[rules]]\nid = ${toml(id)}\nmatch = ${casa}\n\n[rules.${tabela}]\npersistent_facts = [${toml(FATO_IDIOMA)}]\n`;
}

// v7 não tem as chaves communication_language/document_output_language do v6: o idioma vira regra
// persistente (`_bmad/custom/rules.toml`). Idempotente; nunca mexe em regra de outra pessoa
// (a regra do próprio CBS é identificada pelo id e, se veio de uma versão anterior, é substituída).
export function mesclarRegrasIdioma(existente) {
  let base = existente ?? '';
  let mudou = false;
  const faltando = [];
  for (const [id, match, tabela] of [
    [ID_AGENTES, 'bmad-agent-*', 'agent'],
    [ID_WORKFLOWS, MATCH_WORKFLOWS, 'workflow'],
  ]) {
    const bloco = blocoRegra(id, match, tabela);
    if (!base.includes(`id = "${id}"`)) {
      faltando.push(bloco);
      continue;
    }
    const re = new RegExp(`\\[\\[rules\\]\\]\\s*\\nid = "${id}"[\\s\\S]*?(?=\\n\\[\\[rules\\]\\]|$)`);
    const atual = base.match(re);
    if (atual && atual[0].trimEnd() !== bloco.trimEnd()) {
      base = base.replace(re, () => bloco.trimEnd() + (atual[0].endsWith('\n') ? '\n' : ''));
      mudou = true;
    }
  }
  if (faltando.length === 0) return { texto: base, mudou };
  const sep = base === '' ? '' : (base.endsWith('\n') ? '\n' : '\n\n');
  return { texto: base + sep + faltando.join('\n'), mudou: true };
}

// TOML de respostas (--module-answers) com o default de cada pergunta pendente; null se não há nenhuma
export function respostasPadrao(perguntas) {
  if (!perguntas || perguntas.length === 0) return null;
  const porModulo = new Map();
  for (const p of perguntas) {
    if (!porModulo.has(p.module)) porModulo.set(p.module, []);
    porModulo.get(p.module).push(p);
  }
  const partes = [];
  for (const [modulo, qs] of porModulo) {
    partes.push(`[modules.${toml(modulo)}]\n` + qs.map((q) => `${toml(q.key)} = ${toml(q.default ?? '')}`).join('\n') + '\n');
  }
  return partes.join('\n');
}

function rodarCapturando(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 16 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim() || err.message));
      else resolve(String(stdout));
    });
  });
}

function parseJson(txt, rotulo) {
  try {
    return JSON.parse(txt);
  } catch {
    throw new Error(`setup do BMAD 7: saída inesperada em ${rotulo}: ${String(txt).slice(0, 200)}`);
  }
}

const MSG_REINSTALAR = 'rode `cbs instalar-bmad --update` pra reinstalar o BMAD 7 fixado';

// Só executa o setup.py que o instalador fixado escreveu: skills-lock.json do projeto aponta BMAD-METHOD@BMAD_V7_REF,
// e <skillBmad>/scripts/setup.py é arquivo regular (não symlink) dentro da raiz de skills do projeto.
async function verificarSetupV7(info, dir) {
  let lock;
  try { lock = JSON.parse(await fs.readFile(path.join(dir, 'skills-lock.json'), 'utf8')); } catch { lock = null; }
  const entrada = lock?.skills?.bmad;
  if (!entrada || !/BMAD-METHOD$/.test(String(entrada.source ?? '')) || entrada.ref !== BMAD_V7_REF) {
    throw new Error(`setup do BMAD 7: skills-lock.json ausente ou sem BMAD-METHOD@${BMAD_V7_REF}; ${MSG_REINSTALAR}`);
  }
  const setup = path.join(info.skillBmad, 'scripts', 'setup.py');
  const st = await fs.lstat(setup).catch(() => null);
  if (!st || !st.isFile() || st.isSymbolicLink()) {
    throw new Error(`setup do BMAD 7: ${setup} ausente ou não é arquivo regular (symlink recusado); ${MSG_REINSTALAR}`);
  }
  const raiz = await fs.realpath(path.join(dir));
  const skills = await fs.realpath(info.rootSkills);
  const real = await fs.realpath(setup);
  if (!skills.startsWith(raiz + path.sep) || !real.startsWith(skills + path.sep)) {
    throw new Error(`setup do BMAD 7: setup.py fora da raiz de skills do projeto; ${MSG_REINSTALAR}`);
  }
}

// Roda o setup do BMAD 7 sem agente e grava o idioma pt-BR.
// NOTA: o BMAD, conduzido por agente, perguntaria cada configuração; aqui o CBS ACEITA OS DEFAULTS
// em nome do usuário (e mostra o que gravou, com o caminho pra mudar depois).
export async function configurarBmadV7(dir, { rodar = rodarCapturando, log = console.log } = {}) {
  const info = await detectarBmad(dir);
  if (!info || info.major !== 7) throw new Error(`setup do BMAD 7: ${dir} não tem BMAD 7 instalado`);
  await verificarSetupV7(info, dir);
  // cwd neutro e privado: pyproject.toml/uv.toml/.python-version do projeto não influenciam o uv (+ --no-project/--no-config)
  const cwdNeutro = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-uv-'));
  try {
    return await executarSetupV7(dir, info, (args) => rodar('uv', args, { cwd: cwdNeutro }), log);
  } finally {
    await fs.rm(cwdNeutro, { recursive: true, force: true });
  }
}

async function executarSetupV7(dir, info, exec, log) {

  const perguntas = parseJson(await exec([...argvSetupV7(info, dir), '--list-config-questions']), '--list-config-questions');
  const respostas = respostasPadrao(perguntas);
  let dirRespostas = null;
  let saida;
  try {
    let arqRespostas = null;
    if (respostas) {
      // dir privado (mkdtemp, 0700) + arquivo 0600 criado só se não existir: sem symlink/TOCTOU em /tmp
      dirRespostas = await fs.mkdtemp(path.join(os.tmpdir(), 'cbs-bmad-'));
      arqRespostas = path.join(dirRespostas, 'respostas.toml');
      await fs.writeFile(arqRespostas, respostas, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    }
    try {
      saida = await exec(argvSetupV7(info, dir, arqRespostas));
    } catch (e) {
      throw new Error(`setup do BMAD 7 falhou: ${e.message}`);
    }
  } finally {
    if (dirRespostas) await fs.rm(dirRespostas, { recursive: true, force: true });
  }
  const resultado = parseJson(saida, 'setup');
  if (resultado && (resultado.error || resultado.status === 'error')) {
    throw new Error(`setup do BMAD 7 falhou: ${resultado.error ?? JSON.stringify(resultado)}`);
  }

  const arqRules = path.join(dir, '_bmad', 'custom', 'rules.toml');
  let atual = null;
  try {
    atual = await fs.readFile(arqRules, 'utf8');
  } catch { /* não existe ainda */ }
  const { texto, mudou } = mesclarRegrasIdioma(atual);
  if (mudou) {
    await fs.mkdir(path.dirname(arqRules), { recursive: true });
    await fs.writeFile(arqRules, texto, 'utf8');
  }

  log('✓ BMAD 7 configurado (setup headless; idioma pt-BR em _bmad/custom/rules.toml)');
  if (perguntas.length > 0) {
    log('  O CBS aceitou os defaults das configurações pendentes:');
    for (const p of perguntas) log(`    ${p.module}.${p.key} = ${JSON.stringify(p.default ?? '')}`);
  }
  log("  pra mudar: no Claude Code, peça ao BMad Agent ('bmad, mudar configuração').");
  return { perguntas, resultado };
}
