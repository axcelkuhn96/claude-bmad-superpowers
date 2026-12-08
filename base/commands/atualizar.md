---
description: Atualiza o pacote claude-bmad-superpowers, o plugin Superpowers e oferece atualizar BMAD nos projetos registrados. Preserva customizações em ~/.claude/cbs-overrides/.
---

Você vai atualizar o pacote claude-bmad-superpowers e suas dependências.

A CLI roda pela ferramenta Bash, **sem TTY**: ela não consegue perguntar nada. Por isso a pergunta sobre BMAD é sua (via `AskUserQuestion`), e a CLI recebe a decisão por flag.

## Passos

1. Atualize pacote, skills/commands/personas e Superpowers, **sem tocar nos projetos BMAD**:
   ```bash
   npx claude-bmad-superpowers atualizar --skip-bmad
   ```
   A saída mostra: versão antiga vs nova, arquivos do `base/` recopiados (só os com marcador `claude-bmad-superpowers:base`), customizações preservadas em `~/.claude/cbs-overrides/` (inclusive `models.yml`) e a instrução pra atualizar o Superpowers dentro do Claude Code.

2. Liste os projetos BMAD registrados e a versão em cada um:
   ```bash
   npx claude-bmad-superpowers status
   ```
   (seção "Projetos BMAD registrados").

3. Pergunte ao usuário (`AskUserQuestion`; se não estiver disponível, texto corrido) se quer atualizar BMAD em **todos**, em **alguns** (quais) ou em **nenhum**. Default: nenhum.

4. Rode conforme a resposta (a CLI atualiza **dentro do major** de cada projeto: v6 → `bmad-method@6.12.4 install --action update`; v7 → `bmad-method@7.2.1 install -m core-tools#v7.2.1,method#v7.2.1 -t claude-code -y --no-telemetry` + setup headless. O `/atualizar` **não cruza major**: projeto em v6 só vai pra v7 com `cbs instalar-bmad --migrar-v7`, por escolha sua):
   - todos:
     ```bash
     npx claude-bmad-superpowers atualizar --skip-self-update --auto-bmad
     ```
   - alguns:
     ```bash
     npx claude-bmad-superpowers atualizar --skip-self-update --projetos /caminho/a,/caminho/b
     ```
   - nenhum: nada a rodar.

5. Mostre ao usuário a versão nova vs antiga (a saída da CLI já mostra isso) e sugira rodar `npx claude-bmad-superpowers status` pra confirmar.

## Se algo der errado

- Erro no `npx claude-bmad-superpowers`: peça `node --version` (precisa 18+ pro CBS; 22+ e `uv` pro BMAD 7).
- Superpowers: a CLI não atualiza plugin; oriente o usuário a rodar `/plugin update superpowers@claude-plugins-official` (chave canônica; a alternativa `superpowers@superpowers-marketplace` só serve ≥ 7.0.2) dentro do Claude Code.
- Falha em um projeto BMAD: a CLI reporta e segue pros outros; o usuário pode rodar `cd <projeto> && npx claude-bmad-superpowers instalar-bmad --update` depois.
- Nunca rode `npx claude-bmad-superpowers atualizar` sem `--skip-bmad` nem `--auto-bmad`/`--projetos` antes de perguntar: sem TTY a CLI assume `--auto-bmad` e atualiza todos os projetos.
