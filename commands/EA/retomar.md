---
description: Retoma o despacho do goal EA
agent: ea-orchestrator
---

Retome o despacho do goal: $ARGUMENTS

1. Descubra o goal ativo.
2. Rode `node .opencode/ea/ea.js pause --goal <id> --value false`.
3. Antes de despachar, confirme que nenhum card em `running` está com heartbeat stale. Se estiver, mova para `ready` com novo dono e registre o evento.
