# ea-board — quadro determinístico do Enterprise Agents (modo paralelo)

Implementação de F0–F6 do `plano.md`, otimizada para execução simultânea. Toda mutação de estado passa pela CLI `ea.js`; nunca edite `board.json`, `card.json` ou `acceptance.json` à mão.

## O que mudou para performance

| Antes | Agora | Ganho |
|---|---|---|
| 3 cards em paralelo | **6 cards** simultâneos (branch/worktree isolados) | ~2× throughput |
| 1 subprocess por `patch`/`move`/`event` | **`batch`**: uma trava + um processo + N operações | menos spawn, menos I/O |
| checks sequenciais | **`verify run --jobs 4`** roda build/typecheck/lint/test em paralelo | menor latência por card |
| checks repetidos a cada rodada | **cache por `--artifact`**: só reusa se o hash for idêntico | rodadas de correção mais baratas |
| Santa A e B seriais | **disparo dos dois no mesmo turno**, contextos isolados | ~2× na revisão |
| `bus_receive` 60s por agente | `bus_peek` + **um** `bus_receive(block:true)` por ciclo, `Promise.all` nos envios | menos espera ociosa |
| `search_memories` por card | uma vez por goal | menos chamadas (e falhas) do Mem0 |

**Rigor preservado**: paralelismo nunca inverte gates. `merged` continua exigindo juiz `ok:true`, Santa A/B `PASS` com `reviewer_id` distintos, acceptance com hash idêntico, handoff existente e `human_gate.status = APPROVED`.

## Comandos

Executar a partir de `.opencode/ea/` (ou com caminho absoluto):

```sh
node ea.js selftest
node ea.js init --goal <id> --title <titulo> --acceptance arquivo.json
node ea.js manifest validate --file manifest.exemplo.json

node ea.js card add --goal <id> --file card.json
node ea.js card get --goal <id> --card <card-id>
node ea.js card patch --goal <id> --card <card-id> --expected <rev> --setfile patch.json
node ea.js card move --goal <id> --card <card-id> --to <estado> --expected <rev>

# uma trava, N mutações
node ea.js batch --goal <id> --file ops.json

# perfil pipeline: despacha N cards de uma vez (uma trava)
node ea.js wave --goal <id> --size 2 --from ready --to running

# verifica varios cards num unico processo (sem subagent por card)
node ea.js verify wave --goal <id> --file plano.json --jobs 4

# checks paralelos + cache por hash + gravação automática do veredito
node ea.js verify run --goal <id> --card <card-id> --jobs 4 \
  --artifact <sha> --cmd "npm run build" --cmd "npm run typecheck" \
  --cmd "npm run lint" --cmd "npm test" --patch --expected <rev>

node ea.js gate check --goal <id> --card <card-id>
node ea.js human approve --goal <id> --by <nome>
node ea.js pause --goal <id> --value true|false

node ea.js event append --goal <id> --type <tipo> --payload '{...}'
node ea.js snapshot --goal <id>
node ea.js verify --goal <id>
node ea.js status --goal <id>
node ea.js envelope validate --text '<json>'
```

`ops.json` do `batch`:

```json
[
  { "op": "patch", "card": "card-1", "expected": 1, "set": { "heartbeat": 123 } },
  { "op": "move", "card": "card-1", "to": "running", "expected": 2 },
  { "op": "event", "type": "handoff", "payload": { "card": "card-1" } }
]
```

## Fábrica de agentes

Agentes **nunca** são escritos à mão. O catálogo `registry/roles.json` define os 16 papéis (1 primary + 15 subagentes) com description, mode, steps, permissions e corpo. A CLI gera e valida:

```sh
node ea.js agent registry                       # papéis disponíveis
node ea.js agent plan --triggers auth,ui,seo    # núcleo + papéis por gatilho
node ea.js agent scaffold --role ea-seo         # grava .opencode/agents/ea-seo.md
node ea.js agent scaffold --role ea-seo --force # atualiza
node ea.js agent create --spec novo.json        # papel customizado
node ea.js agent validate --all                 # checa todos os ea-*.md
node ea.js agent list                           # papel, modo, gatilho, existe?
```

