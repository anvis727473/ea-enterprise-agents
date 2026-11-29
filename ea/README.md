# ea-board — referência operacional

> Camada determinística do Enterprise Agents. Todo estado passa por `node .opencode/ea/ea.js`. **Nunca edite `board.json`, `card.json` ou `acceptance.json` à mão.**

Este documento é a referência técnica de `ea.js`. Para visão executiva, arquitetura e justificativas, veja o [`README.md`](../README.md) da raiz.

---

## 1. Modelo de estado

```
ideia → backlog → ready → running → review → merged
                    ↑         ↓        ↓
                    └──── blocked ─────┘
qualquer estado → arquivado (com razão registrada)
```

Transições válidas (fonte: `TRANSITIONS` em `ea.js`):

| Estado | Destinos permitidos |
|---|---|
| `ideia` | `backlog`, `arquivado` |
| `backlog` | `ready`, `arquivado` |
| `ready` | `running`, `backlog`, `arquivado` |
| `running` | `review`, `blocked`, `ready` |
| `review` | `merged`, `blocked`, `running` |
| `blocked` | `ready`, `arquivado` |
| `merged` | — (terminal) |
| `arquivado` | — (terminal) |

`merged` **nunca** é alcançável por um builder: a transição é reservada ao integrador e validada por `gateCheck` no momento do `card move`.

---

## 2. Invariantes

1. **CAS obrigatório** — toda mutação exige `expected_revision`; lock `.lock` por goal torna a operação atômica entre processos.
2. **Cadeia de hashes** — `memory/<goal>.jsonl`: cada evento tem `seq`, `ts`, `prev_hash`, `hash = SHA256({seq,ts,type,prev_hash,payload})`.
3. **Acceptance congelada** — `acceptance.json` guarda `sha256` calculado no `init`; o board repete o hash e `gateCheck` confere os dois.
4. **Campos protegidos** — `PATCHABLE` exclui `acceptance`, `boundaries`, `id`, `state`, `revision`.
5. **Gate atômico** — `card move --to merged` roda `gateCheck` dentro da trava; se faltar qualquer evidência, a transição é recusada.
6. **Cache sem truque** — `verify run` só reusa resultado se `--artifact` for idêntico; `--nocache` força reexecução.
7. **Artifact estável** — `make-verify-plan.js` calcula o hash **somente sobre o código entregue**, nunca sobre handoff/documentação. Isso evita que uma correção documental invalide a revisão seguinte (causa raiz dos FAILs das rodadas 2 e 3 do goal real).

---

## 3. Referência de comandos

Executar a partir de `.opencode/ea/` ou com caminho absoluto para `ea.js`.

### 3.1 Goal e manifesto

```sh
node ea.js init --goal <id> --title <titulo> --acceptance acceptance.json
node ea.js manifest validate --file manifest.exemplo.json
```

`init` cria `goals/<goal>/acceptance.json`, o evento `goal_init` e a entrada do goal no `board.json`. O goal ID deve satisfazer `[A-Za-z0-9._-]+` (mesma regra usada antes de interpolação em `shell:true`).

### 3.2 Cards

```sh
node ea.js card add   --goal <id> --file card.json
node ea.js card get   --goal <id> --card <card-id>
node ea.js card patch --goal <id> --card <card-id> --expected <rev> --setfile patch.json
node ea.js card move  --goal <id> --card <card-id> --to <estado> --expected <rev> [--evidence <ev-id>]
```

`--setfile` é preferível a `--set` em PowerShell: evita problemas de escaping de aspas.

Exemplo de `card.json`:

```json
{
  "id": "card-001",
  "goal_id": "meu-goal",
  "title": "Implementar X",
  "kind": "task",
  "state": "ready",
  "owner": "ea-builder",
  "branch": "file-scope/meu-arquivo",
  "acceptance": ["npm test termina com exit code 0"],
  "boundaries": ["nao editar acceptance.json"],
  "merge_gate": "juiz + Santa A/B + humano",
  "handoff": "goals/meu-goal/cards/card-001/handoff.md",
  "heartbeat": 1796000000000
}
```

