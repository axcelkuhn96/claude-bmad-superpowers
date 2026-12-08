# Migração CBS → BMAD-METHOD 7.x + alinhamento Superpowers 7.0.2 — análise de impacto e plano

Data: 2026-12-08 · CBS 0.17.0 (`master` = `origin`, HEAD `8aeb8d6`) · alvo: **0.18.0**
Status: **só planejamento**. Nenhum código do CBS alterado, nada instalado em `~/.claude` nem em projeto, nada commitado.

> **Para quem executa:** use `superpowers:subagent-driven-development` (ou `superpowers:executing-plans`) task a task. Os passos usam checkbox (`- [ ]`).

**Goal:** fazer o CBS funcionar com BMAD 7.2.1 (instalar, atualizar, detectar, gerar stories, persona dev) sem quebrar os projetos registrados que estão em 6.12, e alinhar o CBS ao Superpowers 7.0.2.

**Architecture:** CBS passa a ser **bi-major**: detecta v6 ou v7 por projeto, mantém v6 em `bmad-method@6.12.4` (fixado) até migração **opt-in** por projeto, e usa v7 fixado (`bmad-method@7.2.1` + conteúdo `#v7.2.1`) com `bmad setup` headless via `setup.py`. Executor ganha uma referência `referencia/bmad.md` com os dois fluxos de stories.

**Tech Stack:** Node ESM (≥18 pro CBS; ≥22 só pra rodar o instalador v7), `node --test`, `uv` (requisito do BMAD 7), skills CLI da Vercel (dependência do instalador v7).

---

## 0. Fontes e evidência

| O quê | Onde (lido nesta sessão) |
|---|---|
| Instalador 7.2.1 (tarball npm, não executado) | `/tmp/claude-1000/s/871485708293/scratchpad/bmad7/v7/package/` — `src/cli.js`, `src/commands/{install,update,existing-install,install-plan,agent-choice}.js`, `src/installed.js`, `src/preflight.js`, `src/bmad-scripts.js`, `modules.yaml`, `messages.yaml`, `agents.json`, `README.md` |
| Instalador 6.12.4 (tarball) | `.../bmad7/v6/package/tools/installer/commands/{install,uninstall}.js` |
| Conteúdo BMAD 7 (skills) | clone raso `.../bmad7/repo-main` @ `5b9138e` = tag `v7.2.1` — `CHANGELOG.md`, `skills/core-tools/bmad/{SKILL.md,references/setup.md,scripts/setup.py,scripts/migrate_v6.py,assets/config.template.toml}`, `skills/method/{bmod-method/*,bmad-agent-po/*,bmad-build/*,bmad-agent-dev/*}`, `docs/reference/configuration.md` |
| Superpowers | `git ls-remote obra/superpowers` (tags até `v7.0.2`, HEAD `22f0b46`), `RELEASE-NOTES.md` v7.0.1/v7.0.2, diff `v7.0.0..v7.0.2`, `marketplace.json` de `obra/superpowers-marketplace` (upstream = 7.0.2) e local (`~/.claude/plugins/marketplaces/*`) |
| `npm view bmad-method dist-tags` | `{ latest: '7.2.1', next: '7.2.0', rollback: '4.39.0' }` — **`npx bmad-method` sem versão já resolve 7.2.1 desde 2026-11-30** |
| Projetos registrados | `~/.claude/cbs-overrides/.projetos-bmad` + leitura (read-only) de `_bmad/_config/manifest.yaml`, `.claude/skills/bmad-*`, `_bmad-output/`, `git status` |
| Máquina | Node v24.16.0, `uv` 0.11.19 (`~/.local/bin/uv`) |

---

## 1. O que muda do BMAD 6.12 pro 7.x (resumo com evidência)

| Tema | 6.12.4 | 7.2.1 | Evidência |
|---|---|---|---|
| Instalador | copia arquivos, grava `_bmad/_config/manifest.yaml`, Node ≥20.12 | wrapper fino do **skills CLI** (`skills@1.9.1`), roda `npx skills add bmad-code-org/BMAD-METHOD/skills/<módulo> -s '*'` por módulo **baixando do GitHub**; **Node ≥22** (aviso <22.20); **não copia arquivo nem guarda estado** | `v7/package/README.md`; `src/preflight.js:7-8`; `src/skills-cli.js:36-40` |
| Comandos | `install`, `uninstall`, `status` | `install`, `update`, `status`. **`uninstall` some** → exit 2 com "This installer does not remove anything" | `src/cli.js:37-40,137-139`; `messages.yaml` `droppedUninstall` |
| Flags removidas | — | `--communication-language`, `--document-output-language`, `--user-name`, `--output-folder`, `--set`, `--list-options`, `--custom-source`, `--channel`, `--all-stable`, `--all-next`, `--next`, `--pin`, `--shims`, `--no-shims` → **exit 2 sem instalar** | `src/cli.js:31-35,133-136,229-232` |
| `--action` | install/update/quick-update | mantido só por compat: `update`/`quick-update` → comando `update` | `src/cli.js:38-39,114-118` |
| `--modules` | `bmm,core` | códigos `core-tools` (sempre), `method` (alias `bmm`), `toolsmith`, `tea`, `bmad-loop`, `creative` (alias `cis`), `founder`. **`core` é desconhecido → exit 2** | `modules.yaml`; `src/modules.js:181-192`; `src/cli.js:182-185` |
| Ref de conteúdo | versão do pacote | conteúdo vem do branch `main` do GitHub, ou de `módulo#tag` (`-m method#v7.2.1`); `update` mantém o ref gravado em `skills-lock.json` | `README.md` "A branch or tag" |
| Projeto v6 | — | `install` detecta `_bmad/_config/manifest.yaml`; **interativo** pede confirmação; com `--yes` **instala v7 por cima sem perguntar**. `update`/`status` em projeto só-v6 **param** com `legacyNoV7` (exit 1) | `src/commands/install.js:36-38`; `src/commands/update.js:69-73` |
| Configuração | perguntas no instalador; `_bmad/core/config.yaml`, `_bmad/bmm/config.yaml`, `_bmad/config.toml` com `[agents.*]` | **`bmad setup` dentro do agente** (skill `bmad`, `scripts/setup.py`). Camadas TOML: `_bmad/config.toml` → `_bmad/custom/config.toml` → `_bmad/custom/config.user.toml`. Template: só `[core] project_name`, `output_folder` | CHANGELOG v7.0.0 Breaking ("Layered TOML…"); `assets/config.template.toml` |
| Idioma | `communication_language`/`document_output_language` | **chaves removidas** (setup faz backup e apaga). Não há substituto direto; agentes respondem no idioma do usuário | `migrate_v6.py:88-97` (`V6_KEYS`) |
| Execução das skills | SKILL.md com o workflow | quase toda skill é um **shim** que roda `uv run --no-cache "{project-root}/_bmad/scripts/render_skill.py" … --require-version 2`; sem `uv` ou sem `bmad setup` → **HALT** | `skills/method/bmad-build/SKILL.md`, `bmad-agent-po/SKILL.md`, `bmad-agent-dev/SKILL.md` |
| Skills (Method) | 50 skills `bmad-*` (inclui `bmad-create-epics-and-stories`, `bmad-create-story`, `bmad-dev-story`, `bmad-spec`, `bmad-prd`, `bmad-architecture`, `bmad-sprint-planning`, `bmad-help` …) | core-tools: `bmad`, `bmad-advanced-elicitation`, `bmad-brainstorming`, `bmad-customize`, `bmad-deep-recon`, `bmad-facilitate`, `bmad-forge-idea`, `bmad-ingest`, `bmad-party-mode`, `bmad-review`, `bmad-shard-pro`, `bmod-core-tools`. method: `bmad-agent-{analyst,architect,dev,pm,po,ux-designer}`, `bmad-build`, `bmad-build-auto`, `bmad-code-review`, `bmad-project-context`, `bmad-qa-generate-e2e-tests`, `bmad-retrospective`, `bmad-walkthrough`, `bmod-method` | `ls skills/*`; `bmod-method/retired.toml` |
| Removidas/renomeadas relevantes pro CBS | — | `bmad-help`→`bmad`; **removidas**: `bmad-spec`, `bmad-create-epics-and-stories`, `bmad-sprint-planning`, `bmad-sprint-status`, `bmad-correct-course`, `bmad-check-implementation-readiness` (→ Sofia `bmad-agent-po`); `bmad-prd`, `bmad-product-brief`, `bmad-architecture`, `bmad-create-architecture`, `bmad-ux` (→ John/Winston/Sally via `bmad-facilitate`); shims v6 (`bmad-create-story`, `bmad-dev-story`, `bmad-quick-dev`…) | CHANGELOG v7.0.0 "Retired and renamed skills" |
| Stories / sprint | `epics.md`, `sprint-status.yaml`, story file com Tasks/Subtasks, File List, Dev Agent Record, status `Ready for Review` | **árvore de tickets**: `{output_folder}/initiative-<slug>/tickets/tickets.toml`, `epic-<slug>/tickets/story-<slug>.md` + `story-<slug>-plan.md` (status mora no **plan**: `draft, ready-for-dev, in-progress, in-review, built, done, blocked, dropped`); builds param em `built`, só pessoa/orquestrador marca `done`; story em **EARS** (`E0X-REQ-xx`/`REQ-NN`) + tabela Verification; `backlog/` pra stories soltas | CHANGELOG v7.0.0 "Ticket tree replaces…"; `bmad-agent-po/assets/story-template.md`; `bmod-method/scripts/tickets.py:58-60, 3784` (`mark`) |
| Persona dev | Amelia, `bmad-agent-dev` com SKILL.md completo | Amelia reconstruída como agente renderizado que coordena `bmad-build`/`bmad-build-auto`/`bmad-code-review`…; SKILL.md é shim | `skills/method/bmad-agent-dev/SKILL.md` |
| Customização | `_bmad/custom/config.toml` (comentários `[agents.*]`) | `_bmad/custom/<skill>.toml`, **`_bmad/custom/rules.toml`** (`[[rules]] match="bmad-*" [rules.agent]/[rules.workflow] persistent_facts=[…]`); renderer **para** em chave não declarada no `customize.toml` | `docs/reference/configuration.md:155-179`; CHANGELOG "Strict Jinja2 rendering" |
| Migração v6→v7 | — | 1) instalar v7; 2) `bmad setup` (agente) — inclui "Clean up v6" (`migrate_v6.py --clean`, backup `.v6-v7-migration-backup-<datetime>/`); 3) `bmad migrate method` (agente, guiado por LLM, aprovação, `git mv`) converte `epics.md`/`sprint-status.yaml` em árvore de tickets | `references/setup.md` §2; `bmod-method/migration-1.toml` |
| Remoção | `bmad-method uninstall` | "peça ao BMad Agent" (`modules.py remove --dry-run/--confirm`) ou `npx skills remove` | `README.md` "Removing" |
| Telemetria | — | skills CLI manda 2 GETs a `skills.sh` (repo, nomes de skill, agentes); `--no-telemetry` desliga | `README.md` "Telemetry" |
| Novos arquivos no projeto | — | `skills-lock.json` (raiz; recomendado commitar), `_bmad/scripts/*`, `_bmad/render/` (gitignored) | `README.md` "Reproducible installs"; CHANGELOG v7.0.0 Fixes |

