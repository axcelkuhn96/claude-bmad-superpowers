// Resolução cross-platform de caminhos
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const RAIZ_PACOTE = path.resolve(__dirname, '..');
export const RAIZ_BASE = path.join(RAIZ_PACOTE, 'base');
export const ARQ_VERSAO = path.join(RAIZ_BASE, 'VERSAO');

export const HOME = os.homedir();
export const RAIZ_CLAUDE = path.join(HOME, '.claude');
export const DIR_SKILLS = path.join(RAIZ_CLAUDE, 'skills');
export const DIR_COMMANDS = path.join(RAIZ_CLAUDE, 'commands');
export const DIR_PERSONAS = path.join(RAIZ_CLAUDE, 'personas');
export const DIR_SCRIPTS = path.join(RAIZ_CLAUDE, 'scripts');
export const DIR_AGENTS = path.join(RAIZ_CLAUDE, 'agents');
export const DIR_HOOKS = path.join(RAIZ_CLAUDE, 'hooks');
export const ARQ_SETTINGS = path.join(RAIZ_CLAUDE, 'settings.json');
export const DIR_OVERRIDES = path.join(RAIZ_CLAUDE, 'cbs-overrides');
export const ARQ_VERSAO_INSTALADA = path.join(DIR_OVERRIDES, '.versao-instalada');
export const ARQ_PROJETOS_BMAD = path.join(DIR_OVERRIDES, '.projetos-bmad');
export const DIR_BACKUPS_BMAD = path.join(DIR_OVERRIDES, 'backups', 'bmad-v6');

export const MARCADOR = 'claude-bmad-superpowers:base';

// skills de terceiros embarcadas sem alteração (MIT): destino sem marcador só é sobrescrito se for idêntico ao do pacote
export const SKILLS_VENDORIZADAS = ['dashboard-design'];

export async function preservarVendorizadoDivergente(origem, destino, dirSkills = DIR_SKILLS) {
  const rel = path.relative(dirSkills, destino).split(path.sep);
  if (!SKILLS_VENDORIZADAS.includes(rel[0])) return false;
  let atual;
  try { atual = await fs.readFile(destino, 'utf8'); } catch { return false; }
  if (atual.includes(MARCADOR)) return false;
  return atual.trimEnd() !== (await fs.readFile(origem, 'utf8')).trimEnd();
}

export async function lerVersaoPacote() {
  try {
    const v = await fs.readFile(ARQ_VERSAO, 'utf8');
    return v.trim();
  } catch {
    return '0.0.0';
  }
}

export async function lerVersaoInstalada() {
  try {
    const v = await fs.readFile(ARQ_VERSAO_INSTALADA, 'utf8');
    return v.trim();
  } catch {
    return null;
  }
}

export async function garantirDir(p) {
  await fs.mkdir(p, { recursive: true });
}

export async function existe(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
