# Ledger de Auditoria — plano.md (EA)

Veredito: **ZERO ERROS** (R8 satisfeito na Passada 6).

## LEDGER

| ID | Sev | Lente | Linha | Evidência primária | Achado | Correção aplicada (diff) | Passada verificada |
|----|-----|-------|-------|--------------------|--------|--------------------------|--------------------|
| ERR-001 | Med | L3 | 9 | `plano.md:L9` `/EA:iniciar` vs `plano.md:L32` "Plano adota `/EA/iniciar` como canônico" | Forma com `:` contradiz a forma canônica adotada | `/EA:iniciar dispara` → `/EA/iniciar dispara` | P2, P3, P4, P5, P6 |
| ERR-002 | Alta | L1/L3 | 82, 114, 343, 401–408, 434 | https://opencode.ai/docs/agents: "A nested path becomes part of the agent ID: `.opencode/agents/team/reviewer.md → team/reviewer`" | Agentes declarados em `agents/ea/` teriam ID `ea/ea-orchestrator`, mas §3 usa `agent: ea-orchestrator` e §4/§6/§10 usam IDs planos; nota L434 condicionava o que os docs decidem | Achatar para `.opencode/agents/ea-*.md`; nota L434 reescrita com convenção definitiva | P2, P3, P4, P5, P6 |
| ERR-003 | Alta | L2 | 83, 87, 344, 352, 360 | Catálogo real: `mcp-agent-bus` expõe 6 tools (`bus_list_sessions`, `bus_send`, `bus_receive`, `bus_peek`, `bus_broadcast`, `bus_read_broadcasts`) — **nenhuma de registro/deregistro** | Plano afirmava "registra agentes no bus" / "deregistra" | "registra agentes no bus" → "identifica agentes no bus (`me`)"; "Deregistra agentes" → "Encerra o consumo de mensagens pelos agentes"; F2 → "descobre sessões (`bus_list_sessions`)"; F8 → "parada do consumo de mensagens" | P2, P3, P4, P5, P6 |
| ERR-004 | Med | L2 | 392 | Catálogo real: `shared-memory` expõe apenas `search_memories` | Antídoto "Memória stale" citava tool inexistente `mem_get` | `mem_get` com revision → `board_get(card_id, expected_revision)` antes de agir (§7) | P2, P3, P4, P5, P6 |
| ERR-005 | Med | L3/L5 | 290, 428–430 | `plano.md:L219` e `L426` usam `cards/<card-id>/handoff.md` (diretório por card) vs `L290` `cards/<card-id>.json` (arquivo plano) | Layout de card contraditório entre §5/§7/§11 | `cards/<card-id>.json` → `cards/<card-id>/card.json`; árvore §11 ganha `card.json` + `handoff.md` | P2, P3, P4, P5, P6 |
| ERR-006 | Med | L6 | 170, 393 | `plano.md:L316` (§8 item 3) exige Santa A+B PASS em todo card; `L217` merge_gate exige ambos | Amostragem de Santa em cards de baixo risco tornava o gate inalcançável/contraditório | Amostragem removida; custo passa a ser controlado por tetos de paralelismo/rodadas e papéis por gatilho | P2, P3, P4, P5, P6 |
| ERR-007 | Baixo | L9 | 174 | `plano.md:L174` `## 5. Quadro de ideias ( estado + gate )` | Espaços órfãos no título | `( estado + gate )` → `(estado + gate)` | P2, P3, P4, P5, P6 |
| ERR-008 | Baixo | L9 | 332 | `plano.md:L332` "Ambiguities são **front-loaded**" | Termos em inglês em documento PT-BR | "Ambiguidades são antecipadas no `/EA`" | P2, P3, P4, P5, P6 |
| ERR-009 | Alta | L3 | 349–362 | `plano.md:L446–452` §12 define F0–F6 como fases de implementação; `L350–360` reusava F0–F8 para etapas de execução | Mesmos rótulos F0–F6 com significados distintos nas seções 9 e 12 | Etapas renomeadas E0–E8 + nota explicita "não confundir com F0–F6 (§12)" | P3, P4, P5, P6 |
| ERR-010 | Med | L3 | 472 | `plano.md:L188` merged exige "gate humano dado"; `L323` e `L451` confirmam | §14 item 2 oferecia "`merged` interno automático", opção contraditória com gates já decididos | Reescrito: "além do `merge` (obrigatório em §5/§8), a confirmação também cobre `publish`?" | P3, P4, P5, P6 |
| ERR-011 | Baixo | L3 | 476 | `plano.md:L170` após ERR-006 não há mais amostragem | §14 item 4 ainda pedia "Santa integral (sem amostragem)" | Reescrito: "...exigem reforço (todos os papéis aplicáveis do roster, sem reduzir o gate)?" | P3, P4, P5, P6 |
| ERR-012 | Baixo | L3 | 473 | `plano.md:L32` já decide `/EA/iniciar` como canônico | §14 item 1 reabria decisão já tomada | Reescrito como decisão residual sobre o alias apenas | P3, P4, P5, P6 |
| ERR-013 | Med | L3 | 15 | `plano.md:L315` juiz = build/typecheck/lint/test/coverage | §1 listava `diff` no lugar de `coverage` no juiz determinístico | `(build/typecheck/lint/test/diff)` → `(build/typecheck/lint/test/coverage)` | P3, P4, P5, P6 |
| ERR-014 | Baixo | L9 | 163 | `plano.md:L163` literally "Technologies desconhecidas", "nenhum API inventada" | Termo em inglês e erro de concordância | "tecnologias desconhecidas"; "nenhuma API inventada" | P3, P4, P5, P6 |
| ERR-015 | Med | L6 | 247 | `plano.md:L392` e `L465` dizem "card volta para `ready` com novo dono"; `L247` dizia `blocked` | Destino do card com agente morto contraditório | L247 → "card volta para `ready` com novo dono e log do evento (§10/§13)" | P4, P5, P6 |
| ERR-016 | Alta | L6 | 64, 360–361 | `plano.md:L188` merged exige gate humano; `L451` "confirmação antes de merge"; `L467` "sem confirmação humana, nenhum merged" | Diagrama §2 e etapas §9 colocavam merge **antes** do gate humano | Diagrama → "...→ gate humano → integrador"; E6=gate humano, E7=merge somente após confirmação | P4, P5, P6 |
| ERR-017 | Med | L6 | 83, 101, 352–353 | `plano.md:L184` ready exige acceptance com hash; `L353`(antigo) E1 cria acceptance; `L352`(antigo) E0 exigia acceptance hash | Gate inalcançável: E0 exigia artefato que E1 produziria depois | E0 valida preflight/manifest; E1 produz "spec + acceptance com hash registrado"; comando valida "critérios do preflight" | P5, P6 |

