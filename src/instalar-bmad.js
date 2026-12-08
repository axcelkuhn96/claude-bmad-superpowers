// Subcomando: instalar-bmad — roda no terminal do usuário (TTY real)
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import process from 'node:process';
import { registrarProjetoBmad, temBmadAqui, detectarBmad, argvBmadV6, argvBmadV7, preflightV7 } from './bmad.js';
import { configurarBmadV7 } from './bmad-v7.js';
import { migrarBmadV7 } from './migrar-bmad-v7.js';

function rodarHerdandoTerminal(comando, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(comando, args, { stdio: 'inherit', ...opts });
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
    child.on('error', reject);
  });
}

async function perguntar(pergunta) {
  const rl = readline.createInterface({ input, output });
  const resp = await rl.question(pergunta);
  rl.close();
  return resp.trim().toLowerCase();
}

// skills do BMAD instaladas no projeto (.claude/skills/bmad-*)
async function listarSkillsBmad(dir) {
  const dirSkills = path.join(dir, '.claude', 'skills');
  try {
    const ents = await fs.readdir(dirSkills, { withFileTypes: true });
    return ents.filter((e) => e.isDirectory() && e.name.startsWith('bmad-')).map((e) => path.join(dirSkills, e.name));
  } catch {
    return [];
  }
}

// flags do próprio CBS (não vão pro instalador)
const NOSSOS_FLAGS = new Set(['--force', '-f', '--update', '-u', '-y', '--sim', '--v6', '--migrar-v7']);
// flags que o instalador do BMAD 7 removeu (passá-las daria exit 2 sem instalar)
const FLAGS_REMOVIDAS_V7 = new Set([
  '--custom-source', '--set', '--list-options', '--user-name', '--communication-language',
  '--document-output-language', '--output-folder', '--channel', '--all-stable', '--all-next',
  '--next', '--pin', '--shims', '--no-shims',
]);

// extras do usuário pro instalador; no v7 descarta as flags removidas (e o valor solto que a acompanha)
function extrasDoUsuario(args, v7) {
  const extras = [];
  const descartadas = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (NOSSOS_FLAGS.has(a)) continue;
    const nome = a.split('=')[0];
    if (v7 && FLAGS_REMOVIDAS_V7.has(nome)) {
      descartadas.push(nome);
      if (!a.includes('=') && args[i + 1] !== undefined && !args[i + 1].startsWith('-')) i++;
      continue;
    }
    extras.push(a);
  }
  return { extras, descartadas };
}

// --force (só BMAD 6): desinstala via `bmad-method@6.12.4 uninstall` (apaga _bmad/ e .claude/skills/bmad-*,
// preserva _bmad-output/). Pede confirmação, a menos que -y/--sim. Só varre o que sobrar se o uninstall
// SAIU 0 (se falhou, não apaga nada).
async function desinstalarBmad(dir, existente, args, { rodar, tty }) {
  const skills = await listarSkillsBmad(dir);
  console.log('→ Reinstalação do zero vai apagar:');
  console.log(`     ${existente}`);
  console.log(`     ${skills.length} skill(s) bmad-* em ${path.join(dir, '.claude', 'skills')}`);
  console.log('   (_bmad-output/ e suas outras skills são preservados)');

  if (!args.includes('-y') && !args.includes('--sim')) {
    if (!tty) {
      throw new Error('--force precisa de confirmação; sem TTY, passe -y pra confirmar.');
    }
    const r = await perguntar('   Confirmar? [s/N] ');
    if (!r.startsWith('s')) {
      console.log('Cancelado. Nada foi apagado.');
      return false;
    }
  }

  try {
    await rodar('npx', argvBmadV6('uninstall', dir), { cwd: dir });
  } catch (e) {
    console.error(`✗ bmad-method uninstall falhou (${e.message}). Nada foi apagado; o projeto continua como estava.`);
    process.exitCode = 1;
    return false;
  }
  // o que sobrou (uninstall antigo, ou instalação parcial)
  if (await temBmadAqui(dir)) await fs.rm(existente, { recursive: true, force: true });
  for (const s of await listarSkillsBmad(dir)) await fs.rm(s, { recursive: true, force: true });
  console.log('✓ Instalação anterior removida.\n');
  return true;
}

