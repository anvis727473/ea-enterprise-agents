---
description: Mostra o control pane do goal EA
agent: ea-orchestrator
---

Estado do goal: $ARGUMENTS

1. Descubra o goal ativo em `.opencode/ea/board.json`. Se $ARGUMENTS informar um ID, use-o.
2. Rode `node .opencode/ea/ea.js status --goal <id>` e leia `.opencode/ea/EA-STATUS.md`.
3. Apresente: cards por estado, dono, revisão, heartbeat, bloqueios com dono/próxima ação, gates (juiz/A/B), gate humano e integridade da cadeia de hashes.
4. Se houver cards em `review` sem gate completo, ofereça `/EA/verificar <card>`. Nunca sugira pular gate.
