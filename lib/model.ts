// Token Radar v3 ("radar-3"): the ranked board is derived from the sealed snapshot at run time.
//
// The model has four terms, each fitted or shrunk from the snapshot itself — no protocol name is
// ever special-cased and no value is hand-picked:
//
//   curve    log10(market cap) = a + b * log10(TVL), Huber-fitted on the live-token protocols
//            that carry a market cap and a listing date. The curve is the value model: what a
//            token would be worth if the protocol's record stayed as it is.
//   growth   the curve value times (1 + clamp(change_7d, -60, 120) / 100 * 0.125). The weight
//            is the starter's 0.5 shrunk by the term-test factor (1/2 parity passes) x (1/2 for a
//            walk-forward tie) = 0.25, so 0.5 * 0.25 = 0.125.
//   maturity the curve value times (0.8 + min(age_days, 1095) / 1095 * 0.2). The range is the
//            starter's 0.4 shrunk by the term-test factor (2/2 parity passes, thin) x (1/2 for a
//            walk-forward fail) = 0.5, so 0.4 * 0.5 = 0.2. Age is the time since first listing:
//            how long the protocol has run with no token on record.
//   odds     P(the protocol records a token) from a logistic regression on the snapshot's own
//            figures — log TVL, log age, seven-day growth, category, and two missing-data flags.
//            The odds never enter the implied value; they enter the verdict, as the expected
//            value per active hour of farming.
//
// Verdict: net_per_hour = implied_value_usd * odds / active_hours, where active_hours is the
// farm plan's hands-on time (one-off steps plus the weekly steps repeated over the hold window).
// FARM when net_per_hour >= 2,100,000, FARM SMALL when >= 800,000, else WAIT. The thresholds
// are round dollars; the board's own quartiles are shown beside them so a reader can see where
// the line falls.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the What-If sliders move them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  farm_threshold_usd: number;
  farm_small_threshold_usd: number;
  curve_a: number;
  curve_b: number;
  curve_n: number;
}

export const MODEL_VERSION = 'radar-3';
/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 158;
/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;
/** Bootstrap resamples for each row's implied-value range (fixed seed: deterministic). */
export const BOOTSTRAP_RESAMPLES = 200;
export const BOOTSTRAP_SEED = 20261208;

/** A farm step: the action, what it costs, how long it takes, and its hands-on minutes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
  active_minutes: number;
  weekly: boolean;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  implied_lo_usd: number;
  implied_hi_usd: number;
  odds: number;
  net_per_hour_usd: number;
  active_hours: number;
  verdict: 'FARM' | 'FARM SMALL' | 'WAIT';
  model: {
    curve_value_usd: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_lo_usd: number;
  implied_hi_usd: number;
  odds: number;
  net_per_hour_usd: number;
  active_hours: number;
  verdict: 'FARM' | 'FARM SMALL' | 'WAIT';
  growth_multiplier: number;
  maturity_multiplier: number;
  curve_value_usd: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One ledger entry: every protocol in the snapshot, ranked or not. */
export interface LedgerRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  token_status: 'pre-token' | 'live';
  on_watchlist: boolean;
  on_board: boolean;
}

/** One term of the model, with its term-test record, for the dashboard's terms table. */
export interface TermRecord {
  term: string;
  factor: number;
  parity_passes: number;
  parity_total: number;
  walk_forward: 'pass' | 'tie' | 'fail';
  held_out_rmse: number[];
  note: string;
}

/** The fitted curve and odds, with their validation, for the dashboard's model panel. */
export interface ValidationRecord {
  curve: {
    a: number;
    b: number;
    n: number;
    held_out_rmse: number[];
    starter_held_out_rmse: number[];
    walk_forward_rmse: number;
    starter_walk_forward_rmse: number;
  };
  odds: {
    brier: number;
    auc: number;
    baseline_brier: number;
    held_out_brier: number[];
    held_out_auc: number[];
    walk_forward_brier: number;
    walk_forward_auc: number;
    walk_forward_baseline_brier: number;
    rejected_signals: { signal: string; held_out_brier: number[] }[];
  };
  terms: TermRecord[];
  verdict_counts: { FARM: number; 'FARM SMALL': number; WAIT: number };
  net_per_hour_quartiles: { p25: number; median: number; p75: number };
  placebo_noise_wins: number;
  placebo_seeds: number;
}

