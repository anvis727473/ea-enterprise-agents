# Handoff — card-doctor-schema

## Arquivos alterados
- `schemas/doctor.schema.json` (novo): JSON Schema draft 2020-12 do resultado do doctor.
- `goals/ea-melhoria-20261129/cards/card-doctor-schema/handoff.md` (este arquivo).
- `goals/ea-melhoria-20261129/cards/card-doctor-schema/ops.json` (batch de finalização).

Nenhum outro arquivo foi modificado nesta rodada. O schema não foi alterado: o contrato `name/code/tail` está correto (`code` é o exit code inteiro, ver `lib/doctor.js:59,67,72,107` e `ea.js:573,575`), e não é `exit`.

## Contrato do schema
- `$schema`: `https://json-schema.org/draft/2020-12/schema`
- `type: object`, `required: ["ok", "goal", "checks", "at"]`, `additionalProperties: false`
- Propriedades: `ok` (boolean), `goal` (string, `minLength: 1`), `at` (integer, `minimum: 0`), `duration_ms` (integer, `minimum: 0`), `checks` (array)
- `checks.items`: `type: object`, `required: ["name", "code", "tail"]`, `name` (string, `minLength: 1`), `code` (integer), `tail` (string), `additionalProperties: false`

## Comandos e evidências
- Estado lido antes do batch nesta rodada 4: `node ea.js card get --goal ea-melhoria-20261129 --card card-doctor-schema` → `state: running`, `revision: 17`, `owner: ea-builder`. A decisão da rodada 4 (evento `memory/ea-melhoria-20261129.jsonl:63`) autorizou esta correção documental; o orquestrador já aplicou `blocked → ready` (rev 16, evento `:66`) e `ready → running` (rev 17, evento `:67`).
- Heartbeat do patch: `1795977593259` — valor gravado por `ops.json:2` no patch (rev 18). O heartbeat **final** em `card.json:20` é `1795977795695`, porque `ea.js:178` (`moveCardRaw`) reestampa `heartbeat = Date.now()` no `move` para `review` (rev 19, evento `memory/ea-melhoria-20261129.jsonl:72`). Nenhuma citação de heartbeat de rodadas anteriores permanece.
- JSON parseável confirmado via `require('./schemas/doctor.schema.json')`.
- Validação reprodutível do schema (executar de `.opencode/ea`, sem argumentos externos):

```sh
node -e "const {validate}=require('./lib/validate');const s=require('./schemas/doctor.schema.json');const ok={ok:true,goal:'g',checks:[{name:'npm test',code:0,tail:'ok'}],at:1,duration_ms:5};const bad={ok:1,goal:'',checks:[{name:'npm test'}],at:1,extra:true};console.log('valid='+JSON.stringify(validate(ok,s)));console.log('invalid='+JSON.stringify(validate(bad,s)));"
```

Saída observada:

```text
valid=[]
invalid=["$.ok: esperado \"boolean\", recebido 1","$.goal: string mais curta que 1","$.checks[0].code: campo obrigatório ausente","$.checks[0].tail: campo obrigatório ausente","$.extra: campo não permitido"]
```

O validador mínimo `lib/validate.js:3-5` cobre `type`, `enum`, `required`, `properties`, `items`, `minLength`, `minItems`, `pattern` e `additionalProperties: false`; **não** implementa `minimum`. Por isso o comando acima exercita somente keywords cobertos. Os `minimum: 0` de `at` e `duration_ms` (`doctor.schema.json:9-10`) são conferidos por inspeção do JSON, não por esse validador.
- `npm test`: **code 0**, 25 testes, **25 pass / 0 fail / 0 skip** (juiz atual, reexecução local em 2026-11-29). O artifact estável é `d6167bf0f4fe5e21077c72ea9a7f765cd81b221ca624596bb321aa7a6d29c3d0`, calculado **somente** sobre `schemas/doctor.schema.json` (não sobre este handoff) e idêntico ao registrado em `verify-plan.json:32`. Citações de artifacts de rodadas anteriores foram removidas por estarem desatualizadas.

## Finalização
A finalização da rodada 4 compreende 3 operações: `blocked → ready` (rev 16) e `ready → running` (rev 17), executadas pelo orquestrador (eventos `memory/ea-melhoria-20261129.jsonl:66-67`); e o `batch` executado por este builder, que aplica o patch (`expected: 17` → rev 18, com `heartbeat`, `blocked_by: null` e `reason: null`) seguido do move para `review` (`expected: 18` → rev 19), em um único processo. O orquestrador sincronizou `verification.deterministic.artifact` para o hash estável `d6167bf0...` (`expected: 19` → rev 20), sem tocar no código. Estado atual: **review, revisão 20**:

```sh
node ea.js batch --goal ea-melhoria-20261129 --file goals/ea-melhoria-20261129/cards/card-doctor-schema/ops.json
```

Não há move para `merged`.
