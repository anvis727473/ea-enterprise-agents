'use strict';

// Fábrica determinística de agentes: catálogo -> frontmatter -> arquivo -> validação.
// Sem dependências externas: o subconjunto de YAML gerado é JSON-serializável.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const REGISTRY = path.join(ROOT, 'registry', 'roles.json');
const CUSTOM = path.join(ROOT, 'registry', 'custom.json');
const AGENTS_DIR = path.resolve(ROOT, '..', 'agents');
const ID_RE = /^[a-z][a-z0-9-]{1,63}$/;
const MODES = new Set(['primary', 'subagent', 'all']);
const EFFECTS = new Set(['allow', 'ask', 'deny']);

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
function writeJson(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}
function loadCatalog(registryPath) {
  const base = readJson(REGISTRY, { roles: [] });
  const custom = readJson(registryPath || CUSTOM, { roles: [] });
  return [...(base.roles || []), ...(custom.roles || [])];
}
function findRole(id) { return loadCatalog().find((r) => r.id === id) || null; }

function serialize(def) {
  const fm = {
    description: def.description,
    mode: def.mode || 'subagent',
    steps: def.steps || 16
  };
  if (def.permissions && def.permissions.length) fm.permissions = def.permissions;
  const lines = ['---'];
  for (const [key, value] of Object.entries(fm)) {
    lines.push(`${key}: ${JSON.stringify(value)}`);
  }
  lines.push('---', '', def.body || '', '');
  return lines.join('\n');
}

function parse(md) {
  const lines = md.split(/\r?\n/);
  if (lines[0] !== '---') return { frontmatter: {}, body: md };
  const end = lines.indexOf('---', 1);
  if (end < 0) return { frontmatter: {}, body: md };
  const frontmatter = {};
  let current = null;
  const block = lines.slice(1, end);
  block.forEach((line, index) => {
    if (/^\s+- /.test(line)) {
      if (!Array.isArray(current)) return;
      const item = {};
      for (const part of line.replace(/^\s+-\s*/, '').split(',')) {
        const j = part.indexOf(':');
        if (j < 0) continue;
        const k = part.slice(0, j).trim();
        const v = part.slice(j + 1).trim();
        try { item[k] = JSON.parse(v); } catch { item[k] = v; }
      }
      current.push(item);
      return;
    }
    if (/^\s+/.test(line) && Array.isArray(current) && current.length) {
      const j = line.indexOf(':');
      if (j >= 0) {
        const k = line.slice(0, j).trim();
        const v = line.slice(j + 1).trim();
        try { current[current.length - 1][k] = JSON.parse(v); } catch { current[current.length - 1][k] = v; }
      }
      return;
    }
    const i = line.indexOf(':');
    if (i < 0) return;
    const key = line.slice(0, i).trim();
    const raw = line.slice(i + 1).trim();
    if (raw === '' && (block[index + 1] || '').startsWith('  - ')) {
      current = [];
      frontmatter[key] = current;
      return;
    }
    current = null;
    try { frontmatter[key] = JSON.parse(raw); } catch { frontmatter[key] = raw; }
  });
  return { frontmatter, body: lines.slice(end + 1).join('\n').trim() };
}

function validate(id, parsed) {
  const errors = [];
  const fm = parsed.frontmatter;
  if (!ID_RE.test(id)) errors.push(`id invalido: ${id} (use ^[a-z][a-z0-9-]{1,63}$)`);
  if (fm.id && fm.id !== id) errors.push(`id do frontmatter (${fm.id}) diverge do arquivo (${id})`);
  if (typeof fm.description !== 'string' || fm.description.length < 8) errors.push('description ausente ou muito curta');
  if (!MODES.has(fm.mode)) errors.push(`mode invalido: ${fm.mode}`);
  if (fm.steps !== undefined && (!Number.isInteger(fm.steps) || fm.steps < 1 || fm.steps > 128)) {
    errors.push('steps deve ser inteiro entre 1 e 128');
  }
  const perms = fm.permissions;
  if (perms !== undefined) {
    if (!Array.isArray(perms)) errors.push('permissions deve ser array');
    else {
      perms.forEach((p, i) => {
        if (!p || typeof p !== 'object') { errors.push(`permissions[${i}] nao e objeto`); return; }
        if (!p.action || !p.resource) errors.push(`permissions[${i}] falta action/resource`);
        if (!EFFECTS.has(p.effect)) errors.push(`permissions[${i}] effect invalido: ${p.effect}`);
      });
      const denyAll = perms.some((p) => p && p.action === '*' && p.effect === 'deny');
      const hasAllow = perms.some((p) => p && p.effect === 'allow');
      if (denyAll && !hasAllow) errors.push('deny-all sem regra allow: agente nao conseguiria agir');
    }
  }
  if (parsed.body.length < 80) errors.push('body muito curto (minimo 80 caracteres)');
  if (!/Regras/i.test(parsed.body)) errors.push('body sem secao de Regras');
  if (id.includes('reviewer')) {
    const unsafe = (perms || []).filter((p) => p && ['edit', 'shell'].includes(p.action) && p.effect === 'allow');
    if (unsafe.length) errors.push('revisor nao pode ter allow de edit/shell');
  }
  return errors;
}

