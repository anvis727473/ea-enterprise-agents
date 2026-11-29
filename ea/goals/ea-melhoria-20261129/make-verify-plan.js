'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const goal = 'ea-melhoria-20261129';
// O artifact e o CODIGO entregue, nao o handoff: corrigir documentacao nao pode
// mudar o hash que os revisores citam (causa do drift nas rodadas 2 e 3).
const map = {
  'card-doctor-cli': ['ea.js'],
  'card-doctor-lib': ['lib/doctor.js'],
  'card-report-lib': ['lib/report.js'],
  'card-doctor-schema': ['schemas/doctor.schema.json'],
  'card-doctor-tests': ['tests/doctor.test.js']
};

const plan = Object.entries(map).map(([card, files]) => {
  const digest = crypto.createHash('sha256');
  for (const f of files) {
    const abs = path.join(ROOT, f);
    digest.update(fs.existsSync(abs) ? fs.readFileSync(abs) : Buffer.alloc(0));
  }
  const cardFile = path.join(ROOT, 'goals', goal, 'cards', card, 'card.json');
  const expected = JSON.parse(fs.readFileSync(cardFile, 'utf8')).revision;
  return { card, expected, commands: ['npm test'], artifact: digest.digest('hex') };
});

fs.writeFileSync(path.join(__dirname, 'verify-plan.json'), JSON.stringify(plan, null, 2) + '\n');
process.stdout.write(JSON.stringify({ ok: true, cards: plan.length, goal }) + '\n');
