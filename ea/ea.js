#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { validate } = require('./lib/validate');
const agentFactory = require('./lib/agents');

const ROOT = __dirname;
const BOARD = path.join(ROOT, 'board.json');
const GOALS = path.join(ROOT, 'goals');
const MEMORY = path.join(ROOT, 'memory');
const STATUS = path.join(ROOT, 'EA-STATUS.md');
const SCHEMAS = path.join(ROOT, 'schemas');

const STATES = ['ideia', 'backlog', 'ready', 'running', 'review', 'blocked', 'merged', 'arquivado'];
const TRANSITIONS = {
  ideia: ['backlog', 'arquivado'],
  backlog: ['ready', 'arquivado'],
  ready: ['running', 'backlog', 'arquivado'],
  running: ['review', 'blocked', 'ready'],
  review: ['merged', 'blocked', 'running'],
  blocked: ['ready', 'arquivado'],
  merged: [],
  arquivado: []
};
const PATCHABLE = new Set(['owner', 'branch', 'worktree', 'dependencies', 'evidence_ids', 'verification', 'handoff', 'heartbeat', 'blocked_by', 'reason', 'title']);

function sha256(v) {
  return crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');
}
function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}
function writeJson(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, p);
}
function out(o) { process.stdout.write(JSON.stringify(o, null, 2) + '\n'); }
function die(reason, code = 1) { out({ ok: false, reason }); process.exit(code); }
function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      const value = next !== undefined && !next.startsWith('--') ? (i++, next) : true;
      if (key in a) a[key] = Array.isArray(a[key]) ? [...a[key], value] : [a[key], value];
      else a[key] = value;
    } else {
      a._.push(token);
    }
  }
  return a;
}
function withLock(goal, fn) {
  const lock = path.join(GOALS, goal, '.lock');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const sab = new SharedArrayBuffer(4);
  const ia = new Int32Array(sab);
  const deadline = Date.now() + 5000;
  let fd;
  while (Date.now() < deadline) {
    try { fd = fs.openSync(lock, 'wx'); break; } catch { Atomics.wait(ia, 0, 0, 10); }
  }
  if (fd === undefined) throw new Error('lock_timeout: ' + goal);
  try { return fn(); } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}
