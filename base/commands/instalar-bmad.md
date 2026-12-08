---
description: Instala BMAD-METHOD 7 no projeto atual e registra para o /atualizar conhecer. Delega a CLI npx, que roda no terminal do usuário.
---

O BMAD 7 é instalado pelo skills CLI (baixa do GitHub, por módulo) e configurado por um **setup** dentro do agente. A CLI do pacote faz as duas etapas — o `!` roda o comando no terminal do usuário com TTY real, e a saída volta pra mim.

## Passos

1. Confirme o diretório com o usuário (mostre `pwd`).

2. Se for o diretório certo, peça para o usuário rodar (ou rode você via `!`):

   ```
   ! npx claude-bmad-superpowers instalar-bmad
   ```

   Esse comando vai:
   - Checar pré-requisitos: **Node 22+** e **`uv`** (as skills BMAD 7 dão HALT sem `uv`)
   - Rodar `npx bmad-method@7.2.1 install -m core-tools#v7.2.1,method#v7.2.1 -t claude-code -y --no-telemetry` no diretório atual (refs fixos; telemetria do skills CLI desligada)
   - Rodar o `bmad setup` headless e gravar `_bmad/custom/rules.toml` com as regras de idioma pt-BR (as flags de idioma do v6 não existem mais)
   - Após sucesso, registrar o projeto em `~/.claude/cbs-overrides/.projetos-bmad`
   - Listar os agentes BMAD disponíveis (Mary, John, Winston, Sally, Sofia, Amelia)

   Se BMAD já existir no diretório, a CLI pergunta `[r]einstalar / [u]pdate / [p]ular`. Flags equivalentes:
   - `--update` (`-u`): atualiza dentro do mesmo major (mantém o ref gravado em `skills-lock.json`)
   - `--migrar-v7`: projeto em BMAD 6.12 → instala v7 e conduz a migração (setup + `bmad migrate method`, com aprovação; exige árvore git limpa)
   - `--v6`: força a instalação legada `bmad-method@6.12.4`
   - `--force` (`-f`): só v6 — roda `bmad-method@6 uninstall` e pede confirmação; `-y` confirma. No v7 não existe `uninstall`: remova pelo agente `bmad` ou `npx skills remove`.

3. Acompanhe a saída. Se o BMAD perguntar algo que a flag `--yes` não cobriu, oriente o usuário a responder.

4. Após terminar, confirme:
   - Skill `bmad` em `.claude/skills/bmad/` e `_bmad/scripts/render_skill.py` existem (setup feito)
   - `skills-lock.json` na raiz do projeto — **commite-o** (instalação reproduzível)
   - Linha do diretório está em `~/.claude/cbs-overrides/.projetos-bmad`
   - `npx claude-bmad-superpowers status` lista o projeto com a versão do BMAD

5. Diga ao usuário que agora ele pode usar `/refinar`, `/executar` ou `/piloto`; o executor gera as stories via Sofia (`bmad-agent-po`) ou pelo template de story (`referencia/bmad.md`).

## Se algo der errado

- A instalação falhar:
  - Confira `node --version` (precisa **22+**) e `uv --version`
  - Confira se tem `git` instalado e acesso ao GitHub (o skills CLI baixa o conteúdo)
  - Reportar em https://github.com/bmad-code-org/BMAD-METHOD/issues

- Skills BMAD dão HALT: falta `uv` ou o setup — instale o `uv` e rode `cbs instalar-bmad --update`.

- `npx claude-bmad-superpowers` não encontrado:
  - O pacote pode não estar publicado ainda — rode pelo clone local: `node /caminho/do/clone/bin/cli.js instalar-bmad`
