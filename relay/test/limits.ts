import { readFileSync } from 'node:fs';

// Read from the Worker's code, which cannot be loaded outside Cloudflare's engine.
const code = readFileSync(new URL('../src/worker.ts', import.meta.url), 'utf8');
const valueOf = (name: string) => Number(new Function(`return ${code.match(new RegExp(`^  ${name}: ([\\d_ *]+),`, 'm'))![1]}`)());
export const LIMITS = { guests: valueOf('guests'), hostFrame: valueOf('hostFrame'), guestFrame: valueOf('guestFrame') };
