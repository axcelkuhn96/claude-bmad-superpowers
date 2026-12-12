# Fase 6b — Aceite adaptativo (executor)

Depois da Fase 6 e antes da Fase 7. Confere a entrega **como o usuário a vê**, escolhendo os exames pelo que ela faz. Regras lidas por caminho; nada aqui é colado em prompt.

## 1. Seleção (pelos tipos/domínios das tasks e pelo diff)

| Exame | Roda quando | O que confere | Papel → agente | Nome | Report |
|---|---|---|---|---|---|
| Exame 1 — Funciona | alguma task `ui` ou fluxo visível ao usuário (tela, PDF, export, e-mail) | **por tela, como titular:** criar, editar, excluir, exportar; números exibidos conferidos com conta à mão; depois **sub-usuário SEM permissão** (403 e nenhum link visível) e **COM permissão**; **isolamento:** nada de outro titular/tenant aparece. Dado só criado pela tela, só na conta de teste, e **cada registro criado listado no report**. Textos vedados (que soam como parecer/garantia) vêm do CLAUDE.md/plano do projeto, quando houver. Read-only no código; veredito por tela: ok / defeito (passo a passo + print) | `tester` → cbs-tester (Playwright; venv do projeto/usuário, ex. `/tmp/pwval`; nunca `agent-browser`) | `aceite-e1` | `.superpowers/sdd/<plano>/aceite-exame1-funciona.md` |
| Exame 2 — Telas (UI/UX) | alguma task `ui` / domínio `frontend` | `impeccable` em modo **critique** (ver subseção abaixo) + `anti-ui-slop` + arquivo de design system do projeto (tokens/classes) + CLAUDE.md do projeto, em **390** px e **1440** px, headless, em **todas** as telas tocadas; veredito passa/não passa e **lista literal de trocas** por severidade | `reviewer` com lente UI → cbs-reviewer; screenshots via Playwright | `aceite-e2` (fix: `aceite-e2-fix`) | `.superpowers/sdd/<plano>/aceite-exame2-telas.md` (fix: `aceite-exame2-fix.md`) |
| Exame 3 — Dado válido no contexto | a entrega **mostra ao usuário** número, data, valor, prazo, cálculo, classificação ou texto de domínio (tela, PDF, relatório, API consumida por tela) — inclusive tasks backend | cada número/data/frase exibido está certo **para aquele caso**: confere com a **norma/fonte lida** (citar documento, artigo/seção) e com **conta** refeita à mão (mostrar a conta); reprova texto que soe como parecer/opinião onde deveria ser dado; reprova valor plausível mas não verificado | `decisor`: skill `decisor-*` instalada cujo domínio bate com a tela (ex.: `decisor-geologico`), lida por caminho `~/.claude/skills/decisor-<dominio>/SKILL.md`; senão `architect` (cbs-architect) com o rulebook do domínio. **Roda em Opus** — o dispatch passa `model: opus` explícito sempre que o agente resolvido não for Opus (o cbs-architect é `fable`; `decisor` ausente do `models.yml` = default opus; Codex: `architect_sol`) — exceção explícita à regra de subagentes em Sonnet: erro de domínio passa batido em modelo menor | `aceite-e3` | `.superpowers/sdd/<plano>/aceite-exame3-dado.md` |

Nenhum gatilho → chat `Fase 6b — aceite: pulada (sem tela nem dado exibido)`.

Flags (vencem a seleção automática): `aceite=off` desliga a fase; `aceite=1,3` roda só os exames listados (a flag vence: exame sem gatilho roda mesmo assim). Com `paralelo` ativo o aceite roda uma vez, sobre a **branch integrada** (depois das Fases 5/6), não por trilha.

## Exame 2 — critique com lista literal de trocas