---

## 2. Achado crítico: o CBS 0.17.0 **já está quebrado** desde 2026-11-30

Todo spawn do CBS usa `npx --yes bmad-method …` **sem versão** → hoje resolve **7.2.1**.

| Caminho CBS | O que acontece com 7.2.1 | Gravidade |
|---|---|---|
| `cbs instalar-bmad` / `cbs instalar` (Etapa 3) — `src/instalar-bmad.js:114-123` | flags `--communication-language`/`--document-output-language` estão em `DROPPED_FLAGS` → exit 2, nada instalado → CBS sai com "Instalação do BMAD falhou" (`:131-134`). (`--modules bmm,core` também daria exit 2 por `core`.) | Alta (não instala) |
| `cbs atualizar` Etapa 4 — `src/bmad.js:63-67` | `install --action update` → comando `update` → projeto só-v6 → `legacyNoV7`, exit 1 → "Falha em <proj>" em **todos** os 7 projetos. Nada é alterado. | Média (falha segura) |
| `cbs instalar-bmad --force` — `src/instalar-bmad.js:59-66` | `bmad-method uninstall` → exit 2 (`droppedUninstall`) → o catch cai no **fallback manual: `fs.rm(_bmad)` inteiro (inclui `_bmad/custom/`) + `rm .claude/skills/bmad-*`** → em seguida o install falha (flags removidas) → **projeto fica sem BMAD e sem customizações**. | **Crítica (perda de dados)** |

**Mitigação imediata (Task 1, publicável sozinha como 0.17.1):** fixar `bmad-method@6.12.4` em todos os spawns atuais. Não depende do resto do plano.

---

## 3. Touchpoints do CBS (o que assume de 6.12 → o que muda → mudança)

