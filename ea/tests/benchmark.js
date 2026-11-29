'use strict';
// Benchmark numerico do EA: batch vs spawn por mutacao, serial vs paralelo.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'ea.js');
const goal = 'bench-' + crypto.randomBytes(3).toString('hex');
const card = 'card-bench';
const now = Date.now();

function run(args) {
  const t = process.hrtime.bigint();
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', cwd: ROOT });
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  let out = {};
  try { out = JSON.parse(r.stdout); } catch { /* noop */ }
  return { ms, out, code: r.status };
}
function write(p, o) { fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n'); }

const acc = path.join(ROOT, 'tests', 'bench-acc.json');
const cardIn = path.join(ROOT, 'tests', 'bench-card.json');
write(acc, { criteria: ['benchmark'], boundaries: [] });
write(cardIn, {
  id: card, goal_id: goal, title: 'Bench', kind: 'task', state: 'running',
  owner: 'ea-builder', acceptance: ['benchmark'], boundaries: [],
  merge_gate: 'n/a', handoff: 'README.md'
});

run(['init', '--goal', goal, '--title', 'Bench', '--acceptance', path.relative(ROOT, acc)]);
run(['card', 'add', '--goal', goal, '--file', path.relative(ROOT, cardIn)]);

// A) 10 mutacoes: um processo por chamada vs um unico batch.
const N = 10;
let rev = 1;
const tIndividual = process.hrtime.bigint();
for (let i = 0; i < N; i++) {
  const setFile = path.join(ROOT, 'tests', 'bench-set.json');
  write(setFile, { heartbeat: now + i });
  const r = run(['card', 'patch', '--goal', goal, '--card', card, '--expected', String(rev), '--setfile', path.relative(ROOT, setFile)]);
  if (r.out.ok) rev = r.out.revision;
}
const individualMs = Number(process.hrtime.bigint() - tIndividual) / 1e6;

const ops = [];
for (let i = 0; i < N; i++) ops.push({ op: 'patch', card, expected: rev + i, set: { heartbeat: now + 100 + i } });
const opsFile = path.join(ROOT, 'tests', 'bench-ops.json');
write(opsFile, ops);
const batched = run(['batch', '--goal', goal, '--file', path.relative(ROOT, opsFile)]);

// B) 4 checks de 200 ms: serial vs 4 vias.
const cmds = ['a', 'b', 'c', 'd'].map(() => ['--cmd', 'node tests/slow-check.js']).flat();
const serial = run(['verify', 'run', '--goal', goal, '--card', card, '--jobs', '1', '--nocache', ...cmds]);
const parallel = run(['verify', 'run', '--goal', goal, '--card', card, '--jobs', '4', '--nocache', ...cmds]);

// C) duracao real do goal EA pela cadeia de eventos.
const mem = path.join(ROOT, 'memory', 'ea-melhoria-20261129.jsonl');
let first = null, last = null;
if (fs.existsSync(mem)) {
  const lines = fs.readFileSync(mem, 'utf8').split('\n').filter(Boolean).map(JSON.parse);
  first = lines[0];
  last = lines[lines.length - 1];
}

const result = {
  goal_bench: goal,
  mutacoes: N,
  individual_ms: Math.round(individualMs),
  batch_ms: Math.round(batched.ms),
  batch_speedup: +(individualMs / Math.max(batched.ms, 0.01)).toFixed(2),
  checks_serial_ms: Math.round(serial.ms),
  checks_parallel_ms: Math.round(parallel.ms),
  checks_speedup: +(serial.ms / Math.max(parallel.ms, 0.01)).toFixed(2),
  ea_goal_inicio: first ? new Date(first.ts).toISOString() : null,
  ea_goal_fim: last ? new Date(last.ts).toISOString() : null,
  ea_goal_duracao_ms: first && last ? last.ts - first.ts : null,
  ea_goal_eventos: first && last ? last.seq + 1 : 0
};

for (const f of [acc, cardIn, setFileFallback(), opsFile]) { try { fs.rmSync(f, { force: true }); } catch { /* noop */ } }
function setFileFallback() { return path.join(ROOT, 'tests', 'bench-set.json'); }
fs.rmSync(path.join(ROOT, 'goals', goal), { recursive: true, force: true });
fs.rmSync(path.join(ROOT, 'memory', goal + '.jsonl'), { force: true });
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
