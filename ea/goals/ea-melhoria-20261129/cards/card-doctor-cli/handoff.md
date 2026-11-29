# Handoff — card-doctor-cli

## Arquivos alterados

- `.opencode/ea/ea.js` — único arquivo de código modificado. Adicionado o `case 'doctor'` no `switch` de `main()`, reaproveitando `runPool`/`execOne` já existentes (nenhum gate, cache ou validação foi alterado).
- `goals/ea-melhoria-20261129/cards/card-doctor-cli/ops.json` — revisões do `batch` alinhadas com o estado atual do card.
- `goals/ea-melhoria-20261129/cards/card-doctor-cli/handoff.md` — este documento.

Nenhum outro arquivo foi tocado: `acceptance.json`, `board.json`, cards de outros builders, `lib/doctor.js`, `lib/report.js`, `schemas/`, `tests/` e `plano.md` permanecem intactos.

## Implementação

`node ea.js doctor --goal <id> [--jobs N]` (padrão `--jobs 4`):

- exige `--goal`, valida o formato com `/^[A-Za-z0-9._-]+$/` **antes** de qualquer interpolação em comando `shell:true`, e confirma a existência do goal via `requireGoal`;
- dispara **5 checagens** em paralelo com `runPool(cmds, jobs)`, exatamente as da spec (`spec.md:11`) e do acceptance (`card.json:10`):
  1. `npm test`
  2. `node ea.js agent validate --all`
  3. `node ea.js manifest validate --file manifest.json`
  4. `node ea.js snapshot --goal "<goal>"`
  5. `node ea.js verify --goal "<goal>"`
- imprime `{ ok, goal, at, checks: [{ name, code, tail }], duration_ms }`, onde `ok` é `true` somente se **todos** os exit codes forem `0`.

Segurança do `--goal`: `execOne` usa `spawn(cmd, { shell: true })`. O goal é interpolado nos comandos `snapshot`/`verify` entre aspas e só passa pelo filtro `/^[A-Za-z0-9._-]+$/`, que exclui `;`, `&`, `|`, `$`, backticks, aspas, barras e espaços. Um goal com metacaracteres é rejeitado com `goal_invalido: formato nao permitido` e exit 1, sem composição de comando.

## Comandos executados

```sh
cd D:\projetos-codigo\.opencode\ea
node --check ea.js
npm test
node ea.js doctor --goal ea-melhoria-20261129
node ea.js doctor --goal 'x; echo INJECTED'
node ea.js card get --goal ea-melhoria-20261129 --card card-doctor-cli
node ea.js batch --goal ea-melhoria-20261129 --file goals/ea-melhoria-20261129/cards/card-doctor-cli/ops.json
```

## Evidências

- `node --check ea.js`: exit 0, sem erros de sintaxe.
- `npm test`: **exit code 0** — `tests 25 / pass 25 / fail 0 / skipped 0` (contagem uniforme e vigente, juiz atual). Confirma também em `card.json:24-32` (`verification.deterministic.ok = true`). O trecho em `verify-result.json:51-53` pertence a uma **execução anterior** (`pass 24 / skipped 1`) e **não** é a confirmação da contagem 25/25/0/0.
- `node ea.js doctor --goal ea-melhoria-20261129`: **5 checks**, todas com `code 0` e `ok: true`:
  - `npm test` → code 0 (25 testes, 25 pass, 0 fail, 0 skip);
  - `agent validate --all` → code 0 (`ok:true`, roster válido);
  - `manifest validate` → code 0 (`ok:true`, 15 agents / limits ok);
  - `snapshot` → code 0 (cadeia íntegra, `broken: []`);
  - `verify` → code 0.
  - `duration_ms` na casa dos milissegundos (muito abaixo da soma serial), confirmando o paralelismo do `runPool`.
- `node ea.js doctor --goal 'x; echo INJECTED'`: rejeitado com `goal_invalido: formato nao permitido`, exit 1 — nenhum comando externo foi composto ou executado.

Resultado agregado final: `ok: true`, 5 checks, `npm test` code 0, `25 testes / 25 pass / 0 fail / 0 skip`.

## Finalização

### Artefato (hash canônico)

O hash do artefato é **`1b7c003df17ca8bb613993924297fb7b5d7eabf3584a6845b1c07f5b3d97dd57`** (fonte: `verify-plan.json:8`). Ele é calculado **somente sobre o código de `ea.js`**, nunca sobre este handoff: o hash é estável **por construção**, e correções documentais não o alteram. O valor antigo `ef870f59…` não é mais citado como canônico.

### Histórico e revisão final esperada

`ops.json` original: `patch` do heartbeat (`expected: 7` → rev 8) + `move` para `review` (`expected: 8` → rev 9). O `verify wave` aplicou um `patch` adicional (`verification.deterministic.ok = true`) → rev 10. Rodada 3 (reenvio para re-revisão; revisores A PASS / B FAIL apenas por documentação desatualizada): o `move` direto `review → review` não é transição válida (`TRANSITIONS.review = ['merged','blocked','running']`), então o card foi reaberto com `move` para `running` (`expected: 10` → rev 11), `patch` do heartbeat (`expected: 11` → rev 12) e `move` para `review` (`expected: 12` → rev 13). Rodadas Santa seguintes elevaram o card até a **revisão 17**, estado atual (`running`, confirmado via `card get`).

Rodada 4 (correção documental final, autorizada no evento seq 63): `patch` do heartbeat com `expected: 17` → **revisão 18**, seguido de `move` para `review` com `expected: 18` → **revisão 19**. Em seguida, o orquestrador sincronizou `verification.deterministic.artifact` para o hash estável `1b7c003d...` (`expected: 19` → **revisão 20**), também sem tocar em código. Estado atual: **review, revisão 20**. Nenhum `move` para `merged` foi emitido em nenhuma rodada.