function targetPath(outDir, id) { return path.join(outDir || AGENTS_DIR, id + '.md'); }

function scaffold(outDir, id, force) {
  const def = findRole(id);
  if (!def) return { ok: false, reason: 'papel_nao_catalogado: ' + id };
  const md = serialize(def);
  const errors = validate(id, parse(md));
  if (errors.length) return { ok: false, reason: 'definicao_invalida: ' + errors.join('; ') };
  const file = targetPath(outDir, id);
  if (fs.existsSync(file) && !force) return { ok: false, reason: 'arquivo_ja_existe', file };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, md, 'utf8');
  const check = validate(id, parse(fs.readFileSync(file, 'utf8')));
  return { ok: check.length === 0, file, role: id, errors: check, bytes: Buffer.byteLength(md) };
}

function create(outDir, spec, registryPath) {
  if (!spec || typeof spec !== 'object') return { ok: false, reason: 'spec_invalido' };
  const def = {
    id: spec.id,
    description: spec.description,
    mode: spec.mode || 'subagent',
    steps: spec.steps || 16,
    permissions: spec.permissions || [{ action: 'subagent', resource: '*', effect: 'deny' }],
    body: spec.body || '',
    triggers: spec.triggers || [],
    custom: true
  };
  const errors = validate(def.id || '', parse(serialize(def)));
  if (errors.length) return { ok: false, reason: 'spec_invalido: ' + errors.join('; ') };
  const file = targetPath(outDir, def.id);
  if (fs.existsSync(file)) return { ok: false, reason: 'arquivo_ja_existe', file };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serialize(def), 'utf8');
  const regPath = registryPath || CUSTOM;
  const custom = readJson(regPath, { roles: [] });
  custom.roles = (custom.roles || []).filter((r) => r.id !== def.id);
  custom.roles.push(def);
  writeJson(regPath, custom);
  return { ok: true, file, role: def.id, custom: true };
}

function list(outDir, registryPath) {
  const dir = outDir || AGENTS_DIR;
  return loadCatalog(registryPath).map((r) => ({
    id: r.id, mode: r.mode || 'subagent', mandatory: !!r.mandatory,
    triggers: r.triggers || [], custom: !!r.custom,
    exists: fs.existsSync(path.join(dir, r.id + '.md'))
  }));
}

function validateAll(outDir) {
  const dir = outDir || AGENTS_DIR;
  if (!fs.existsSync(dir)) return { ok: false, reason: 'diretorio_inexistente: ' + dir, results: [] };
  const files = fs.readdirSync(dir).filter((f) => f.startsWith('ea-') && f.endsWith('.md'));
  const results = files.map((f) => {
    const id = f.replace(/\.md$/, '');
    const parsed = parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    return { id, errors: validate(id, parsed) };
  });
  return { ok: results.every((r) => r.errors.length === 0), results };
}

function plan(triggers) {
  const set = new Set((triggers || []).map((t) => String(t).toLowerCase()));
  const roles = loadCatalog().filter((r) => r.id !== 'ea-orchestrator');
  const selected = roles.filter((r) => r.mandatory || (r.triggers || []).some((t) => set.has(String(t).toLowerCase())));
  return {
    ok: true,
    selected: selected.map((r) => ({ id: r.id, mandatory: !!r.mandatory, reason: r.mandatory ? 'nucleo' : 'gatilho' })),
    total: selected.length
  };
}

module.exports = { loadCatalog, findRole, serialize, parse, validate, scaffold, create, list, validateAll, plan, AGENTS_DIR };
