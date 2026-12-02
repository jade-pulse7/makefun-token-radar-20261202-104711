// token-radar-01 entry point.
//
// In: one sealed snapshot (JSON). Out: the ranked board, the dashboard's dataset, a copy of the
// page and the screenshots, and the dossier the judge reads. Node 22, standard library only,
// no network at run time.
//
// Usage (grader): node main.ts            reads /input/snapshot.json, writes /output
// Usage (local) : MAKEFUN_OUTPUT_DIR=out node main.ts --input ../../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRows, parseSnapshot, payloadOf, problems, scriptOf } from './lib/radar.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const ROOT = fileURLToPath(new URL('.', import.meta.url));

/** Caps the scorer enforces on the hand-in (reference/gate.json in the sealed container). */
const TEXT_LIMIT = 65_536;
const SHOT_CAP = { max: 4, max_bytes: 524_288 };
const PAGE_CAP = { max_files: 400, max_bytes: 4_194_304 };
const SAFE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Read `--flag value` or `--flag=value`, else the fallback. */
function flag(name: string, fallback: string): string {
  const argv = process.argv;
  const at = argv.indexOf(`--${name}`);
  if (at !== -1 && at + 1 < argv.length) return argv[at + 1]!;
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

const where = flag('input', '/input');
const snapshotPath = where.endsWith('.json') ? where : join(where, 'snapshot.json');
if (!existsSync(snapshotPath)) {
  process.stderr.write(`token radar: nothing to read at ${snapshotPath}; pass --input <file|dir>\n`);
  process.exit(2);
}

const outDir = flag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const board = buildRows(snapshot);
const trouble = problems(board, snapshot);
if (trouble !== null) {
  process.stderr.write(`token radar: the board would fail the gate: ${trouble}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
const payload = payloadOf(snapshot, board);
writeFileSync(join(outDir, 'data.js'), scriptOf(payload));

/** Copy the plain files of one directory (dotfiles skipped) into `dest`. */
function place(from: string, dest: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(dest, { recursive: true });
  const placed: string[] = [];
  for (const entry of readdirSync(from)) {
    if (entry.startsWith('.')) continue;
    const src = join(from, entry);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(dest, entry));
    placed.push(entry);
  }
  return placed;
}

place(join(ROOT, 'dashboard'), join(outDir, 'dashboard'));
const shots = place(join(ROOT, 'screenshots'), join(outDir, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: ${shots.length} screenshot(s) in screenshots/: three are required (board, detail, filtered)\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!SAFE_NAME.test(name)) {
    process.stderr.write(`token radar: bad screenshot name ${name}\n`);
    process.exit(1);
  }
}

// The dossier is written last and rebuilt by the scorer from /output; its bytes must match.
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, { text_max_bytes: TEXT_LIMIT, screenshots: SHOT_CAP, dashboard: PAGE_CAP }),
);

const early = board.filter((row) => !snapshot.watchlist.includes(row.slug)).length;
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols in, ${snapshot.watchlist.length} on the watchlist, ` +
    `${board.length} rows out (${early} found early, ${payload.live_size} live kept apart)\n` +
    `token radar: wrote board.json, data.js, dashboard/ (${place(join(ROOT, 'dashboard'), join(outDir, 'dashboard')).length} files), ` +
    `screenshots/ (${shots.length}) and dossier.json into ${outDir}\n`,
);