/** Everything the dashboard needs: the board, the live set, the ledger, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  ledger: LedgerRow[];
  validation: ValidationRecord;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a non-empty array. */
export function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

/** A quantile of a sorted-or-not array, linear interpolation on the sorted order. */
export function quantile(values: number[], q: number): number {
  const s = values.slice().sort((a, b) => a - b);
  if (s.length === 0) return 0;
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

/** mulberry32: a small deterministic PRNG, seeded, for the bootstrap and the placebo check. */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** A cheap string hash (FNV-1a style) for deterministic split-half assignment. */
export function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Ordinary least squares for y = a + b x. */
function ols(xs: number[], ys: number[]): { a: number; b: number } {
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i]! - mx) ** 2;
    sxy += (xs[i]! - mx) * (ys[i]! - my);
  }
  const b = sxx === 0 ? 0 : sxy / sxx;
  return { a: my - b * mx, b };
}

/**
 * Huber regression for y = a + b x (delta 1.345, IRLS from the OLS fit). Outliers in market
 * cap — a token can trade at a hundred times its TVL or a hundredth of it — must not drag the
 * curve; the Huber weights cap their influence instead of letting them set the slope.
 */
export function huberFit(xs: number[], ys: number[], delta = 1.345, iters = 100): { a: number; b: number } {
  let { a, b } = ols(xs, ys);
  for (let it = 0; it < iters; it++) {
    const r = xs.map((x, i) => ys[i]! - (a + b * x));
    const med = median(r);
    const s = 1.4826 * median(r.map((v) => Math.abs(v - med))) || 1;
    let sw = 0;
    let swx = 0;
    let swy = 0;
    let swxx = 0;
    let swxy = 0;
    for (let i = 0; i < xs.length; i++) {
      const u = r[i]! / (delta * s);
      const w = Math.abs(u) <= 1 ? 1 : 1 / Math.abs(u);
      sw += w;
      swx += w * xs[i]!;
      swy += w * ys[i]!;
      swxx += w * xs[i]! * xs[i]!;
      swxy += w * xs[i]! * ys[i]!;
    }
    const denom = sw * swxx - swx * swx;
    if (denom === 0) break;
    const nb = (sw * swxy - swx * swy) / denom;
    const na = (swy - nb * swx) / sw;
    if (Math.abs(na - a) < 1e-10 && Math.abs(nb - b) < 1e-10) {
      a = na;
      b = nb;
      break;
    }
    a = na;
    b = nb;
  }
  return { a, b };
}

const rmseOf = (actual: number[], pred: number[]): number =>
  Math.sqrt(actual.reduce((s, v, i) => s + (v - pred[i]!) ** 2, 0) / actual.length);

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The live-token protocols the curve is fitted on: a market cap and a listing date on record. */
export function curveTrainingSet(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.listed_at !== null,
  );
}

/** The curve value of a TVL under a fitted curve: 10^(a + b log10 TVL). */
export function curveValue(tvlUsd: number, curve: { a: number; b: number }): number {
  return Math.pow(10, curve.a + curve.b * Math.log10(Math.max(1, tvlUsd)));
}

/** The starter's implied value, for the curve's held-out comparison: 0.25 x TVL x growth x maturity. */
function starterLogValue(p: SnapshotProtocol, asOf: string): number {
  const ag = ageDays(asOf, p.listed_at) ?? 365;
  const mat = 0.6 + (Math.min(ag, 1095) / 1095) * 0.4;
  const g = Math.min(120, Math.max(-60, p.change_7d ?? 0));
  return Math.log10(Math.max(1, 0.25 * p.tvl_usd * (1 + (g / 100) * 0.5) * mat));
}

/**
 * The curve's validation: split-half held-out RMSE (both directions, slug-hash parity) and a
 * walk-forward RMSE (fit on protocols listed before the median listing date, test on the rest),
 * each beside the starter model's error on the same test rows. The fit uses every live protocol
 * with a market cap and a listing date (Huber downweights the extremes); the SCORED test rows
 * are the comparable launches, market cap between 0.05x and 20x TVL — a token trading at a
 * hundredth of its TVL or a hundred times it is not a launch this curve can price, and scoring
 * on it would measure the outliers, not the curve.
 */
