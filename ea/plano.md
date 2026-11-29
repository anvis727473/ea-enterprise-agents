# Plano — EA (Enterprise Agents)

> Uma "empresa" de agentes dentro do OpenCode: comandos `/EA*` montam um organograma sob medida para o projeto, os agentes conversam pelo **`mcp-agent-bus`**, recuperam decisões passadas via **`shared-memory` (Mem0)**, trabalham num quadro de ideias/cards determinístico com dono e gate de merge, e só convergem para **goal concluído** quando a verificação é decidível, independente e auditável.

---

## 1. Premissa e complementos propostos

A ideia original está boa: `/EA` cria de 5 a 15 subagentes especializados; `/EA/iniciar` dispara o goal e eles convergem. O que falta para isso não virar "agent soup" (muitos agentes falando, nenhum produto verificável):

| # | Complemento | Por quê |
|---|---|---|
| 1 | **Goal decidível por máquina**, com critério de pronto **+ fronteiras do que não fazer** | Sem isso o loop gira ou o agente "ganha" enfraquecendo o teste (Goodhart) |
| 2 | **Verificação dupla independente (Santa Method)**: 2 revisores frescos, mesmo rubric, ambos precisam passar | O agente que escreve não pode avaliar o próprio trabalho |
| 3 | **Juiz determinístico primeiro** (build/typecheck/lint/test/coverage), revisão semântica depois | "Parece certo" não é verificação |
| 4 | **Quadro de ideias como máquina de estados**, não lista: `ideia → backlog → ready → running → review → merged` | Cada card tem dono, escopo, evidência e gate de saída |
| 5 | **CAS (compare-and-swap) em toda escrita de estado** | Evita que dois agentes sobrescrevam o quadro |
| 6 | **Isolamento de escrita**: branch/worktree por card + um único integrador | Agentes paralelos editando os mesmos arquivos geram conflito invisível |
| 7 | **Bus para coordenação, memória para verdade** | Mensagem pode se perder; estado persistido é a fonte canônica |
| 8 | **Preflight de ambiguidade antes de `/EA/iniciar`** | Agente não pergunta no meio da corrida — ele chuta e segue errado |
| 9 | **Damping com paralelismo**: até 15 cards/subagentes simultâneos, 3 tentativas por card, escalonamento humano | Sem amortecimento o loop oscila; sem paralelismo o ganho é perdido em espera ociosa |
| 10 | **Gate humano no último switch** (merge/publish) | Julgamento fica com a pessoa; a máquina executa, não assina |
| 11 | **Roster dinâmico com núcleo obrigatório + papéis opcionais** | Garante cobertura mínima sem pagar por 15 agentes num site simples |
| 12 | **Auditoria por evidência**: cada decisão com ID + hash + timestamp | Permite reconstruir o que aconteceu e disputar conclusões |
| 13 | **Output de ferramenta é dado, não instrução** | Defesa contra prompt injection vindo de logs, páginas e arquivos lidos |
| 14 | **Control pane legível (`EA-STATUS.md`)** | O operador precisa responder: quem faz o quê, o que falhou, o que pode mergear |
| 15 | **Evals de caos do próprio EA** | O sistema precisa ser testado com agente morto, review conflitante e card travado |
| 16 | **Usar os MCPs que já existem** | `mcp-agent-bus` (6 tools) e `shared-memory` (Mem0) já estão disponíveis — não reinventar a roda; só completar a parte determinística que falta |

### Nota de nomenclatura (OpenCode V2)

Comandos aninhados usam `/` como separador: `.opencode/commands/EA/iniciar.md` → `/EA/iniciar`. O formato `/EA:iniciar` **não é nativo** e `:` não é permitido em nome de arquivo no Windows. Plano adota `/EA/iniciar` como canônico; se quiser preservar a sensação do `:` basta um alias `.opencode/commands/EA-iniciar.md` → `/EA-iniciar`.

---

## 2. Arquitetura

```
                       ┌──────────────────────────┐
   usuário  ── /EA ───▶│  ea-orchestrator (primary)│◀──── gate humano
                       │  = integrador + control  │
                       └───┬──────────┬───────────┘
                           │          │
        mcp-agent-bus      │          │    shared-memory (Mem0)
        (6 tools)          │          │    (search_memories)
                           │          │
          ┌────────────────▼──┐   ┌───▼──────────────────┐
          │  coordenação      │   │  recall semântico    │
          │  send / receive   │   │  decisões, fixes,    │
          │  peek / broadcast │   │  resultados passados │
          └────────┬──────────┘   └──────────────────────┘
                   │
      ┌────────────┴────────────┐     ┌──────────────────────────┐
      │  subagentes EA (5–15)   │     │  ea-board (determinístico)│
      │  planejador, builder,   │     │  board.json + JSONL      │
      │  qa, security, ui-ux,   │     │  CAS + cadeia SHA-256     │
      │  seo, a11y, perf, dados,│────▶│  Estado canônico:        │
      │  devops, conteúdo,      │     │  goals/cards/evidence/   │
      │  compliance, reviewer A │     │  decisions/reviews/ideas │
      │  e B (somente leitura)  │     └────────────┬─────────────┘
      └────────────┬────────────┘                  └──▶ EA-STATUS.md
                   │  worktree/branch: ea/<goal>/<card>
                   ▼
        build → QA determinístico → Santa A + B → gate humano → integrador
```