Validação aplicada: ID `^[a-z][a-z0-9-]{1,63}$`, `mode` em `primary|subagent|all`, `steps` 1–128, permissions com action/resource/effect válidos, deny-all sempre acompanhado de allow, body mínimo com seção `Regras`, revisores sem allow de `edit`/`shell`, e ID do arquivo igual ao ID do frontmatter. `--out` e `--registry` permitem testar em diretórios temporários.

## Perfil fanout (padrão) — até 15 subagentes simultâneos

`execution.profile: "fanout"`, `max_parallel_subagents: 15`, `wave_size: 15`, `parallel_checks: 8`.

**A quantidade de subagentes simultâneos é determinada por quantas chamadas `subagent` o orquestrador emite no mesmo bloco de resposta** — não existe teto de 2 no OpenCode. Duas chamadas seguidas de espera = só dois agentes. Quinze chamadas no mesmo bloco = quinze agentes juntos. O prompt do orquestrador reforça isso explicitamente.

- `wave --size 15` move até 15 cards `ready → running` numa única trava.
- Um `ea-builder` por card, todos lançados no mesmo bloco, cada um no seu branch/worktree.
- `verify run --jobs 8` / `verify wave --jobs 8` rodam os checks em paralelo dentro da CLI.
- Santa A e B no mesmo bloco, com contexto isolado.
- O orquestrador faz trabalho útil enquanto eles rodam (handoffs, dependências, mensagens em lote).

Fallback opcional: se houver limite real de 1–2 subagentes, troque para `profile: "pipeline"` — `wave` + `verify wave` agrupam o trabalho num único processo e Santa continua com dois agentes frescos.

`plano.json` do `verify wave`:

```json
[
  { "card": "card-1", "expected": 1, "commands": ["npm run lint"], "artifact": "sha-do-artefato" },
  { "card": "card-2", "expected": 1, "commands": ["npm test"], "artifact": "sha-do-artefato-2" }
]
```

## Garantias

- **CAS atômico entre processos**: lock `.lock` por goal; escrita concorrente perde exatamente uma (teste `CAS concorrente`).
- **Cadeia de hashes**: `memory/<goal>.jsonl` com `prev_hash` e SHA-256; `snapshot` detecta adulteração.
- **Cache não furta gate**: só devolve resultado se `--artifact` for idêntico; use `--nocache` para forçar.
- **Gate de merge inalcançável sem evidência**: `card move --to merged` valida tudo antes de aceitar.
- **Campos protegidos**: `acceptance.json`, `id`, `state`, `revision`, `acceptance` e `boundaries` não são patcháveis.

## Estados

```
ideia → backlog → ready → running → review → merged
                    ↑         ↓        ↓
                    └──── blocked ─────┘
qualquer → arquivado (com razão)
```

## Arquivos

```
board.json                         índice de goals e cards
goals/<goal>/acceptance.json       critérios + boundaries + sha256
goals/<goal>/cards/<id>/card.json  card versionado
goals/<goal>/cards/<id>/handoff.md saída do builder
goals/<goal>/cards/<id>/verify-cache.json  cache por hash do artifact
memory/<goal>.jsonl                log append-only com cadeia SHA-256
EA-STATUS.md                       control pane gerado por status
schemas/*.json                     contratos F0 (inclui execution.parallel_*)
rubric/default.json                8 critérios binários R01–R08
tests/ea.test.js                   22 testes de aceite
registry/roles.json                catalogo de 16 papeis da fabrica
registry/custom.json               papeis customizados criados com agent create
auditoria/ledger.md                auditoria do plano (17 erros corrigidos, zero resíduos)
```

## Testes

```sh
npm test        # 22 testes, incluindo fabrica, batch, wave, paralelismo e cache
```
