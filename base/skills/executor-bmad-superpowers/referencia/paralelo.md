# Execução paralela por trilhas (`paralelo=N`)

O SDD despacha 1 implementer por vez. Para tasks independentes o executor agrupa as tasks em **trilhas**, cada uma num **worktree** próprio, e integra no fim.

## 0. Reconciliação com o SDD

A regra do SDD ("nunca 2 implementers em paralelo") existe para não haver 2 implementers na mesma árvore; worktrees separados a removem. **O executor (contexto principal) é o único controlador de todas as trilhas** — sem subagentes-controladores (subagent não dispara subagent). Para cada trilha ele roda o laço do SDD (brief → implementer → review → fix loop); implementers de trilhas **diferentes** rodam simultâneos, cada um no seu worktree. **Nunca 2 implementers no mesmo worktree.** O worktree é criado pelo executor (`git worktree add -b feat/<slug>-<trilha> ~/.local/state/cbs/worktrees/<slug>-<trilha> <base>`); a proibição de `using-git-worktrees` do modo sequencial não vale aqui.

## 1. Quando

Depois do gate do plano (Fase 4), se o plano tem ≥ 2 tasks independentes. Padrão ligado (`paralelo=3`; padrão 3). Precedência: flag `paralelo=N|off` no comando > chave `paralelo: N` (ou `off`) em `~/.claude/cbs-overrides/models.yml` > 3. `off` volta ao SDD sequencial puro (sem worktree); `N` limita as trilhas simultâneas. A matriz dando 1 trilha só → sequencial normal, sem worktree.

## 2. Matriz de arquivos por task (o executor monta e grava no ledger)

Ponto de partida: a seção `<frentes>` do prompt refinado (frentes sem arquivos em comum = trilhas candidatas; `depende de:` = mesma trilha; arquivos marcados `registro:` não forçam mesma trilha; `paralelismo sugerido: N` = nº inicial de trilhas, limitado pelo `paralelo` configurado). É hipótese inicial — o plano manda, e a matriz abaixo valida. Para cada task: arquivos de **Files** + arquivos de teste + arquivos de registro compartilhados; mais dependências explícitas (X consome símbolo/arquivo produzido por Y). Duas tasks são da **mesma trilha** se compartilham arquivo de código ou uma depende da outra. Arquivos de registro (`package.json` scripts, índices, CHANGELOG) **não** forçam mesma trilha: viram conflito trivial resolvido no merge. Tasks de release/versão/validação final ficam **fora** das trilhas e rodam depois do merge.

## 3. Trilhas

Trilha = cadeia ordenada de tasks, com branch `feat/<slug>-<trilha>` e worktree próprio (criado pelo executor, regra do §0: `git worktree add -b feat/<slug>-<trilha> ~/.local/state/cbs/worktrees/<slug>-<trilha> <base>`) a partir do mesmo commit base. **Um implementer por trilha** (modelo pelo `models.yml`/domínio da task) que faz as tasks em ordem, TDD e commit por task, report por task no workspace do plano. Nunca 2 implementers no mesmo worktree.

## 4. Review por trilha

Modelo único: **um** review por trilha, ao fim dela (veredito por task), no lugar do task review do SDD; pacote de diff base..head da trilha, briefs e reports da trilha. Fix loop de até 5 rodadas por trilha. O review final do SDD **não** roda por trilha: há exatamente **um** review final, na branch integrada (§5).

## 5. Integração

Merge **sequencial** das trilhas na branch principal do plano (a trilha com mais dependentes primeiro). Conflito → um implementer resolve com os dois lados + briefs e roda a suíte inteira. Depois: tasks finais (versão/CHANGELOG/validação) e o **review final da branch integrada** (como no sequencial) + gate de integração.

## 6. Ledger e retomada

Um **único** ledger, no workspace do plano do worktree principal (`.superpowers/sdd/<plano>/progress.md`); briefs e reports também moram lá (implementers recebem caminhos absolutos). Linhas `Trilha <nome>: tasks <lista> — worktree <path> — status`. Retomada após compactação: trilha completa, integrada e limpa → pule; completa e não integrada → faça o merge; integrada e não limpa → rode a limpeza (§8); parcial → retome na primeira task sem `complete`, conferindo `git log` no worktree da trilha.

## 7. Execução

Com ≥ 2 trilhas, rode o laço do SDD por trilha (subconjunto de tasks + worktree) conforme §0, com as mesmas regras de `SKILL.md` (Model Selection, "Pare antes do `### Finish`").

## 8. Limpeza obrigatória (regra dura)

Depois que cada trilha é integrada (merge feito e suíte verde na branch principal) apague o worktree e a branch da trilha: `git worktree remove <path>` + `git branch -d feat/<slug>-<trilha>`; `git worktree prune` no fim. **Docker:** tudo que a trilha subir (containers, volumes, networks, imagens de build) usa o projeto `docker compose -p <slug>-<trilha>` e é derrubado na integração: `docker compose -p <slug>-<trilha> down -v --remove-orphans` e `docker image rm` das imagens construídas só para a trilha. Ledger: `Trilha <nome>: limpa (worktree, branch, docker)`. A entrega final lista o que foi limpo e acusa qualquer sobra.