| # | Arquivo:linha | Assume (6.12) | Em 7.x | Mudança necessária (task) |
|---|---|---|---|---|
| 1 | `src/bmad.js:7-9` | BMAD = `_bmad/`; versão em `_bmad/_config/manifest.yaml` | instalação nova v7 **não tem manifest**; marcador = skill `bmad` em `.claude/skills/bmad/` (ou `.agents/skills/bmad/`); versão em `.claude/skills/bmod-method/bmod.toml` (`[bmod] version`); setup feito = `_bmad/scripts/render_skill.py` | `detectarBmad(dir)` → `{major, versao, skillBmad, rootSkills, setupFeito, legadoV6}`; manter `temBmadAqui`/`versaoBmadEm` como wrappers (T2) |
| 2 | `src/bmad.js:11-17` (`temBmadAqui`) | `_bmad/` existe ⇒ BMAD | v7 recém-instalado sem setup **não tem `_bmad/`** (só skills) | considerar skill `bmad` também (T2) |
| 3 | `src/bmad.js:20-28` (`versaoBmadEm`) | regex `installation.version` | v7: TOML `bmod.toml` | `lerVersaoBmod()` (T2) |
| 4 | `src/bmad.js:63-67` (`atualizarBmadEmProjeto`) | `npx bmad-method install --action update … --tools claude-code --yes` | falha em v6 (`legacyNoV7`); em v7 `update` mantém ref do lock | por major: v6 → `bmad-method@6.12.4` mesmo argv; v7 → `bmad-method@7.2.1 install -m core-tools#v7.2.1,method#v7.2.1 -t claude-code -y --no-telemetry` + setup headless. **Nunca cruzar major no atualizar** (T1, T6) |
| 5 | `src/instalar-bmad.js:10-11` (`IDIOMA_BMAD`) | idioma via flag do instalador | flags removidas; chaves v6 apagadas pelo setup | `_bmad/custom/rules.toml` com `persistent_facts` pt-BR (T4) |
| 6 | `src/instalar-bmad.js:39-69` (`desinstalarBmad`) | `bmad-method uninstall` existe | não existe em v7 | v6: `bmad-method@6.12.4 uninstall`; v7: sem `--force` destrutivo — orientar `bmad` (remove module) / `npx skills remove`; **fallback manual só se uninstall rodou e deixou resto** (T1, T5) |
| 7 | `src/instalar-bmad.js:106-123` (argv install) | `--directory --action --tools claude-code --modules bmm,core --communication-language --document-output-language --yes` | tudo isso inválido exceto `-d/-t/-y/--action` | `argvBmadV7()` / `argvBmadV6()` puros e testados (T1, T3) |
| 8 | `src/instalar-bmad.js:125` (`nossosFlags`) | repassa extras ao BMAD | extras v6 (`--set`, `--user-name`) quebram v7 | filtrar `DROPPED_FLAGS` v7 com aviso (T5) |
| 9 | `src/instalar-bmad.js:137-160` (pós-instalação) | conta `bmad-*`; lista `@analyst/@pm/@architect/@ux-designer/@dev`, "bmad-review, bmad-create-epics-and-stories" | v7 precisa de **setup**; agentes Mary/John/Winston/Sally/**Sofia**/Amelia; skill `bmad`; `skills-lock.json` | rodar setup headless; nova mensagem; detectar via `detectarBmad` (T5) |
| 10 | `src/status.js:160-178` | versão do manifest | v7 sem manifest | mostrar `v6.x (migração v7 pendente)` / `v7.x (setup ok|pendente)` (T8) |
| 11 | `src/instalar.js:222-239` | `temBmadAqui` + `instalarBmad([])` | idem acima | usa nova detecção; mensagem v7 (T9) |
| 12 | `src/remover.js:116-118` | `npx bmad-method uninstall --directory <projeto> -y` | não existe em v7 | texto por major (T9) |
| 13 | `bin/cli.js:29,42-44` | `--update` = `install --action update`; `--force` = uninstall | idem | help novo: `--update`, `--migrar-v7`, `--v6`, `--force` (só v6) (T9) |
| 14 | `base/commands/instalar-bmad.md:2,5,18,22-24,29-30,39` | argv v6, manifest, `bmad-prd`, Node 18 | argv v7, setup, Node 22 + `uv` | reescrever (T11) |
| 15 | `base/commands/atualizar.md:25,41-43` | argv v6; `superpowers@superpowers-marketplace` | atualizar por major; marketplace canônico | reescrever trechos (T11) |
| 16 | `base/skills/executor-bmad-superpowers/SKILL.md:3,10-11` | "BMAD 6.12", "Superpowers 7.0", `bmad-create-epics-and-stories` | v7 | "BMAD 7 (6.12 legado)", "Superpowers ≥ 7.0.2" (T10) |
| 17 | idem `:71` (Detecção) | `_bmad/_config/manifest.yaml`; skills `bmad-prd`, `bmad-architecture`, `bmad-create-epics-and-stories`, `bmad-spec` | todas removidas no v7 | tabela de detecção v6/v7 em `referencia/bmad.md` (T10) |
| 18 | idem `:99-104` (Fase 3 stories) | `bmad-create-epics-and-stories` (PRD.md+Architecture.md), `bmad-spec` "break into stories", template `.claude/skills/bmad-create-epics-and-stories/templates/epics-template.md`, `bmad-prd` Fast path, `bmad-architecture` | Sofia (`bmad-agent-po`, headless suportado), John/Winston via `bmad-facilitate`; template `.claude/skills/bmad-agent-po/assets/story-template.md` → `{output_folder}/backlog/story-<slug>.md` | v7 como padrão + seção v6 legado (T10) |
| 19 | idem `:105,22,24,124` | "A versão 7.0…", "vocabulário 7.0" | Superpowers 7.0.2 | texto ≥7.0.2 (T10) |
| 20 | idem `:120` (Fase 5 literal "Pare antes da seção Finish do SDD") | `## Finish` no SKILL.md do SDD 7.0.0 | em 7.0.1+ virou `### Finish` dentro de `references/final-review.md` | ajustar a frase (T10) |
| 21 | idem `:123` | proíbe `bmad-agent-*` como subagent | continua; **somar** `bmad-build`/`bmad-build-auto` (descrição v7 auto-dispara em "delegated work") | T10 |
| 22 | `referencia/persona-dev.md:1,3,6` | "BMAD 6.12"; fonte `.claude/skills/bmad-agent-dev/SKILL.md`; `[x]` na story, File List, Dev Agent Record, `Ready for Review` | SKILL.md é shim; story v7 sem Tasks/File List/Dev Agent Record; status no plan, `built` | reescrever p/ v7 com nota de legado v6 (T10) |
| 23 | `referencia/entrega.md:12` | `BMAD: skill | template | simulado` | idem + `v6-legado` | T10 |
| 24 | `base/skills/refinador-de-prompt/SKILL.md:8,46,81` | "BMAD 6.12", detecção por manifest, `bmad-create-epics-and-stories`/`bmad-prd` | v7 | T11 |
| 25 | `README.md:11,48,130,190,399,578,587,589` | BMAD ≥ 6.12 e skills v6; `npx bmad-method uninstall`; marketplace | v7 | T11 |
| 26 | `INSTALL.md:7-8,50,54,62,84` | Node 18, BMAD ≥ 6.12, manifest, argv v6, marketplace | Node 22 (p/ BMAD), `uv`, v7 | T11 |
| 27 | `test/smoke.js:579-590` | fixture manifest 6.12.0 + `bmad-prd` | continua válido (caminho v6) | manter + acrescentar fixture v7 (T5) |
| 28 | `test/smoke.js:592-601` | status lê `v6.12.0` do manifest | idem | manter + caso v7 (T8) |
| 29 | `test/smoke.js:629-630` | remover imprime `superpowers@superpowers-marketplace` e `bmad-method uninstall` | textos mudam | atualizar asserts (T9) |
| 30 | `src/superpowers.js:58-65,82-83`; `src/remover.js:116` | marketplace `superpowers-marketplace`; `plugInstalado('superpowers')` casa substring (pega `superpowers-chrome`, `superpowers-lab`…) | 7.0.2; canônico (seção 5) | constante única de chave canônica; detecção exata `superpowers@*`; aviso de versão < 7.0.2 e de duas chaves habilitadas (T12) |
| 31 | `package.json:3`, `base/VERSAO`, `CHANGELOG.md` | 0.17.0 | 0.18.0 | T13 |
| 32 | `package.json` `scripts.test` | lista explícita de testes; smoke assert "npm test cobre todos os arquivos de teste" | novos testes | **todo arquivo de teste novo entra nessa lista** (cada task) |

Fora de escopo (sem mudança): `base/personas/**`, `base/agents/cbs-*.md` (falam de "@dev BMAD" genericamente), `referencia/dispatch.md` (cabeçalhos `### Task N:` já são compatíveis com o `task-brief` 7.0.2, que exige a palavra "Task").

Pré-existente, só registro (não mexer neste plano): `src/caminhos.js:14` fixa `~/.claude` e ignora `CLAUDE_CONFIG_DIR` (esta máquina usa `~/.claude-sigamina`, com `plugins/` como symlink pra `~/.claude/plugins`).

---

## 4. Projetos registrados: riscos e caminho de upgrade

### 4.1 Estado medido (read-only)

Registro `~/.claude/cbs-overrides/.projetos-bmad`: **10 entradas, 7 existem, 3 sumiram** (removidas automaticamente por `limparProjetosInvalidos` no próximo `atualizar`).

| Projeto | BMAD | skills `bmad-*` | `epics*`/`sprint-status`/`stories.yaml` em `_bmad-output` | `.md` em `_bmad-output` | arquivos sujos | branch |
|---|---|---|---|---|---|---|
| CobraAI | 6.12.4 | 50 | 0 | 18 | 14 | main |
| MizuConecta-Laravel | 6.12.4 | 29 | **5** | 54 | 79 | feat/fmo-ligar-boletim |
| NorFlor | 6.12.4 | 50 | **2** | 2 | 2 | main |
| expia | **6.12.0** | 50 | **2** | 9 | 86 | feat/crm-360-docs-checklist |
| Konnexa | 6.12.4 | 50 | 0 | 0 | **217** | master |
| SigaminaApp | 6.12.4 | 50 | **1** | 7 | 67 | feat/rn-0.87-redesign |
| IndusData | 6.12.4 | 50 | **3** | 86 | 5 | master |
| trading-new · vernier-mining-analyst · worktrees/mizu/mizuaprov | — | — | — | — | — | **não existem** |

Todos têm `_bmad/custom/config.toml` + `config.user.toml` (só o template comentado no caso medido, CobraAI). Nenhuma skill BMAD global em `~/.claude/skills` (sem risco de `scope_warning`). `cbs-lab` (6.12.4) **não** está no registro.

### 4.2 O caminho de update do próprio bmad-method é seguro?

- `npx bmad-method@7 update` em projeto v6: **seguro** — para antes de tocar em nada (`update.js:69-73`).
- `npx bmad-method@7 install -y` em projeto v6: **não é "seguro" no sentido de atômico**. Sem TTY/`--yes` ele **pula a confirmação de v6** (`install.js:36`), roda `skills add` e **sobrescreve** em `.claude/skills/` as skills de mesmo nome (`bmad-agent-*`, `bmad-build`, `bmad-code-review`, `bmad-walkthrough`, …), **deixa** as v6 aposentadas (`bmad-create-epics-and-stories`, `bmad-prd`, …) e **não toca** `_bmad/`. Resultado até rodar `bmad setup`: estado misto, e toda skill v7 dá HALT (falta `_bmad/scripts/render_skill.py`). Ele nunca apaga nada — a limpeza é do `bmad setup` (com backup próprio) e a conversão de artefatos é do `bmad migrate method` (agente, com aprovação e `git mv`).
- Conclusão: o update do bmad-method **não migra** um projeto v6; a migração real é **conduzida por agente** e não dá pra automatizar ponta a ponta no `cbs atualizar` sem TTY.

### 4.3 Política recomendada