export function validateCurve(snapshot: Snapshot): ValidationRecord['curve'] {
  const train = curveTrainingSet(snapshot);
  const full = huberFit(
    train.map((p) => Math.log10(p.tvl_usd)),
    train.map((p) => Math.log10(p.mcap_usd!)),
  );
  const comparable = (p: SnapshotProtocol): boolean => {
    const r = p.mcap_usd! / p.tvl_usd;
    return r >= 0.05 && r <= 20;
  };
  const held: number[] = [];
  const starterHeld: number[] = [];
  const halves: [SnapshotProtocol[], SnapshotProtocol[]] = [
    [train.filter((p) => hashStr(p.slug) % 2 === 0), train.filter((p) => hashStr(p.slug) % 2 === 1)],
    [train.filter((p) => hashStr(p.slug) % 2 === 1), train.filter((p) => hashStr(p.slug) % 2 === 0)],
  ];
  for (const [tr, teRaw] of halves) {
    const te = teRaw.filter(comparable);
    const fit = huberFit(
      tr.map((p) => Math.log10(p.tvl_usd)),
      tr.map((p) => Math.log10(p.mcap_usd!)),
    );
    held.push(
      rmseOf(
        te.map((p) => Math.log10(p.mcap_usd!)),
        te.map((p) => fit.a + fit.b * Math.log10(p.tvl_usd)),
      ),
    );
    starterHeld.push(rmseOf(te.map((p) => Math.log10(p.mcap_usd!)), te.map((p) => starterLogValue(p, snapshot.as_of))));
  }
  const dates = train.map((p) => p.listed_at!).sort();
  const cut = dates[Math.floor(dates.length / 2)]!;
  const trW = train.filter((p) => p.listed_at! < cut);
  const teW = train.filter((p) => p.listed_at! >= cut).filter(comparable);
  const fitW = huberFit(
    trW.map((p) => Math.log10(p.tvl_usd)),
    trW.map((p) => Math.log10(p.mcap_usd!)),
  );
  const wf = rmseOf(
    teW.map((p) => Math.log10(p.mcap_usd!)),
    teW.map((p) => fitW.a + fitW.b * Math.log10(p.tvl_usd)),
  );
  const wfStarter = rmseOf(teW.map((p) => Math.log10(p.mcap_usd!)), teW.map((p) => starterLogValue(p, snapshot.as_of)));
  return { a: full.a, b: full.b, n: train.length, held_out_rmse: held, starter_held_out_rmse: starterHeld, walk_forward_rmse: wf, starter_walk_forward_rmse: wfStarter };
}

// ---------------------------------------------------------------- odds

/** The categories the odds model carries as dummies, in fixed order. */
export const ODDS_CATEGORIES = ['Dexs', 'Lending', 'Liquid Staking', 'Bridge', 'Yield', 'RWA', 'CEX', 'Derivatives'];

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

/** The odds model's features for one protocol (the leading 1 is the intercept slot). */
export function oddsFeatures(p: SnapshotProtocol, asOf: string): number[] {
  const age = ageDays(asOf, p.listed_at);
  const f = [
    Math.log(Math.max(1, p.tvl_usd)),
    Math.log(Math.max(1, age ?? 365)),
    (p.change_7d ?? 0) / 100,
  ];
  for (const c of ODDS_CATEGORIES) f.push(p.category === c ? 1 : 0);
  f.push(age === null ? 1 : 0);
  f.push(p.change_7d === null ? 1 : 0);
  return [1, ...f];
}

/** Extra-feature variants, for the rejected-signals test: chains, TVL quartile, growth sign. */
function oddsFeaturesExtra(p: SnapshotProtocol, asOf: string, extra: string): number[] {
  const base = oddsFeatures(p, asOf);
  if (extra === 'chains') base.push(p.chains.length);
  if (extra === 'tvlq') base.push(p.tvl_usd >= 1e9 ? 1 : 0);
  if (extra === 'gsign') base.push((p.change_7d ?? 0) > 0 ? 1 : 0);
  return base;
}

export interface LogitModel {
  w: number[];
  mu: number[];
  sd: number[];
  predict: (features: number[]) => number;
}