## Cobertura por passada

- Passada 1 — L1: 30–32, 90–139, 330, 436 — L2: 236–250, 264–283 — L3: 1–32, 78–88, 111–139, 147–170 — L4: 193–230, 285–306 — L5: 38–65, 92–139, 195–230, 287–299 — L6: 16–22, 180–189, 312–332 — L7: 25, 133–138, 365–379 — L8: 78–88, 242–248, 343–360 — L9: 9, 143–170, 174, 332 — L10: 1–32, 143–170, 310–332 — achados: 8 — BLOCKED: 0
- Passada 2 — L1: 1–32, 78–139, 397–438 — L2: 236–250, 264–283, 392–393 — L3: 1–32, 143–170, 310–362, 469–476 — L4: 193–230, 285–306 — L5: 38–65, 92–139, 195–230, 287–299, 351–363, 399–436 — L6: 16–22, 170, 180–189, 312–332, 349–362 — L7: 130–138, 365–395 — L8: 78–88, 343–362, 446–452 — L9: 15, 163, 332, 471–478 — L10: 9, 143–170, 310–332 — achados: 6 — BLOCKED: 0
- Passada 3 — L1: 1–32, 90–139, 438 — L2: 236–250, 264–283, 394 — L3: 60–65, 78–88, 347–362, 469–478 — L4: 193–230, 285–306 — L5: 38–65, 92–139, 195–230, 287–299, 349–363, 399–436 — L6: 64, 180–189, 247, 312–332, 351–362 — L7: 365–395 — L8: 78–88, 242–248, 351–362 — L9: 163, 332 — L10: 9, 310–332 — achados: 2 — BLOCKED: 0
- Passada 4 — L1: 1–32, 90–139, 438 — L2: 236–250, 264–283 — L3: 78–88, 101–108, 347–362, 469–478 — L4: 193–230, 285–306 — L5: 38–65, 92–139, 195–230, 287–299, 351–363, 399–436 — L6: 180–189, 312–332, 349–362, 446–452 — L7: 365–395 — L8: 83, 101–108, 242–248, 351–362 — L9: 163, 174, 332 — L10: 9, 143–170, 310–332 — achados: 1 — BLOCKED: 0
- Passada 5 — todas as 10 lentes, linhas 1–484 — achados: 0 — BLOCKED: 0
- Passada 6 — todas as 10 lentes, linhas 1–484 — achados: 0 — BLOCKED: 0

## Resíduos

Nenhum achado aberto. Nenhum BLOCKED. §14 permanece com 6 decisões legítimas de produto/owner (não são erros auditáveis); nenhuma contradiz o corpo do plano após as correções.

## Veredito

**ZERO ERROS** — R8 satisfeito: (a) Passadas 5 e 6 completas com 0 achados; (b) 0 BLOCKED; (c) 10/10 lentes cobertas em todas as passadas; (d) ERR-001..ERR-017 verificados em passada posterior. Teto de 8 passadas não atingido (6 usadas).