### 3.3 Batch e wave

```sh
# Uma trava, um processo, N operações
node ea.js batch --goal <id> --file ops.json

# Despacha até 15 cards ready → running numa única trava
node ea.js wave --goal <id> --size 15 --from ready --to running
```

`ops.json`:

```json
[
  { "op": "patch", "card": "card-1", "expected": 1, "set": { "heartbeat": 1796000000000 } },
  { "op": "move",  "card": "card-1", "to": "running", "expected": 2 },
  { "op": "event", "type": "handoff", "payload": { "card": "card-1" } }
]
```

Resposta de `stale_revision` inclui `current` — releia com `card get` e reenvie. **Nunca** repita cegamente com o mesmo `expected`.

### 3.4 Verificação

```sh
# Um card, checks paralelos, cache por artifact e gravação automática do veredito
node ea.js verify run --goal <id> --card <card> --jobs 8 \
  --artifact <sha> --cmd "npm run build" --cmd "npm run typecheck" \
  --cmd "npm run lint" --cmd "npm test" --patch --expected <rev>

# Vários cards num único processo
node ea.js verify wave --goal <id> --file plano.json --jobs 8
```

`plano.json` do `verify wave`:

```json
[
  { "card": "card-1", "expected": 5, "commands": ["npm run lint"], "artifact": "sha-1" },
  { "card": "card-2", "expected": 5, "commands": ["npm test"],    "artifact": "sha-2" }
]
```

> Checks que **mutam estado compartilhado** (ex.: vários `npm test` escrevendo `board.json`) devem usar `--jobs 1`. Paralelismo é só para comandos independentes.

### 3.5 Gates e aprovação

```sh
node ea.js gate check --goal <id> --card <card>
node ea.js human approve --goal <id> --by <nome> --scope merge,publish
```

`gate check` verifica:
- `verification.deterministic.ok === true`
- `santa_a.verdict === 'PASS'` e `santa_b.verdict === 'PASS'`
- `santa_a.reviewer_id !== santa_b.reviewer_id`
- nenhum `checks[].result === 'FAIL'`
- `human_gate.status === 'APPROVED'`
- `acceptance.json.sha256 === board.acceptance_sha256`
- `handoff.md` existe

### 3.6 Auditoria e operação

```sh
node ea.js snapshot --goal <id>          # cadeia + estado do board
node ea.js verify --goal <id>            # gates de todos os cards
node ea.js status --goal <id>            # gera EA-STATUS.md
node ea.js doctor --goal <id> --jobs 4   # 5 checagens paralelas com ok agregado
node ea.js envelope validate --text '<json>'
node ea.js pause --goal <id> --value true|false
```

`doctor` executa exatamente 5 checks: `npm test`, `agent validate --all`, `manifest validate`, `snapshot`, `verify`. O `--goal` é validado por regex antes de qualquer interpolação.

---

## 4. Fábrica de agentes

Agentes nunca são escritos à mão. Catálogo: `registry/roles.json` (16 papéis) + `registry/custom.json` (papéis criados via `agent create`) = **18 agentes** no goal real.

```sh
node ea.js agent registry
node ea.js agent plan --triggers auth,ui,seo
node ea.js agent scaffold --role ea-seo [--force] [--out <dir>]
node ea.js agent create --spec spec.json [--registry <arquivo>]
node ea.js agent validate --all [--out <dir>]
node ea.js agent list
```

Validação aplicada antes de gravar:

- ID `^[a-z][a-z0-9-]{1,63}$` e igual ao nome do arquivo;
- `mode` em `primary|subagent|all`; `steps` 1–128;
- `permissions` com `action`/`resource`/`effect` válidos; `deny-all` sempre com algum `allow`;
- corpo mínimo com seção `Regras`;
- revisores nunca com `allow` de `edit`/`shell`;
- `--out` e `--registry` permitem testar em diretório temporário.

---

## 5. Paralelismo

### Perfil `fanout` (padrão)

`execution.profile: "fanout"`, `max_parallel_subagents: 15`, `wave_size: 15`, `parallel_cards: 15`, `parallel_checks: 8`.

