---
description: Audita a cadeia de evidências do goal EA
agent: ea-orchestrator
---

Audite o goal: $ARGUMENTS

1. Rode `node .opencode/ea/ea.js snapshot --goal <id>` e valide `chain.ok`. Se `broken` não estiver vazio, aponte linha e motivo — não reconstrua a cadeia à mão.
2. Leia `.opencode/ea/auditoria/ledger.md` e relacione cada decisão do goal com seu `evidence_id`.
3. Verifique que nenhum card `merged` existe sem `human_gate.status = APPROVED` e sem Santa A/B com `reviewer_id` distintos.
4. Tente `search_memories` no `shared-memory` para decisões anteriores; se falhar, reporte `BLOCKED` opcional.
5. Entregue: cadeia íntegra ou quebrada, decisões sem evidência, gates inválidos, resíduos.
