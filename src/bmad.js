// Detecção, registro e atualização de projetos com BMAD
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ARQ_PROJETOS_BMAD, existe, garantirDir } from './caminhos.js';

// BMAD 6.x instala em _bmad/ (+ _bmad-output/ e .claude/skills/bmad-*); BMAD 7 só em skills (+ _bmad/ após `bmad setup`)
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

// pastas onde o skills CLI do BMAD 7 pode gravar as skills (rootSkills)
const RAIZES_SKILLS_V7 = [path.join('.claude', 'skills'), path.join('.agents', 'skills')];

// versão do BMAD 7 (`[bmod] version = "x"` em bmod.toml da skill bmod-method)
export async function lerVersaoBmod(arq) {
  try {
    const txt = await fs.readFile(arq, 'utf8');
    const m = txt.match(/^\[bmod\][\s\S]*?^version\s*=\s*"([^"]+)"/m);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

// versão do BMAD 6 (installation.version do manifest; sem dependência de yaml)
async function lerVersaoManifestV6(dir) {
  try {
    const txt = await fs.readFile(path.join(dir, ARQ_MANIFEST_BMAD), 'utf8');
    const m = txt.match(/^installation:\s*\n(?:[ \t]+.*\n)*?[ \t]+version:[ \t]*["']?([^"'\s]+)/m);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

// detecta BMAD 6 ou 7 em `dir`:
//   v7 → { major: 7, versao, skillBmad, rootSkills, setupFeito, legadoV6 }
//   v6 → { major: 6, versao }; `_bmad/` sem marcador → { major: null }; nada → null
// v7 = skill `bmad` em .claude/skills (ou .agents/skills); v7 pode coexistir com resto de v6 (legadoV6)
export async function detectarBmad(dir) {
  const temManifestV6 = await existe(path.join(dir, ARQ_MANIFEST_BMAD));
  for (const raiz of RAIZES_SKILLS_V7) {
    const rootSkills = path.join(dir, raiz);
    const skillBmad = path.join(rootSkills, 'bmad');
    if (!(await existe(path.join(skillBmad, 'SKILL.md')))) continue;
    return {
      major: 7,
      versao: await lerVersaoBmod(path.join(rootSkills, 'bmod-method', 'bmod.toml')),
      skillBmad,
      rootSkills,
      setupFeito: await existe(path.join(dir, '_bmad', 'scripts', 'render_skill.py')),
      legadoV6: temManifestV6,
    };
  }
  if (temManifestV6) return { major: 6, versao: await lerVersaoManifestV6(dir) };
  if (await existe(path.join(dir, '_bmad'))) return { major: null };
  return null;
}

// caminho que indica BMAD no projeto: `_bmad/` ou, num v7 sem setup, a pasta da skill `bmad`
export async function temBmadAqui(dir) {
  for (const c of CANDIDATOS_BMAD) {
    const p = path.join(dir, c);
    if (await existe(p)) return p;
  }
  const info = await detectarBmad(dir);
  return info?.skillBmad ?? null;
}

// versão do BMAD instalado em `dir` (6 ou 7)
export async function versaoBmadEm(dir) {
  return (await detectarBmad(dir))?.versao ?? null;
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