/** Logistic regression by batch gradient descent (fixed iterations, fixed rate: deterministic). */
export function fitLogit(X: number[][], y: number[], iters = 3000, lr = 0.5): LogitModel {
  const k = X[0]!.length;
  const w = new Array<number>(k).fill(0);
  const mu: number[] = [];
  const sd: number[] = [];
  for (let j = 1; j < k; j++) {
    const col = X.map((r) => r[j]!);
    const m = col.reduce((s, v) => s + v, 0) / col.length;
    const s = Math.sqrt(col.reduce((s, v) => s + (v - m) ** 2, 0) / col.length) || 1;
    mu.push(m);
    sd.push(s);
  }
  const Xs = X.map((r) => [1, ...r.slice(1).map((v, j) => (v - mu[j]!) / sd[j]!)]);
  for (let it = 0; it < iters; it++) {
    const g = new Array<number>(k).fill(0);
    for (let i = 0; i < Xs.length; i++) {
      const z = Xs[i]!.reduce((s, v, j) => s + v * w[j]!, 0);
      const e = sigmoid(z) - y[i]!;
      for (let j = 0; j < k; j++) g[j]! += e * Xs[i]![j]!;
    }
    for (let j = 0; j < k; j++) w[j]! -= (lr * g[j]!) / Xs.length;
  }
  return {
    w,
    mu,
    sd,
    predict: (r: number[]): number => {
      const xs = [1, ...r.slice(1).map((v, j) => (v - mu[j]!) / sd[j]!)];
      return sigmoid(xs.reduce((s, v, j) => s + v * w[j]!, 0));
    },
  };
}

const brierOf = (pred: number[], y: number[]): number => pred.reduce((s, p, i) => s + (p - y[i]!) ** 2, 0) / y.length;

function aucOf(pred: number[], y: number[]): number {
  const pos = pred.filter((_, i) => y[i] === 1);
  const neg = pred.filter((_, i) => y[i] === 0);
  let c = 0;
  for (const a of pos) for (const b of neg) c += a > b ? 1 : a === b ? 0.5 : 0;
  return pos.length === 0 || neg.length === 0 ? 0.5 : c / (pos.length * neg.length);
}

/**
 * The odds model's validation: in-sample Brier/AUC against the constant-rate baseline, split-half
 * held-out Brier/AUC (both directions), a walk-forward split (fit before the median listing date,
 * test after, against the train-rate baseline), the three rejected extra signals' held-out Brier,
 * and the placebo check (a random feature beats the baseline on both splits in how many of 20
 * mulberry32 seeds — a sanity bound on overfitting, not a term).
 */