export async function instalarBmad(args = [], deps = {}) {
  const {
    rodar = rodarHerdandoTerminal,
    cwd = process.cwd(),
    preflight = preflightV7,
    configurar = configurarBmadV7,
    tty = process.stdin.isTTY,
  } = deps;
  const dir = cwd;
  if (args.includes('--migrar-v7')) {
    const ok = await migrarBmadV7(dir, { rodar, preflight, configurar });
    if (!ok) process.exitCode = 1;
    return;
  }
  console.log(`📦 claude-bmad-superpowers — instalando BMAD em:\n   ${dir}\n`);

  const existente = await temBmadAqui(dir);
  const info = existente ? await detectarBmad(dir) : null;
  const querForce = args.includes('--force') || args.includes('-f');
  const querUpdate = args.includes('--update') || args.includes('-u');
  let acao = 'install';
  // major alvo: o que já existe no projeto; projeto novo = v7 (ou v6 com --v6)
  let major = info?.major ?? (args.includes('--v6') ? 6 : 7);

  if (existente) {
    console.log(`⚠  BMAD já existe em ${existente}.`);

    if (info?.major === 7 && querForce) {
      console.error('✗ BMAD 7 não tem uninstall: peça ao BMad Agent (no Claude Code: "bmad, remover módulo") ou use `npx skills remove`.');
      console.error('  Nada foi apagado.');
      process.exitCode = 1;
      return;
    }
    if (info?.major == null && (querForce || querUpdate)) {
      console.error('✗ Instalação do BMAD em estado indeterminado (_bmad/ sem manifest nem skill bmad). Nada foi feito.');
      process.exitCode = 1;
      return;
    }

    let escolha;
    if (querForce) {
      escolha = 'r'; // reinstalar do zero (só v6)
    } else if (querUpdate) {
      escolha = 'u';
    } else if (!tty || info?.major == null) {
      escolha = 'p'; // sem terminal não dá pra perguntar
    } else {
      escolha = await perguntar(info.major === 7
        ? '   [u]pdate / [p]ular? [p] '
        : '   [r]einstalar do zero / [u]pdate / [p]ular? [p] ');
      if (!escolha || (info.major === 7 && escolha.startsWith('r'))) escolha = 'p';
    }

    if (escolha.startsWith('p')) {
      console.log('Mantendo instalação existente. Apenas registrando o projeto.\n');
      await registrarProjetoBmad(dir);
      return;
    }
    if (escolha.startsWith('r')) {
      let apagou;
      try {
        apagou = await desinstalarBmad(dir, existente, args, { rodar, tty });
      } catch (e) {
        console.error(`✗ ${e.message}`);
        process.exitCode = 1;
        return;
      }
      if (!apagou) return;
      acao = 'install';
    } else if (escolha.startsWith('u')) {
      acao = 'update';
    }
  }

  const { extras, descartadas } = extrasDoUsuario(args, major === 7);
  if (descartadas.length > 0) {
    console.warn(`⚠  Flags descartadas (o instalador do BMAD 7 não as aceita mais): ${[...new Set(descartadas)].join(', ')}`);
  }

  let bmadArgs;
  if (major === 7) {
    const pre = await preflight();
    if (pre.erro) {
      console.error(`✗ ${pre.erro}`);
      process.exitCode = 1;
      return;
    }
    bmadArgs = argvBmadV7(dir);
  } else {
    // máximo não-interativo (flags conferidas em `npx bmad-method@6.12.4 install --help`; versão sempre fixa):
    // --directory <dir> (sem ele o BMAD pergunta o diretório mesmo com --yes e trava sem TTY)
    // --action install/update (NUNCA quick-update — pra IDE wiring funcionar)
    // --tools claude-code, --modules bmm,core, --communication-language / --document-output-language
    bmadArgs = argvBmadV6(acao === 'update' ? 'update' : 'install', dir);
  }
  bmadArgs.push(...extras);

  console.log(`→ Rodando: npx ${bmadArgs.join(' ')}\n`);
  try {
    await rodar('npx', bmadArgs, { cwd: dir });
  } catch (e) {
    console.error(`\n✗ Instalação do BMAD falhou: ${e.message}`);
    console.error(major === 7
      ? '  Verifique Node 22+, git e uv instalados (ou use --v6 pro BMAD 6).'
      : '  Verifique se você tem Node 18+ e git instalados.');
    process.exitCode = 1;
    return;
  }

  if (major === 7) {
    const v7 = await detectarBmad(dir);
    if (v7?.major !== 7) {
      console.log('\n⚠  Instalação rodou mas BMAD 7 não foi detectado (procurei .claude/skills/bmad/).');
      console.log('   Confira a saída acima.');
      process.exitCode = 1;
      return;
    }
    try {
      await configurar(dir);
    } catch (e) {
      console.error(`\n✗ ${e.message}`);
      console.error('  As skills foram instaladas; rode de novo `cbs instalar-bmad --update` pra refazer o setup.');
      await registrarProjetoBmad(dir);
      process.exitCode = 1;
      return;
    }
    await registrarProjetoBmad(dir);
    console.log(`\n✓ BMAD ${v7.versao ?? '7'} instalado em ${v7.rootSkills}`);
    console.log('✓ Projeto registrado em ~/.claude/cbs-overrides/.projetos-bmad');
    console.log('  Recomendado commitar skills-lock.json (trava as versões das skills).\n');
    console.log('Agentes BMAD 7 (skills bmad-agent-*):');
    console.log('  Mary (analyst) · John (pm) · Winston (architect) · Sally (ux-designer)');
    console.log('  Sofia (po) — stories e backlog');
    console.log('  Amelia (dev) — implementação (persona injetada nos subagents do /executar)');
    console.log('  bmad — ajuda, setup e configuração');
    console.log('\nAgora dentro do Claude Code, use:');
    console.log('  /refinar <ideia>     → vira prompt premium');
    console.log('  /executar <prompt>   → BMAD planeja, Superpowers implementa');
    console.log('  /piloto <ideia>      → fluxo completo');
    return;
  }

  // pós-instalação (BMAD 6)
  const detectado = await temBmadAqui(dir);
  if (detectado) {
    await registrarProjetoBmad(dir);
    const skills = await listarSkillsBmad(dir);
    console.log(`\n✓ BMAD instalado em ${detectado} (${skills.length} skills bmad-* em .claude/skills/)`);
    console.log(`✓ Projeto registrado em ~/.claude/cbs-overrides/.projetos-bmad\n`);
    console.log('Agentes BMAD (skills bmad-agent-*):');
    console.log('  @analyst      — discovery, mercado, problema');
    console.log('  @pm           — PRD, critérios de sucesso, MVP');
    console.log('  @architect    — decisões técnicas, padrões');
    console.log('  @ux-designer  — UX, fluxos, telas');
    console.log('  @dev          — implementação (persona injetada nos subagents do /executar)');
    console.log('  (QA e stories são workflows: bmad-review, bmad-create-epics-and-stories)');
    console.log('\nAgora dentro do Claude Code, use:');
    console.log('  /refinar <ideia>     → vira prompt premium');
    console.log('  /executar <prompt>   → BMAD planeja, Superpowers implementa');
    console.log('  /piloto <ideia>      → fluxo completo');
  } else {
    // o instalador do BMAD sai com 0 mesmo quando um prompt é cancelado (ex.: sem TTY)
    console.log('\n⚠  Instalação rodou mas BMAD não foi detectado (procurei _bmad/).');
    console.log('   Confira a saída acima.');
    process.exitCode = 1;
  }
}
