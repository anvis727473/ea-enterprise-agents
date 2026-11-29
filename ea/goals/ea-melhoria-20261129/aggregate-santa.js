'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const goal = 'ea-melhoria-20261129';
const board = JSON.parse(fs.readFileSync(path.join(ROOT, 'board.json'), 'utf8'));
const g = board.goals[goal];

const reviewFiles = {
  'card-doctor-cli': ['a4.json', 'b4.json'],
  'card-doctor-lib': ['a2.json', 'b2.json'],
  'card-report-lib': ['a.json', 'b.json'],
  'card-doctor-tests': ['a2.json', 'b2.json'],
  'card-doctor-schema': ['a5.json', 'b5.json']
};

const ops = [];
for (const [card, [aFile, bFile]] of Object.entries(reviewFiles)) {
  const rel = g.cards[card];
  const cardObj = JSON.parse(fs.readFileSync(path.resolve(ROOT, rel), 'utf8'));
  const a = JSON.parse(fs.readFileSync(path.join(__dirname, 'reviews', card, aFile), 'utf8'));
  const b = JSON.parse(fs.readFileSync(path.join(__dirname, 'reviews', card, bFile), 'utf8'));
  if (a.verdict !== 'PASS' || b.verdict !== 'PASS') throw new Error('review nao PASS: ' + card);
  if (a.reviewer_id === b.reviewer_id) throw new Error('revisores iguais: ' + card);
  ops.push({
    op: 'patch', card, expected: cardObj.revision,
    set: {
      verification: {
        deterministic: cardObj.verification.deterministic,
        santa_a: a, santa_b: b, human: null
      }
    }
  });
}
fs.writeFileSync(path.join(__dirname, 'santa-ops.json'), JSON.stringify(ops, null, 2) + '\n');
process.stdout.write(JSON.stringify({ ok: true, cards: ops.length }) + '\n');
