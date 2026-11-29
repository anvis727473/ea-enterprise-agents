---
description: Pausa o despacho de novos cards do goal EA
agent: ea-orchestrator
---

Pause o despacho do goal: $ARGUMENTS

1. Descubra o goal ativo.
2. Rode `node .opencode/ea/ea.js pause --goal <id> --value true`.
3. Cards já em `running` continuam; nenhum novo é despachado até `/EA/retomar`. Comunique isso aos agentes via envelope `type:"halt"` no bus.