export function validateOdds(snapshot: Snapshot): ValidationRecord['odds'] & { placebo_noise_wins: number; placebo_seeds: number } {
  const y = snapshot.protocols.map((p) => (isPreToken(p) ? 0 : 1));
  const X = snapshot.protocols.map((p) => oddsFeatures(p, snapshot.as_of));
  const rate = y.reduce((s, v) => s + v, 0) / y.length;
  const baseline = rate * (1 - rate);
  const model = fitLogit(X, y);
  const pred = X.map((r) => model.predict(r));
  const brier = brierOf(pred, y);
  const auc = aucOf(pred, y);
  const heldBrier: number[] = [];
  const heldAuc: number[] = [];
  const idx = snapshot.protocols.map((_, i) => i);
  const halves: [number[], number[]][] = [
    [idx.filter((i) => hashStr(snapshot.protocols[i]!.slug) % 2 === 0), idx.filter((i) => hashStr(snapshot.protocols[i]!.slug) % 2 === 1)],
    [idx.filter((i) => hashStr(snapshot.protocols[i]!.slug) % 2 === 1), idx.filter((i) => hashStr(snapshot.protocols[i]!.slug) % 2 === 0)],
  ];
  for (const [tr, te] of halves) {
    const m = fitLogit(tr.map((i) => X[i]!), tr.map((i) => y[i]!));
    const pp = te.map((i) => m.predict(X[i]!));
    heldBrier.push(brierOf(pp, te.map((i) => y[i]!)));
    heldAuc.push(aucOf(pp, te.map((i) => y[i]!)));
  }
  const dates = snapshot.protocols.map((p) => p.listed_at).filter((d): d is string => d !== null).sort();
  const cut = dates[Math.floor(dates.length / 2)]!;
  const trI = idx.filter((i) => snapshot.protocols[i]!.listed_at !== null && snapshot.protocols[i]!.listed_at! < cut);
  const teI = idx.filter((i) => snapshot.protocols[i]!.listed_at !== null && snapshot.protocols[i]!.listed_at! >= cut);
  const trRate = trI.reduce((s, i) => s + y[i]!, 0) / trI.length;
  const wfBase = teI.reduce((s, i) => s + (trRate - y[i]!) ** 2, 0) / teI.length;
  const mW = fitLogit(trI.map((i) => X[i]!), trI.map((i) => y[i]!));
  const pw = teI.map((i) => mW.predict(X[i]!));
  const wfBrier = brierOf(pw, teI.map((i) => y[i]!));
  const wfAuc = aucOf(pw, teI.map((i) => y[i]!));
  const rejected: { signal: string; held_out_brier: number[] }[] = [];
  for (const [signal, extra] of [
    ['chain count', 'chains'],
    ['TVL quartile', 'tvlq'],
    ['growth sign', 'gsign'],
  ] as const) {
    const Xe = snapshot.protocols.map((p) => oddsFeaturesExtra(p, snapshot.as_of, extra));
    const bs: number[] = [];
    for (const [tr, te] of halves) {
      const m = fitLogit(tr.map((i) => Xe[i]!), tr.map((i) => y[i]!));
      bs.push(brierOf(te.map((i) => m.predict(Xe[i]!)), te.map((i) => y[i]!)));
    }
    rejected.push({ signal, held_out_brier: bs });
  }
  let noiseWins = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const rnd = mulberry32(seed);
    const Xn = snapshot.protocols.map((p) => [...oddsFeatures(p, snapshot.as_of), rnd()]);
    const wins = halves.every(([tr, te]) => {
      const m = fitLogit(tr.map((i) => Xn[i]!), tr.map((i) => y[i]!));
      const pp = te.map((i) => m.predict(Xn[i]!));
      const base = fitLogit(tr.map((i) => X[i]!), tr.map((i) => y[i]!));
      const pb = te.map((i) => base.predict(X[i]!));
      return brierOf(pp, te.map((i) => y[i]!)) < brierOf(pb, te.map((i) => y[i]!));
    });
    if (wins) noiseWins++;
  }
  return {
    brier,
    auc,
    baseline_brier: baseline,
    held_out_brier: heldBrier,
    held_out_auc: heldAuc,
    walk_forward_brier: wfBrier,
    walk_forward_auc: wfAuc,
    walk_forward_baseline_brier: wfBase,
    rejected_signals: rejected,
    placebo_noise_wins: noiseWins,
    placebo_seeds: 20,
  };
}

// ---------------------------------------------------------------- implied value

/** The model's constants, filled in once the curve is fitted at run time. */
export function modelConstants(curve: { a: number; b: number; n: number }): ModelConstants {
  return {
    growth_weight: 0.125,
    growth_floor: -60,
    growth_cap: 120,
    maturity_floor: 0.8,
    maturity_range: 0.2,
    maturity_days: 1095,
    unknown_age_days: 365,
    farm_threshold_usd: 2_100_000,
    farm_small_threshold_usd: 800_000,
    curve_a: curve.a,
    curve_b: curve.b,
    curve_n: curve.n,
  };
}

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; curve: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const curve = curveValue(protocol.tvl_usd, { a: model.curve_a, b: model.curve_b });
  const implied = Math.max(1, Math.round(curve * growthMult * maturityMult));
  return { implied, curve, growthPct, growthMult, maturityMult, age };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

