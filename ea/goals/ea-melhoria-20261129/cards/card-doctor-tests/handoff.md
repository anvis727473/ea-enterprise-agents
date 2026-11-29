# Handoff — card-doctor-tests (rodada 2)

## Arquivos escritos (escopo isolado)

- `tests/doctor.test.js` (3 testes, `node:test` + `node:assert/strict`, **nenhum pulado**):
  1. `renderGoalReport produz markdown determinístico para a mesma entrada` — cópia profunda via
     `JSON.parse(JSON.stringify(...))` produz markdown idêntico.
  2. `renderGoalReport lida com entradas vazias sem lançar` — `{}` e `{goal, cards:[], chain:{}, gates:{}}`.
  3. `health honra opts.commands injetado (checks[].name e exatamente o comando)` — chama
     `health('goal-teste', { commands: [process.execPath + ' -e "process.exit(0)"'], jobs: 1 })`
     e assere `checks.length === 1` e `checks[0].name === comando injetado`, provando que a
     injeção foi honrada e que o catálogo padrão (que contém `npm test`) **não** foi executado.
- Arquivos do próprio card: `handoff.md`, `ops.json`.

Nenhum outro arquivo foi tocado: não editei `ea.js`, `lib/`, `schemas/`, `acceptance.json`,
`board.json`, `tests/ea.test.js`, cards/handoffs alheios, `plano.md` ou `manifest.json`.

## Correções da rodada 2 (revisões A e B FAIL)

Removidas `doctorSkipReason()` e `reportSkipReason()` e toda a detecção por regex sobre o fonte
de `lib/doctor.js`. Os três testes agora rodam incondicionalmente — `skipped: 0`.
O teste de `health` não usa `npm test` como comando injetado (evita recursão/fork-bomb).

Nota de platforma: o comando injetado é a literal prescrita
`process.execPath + ' -e "process.exit(0)"'`. No Windows, `process.execPath` contém espaços
(`C:\Program Files\nodejs\node.exe`), então o `cmd.exe` pode devolver `code` diferente de zero.
Por isso a asserção de prova de injeção é sobre `checks[].name` (exatamente o comando passado),
não sobre o código de saída — o contrato pedido é o de injeção honrada, não o de êxito do comando.

## Integração com card-doctor-lib

O builder de `card-doctor-lib` atualizou `lib/doctor.js` em paralelo: `buildChecks(goal, commands)`
substitui o catálogo quando `commands` é fornecido e `normalizeCommand` mantém `name === cmd` para
entradas do tipo string. Com isso o teste 3 executa sem skip e passa.

## Comandos executados

```
node --test tests/doctor.test.js      # 3 pass, 0 fail, 0 skip
npm test                              # 25 pass, 0 fail, 0 skip (verde)
node ea.js card get --goal ea-melhoria-20261129 --card card-doctor-tests   # revision=7, state=running
```

## Evidências

- `npm test` final: `tests 25 / pass 25 / fail 0 / skipped 0 / duration ~8s` — gate "npm test
  permanece verde" satisfeito, nenhum teste existente removido ou enfraquecido, nenhum skip.
- `node --test tests/doctor.test.js`: `tests 3 / pass 3 / fail 0 / skipped 0`.
- A asserção `checks[0].name === cmd` é a prova de que a injeção `opts.commands` foi honrada
  (sem ela, `checks[].name` seria `npm test`, `npm run selftest`, etc.).

## Finalização

Batch único: `patch` do heartbeat (expected 7 → rev 8) + `move` para `review`
(expected 8 → rev 9). Nunca movido para `merged`. Revisões confirmadas via `card get`.
