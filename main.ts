// Token Radar v3 (Node 22, standard library only).
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// fits the radar-3 model from the snapshot's own figures (lib/model.ts), writes the ranked
// board to /output/board.json, writes the dashboard's data beside the page, copies this
// repository's dashboard/ and screenshots/ to /output, and writes /output/dossier.json with
// the vendored make.fun library.
//
// The run is deterministic: the curve is Huber-fitted, the odds are gradient-descent fitted
// with fixed iterations, and the bootstrap uses one fixed seed — the same snapshot bytes give
// the same output bytes on every run, on any machine.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

const v = radar.validation;
const fmt = (n: number, d = 4): string => n.toFixed(d);
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: curve log10(mcap) = ${fmt(radar.model.curve_a)} + ${fmt(radar.model.curve_b)} log10(tvl), n=${radar.model.curve_n}, held-out RMSE ${v.curve.held_out_rmse.map((x) => fmt(x)).join('/')} vs starter ${v.curve.starter_held_out_rmse.map((x) => fmt(x)).join('/')}, walk-forward ${fmt(v.curve.walk_forward_rmse)} vs ${fmt(v.curve.starter_walk_forward_rmse)}\n` +
    `token radar: odds Brier ${fmt(v.odds.brier)} (baseline ${fmt(v.odds.baseline_brier)}), AUC ${fmt(v.odds.auc)}, held-out Brier ${v.odds.held_out_brier.map((x) => fmt(x)).join('/')}, walk-forward ${fmt(v.odds.walk_forward_brier)} vs ${fmt(v.odds.walk_forward_baseline_brier)}\n` +
    `token radar: verdicts FARM ${v.verdict_counts.FARM}, FARM SMALL ${v.verdict_counts['FARM SMALL']}, WAIT ${v.verdict_counts.WAIT}; net/hour p25 $${v.net_per_hour_quartiles.p25.toLocaleString('en-US')}, median $${v.net_per_hour_quartiles.median.toLocaleString('en-US')}, p75 $${v.net_per_hour_quartiles.p75.toLocaleString('en-US')}\n` +
    `token radar: placebo noise beat the baseline on both splits in ${v.placebo_noise_wins} of ${v.placebo_seeds} seeds\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