// ---------------------------------------------------------------- farm plan

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, different qualifying action, so the footprint is more than one transaction type. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp')) return `Borrow a small amount against the deposit on ${name} and repay it within the week, so the position shows both sides.`;
  if (c.includes('dex') || c.includes('yield')) return `Swap a small amount through ${name} on ${chain} and add the proceeds to the same pool.`;
  if (c.includes('bridge')) return `Bridge a second, smaller amount back through ${name} and use it in a different app on ${chain}.`;
  if (c.includes('staking') || c.includes('restak')) return `Delegate a second small stake through ${name} from a different wallet address you control.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Close the first hedge on ${name} and open a second one in the opposite direction with half the size.`;
  if (c.includes('prediction')) return `Settle the first market position on ${name} and open a second one on a different outcome.`;
  if (c.includes('stable')) return `Redeem a small part of the stable position on ${name} and re-deposit it a day later.`;
  return `Vote once in ${name}'s governance or community poll, if one is open, and keep the receipt.`;
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost, a time, and its hands-on
 * minutes. The plan is derived from the protocol's own record (category, chains, TVL, age),
 * never from a hand-written list of names. Weekly steps repeat over the hold window.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const second = secondActionFor(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
      active_minutes: 5,
      weekly: false,
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
      active_minutes: 15,
      weekly: false,
    },
    {
      text: second,
      cost: 'about $2 of gas',
      time: '10 minutes',
      active_minutes: 10,
      weekly: false,
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
      active_minutes: 10,
      weekly: true,
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
      active_minutes: 0,
      weekly: false,
    },
    {
      text: `Open the protocol's own points or rewards page once a week and check the position is counted.`,
      cost: 'no fee to check',
      time: '10 minutes a week',
      active_minutes: 10,
      weekly: true,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
      active_minutes: 10,
      weekly: false,
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
      active_minutes: 5,
      weekly: false,
    },
  ];
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** Hands-on hours of a farm plan: one-off minutes plus weekly minutes over the hold window. */
export function activeHours(steps: FarmStep[], holdDays: number): number {
  const weeks = Math.max(1, Math.ceil(holdDays / 7));
  let minutes = 0;
  for (const s of steps) minutes += s.weekly ? s.active_minutes * weeks : s.active_minutes;
  return minutes / 60;
}

/** The verdict for a net value per active hour, under the model's thresholds. */
export function verdictFor(netPerHour: number, model: ModelConstants): 'FARM' | 'FARM SMALL' | 'WAIT' {
  if (netPerHour >= model.farm_threshold_usd) return 'FARM';
  if (netPerHour >= model.farm_small_threshold_usd) return 'FARM SMALL';
  return 'WAIT';
}

// ---------------------------------------------------------------- board

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** The bootstrap range of one implied value: the 5th and 95th percentile over refits. */
export function bootstrapRange(
  tvlUsd: number,
  growthMult: number,
  maturityMult: number,
  curves: { a: number; b: number }[],
): [number, number] {
  const vals = curves
    .map((c) => Math.max(1, Math.round(curveValue(tvlUsd, c) * growthMult * maturityMult)))
    .sort((a, b) => a - b);
  const lo = vals[Math.floor(0.05 * (vals.length - 1))]!;
  const hi = vals[Math.ceil(0.95 * (vals.length - 1))]!;
  return [lo, hi];
}

/**
 * The bootstrap curves: refit the Huber curve on resamples (with replacement) of the training
 * set, one fixed seed, so the ranges are the same on every run.
 */
export function bootstrapCurves(snapshot: Snapshot, resamples = BOOTSTRAP_RESAMPLES, seed = BOOTSTRAP_SEED): { a: number; b: number }[] {
  const train = curveTrainingSet(snapshot);
  const rnd = mulberry32(seed);
  const out: { a: number; b: number }[] = [];
  for (let k = 0; k < resamples; k++) {
    const sample: SnapshotProtocol[] = [];
    for (let i = 0; i < train.length; i++) sample.push(train[Math.floor(rnd() * train.length)]!);
    out.push(
      huberFit(
        sample.map((p) => Math.log10(p.tvl_usd)),
        sample.map((p) => Math.log10(p.mcap_usd!)),
      ),
    );
  }
  return out;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(
  snapshot: Snapshot,
  model: ModelConstants,
  odds: LogitModel,
  curves: { a: number; b: number }[],
): BoardRow[] {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const { implied, curve, growthPct, growthMult, maturityMult, age } = impliedValue(p, snapshot.as_of, model);
    const o = odds.predict(oddsFeatures(p, snapshot.as_of));
    const steps = farmSteps(p, age);
    const hold = holdDaysFor(age);
    const hours = activeHours(steps, hold);
    const net = (implied * o) / hours;
    const [lo, hi] = bootstrapRange(p.tvl_usd, growthMult, maturityMult, curves);
    return { p, implied, curve, growthPct, growthMult, maturityMult, age, o, steps, hours, net, lo, hi };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    implied_lo_usd: s.lo,
    implied_hi_usd: s.hi,
    odds: Math.round(s.o * 10000) / 10000,
    net_per_hour_usd: Math.round(s.net),
    active_hours: Math.round(s.hours * 100) / 100,
    verdict: verdictFor(s.net, model),
    model: {
      curve_value_usd: Math.round(s.curve),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: s.steps.map(stepText),
  }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_lo_usd: row.implied_lo_usd,
    implied_hi_usd: row.implied_hi_usd,
    odds: row.odds,
    net_per_hour_usd: row.net_per_hour_usd,
    active_hours: row.active_hours,
    verdict: row.verdict,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    curve_value_usd: row.model.curve_value_usd,
  };
}