1. **`cbs atualizar` nunca cruza major.** v6 → `bmad-method@6.12.4 install --action update` (mesmo argv de hoje, fixado; a linha V6.12 segue com bugfix upstream). v7 → reinstala com refs fixos + setup headless. Projeto em estado misto/indeterminado → pula com aviso.
2. **Migração v6→v7 é opt-in, por projeto:** `cbs instalar-bmad --migrar-v7` (no diretório), com pré-condições: repo git; `git status --porcelain -- _bmad _bmad-output .claude/skills skills-lock.json` vazio; Node ≥22; `uv` no PATH. Faz backup fora do projeto (`~/.claude/cbs-overrides/backups/bmad-v6/<projeto>-<ts>/`: `_bmad/`, `_bmad-output/`, `.claude/skills/bmad-*`), instala v7 fixado, roda setup headless, escreve `rules.toml` pt-BR, e imprime os 2 passos de agente: "bmad setup" (Clean up v6 + skills aposentadas) e — quando há `epics*`/`sprint-status` — "bmad migrate method".
3. **Rollout:** piloto em **NorFlor** (2 artefatos, 2 sujos, `main`), depois IndusData/CobraAI; MizuConecta/expia/SigaminaApp só depois de fecharem as branches abertas; **Konnexa por último** (217 sujos). expia (6.12.0) pode antes ganhar `cbs atualizar --projetos /home/axcel/expia` pra 6.12.4.
4. Worktrees: v7.1+ resolve `_bmad/` pelo `commondir` do git — não registrar worktrees no CBS (o `mizuaprov` registrado já sumiu).
5. Projetos com plugins Superpowers fixados em 6.3.0 no escopo projeto (worktrees do `expia`, `expia-fix-inventario`) ficam fora do escopo BMAD, mas o `status` deve apontá-los (T12).

---

## 5. Superpowers: 7.0.2 e marketplace canônico

**Medido:** última versão **7.0.2** (2026-11-03; HEAD `obra/superpowers` `22f0b46`). `obra/superpowers-marketplace` upstream lista 7.0.2, mas o clone local está em 7.0.0 (precisa `/plugin marketplace update superpowers-marketplace`). `claude-plugins-official` fixa `sha 22f0b46` (= 7.0.2). Instalado: `superpowers@superpowers-marketplace` 7.0.0 (user, **habilitado**) + 19 entradas de escopo projeto (11 em 7.0.0, **8 em 6.3.0**); `superpowers@claude-plugins-official` 7.0.2 (user + projeto `/home/axcel`, **desabilitado** em `settings.json:117`).

**O que muda 7.0.0 → 7.0.2 que toca o CBS** (nenhuma skill renomeada; `brainstorming`, `writing-plans`, `subagent-driven-development`, `finishing-a-development-branch`, `using-git-worktrees` continuam):
- SDD: `## Finish` saiu do SKILL.md → `### Finish` em `references/final-review.md` (frase literal da Fase 5 do executor precisa apontar pra lá).
- Helpers do SDD (`sdd-workspace`, `task-brief`, `review-package`, `sdd-repo`) agem no repo do cwd, aceitam `-C DIR` e **param com exit 2 fora de repo ou em repo sem commit** → executor precisa garantir ≥1 commit (Fase 1).
- `task-brief` exige "Task" no cabeçalho (o CBS já usa `### Task N:`; travar com teste).
- `brainstorming` 7.0.1+: escreve design doc curto mesmo em mudança pequena e só pergunta o que muda o resultado → ajustar a frase da Fase 2 ("mudança pequena (descrição em chat)").
- Correção de helpers apontando pro repositório errado (relevante pros worktrees/lanes do `expia`).

**CBS precisa mudar pra 7.0.2?** Funcionalmente roda; mas precisa de ajuste de texto (Fases 1, 2, 5), piso de versão ≥7.0.2 no `status`, e detecção exata do plugin.

**Marketplace canônico — recomendação: `superpowers@claude-plugins-official`.**
Motivos: (1) o README do Superpowers 7.0.2 lista o marketplace oficial primeiro ("available via the official Claude plugin marketplace"); (2) já vem registrado no Claude Code — instrução de instalação vira um comando (sem `marketplace add`); (3) hoje está no mesmo commit da 7.0.2; (4) a fixture `test/settings-merge.test.js:24` já usa essa chave. Custo: o oficial fixa SHA e pode atrasar releases; por isso o CBS **aceita** `superpowers@superpowers-marketplace` ≥7.0.2 como alternativa suportada e **avisa quando as duas chaves estiverem habilitadas** (skills duplicadas). Troca nesta máquina (manual, fora do CBS): habilitar a oficial e desabilitar/desinstalar a do marketplace dentro do Claude Code. Se o usuário preferir ficar no marketplace do autor, basta trocar a constante canônica — o resto do plano não muda.

---

## 6. Plano de implementação (TDD, tasks pequenas)

Convenções: branch `feat/bmad-7` (criar a partir de `master`); rodar `npm test` ao fim de cada task; **todo arquivo de teste novo é acrescentado em `package.json` → `scripts.test`**; commits pequenos com a linha de co-autoria do repo. Funções que fazem spawn recebem `{ rodar }` injetável (default = `rodarHerdandoTerminal`) pra teste sem rede.

### Task 1: Hotfix — fixar o instalador v6 (publicável como 0.17.1)

**Files:** Modify `src/bmad.js`, `src/instalar-bmad.js` · Create `test/bmad-argv.test.js` · Modify `package.json` (`scripts.test`)

- [ ] **Step 1: teste que falha**

```js
// test/bmad-argv.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { BMAD_V6_PKG, argvBmadV6 } from '../src/bmad.js';

test('v6 sempre fixado em 6.12.4', () => {
  assert.equal(BMAD_V6_PKG, 'bmad-method@6.12.4');
  const a = argvBmadV6('update', '/p');
  assert.deepEqual(a.slice(0, 3), ['--yes', 'bmad-method@6.12.4', 'install']);
  assert.ok(a.includes('--directory') && a.includes('/p'));
  assert.ok(!a.includes('bmad-method'), 'nenhum bmad-method sem versão');
});
test('v6 install leva idioma e módulos; update não', () => {
  assert.ok(argvBmadV6('install', '/p').includes('--communication-language'));
  assert.ok(!argvBmadV6('update', '/p').includes('--modules'));
});
test('uninstall v6 fixado', () => {
  assert.deepEqual(argvBmadV6('uninstall', '/p').slice(0, 3), ['--yes', 'bmad-method@6.12.4', 'uninstall']);
});
```

- [ ] **Step 2:** `node --test test/bmad-argv.test.js` → FAIL (`argvBmadV6` não existe).
- [ ] **Step 3: implementação mínima** em `src/bmad.js`: `export const BMAD_V6_PKG = 'bmad-method@6.12.4'`, `export const IDIOMA_BMAD = 'pt-BR'` (movido de `instalar-bmad.js:11`) e `argvBmadV6(acao, dir)` que reproduz exatamente os argv atuais (`bmad.js:65` pra `update`; `instalar-bmad.js:114-123` pra `install`; `instalar-bmad.js:60` pra `uninstall`). Trocar os três spawns pra usar o builder.
- [ ] **Step 4:** `node --test test/bmad-argv.test.js` → PASS; `npm test` → PASS.
- [ ] **Step 5:** commit `fix(bmad): fixa bmad-method@6.12.4 — npx sem versão já resolve 7.2.1`.

### Task 2: Detecção bi-major

**Files:** Modify `src/bmad.js` · Create `test/bmad-detect.test.js` · `package.json`

- [ ] **Step 1: testes que falham** (fixtures em `fs.mkdtemp`):

```js
// v6: _bmad/_config/manifest.yaml com installation.version 6.12.4 → { major: 6, versao: '6.12.4' }
// v7 sem setup: .claude/skills/bmad/SKILL.md + .claude/skills/bmod-method/bmod.toml ([bmod]\nversion = "7.2.1")
//   → { major: 7, versao: '7.2.1', setupFeito: false, legadoV6: false }
// v7 com setup: + _bmad/scripts/render_skill.py → setupFeito: true
// misto: manifest v6 + skill bmad → { major: 7, legadoV6: true }
// .agents/skills/bmad/SKILL.md também conta (rootSkills aponta pra .agents/skills)
// vazio → null ; temBmadAqui(v7 sem _bmad) → caminho da skill (truthy)
```

- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar `lerVersaoBmod(arq)` (regex `/^\[bmod\][\s\S]*?^version\s*=\s*"([^"]+)"/m`), `detectarBmad(dir)` (ordem: skill `bmad` em `.claude/skills` → `.agents/skills`; senão manifest; senão `_bmad/` sem marcador → `{ major: null }`; senão `null`). `temBmadAqui` passa a retornar `_bmad` **ou** a pasta da skill; `versaoBmadEm` cai em `detectarBmad().versao`. Comentário `bmad.js:7` atualizado.
- [ ] **Step 4:** PASS + `npm test` (os testes de `smoke.js:579-601` seguem verdes).
- [ ] **Step 5:** commit `feat(bmad): detecta BMAD 6 e 7 por projeto`.

### Task 3: Builders v7 e preflight

**Files:** Modify `src/bmad.js` · Modify `test/bmad-argv.test.js`

- [ ] **Step 1: testes**

