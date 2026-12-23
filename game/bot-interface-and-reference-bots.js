// Bot interface: a bot is { id, name, version, blurb, bid(state) } where
// bid returns an integer bid or null to pass. state = { order:{index,size,
// ceiling}, ordersLeft, capacityLeft, opponentCapacityLeft, myScore,
// opponentScore, seat, leg, history, rng }. Deterministic: use state.rng,
// never Math.random or the wall clock, so seed+ bots => identical log.
import { COST_PER_UNIT } from './duel-engine.js';

function clampBid(state, target) {
  const { order, capacityLeft } = state;
  const cost = COST_PER_UNIT * order.size;
  if (capacityLeft < order.size || order.ceiling <= cost) return null;
  const bid = Math.max(cost + 1, Math.min(order.ceiling, Math.round(target)));
  return bid > cost ? bid : null;
}
// Shadow price of one capacity unit: scarce capacity must earn more.
// Future demand averages 3 units/order; if capacity covers little of it,
// each unit spent now likely displaces a profitable future order.
function capacityShadowPrice(state) {
  const futureDemand = Math.max(1, state.ordersLeft * 3);
  const cover = state.capacityLeft / futureDemand; // 24/(29*3)=0.28 at start
  if (state.ordersLeft === 0) return 0;
  // Capacity is very scarce (24 vs ~90 units of demand), so a unit spent
  // cheaply displaces a ~2/unit-margin future order: shadow starts ~1.9.
  return Math.max(0, 3.4 - cover * 5.5);
}
function opponentBidModel(state) {
  // Revealed bids from this leg: opponent margin-per-unit distribution
  // plus how often the opponent passes / bids invalidly at all.
  const margins = [];
  let passes = 0;
  for (const e of state.history) {
    const oppBid = state.seat === 'A' ? e.bidB : e.bidA;
    const oppValid = state.seat === 'A' ? e.validB : e.validA;
    if (oppValid && oppBid != null) margins.push((oppBid - e.cost) / e.order.size);
    else passes++;
  }
  return { margins, passRate: state.history.length ? passes / state.history.length : 0.15 };
}
// Expected-profit bidder: try every legal bid, estimate P(win) from the
// opponent model (prior when no history), value profit minus the shadow
// cost of the capacity spent, and bid the argmax. Pass if best EV <= 0.
function expectedProfitBid(state, aggression = 1) {
  const { order, capacityLeft } = state;
  const cost = COST_PER_UNIT * order.size;
  if (capacityLeft < order.size || order.ceiling <= cost) return null;
  const shadow = capacityShadowPrice(state) * order.size;
  const { margins, passRate } = opponentBidModel(state);
  const seatBonus = state.seat === 'A' ? 0.04 : -0.04; // Seat A wins ties
  let best = null, bestEv = 0.02;
  for (let bid = cost + 1; bid <= order.ceiling; bid++) {
    const marginPerUnit = (bid - cost) / order.size;
    let pWin;
    if (margins.length >= 3) {
      const beaten = margins.filter(m => marginPerUnit < m).length;
      const tied = margins.filter(m => Math.abs(marginPerUnit - m) < 1e-9).length;
      const pBeatBid = (beaten + (state.seat === 'A' ? tied : 0)) / margins.length;
      // Win outright if opponent passes, else must undercut their margin.
      // A bid far above every observed margin therefore has pWin ~ passRate,
      // not a fat Laplace tail — bidding the ceiling on a size-1 order is
      // only right when the opponent usually passes.
      pWin = passRate + (1 - passRate) * pBeatBid;
    } else {
      // Prior: opponent margin/unit ~ centred near 1.6, steep falloff.
      pWin = 0.12 + 0.88 / (1 + Math.exp((marginPerUnit - 1.6) * 3.2));
    }
    pWin = Math.min(0.98, Math.max(0.02, pWin + seatBonus));
    // Endgame: unused capacity is worthless, so shade bids down late.
    const lateShade = state.ordersLeft <= 3 ? 0.55 : state.ordersLeft <= 7 ? 0.8 : 1;
    const ev = pWin * ((bid - cost) * aggression - shadow * lateShade);
    if (ev > bestEv) { bestEv = ev; best = bid; }
  }
  return best;
}

export const REFERENCE_BOTS = [
  {
    id: 'sprint', name: 'Sprint', version: '1.0', color: '#ff7a59',
    blurb: 'Bids cost+1..2 to win volume early; starves late.',
    bid(state) {
      const cost = COST_PER_UNIT * state.order.size;
      return clampBid(state, cost + (state.order.size >= 4 ? 2 : 1));
    },
  },
  {
    id: 'marge', name: 'Marge', version: '1.0', color: '#ffd166',
    blurb: 'Holds out for ~2.2 margin per unit; passes thin orders.',
    bid(state) {
      const cost = COST_PER_UNIT * state.order.size;
      const target = cost + Math.ceil(2.2 * state.order.size);
      if (target > state.order.ceiling && state.ordersLeft > 4) return null;
      return clampBid(state, Math.min(target, state.order.ceiling));
    },
  },
  {
    id: 'taktik-v1', name: 'Taktik', version: '1.0', color: '#4cc9f0',
    blurb: 'Adapts margin to capacity left vs orders left (fixed table).',
    bid(state) {
      const ratio = state.capacityLeft / Math.max(1, state.ordersLeft);
      const margin = ratio > 1.6 ? 0.8 : ratio > 0.9 ? 1.5 : ratio > 0.45 ? 2.3 : 3.1;
      const cost = COST_PER_UNIT * state.order.size;
      return clampBid(state, cost + Math.max(1, Math.round(margin * state.order.size)));
    },
  },
  {
    id: 'taktik-v2', name: 'Taktik', version: '2.0', color: '#4361ee',
    blurb: 'Expected-profit search + opponent model + capacity shadow price.',
    bid(state) { return expectedProfitBid(state, 1); },
  },
  {
    id: 'orion', name: 'Orion', version: '1.0', color: '#b388ff',
    blurb: 'Expected-profit, greedier: values profit 15% higher, bids higher.',
    bid(state) { return expectedProfitBid(state, 1.15); },
  },
  {
    id: 'zufall-fix', name: 'Zufall-fix', version: '1.0', color: '#8ac926',
    blurb: 'Seeded pseudo-random margin 0.3–3.0/unit. Same seed, same bids.',
    bid(state) {
      const cost = COST_PER_UNIT * state.order.size;
      if (state.rng() < 0.12) return null;
      return clampBid(state, cost + Math.max(1, Math.round((0.3 + state.rng() * 2.7) * state.order.size)));
    },
  },
];
export function botById(id) { return REFERENCE_BOTS.find(b => b.id === id) || REFERENCE_BOTS[0]; }
export const BOT_INTERFACE_DOC = `// Add a bot: push an object like this into REFERENCE_BOTS
// (game/bot-interface-and-reference-bots.js), or register at runtime:
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: '0.1',
  bid(state) {
    // state.order {index,size,ceiling}; state.capacityLeft;
    // state.ordersLeft; state.history (revealed bids);
    // state.rng() seeded — never Math.random / Date.now.
    const cost = 3 * state.order.size;
    if (state.capacityLeft < state.order.size) return null; // pass
    return Math.min(state.order.ceiling, cost + 2);          // or null
  },
};`;