- Método: `~/.claude/skills/impeccable/reference/critique.md` lido por caminho — Assessment A (revisão de design) e B em subagentes isolados; B = `impeccable detect` quando disponível, senão auditoria por script no navegador, e então a **primeira linha do report** é o banner DEGRADED do critique.md. Skill/reference ausente → segue sem e anota `skill <nome> ausente`.
- Tela de dashboard / dados: a crítica aplica também o screenshot QA pass de `~/.claude/skills/dashboard-design/references/qa.md` (e `SKILL.md`), lidos por caminho; ausente → segue sem e anota `skill dashboard-design ausente`.
- Checklist genérico (o específico vem do design system e do CLAUDE.md do projeto): casca/layout do app, tokens do design system, rótulos claros, recusa/erro junto do campo, toast, modal de exclusão com estado carregando, máscaras, textos vedados, sem rolagem lateral, foco visível, contraste, alvos de toque.
- Saída: veredito passa/não passa, contagem P0–P3 e **lista literal de trocas por severidade (arquivo, antes, depois)**, com `alternativa mínima` opcional por item. Reprova se houver P0/P1.
- Sem perguntas ao usuário: as perguntas de fechamento do critique são trocadas pela lista literal; linha no report `Questions skipped: gate automático — trocas literais no report`.
- Fix: um dispatch `aceite-e2-fix` aplica a lista e grava `aceite-exame2-fix.md`. O fixer só recusa um item com motivo explícito (ex.: conflita com o design system do projeto); itens recusados abrem o report.
- Servidor/overlay local subido para o critique é parado antes do report; read-only, sem mutar arquivos do projeto (semântica `live-server stop --keep-inject`). Timebox ~25 min por exame.

## Exame 3 — dado no contexto (complementos)

Lê os reports do exame 1, do exame 2 e `aceite-exame2-fix.md` mais os prints. Pode mandar **tirar** texto ou faixa; **não pode mandar preencher campo**. Saída: veredito e **lista literal de trocas** (arquivo, texto velho, texto novo). Decide sozinho; nada vai ao dono.

## 2. Execução

- Ordem: exames 1 e 2 **em paralelo** (read-only sobre o app rodando; podem compartilhar a instância) → `aceite-e2-fix` (se o exame 2 reprovou) → exame 3, que lê os reports dos anteriores.
- Ciclo do app: suba **uma vez**, antes dos exames, como o projeto documenta (README/CLAUDE.md/docker compose com `-p <slug>-aceite`), com dados de teste próprios (credenciais por perfil: seeders/README; sem credencial de um perfil → o exame 1 desse perfil é PENDENTE). Mantenha de pé durante as rodadas de fix: após cada fix dispatch, reinicie/rebuild antes de re-executar o exame reprovado. Derrube só depois do último exame/rodada, **também em falha ou aborto**: `docker compose -p <slug>-aceite down -v --remove-orphans` e `docker image rm` das imagens construídas só para o aceite (regra de `paralelo.md` §8). Ledger: `aceite: ambiente limpo`.
- App não sobe / sem docker / sem dados de teste / sem credencial: o exame afetado vira **PENDENTE** na entrega, com o motivo — nunca "pulada" nem ✅. O exame 3 ainda roda sobre código + norma + conta à mão, marcado `sem app rodando`.
- Prompt de cada exame: caminhos do plano, das stories, do diff e do report; rulebooks por caminho, nunca conteúdo colado (`dispatch.md`).

## 3. Reprovação

Achado reprovado → **um** fix dispatch por rodada (agrupa os achados de todos os exames reprovados; "rodada" = fix + re-exame) (`refactor`, ou `implementer_frontend` se o achado for de tela) + re-execução **só** do exame que reprovou. Máx. 2 rodadas; depois vira **pendência explícita** na entrega, nunca "passou".

Chat: `Fase 6b — aceite: exame1 ✅/❌, exame2 ✅/❌ (N achados), exame3 ✅/❌ — <arquivos>`; detalhe só nos arquivos.
