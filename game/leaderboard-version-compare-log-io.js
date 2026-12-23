// Round-robin leaderboard, version comparison, and duel-log JSON export/import.
import { runDuel, flatEntries, duelLogHash } from './duel-engine.js';
import { REFERENCE_BOTS, botById } from './bot-interface-and-reference-bots.js';

export function runLeaderboard(seeds = [11, 42, 777, 2026]) {
  // Every pair duels on every seed; each duel already plays both seat
  // orders (leg 2 swaps seats), so seat advantage cancels.
  const table = new Map(REFERENCE_BOTS.map(b => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const matches = [];
  for (let i = 0; i < REFERENCE_BOTS.length; i++) for (let j = i + 1; j < REFERENCE_BOTS.length; j++) {
    for (const seed of seeds) {
      const log = runDuel(REFERENCE_BOTS[i], REFERENCE_BOTS[j], seed);
      matches.push(log);
      const a = table.get(log.botX), b = table.get(log.botY);
      a.played++; b.played++;
      a.scoreFor += log.totalX; a.scoreAgainst += log.totalY;
      b.scoreFor += log.totalY; b.scoreAgainst += log.totalX;
      if (log.winner === 'draw') { a.draws++; b.draws++; a.points += 1; b.points += 1; }
      else if (log.winner === log.botX) { a.wins++; b.losses++; a.points += 3; }
      else { b.wins++; a.losses++; b.points += 3; }
    }
  }
  const rows = [...table.values()].map(r => ({ ...r, avgScore: r.scoreFor / r.played }))
    .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore);
  return { seeds, rows, matches };
}

export function compareBotVersions(versionXId, versionYId, opponentIds, seeds) {
  // X and Y face the same opponents on the same seeds; list every order
  // whose winner or profit changed between the two runs.
  const perOpponent = [], changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0;
  for (const oppId of opponentIds) {
    let sumX = 0, sumY = 0;
    for (const seed of seeds) {
      const logX = runDuel(botById(versionXId), botById(oppId), seed);
      const logY = runDuel(botById(versionYId), botById(oppId), seed);
      sumX += logX.totalX; sumY += logY.totalX;
      if (logX.winner === versionXId) winsX++;
      if (logY.winner === versionYId) winsY++;
      const ex = flatEntries(logX), ey = flatEntries(logY);
      for (let k = 0; k < ex.length; k++) {
        const wx = ex[k].winnerBot === versionXId ? 'version' : ex[k].winnerBot ? 'opponent' : 'none';
        const wy = ey[k].winnerBot === versionYId ? 'version' : ey[k].winnerBot ? 'opponent' : 'none';
        const px = wx === 'version' ? ex[k].profit : 0;
        const py = wy === 'version' ? ey[k].profit : 0;
        if (wx !== wy || px !== py) changedOrders.push({
          opponent: oppId, seed, leg: ex[k].leg, index: ex[k].index,
          size: ex[k].order.size, ceiling: ex[k].order.ceiling,
          bidX: ex[k].bidX, bidY: ey[k].bidX, oppBidX: ex[k].bidY, oppBidY: ey[k].bidY,
          outcomeX: wx, outcomeY: wy, profitX: px, profitY: py,
        });
      }
    }
    totalX += sumX; totalY += sumY;
    perOpponent.push({ opponent: oppId, sumX, sumY, diff: sumY - sumX });
  }
  return { versionXId, versionYId, opponentIds, seeds, perOpponent, totalX, totalY, diff: totalY - totalX, winsX, winsY, changedOrders };
}

export function exportDuelLogJson(log) { return JSON.stringify(log, null, 2); }
export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.format !== 'botarena-duel-log/v1') throw new Error('Not a botarena-duel-log/v1 document');
  if (!Array.isArray(log.orders) || log.orders.length !== 30) throw new Error('Log must hold exactly 30 orders');
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('Log must hold 2 legs (seats swapped)');
  const recomputed = duelLogHash(log);
  return { log, hashOk: recomputed === log.hash, recomputed };
}
export function verifyReplayFromSeed(log) {
  // Re-run the duel from its seed; identical hash proves determinism.
  const rerun = runDuel(botById(log.botX), botById(log.botY), log.seed);
  return { rerun, identical: rerun.hash === log.hash };
}
