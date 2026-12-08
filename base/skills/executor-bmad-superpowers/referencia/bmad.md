# BMAD no executor — detecção e stories (v7 e legado v6.12)

Leia só a seção do major detectado. Esta é a **única** referência que cita skills BMAD pelo nome.

## Detecção

Avalie **na ordem**; a primeira linha que casar vence e as seguintes não se aplicam.

| # | Sinal no projeto | Major | Ação |
|---|---|---|---|
| 1 | skill `bmad` (`.claude/skills/bmad/`) **sem** `_bmad/scripts/render_skill.py` | v7 sem setup | **pare** e peça `cbs instalar-bmad --update` (roda o setup headless) |
| 2 | skill `bmad` **e** `_bmad/scripts/render_skill.py`, **sem** `uv` no PATH | v7 sem uv | só o caminho **template** (skills v7 dão HALT sem `uv`); registre `BMAD: template (uv ausente)` |
| 3 | skill `bmad` **e** `_bmad/scripts/render_skill.py`, **com** `uv` no PATH | v7 pronto | siga §BMAD 7 |
| 4 | `_bmad/_config/manifest.yaml` **sem** skill `bmad` | v6 | siga §BMAD 6.12 (legado) + 1 linha recomendando `cbs instalar-bmad --migrar-v7` |
| 5 | nenhum dos anteriores | — | ofereça `/instalar-bmad`; só se o usuário recusar (ou em auto) simule a disciplina de story e registre `BMAD: simulado` |

## BMAD 7

Pasta de saída: `output_folder` em `_bmad/config.toml` `[core]` (default `_bmad-output`). Chame-a `{output_folder}`.

Stories (sempre ≥1), pelo que existe — você responde os menus:

- PRD **e** arquitetura existem (`prd-*.md`/`arch-*.md`, ou `PRD.md`/`Architecture.md`) → `bmad-agent-po` (Sofia): "break this into stories". Em auto acrescente: "headless — não pare pra perguntar; registre Open question".
- SPEC/PRD sem arquitetura em modo **normal** → Sofia: "distill … into an epic and break it into stories".
- Caso pequeno (o padrão) → story a partir de `.claude/skills/bmad-agent-po/assets/story-template.md`, gravada em `{output_folder}/backlog/story-<slug>.md`: requisitos EARS com IDs locais `REQ-01..`, tabela **Verification** preenchida; marque `BMAD: template`.
- Decisão de produto → John (`bmad-agent-pm`, template `prd`, modo fast). Arquitetura nova → Winston (`bmad-agent-architect`, `arch-spine`/`arch-epic`).

**Nunca** `bmad-build`, `bmad-build-auto` nem `bmad-code-review` no fluxo: SDD (implementação) e `revisor` (revisão) são o motor. Commite os artefatos.

Fase 7: se a story veio da árvore de tickets de Sofia (repo store), marque `tickets.py mark <ref> built` (script em `.claude/skills/bmod-method/scripts/tickets.py`); **nunca** `done` — quem fecha é a pessoa.

## BMAD 6.12 (legado)

Skills reais, e **você** responde os menus delas:

- `PRD.md` **e** `Architecture.md` existem (`_bmad-output/` ou `docs/`) → `bmad-create-epics-and-stories`; responda "Continue"/defaults em todo "wait for user".
- Há SPEC e modo **normal** → `bmad-spec` "break this into stories" (chamada programática roda *headless* e **nunca** quebra em stories — não use em auto).
- Senão (o caso pequeno comum) → **não** rode `bmad-create-epics-and-stories`: gere a story mínima a partir do template dela (`.claude/skills/bmad-create-epics-and-stories/templates/epics-template.md`) com critérios de aceite, tasks, File List e Dev Agent Record; marque `BMAD: v6-legado`.
- PRD só com decisão de produto: `bmad-prd` em `Fast path`. Arquitetura nova: `bmad-architecture`.

Recomende `cbs instalar-bmad --migrar-v7` em 1 linha na entrega.
