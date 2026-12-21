import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildBanks } from './banks';
import { toJson } from './rules';

const banks = buildBanks();
const errors = banks.flatMap(({ game, errors }) => errors.map((error) => `  ${game}/${error}`));

// All or nothing, so the game never runs on half a bank.
if (errors.length > 0) {
  console.error(`Contenuti non validi, nessun file scritto:\n${errors.join('\n')}`);
  process.exit(1);
}
for (const { game, warnings = [] } of banks) for (const warning of warnings) console.warn(`avviso: ${game}/${warning}`);
for (const { game, path, items } of banks) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, toJson(items));
  console.log(`${game}: ${items.length} elementi`);
}
