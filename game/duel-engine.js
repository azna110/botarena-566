// BotArena duel engine: sealed-bid delivery orders, deterministic from seed.
// Rules: 30 orders (size 1-5, ceiling 8-28), each bot starts each leg with
// 24 capacity, cost 3/unit, valid bid > cost and <= ceiling with enough
// capacity, lowest valid bid wins, Seat A wins ties (fixed, shown in UI),
// winner spends capacity and earns bid-cost. Sequence played twice, seats
// swapped, capacity reset to 24 each leg. No valid bid -> order unfilled.
export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

export function hashSeed(seed) {
  let h = 2166136261 >>> 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function seededRng(seed) {
  let a = hashSeed(seed) || 1;
  return function nextRandom() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function generateOrders(seed) {
  const rnd = seededRng('orders:' + seed);
  return Array.from({ length: ORDERS_PER_DUEL }, (_, i) => ({
    index: i + 1,
    size: 1 + Math.floor(rnd() * 5),
    ceiling: 8 + Math.floor(rnd() * 21),
  }));
}
export function isValidBid(bid, order, capacityLeft) {
  return Number.isInteger(bid) && bid > COST_PER_UNIT * order.size &&
    bid <= order.ceiling && capacityLeft >= order.size;
}
export function explainOutcome(entry) {
  const { order, bidA, bidB, validA, validB, winnerSeat } = entry;
  const cost = COST_PER_UNIT * order.size;
  if (!validA && !validB) return `No valid bid (cost ${cost}, ceiling ${order.ceiling}) — order unfilled, nobody spends capacity.`;
  if (validA && !validB) return `Only Seat A bid validly (${bidA} > cost ${cost}, ≤ ceiling ${order.ceiling}); Seat B passed/invalid.`;
  if (!validA && validB) return `Only Seat B bid validly (${bidB} > cost ${cost}, ≤ ceiling ${order.ceiling}); Seat A passed/invalid.`;
  if (bidA === bidB) return `Equal bids ${bidA} — fixed Seat A priority decides. Winner earns ${bidA - cost}.`;
  const low = Math.min(bidA, bidB);
  return `Lowest valid bid wins: ${low} beats ${Math.max(bidA, bidB)}. Winner earns ${low - cost} (bid − cost ${cost}).`;
}
// A bot is bid(visibleState) -> integer bid or null (pass). visibleState:
// {order, ordersLeft, capacityLeft, opponentCapacityLeft, myScore,
//  opponentScore, seat, leg, history, rng} — rng is seeded per bot+leg.
function playLeg(orders, seatABot, seatBBot, seed, leg) {
  let capA = START_CAPACITY, capB = START_CAPACITY, scoreA = 0, scoreB = 0;
  const entries = [], history = [];
  const rngA = seededRng(`${seed}:${leg}:${seatABot.id}:A`);
  const rngB = seededRng(`${seed}:${leg}:${seatBBot.id}:B`);
  for (const order of orders) {
    const base = { order, ordersLeft: ORDERS_PER_DUEL - order.index, leg, history: [...history] };
    const bidA = seatABot.bid({ ...base, seat: 'A', capacityLeft: capA, opponentCapacityLeft: capB, myScore: scoreA, opponentScore: scoreB, rng: rngA });
    const bidB = seatBBot.bid({ ...base, seat: 'B', capacityLeft: capB, opponentCapacityLeft: capA, myScore: scoreB, opponentScore: scoreA, rng: rngB });
    const validA = isValidBid(bidA, order, capA);
    const validB = isValidBid(bidB, order, capB);
    let winnerSeat = null;
    if (validA && validB) winnerSeat = bidA <= bidB ? 'A' : 'B'; // Seat A tie priority
    else if (validA) winnerSeat = 'A';
    else if (validB) winnerSeat = 'B';
    const cost = COST_PER_UNIT * order.size;
    let profit = 0;
    if (winnerSeat === 'A') { capA -= order.size; profit = bidA - cost; scoreA += profit; }
    if (winnerSeat === 'B') { capB -= order.size; profit = bidB - cost; scoreB += profit; }
    const entry = {
      leg, index: order.index, order: { ...order }, cost,
      botA: seatABot.id, botB: seatBBot.id,
      bidA: bidA ?? null, bidB: bidB ?? null, validA, validB, winnerSeat,
      winnerBot: winnerSeat === 'A' ? seatABot.id : winnerSeat === 'B' ? seatBBot.id : null,
      profit, capAAfter: capA, capBAfter: capB, scoreAAfter: scoreA, scoreBAfter: scoreB,
    };
    entry.why = explainOutcome(entry);
    entries.push(entry); history.push(entry);
  }
  return { leg, seatA: seatABot.id, seatB: seatBBot.id, entries, scoreA, scoreB, capA, capB };
}
export function runDuel(botX, botY, seed) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, botX, botY, seed, 1);
  const leg2 = playLeg(orders, botY, botX, seed, 2); // seats swapped, capacity reset
  const totalX = leg1.scoreA + leg2.scoreB;
  const totalY = leg1.scoreB + leg2.scoreA;
  const log = {
    format: 'botarena-duel-log/v1', seed: String(seed),
    botX: botX.id, botY: botY.id, tiePriority: 'Seat A',
    rules: { orders: 30, startCapacity: 24, costPerUnit: 3 },
    orders, legs: [leg1, leg2], totalX, totalY,
    winner: totalX > totalY ? botX.id : totalY > totalX ? botY.id : 'draw',
  };
  log.hash = duelLogHash(log);
  return log;
}
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 2166136261 >>> 0, h2 = 42424242 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i); h1 = Math.imul(h1, 16777619);
    h2 = (Math.imul(h2 ^ text.charCodeAt(i), 2654435761)) >>> 0;
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}
export function flatEntries(log) {
  // Entries normalised to botX/botY perspective for arena + replay stepping.
  const out = [];
  for (const leg of log.legs) for (const e of leg.entries) {
    const xIsA = e.botA === log.botX;
    out.push({
      ...e, step: out.length + 1,
      bidX: xIsA ? e.bidA : e.bidB, bidY: xIsA ? e.bidB : e.bidA,
      validX: xIsA ? e.validA : e.validB, validY: xIsA ? e.validB : e.validA,
      capXAfter: xIsA ? e.capAAfter : e.capBAfter, capYAfter: xIsA ? e.capBAfter : e.capAAfter,
      scoreXAfter: (e.leg === 1 ? 0 : log.legs[0].scoreA) + (xIsA ? e.scoreAAfter : e.scoreBAfter),
      scoreYAfter: (e.leg === 1 ? 0 : log.legs[0].scoreB) + (xIsA ? e.scoreBAfter : e.scoreAAfter),
    });
  }
  return out;
}
