# Execução paralela por trilhas (`paralelo=N`)

O SDD despacha 1 implementer por vez. Para tasks independentes o executor agrupa as tasks em **trilhas**, cada uma num **worktree** próprio, e integra no fim.

## 1. Quando

Depois do gate do plano (Fase 4), se o plano tem ≥ 2 tasks independentes. Padrão ligado (`paralelo=4`). `paralelo=off` volta ao SDD sequencial puro (sem worktree); `paralelo=N` limita as trilhas simultâneas (limite padrão 4). A matriz dando 1 trilha só → sequencial normal, sem worktree.

## 2. Matriz de arquivos por task (o executor monta e grava no ledger)

Para cada task: arquivos de **Files** + arquivos de teste + arquivos de registro compartilhados; mais dependências explícitas (X consome símbolo/arquivo produzido por Y). Duas tasks são da **mesma trilha** se compartilham arquivo de código ou uma depende da outra. Arquivos de registro (`package.json` scripts, índices, CHANGELOG) **não** forçam mesma trilha: viram conflito trivial resolvido no merge. Tasks de release/versão/validação final ficam **fora** das trilhas e rodam depois do merge.

## 3. Trilhas

Trilha = cadeia ordenada de tasks, com branch `feat/<slug>-<trilha>` e worktree próprio (`superpowers:using-git-worktrees`) a partir do mesmo commit base. **Um implementer por trilha** (modelo pelo `models.yml`/domínio da task) que faz as tasks em ordem, TDD e commit por task, report por task no workspace do plano. Nunca 2 implementers no mesmo worktree.

## 4. Review por trilha

Um reviewer (`reviewer` do `models.yml`) por trilha, ao fim dela: pacote de diff base..head da trilha, briefs e reports da trilha. O fix loop do SDD (até 5 rodadas) roda dentro da trilha.

## 5. Integração

Merge **sequencial** das trilhas na branch principal do plano (a trilha com mais dependentes primeiro). Conflito → um implementer resolve com os dois lados + briefs e roda a suíte inteira. Depois: tasks finais (versão/CHANGELOG/validação) e o **review final da branch integrada** (como no sequencial) + gate de integração.

## 6. Ledger e retomada

Linhas `Trilha <nome>: tasks <lista> — worktree <path> — status`. Após compactação, trilha com todas as tasks `complete` não é redespachada.

## 7. Invocação do SDD

Com ≥ 2 trilhas, invoque o SDD **por trilha** (subconjunto de tasks + worktree), em paralelo, com as mesmas regras de `SKILL.md` (Model Selection, "Pare antes do `### Finish`").

## 8. Limpeza obrigatória (regra dura)

Depois que cada trilha é integrada (merge feito e suíte verde na branch principal) apague o worktree e a branch da trilha: `git worktree remove <path>` + `git branch -d feat/<slug>-<trilha>`; `git worktree prune` no fim. **Docker:** tudo que a trilha subir (containers, volumes, networks, imagens de build) usa o projeto `docker compose -p <slug>-<trilha>` e é derrubado na integração: `docker compose -p <slug>-<trilha> down -v --remove-orphans` e `docker image rm` das imagens construídas só para a trilha. Ledger: `Trilha <nome>: limpa (worktree, branch, docker)`. A entrega final lista o que foi limpo e acusa qualquer sobra.
