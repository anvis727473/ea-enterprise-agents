# Handoff — card-doctor-lib

## Arquivos

- `lib/doctor.js` (novo) — único arquivo de código alterado. Exporta `{ health, buildChecks, DEFAULT_CWD }`.
- `goals/ea-melhoria-20261129/cards/card-doctor-lib/handoff.md` (este arquivo).
- `goals/ea-melhoria-20261129/cards/card-doctor-lib/ops.json` — batch de finalização.

Nenhum outro arquivo foi tocado: `ea.js`, `tests/`, `lib/report.js`, `schemas/`, `acceptance.json`, `board.json`, `plano.md`, `manifest.json` e cards de outros builders permanecem intactos.

## Implementação

`health(goal, opts)` é `async` e devolve:

```js
{ ok, goal, at, checks: [{ name, code, tail }], duration_ms }
```

- `ok` é `true` somente se **todos** os `code === 0`.
- `opts.jobs` limita o pool (padrão `4`); `opts.cwd` sobrescreve o diretório de execução.
- `opts.commands`, quando fornecido, **substitui o catálogo padrão**. Cada entrada pode ser uma string (`name` = próprio comando) ou um objeto `{cmd}` / `{name, cmd}` (sem `name`, ele assume `cmd`). É o contrato de testabilidade: só o comando injetado é executado, com `checks[].name` exatamente igual a ele. Sem `opts.commands`, o catálogo padrão segue como fallback.
- `cwd` padrão = `path.dirname(__dirname)` = diretório que contém `ea.js`.
- Pool implementado com cursor compartilhado + `Promise.all`, no mesmo padrão de `runPool` do `ea.js`.
- Cada checagem usa `child_process.spawn(cmd, { shell: true, cwd, windowsHide: true })`, captura stdout+stderr e guarda os últimos 1500 caracteres em `tail`.
- Erro de spawn resolve com `code: -1` (não lança), preservando o agregado.
- **Sanitização de `goal`**: como `goal` é interpolado em comandos `shell: true`, `validateGoal` aceita somente `/^[A-Za-z0-9._-]+$/` e lança erro claro caso contrário. Além da validação, o valor é colocado entre aspas nos comandos `--goal` (mesmo padrão de `ea.js`).
- Sem dependências externas (`node:path`, `node:child_process`).

Catálogo padrão (6 checagens, em paralelo):

| name | comando |
|---|---|
| `npm test` | `npm test` |
| `npm run selftest` | `npm run selftest` |
| `agent validate --all` | `node ea.js agent validate --all` |
| `manifest validate` | `node ea.js manifest validate --file manifest.json` |
| `snapshot` | `node ea.js snapshot --goal "<goal>"` |
| `verify` | `node ea.js verify --goal "<goal>"` |

## Comandos executados

```
cd D:\projetos-codigo\.opencode\ea
npm test
node -e "const d=require('./lib/doctor'); console.log(typeof d.health, d.DEFAULT_CWD); console.log(JSON.stringify(d.buildChecks('ea-melhoria-20261129').map(x=>x.name)));"
node ea.js card get --goal ea-melhoria-20261129 --card card-doctor-lib
node ea.js batch --goal ea-melhoria-20261129 --file goals/ea-melhoria-20261129/cards/card-doctor-lib/ops.json
```

## Evidências

- `npm test` (juiz determinístico): **code 0**, `tests 25 / pass 25 / fail 0 / skipped 0` (antes da correção: 24 pass / 1 skip). O teste de health que antes era SKIP agora executa e passa: `health honra opts.commands injetado (checks[].name e exatamente o comando)` — ele injeta via `commands: [cmd]` um comando `process.execPath` com `-e` que termina com código 0, e espera `checks.length === 1` e `checks[0].name === cmd`. Isso confirma que a correção 1 (honrar `opts.commands`) funcionou e o skip foi para 0.
- `require('./lib/doctor')` → `health` é `function`; `DEFAULT_CWD` = `D:\projetos-codigo\.opencode\ea` (pai de `lib/`).
- `buildChecks('ea-melhoria-20261129').map(name)` → `["npm test","npm run selftest","agent validate --all","manifest validate","snapshot","verify"]` (6 checagens, fallback inalterado).
- Sanitização: `buildChecks('bad; rm -rf /')` e `health('bad goal')` lançam `Error: doctor: goal inválido (permitido /^[A-Za-z0-9._-]+$/)`; goals válidos como `ea-melhoria-20261129` e `goal-teste` seguem aceitos.
- Injeção com array de strings e com `{name}` sem `cmd` também normalizam para `name === cmd`, mantendo `checks[].name` exatamente igual ao comando injetado.

## Observação de integração

`checks[]` usa `name/code/tail`, conforme `spec.md` e `schemas/doctor.schema.json`. Não há conversão pendente: o contrato do task (`code`) e o schema final já coincidem.
