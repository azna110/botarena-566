# BotArena — replayable sealed-bid duel arena

[![make.fun](https://img.shields.io/badge/make.fun-BotArena-4361ee)](https://make.fun/competitions/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two autonomous bots duel over delivery orders. Watch a duel, replay a loss
order by order from its seed, run a round-robin leaderboard, and compare two
versions of your bot on identical tasks.

## Open it

No build step, no network. Serve `game/` with any static server:

```sh
node serve.ts        # http://localhost:8080
```

(ES modules need http; opening `game/index.html` by double-click will not load
modules in Chrome.)

## Duel rules (exact)

- Exactly **30 delivery orders**; each needs **1–5 capacity units** and pays at
  most a **ceiling of 8–28 points**.
- Each bot starts each leg with **24 capacity units**.
- On every order both bots see size, ceiling and their own remaining capacity,
  and submit one hidden integer bid, or pass.
- A bid is valid only if **above cost (3 points/unit)**, **not above the
  ceiling**, and the bot has enough capacity left.
- **Lowest valid bid wins.** Equal bids: **Seat A priority** (fixed, shown in UI).
- Winner spends the capacity and earns **bid − cost**. No valid bid → the order
  is unfilled and goes to nobody.
- The same order sequence is played **twice with seats swapped** (capacity reset
  to 24). Higher total wins; equal totals are a draw.
- Deterministic: same seed + same bots ⇒ identical duel log; seed and a short
  log hash are shown on Arena and Replay (large type on Replay).

## Screens

1. **Arena** — pick bot A, bot B, seed; play / pause / step forward / back,
   both bids, winner, capacity and running score visible, 60 order tiles.
2. **Replay** — reopen any finished duel from its seed, step every order, with
   a "why won/lost" explanation and hash verification by re-running the engine.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders via the swapped leg), W/D/L, league points (3/1/0), average score.
4. **Version comparison** — version X vs Y against the same three opponents on
   the same seeds; totals, difference, and every order where the result changed.
5. **Developer** — bot interface plus JSON export/import of a full duel log
   (import validates format and recomputes the hash).

## Built-in bots

| Bot | Behaviour |
|---|---|
| Sprint v1.0 | Bids cost+1..2, wins volume early, starves late |
| Marge v1.0 | Holds out for ~2.2 margin/unit, passes thin orders |
| Taktik v1.0 | Margin table from capacity-left vs orders-left |
| Taktik v2.0 | Expected-profit search over every legal bid + opponent bid model + capacity shadow price + endgame shading |
| Orion v1.0 | Expected-profit, greedier (profit valued +15%) |
| Zufall-fix v1.0 | Seeded pseudo-random margin (deterministic) |

## Bot interface / add a bot

A bot is a JavaScript object whose `bid(state)` returns an integer bid or
`null` to pass. `state` holds `order {index,size,ceiling}`, `ordersLeft`,
`capacityLeft`, `opponentCapacityLeft`, scores, `seat`, `leg`, `history`
(revealed bids) and a seeded `rng()`. Never use `Math.random` or the wall
clock — determinism is the point. Add yours to `REFERENCE_BOTS` in
`game/bot-interface-and-reference-bots.js`; engine in `game/duel-engine.js`,
leaderboard/compare/log-IO in `game/leaderboard-version-compare-log-io.js`.

## Entry packaging

`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` to
`/output` and writes `dossier.json` via the vendored make.fun library.
MIT licensed; no external libraries, fonts, tracking or network requests.