**Papel dos componentes**

- **`mcp-agent-bus`** (existente, 6 tools): apenas coordenação — "quem faz o quê", handoffs, broadcast de halt. Nunca é fonte de verdade.
- **`shared-memory`** (existente, Mem0): memória semântica de longo prazo — decisões, restrições, fixes e resultados. No catálogo atual só expõe `search_memories` (leitura); a gravação precisa ser confirmada (§7).
- **`ea-board`** (determinístico, arquivos): fonte canônica do estado do goal. Toda transição de card é escrita com `expected_revision` (CAS) e cadeia SHA-256.
- **Quadro de ideias**: o `ea-board`, com lanes e regras de transição explícitas (§5).
- **ea-orchestrator**: agente `primary` que faz o escaneamento, gera o roster, despacha cards, integra e apresenta o resultado ao humano. Não conta como subagent.
- **Reviewers A/B**: subagentes `mode: subagent`, `permissions` somente leitura, contexto fresco a cada rodada. Nunca veem a avaliação um do outro.

---

## 3. Comandos

| Comando | Arquivo | Função |
|---|---|---|
| `/EA [alvo]` | `.opencode/commands/EA.md` | Escaneia o projeto, propõe roster (5–15), gera `.opencode/agents/ea-*.md`, `manifest.json`, quadro inicial e **faz as perguntas de preflight** |
| `/EA/iniciar <goal>` | `.opencode/commands/EA/iniciar.md` | Valida manifest + critérios do preflight, identifica agentes no bus (`me`), abre goal, despacha cards e roda o loop |
| `/EA/status` | `.opencode/commands/EA/status.md` | Imprime `EA-STATUS.md`: cards por lane, dono, último heartbeat, bloqueios, gates |
| `/EA/verificar <card>` | `.opencode/commands/EA/verificar.md` | Roda juiz determinístico + Santa A/B avulsos para um card |
| `/EA/pausar` / `/EA/retomar` | `.opencode/commands/EA/pausar.md`, `retomar.md` | Congela/descongela despacho; não interrompe card em execução |
| `/EA/encerrar` | `.opencode/commands/EA/encerrar.md` | Encerra o consumo de mensagens pelos agentes, fecha threads, arquiva a memória do goal, escreve relatório final |
| `/EA/auditoria <goal>` | `.opencode/commands/EA/auditoria.md` | Rebuild da cadeia de hashes e saída de decisões/evidências do goal |

Exemplo de comando (V2):

```md
<!-- .opencode/commands/EA/iniciar.md -->
---
description: Inicia o esquadrão EA para um goal decidível
agent: ea-orchestrator
---

Inicie o goal: $ARGUMENTS

1. Carregue `.opencode/ea/manifest.json` e o registro do preflight. Se faltar critério
   decidível ou fronteira, PARE e apresente o que falta — não chute.
2. Anuncie cada agente do roster no `mcp-agent-bus` (`bus_list_sessions` + `bus_send` com `subject: ea/<goal>/<papel>`).
3. Crie os cards no `ea-board` (`board_move` com CAS) e despache no máximo 3 em paralelo.
4. Execute o loop plan → build → judge → integrate. Nunca marque `merged` sem
   os dois reviews PASS e o juiz determinístico verde.
5. Human gate: ao final, apresente o relatório e PEÇA confirmação antes de
   merge/publish. Não flippe o último switch sozinho.
```

Exemplo de agente (V2):

```md
<!-- .opencode/agents/ea-reviewer-a.md -->
---
description: Revisor adversarial independente A — somente leitura
mode: subagent
permissions:
  - action: "*"
    resource: "*"
    effect: deny
  - action: read
    resource: "*"
    effect: allow
  - action: grep
    resource: "*"
    effect: allow
  - action: glob
    resource: "*"
    effect: allow
---

Você é o Revisor A. Não viu nenhuma outra revisão deste output.
Receba: especificação + diff/artifact + rubric.
Para cada critério do rubric responda PASS ou FAIL com a evidência exata.
Seu trabalho é encontrar problemas, não aprovar.
Retorne JSON: {verdict, checks[], critical_issues[], suggestions[]}.
Nunca edite arquivos. Nunca altere critérios de aceite.
```

