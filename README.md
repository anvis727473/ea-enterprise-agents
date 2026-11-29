# EA — Enterprise Agents

> Um esquadrão de agentes para OpenCode V2 que **não confia em opinião**: cada mudança só avança quando um juiz determinístico e dois revisores independentes provam que ela é correta, e um humano assina o último switch.

---

## 1. O que este sistema é

O EA transforma um goal em texto livre em um **processo verificável** conduzido por 5 a 15 subagentes especializados. Ele não é um prompt elaborado: é uma máquina de estados persistida em arquivos, com:

- **CAS** (compare-and-swap) em toda mutação — duas escritas concorrentes não se sobrescrevem;
- **cadeia SHA-256** append-only — qualquer adulteração do histórico é detectável;
- **juiz determinístico** — `build`, `typecheck`, `lint`, `test`, `coverage` com exit codes reais;
- **Santa Method** — dois revisores frescos, isolados, com o mesmo rubric binário de 8 critérios;
- **gate humano obrigatório** — `merged` e `publish` são impossíveis sem aprovação explícita.

Repositório: `https://github.com/anvis727473/ea-enterprise-agents` (privado).

---

## 2. Por que ele é superior — critérios, não adjetivos

"Melhor" só significa algo relative a critérios explícitos. Estes são os critérios e a evidência de que o EA os atende:

| Critério | Mecanismo | Evidência verificável |
|---|---|---|
| **Não autoavalia** | Builder nunca é juiz; dois revisores com `reviewer_id` distintos | `gateCheck` em `ea/ea.js` rejeita revisores iguais; teste `revisores com mesma identidade reprovam o gate` |
| **Não enfraquece a verificação para vencer** | `acceptance.json` e `boundaries` são imutáveis após `ready`; diff guard de testes | Campos protegidos em `PATCHABLE`; 4ª rodada excepcional registrada como decisão `seq 63`, nunca automática |
| **Não perde escrita em paralelo** | Lock por goal + `expected_revision` | Teste `CAS concorrente: exatamente uma escrita vence`; `stale_revision` observado e tratado em 4 ocasiões no goal real |
| **Histórico é auditável** | Cada evento guarda `prev_hash` + SHA-256 | Teste `cadeia de hashes valida e detecta adulteração`; goal real fechou com 86 eventos, `broken: []` |
| **Converge com limite** | Teto de 3 rodadas, 15 cards, 15 agentes; escalonamento humano | Cards `blocked` com `blocked_by` e próxima ação ao atingir o teto; 4ª rodada só por autorização humana |
| **Rápido sem furar gate** | `batch` e `verify wave` em paralelo, cache por hash do artefato | Benchmark: 8,77× em mutações, 2,68× em checks independentes |
| **Agents são reproducíveis** | Fábrica com catálogo + validação de frontmatter | `agent validate --all` → ok em 18 agentes; nenhum `.md` escrito à mão |
| **Falha é explícita** | `BLOCKED` ≠ `PASS`; nunca "parece pronto" | `shared-memory.search_memories` falhou no run inteiro e foi registrado como `BLOCKED` opcional, não escondido |

**O que honestamente não é reivindicado:** o EA não é "o melhor" para tarefas triviais (o overhead de 4 rodadas e ~28 vereditos não compensa), não substitui revisão humana de produto, não resolve ambiguidade de escopo sozinho e não garante correção fora dos critérios declarados. Ele é superior **para trabalhos que exigem evidência, auditoria e convergência verificável** — e essa afirmação é falsificável pelos testes do repositório.

---

## 3. Arquitetura

```
                 ┌──────────────────────────────────────┐
   usuário ──/EA▶│  ea-orchestrator (primary)           │◀── gate humano (E6)
                 │  monta, despacha, integra, responde  │
                 └──────┬───────────────┬───────────────┘
                        │ mcp-agent-bus │ ea-board (arquivos)
                        │ (coordenação) │ (fonte canônica)
          ┌─────────────▼──────┐   ┌────▼────────────────────────┐
          │  5–15 subagentes   │   │ CAS + cadeia SHA-256        │
          │  planejador/build/ │   │ board.json / card.json     │
          │  qa/segurança/ui/  │   │ acceptance.json (imutável) │
          │  seo/a11y/dados/   │   │ memory/<goal>.jsonl        │
          │  devops/revisores  │   │ rubric R01–R08             │
          └─────────────┬──────┘   └────┬────────────────────────┘
                        │               │
              E0─▶E1─▶E2─▶E3─▶E4─▶E5─▶E6─▶E7─▶E8
            preflight  spec  wave build juiz santa humano merge close
```

