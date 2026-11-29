---
description: Roda gate check determinístico de um card EA
agent: ea-orchestrator
---

Verifique o card: $ARGUMENTS

1. Descubra goal e card em `.opencode/ea/board.json`.
2. Rode `node .opencode/ea/ea.js gate check --goal <goal> --card <card>`.
3. Se `ok:false`, lista cada reason como pendência objetiva, com o comando que a resolve. Não corrija o próprio artifact — isso é do builder.
4. Se `ok:true`, confirme que o merge é permitido e mostre o `expected_revision` atual (`card get`) para o integrador.
