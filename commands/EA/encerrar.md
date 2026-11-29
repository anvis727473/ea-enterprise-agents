---
description: Encerra o goal EA e escreve o relatório final
agent: ea-orchestrator
---

Encerre o goal EA: $ARGUMENTS

1. Descubra o goal ativo.
2. Pare o consumo de mensagens pelos agentes (não encerre sessions alheias). Envie envelope `type:"halt"` se ainda houver consumidor ativo.
3. Rode `node .opencode/ea/ea.js snapshot --goal <id>` e `node .opencode/ea/ea.js verify --goal <id>`. Se houver cadeia quebrada ou card sem gate, reporte como resíduo — não feche silenciosamente.
4. Rode `node .opencode/ea/ea.js status --goal <id>`.
5. Escreva o relatório final com: goal, critérios atendidos, evidências (IDs/hashes), cards `merged`/`arquivado`, resíduos, decisões humanas e lições aprendidas.
6. Se o `shared-memory` tiver tool de escrita disponível, salve o resumo; se não tiver, mantenha `memory/<goal>.jsonl` como memória duradoura e registre a limitação.
