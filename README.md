# EA — Enterprise Agents

Esquadrão de agentes para OpenCode V2: quadro determinístico com CAS, cadeia SHA-256, juiz determinístico, verificação adversarial dupla (Santa) e gate humano antes de `merged`.

## Instalação

Copie este conteúdo para a raiz do seu projeto:

```
.opencode/ea/            -> .opencode/ea/
.opencode/agents/ea-*.md -> .opencode/agents/
.opencode/commands/EA.md -> .opencode/commands/EA.md
.opencode/commands/EA/   -> .opencode/commands/EA/
```

O comando `/EA` monta o organograma (5–15 agentes) e o `/EA/iniciar <goal>` executa E0–E8.

## Estrutura

- `ea/ea.js` — CLI do quadro: `init`, `card`, `batch`, `wave`, `verify`, `gate`, `human`, `agent`, `snapshot`, `status`, `doctor`.
- `ea/lib/` — validador, fábrica de agentes, módulos `doctor` e `report`.
- `ea/schemas/` — contratos F0 (card, acceptance, evidence, review, manifest, doctor).
- `ea/registry/roles.json` — catálogo de papéis da fábrica de agentes.
- `ea/rubric/default.json` — 8 critérios binários R01–R08.
- `ea/tests/` — 25 testes de aceite + benchmark de performance.
- `ea/README.md` — operação detalhada e comparativo de performance.
- `ea/plano.md` — plano original e decisões de projeto.

## Testes

```sh
cd .opencode/ea
npm test
node tests/benchmark.js
```

## Segurança

Nenhuma chave ou credencial é armazenada. Bus e memória compartilhada são MCPs externos; o estado canônico fica em arquivos locais com CAS. Gate humano é obrigatório para `merged` e `publish`.