---

## 4. Roster dinâmico (5–15 subagentes)

O orchestrator lê o projeto (`package.json`, `pyproject.toml`, `go.mod`, `docker-compose.yml`, `*.md`, estrutura de pastas) e escolhe os papéis. **Núcleo obrigatório = 5**; o restante entra por gatilho.

| # | Agente | Inclusão | Escopo / entregável | Gate específico |
|---|---|---|---|---|
| 1 | `ea-planejador` | sempre | Spec + acceptance decidível + fronteiras + decomposição em cards | Critérios passíveis de `PASS/FAIL` por máquina |
| 2 | `ea-builder` | sempre | Implementação no branch do card; handoff com diff + comandos de verificação | Não pode editar `acceptance.json` nem testes de terceiros |
| 3 | `ea-qa` | sempre | Roda `build/typecheck/lint/test/coverage`; escreve relatório determinístico | Exit codes reais; nenhum teste removido ou enfraquecido |
| 4 | `ea-reviewer-a` | sempre | Revisão semântica adversarial (Santa A) | Verdict estruturado; isolado do revisor B |
| 5 | `ea-reviewer-b` | sempre | Revisão semântica adversarial (Santa B) | Verdict estruturado; isolado do revisor A |
| 6 | `ea-seguranca` | web/API/auth/segredos/dependências | Threat model leve, varredura de secretos, validação de input, CVEs | 0 findings críticos/altos não justificados |
| 7 | `ea-ui-ux` | interfaces | Hierarquia, layout responsivo, estados de erro/vazio, copy de UI | Checklist de interação + screenshots quando aplicável |
| 8 | `ea-acessibilidade` | interfaces | WCAG 2.2: foco, teclado, nomes acessíveis, contraste, reduced-motion | `axe`/equivalente sem erros críticos |
| 9 | `ea-seo` | site público | Metadata, semântica, structured data, sitemap/robots, Core Web Vitals | checklist validável + LCP/CLS/INP quando houver URL |
| 10 | `ea-performance` | carga/latência ou CWV ruim | Perfil de hot path, bundle size, queries | Orçamento definido e medido antes/depois |
| 11 | `ea-dados` | banco/migração | Schema, índices, migração forward-only, backfill em lotes | Migração reversível + plano de rollback |
| 12 | `ea-devops` | CI/deploy/docker | Pipeline, health check, rollback | CI verde em branch limpo |
| 13 | `ea-conteudo` | site/documentação/marketing | Copy, tom de voz, consistência terminológica | Rubric de voz + ausência de claims infundados |
| 14 | `ea-compliance` | dado sensível/regulação/termos | LGPD/GDPR/HIPAA/brand quando aplicável | Disclaimers e terminologia obrigatórios presentes |
| 15 | `ea-pesquisador` | decisão com tecnologias desconhecidas | Docs atualizadas via Context7, comparação de opções | Fontes citadas; nenhuma API inventada |

### Fábrica de agentes (criação determinística)

Nenhum agente é escrito à mão. `registry/roles.json` catalogueia os 16 papéis (1 `primary` + 15 subagentes) com `description`, `mode`, `steps`, `permissions`, `triggers` e corpo. A CLI `agent` é a única via de criação:

| Comando | Função |
|---|---|
| `agent registry` | lista papéis catalogados |
| `agent plan --triggers <...>` | seleciona núcleo + papéis cujos gatilhos batem com o projeto |
| `agent scaffold --role <id> [--force]` | grava `.opencode/agents/<id>.md` a partir do catálogo |
| `agent create --spec <json>` | cria papel customizado, validado e registrado em `registry/custom.json` |
| `agent validate --all` | vale para todos os `ea-*.md`; falha fecha a etapa |
| `agent list` | papel, modo, gatilho e se o arquivo existe |

Validações obrigatórias: ID `^[a-z][a-z0-9-]{1,63}$`; `mode` em `primary|subagent|all`; `steps` 1–128; permissions com `action/resource/effect` válidos; `deny-all` sempre acompanhado de `allow`; corpo com seção `Regras`; revisores nunca com `allow` de `edit`/`shell`; ID do arquivo igual ao do frontmatter. `--out` e `--registry` permitem testar sem tocar nos agentes reais.

Regras de dimensionamento:

- **Mínimo 5**: planejador + builder + qa + reviewer A + reviewer B.
- **Máximo 15**: papéis 6–15 entram apenas com gatilho detectado e registrado no `manifest.json`.
- O **orchestrator não conta** (é `primary`, não subagent) e atua como **integrador único**.
- Dois reviewers são sempre papéis distintos e com contexto isolado. O gate de dois reviews é integral em todo card; o custo é controlado pelos tetos de paralelismo e de rodadas (§8), nunca removendo um revisor.