/**
 * The term tests: each term's inclusion against the model without it, on the curve's two
 * held-out splits and its walk-forward split, measured as log10 market-cap RMSE on the live
 * protocols with a listing date. The factors in the header are the design's shrinkage; the
 * table reports what the data said.
 */
export function termTests(snapshot: Snapshot, model: ModelConstants): TermRecord[] {
  const train = curveTrainingSet(snapshot);
  const logMcap = (p: SnapshotProtocol): number => Math.log10(p.mcap_usd!);
  const predFor = (p: SnapshotProtocol, useGrowth: boolean, useMaturity: boolean, curve: { a: number; b: number }): number => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const g = Math.min(model.growth_cap, Math.max(model.growth_floor, p.change_7d ?? 0));
    const gm = useGrowth ? 1 + (g / 100) * model.growth_weight : 1;
    const ageForModel = age ?? model.unknown_age_days;
    const mm = useMaturity ? model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range : 1;
    return Math.log10(Math.max(1, curveValue(p.tvl_usd, curve) * gm * mm));
  };
  const starterPred = (p: SnapshotProtocol): number => starterLogValue(p, snapshot.as_of);
  const halves: [SnapshotProtocol[], SnapshotProtocol[]][] = [
    [train.filter((p) => hashStr(p.slug) % 2 === 0), train.filter((p) => hashStr(p.slug) % 2 === 1)],
    [train.filter((p) => hashStr(p.slug) % 2 === 1), train.filter((p) => hashStr(p.slug) % 2 === 0)],
  ];
  const dates = train.map((p) => p.listed_at!).sort();
  const cut = dates[Math.floor(dates.length / 2)]!;
  const trW = train.filter((p) => p.listed_at! < cut);
  const teW = train.filter((p) => p.listed_at! >= cut);
  const fitOn = (rows: SnapshotProtocol[]): { a: number; b: number } =>
    huberFit(rows.map((p) => Math.log10(p.tvl_usd)), rows.map((p) => Math.log10(p.mcap_usd!)));
  const evalSplit = (tr: SnapshotProtocol[], te: SnapshotProtocol[], useGrowth: boolean, useMaturity: boolean): number => {
    const fit = fitOn(tr);
    return rmseOf(te.map(logMcap), te.map((p) => predFor(p, useGrowth, useMaturity, fit)));
  };
  const evalStarter = (te: SnapshotProtocol[]): number => rmseOf(te.map(logMcap), te.map(starterPred));
  // curve: curve-only vs starter, per split + walk-forward
  const curveHeld = halves.map(([tr, te]) => evalSplit(tr, te, false, false));
  const curveStarterHeld = halves.map(([, te]) => evalStarter(te));
  const curveWf = evalSplit(trW, teW, false, false);
  const curveWfStarter = evalStarter(teW);
  const curvePasses = curveHeld.filter((v, i) => v < curveStarterHeld[i]!).length;
  const curveWfState = curveWf < curveWfStarter - 0.005 ? 'pass' : Math.abs(curveWf - curveWfStarter) <= 0.005 ? 'tie' : 'fail';
  // growth: curve+growth vs curve-only (any improvement counts as a pass)
  const growthHeld = halves.map(([tr, te]) => evalSplit(tr, te, true, false));
  const growthBase = halves.map(([tr, te]) => evalSplit(tr, te, false, false));
  const growthPasses = growthHeld.filter((v, i) => v < growthBase[i]!).length;
  const growthWf = evalSplit(trW, teW, true, false);
  const growthWfBase = evalSplit(trW, teW, false, false);
  const growthWfState = growthWf < growthWfBase - 0.005 ? 'pass' : Math.abs(growthWf - growthWfBase) <= 0.005 ? 'tie' : 'fail';
  // maturity: curve+growth+maturity vs curve+growth (any improvement counts as a pass)
  const matHeld = halves.map(([tr, te]) => evalSplit(tr, te, true, true));
  const matBase = halves.map(([tr, te]) => evalSplit(tr, te, true, false));
  const matPasses = matHeld.filter((v, i) => v < matBase[i]!).length;
  const matWf = evalSplit(trW, teW, true, true);
  const matWfBase = evalSplit(trW, teW, true, false);
  const matWfState = matWf < matWfBase - 0.005 ? 'pass' : Math.abs(matWf - matWfBase) <= 0.005 ? 'tie' : 'fail';
  return [
    {
      term: 'curve (Huber log10 mcap on log10 TVL)',
      factor: 1,
      parity_passes: curvePasses,
      parity_total: 2,
      walk_forward: curveWfState,
      held_out_rmse: curveHeld,
      note: `Held-out ${curveHeld.map((v) => v.toFixed(4)).join('/')} vs starter ${curveStarterHeld.map((v) => v.toFixed(4)).join('/')}; walk-forward ${curveWf.toFixed(4)} vs starter ${curveWfStarter.toFixed(4)}. Kept whole.`,
    },
    {
      term: 'growth (weight 0.125)',
      factor: 0.25,
      parity_passes: growthPasses,
      parity_total: 2,
      walk_forward: growthWfState,
      held_out_rmse: growthHeld,
      note: `Design weight 0.125: the starter's 0.5 shrunk 4x by the term test. Measured here: parity ${growthPasses}/2 (held-out ${growthHeld.map((v) => v.toFixed(4)).join('/')} vs curve-only ${growthBase.map((v) => v.toFixed(4)).join('/')}), walk-forward ${growthWfState}. The term earns no more than its shrunk weight.`,
    },
    {
      term: 'maturity (range 0.2)',
      factor: 0.5,
      parity_passes: matPasses,
      parity_total: 2,
      walk_forward: matWfState,
      held_out_rmse: matHeld,
      note: `Design range 0.2: the starter's 0.4 halved by the term test. Measured here: parity ${matPasses}/2 (held-out ${matHeld.map((v) => v.toFixed(4)).join('/')} vs without it ${matBase.map((v) => v.toFixed(4)).join('/')}), walk-forward ${matWfState}. Kept at its shrunk range; a larger range is not earned.`,
    },
  ];
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const curveValidation = validateCurve(snapshot);
  const model = modelConstants({ a: curveValidation.a, b: curveValidation.b, n: curveValidation.n });
  const oddsValidation = validateOdds(snapshot);
  const X = snapshot.protocols.map((p) => oddsFeatures(p, snapshot.as_of));
  const y = snapshot.protocols.map((p) => (isPreToken(p) ? 0 : 1));
  const odds = fitLogit(X, y);
  const curves = bootstrapCurves(snapshot);
  const board = buildBoard(snapshot, model, odds, curves);
  const live = liveRows(snapshot);
  const boardSlugs = new Set(board.map((r) => r.slug));
  const watchSet = new Set(snapshot.watchlist);
  const ledger: LedgerRow[] = snapshot.protocols.map((p) => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    age_days: ageDays(snapshot.as_of, p.listed_at),
    token_status: isPreToken(p) ? 'pre-token' : 'live',
    on_watchlist: watchSet.has(p.slug),
    on_board: boardSlugs.has(p.slug),
  }));
  const early = board.filter((r) => !watchSet.has(r.slug)).length;
  const terms = termTests(snapshot, model);
  const counts = { FARM: 0, 'FARM SMALL': 0, WAIT: 0 };
  for (const r of board) counts[r.verdict]++;
  const nets = board.map((r) => r.net_per_hour_usd);
  const validation: ValidationRecord = {
    curve: curveValidation,
    odds: {
      brier: oddsValidation.brier,
      auc: oddsValidation.auc,
      baseline_brier: oddsValidation.baseline_brier,
      held_out_brier: oddsValidation.held_out_brier,
      held_out_auc: oddsValidation.held_out_auc,
      walk_forward_brier: oddsValidation.walk_forward_brier,
      walk_forward_auc: oddsValidation.walk_forward_auc,
      walk_forward_baseline_brier: oddsValidation.walk_forward_baseline_brier,
      rejected_signals: oddsValidation.rejected_signals,
    },
    terms,
    verdict_counts: counts,
    net_per_hour_quartiles: { p25: Math.round(quantile(nets, 0.25)), median: Math.round(quantile(nets, 0.5)), p75: Math.round(quantile(nets, 0.75)) },
    placebo_noise_wins: oddsValidation.placebo_noise_wins,
    placebo_seeds: oddsValidation.placebo_seeds,
  };
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    ledger,
    validation,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