O número de subagentes simultâneos é determinado por quantas chamadas `subagent` o orquestrador emite **no mesmo bloco de resposta**. Emitir duas e esperar = dois agentes. Emitir até 15 no mesmo bloco = 15 agentes.

- `wave --size 15` despacha os cards numa trava;
- um builder por card;
- Santa A e B no mesmo bloco, contextos isolados;
- orquestrador continua com trabalho útil (handoffs, dependências, mensagens em lote) enquanto eles rodam.

### Perfil `pipeline` (fallback)

Para harness com limite real de 1–2 subagentes: `wave` + `verify wave` agrupam o trabalho num único processo e Santa segue com dois agentes frescos. Isso é exceção, não padrão.

---

## 6. Estrutura de arquivos

```
board.json                              índice de goals e cards
goals/<goal>/acceptance.json            critérios + boundaries + sha256
goals/<goal>/spec.md                    especificação
goals/<goal>/cards/<id>/card.json      card versionado
goals/<goal>/cards/<id>/handoff.md      saída do builder
goals/<goal>/cards/<id>/ops.json        operações do batch final
goals/<goal>/cards/<id>/verify-cache.json  cache por hash do artifact
goals/<goal>/reviews/<card>/{a,b}.json vereditos Santa
goals/<goal>/RELATORIO-FINAL.md         relatório de encerramento
memory/<goal>.jsonl                     log append-only com cadeia SHA-256
EA-STATUS.md                            control pane gerado por status
schemas/*.json                          6 contratos (card, acceptance, evidence, review, manifest, doctor)
rubric/default.json                     8 critérios binários R01–R08
registry/roles.json                     catálogo da fábrica
registry/custom.json                    papéis customizados
tests/ea.test.js                        25 testes de aceite
tests/benchmark.js                      benchmark de performance
auditoria/ledger.md                     auditoria externa do plano
```

---

## 7. Performance medida

`node tests/benchmark.js` (Windows, Node 24.15):

| Cenário | Antes | Depois | Ganho |
|---|---:|---:|---:|
| 10 mutações (`patch`) | 923 ms | 105 ms | 8,77× |
| 4 checks de 200 ms | 1.486 ms | 554 ms | 2,68× |

`npm test`: **25 testes, 25 pass, 0 fail, 0 skip**.

O ganho vem de `batch` (uma trava + um spawn em vez de um spawn por mutação) e de `runPool` com `Promise.all`. O limite do paralelismo é `cmd.exe`: 4×200 ms ideais seriam 800 ms, mas o overhead eleva a 554 ms.

---

## 8. Solução de problemas

| Sintoma | Causa provável | Ação |
|---|---|---|
| `stale_revision` | outro agente mutou o card | `card get`, reenvie com `current` |
| `transicao_invalida` | tentou `review → review` ou `merged` direto | reabra via `running` com `batch` |
| `gate_bloqueado` | falta juiz, Santa ou humano | `gate check` e trate cada `reason` |
| `goal_invalido` | `--goal` com metacaracteres | use `[A-Za-z0-9._-]` |
| `chain.ok: false` | evento adulterado | `snapshot` aponta linha e motivo; não reconstrua à mão |
| `search_memories` falha | MCP indisponível | registre `BLOCKED` opcional; não é gate |
| Teste com skip | contrato de injeção ausente | implemente `opts.commands` antes de exigir cobertura |
| Handoff desatualizado | artifact/contagem/revisão citados mudaram | recalcule com `make-verify-plan.js` e sincronize o `verification` do card |

---

## 9. Exemplo real

`goals/ea-melhoria-20261129/` contém um goal concluído:

- 5 cards `merged`, gate humano aprovado por `operador`;
- 86 eventos, cadeia íntegra;
- 4 rodadas de Santa (a 4ª autorizada no evento `seq 63`);
- 28 vereditos de revisores, com FAILs reais corrigidos antes do merge;
- correção de causa raiz: artifact passou a ser hashado só sobre código.

É a melhor prova de que o sistema não rubber-stamps: injeção de shell, teste skipado, handoffs falsos e citações erradas foram encontrados e barrados antes de `merged`.