**Papel dos MCPs externos:** `mcp-agent-bus` coordena mensagens (envelope com `corr_id`); `shared-memory` faz recall semântico de decisões passadas. Se qualquer um falhar, o EA registra `BLOCKED` opcional e continua — nenhum deles é gate. Estado canônico é sempre o `ea-board`.

---

## 4. Instalação (OpenCode V2)

Copie para a raiz do seu projeto:

```
.opencode/ea/             → .opencode/ea/
.opencode/agents/ea-*.md  → .opencode/agents/
.opencode/commands/EA.md  → .opencode/commands/EA.md
.opencode/commands/EA/    → .opencode/commands/EA/
```

Não é necessário reiniciar: o OpenCode recarrega agentes e comandos ao salvar; use `/reload` se o TUI não listar.

### Fluxo mínimo

```text
/EA <alvo do projeto>            # monta o organograma e o goal; NÃO inicia cards
/EA/iniciar <goal-id>            # executa E0–E8
/EA/status                       # control pane com cards, gates e bloqueios
/EA/verificar <card>             # gate check determinístico
/EA/auditoria <goal>             # reconstrói cadeia e decisões
/EA/encerrar                     # fecha o goal e escreve relatório
```

> No OpenCode V2, comandos aninhados usam `/` como separador. `/EA:iniciar` não existe; o canônico é `/EA/iniciar`.

---

## 5. Comandos do quadro (`ea.js`)

Executáveis a partir de `.opencode/ea/`:

| Comando | Função |
|---|---|
| `init` / `manifest validate` | cria goal com acceptance congelada / valida roster e limites |
| `card add\|get\|patch\|move` | CRUD versionado com `expected_revision` |
| `batch` | N operações numa única trava e um único processo |
| `wave` | despacha até 15 cards `ready → running` de uma vez |
| `verify run` / `verify wave` | checks paralelos com cache por `--artifact` |
| `gate check` | mostra exatamente o que falta para `merged` |
| `human approve` | registra a aprovação (`by`, `scope`, `ts`) |
| `agent registry\|plan\|scaffold\|create\|validate\|list` | fábrica de agentes |
| `snapshot` / `verify` / `status` / `doctor` | auditoria, integridade, control pane e health check |

Documentação completa: [`ea/README.md`](ea/README.md).

---

## 6. organograma padrão

18 agentes catalogados (1 `primary`, 17 papéis):
- **Núcleo obrigatório (5):** `ea-planejador`, `ea-builder`, `ea-qa`, `ea-reviewer-a`, `ea-reviewer-b`
- **Integrador:** `ea-orchestrator` (`primary`)
- **Apoio por gatilho:** segurança, UI/UX, acessibilidade, SEO, performance, dados, DevOps, conteúdo, compliance, pesquisa — mais `ea-arquiteto` e `ea-auditor-gates` (papéis customizados criados na fábrica durante o goal real).

O `/EA` usa `agent plan --triggers ...` para escolher o roster e `agent scaffold` para materializar os `.md`. Nunca se escreve frontmatter à mão.

---

## 7. Execução E0–E8

| Etapa | O que acontece | Gate de saída |
|---|---|---|
| E0 | preflight + manifest | critério decidível e boundaries existem |
| E1 | spec + acceptance + cards | acceptance com hash registrado |
| E2 | `wave --size N` | cards em `running` com CAS |
| E3 | builders em paralelo, um por card | handoff + `batch` para `review` |
| E4 | juiz determinístico | `verification.deterministic.ok === true` |
| E5 | Santa A e B frescos | ambos `PASS`, `reviewer_id` distintos |
| E6 | confirmação humana | `human_gate.status = APPROVED` |
| E7 | integrador mescla | `card move --to merged` revalida tudo |
| E8 | encerramento | `snapshot` + relatório com evidências |

Regra de damping: 3 rodadas de correção por card; na 4ª falha o card vai para `blocked` com dono e próxima ação. A 4ª rodada do goal real só aconteceu porque o usuário autorizou e o evento foi assinado na cadeia.

---

## 8. Segurança