```js
import { BMAD_V7_PKG, BMAD_V7_REF, argvBmadV7, argvSetupV7, preflightV7 } from '../src/bmad.js';
test('v7 fixado em pacote e conteúdo', () => {
  assert.equal(BMAD_V7_PKG, 'bmad-method@7.2.1');
  assert.deepEqual(argvBmadV7('/p'), ['--yes', 'bmad-method@7.2.1', 'install', '-d', '/p',
    '-m', 'core-tools#v7.2.1,method#v7.2.1', '-t', 'claude-code', '-y', '--no-telemetry']);
});
test('v7 nunca usa flags removidas', () => {
  const a = argvBmadV7('/p').join(' ');
  for (const f of ['--communication-language', '--document-output-language', '--modules', 'core,', 'uninstall']) assert.ok(!a.includes(f), f);
});
test('setup headless', () => {
  const info = { skillBmad: '/p/.claude/skills/bmad', rootSkills: '/p/.claude/skills' };
  assert.deepEqual(argvSetupV7(info, '/p', '/tmp/r.toml'), ['run', '--no-cache', '/p/.claude/skills/bmad/scripts/setup.py',
    '--project-root', '/p', '--skill', '/p/.claude/skills/bmad', '--root', '/p/.claude/skills', '--module-answers', '/tmp/r.toml']);
});
test('preflight', async () => {
  assert.match((await preflightV7({ node: '20.11.0', uv: async () => '0.11.19' })).erro, /Node 22/);
  assert.match((await preflightV7({ node: '24.16.0', uv: async () => null })).erro, /uv/);
  assert.equal((await preflightV7({ node: '24.16.0', uv: async () => '0.11.19' })).erro, null);
});
```

- [ ] **Step 2:** FAIL. **Step 3:** implementar (`preflightV7` usa `execFile('uv', ['--version'])` por default, mensagem com `curl -LsSf https://astral.sh/uv/install.sh | sh`). **Step 4:** PASS + `npm test`. **Step 5:** commit `feat(bmad): argv fixados do BMAD 7 e preflight Node 22 + uv`.

### Task 4: Setup headless + idioma pt-BR via `rules.toml`

**Files:** Create `src/bmad-v7.js` · Create `test/bmad-v7-setup.test.js` · `package.json`

- [ ] **Step 1: testes**

```js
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
  assert.equal(mesclarRegrasIdioma(r1.texto).mudou, false);
});
test('respostas só das perguntas pendentes, com o default', () => {
  const t = respostasPadrao([{ module: 'method', key: 'repo_topology', default: 'monorepo' },
                             { module: 'core-tools', key: 'design_system', default: '' }]);
  assert.match(t, /\[modules\."method"\]\n"repo_topology" = "monorepo"/);
  assert.match(t, /\[modules\."core-tools"\]\n"design_system" = ""/);
  assert.equal(respostasPadrao([]), null);
});
test('configurarBmadV7: lista perguntas, roda setup com respostas, grava rules', async () => {
  const chamadas = [];
  const rodar = async (cmd, args) => { chamadas.push([cmd, ...args]);
    return args.includes('--list-config-questions') ? '[{"module":"method","key":"repo_topology","default":"monorepo"}]' : '{"status":"created"}'; };
  // fixture v7 com setup em tmp
  // asserts: 1ª chamada tem --list-config-questions; 2ª tem --module-answers; _bmad/custom/rules.toml existe; arquivo de respostas apagado
});
```

