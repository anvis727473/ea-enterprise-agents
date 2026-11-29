# Handoff — card-report-lib

Goal: `ea-melhoria-20261129`

## Artefatos entregues

- `lib/report.js` (novo) — exporta `renderGoalReport({ goal, cards, chain, gates })`, que
  devolve uma string markdown determinística: sem relógio, sem aleatoriedade e sem I/O.
  Entradas ausentes caem em padrões seguros (`[]`/`{}`) sem lançar exceção.

## Conteúdo do relatório

- Título com o goal.
- Estado da cadeia: `chain.ok`, `chain.count`, `chain.last_hash`.
- Tabela de cards com colunas `id | estado | revisão | dono | gates`.
- Resíduos: um item por card em `blocked` (com motivo), ou `- nenhum`.
- Seção `Gates` com a visão global,serializada de forma canônica (chaves ordenadas).

## Comandos de verificação

```powershell
cd D:\projetos-codigo\.opencode\ea
node -e "const {renderGoalReport}=require('./lib/report'); const a={goal:'g',cards:[{id:'a',state:'blocked',blocked_by:'dep'}],chain:{ok:false,count:1,last_hash:'abc'}}; console.log(renderGoalReport(a)===renderGoalReport(a));"
```

## Evidências observadas

- `card get` (antes do batch): `state=running`, `revision=2`, `heartbeat=1795973558886`.
- Node `v24.15.0`.
- Checagem inline: saída idêntica em duas chamadas (`deterministic=true`), tabela e
  resíduos presentes; `renderGoalReport()`, `null` e entradas parciais não lançam.

## Estado final

Card movido para `review` com `patch` de heartbeat (`1796000000000`, de `card-input.json`)
seguido de `move`. Nenhum `merged` foi solicitado. Nenhum outro arquivo foi modificado
por este card.
