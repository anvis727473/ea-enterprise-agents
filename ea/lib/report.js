'use strict';

// Gerador deterministico de relatorio de goal.
// Sem relogio, sem aleatoriedade e sem I/O: mesma entrada => mesma saida.

// Serializacao canonica: chaves de objeto ordenadas, sem depender da ordem
// de insercao das chaves na entrada.
function stable(v) {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') {
    const j = JSON.stringify(v);
    return j === undefined ? String(v) : j;
  }
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
}

function text(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') return String(v);
  return stable(v);
}

function cell(v) {
  return text(v).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

function scalarOr(v, fallback) {
  return v === null || v === undefined ? fallback : text(v);
}

function goalLabel(goal) {
  if (goal === null || goal === undefined) return '(sem goal)';
  if (typeof goal !== 'object') return text(goal);
  return scalarOr(goal.id || goal.goal_id || goal.title, '(sem goal)');
}

function cardGates(card, gates) {
  if (card.gates !== undefined && card.gates !== null) return stable(card.gates);
  if (gates && typeof gates === 'object' && !Array.isArray(gates)) {
    const key = card.id;
    if (key !== undefined && Object.prototype.hasOwnProperty.call(gates, key) && gates[key] != null) {
      return stable(gates[key]);
    }
  }
  if (card.verification !== undefined && card.verification !== null) {
    const v = card.verification;
    if (typeof v === 'object' && !Array.isArray(v)) {
      return Object.keys(v).sort().map((k) => k + '=' + scalarOr(v[k], '-')).join(', ');
    }
    return stable(v);
  }
  if (card.merge_gate !== undefined && card.merge_gate !== null) return text(card.merge_gate);
  return '-';
}

function renderGoalReport(input) {
  const src = input && typeof input === 'object' ? input : {};
  const cards = Array.isArray(src.cards) ? src.cards : [];
  const chain = src.chain && typeof src.chain === 'object' && !Array.isArray(src.chain) ? src.chain : {};
  const gates = src.gates && typeof src.gates === 'object' ? src.gates : {};

  const lines = [];
  lines.push('# Relatório do goal `' + goalLabel(src.goal) + '`', '');

  lines.push('## Cadeia', '');
  lines.push('- ok: ' + scalarOr(chain.ok, 'desconhecido'));
  lines.push('- count: ' + scalarOr(chain.count, 0));
  lines.push('- last_hash: ' + scalarOr(chain.last_hash, '-'));
  lines.push('');

  lines.push('## Cards', '');
  lines.push('| id | estado | revisão | dono | gates |');
  lines.push('|---|---|---|---|---|');
  for (const item of cards) {
    const card = item && typeof item === 'object' ? item : {};
    lines.push('| ' + [
      cell(scalarOr(card.id, '-')),
      cell(scalarOr(card.state, '-')),
      cell(scalarOr(card.revision, '-')),
      cell(scalarOr(card.owner, '-')),
      cell(cardGates(card, gates))
    ].join(' | ') + ' |');
  }
  lines.push('');

  lines.push('## Gates', '');
  lines.push(Object.keys(gates).length ? stable(gates) : '-');
  lines.push('');

  lines.push('## Resíduos', '');
  const blocked = cards.filter((item) => item && typeof item === 'object' &&
    (item.state === 'blocked' || item.status === 'blocked'));
  if (!blocked.length) {
    lines.push('- nenhum');
  } else {
    for (const card of blocked) {
      const reason = scalarOr(card.blocked_by || card.reason || card.gates || card.merge_gate, '-');
      lines.push('- `' + text(card.id || '-') + '` — bloqueado; motivo: ' + cell(reason));
    }
  }
  lines.push('');

  return lines.join('\n');
}

module.exports = { renderGoalReport };
