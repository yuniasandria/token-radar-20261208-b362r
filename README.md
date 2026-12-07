# Token Radar v3

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yuniasandria/token-radar-20261208-b362r/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yuniasandria/token-radar-20261208-b362r/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

The best token launch radar: a program that reads a sealed snapshot of every
protocol DefiLlama tracks, ranks the pre-token ones by what their launch
would be worth, and hands in a web dashboard with the board, a detail view
for every protocol, a live-token view, the full ledger, and the steps to farm
each one.

## The model (radar-3)

Every row is scored by one function of the snapshot's own figures — no
protocol name is special-cased:

- **Curve.** `log10(market cap) = a + b * log10(TVL)`, Huber-fitted at run
  time on the live-token protocols that carry a market cap and a listing
  date. The curve is the value model: what a token would be worth if the
  protocol's record stayed as it is.
- **Growth.** The curve value times `(1 + clamp(change_7d, -60, 120) / 100
  * 0.125)` — the starter's 0.5 weight shrunk by the term-test factor.
- **Maturity.** Times `(0.8 + min(age_days, 1095) / 1095 * 0.2)` — age is the
  time since first listing, how long the protocol has run with no token on
  record.
- **Odds.** A logistic regression on log TVL, log age, growth, category and
  two missing-data flags gives P(the protocol records a token). Odds set the
  verdict, never the implied value.
- **Verdict.** `net_per_hour = implied_value * odds / active_hours`, where
  active hours are the farm plan's hands-on time. FARM at $2,100,000/h,
  FARM SMALL at $800,000/h, else WAIT.

Validation is computed at run time from the same snapshot and shown on the
dashboard's integrity strip: the curve's split-half held-out RMSE against
the starter model, the odds' Brier score and AUC against a constant-rate
baseline, a walk-forward split, and a placebo check (a random feature beats
the baseline on both splits in only a few of 20 seeds). Three extra signals
— chain count, TVL quartile, growth sign — were tested and rejected: the
largest held-out move was 0.003 Brier in either direction, within noise, so
the core stays minimal per the validated design.

## Run it

Node.js 22.18 or later, no install, no network:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

That writes `out/board.json` (198 rows: the 40-protocol watchlist plus 158
early pre-token protocols below the floor), `out/data.js`, `out/dashboard/`,
`out/screenshots/` and `out/dossier.json`. Open `out/dashboard/index.html`
in a browser: the board, the detail view with What-If sliders (growth and
odds refit the open row live), the filter, the live-token view and the
758-protocol ledger are all in the page, with no network.

## Layout

- `main.ts` — entrypoint: reads the snapshot, builds the board, writes the outputs
- `lib/model.ts` — the radar-3 model, the odds fit, the farm plans, the validation
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte as shipped
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js`
- `screenshots/` — the board, a protocol's detail view, and a filtered view

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