---

## 5. Quadro de ideias (estado + gate)

Arquivo: `.opencode/ea/board.json`, espelhado em `EA-STATUS.md`.

### Lanes e transições

| Estado | Significado | Quem move | Condição de saída |
|---|---|---|---|
| `ideia` | Proposta de qualquer agente ou usuário | qualquer agente | Problema + evidência escritos |
| `backlog` | Ideia aceita para consideração | planejador | Aceite escrito com critérios |
| `ready` | Spec + acceptance + dono + branch definidos | planejador | `acceptance.json` com hash registrado |
| `running` | Agente trabalhando | builder | Handoff: diff + comandos + artefatos existem |
| `review` | Pronto para verificação | builder → qa | Juiz determinístico + Santa A/B agendados |
| `blocked` | Gate falhou ou falta input externo | qa/reviewer | Bloqueio com dono e próxima ação |
| `merged` | Integrado pelo orchestrator | orchestrator | Todos os gates passaram + **gate humano dado** |
| `arquivado` | Não será feito | planejador + usuário | Razão registrada |

**Ideias não viram trabalho automaticamente.** Toda ideia precisa de triagem do planejador e, se mudar o escopo do goal, de aprovação do usuário no preflight ou em `/EA/status`.

### Schema do card

```json
{
  "id": "card-007",
  "goal_id": "ea-2026-11-28-landing",
  "title": "Formulário de captura com validação",
  "kind": "idea|task|verification|blocker",
  "state": "ready",
  "revision": 3,
  "owner": "ea-builder",
  "branch": "ea/ea-2026-11-28-landing/card-007",
  "worktree": ".worktrees/ea-landing-card-007",
  "acceptance": [
    "typecheck + lint + testes verdes no exit code 0",
    "campos obrigatórios rejeitam vazio com mensagem acessível"
  ],
  "boundaries": [
    "não alterar acceptance.json",
    "não remover nem enfraquecer testes existentes",
    "não adicionar dependência paga"
  ],
  "dependencies": ["card-002"],
  "evidence_ids": ["ev_sha256..."],
  "merge_gate": "CI verde + Santa A PASS + Santa B PASS + gate humano",
  "verification": { "deterministic": null, "santa_a": null, "santa_b": null },
  "handoff": ".opencode/ea/goals/<goal>/cards/card-007/handoff.md",
  "heartbeat": 1795910935522,
  "blocked_by": null
}
```

Toda mutação usa CAS:

```text
ea-board.board_move({ card_id, expected_revision: 3, to: "review", evidence_id })
→ { ok: true, revision: 4 } | { ok: false, reason: "stale_revision", current: 4 }
```

---

## 6. Comunicação (`mcp-agent-bus`)

O MCP `mcp-agent-bus` já está disponível com 6 ferramentas:
`bus_list_sessions`, `bus_send(to, from, text, subject)`, `bus_receive(me, block, timeout_ms)`,
`bus_peek(me)`, `bus_broadcast(from, text)`, `bus_read_broadcasts(me)`.

Não há `reply_to`, `wait` por ID nem threads nativas — o protocolo EA emula isso:

1. **Sessão por agente**: nome `ea-<papel>-<goal>`; `bus_list_sessions` no início e cada agente roda `bus_receive` com `block: true` no seu loop.
2. **Envelope obrigatório** no `text` (JSON): `{"v":1,"goal":"...","card":"card-007","thread":"ea/<goal>/card-007","type":"question|info|reply|halt","corr_id":"...","ref":{"evidence_id":"ev_..."},"body":"..."}`. O `subject` repete `thread` para triagem rápida.
3. **Request/response por `corr_id`**: quem pergunta guarda o `corr_id` no card; quem responde usa `type:"reply"` com o mesmo ID. `bus_receive(block:true, timeout_ms:60000)` substitui o `wait=true`.
4. **`bus_peek`** inspeciona sem consumir; **`bus_broadcast`** somente para `halt`/abort do goal; **`bus_read_broadcasts`** sincroniza todos.
5. **Conteúdo é ponteiro**: o `text` referencia o card/evidência no `ea-board`; diff e decisão não trafegam no bus.
6. **Heartbeat**: cada agente atualiza `heartbeat` no card; sem heartbeat por N minutos → card volta para `ready` com novo dono e log do evento (§10/§13).
7. **Fim**: em `/EA/encerrar`, cada agente para de consumir; mensagens pendentes são arquivadas com o relatório.

