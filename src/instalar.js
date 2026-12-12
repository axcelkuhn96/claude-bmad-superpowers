// Subcomando: instalar
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  RAIZ_BASE, DIR_SKILLS, DIR_COMMANDS, DIR_PERSONAS, DIR_SCRIPTS, DIR_AGENTS, DIR_HOOKS, DIR_OVERRIDES,
  ARQ_VERSAO_INSTALADA, ARQ_SETTINGS, MARCADOR, RAIZ_CLAUDE,
  garantirDir, lerVersaoPacote, existe, preservarVendorizadoDivergente,
} from './caminhos.js';
import { prevalidarHooks, aplicarHooks, gravarCaminhoNode } from './hooks-settings.js';
import { ehPkgHooksDev } from './remover.js';
import { tentarInstalarSuperpowers } from './superpowers.js';
import { instalarBmad } from './instalar-bmad.js';
import { temBmadAqui } from './bmad.js';

function rodapeParaArquivo(p, versao) {
  if (p.endsWith('.md')) return `\n\n<!-- ${MARCADOR} v${versao} — edite em ~/.claude/cbs-overrides/ pra não perder no /atualizar -->\n`;
  if (/\.m?js$/.test(p)) return `\n\n// ${MARCADOR} v${versao} — edite em ~/.claude/cbs-overrides/scripts/ pra não perder no /atualizar\n`;
  if (p.endsWith('.sh') || path.basename(p) === 'LICENSE') return `\n\n# ${MARCADOR} v${versao} — arquivo do pacote; o /atualizar sobrescreve\n`;
  return '';
}

function limparMarcadorAntigo(conteudo) {
  // remove qualquer rodapé/cabeçalho antigo com o marcador (forma .md `<!-- -->` ou .js `// ...`)
  const regex = new RegExp(`\\n*(<!--\\s*${MARCADOR}[^>]*-->|(?:#|//)\\s*${MARCADOR}[^\\n]*)\\n*`, 'g');
  return conteudo.replace(regex, '');
}

async function copiarComMarcador(origem, destino, versao) {
  const conteudo = await fs.readFile(origem, 'utf8');
  const limpo = limparMarcadorAntigo(conteudo).trimEnd();
  await garantirDir(path.dirname(destino));
  await fs.writeFile(destino, limpo + rodapeParaArquivo(destino, versao), 'utf8');
  if (/\.m?js$/.test(destino)) await fs.chmod(destino, 0o755);
}

// models.yml (modelo por papel) é do usuário: copia o default SÓ se não existir
export async function garantirModelsOverride() {
  const origem = path.join(RAIZ_BASE, 'config', 'models.yml');
  const destino = path.join(DIR_OVERRIDES, 'models.yml');
  if (!(await existe(origem))) return { acao: 'sem-default', destino };
  if (await existe(destino)) return { acao: 'preservado', destino };
  await garantirDir(DIR_OVERRIDES);
  await fs.copyFile(origem, destino);
  return { acao: 'criado', destino };
}

// hooks: arquivos com marcador (cbs-*.mjs — ESM pela extensão, sem package.json em ~/.claude/hooks —, launcher cbs-node.sh).
// `copiar` troca a política de cópia (o atualizar preserva arquivo sem marcador).
async function copiarHooks(origem, destino, versao, copiar) {
  for (const ent of await fs.readdir(origem, { withFileTypes: true })) {
    if (ent.isFile()) await copiar(path.join(origem, ent.name), path.join(destino, ent.name), versao);
  }
}

// Legado das builds 0.13-dev (antes do .mjs): cbs-*.js com marcador (sem marcador é do usuário e fica) e o
// package.json type:module byte-igual ao da dev, que quebra hooks .js CommonJS do usuário em ~/.claude/hooks.
async function apagarLegadoHooksDev(dir) {
  const apagados = [];
  for (const ent of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isFile() && /^cbs-[a-z-]+\.js$/.test(ent.name) && (await fs.readFile(p, 'utf8')).includes(MARCADOR)) {
      await fs.rm(p);
      apagados.push(ent.name);
    }
  }
  if (apagados.length) console.log(`→ hooks .js antigos removidos (agora .mjs): ${apagados.join(', ')}`);
  const pkg = path.join(dir, 'package.json');
  if (await ehPkgHooksDev(pkg)) {
    await fs.rm(pkg);
    console.log(`→ ${pkg} da 0.13-dev removido (os hooks CBS agora são .mjs e não precisam dele)`);
  }
}

