'use strict';

// Testes dos módulos novos do doctor (lib/doctor.js e lib/report.js).
// Usam apenas node:test + node:assert/strict e NÃO dependem do CLI.
// Nenhum teste é pulado: a injeção via opts.commands substitui o catálogo
// padrão de checagens, evitando qualquer chamada recursiva a `npm test`.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const REPORT_PATH = path.join(ROOT, 'lib', 'report.js');
const DOCTOR_PATH = path.join(ROOT, 'lib', 'doctor.js');

const SAMPLE = {
  goal: { id: 'goal-teste', title: 'Objetivo de teste' },
  cards: [
    { id: 'card-a', state: 'merged', title: 'Card A' },
    { id: 'card-b', state: 'review', title: 'Card B' }
  ],
  chain: { ok: true, count: 3 },
  gates: { deterministic: true, santa_a: true, santa_b: true, human: true }
};

test('renderGoalReport produz markdown determinístico para a mesma entrada', () => {
  const { renderGoalReport } = require(REPORT_PATH);
  assert.equal(typeof renderGoalReport, 'function', 'deve exportar renderGoalReport');
  const first = renderGoalReport(SAMPLE);
  const second = renderGoalReport(JSON.parse(JSON.stringify(SAMPLE)));
  assert.equal(typeof first, 'string', 'renderGoalReport deve devolver markdown como string');
  assert.ok(first.length > 0, 'markdown nao deve ser vazio para entrada nao vazia');
  assert.equal(second, first, 'a mesma entrada deve produzir markdown identico');
});

test('renderGoalReport lida com entradas vazias sem lançar', () => {
  const { renderGoalReport } = require(REPORT_PATH);
  assert.doesNotThrow(() => renderGoalReport({}));
  assert.doesNotThrow(() => renderGoalReport({ goal: 'goal-teste', cards: [], chain: {}, gates: {} }));
});

test('health honra opts.commands injetado (checks[].name e exatamente o comando)', async () => {
  const { health } = require(DOCTOR_PATH);
  const cmd = process.execPath + ' -e "process.exit(0)"';
  const result = await health('goal-teste', { commands: [cmd], jobs: 1 });

  assert.ok(result && typeof result === 'object', 'health deve devolver um objeto');
  assert.equal(result.goal, 'goal-teste', 'goal deve ser devolvido');
  assert.ok(Array.isArray(result.checks), 'checks deve ser um array');

  // Prova de que a injeção foi honrada: apenas o comando injetado é executado,
  // com name igual ao próprio comando — nunca o catálogo padrão (que inclui npm test).
  assert.equal(result.checks.length, 1, 'apenas o comando injetado deve compor checks');
  assert.equal(result.checks[0].name, cmd, 'checks[].name deve ser exatamente o comando injetado');
});
