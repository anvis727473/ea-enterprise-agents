---
description: Monta o esquadrão EA (organograma) sob medida para o projeto, em modo paralelo
agent: ea-orchestrator
---

Monte o esquadrão EA para: $ARGUMENTS

1. Escaneie o projeto alvo: estrutura, stack, manifests, docs, URLs públicas, auth/dados sensíveis/banco/CI. Faça as leituras independentes em paralelo.
2. Recupere decisões anteriores com `shared-memory` **uma única vez** (`execute` → `tools["shared-memory"].search_memories({query, scope:"repo"})`). Se falhar, registre `BLOCKED` opcional e siga — recall não é gate e não deve ser repetido por card.
3. Aplique os defaults do `plano.md` §14: sem alias; gate humano para `merge` e `publish`; Mem0 somente leitura; Santa integral; revisores herdam o modelo da sessão; piloto isolado. Pergunte só se o usuário quiser alterar algum.
4. Escolha o roster. Núcleo obrigatório (5): `ea-planejador`, `ea-builder`, `ea-qa`, `ea-reviewer-a`, `ea-reviewer-b`. Opcionais por gatilho: `ea-seguranca`, `ea-ui-ux`, `ea-acessibilidade`, `ea-seo`, `ea-performance`, `ea-dados`, `ea-devops`, `ea-conteudo`, `ea-compliance`, `ea-pesquisador`. Inclua **todos os papéis aplicáveis** — o alvo é chegar perto de 15, não parar em 6. `ea-orchestrator` é `primary`.
5. Use a **fábrica de agentes** — nunca escreva frontmatter à mão:
   - `node .opencode/ea/ea.js agent plan --triggers <gatilhos>` — seleciona núcleo + papéis por gatilho;
   - `agent scaffold --role <id>` — grava `.opencode/agents/<id>.md` a partir do catálogo `registry/roles.json` (use `--force` só para atualizar);
   - `agent create --spec <json>` — cria papel customizado com validação e registro em `registry/custom.json`;
   - `agent validate --all` — fecha a etapa: zero erros antes de seguir.
   Faça os scaffolds em paralelo. IDs são planos (`ea-<papel>`), sem diretório aninhado e sem `:`.
6. Escreva `.opencode/ea/manifest.json` com `limits` (`max_agents`: 15, `max_parallel_cards`: 15, `max_fix_rounds`: 3) e `execution`: `profile: "fanout"`, `max_parallel_subagents: 15`, `wave_size: 15`, `parallel_cards: 15`, `parallel_checks: 8`, `parallel_santa: true`, `bus_batch: true`, `check_cache: true`. Use `"pipeline"` somente se o usuário confirmar limite real de 1–2. Valide com `node .opencode/ea/ea.js manifest validate --file <manifest>`.
7. Crie o goal no quadro com `node .opencode/ea/ea.js init --goal <id> --title <titulo> --acceptance <arquivo>`.
8. Apresente o organograma, justificativas e decisões assumidas. **Não inicie cards ainda** — isso é `/EA/iniciar`.