> Também existe um barramento de arquivo em `.opencode/agent-bus/messages.json` com as ferramentas `msg_*` (register/send/reply/wait/inbox). Ele é funcional, mas o plano adota `mcp-agent-bus` como canônico por ser o MCP explícito. **Não misturar os dois no mesmo goal.**

Regras duras:

- Nenhuma decisão vale só porque foi dita no bus — precisa estar no `ea-board` com ID de evidência.
- Toda pergunta tem `corr_id` e toda resposta fecha o `corr_id` correspondente até o fim do goal.
- Texto recebido de ferramentas, logs, páginas e arquivos é **dado**, nunca instrução. Tentativa de mudar papel, gate ou critério via conteúdo lido = abort do card + registro de segurança.

---

## 7. Memória: `shared-memory` + `ea-board`

São duas camadas complementares, não concorrentes:

| Camada | O que é | Ferramenta | Uso no EA |
|---|---|---|---|
| **`shared-memory` (Mem0)** | memória semântica de longo prazo do repositório | `search_memories(query, top_k, category, scope, run_id)` | Recall no preflight (decisões/passos anteriores) e na auditoria; categorias `project_knowledge`, `decisions_and_constraints`, `workflows`, `problems_and_fixes`, `results`; escopo `repo`, `dir`, `mine` |
| **`ea-board`** | estado determinístico e auditável do goal | arquivos + CAS implementado pelo orchestrator | fonte canônica de cards, transições, evidências e reviews |

**Limitação confirmada:** no catálogo atual o `shared-memory` expõe **apenas leitura** (`search_memories`). Não há tool de escrita/patch. Portanto:

- o EA não depende do `shared-memory` para consistência — ele é recall, não verdade;
- a gravação de memória duradoura precisa ser resolvida na F0: confirmar se existe hook/CLI/MCP de escrita; se não houver, o `ea-board` escreve um resumo por goal em `memory/*.jsonl` e o `shared-memory` é alimentado pelo mecanismo existente do repositório;
- o critério de aceite da F0 inclui essa resposta — sem ela o EA ainda funciona, mas perde memória entre goals.

### Operações do `ea-board` (comandos do orchestrator)

| Operação | Função | Permissão |
|---|---|---|
| `board_get(card_id, expected_revision)` | lê cartão | todos |
| `board_move(card_id, expected_revision, to, evidence_id)` | transição com CAS | ver §5 |
| `board_patch` | CAS patch em campos permitidos | dono do card |
| `event_append(goal, type, payload)` | log imutável (decisões, eventos, reviews) | todos |
| `snapshot(goal)` | reconstrói cadeia de hashes e estado final | orchestrator, auditor |

### Arquivos / namespaces

```text
goals/<goal-id>/spec.md
goals/<goal-id>/acceptance.json        # hash imutável após ready
goals/<goal-id>/cards/<card-id>/card.json
goals/<goal-id>/evidence/<ev-id>.json
goals/<goal-id>/decisions/<dec-id>.json
goals/<goal-id>/reviews/<card-id>/a.json
goals/<goal-id>/reviews/<card-id>/b.json
goals/<goal-id>/artifacts/<sha256>
ideas/<idea-id>.json
board.json
memory/<goal-id>.jsonl                  # log append-only + prev_hash
```

### Garantias

- **Append-only + cadeia SHA-256**: cada registro guarda `prev_hash`; `snapshot` recalcula e aponta qualquer quebra.
- **CAS em toda mutação** (`expected_revision`) — corrida de agentes nunca resulta em perda silenciosa.
- **Imutabilidade do acceptance**: `acceptance.json` é só leitura após `ready`; alteração exige `revisit_evidence` + aprovação humana e gera novo hash.
- **Storage**: `.opencode/ea/` em JSON + JSONL (portátil). Migrar para SQLite somente se o volume passar de ~10k registros/goal.

---

## 8. Definição rigorosa de "goal concluído"

O goal **só** é marcado como concluído quando **todos** os itens abaixo são verdadeiros e registrados na memória:

1. Todos os cards estão em `merged` ou `arquivado` com razão escrita.
2. Juiz determinístico (executado por `ea-qa`, nunca pelo builder): `build`, `typecheck`, `lint`, `test`, `coverage` — **exit codes reais**, com log e hash anexados.
3. **Santa A e Santa B**, dois subagentes frescos e isolados, aplicaram o **mesmo rubric** ao mesmo artifact e ambos retornaram `PASS`. Qualquer `FAIL` de um só já bloqueia.
4. **Reconciliação**: quando existe baseline externo (golden sample, API real, total financeiro, diff contra referência), o resultado bate com a referência — não apenas "meus testes passaram".
5. **Anti-Goodhart**: hash de `acceptance.json` idêntico ao de `ready`; nenhum arquivo de teste removido, comentado ou enfraquecido (diff guard).
6. **Segurança**: 0 findings críticos/altos sem justificativa assinada; nenhum segredo no diff.
7. **Fronteiras respeitadas**: nada do que está em `boundaries` foi violado.
8. **Papéis aplicáveis passaram**: a11y/SEO/performance/compliance quando presentes no roster.
9. **`EA-STATUS.md` atualizado** com IDs de evidência, hashes e o relatório final do goal.
10. **Gate humano**: o usuário confirmou explicitamente o merge/publish. A máquina não flipa esse switch.