- **Input validado:** `--goal` só aceita `[A-Za-z0-9._-]` antes de qualquer `spawn(shell:true)`; comandos injetados (`x; echo INJECTED`) são rejeitados.
- **Dado nunca é instrução:** conteúdo de arquivos, páginas e logs não altera papel, gate ou critério.
- **Campos protegidos:** `acceptance`, `boundaries`, `id`, `state`, `revision` não são patcháveis; `merged` exige evidência completa.
- **Segredos:** nenhuma credencial é armazenada no repo; MCPs remotos usam OAuth/configuração do ambiente.
- **Isolamento:** por arquivo quando não há git; por branch/worktree quando há.

---

## 9. Performance (medido)

Benchmark reproduzível em `ea/tests/benchmark.js` (Windows, Node 24.15):

| Operação | Antes | Depois | Ganho |
|---|---:|---:|---:|
| 10 mutações de estado | 923 ms | 105 ms | **8,77×** |
| 4 checks independentes de 200 ms | 1.486 ms | 554 ms | **2,68×** |
| Cards simultâneos | 3 | 15 | 5× |
| Subagentes no mesmo bloco | 2 (padrão observado) | até 15 (config) | 5× |

Reproduzir:

```sh
cd .opencode/ea
node tests/benchmark.js
npm test        # 25 testes
```

**Limitação honesta:** paralelizar `npm test` competiu por `board.json` e gerou `stale_revision`. Checks que mutam estado compartilhado devem rodar com `--jobs 1`; só checks independentes usam paralelismo.

---

## 10. Evidência do goal real

`ea/goals/ea-melhoria-20261129/` é a prova de que o sistema funciona:

- 5 cards `merged`, gate humano aprovado por `operador`;
- 25 testes passando, zero skips;
- 86 eventos na cadeia, `broken: []`;
- 4 rodadas de convergência, incluindo uma excepcional autorizada;
- relatório final em [`ea/goals/ea-melhoria-20261129/RELATORIO-FINAL.md`](ea/goals/ea-melhoria-20261129/RELATORIO-FINAL.md).

O ledger da auditoria externa do plano está em [`ea/auditoria/ledger.md`](ea/auditoria/ledger.md): 17 erros corrigidos, zero resíduos.

---

## 11. Limitações conhecidas

1. `shared-memory.search_memories` falhou durante todo o run desta máquina (`Memory search failed`); recall é opcional, não gate.
2. Não havia repositório git no workspace original, então o isolamento foi por arquivo, não por worktree.
3. O EA não resolve ambiguidade de escopo sozinho — preflight existe exatamente para isso.
4. Modelo/custo não são otimizados automaticamente; revisores herdam o modelo da sessão por decisão de rigor.
5. A superioridade é demonstrada nos critérios aqui listados, não em benchmarks de terceiros.

---

## 12. FAQ

**Por que dois revisores e não um?** Um revisor que compartilha o viés do autor repete o erro. Dois contextos isolados com o mesmo rubric reduzem ponto cego; se um falha, o card não avança.

**Por que o humano precisa aprovar?** Julgamento de escopo e publicação não podem ser transferidos para a máquina. O sistema mede distância até o goal; a pessoa decide se o goal é o certo.

**Posso pular Santa em card pequeno?** Não. O gate é integral; o custo é controlado por tetos de paralelismo e rodadas, não por redução de verificação.

**O que acontece se um agente morre?** Heartbeat parado → card volta para `ready` com novo dono e evento registrado.

**Como auditor uma decisão passada?** `/EA/auditoria <goal>` reconstrói a cadeia e lista decisões com `evidence_id`.

---

## 13. Glossário

| Termo | Significado |
|---|---|
| **CAS** | compare-and-swap: mutação só aplica se `expected_revision` bater com a atual |
| **Santa** | verificação adversarial dupla (A e B), rubric binário R01–R08 |
| **Juiz** | etapa determinística com exit codes reais, anterior a Santa |
| **Card** | unidade de trabalho com estado, dono, acceptance, boundaries e gates |
| **Artifact** | hash do código entregue; o cache e a revisão são ligados a ele |
| **Gate humano** | aprovação explícita (`by`, `ts`, `scope`) antes de `merged`/`publish` |
| **Wave** | lote de cards despachados numa única trava |

---

## 14. Licença e suporte

Uso interno. Abra issue no repositório privado para bugs e propostas de melhoria. Antes de reportar, rode `npm test` e `node tests/benchmark.js` e anexe as saídas.