// hooks globais (instalar e atualizar): copia, grava o node pro launcher e registra no settings.json.
// Sem --sem-hooks, prevalidarHooks já garantiu que nada aqui falha por caminho inseguro; com a flag, node
// inseguro só deixa de ser gravado (o launcher procura outro).
export async function instalarHooks(versao, semHooks, copiar = copiarComMarcador) {
  await copiarHooks(path.join(RAIZ_BASE, 'hooks'), DIR_HOOKS, versao, copiar);
  try {
    await gravarCaminhoNode(DIR_HOOKS);
  } catch (e) {
    if (!semHooks) throw e;
    console.log(`⚠  ${e.message} — .cbs-node-path não gravado; o launcher procura o node no PATH, nvm, fnm e volta.`);
  }
  if (semHooks) {
    // settings.json intocado pode ainda apontar pros cbs-*.js antigos: eles (e o package.json da dev) ficam
    console.log('(registro no settings.json pulado por --sem-hooks)');
    return { mudou: false, backup: null };
  }
  const r = await aplicarHooks(ARQ_SETTINGS, DIR_HOOKS);
  // só depois de o settings.json trocar as entradas .js pelas .mjs: nenhuma entrada fica apontando pra arquivo apagado
  await apagarLegadoHooksDev(DIR_HOOKS);
  return r;
}

async function copiarArvore(origemBase, destinoBase, versao) {
  const entradas = await fs.readdir(origemBase, { withFileTypes: true });
  for (const ent of entradas) {
    const origem = path.join(origemBase, ent.name);
    const destino = path.join(destinoBase, ent.name);
    if (ent.isDirectory()) {
      await copiarArvore(origem, destino, versao);
    } else if (ent.isFile()) {
      if (await preservarVendorizadoDivergente(origem, destino)) {
        console.log(`⚠  ${destino} difere do pacote e não tem marcador — preservado (apague-o para instalar a versão do pacote)`);
        continue;
      }
      await copiarComMarcador(origem, destino, versao);
    }
  }
}

