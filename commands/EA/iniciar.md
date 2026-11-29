---
description: Inicia a corrida do goal EA em fanout máximo (até 15 subagentes simultâneos)
agent: ea-orchestrator
---

Inicie o goal: $ARGUMENTS

Leia `.opencode/ea/manifest.json` → `execution`. Perfil padrão: **fanout**. Sequência E0–E8 do `plano.md`. Rigor nunca é reduzido por paralelismo.

**Regra crítica de paralelismo:** o número de subagentes rodando ao mesmo tempo é decidido por quantas chamadas `subagent` você emite **no mesmo bloco de resposta**. Se você emitir duas e depois esperar, só duas rodam. Para usar 15, faça até 15 chamadas `subagent` na **mesma mensagem**, sem esperar resposta entre elas. Não há limite de 2 no OpenCode — o limite é o seu próprio padrão de chamada.

- **E0** — Valide preflight/manifest (`manifest validate`). Se faltar critério decidível ou boundary, PARE.
- **E1** — `ea-planejador` escreve spec, acceptance e cria todos os cards. Faça as leituras independentes em paralelo.
- **E2** — `node ea.js wave --goal <id> --size 15` move até 15 cards `ready → running` numa única trava. Anuncie a wave com `bus_send` em lote (`Promise.all`).
- **E3** — Lance **um `ea-builder` por card**, todos na mesma mensagem (até 15 chamadas `subagent` simultâneas). Cada um no seu branch/worktree, finalizando com um `batch`. Enquanto eles rodam, você continua trabalhando: prepara handoffs, checa dependências, envia mensagens — nunca fica só esperando.
- **E4** — `ea-qa` roda `verify run --jobs 8` por card, ou `verify wave --jobs 8` para vários cards num só processo. Use `--artifact`; cache só reusa com hash idêntico. Checks paralelos dentro da CLI.
- **E5** — Lance `ea-reviewer-a` e `ea-reviewer-b` **na mesma mensagem**, em subagentes separados e isolados. Ambos aplicam o mesmo rubric ao mesmo artifact. Se qualquer um falhar: agregue issues, builder corrige, rode **os dois de novo** (frescos). Teto 3; 4ª falha → `blocked` com dono e próxima ação.
- **E6** — Peça confirmação humana e registre `human approve --goal <id> --by <nome>`.
- **E7** — Você (único integrador) faz `card move --to merged --expected <rev>`; a CLI revalida o gate.
- **E8** — `/EA/encerrar`: parar consumo, `snapshot`, `verify`, relatório final.

Fallback: se o ambiente realmente limitar a 1–2 subagentes, mude `execution.profile` para `"pipeline"` — `wave` + `verify wave` agrupam o trabalho e Santa continua com dois agentes frescos. Isso é exceção, não padrão.

Regras não negociáveis: CAS com `expected_revision`; juiz antes de Santa; dois revisores com `reviewer_id` distintos; cache só com hash idêntico; nenhum teste removido; `acceptance.json` imutável; se não puder verificar, `blocked` com blocker nomeado — nunca "quase pronto". Todo estado passa por `node .opencode/ea/ea.js`.
