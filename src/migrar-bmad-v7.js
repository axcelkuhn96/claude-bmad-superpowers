// Migração opt-in BMAD 6 → 7 de UM projeto: `cbs instalar-bmad --migrar-v7`
// O CBS só faz backup + instala o v7 + setup headless; NADA é apagado (a limpeza do v6 é do `bmad setup`
// e a conversão de epics/sprint-status é do `bmad migrate method`, ambos conduzidos por agente).
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DIR_BACKUPS_BMAD, existe } from './caminhos.js';
import { detectarBmad, argvBmadV7, preflightV7, registrarProjetoBmad } from './bmad.js';
import { configurarBmadV7 } from './bmad-v7.js';

// o que o instalador v7 pode sobrescrever/tocar e o que o setup pode limpar
const ALVOS = ['_bmad', '_bmad-output', path.join('.claude', 'skills'), 'skills-lock.json'];

function gitStatus(dir) {
  return new Promise((resolve, reject) => {
    execFile('git', ['status', '--porcelain', '--', ...ALVOS], { cwd: dir, maxBuffer: 16 * 1024 * 1024 }, (err, out) => {
      if (err) reject(err);
      else resolve(String(out).split('\n').filter(Boolean));
    });
  });
}

// artefatos v6 que o `bmad migrate method` converte (epics*.md, sprint-status.yaml em _bmad-output)
async function contarArtefatosV6(dir) {
  let n = 0;
  async function varrer(d) {
    let ents;
    try {
      ents = await fs.readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (e.isDirectory()) await varrer(path.join(d, e.name));
      else if (/^epics.*\.md$/i.test(e.name) || e.name === 'sprint-status.yaml') n++;
    }
  }
  await varrer(path.join(dir, '_bmad-output'));
  return n;
}

function rotuloTempo() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

export async function migrarBmadV7(dir, {
  rodar,
  preflight = preflightV7,
  configurar = configurarBmadV7,
  dirBackups = DIR_BACKUPS_BMAD,
} = {}) {
  const info = await detectarBmad(dir);
  if (!info) {
    console.error(`✗ ${dir}: sem BMAD. Nada a migrar (use \`cbs instalar-bmad\` pra instalar o BMAD 7).`);
    return false;
  }
  if (info.major === 7) {
    console.error(`✗ ${dir}: já é v7${info.legadoV6 ? " (com resto do v6: rode 'bmad setup' no projeto pra limpar)" : ''}. Nada a migrar.`);
    return false;
  }
  if (info.major !== 6) {
    console.error(`✗ ${dir}: instalação do BMAD em estado indeterminado. Nada foi feito.`);
    return false;
  }

  let sujos;
  try {
    sujos = await gitStatus(dir);
  } catch {
    console.error(`✗ ${dir}: não é um repositório git (ou o git falhou). A migração exige git pra você poder reverter; nada foi feito.`);
    return false;
  }
  if (sujos.length > 0) {
    console.error('✗ Há alterações não commitadas em _bmad/, _bmad-output/, .claude/skills/ ou skills-lock.json.');
    console.error('  Commite ou guarde (git stash) antes de migrar. Arquivos:');
    for (const l of sujos) console.error(`    ${l}`);
    return false;
  }

  const pre = await preflight();
  if (pre.erro) {
    console.error(`✗ ${pre.erro}`);
    return false;
  }

  const artefatos = await contarArtefatosV6(dir);
  const backup = path.join(dirBackups, `${path.basename(dir)}-${rotuloTempo()}`);
  await fs.mkdir(backup, { recursive: true });
  for (const alvo of ALVOS) {
    const origem = path.join(dir, alvo);
    if (await existe(origem)) await fs.cp(origem, path.join(backup, alvo), { recursive: true });
  }
  console.log(`✓ Backup do BMAD 6 em ${backup}`);

  try {
    await rodar('npx', argvBmadV7(dir), { cwd: dir });
  } catch (e) {
    console.error(`\n✗ Instalação do BMAD 7 falhou: ${e.message}`);
    console.error(`  Backup: ${backup}`);
    console.error('  projeto continua v6 (skills v7 podem ter sobrescrito as de mesmo nome;');
    console.error(`  restaure de ${path.join(backup, '.claude', 'skills')} se quiser voltar).`);
    return false;
  }
  try {
    await configurar(dir);
  } catch (e) {
    console.error(`\n✗ ${e.message}`);
    console.error(`  As skills v7 foram instaladas; backup do v6: ${backup}`);
    console.error('  Rode `cbs instalar-bmad --update` pra refazer o setup.');
    return false;
  }
  await registrarProjetoBmad(dir);

  console.log('\n✓ BMAD 7 instalado e configurado. Faltam 2 passos no Claude Code, conduzidos pelo BMad Agent (pedem sua aprovação):');
  console.log("  1) 'bmad setup' — limpa o que sobrou do v6 (com backup próprio .v6-v7-migration-backup-*)");
  if (artefatos > 0) {
    console.log(`  2) 'bmad migrate method' — converte ${artefatos} arquivo(s) (epics*.md / sprint-status.yaml) em _bmad-output na árvore de tickets do v7`);
  } else {
    console.log('  (sem epics*.md nem sprint-status.yaml em _bmad-output: não há artefatos a converter)');
  }
  console.log(`  Backup do v6: ${backup}`);
  return true;
}