function board() { return readJson(BOARD) || { version: 1, goals: {} }; }
function saveBoard(b) { writeJson(BOARD, b); }
function goalDir(g) { return path.join(GOALS, g); }
function cardPath(g, c) { return path.join(goalDir(g), 'cards', c, 'card.json'); }
function cachePath(g, c) { return path.join(goalDir(g), 'cards', c, 'verify-cache.json'); }
function memPath(g) { return path.join(MEMORY, g + '.jsonl'); }
function requireGoal(a) {
  const b = board();
  const g = b.goals[a.goal];
  if (!g) die('goal_inexistente: ' + a.goal);
  return { b, g };
}
function appendEventRaw(goal, type, payload) {
  const p = memPath(goal);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  let prev = '0'.repeat(64), seq = 0;
  if (fs.existsSync(p)) {
    const lines = fs.readFileSync(p, 'utf8').split('\n').filter(Boolean);
    if (lines.length) {
      const last = JSON.parse(lines[lines.length - 1]);
      prev = last.hash; seq = last.seq + 1;
    }
  }
  const ev = { seq, ts: Date.now(), type, prev_hash: prev, payload };
  ev.hash = sha256({ seq: ev.seq, ts: ev.ts, type, prev_hash: prev, payload });
  fs.appendFileSync(p, JSON.stringify(ev) + '\n', 'utf8');
  return ev;
}
function appendEvent(goal, type, payload) {
  return withLock(goal, () => appendEventRaw(goal, type, payload));
}
function verifyChain(goal) {
  const p = memPath(goal);
  if (!fs.existsSync(p)) return { ok: true, count: 0, last_hash: '0'.repeat(64), broken: [] };
  const lines = fs.readFileSync(p, 'utf8').split('\n').filter(Boolean);
  let prev = '0'.repeat(64);
  const broken = [];
  lines.forEach((line, i) => {
    let ev;
    try { ev = JSON.parse(line); } catch { broken.push({ line: i + 1, reason: 'json_invalido' }); return; }
    const expected = sha256({ seq: ev.seq, ts: ev.ts, type: ev.type, prev_hash: ev.prev_hash, payload: ev.payload });
    if (ev.hash !== expected) broken.push({ line: i + 1, reason: 'hash_divergente' });
    if (ev.prev_hash !== prev) broken.push({ line: i + 1, reason: 'cadeia_quebrada' });
    prev = ev.hash;
  });
  return { ok: broken.length === 0, count: lines.length, last_hash: prev, broken };
}
function gateCheck(goal, b, g, card, cp) {
  const reasons = [];
  const v = card.verification || {};
  if (!v.deterministic || v.deterministic.ok !== true) reasons.push('juiz_deterministico: ausente ou ok != true');
  if (!v.santa_a || v.santa_a.verdict !== 'PASS') reasons.push('santa_a: ausente ou verdict != PASS');
  if (!v.santa_b || v.santa_b.verdict !== 'PASS') reasons.push('santa_b: ausente ou verdict != PASS');
  if (v.santa_a && v.santa_b && v.santa_a.reviewer_id === v.santa_b.reviewer_id) {
    reasons.push('revisores: mesma identidade (violação de independência)');
  }
  if (!g.human_gate || g.human_gate.status !== 'APPROVED') reasons.push('gate_humano: ausente ou nao APPROVED');
  const acc = readJson(path.join(goalDir(goal), 'acceptance.json'));
  if (!acc || acc.sha256 !== g.acceptance_sha256) reasons.push('acceptance: hash divergente do registrado em ready');
  for (const key of ['santa_a', 'santa_b']) {
    const r = v[key];
    if (r && r.checks && r.checks.some((c) => c.result === 'FAIL')) reasons.push(key + ': contem check FAIL');
  }
  if (!card.handoff || !fs.existsSync(path.resolve(ROOT, card.handoff))) {
    reasons.push('handoff: arquivo nao encontrado (' + card.handoff + ')');
  }
  return { ok: reasons.length === 0, reasons, card: cp };
}
function loadSchema(name) { return readJson(path.join(SCHEMAS, name)); }
function validateWith(value, schemaName) {
  const schema = loadSchema(schemaName);
  if (!schema) die('schema_inexistente: ' + schemaName);
  return validate(value, schema);
}
function patchCardRaw(goal, card, expected, patch) {
  const cp = cardPath(goal, card);
  const c = readJson(cp);
  if (!c) return { ok: false, reason: 'card_inexistente' };
  if (c.revision !== Number(expected)) return { ok: false, reason: 'stale_revision', current: c.revision };
  const bad = Object.keys(patch).filter((k) => !PATCHABLE.has(k));
  if (bad.length) return { ok: false, reason: 'campo_nao_patchavel', fields: bad };
  Object.assign(c, patch);
  c.revision++;
  writeJson(cp, c);
  appendEventRaw(goal, 'card_patch', { id: card, fields: Object.keys(patch), revision: c.revision });
  return { ok: true, revision: c.revision };
}
function patchCard(goal, card, expected, patch) {
  return withLock(goal, () => patchCardRaw(goal, card, expected, patch));
}
function moveCardRaw(goal, card, to, expected, evidence) {
  const b = board(), g = b.goals[goal];
  const cp = cardPath(goal, card);
  const c = readJson(cp);
  if (!c) return { ok: false, reason: 'card_inexistente' };
  if (c.revision !== Number(expected)) return { ok: false, reason: 'stale_revision', current: c.revision };
  const allowed = TRANSITIONS[c.state] || [];
  if (!allowed.includes(to)) return { ok: false, reason: 'transicao_invalida', from: c.state, to, allowed };
  if (to === 'merged') {
    const gate = gateCheck(goal, b, g, c, cp);
    if (!gate.ok) return { ok: false, reason: 'gate_bloqueado', gate };
  }
  c.state = to;
  c.revision++;
  c.heartbeat = Date.now();
  if (evidence && typeof evidence === 'string') c.evidence_ids.push(evidence);
  writeJson(cp, c);
  g.revision++;
  saveBoard(b);
  appendEventRaw(goal, 'card_moved', { id: card, from: null, to, revision: c.revision });
  return { ok: true, id: card, state: to, revision: c.revision };
}
function moveCard(goal, card, to, expected, evidence) {
  return withLock(goal, () => moveCardRaw(goal, card, to, expected, evidence));
}
function execOne(cmd) {
  return new Promise((resolve) => {
    const p = spawn(cmd, { shell: true, cwd: process.cwd(), windowsHide: true });
    let buf = '';
    p.stdout.on('data', (d) => { buf += d; });
    p.stderr.on('data', (d) => { buf += d; });
    p.on('error', (e) => resolve({ cmd, code: -1, tail: String(e.message) }));
    p.on('close', (code) => resolve({ cmd, code, tail: buf.slice(-1500) }));
  });
}
async function runPool(cmds, jobs) {
  const results = new Array(cmds.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < cmds.length) {
      const i = cursor++;
      results[i] = await execOne(cmds[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, cmds.length) }, worker));
  return results;
}
function generateStatus(goal, b, g) {
  const lines = [
    '# EA-STATUS — ' + g.title,
    '',
    '- goal: `' + goal + '`',
    '- revisão do goal: ' + g.revision,
    '- acceptance_sha256: `' + g.acceptance_sha256 + '`',
    '- gate humano: ' + (g.human_gate ? g.human_gate.status + ' (' + g.human_gate.by + ', ' + new Date(g.human_gate.ts).toISOString() + ')' : 'PENDENTE'),
    '- despacho: ' + (g.paused ? 'PAUSADO' : 'ATIVO'),
    '- cadeia de eventos: ' + JSON.stringify(verifyChain(goal)),
    '',
    '| Card | Estado | Rev | Dono | Bloqueio | Gates |',
    '|---|---|---:|---|---|---|'
  ];
  for (const [id, rel] of Object.entries(g.cards || {})) {
    const card = readJson(path.resolve(ROOT, rel));
    if (!card) { lines.push('| ' + id + ' | ERRO | - | - | arquivo ausente | - |'); continue; }
    const v = card.verification || {};
    const gates = ['J:' + (v.deterministic && v.deterministic.ok ? 'PASS' : '---'), 'A:' + (v.santa_a ? v.santa_a.verdict : '---'), 'B:' + (v.santa_b ? v.santa_b.verdict : '---')].join(' ');
    lines.push('| ' + card.id + ' | ' + card.state + ' | ' + card.revision + ' | ' + card.owner + ' | ' + (card.blocked_by || '-') + ' | ' + gates + ' |');
  }
  fs.writeFileSync(STATUS, lines.join('\n') + '\n', 'utf8');
  return STATUS;
}
function validateEnvelope(text) {
  let e;
  try { e = JSON.parse(text); } catch { return { ok: false, errors: ['envelope nao e JSON valido'] }; }
  const errors = [];
  if (e.v !== 1) errors.push('v deve ser 1');
  if (typeof e.goal !== 'string' || !e.goal) errors.push('goal obrigatorio');
  if (typeof e.card !== 'string' || !e.card) errors.push('card obrigatorio');
  if (typeof e.thread !== 'string' || !e.thread.startsWith('ea/' + (e.goal || '') + '/')) errors.push('thread deve comecar com ea/<goal>/');
  if (!['question', 'info', 'reply', 'halt'].includes(e.type)) errors.push('type invalido');
  if (typeof e.corr_id !== 'string' || !e.corr_id) errors.push('corr_id obrigatorio');
  if (!e.ref || typeof e.ref.evidence_id !== 'string') errors.push('ref.evidence_id obrigatorio');
  if (typeof e.body !== 'string') errors.push('body deve ser string');
  return { ok: errors.length === 0, errors };
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const a = parseArgs(rest);
  const sub = a._[0] || '';

  switch (cmd) {
    case 'init': {
      if (!a.goal) die('--goal obrigatorio');
      const b = board();
      if (b.goals[a.goal]) die('goal_ja_existe');
      const src = a.acceptance ? (readJson(path.resolve(a.acceptance)) || {}) : {};
      const base = { criteria: src.criteria || [], boundaries: src.boundaries || [], revision: 1 };
      const errs = validateWith(base, 'acceptance.schema.json').filter((e) => !e.includes('sha256'));
      if (errs.length) die('acceptance_invalida: ' + errs.join('; '));
      const acc = Object.assign({}, base, { sha256: sha256(base) });
      writeJson(path.join(goalDir(a.goal), 'acceptance.json'), acc);
      b.goals[a.goal] = {
        id: a.goal, title: a.title || a.goal, revision: 1, created_at: Date.now(),
        acceptance_sha256: acc.sha256, human_gate: null, paused: false, cards: {}
      };
      saveBoard(b);
      appendEvent(a.goal, 'goal_init', { title: b.goals[a.goal].title, acceptance_sha256: acc.sha256 });
      out({ ok: true, goal: a.goal, acceptance_sha256: acc.sha256 });
      break;
    }

    case 'card': {
      if (sub === 'add') {
        if (!a.goal || !a.file) die('--goal e --file obrigatorios');
        requireGoal(a);
        const src = readJson(path.resolve(a.file));
        if (!src) die('card_json_invalido');
        const card = Object.assign({}, src, {
          revision: 1, state: src.state || 'backlog', evidence_ids: src.evidence_ids || [],
          boundaries: src.boundaries || [], dependencies: src.dependencies || [],
          verification: src.verification || { deterministic: null, santa_a: null, santa_b: null, human: null },
          heartbeat: Date.now()
        });
        const errs = validateWith(card, 'card.schema.json');
        if (errs.length) die('card_invalido: ' + errs.join('; '));
        withLock(a.goal, () => {
          const b = board(), g = b.goals[a.goal];
          if (g.cards[card.id]) die('card_ja_existe: ' + card.id);
          writeJson(cardPath(a.goal, card.id), card);
          g.cards[card.id] = path.relative(ROOT, cardPath(a.goal, card.id)).split(path.sep).join('/');
          saveBoard(b);
          appendEventRaw(a.goal, 'card_add', { id: card.id, state: card.state });
        });
        out({ ok: true, id: card.id, revision: 1, state: card.state });
      } else if (sub === 'get') {
        requireGoal(a);
        const card = readJson(cardPath(a.goal, a.card));
        if (!card) die('card_inexistente: ' + a.card);
        out({ ok: true, card });
      } else if (sub === 'patch') {
        if (!a.expected || (!a.set && !a.setfile)) die('--expected e --set ou --setfile obrigatorios');
        requireGoal(a);
        const raw = a.setfile ? fs.readFileSync(path.resolve(a.setfile), 'utf8') : (typeof a.set === 'string' ? a.set : JSON.stringify(a.set));
        out(patchCard(a.goal, a.card, a.expected, JSON.parse(raw)));
      } else if (sub === 'move') {
        if (!a.to || !a.expected) die('--to e --expected obrigatorios');
        if (!STATES.includes(a.to)) die('estado_invalido: ' + a.to);
        requireGoal(a);
        out(moveCard(a.goal, a.card, a.to, a.expected, a.evidence));
      } else {
        die('card: subcomando desconhecido ' + sub);
      }
      break;
    }

    case 'batch': {
      // Uma trava, um processo, N operações — evita spawn por mutação.
      if (!a.goal || !a.file) die('--goal e --file obrigatorios');
      const ops = readJson(path.resolve(a.file));
      if (!Array.isArray(ops)) die('batch deve ser um array de operacoes');
      requireGoal(a);
      const results = withLock(a.goal, () => ops.map((op, i) => {
        try {
          if (op.op === 'patch') return { index: i, ...patchCardRaw(a.goal, op.card, op.expected, op.set) };
          if (op.op === 'move') return { index: i, ...moveCardRaw(a.goal, op.card, op.to, op.expected, op.evidence) };
          if (op.op === 'event') return { index: i, ok: true, event: appendEventRaw(a.goal, op.type, op.payload || {}) };
          return { index: i, ok: false, reason: 'operacao_desconhecida', op: op.op };
        } catch (e) {
          return { index: i, ok: false, reason: e.message };
        }
      }));
      out({ ok: results.every((r) => r.ok), results });
      break;
    }

    case 'wave': {
      // Perfil pipeline: move N cards de uma vez, numa unica trava.
      if (!a.goal) die('--goal obrigatorio');
      const size = Number(a.size || 15);
      const from = a.from || 'ready';
      const to = a.to || 'running';
      requireGoal(a);
      const dispatched = withLock(a.goal, () => {
        const b = board(), g = b.goals[a.goal];
        if (g.paused) return [];
        const chosen = Object.keys(g.cards || {})
          .filter((id) => (readJson(path.resolve(ROOT, g.cards[id])) || {}).state === from)
          .sort()
          .slice(0, size);
        for (const id of chosen) {
          const cp = path.resolve(ROOT, g.cards[id]);
          const c = readJson(cp);
          const r = moveCardRaw(a.goal, id, to, c.revision);
          if (!r.ok) throw new Error('wave_falhou: ' + id + ' ' + r.reason);
        }
        if (chosen.length) appendEventRaw(a.goal, 'wave_dispatch', { from, to, cards: chosen });
        return chosen;
      });
      out({ ok: true, profile: 'wave', dispatched, size });
      break;
    }

    case 'gate': {
      if (sub !== 'check') die('use: gate check --goal <id> --card <id>');
      const { b, g } = requireGoal(a);
      const cp = cardPath(a.goal, a.card);
      const card = readJson(cp);
      if (!card) die('card_inexistente');
      out(gateCheck(a.goal, b, g, card, cp));
      break;
    }

    case 'human': {
      if (sub !== 'approve') die('use: human approve --goal <id> --by <nome> [--scope merge,publish]');
      if (!a.by) die('--by obrigatorio');
      requireGoal(a);
      withLock(a.goal, () => {
        const b = board(), g = b.goals[a.goal];
        g.human_gate = { status: 'APPROVED', by: a.by, ts: Date.now(), scope: a.scope || 'merge,publish' };
        g.revision++;
        saveBoard(b);
        appendEventRaw(a.goal, 'human_gate', { by: a.by, scope: g.human_gate.scope });
        out({ ok: true, human_gate: g.human_gate });
      });
      break;
    }

    case 'pause': {
      requireGoal(a);
      withLock(a.goal, () => {
        const b = board(), g = b.goals[a.goal];
        g.paused = a.value === 'true';
        g.revision++;
        saveBoard(b);
        appendEventRaw(a.goal, 'dispatch', { paused: g.paused });
        out({ ok: true, paused: g.paused });
      });
      break;
    }

    case 'event': {
      if (sub !== 'append') die('use: event append --goal <id> --type <tipo> --payload <json>');
      if (!a.type) die('--type obrigatorio');
      requireGoal(a);
      const ev = appendEvent(a.goal, a.type, a.payload ? JSON.parse(a.payload) : {});
      out({ ok: true, event: ev });
      break;
    }

    case 'verify': {
      requireGoal(a);
      if (sub === 'wave') {
        // Verifica varios cards num unico processo — sem subagente por card.
        if (!a.file) die('use: verify wave --goal <id> --file plano.json [--jobs N]');
        const plan = readJson(path.resolve(a.file));
        if (!Array.isArray(plan) || !plan.length) die('plano_verificacao_vazio');
        const jobs = Number(a.jobs || 8);
        const flat = [];
        plan.forEach((item, ci) => (item.commands || []).forEach((cmd) => flat.push({ ci, cmd })));
        const started = Date.now();
        const raw = await runPool(flat.map((x) => x.cmd), jobs);
        const grouped = plan.map(() => ({ results: [], ok: true }));
        raw.forEach((r, i) => {
          const gi = flat[i].ci;
          grouped[gi].results.push(r);
          if (r.code !== 0) grouped[gi].ok = false;
        });
        const patched = withLock(a.goal, () => plan.map((item, i) => patchCardRaw(a.goal, item.card, item.expected, {
          verification: {
            deterministic: { ok: grouped[i].ok, commands: item.commands, artifact: item.artifact || null, evidence_id: 'ev_wave_' + item.card },
            santa_a: null, santa_b: null, human: null
          }
        })));
        appendEvent(a.goal, 'verify_wave', { cards: plan.map((x) => x.card), ok: grouped.map((g) => g.ok) });
        out({
          ok: patched.every((p) => p.ok) && grouped.every((g) => g.ok),
          profile: 'wave', duration_ms: Date.now() - started,
          cards: plan.map((item, i) => ({ card: item.card, ok: grouped[i].ok, patch: patched[i] })),
          results: grouped
        });
      } else if (sub === 'run') {
        // Checks independentes em paralelo; cache por hash do artifact.
        const cmds = Array.isArray(a.cmd) ? a.cmd : (a.cmd ? [a.cmd] : []);
        if (!cmds.length) die('use: verify run --goal <id> --card <id> --cmd "..." [--cmd "..."] [--jobs N] [--artifact <sha>] [--patch]');
        const jobs = Number(a.jobs || 8);
        const artifact = typeof a.artifact === 'string' ? a.artifact : null;
        const cp = cachePath(a.goal, a.card);
        const cached = artifact ? readJson(cp) : null;
        if (cached && cached.artifact === artifact && cached.ok === true && !a.nocache) {
          out({ ok: true, cached: true, artifact, at: cached.at, results: cached.results });
          break;
        }
        const started = Date.now();
        const results = await runPool(cmds, jobs);
        const ok = results.every((r) => r.code === 0);
        const record = { ok, artifact, at: Date.now(), duration_ms: Date.now() - started, results };
        if (artifact) writeJson(cp, record);
        if (a.patch && a.expected) {
          const patched = patchCard(a.goal, a.card, a.expected, {
            verification: {
              deterministic: {
                ok, commands: cmds, duration_ms: record.duration_ms,
                artifact, evidence_id: 'ev_verify_' + (artifact || Date.now())
              },
              santa_a: null, santa_b: null, human: null
            }
          });
          record.patch = patched;
        }
        out({ ok, cached: false, ...record });
      } else {
        const chain = verifyChain(a.goal);
        const b = board(), g = b.goals[a.goal];
        const checks = [];
        for (const id of Object.keys(g.cards || {})) {
          const cp = cardPath(a.goal, id);
          const card = readJson(cp);
          checks.push({ id, exists: !!card, gate: card ? gateCheck(a.goal, b, g, card, cp) : null });
        }
        out({ ok: chain.ok && checks.every((c) => c.exists), chain, checks });
      }
      break;
    }

    case 'snapshot': {
      requireGoal(a);
      const chain = verifyChain(a.goal);
      const { g } = requireGoal(a);
      out({ ok: chain.ok, goal: a.goal, chain, board_revision: g.revision, human_gate: g.human_gate, cards: Object.keys(g.cards || {}) });
      break;
    }

    case 'status': {
      requireGoal(a);
      const b = board();
      out({ ok: true, path: generateStatus(a.goal, b, b.goals[a.goal]) });
      break;
    }

    case 'manifest': {
      if (sub !== 'validate') die('use: manifest validate --file <arquivo>');
      const m = readJson(path.resolve(a.file));
      if (!m) die('manifest_json_invalido');
      const errs = validateWith(m, 'manifest.schema.json');
      if (errs.length) die('manifest_invalido: ' + errs.join('; '));
      if (m.roster.length > m.limits.max_agents) die('roster_excede_limite');
      out({ ok: true, agents: m.roster.length, limits: m.limits });
      break;
    }

    case 'envelope': {
      if (sub !== 'validate') die('use: envelope validate --text <json>');
      out(validateEnvelope(a.text === true ? '' : a.text));
      break;
    }

    case 'agent': {
      if (sub === 'list') {
        out({ ok: true, roles: agentFactory.list(a.out, a.registry) });
      } else if (sub === 'registry') {
        out({ ok: true, roles: agentFactory.loadCatalog().map((r) => ({ id: r.id, mode: r.mode, mandatory: !!r.mandatory, triggers: r.triggers || [], custom: !!r.custom })) });
      } else if (sub === 'scaffold') {
        if (!a.role) die('--role obrigatorio');
        out(agentFactory.scaffold(a.out, a.role, !!a.force));
      } else if (sub === 'create') {
        if (!a.spec) die('--spec obrigatorio');
        const spec = readJson(path.resolve(a.spec));
        if (!spec) die('spec_json_invalido');
        out(agentFactory.create(a.out, spec, a.registry));
      } else if (sub === 'validate') {
        if (a.file) {
          const id = path.basename(a.file).replace(/\.md$/, '');
          const parsed = agentFactory.parse(fs.readFileSync(path.resolve(a.file), 'utf8'));
          const errors = agentFactory.validate(id, parsed);
          out({ ok: errors.length === 0, id, errors });
        } else {
          out(agentFactory.validateAll(a.out));
        }
      } else if (sub === 'plan') {
        out(agentFactory.plan(typeof a.triggers === 'string' ? a.triggers.split(',') : a.triggers));
      } else {
        die('agent: use list|registry|scaffold|create|validate|plan');
      }
      break;
    }

    case 'selftest': {
      out({ ok: true, node: process.version, cli: path.basename(__filename), schemas: fs.readdirSync(SCHEMAS), parallel: true });
      break;
    }

    case 'doctor': {
      // Saude do goal: checagens independentes em paralelo, sem alterar gates/cache/validacoes.
      if (!a.goal) die('--goal obrigatorio');
      // goal e interpolado em comandos shell:true; restringe a caractere seguro.
      if (!/^[A-Za-z0-9._-]+$/.test(a.goal)) die('goal_invalido: formato nao permitido');
      requireGoal(a);
      const goal = a.goal;
      const jobs = Number(a.jobs || 4);
      const started = Date.now();
      const specs = [
        { name: 'npm test', cmd: 'npm test' },
        { name: 'agent validate --all', cmd: 'node ea.js agent validate --all' },
        { name: 'manifest validate', cmd: 'node ea.js manifest validate --file manifest.json' },
        { name: 'snapshot', cmd: 'node ea.js snapshot --goal "' + goal + '"' },
        { name: 'verify', cmd: 'node ea.js verify --goal "' + goal + '"' }
      ];
      const raw = await runPool(specs.map((s) => s.cmd), jobs);
      const checks = raw.map((r, i) => ({ name: specs[i].name, code: r.code, tail: r.tail }));
      out({
        ok: checks.every((c) => c.code === 0),
        goal,
        at: Date.now(),
        checks,
        duration_ms: Date.now() - started
      });
      break;
    }

    default:
      die('comando_desconhecido: ' + cmd);
  }
}

main().catch((e) => die(e && e.message ? e.message : String(e)));