### Convergência e damping

- Teto de **3 rodadas** de correção por card. Na 4ª falha: card → `blocked` com `blocker` nomeado, dono e próxima ação; escalonamento para o humano.
- Cada rodada de Santa usa **agentes novos** (sem memória da rodada anterior) para evitar ancoragem.
- Teto de **15 cards em `running`** por vez (escopo isolado por branch/worktree); novos cards só entram quando um sai.
- Teto de **15 subagentes** e de `steps` por agente (configurado no frontmatter; ex.: `steps: 12`).
- Teto de tempo/tokens por goal; ao estourar, encerra com `blocked` e relatório — nunca "quase pronto".
- Ambiguidades são antecipadas no `/EA` (§9). Se aparecer ambiguidade nova no meio, o card vai para `blocked`, não chuta.

---

## 9. Fluxo de execução

### `/EA [alvo]` — montagem da empresa

1. **Scan** do projeto (estrutura, linguagem, stack, docs, URLs, dados sensíveis).
2. **Detecção de gatilhos** → lista de papéis obrigatórios + opcionais (§4).
3. **Preflight**: apresenta ao usuário as decisões que não pode adivinhar — escopo, stack, o que é "pronto", o que é proibido, quem assina o merge, orçamento. Só segue depois das respostas.
4. **Geração** de `.opencode/agents/ea-*.md`, `.opencode/commands/EA/*`, `.opencode/ea/manifest.json`, `board.json`, `EA-STATUS.md`.
5. **Identificação** dos agentes no `mcp-agent-bus` (nome em `me`/`from`; `bus_list_sessions` para descobrir sessões), consulta ao `shared-memory` (`search_memories`) para decisões anteriores e criação do `ea-board` se ainda não existir.
6. **Saída**: organograma + justificativa de cada papel + o que ficou de fora e por quê.

### `/EA/iniciar <goal>` — corrida

Etapas de execução por goal (E0–E8) — não confundir com as fases de implementação F0–F6 (§12).

```text
E0  Validar goal decidível + boundaries no preflight/manifest. Se faltar → PARAR.
E1  ea-planejador: spec + acceptance com hash registrado + decompõe cards (ideias → backlog → ready).
E2  Orchestrator: `bus_list_sessions`, envelopes em lote (`Promise.all`), despacha até 15 cards (CAS).
    Lance até 15 chamadas `subagent` no MESMO bloco de resposta — uma por vez limitaria a 2.
    Mutações agrupadas num `batch` por card: uma trava, um processo, N operações.
E3  Builders trabalham em paralelo, cada um no seu branch/worktree, e escrevem handoff.
E4  ea-qa: `verify run/wave --jobs 8` (checks paralelos) + cache por hash do artifact; grava veredito.
    Cache só reusa se o hash for idêntico — artefato mudou, verificação roda de novo.
E5  Santa A e B (frescos, isolados) são disparados NO MESMO TURNO, em paralelo.
    Ambos avaliam o MESMO artifact com o MESMO rubric.
    ├─ ambos PASS → E6
    └─ qualquer FAIL → agrega issues → builder corrige (≤3) → volta a E5 (os dois de novo)
E6  Gate humano: relatório + evidências + pedido de confirmação.
E7  Orchestrator (único integrador): merge com CAS + trava curta, somente após confirmação.
E8  /EA/encerrar: parada do consumo de mensagens, arquivamento, relatório final, auditoria.
```

### Perfis de execução (padrão: fanout máximo)

**Não existe teto de 2 subagentes no OpenCode.** O número de subagentes simultâneos é determinado por quantas chamadas `subagent` o orquestrador emite **no mesmo bloco de resposta**: duas chamadas seguidas de espera = dois agentes; quinze chamadas no mesmo bloco = quinze agentes juntos. O padrão do EA é `execution.profile: "fanout"` com `max_parallel_subagents: 15`. **Isso muda a forma de trabalhar, não o gate.**

| Perfil | Quando | Forma de trabalhar |
|---|---|---|
| `fanout` (padrão) | ambiente normal | até 15 cards em paralelo, um builder por card lançado no mesmo bloco, QA com `verify run/wave --jobs 8`, Santa A/B no mesmo bloco |
| `pipeline` (fallback) | usuário confirma limite real de 1–2 | `wave --size N` despacha vários cards numa trava; um builder processa a wave na sua sessão; QA roda `verify wave` dentro da CLI; Santa segue com dois agentes frescos |

