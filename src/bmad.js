// Detecção, registro e atualização de projetos com BMAD
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ARQ_PROJETOS_BMAD, existe, garantirDir } from './caminhos.js';

// BMAD 6.x instala em _bmad/ (+ _bmad-output/ e .claude/skills/bmad-*)
const CANDIDATOS_BMAD = ['_bmad'];
export const BMAD_V6_PKG = 'bmad-method@6.12.4';
// idioma dos agentes e dos documentos gerados pelo BMAD (default do BMAD é English)
export const IDIOMA_BMAD = 'pt-BR';

// argv do npx pro instalador v6 (sempre com versão fixa: sem versão o npx resolve a 7.x)
// 'install' = máximo não-interativo; `actionFlag` permite reinstalar sobre existente (--action update)
export function argvBmadV6(acao, dir, actionFlag = acao) {
  if (acao === 'uninstall') return ['--yes', BMAD_V6_PKG, 'uninstall', '--directory', dir, '--yes'];
  if (acao === 'update') {
    return ['--yes', BMAD_V6_PKG, 'install', '--action', 'update', '--directory', dir, '--tools', 'claude-code', '--yes'];
  }
  return [
    '--yes', BMAD_V6_PKG, 'install',
    '--directory', dir,
    '--action', actionFlag,
    '--tools', 'claude-code',
    '--modules', 'bmm,core',
    '--communication-language', IDIOMA_BMAD,
    '--document-output-language', IDIOMA_BMAD,
    '--yes',
  ];
}

export const ARQ_MANIFEST_BMAD = path.join('_bmad', '_config', 'manifest.yaml');

export async function temBmadAqui(dir) {
  for (const c of CANDIDATOS_BMAD) {
    const p = path.join(dir, c);
    if (await existe(p)) return p;
  }
  return null;
}

// versão do BMAD instalado em `dir` (lê installation.version do manifest; sem dependência de yaml)
export async function versaoBmadEm(dir) {
  try {
    const txt = await fs.readFile(path.join(dir, ARQ_MANIFEST_BMAD), 'utf8');
    const m = txt.match(/^installation:\s*\n(?:[ \t]+.*\n)*?[ \t]+version:[ \t]*["']?([^"'\s]+)/m);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export async function listarProjetosBmad() {
  if (!(await existe(ARQ_PROJETOS_BMAD))) return [];
  const txt = await fs.readFile(ARQ_PROJETOS_BMAD, 'utf8');
  return txt.split('\n').map((l) => l.trim()).filter(Boolean);
}

export async function registrarProjetoBmad(dir) {
  await garantirDir(path.dirname(ARQ_PROJETOS_BMAD));
  const atuais = await listarProjetosBmad();
  if (atuais.includes(dir)) return;
  atuais.push(dir);
  await fs.writeFile(ARQ_PROJETOS_BMAD, atuais.join('\n') + '\n', 'utf8');
}

function rodarHerdandoTerminal(comando, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(comando, args, { stdio: 'inherit', ...opts });
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`exit code ${code}`))));
    child.on('error', reject);
  });
}

export async function atualizarBmadEmProjeto(dir) {
  if (!(await existe(dir))) {
    console.log(`⚠  ${dir}: diretório não existe mais. Pulando.`);
    return false;
  }
  if (!(await temBmadAqui(dir))) {
    console.log(`⚠  ${dir}: BMAD não detectado. Pulando.`);
    return false;
  }
  console.log(`\n→ Atualizando BMAD em ${dir}...`);
  try {
    await rodarHerdandoTerminal('npx', argvBmadV6('update', dir), { cwd: dir });
    console.log(`✓ BMAD atualizado em ${dir}\n`);
    return true;
  } catch (e) {
    console.log(`⚠  Falha em ${dir}: ${e.message}\n`);
    return false;
  }
}

export async function limparProjetosInvalidos() {
  const lista = await listarProjetosBmad();
  const validos = [];
  const removidos = [];
  for (const p of lista) {
    if (await existe(p)) validos.push(p);
    else removidos.push(p);
  }
  if (removidos.length > 0) {
    await fs.writeFile(ARQ_PROJETOS_BMAD, validos.join('\n') + (validos.length ? '\n' : ''), 'utf8');
  }
  return { validos, removidos };
}