- [ ] **Step 2:** FAIL. **Step 3:** implementar. `configurarBmadV7(dir, { rodar })`: `uv run --no-cache setup.py … --list-config-questions` → JSON → se não vazio grava respostas (defaults) em `os.tmpdir()` → `setup.py … --module-answers` → apaga o arquivo → lê JSON do setup (erro `error: …`/exit 1 → lança) → `mesclarRegrasIdioma` em `_bmad/custom/rules.toml` → imprime respostas gravadas e "pra mudar: no Claude Code, peça ao BMad Agent ('bmad, mudar configuração')". Escape TOML de strings (aspas e `\`). Registrar no comentário que **o CBS aceita os defaults** em nome do usuário (o BMAD, conduzido por agente, perguntaria).
- [ ] **Step 4:** PASS + `npm test`. **Step 5:** commit `feat(bmad): bmad setup headless e idioma pt-BR via rules.toml`.

### Task 5: `instalar-bmad` bi-major

**Files:** Modify `src/instalar-bmad.js`, `test/smoke.js` (acrescentar casos) · Create `test/instalar-bmad-v7.test.js` · `package.json`

- [ ] **Step 1: testes** (com `{ rodar }` injetado em `instalarBmad(args, { rodar, cwd, preflight })`):
  - dir vazio → chama `argvBmadV7(dir)` e depois `configurarBmadV7`; registra o projeto; mensagem cita Sofia/Amelia e `skills-lock.json`.
  - dir v6 + `--update` → `argvBmadV6('update')` (nunca v7).
  - dir v6 sem flag e sem TTY → "pular" (registra só), igual hoje.
  - dir v7 + `--update` → `argvBmadV7` + setup.
  - dir v7 + `--force` → recusa com mensagem "BMAD 7 não tem uninstall: peça ao BMad Agent ou `npx skills remove`"; **nada apagado**.
  - dir v6 + `--force -y` com `rodar` que falha no uninstall → **não** apaga `_bmad/` (regressão do achado crítico).
  - extras do usuário em `DROPPED_FLAGS` v7 (`--set`, `--user-name`…) → descartados com aviso no caminho v7.
  - `--v6` em dir vazio → instala `argvBmadV6('install')` (rota de escape).
  - preflight falho (Node 20) → exit 1 com a mensagem, sem spawn.
- [ ] **Step 2:** FAIL. **Step 3:** implementar; o fallback manual de `desinstalarBmad` (`:64-66`) só roda se o uninstall **saiu 0** e deixou resto. Pós-instalação (`:137-160`) usa `detectarBmad`.
- [ ] **Step 4:** PASS + `npm test` (`smoke.js:579-590` continua verde: v6 + `--force` sem TTY aborta). **Step 5:** commit `feat(instalar-bmad): instala BMAD 7 fixado, mantém v6 e remove o --force destrutivo`.

### Task 6: `atualizar` por major

**Files:** Modify `src/bmad.js` (`atualizarBmadEmProjeto(dir, { rodar })`), `src/atualizar.js` (mensagens) · Create `test/bmad-atualizar.test.js` · `package.json`

- [ ] **Step 1: testes:** v6 → spawn com `bmad-method@6.12.4 install --action update` + linha "migração opcional: `cbs instalar-bmad --migrar-v7`"; v7 → `argvBmadV7` + `configurarBmadV7`; misto (`major:7, legadoV6:true`) → atualiza v7 e avisa "rode 'bmad setup' no projeto pra limpar o v6"; `{ major: null }` → pula com aviso; diretório inexistente → pula (como hoje); falha de preflight v7 → pula aquele projeto, segue os outros.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS + `npm test`. **Step 5:** commit `feat(atualizar): atualiza BMAD sem cruzar major`.

### Task 7: Migração opt-in `instalar-bmad --migrar-v7`

**Files:** Create `src/migrar-bmad-v7.js` · Modify `src/instalar-bmad.js`, `src/caminhos.js` (`DIR_BACKUPS_BMAD = cbs-overrides/backups/bmad-v6`) · Create `test/migrar-bmad-v7.test.js` · `package.json`

- [ ] **Step 1: testes** (repo git temporário com commit inicial; `rodar` falso):
  - não-v6 → recusa ("já é v7" / "sem BMAD").
  - `git status --porcelain -- _bmad _bmad-output .claude/skills skills-lock.json` não vazio → recusa listando os arquivos; nada copiado, nada spawnado.
  - preflight falho → recusa.
  - caminho feliz → backup em `DIR_BACKUPS_BMAD/<nome>-<ts>/` contendo `_bmad/_config/manifest.yaml`, `_bmad-output/…`, `.claude/skills/bmad-prd/…`; depois `argvBmadV7`; depois `configurarBmadV7`; saída lista os 2 passos de agente e, quando há `epics*.md`/`sprint-status.yaml`, a contagem + "bmad migrate method".
  - falha do install v7 → para antes do setup, imprime caminho do backup e "projeto continua v6 (skills v7 podem ter sobrescrito as de mesmo nome; restaure de <backup>/.claude/skills se quiser voltar)".
- [ ] **Step 2:** FAIL. **Step 3:** implementar (cópia com `fs.cp(..., { recursive: true })`, multiplataforma; nada é apagado pelo CBS). **Step 4:** PASS + `npm test`. **Step 5:** commit `feat(bmad): migração opt-in v6→v7 com backup e pré-condições`.

### Task 8: `status`

**Files:** Modify `src/status.js:160-178` · Modify `test/smoke.js` (novo caso após `:601`)

- [ ] **Step 1: teste:** projeto registrado v7 (fixture da Task 2) → `✓ <proj>  BMAD 7.2.1 (setup ok)`; v7 sem setup → `(setup pendente: cbs instalar-bmad --update)`; v6 → `BMAD 6.12.0 (v6 — migração: cbs instalar-bmad --migrar-v7)`; caso `:592-601` existente segue verde (ajustar regex só se o sufixo mudar).
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS + `npm test`. **Step 5:** commit `feat(status): mostra major, versão e setup do BMAD`.

### Task 9: Textos de CLI (`remover`, `instalar`, help)

**Files:** Modify `src/remover.js:116-118`, `src/instalar.js:222-239`, `bin/cli.js:29,42-44`, `test/smoke.js:629-630`

- [ ] **Step 1:** atualizar asserts de `smoke.js:629-630` para: chave canônica do Superpowers (constante da Task 12) e `npx bmad-method@6.12.4 uninstall` (v6) + "BMad Agent" / `npx skills remove` (v7). Acrescentar assert do help: `--migrar-v7`, `--v6`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar textos. **Step 4:** PASS + `npm test`. **Step 5:** commit `docs(cli): remoção e help por major do BMAD`.

### Task 10: Executor — stories v7, persona dev, Superpowers 7.0.2

**Files:** Create `base/skills/executor-bmad-superpowers/referencia/bmad.md` · Modify `base/skills/executor-bmad-superpowers/SKILL.md` (`:3,10-11,22,24,71,86,93,99-105,120,123-124`), `referencia/persona-dev.md`, `referencia/entrega.md:12` · Create `test/executor-bmad7.test.js` · `package.json`

- [ ] **Step 1: testes de conteúdo** (estilo dos testes de texto existentes):

```js
// SKILL.md: não cita bmad-create-epics-and-stories, bmad-spec, bmad-prd, bmad-architecture nem "BMAD 6.12"
//   fora de referencia/bmad.md; cita "referencia/bmad.md", "bmad-agent-po", "Superpowers ≥ 7.0.2",
//   "references/final-review.md", e proíbe bmad-build/bmad-build-auto no fluxo.
// SKILL.md < 20_000 bytes (mesmo limite que o Superpowers impõe por causa da compactação).
// referencia/bmad.md: tem seções "BMAD 7" e "BMAD 6.12 (legado)"; cita
//   ".claude/skills/bmad-agent-po/assets/story-template.md" e "backlog/story-";
//   cita "_bmad/scripts/render_skill.py" e "uv".
// persona-dev.md: não exige "Dev Agent Record"/"Ready for Review" como regra v7; menciona REQ e Verification;
//   tem nota de legado v6.
// dispatch.md: todo exemplo de cabeçalho de task casa /^### Task \S+:/ (contrato do task-brief 7.0.2).
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: conteúdo** (resumo do que escrever):
  - `referencia/bmad.md` — **Detecção**: skill `bmad` + `_bmad/scripts/render_skill.py` → v7 pronto; skill `bmad` sem `render_skill.py` → pare e peça `cbs instalar-bmad --update`; manifest v6 sem skill `bmad` → **legado v6** (fluxo atual, copiado sem mudança de `SKILL.md:99-104`) + 1 linha recomendando `--migrar-v7`; nada → ofereça `/instalar-bmad`; sem `uv` → só o caminho template (`BMAD: template (uv ausente)`). **Stories v7**: `output_folder` de `_bmad/config.toml` `[core]` (default `_bmad-output`). PRD+arquitetura existentes (`prd-*.md`/`arch-*.md` ou `PRD.md`/`Architecture.md`) → `bmad-agent-po` "break this into stories" (auto: acrescente "headless — não pare pra perguntar; registre Open question"); SPEC/PRD sem arquitetura em modo normal → Sofia "distill … into an epic and break it into stories"; caso pequeno (padrão) → story a partir de `.claude/skills/bmad-agent-po/assets/story-template.md` em `{output_folder}/backlog/story-<slug>.md`, IDs locais `REQ-01..`, tabela Verification preenchida, `BMAD: template`; decisão de produto → John (`bmad-agent-pm`, template `prd`, modo fast); arquitetura nova → Winston (`bmad-agent-architect`, `arch-spine`/`arch-epic`). **Nunca** `bmad-build`, `bmad-build-auto`, `bmad-code-review` no fluxo (SDD + `revisor` são o motor). Fase 7: ticket da árvore de Sofia (repo store) → `tickets.py mark <ref> built` (caminho do script confirmado na Task 14); nunca `done`.
  - `SKILL.md` — `:3,10-11` "Superpowers ≥ 7.0.2" / "BMAD 7 (6.12 legado)"; `:71` vira 2 linhas apontando `referencia/bmad.md`; `:99-104` vira "Stories (sempre): siga `referencia/bmad.md` §Stories do major detectado"; `:93` "mudança pequena: design curto (7.0.1+ escreve doc curto)"; Fase 1 passo 4: "repo sem commit → normal: pergunte; auto: commit inicial `chore: estado inicial` e registre SUPOSIÇÃO (helpers do SDD 7.0.2 param sem commit)"; `:120` "Pare antes do `### Finish` de `references/final-review.md` do SDD…"; `:123` acrescentar `bmad-build`, `bmad-build-auto`.
  - `persona-dev.md` — v7: ticket `story-*.md` + brief são o contrato; IDs `REQ`/`E0X-REQ` e linhas da tabela Verification são o vocabulário; não editar Requirements/Verification nem status do ticket (status mora no plan e quem marca é o executor); no fim, o report da task lista REQ cobertos, linhas de Verification executadas e arquivos tocados (substitui File List/Dev Agent Record). Itens 3-5, 7-8 iguais. Nota "Legado v6": story com Tasks/Dev Agent Record → comportamento antigo.
  - `entrega.md:12` — `BMAD: skill | template | simulado | v6-legado`.
- [ ] **Step 4:** PASS + `npm test`. **Step 5:** commit `feat(executor): stories BMAD 7 (Sofia/template EARS), persona dev v7, Superpowers 7.0.2`.

### Task 11: Refinador, commands, README, INSTALL

**Files:** Modify `base/skills/refinador-de-prompt/SKILL.md:8,46,81`, `base/commands/instalar-bmad.md`, `base/commands/atualizar.md:25,40-43`, `README.md:11,48,130,190,399,578,587,589`, `INSTALL.md:7-8,50,54,62,84` · Modify `test/executor-bmad7.test.js` (asserts de texto)

- [ ] **Step 1: testes:** nenhum desses arquivos contém `--communication-language`, `--modules bmm,core`, `bmad-create-epics-and-stories` (exceto README em seção "Legado v6"), `npx bmad-method uninstall` sem `@6`; `INSTALL.md` cita "Node 22" e "uv"; `atualizar.md` cita a chave canônica do Superpowers.
- [ ] **Step 2:** FAIL. **Step 3:** reescrever: refinador detecta via skill `bmad`/manifest e cita Sofia/template; `instalar-bmad.md` descreve argv v7, setup headless, `skills-lock.json` (commitar), `--migrar-v7`, `--v6`; `atualizar.md` explica "não cruza major"; README tabela de componentes (BMAD 7.2.1; 6.12 legado), troubleshooting (`bmad-prd não existe` → "é v7: stories via Sofia/template; ver referencia/bmad.md"; "skills BMAD dão HALT" → `uv` + `cbs instalar-bmad --update`); INSTALL pré-requisitos (Node 18 pro CBS, **22 + uv pro BMAD 7**).
- [ ] **Step 4:** PASS + `npm test`. **Step 5:** commit `docs: BMAD 7 e Superpowers 7.0.2 nas skills, commands e guias`.

### Task 12: Superpowers — chave canônica, detecção exata, piso 7.0.2

**Files:** Modify `src/superpowers.js`, `src/status.js:136-148`, `src/remover.js:116` · Create `test/superpowers.test.js` · `package.json`

- [ ] **Step 1: testes** (fixture de `installed_plugins.json` + `settings.json` em HOME temporário, como os testes de smoke):
  - `SUPERPOWERS_CANONICO === 'superpowers@claude-plugins-official'`; instruções de instalação/atualização/remoção usam a constante.
  - `plugInstalado` **não** casa `superpowers-chrome@superpowers-marketplace` sozinho (só `superpowers@<qualquer>`).
  - `status`: mostra a chave **habilitada** (lida de `enabledPlugins`), avisa `< 7.0.2` e avisa quando as duas chaves `superpowers@*` estão habilitadas; lista entradas de projeto < 7.0.2.
- [ ] **Step 2:** FAIL. **Step 3:** implementar (comparação semver simples sem dependência). **Step 4:** PASS + `npm test`. **Step 5:** commit `feat(superpowers): marketplace canônico oficial, detecção exata e piso 7.0.2`.

### Task 13: Versão 0.18.0 + CHANGELOG

**Files:** Modify `package.json` (`"version": "0.18.0"`), `base/VERSAO`, `CHANGELOG.md`

- [ ] **Step 1:** bump nos dois arquivos; `npm test` (há teste que compara VERSAO × package.json? se houver, deve passar; se não, `node -e "assert(require('./package.json').version===fs.readFileSync('base/VERSAO','utf8').trim())"` como checagem manual).
- [ ] **Step 2:** entrada `## [0.18.0] - <data>` com seções: **BMAD 7** (instalação fixada 7.2.1/`#v7.2.1`, setup headless, pt-BR via `rules.toml`, stories via Sofia/template EARS, persona dev v7), **Compatibilidade** (6.12 legado fixado em 6.12.4; `atualizar` não cruza major; `--migrar-v7` opt-in com backup), **Corrigido** (npx sem versão resolvia 7.2.1: install/update falhavam e `--force` apagava `_bmad/`), **Superpowers** (canônico `claude-plugins-official`, piso 7.0.2, ajustes Fase 1/2/5), **Requisitos** (Node 22 + `uv` para BMAD 7).
- [ ] **Step 3:** `npm test` → PASS. **Step 4:** commit `chore: release 0.18.0`.

### Task 14: Validação ponta a ponta em repositório descartável (não o cbs-lab)

Tudo dentro de `$S=/tmp/claude-1000/s/<sessão>/scratchpad/bmad7-val` com **HOME isolado** (o CBS grava `~/.claude/cbs-overrides/.projetos-bmad` e o instalador v7 grava `~/.bmad/last-agents.json`):

```bash
export S=/tmp/claude-1000/s/<sessão>/scratchpad/bmad7-val
export REAL_HOME=$HOME HOME=$S/home npm_config_cache=$REAL_HOME/.npm UV_CACHE_DIR=$REAL_HOME/.cache/uv DO_NOT_TRACK=1
mkdir -p $HOME $S/novo && cd $S/novo && git init -q && echo '# val' > README.md && git add . && git commit -qm init
```

- [ ] **A. Instalação nova v7:** `node /home/axcel/claude-bmad-superpowers/bin/cli.js instalar-bmad` → exit 0; existem `.claude/skills/bmad/SKILL.md`, `.claude/skills/bmod-method/bmod.toml` (`version = "7.2.1"`), `skills-lock.json` (refs `v7.2.1`), `_bmad/config.toml`, `_bmad/scripts/render_skill.py`, `_bmad/custom/rules.toml` (pt-BR); `npx --yes bmad-method@7.2.1 status -d .` → exit 0 e "Everything the modules ask for is in place" (ou só `bmad setup` pendente); `node …/bin/cli.js status` → `BMAD 7.2.1 (setup ok)`.
- [ ] **B. Shims e customização:** `uv run --no-cache _bmad/scripts/render_skill.py --project-root . --skill .claude/skills/bmad-agent-po --require-version 2` → exit 0, sem `HALT`; `uv run --no-cache _bmad/scripts/resolve_customization.py --check` (args conforme `--help`) → sem erro sobre `rules.toml`; o workflow renderizado de `bmad-agent-dev` contém a frase pt-BR. **Anotar o caminho real de `tickets.py` após setup** (esperado `_bmad/method/scripts/tickets.py` — não verificado) e corrigir `referencia/bmad.md` se diferente.
- [ ] **C. Re-execução idempotente:** `instalar-bmad --update` → exit 0; `rules.toml` sem duplicata; `setup.py` não reclama de resposta já gravada.
- [ ] **D. Ensaio de migração v6→v7:** `mkdir $S/v6 && cd $S/v6 && git init … && npx --yes bmad-method@6.12.4 install --directory . --action install --tools claude-code --modules bmm,core --communication-language pt-BR --document-output-language pt-BR --yes`; criar `_bmad-output/planning-artifacts/epics.md` e `_bmad-output/implementation-artifacts/sprint-status.yaml` mínimos; commit. Então: (1) `cli.js atualizar --skip-self-update --projetos $S/v6` (registrar antes) → continua **6.12.4**; (2) sujar `_bmad/x` → `instalar-bmad --migrar-v7` **recusa**; limpar; (3) `instalar-bmad --migrar-v7` → backup em `$HOME/.claude/cbs-overrides/backups/bmad-v6/…`, skill `bmad` presente, `setup.py` aceitou `_bmad/` v6 (**ponto aberto: confirmar que `reject_unusable_bmad` não recusa `_bmad` v6**), saída pede "bmad setup" + "bmad migrate method (2 artefatos)". (4) Manual em Claude Code no `$S/v6`: "bmad setup" → Clean up v6 com backup `.v6-v7-migration-backup-*`; "bmad migrate method" → árvore `initiative-*/tickets/…`; registrar o que pediu de aprovação.
- [ ] **E. Fluxo CBS (exige o 0.18.0 instalado no `~/.claude` real — gate do usuário antes):** no `$S/novo`, `claude -p "/executar --auto docs/prompts/val.md"` com prompt mínimo (função `soma(a,b)` + teste `node --test`). Verificar: Fase 3 gerou `_bmad-output/backlog/story-*.md` com `REQ-01` e tabela Verification (`BMAD: template`); plano em `docs/superpowers/plans/` com `### Task N:`; `.superpowers/sdd/<plano>/` com ledger e reports citando REQ; nenhum uso de `bmad-build`; entrega final com `BMAD: template`. Repetir em modo normal com um PRD curto pra exercitar Sofia ("break this into stories").
- [ ] **F. Superpowers:** `node …/bin/cli.js status` mostra chave habilitada, versão ≥ 7.0.2 (após troca/atualização manual no Claude Code) e aviso se as duas estiverem habilitadas.
- [ ] **G. Resultado:** gravar `docs/analises/<data>-validacao-bmad-7.md` com saídas coladas; só então publicar 0.18.0 e iniciar o rollout (seção 4.3 item 3).

### Task 15: Memória — outbox lock se auto-corrige e `status` acusa a falha

Contexto: diagnóstico em `/home/axcel/cbs-lab/docs/analises/2026-12-08-diagnostico-extracao-memoria.md`. Após restauração da home, `outbox/.kernel-lock` ganhou novo `dev:ino`; o marcador `outbox/lock` (`cbs-kernel-lock-v1 <dev>:<ino>`) ficou com o valor antigo e `withLock()` em `base/memoria/outbox.mjs` lança `outbox_lock_identity_changed` em toda operação → captura/extração param em silêncio em todos os projetos; `cbs memoria status/check` seguem "ready".

**Files:** `base/memoria/outbox.mjs` (withLock), o código de `cbs memoria status`/`check` (localizar em `src/`/`base/memoria/`), testes em `test/memoria-store.test.js` ou novo `test/memoria-outbox-lock.test.js` (registrar no script `test` do `package.json`).

- [ ] Teste (falha primeiro): estado com marcador `cbs-kernel-lock-v1` cujo `dev:ino` difere do `.kernel-lock` atual → operação do outbox (`cursor`) **passa** e o marcador é regravado com o `dev:ino` atual.
- [ ] Implementar: em `withLock`, quando o marcador tem o formato `cbs-kernel-lock-v1` mas o `dev:ino` difere **e** o flock do `.kernel-lock` atual já foi obtido, regravar o marcador de forma atômica (tmp + rename/link, modo 0600) em vez de lançar. Manter o erro para marcador em formato desconhecido/legado e para troca do `.kernel-lock` **durante** a execução (`sameKernelInode`).
- [ ] Teste: `cbs memoria status`/`check` executam uma sonda read-only do outbox (ex.: `createOutbox(stateDir).cursor(...)`) e relatam `outbox_lock_identity_changed`/erro de outbox em vez de "ready" quando a sonda falha.
- [ ] Rodar `npm test` completo → verde.
- [ ] Commit: `fix(memoria): outbox lock se auto-corrige após troca de inode e status acusa falha do outbox`.

### Task 16: Executor — execução paralela por trilhas (hoje é 1 task por vez)

Pedido do usuário (2026-12-08): o `/executar` deve paralelizar várias tasks; hoje o SDD despacha 1 implementer por vez e o executor proíbe worktree.

**Files:** Create `base/skills/executor-bmad-superpowers/referencia/paralelo.md` · Modify `base/skills/executor-bmad-superpowers/SKILL.md` (Fase 1 passo 4 "Sem worktree"; Fase de execução que invoca o SDD; flags), `referencia/dispatch.md` (se citar "um implementer por vez"), `base/commands/executar.md` e `base/commands/piloto.md` (flag) · Modify `test/executor-bmad7.test.js` (asserts de conteúdo) · README (seção do /executar: 2-3 linhas).

- [ ] **Step 1: testes de conteúdo (falham primeiro):** `referencia/paralelo.md` existe e cita: "trilha", "worktree", matriz de arquivos por task, "paralelo=", limite padrão 4, merge sequencial das trilhas, review por trilha, review final da branch integrada, limpeza de worktree/branch/docker após integrar; `SKILL.md` cita `referencia/paralelo.md` e a flag `paralelo=` e continua < 20_000 bytes; commands `executar.md`/`piloto.md` documentam `paralelo=N` e `paralelo=off`.
- [ ] **Step 2: conteúdo de `referencia/paralelo.md`:**
  1. **Quando:** depois do gate do plano, se o plano tem ≥ 2 tasks independentes. Padrão ligado (`paralelo=4`); `paralelo=off` volta ao SDD sequencial puro; `paralelo=N` limita trilhas simultâneas.
  2. **Matriz de conflito (o executor monta, grava no ledger):** para cada task, os arquivos de **Files** + arquivos de teste + `package.json`/arquivos de registro compartilhados; dependências explícitas (task X consome símbolo/arquivo produzido por Y). Duas tasks são da mesma trilha se compartilham arquivo de código ou dependem uma da outra; arquivos de "registro" (ex.: `package.json` scripts, índices, CHANGELOG) **não** forçam mesma trilha — viram conflito trivial resolvido no merge. Tasks de release/versão/validação final ficam fora das trilhas (rodam depois do merge).
  3. **Trilhas:** cada trilha = cadeia ordenada de tasks; uma branch `feat/<slug>-<trilha>` + worktree próprio (`superpowers:using-git-worktrees`) a partir do mesmo commit base. Um implementer por trilha (modelo pelo `models.yml`/roteamento por domínio da task), que faz as tasks da trilha em ordem, com TDD e commit por task, report por task no workspace do plano. Sem 2 implementers no mesmo worktree.
  4. **Review:** um `cbs-reviewer` por trilha ao fim da trilha (pacote de diff base..head da trilha, briefs e reports da trilha); fix loop do SDD (até 5 rodadas) dentro da trilha.
  5. **Integração:** merge sequencial das trilhas na branch principal do plano (ordem: a trilha com mais dependentes primeiro); conflito → um implementer resolve com os dois lados + briefs, roda a suíte inteira; depois roda tasks finais (versão/CHANGELOG/validação) e o **review final da branch integrada** (como hoje) + gate de integração.
  6. **Ledger:** linhas `Trilha <nome>: tasks <lista> — worktree <path> — status`; regra de retomada pós-compactação: trilha com todas as tasks `complete` não é redespachada.
  7. **Limites:** no máximo `paralelo` trilhas ao mesmo tempo; se a matriz der 1 trilha só → sequencial normal sem worktree.
  8. **Limpeza obrigatória (regra dura):** depois que cada trilha é integrada (merge feito e suíte verde na branch principal), o executor **apaga o worktree e a branch da trilha** (`git worktree remove <path>` + `git branch -d feat/<slug>-<trilha>`; `git worktree prune` no fim) — worktree esquecido polui o disco. Mesma regra pro **Docker**: tudo que uma trilha subir (containers, volumes, networks, imagens de build) usa nome/projeto da trilha (`docker compose -p <slug>-<trilha>`) e é derrubado na integração (`docker compose -p <slug>-<trilha> down -v --remove-orphans`, e `docker image rm` das imagens construídas só pra trilha). O ledger registra `Trilha <nome>: limpa (worktree, branch, docker)`; a entrega final lista o que foi limpo e acusa qualquer sobra.
- [ ] **Step 3: SKILL.md:** trocar "**Sem worktree** — trabalhe na branch" por "sem worktree no modo sequencial; no paralelo, siga `referencia/paralelo.md`"; na invocação do SDD, quando houver ≥ 2 trilhas, invocar o SDD **por trilha** (passando o subconjunto de tasks e o worktree) em paralelo e integrar conforme `referencia/paralelo.md`; documentar `paralelo=` junto de `models=`. Manter < 20_000 bytes (enxugar redação se preciso, sem perder regra).
- [ ] **Step 4:** `npm test` → PASS. **Step 5:** commit `feat(executor): execução paralela por trilhas em worktrees (paralelo=N)`.

### Task 17: Domínio database sempre carrega a skill `dba`

Pedido do usuário (2026-12-08): toda execução que mexe em banco roda a skill `dba` (https://github.com/u1pns/skill-dba, instalada em `~/.claude/skills/dba/`, `name: dba`).

**Files:** Modify `base/personas/dominios/database.md` (remover "não há skill oficial"; nova seção no topo), `base/skills/executor-bmad-superpowers/referencia/dispatch.md` (linhas do domínio e ordem de leitura), `base/skills/executor-bmad-superpowers/referencia/roteamento.md` (linha `database`), `base/skills/revisor/SKILL.md` (revisão de diff que toca banco) · Modify `test/executor-bmad7.test.js` (asserts) · README (1 linha na seção de domínios/skills recomendadas).

- [ ] **Step 1: testes de conteúdo (falham primeiro):** `database.md` cita `~/.claude/skills/dba/SKILL.md` e `references/` e não contém "não há skill oficial"; `dispatch.md` põe a skill `dba` na ordem de leitura quando o domínio é `database` (depois do rulebook `database.md`); `roteamento.md` linha database cita `dba`; `revisor/SKILL.md` manda a lente de revisão ler a skill `dba` quando o diff toca arquivos do domínio database; todos dizem "se não existir na instalação, siga sem ela e anote".
- [ ] **Step 2:** implementar. Regra: subagent com domínio `database` lê `~/.claude/skills/dba/SKILL.md` **por caminho** (padrão CBS, nunca conteúdo colado) e o `references/adv-*.md` que o router da skill indicar; o rulebook `database.md` continua valendo (padrões do projeto vencem; regras inegociáveis dele + protocolo de segurança da skill — nunca DROP/TRUNCATE/DELETE sem WHERE sem confirmação). No contexto principal, trabalho de banco fora do executor → invocar a skill `dba`.
- [ ] **Step 3:** `npm test` → PASS. **Step 4:** commit `feat(dominios): domínio database carrega a skill dba`.

---

## 7. Go / no-go

- **GO imediato para a Task 1 isolada (0.17.1):** o CBS publicado hoje falha em `instalar-bmad`/`atualizar` e o `--force` destrói `_bmad/` de projetos — fixar `@6.12.4` resolve sem risco.
- **GO condicional para 0.18.0:** com as Tasks 2-13 e a Task 14 A-F verdes.
- **NO-GO para upgrade automático dos 7 projetos registrados:** migração só opt-in, um projeto por vez, piloto NorFlor.

**Top 3 riscos**

1. **`npx bmad-method` sem versão (já em produção):** install e update falham; `instalar-bmad --force` cai no fallback que apaga `_bmad/` inteiro (com `_bmad/custom/`) e depois falha → projeto sem BMAD. Mitigação: Task 1 agora.
2. **Migração v6→v7 é conduzida por agente, não por script:** `bmad setup` (Clean up v6) e `bmad migrate method` (reescreve `epics.md`/`sprint-status.yaml` em árvore de tickets com `git mv`) pedem aprovação; até lá o projeto fica misto (skills v7 dão HALT sem setup, skills v6 aposentadas continuam). 5 dos 7 projetos têm artefatos de sprint e 4 têm de 67 a 217 arquivos sujos. Mitigação: opt-in, pré-condição de árvore limpa, backup fora do projeto, piloto.
3. **Contrato do executor e novas dependências:** as skills que a Fase 3 usa foram removidas (`bmad-create-epics-and-stories`, `bmad-spec`, `bmad-prd`, `bmad-architecture`); a story vira ticket EARS com status no plan; a persona dev v6 fica obsoleta. Além disso o BMAD 7 exige `uv` (Python 3.11+) em toda skill, Node 22 pro instalador, rede pro GitHub a cada install/update, e telemetria `skills.sh` por padrão. `bmad-build` (v7) dispara sozinho em "trabalho delegado" e concorre com `/executar`. Mitigação: Task 10 (`referencia/bmad.md`, template como padrão, proibição explícita), `--no-telemetry`, refs fixos `#v7.2.1`, preflight.

**Riscos menores:** o CBS aceita os defaults das perguntas de config do v7 (`repo_topology=monorepo`, `design_system=""`) em nome do usuário; o caminho de `tickets.py` após setup e a aceitação de `_bmad/` v6 pelo `setup.py` não foram verificados (Task 14 B/D); o marketplace oficial do Superpowers fixa SHA e pode atrasar releases.