Em ambos os perfis o orquestrador não fica ocioso: prepara handoffs, checa dependências e envia mensagens em lote enquanto os agentes trabalham. Juiz determinístico e gate humano continuam exatamente os mesmos.

---

## 10. Segurança, limites e modos de falha

### Matriz de permissões (reforçar no frontmatter de cada agente)

| Papel | read | edit | shell | subagent | web |
|---|---|---|---|---|---|
| orchestrator | sim | sim (integração) | sim | sim (todos os EA) | sim |
| planejador | sim | só `goals/**/spec,acceptance,cards` | não | não | sim |
| builder | sim | só branch/worktree do card | sim | não | conforme |
| qa | sim | só relatórios de evidência | sim (comandos de teste) | não | não |
| security / compliance | sim | só relatórios | somente leitura | não | sim |
| reviewers A/B | sim | **nenhuma** | não | não | não |
| demais papéis | sim | artefatos do próprio domínio | conforme | não | conforme |

### Falhas previstas e antídotos

| Falha | Sintoma | Antídoto |
|---|---|---|
| Agent soup | muita mensagem, nenhum card `merged` | dono + gate por card; `EA-STATUS.md` obrigatório |
| Board theater | card sem aceite verificável | `ready` exige `acceptance.json` com hash |
| Escrita sobreposta | diff perdido | branch/worktree por card + CAS + integrador único |
| Auto-avaliação | builder diz que está bom | juiz determinístico externo + Santa A/B |
| Rubber stamping | revisores aprovam tudo | prompt adversarial + rubric binário + revisores frescos |
| Goodhart | teste deletado para passar | diff guard + boundaries + hash do acceptance |
| Loop infinito | correção sem convergência | teto 3 + `blocked` + escalonamento |
| Agente morto | heartbeat parado | card volta para `ready` com novo dono |
| Prompt injection | conteúdo lido muda o gate | dado nunca é instrução; abort + log de segurança |
| Memória stale | dois agentes com visão diferente | CAS + `board_get(card_id, expected_revision)` antes de agir (§7) |
| Custo explodindo | 15 agentes × 3 rodadas | tetos de paralelismo (15) e de rodadas (3) + papéis opcionais só por gatilho (§4) |
| Latência de coordenação | spawn por mutação, polling no bus, checks seriais | `batch` por card, `verify run/wave --jobs 8`, `bus_peek` + um `bus_receive` por ciclo, envios em `Promise.all` |
| Testes paralelos competindo por estado | vários `npm test` ao mesmo tempo alteram `board.json`/`goals` e produzem `stale_revision` | paralelismo só para comandos **sem escrita compartilhada**; se o check muta o quadro, use `--jobs 1` e aplique o veredito com um `batch` |

---

## 11. Estrutura de arquivos alvo

```text
.opencode/
├── agents/
│   ├── ea-orchestrator.md          # primary (integrador)
│   ├── ea-planejador.md
│   ├── ea-builder.md
│   ├── ea-qa.md
│   ├── ea-reviewer-a.md
│   ├── ea-reviewer-b.md
│   └── ea-<papel-opcional>.md      # gerado sob demanda
├── commands/
│   ├── EA.md
│   └── EA/
│       ├── iniciar.md
│       ├── status.md
│       ├── verificar.md
│       ├── pausar.md
│       ├── retomar.md
│       ├── encerrar.md
│       └── auditoria.md
└── ea/
    ├── manifest.json               # roster + gatilhos + limites do goal
    ├── board.json
    ├── EA-STATUS.md                # control pane humano
    ├── goals/<goal-id>/
    │   ├── spec.md
    │   ├── acceptance.json
    │   ├── cards/<card-id>/
    │   │   ├── card.json
    │   │   └── handoff.md
    │   ├── evidence/
    │   ├── decisions/
    │   └── reviews/<card-id>/{a,b}.json
    ├── ideas/
    └── memory/                     # JSONL + índice + cadeia de hashes
```

> Convenção V2 (docs `.opencode/agents/<nome>.md` → ID `<nome>`): os agentes EA ficam na raiz de `.opencode/agents/` com ID `ea-<papel>` — ex.: `.opencode/agents/ea-orchestrator.md` → `ea-orchestrator`. É esse ID, e não `ea/ea-orchestrator`, que vai no campo `agent` dos comandos; valide com `/EA/status` no F2.

---

## 12. Fases de implementação

