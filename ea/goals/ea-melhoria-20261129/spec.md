# Spec — ea-melhoria-20261129

## Objetivo

Melhorar o sistema EA sem enfraquecer nenhum gate. Todo acréscimo precisa ser verificável por comando e preservar a ordem juiz → Santa A → Santa B → humano → `merged`.

## Escopo (5 cards, arquivos disjuntos)

| Card | Arquivos permitidos | Entrega |
|---|---|---|
| `card-doctor-cli` | `.opencode/ea/ea.js` | comando `doctor --goal <id>`: roda `npm test`, `agent validate --all`, `manifest validate`, `snapshot`, `verify --goal` em paralelo (`runPool`, jobs 4) e imprime JSON agregado com `ok` global |
| `card-doctor-lib` | `.opencode/ea/lib/doctor.js` (novo) | módulo `health(goal, opts)` com a mesma coleta paralela, reutilizável; sem alterar `ea.js` |
| `card-report-lib` | `.opencode/ea/lib/report.js` (novo) | módulo `renderGoalReport({goal, cards, chain, gates})` que produz markdown determinístico com evidências |
| `card-doctor-schema` | `.opencode/ea/schemas/doctor.schema.json` (novo) | schema do resultado do doctor: `ok`, `goal`, `checks[]` com `name/code/tail`, `at` |
| `card-doctor-tests` | `.opencode/ea/tests/doctor.test.js` (novo) | testes de `lib/doctor.js` e `lib/report.js` com `node:test`, sem depender do CLI |

## Isolamento

Não há repositório git em `D:\projetos-codigo`, então branch/worktree não é aplicável. O isolamento é por **arquivo**: cada card escreve somente nos arquivos listados. Nenhum card edita `acceptance.json`, `board.json`, `card.json` de outro card, `plano.md` ou testes de terceiros.

## Fora de escopo

Mudar gates, cache por hash, validação de agentes, manifest deste goal, ou qualquer arquivo dos outros cards.
