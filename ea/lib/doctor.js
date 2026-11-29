'use strict';

// Coletor de saúde reutilizável do EA.
// Roda, em paralelo e com pool limitado, as verificações canônicas do goal.
// Sem dependências externas: apenas `node:path` e `node:child_process`.

const path = require('node:path');
const { spawn } = require('node:child_process');

// lib/ está um nível abaixo da raiz onde vive ea.js.
const DEFAULT_CWD = path.dirname(__dirname);
const TAIL_CHARS = 1500;
const GOAL_RE = /^[A-Za-z0-9._-]+$/;

// goal é interpolado em comandos com shell:true: aceitar somente caracteres
// seguros e rejeitar qualquer coisa que possa quebrar a linha de comando.
function validateGoal(goal) {
  const g = String(goal == null ? '' : goal);
  if (!GOAL_RE.test(g)) {
    throw new Error('doctor: goal inválido (permitido /^[A-Za-z0-9._-]+$/): ' + JSON.stringify(g));
  }
  return g;
}

// Normaliza uma entrada de `opts.commands`. Aceita strings (name === cmd),
// objetos {cmd} (name assume cmd) e objetos {name, cmd} (name explícito).
function normalizeCommand(item) {
  if (typeof item === 'string') return { name: item, cmd: item };
  const o = item || {};
  const cmd = o.cmd != null ? String(o.cmd) : (o.name != null ? String(o.name) : '');
  const name = o.name != null ? String(o.name) : cmd;
  return { name, cmd };
}

// Catálogo fixo de checagens. `name` é estável; `cmd` é o comando executado.
// Quando `commands` é fornecido, ele substitui o catálogo (testabilidade).
function buildChecks(goal, commands) {
  if (commands != null) {
    const list = Array.isArray(commands) ? commands : [commands];
    return list.map(normalizeCommand);
  }
  const g = validateGoal(goal);
  return [
    { name: 'npm test', cmd: 'npm test' },
    { name: 'npm run selftest', cmd: 'npm run selftest' },
    { name: 'agent validate --all', cmd: 'node ea.js agent validate --all' },
    { name: 'manifest validate', cmd: 'node ea.js manifest validate --file manifest.json' },
    { name: 'snapshot', cmd: 'node ea.js snapshot --goal "' + g + '"' },
    { name: 'verify', cmd: 'node ea.js verify --goal "' + g + '"' }
  ];
}

function runOne(item, cwd) {
  return new Promise((resolve) => {
    let p;
    try {
      p = spawn(item.cmd, { shell: true, cwd, windowsHide: true });
    } catch (e) {
      resolve({ name: item.name, code: -1, tail: String(e && e.message ? e.message : e) });
      return;
    }
    let buf = '';
    let settled = false;
    const finish = (code, tail) => {
      if (settled) return;
      settled = true;
      resolve({ name: item.name, code, tail });
    };
    if (p.stdout && typeof p.stdout.on === 'function') p.stdout.on('data', (d) => { buf += d; });
    if (p.stderr && typeof p.stderr.on === 'function') p.stderr.on('data', (d) => { buf += d; });
    p.on('error', (e) => finish(-1, String(e && e.message ? e.message : e)));
    p.on('close', (code) => finish(typeof code === 'number' ? code : -1, buf.slice(-TAIL_CHARS)));
  });
}

async function runPool(items, jobs, cwd) {
  const results = new Array(items.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await runOne(items[i], cwd);
    }
  };
  const limit = Math.max(1, Math.min(jobs, items.length));
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

/**
 * Executa as verificações canônicas em paralelo e devolve o agregado.
 * @param {string} goal identificador do goal (apenas /^[A-Za-z0-9._-]+$/)
 * @param {{jobs?: number, cwd?: string, commands?: Array<{name?: string, cmd: string}|string>}} [opts]
 *   `jobs` limita o pool (padrão 4), `cwd` sobrescreve o diretório de execução e
 *   `commands` substitui o catálogo padrão (injecção para testes).
 * @returns {Promise<{ok: boolean, goal: string, at: number, checks: Array<{name: string, code: number, tail: string}>, duration_ms: number}>}
 * @throws {Error} se `goal` contiver caracteres fora de /^[A-Za-z0-9._-]+$/.
 */
async function health(goal, opts) {
  const o = opts || {};
  const started = Date.now();
  const g = validateGoal(goal);
  const cwd = o.cwd || DEFAULT_CWD;
  const rawJobs = Number(o.jobs);
  const jobs = Number.isFinite(rawJobs) && rawJobs > 0 ? Math.floor(rawJobs) : 4;
  const checks = await runPool(buildChecks(g, o.commands), jobs, cwd);
  const ok = checks.every((c) => c.code === 0);
  return {
    ok,
    goal: g,
    at: Date.now(),
    checks,
    duration_ms: Date.now() - started
  };
}

module.exports = { health, buildChecks, DEFAULT_CWD };