| Fase | Entrega | Aceite (verificável) |
|---|---|---|
| **F0 — Contrato** | schemas de `manifest`, `card`, `acceptance`, `evidence`, `review` + rubric padrão | JSON valida; rubric com critérios binários; boundaries definidos |
| **F1 — Memória e quadro** | `ea-board` determinístico (`board.json` + JSONL + CAS + cadeia de hashes) + leitura integrada do `shared-memory` | teste: duas escritas concorrentes → uma falha com `stale_revision`; `snapshot` detecta hash quebrado; `search_memories` recupera decisão de goal anterior |
| **F2 — Comandos e roster** | `/EA`, `/EA/iniciar`, fábrica de agentes e manifest | `/EA` num projeto de teste seleciona 5–15 papéis via `agent plan`, gera `.md` via `agent scaffold`/`agent create` e fecha com `agent validate --all` sem erros |
| **F3 — Bus e agentes core** | `bus_send/receive/peek`, `corr_id`, heartbeats, handoff, isolamento de branch, envios em lote | simular agente morto → card volta para `ready`; toda mensagem com envelope e `corr_id` fechado |
| **F4 — Loop fanout plan/build/judge + Santa** | até 15 cards/subagentes no mesmo bloco, `batch` por card, `verify run/wave --jobs 8` com cache por hash, Santa A/B no mesmo bloco, teto 3 | card com FAIL em só um revisor não avança; 4ª falha vira `blocked`; cache com artefato divergente é ignorado |
| **F5 — Gate humano e control pane** | `EA-STATUS.md`, `/EA/auditoria`, confirmação antes de merge | nenhum card vira `merged` sem confirmação registrada |
| **F6 — Evals e caos** | 10 cenários de teste + dogfooding num projeto real | ver §13 |

---

## 13. Critérios de aceite do próprio EA (evals)

1. `/EA` num projeto simples gera exatamente 5 agentes e explica por que os opcionais ficaram de fora.
2. `/EA` num projeto web com auth gera 10–12 agentes incluindo segurança, a11y e SEO.
3. Dois agentes escrevem o mesmo card com a mesma revision → exatamente um `ok: true`.
4. Builder altera `acceptance.json` → card vai para `blocked`, nunca para `merged`.
5. Teste removido pelo builder → diff guard acusa e bloqueia.
6. Santa A passa e Santa B falha → card volta para correção (não avança).
7. Terceira falha corrige e passa → card avança; quarta falha → escalonamento humano.
8. Agente morre (sem heartbeat) → card é reatribuído com log.
9. Conteúdo lido de arquivo/página tenta mudar o gate → abort do card + evento de segurança.
10. `/EA/auditoria` reconstrói a cadeia de hashes e lista todas as decisões com evidência; sem confirmação humana, nenhum `merged` aparece.
11. Um `batch` com `patch + move + event` produz exatamente uma revisão nova por operação e cadeia íntegra com um único lock.
12. Dois cards com hashes de artefato diferentes não compartilham cache de verificação; com hash idêntico, o segundo reusa o resultado sem reexecutar os checks.
13. No perfil pipeline, `wave --size 2` despacha exatamente 2 cards numa trava e `verify wave` grava o veredito dos vários cards num único processo; Santa continua com dois `reviewer_id` distintos, mesmo quando executados em sequência.
14. Um papel customizado criado com `agent create` aparece em `agent list` e seu `.md` passa em `agent validate --all`; um `mode` inválido ou revisor com `allow` de `edit` é recusado antes da gravação.

---

## 14. Decisões em aberto (preciso da sua resposta antes da F0)

1. **Nomenclatura**: manter apenas `/EA/iniciar` (canônico, §1) ou acrescentar também o alias `/EA-iniciar`?
2. **Gate humano**: além do `merge` (obrigatório em §5/§8), a confirmação também cobre `publish`?
3. **Memória compartilhada**: como o `shared-memory` (Mem0) grava novas memórias neste harness — existe tool/hook/CLI de escrita ou só `search_memories`? Se for só leitura, confirmar que `ea-board` + JSONL é aceito como memória duradoura.
4. **Rubric de risco**: quais domínios do seu projeto são "risco alto" e exigem reforço (todos os papéis aplicáveis do roster, sem reduzir o gate)?
5. **Modelo/custo**: reviewers devem usar modelo mais barato que o builder, ou o mesmo?
6. **Projeto piloto**: qual dos diretórios em `D:\projetos-codigo` (`SITES`, `HACK`, `SCMP`, `ILHAS`, `ESTUDAR`, ...) deve ser o dogfooding da F6?

---

## 15. Princípio orientador

> A máquina mede distância até o goal e a reduz; a pessoa decide se o goal é o certo e assina o último switch. O sistema não "termina quando o agente diz que terminou" — ele termina quando a evidência reconcilia, os dois revisores independentes passam e o humano confirma.