export async function instalar(args = [], { instalarBmad: instalarBmadFn = instalarBmad } = {}) {
  console.log('🚀 claude-bmad-superpowers — instalando...\n');

  const versao = await lerVersaoPacote();
  console.log(`Versão do pacote: ${versao}`);
  const pularBmad = args.includes('--apenas-global') || args.includes('--skip-bmad');
  const pularSuperpowers = args.includes('--skip-superpowers');
  const semHooks = args.includes('--sem-hooks');
  // settings.json inválido ou caminho inseguro aborta ANTES de copiar qualquer coisa (SP-6)
  if (!semHooks) await prevalidarHooks(ARQ_SETTINGS, DIR_HOOKS);

  await garantirDir(RAIZ_CLAUDE);
  await garantirDir(DIR_SKILLS);
  await garantirDir(DIR_COMMANDS);
  await garantirDir(DIR_PERSONAS);
  await garantirDir(DIR_OVERRIDES);
  await garantirDir(path.join(DIR_OVERRIDES, 'skills'));
  await garantirDir(path.join(DIR_OVERRIDES, 'commands'));
  await garantirDir(path.join(DIR_OVERRIDES, 'personas'));
  await garantirDir(path.join(DIR_OVERRIDES, 'scripts'));
  await garantirDir(path.join(DIR_OVERRIDES, 'agents'));

  // copia skills
  const origemSkills = path.join(RAIZ_BASE, 'skills');
  if (await existe(origemSkills)) {
    console.log('→ Copiando skills...');
    await copiarArvore(origemSkills, DIR_SKILLS, versao);
  }

  // copia commands
  const origemCmds = path.join(RAIZ_BASE, 'commands');
  if (await existe(origemCmds)) {
    console.log('→ Copiando commands...');
    await copiarArvore(origemCmds, DIR_COMMANDS, versao);
  }

  // copia personas (rulebooks de domínio injetados nos subagents)
  const origemPersonas = path.join(RAIZ_BASE, 'personas');
  if (await existe(origemPersonas)) {
    console.log('→ Copiando personas de domínio...');
    await copiarArvore(origemPersonas, DIR_PERSONAS, versao);
  }

  // copia scripts (ex.: gate-seguranca.js, rodado pelos reviewers de segurança)
  const origemScripts = path.join(RAIZ_BASE, 'scripts');
  if (await existe(origemScripts)) {
    console.log('→ Copiando scripts...');
    await copiarArvore(origemScripts, DIR_SCRIPTS, versao);
  }

  // copia agentes (subagentes cbs-* referenciados por papel em models.yml)
  const origemAgents = path.join(RAIZ_BASE, 'agents');
  if (await existe(origemAgents)) {
    console.log('→ Copiando agentes cbs-*...');
    await copiarArvore(origemAgents, DIR_AGENTS, versao);
  }

  // hooks globais (cbs-*.mjs + launcher) + node do instalador pro launcher + merge idempotente no settings.json
  if (await existe(path.join(RAIZ_BASE, 'hooks'))) {
    console.log('→ Copiando hooks cbs-*...');
    const r = await instalarHooks(versao, semHooks);
    if (!semHooks) {
      console.log(r.mudou
        ? `→ settings.json: hooks CBS registrados${r.backup ? ` (backup em ${r.backup})` : ''}`
        : '✓ settings.json: hooks CBS já registrados.');
    }
  }

  // models.yml default → cbs-overrides/ (nunca sobrescreve)
  const models = await garantirModelsOverride();
  if (models.acao === 'criado') console.log('→ Criando cbs-overrides/models.yml (modelo por papel, default do pacote)...');
  else if (models.acao === 'preservado') console.log('✓ cbs-overrides/models.yml já existe — preservado.');

  // registra versão
  await fs.writeFile(ARQ_VERSAO_INSTALADA, versao + '\n', 'utf8');

  // copia README de overrides (apenas na primeira vez)
  const readmeOverrides = path.join(DIR_OVERRIDES, 'README.md');
  if (!(await existe(readmeOverrides))) {
    const conteudo = `# cbs-overrides

Este diretório é **seu**. O \`npx claude-bmad-superpowers atualizar\` nunca toca nele.

Use pra customizar skills/commands do pacote sem perder no update:

\`\`\`
~/.claude/cbs-overrides/
├── skills/<nome>/SKILL.md   ← substitui ou complementa o base
├── commands/<nome>.md       ← substitui o base
├── personas/<caminho>.md    ← substitui personas/ (ponytail, dominios/, review/)
├── scripts/<nome>.js        ← substitui scripts/ (gate-seguranca.js)
├── agents/cbs-<papel>.md    ← substitui um agente cbs-* (modelo, effort, tools, prompt)
└── models.yml               ← agente/modelo por papel (claude: e codex:)
\`\`\`

Convenção: se você criar um arquivo aqui com o mesmo caminho relativo de um arquivo do base, ele tem prioridade.
`;
    await fs.writeFile(readmeOverrides, conteudo, 'utf8');
  }

  console.log('━━━ Etapa 1/3: skills e commands ━━━ ✓\n');

  // ━━━ Etapa 2: plugin Superpowers ━━━
  if (!pularSuperpowers) {
    console.log('━━━ Etapa 2/3: plugin Superpowers ━━━');
    await tentarInstalarSuperpowers();
  } else {
    console.log('(Superpowers pulado por --skip-superpowers)\n');
  }

  // ━━━ Etapa 3: BMAD no diretório atual ━━━
  let falhouBmad = false;
  if (!pularBmad) {
    const cwd = process.cwd();
    const jaTem = await temBmadAqui(cwd);
    console.log(`━━━ Etapa 3/3: BMAD em ${cwd} ━━━`);
    if (jaTem) {
      console.log(`✓ BMAD já instalado em ${cwd} (${jaTem}).`);
      console.log('  Pra atualizar: npx claude-bmad-superpowers atualizar --auto-bmad\n');
    } else {
      console.log('BMAD é per-project (escreve em _bmad/, _bmad-output/ e nas skills bmad-* do projeto; v7 por padrão, --v6 pra manter a 6.12)');
      console.log('');
      try {
        const exitAntes = process.exitCode;
        process.exitCode = undefined;
        await instalarBmadFn([]);
        if (process.exitCode === 1) falhouBmad = true;
        else process.exitCode = exitAntes;
      } catch (e) {
        falhouBmad = true;
        process.exitCode = 1;
        console.log(`⚠  Erro ao instalar BMAD: ${e.message}`);
        console.log('   Você pode rodar depois:  npx claude-bmad-superpowers instalar-bmad\n');
      }
    }
  } else {
    console.log('(BMAD pulado por --apenas-global / --skip-bmad)');
    console.log('Pra instalar BMAD num projeto depois:  cd <projeto> && npx claude-bmad-superpowers instalar-bmad\n');
  }

  if (falhouBmad) {
    console.error('✗ Instalação do BMAD falhou (causa na saída acima; ex.: Node < 22 ou uv ausente pro BMAD 7).');
    console.error('  Skills, commands e hooks do CBS foram instalados, mas a instalação NÃO está concluída.');
    console.error('  Saídas: instale o uv / Node 22 e rode `npx claude-bmad-superpowers instalar-bmad`,');
    console.error('  ou use o BMAD 6 com `npx claude-bmad-superpowers instalar-bmad --v6`.');
    return;
  }

  // mensagem final
  console.log(`
✓ Instalação concluída.

Use no dia a dia:
  /investigar <tema>     → discovery sem código
  /mapear <ideia>        → escopo grande vira mapa de decisões (wayfinder)
  /grelhar <tema>        → interrogatório até entendimento compartilhado
  /refinar <ideia>       → ideia vira prompt premium
  /executar <prompt>     → BMAD planeja, Superpowers implementa
  /piloto <ideia>        → fluxo completo (grelha + refina + executa)
  /handoff [foco]        → doc de continuação pra outra sessão

Verificar:    npx claude-bmad-superpowers status
Atualizar:    npx claude-bmad-superpowers atualizar
Mais BMAD:    cd <outro-projeto> && npx claude-bmad-superpowers instalar-bmad
`);
}
