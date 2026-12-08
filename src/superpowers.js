// Detecção e instalação do plugin Superpowers
// IMPORTANTE: usamos execFile (não exec/shell) pra evitar injeção. Args vão como array.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { RAIZ_CLAUDE, ARQ_SETTINGS } from './caminhos.js';

const rodar = promisify(execFile);
const ARQ_PLUGINS = path.join(RAIZ_CLAUDE, 'plugins', 'installed_plugins.json');

export const SUPERPOWERS_CANONICO = 'superpowers@claude-plugins-official';
export const SUPERPOWERS_PISO = '7.0.2';

// nome exato do plugin: parte antes do '@' da chave (superpowers-chrome@... não é superpowers)
const nomeDaChave = (k) => k.split('@')[0].toLowerCase();

/** Compara versões "x.y.z" (sem dependência); retorna <0, 0 ou >0. Partes não numéricas valem 0. */
export function compararVersao(a, b) {
  const pa = String(a || '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Chaves "nome@marketplace" habilitadas (true) em enabledPlugins do settings.json do usuário. */
export async function chavesHabilitadas(nome) {
  try {
    const json = JSON.parse(await fs.readFile(ARQ_SETTINGS, 'utf8'));
    return Object.entries(json.enabledPlugins || {})
      .filter(([k, v]) => v === true && nomeDaChave(k) === nome.toLowerCase())
      .map(([k]) => k);
  } catch {
    return [];
  }
}

export async function temBinarioClaude() {
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  try {
    await rodar(cmd, ['claude']);
    return true;
  } catch {
    return false;
  }
}

/**
 * Detecta se Superpowers está instalado lendo o registry de plugins do Claude Code.
 * Estrutura: ~/.claude/plugins/installed_plugins.json — { plugins: { "nome@marketplace": [...] } }
 */
export async function plugInstalado(nome) {
  try {
    const buf = await fs.readFile(ARQ_PLUGINS, 'utf8');
    const json = JSON.parse(buf);
    const chaves = Object.keys(json.plugins || {});
    return chaves.some((k) => nomeDaChave(k) === nome.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Versões instaladas de um plugin: [{ chave, scope, version, projectPath, installPath }]
 * (o mesmo plugin pode aparecer em vários marketplaces/escopos)
 */
export async function versoesPlugin(nome) {
  try {
    const buf = await fs.readFile(ARQ_PLUGINS, 'utf8');
    const json = JSON.parse(buf);
    const out = [];
    for (const [chave, entradas] of Object.entries(json.plugins || {})) {
      if (nomeDaChave(chave) !== nome.toLowerCase()) continue;
      for (const e of Array.isArray(entradas) ? entradas : []) {
        out.push({ chave, scope: e.scope, version: e.version, projectPath: e.projectPath, installPath: e.installPath });
      }
    }
    return out;
  } catch {
    return [];
  }
}

const INSTRUCOES_SUPERPOWERS = `
   Pra instalar o Superpowers, dentro do Claude Code rode:

     /plugin install ${SUPERPOWERS_CANONICO}

   (mínimo ${SUPERPOWERS_PISO}; o marketplace claude-plugins-official já vem registrado no Claude Code)

   (a instalação via CLI fora do Claude Code não funciona pra plugins)
`;

export async function tentarInstalarSuperpowers() {
  if (await plugInstalado('superpowers')) {
    console.log('✓ Plugin Superpowers já está instalado.\n');
    return;
  }
  console.log('⚠  Plugin Superpowers não detectado em ~/.claude/plugins/.');
  console.log(INSTRUCOES_SUPERPOWERS);
}

export async function tentarAtualizarSuperpowers() {
  if (!(await plugInstalado('superpowers'))) {
    console.log('⚠  Plugin Superpowers não instalado.');
    console.log(INSTRUCOES_SUPERPOWERS);
    return;
  }
  console.log('→ Pra atualizar o Superpowers, dentro do Claude Code rode:');
  console.log(`     /plugin update ${SUPERPOWERS_CANONICO}\n`);
}
