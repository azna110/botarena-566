// BotArena UI: Arena (live duel), Replay (seed + hash, step, why),
// Leaderboard (round-robin), Version compare, Developer (bot interface,
// duel-log JSON export/import). Every screen is driven by duel-engine.js.
import { runDuel, flatEntries } from './duel-engine.js';
import { REFERENCE_BOTS, botById, BOT_INTERFACE_DOC } from './bot-interface-and-reference-bots.js';
import { runLeaderboard, compareBotVersions, exportDuelLogJson, importDuelLogJson, verifyReplayFromSeed } from './leaderboard-version-compare-log-io.js';

const app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const botOptions = sel => REFERENCE_BOTS.map(b =>
  `<option value="${b.id}" ${b.id === sel ? 'selected' : ''}>${b.name} v${b.version}</option>`).join('');
const state = {
  screen: 'arena', botX: 'taktik-v2', botY: 'sprint', seed: '42',
  log: null, step: 17, playing: false, timer: null,
  cmpX: 'taktik-v1', cmpY: 'taktik-v2',
};
function ensureLog() {
  if (!state.log || state.log.botX !== state.botX || state.log.botY !== state.botY || state.log.seed !== String(state.seed))
    state.log = runDuel(botById(state.botX), botById(state.botY), state.seed);
  return state.log;
}
function botCard(bot, bid, valid, cap, score, isWinner, seatLabel) {
  return `<div class="botcard ${isWinner ? 'winner' : ''}" style="border-top:8px solid ${bot.color}">
    <h2 style="color:${bot.color}">${esc(bot.name)} <span class="ver">v${bot.version} · ${seatLabel}</span></h2>
    <div class="bid">${bid == null ? 'PASS' : bid}<small> ${bid == null ? '' : valid ? 'valid bid' : 'INVALID'}</small></div>
    <div>Capacity left <b>${cap} / 24</b></div>
    <div class="meter"><i style="width:${cap / 24 * 100}%;background:${bot.color}"></i></div>
    <div class="stats"><span>Score <b>${score}</b></span>${isWinner ? '<span class="pos">★ wins order</span>' : ''}</div>
    <div class="sub">${esc(bot.blurb)}</div></div>`;
}
function duelView(bigHash) {
  const log = ensureLog(), entries = flatEntries(log);
  state.step = Math.max(1, Math.min(60, state.step));
  const e = entries[state.step - 1];
  const bx = botById(log.botX), by = botById(log.botY);
  const seatX = e.leg === 1 ? 'Seat A (tie priority)' : 'Seat B';
  const seatY = e.leg === 1 ? 'Seat B' : 'Seat A (tie priority)';
  const tile = en => `<i data-step="${en.step}" title="Leg ${en.leg} #${en.index}"
    class="${en.winnerBot === log.botX ? 'x' : en.winnerBot === log.botY ? 'y' : 'none'} ${en.step === state.step ? 'cur' : ''}">${en.index}</i>`;
  const tl1 = entries.slice(0, 30).map(tile).join('');
  const tl2 = entries.slice(30).map(tile).join('');
  return `
  <div class="controls">
    <label>Bot A (X)<select id="botX">${botOptions(state.botX)}</select></label>
    <label>Bot B (Y)<select id="botY">${botOptions(state.botY)}</select></label>
    <label>Seed<input id="seed" value="${esc(state.seed)}" size="8"></label>
    <button class="act" id="run">▶ Run duel</button>
    <button class="ghost" id="back">◀ Step back</button>
    <button class="ghost" id="play">${state.playing ? '⏸ Pause' : '▶ Play'}</button>
    <button class="ghost" id="fwd">Step forward ▶</button>
    <div class="seedhash ${bigHash ? 'big' : ''}">seed <span>${esc(log.seed)}</span> · log hash <span>${log.hash}</span></div>
  </div>
  <h1>Leg ${e.leg} of 2 ${e.leg === 2 ? '(seats swapped, capacity reset to 24)' : ''} — order ${e.index} / 30 · step ${e.step} / 60</h1>
  <div class="duel">
    ${botCard(bx, e.bidX, e.validX, e.capXAfter, e.scoreXAfter, e.winnerBot === log.botX, seatX)}
    <div class="ordercard"><div>DELIVERY ORDER #${e.index}</div>
      <div class="big">size ${e.order.size}</div>
      <div>ceiling <b>${e.order.ceiling}</b> pts</div>
      <div>cost 3 × ${e.order.size} = <b>${e.cost}</b></div>
      <div>valid bid: ${e.cost + 1}–${e.order.ceiling}</div>
      <div style="margin-top:10px;font-size:22px">${e.winnerBot ? `Winner: <b>${esc(botById(e.winnerBot).name)}</b><br>profit +${e.profit}` : '<b>Unfilled</b><br>no valid bid'}</div>
      <div style="margin-top:10px">Total so far<br><b style="font-size:26px">${e.scoreXAfter} — ${e.scoreYAfter}</b></div>
    </div>
    ${botCard(by, e.bidY, e.validY, e.capYAfter, e.scoreYAfter, e.winnerBot === log.botY, seatY)}
  </div>
  <div class="why">Why: ${esc(e.why)}</div>
  <div>Leg 1 — ${esc(bx.name)} in Seat A</div><div class="timeline">${tl1}</div>
  <div>Leg 2 — seats swapped, ${esc(by.name)} in Seat A</div><div class="timeline">${tl2}</div>
  <div class="sub">Final after both legs: <b>${esc(bx.name)} ${log.totalX} — ${log.totalY} ${esc(by.name)}</b> ·
  ${log.winner === 'draw' ? 'Draw' : 'Winner: <b>' + esc(botById(log.winner).name) + ' v' + botById(log.winner).version + '</b>'} ·
  click any order tile to jump. Blue = ${esc(bx.name)}, orange = ${esc(by.name)}, grey = unfilled.</div>`;
}
function renderArena() { app.innerHTML = duelView(false); wireDuel(); }
function renderReplay() {
  const log = ensureLog();
  const v = verifyReplayFromSeed(log);
  app.innerHTML = `<h1>Replay from seed</h1>
  <div class="sub">Re-running seed + bots through the engine reproduces the log exactly:
  <b class="${v.identical ? 'pos' : 'neg'}">${v.identical ? '✓ identical hash ' + v.rerun.hash : '✗ MISMATCH'}</b>.
  Step order by order; “Why” explains every win/loss.</div>` + duelView(true);
  wireDuel();
}
function wireDuel() {
  const q = id => document.getElementById(id);
  q('run').onclick = () => { state.botX = q('botX').value; state.botY = q('botY').value; state.seed = q('seed').value || '42'; state.log = null; state.step = 1; render(); };
  q('back').onclick = () => { state.step--; render(); };
  q('fwd').onclick = () => { state.step++; render(); };
  q('play').onclick = () => {
    state.playing = !state.playing;
    clearInterval(state.timer);
    if (state.playing) state.timer = setInterval(() => {
      if (state.step >= 60) { state.playing = false; clearInterval(state.timer); }
      else state.step++;
      render();
    }, 650);
    render();
  };
  app.querySelectorAll('.timeline i').forEach(el => el.onclick = () => { state.step = +el.dataset.step; render(); });
}
function renderLeaderboard() {
  const { seeds, rows } = runLeaderboard();
  app.innerHTML = `<h1>Leaderboard — round-robin</h1>
  <div class="sub">All ${REFERENCE_BOTS.length} built-in bots, every pair, seeds ${seeds.join(', ')}.
  Each duel plays both seat orders (leg 2 swaps seats, capacity resets to 24).
  League points: 3 win · 1 draw · 0 loss.</div>
  <table><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score / duel</th><th>For–Against</th></tr>
  ${rows.map((r, i) => `<tr class="${i === 0 ? 'top' : ''}"><td>${i + 1}</td>
    <td><b style="color:${r.bot.color}">${esc(r.bot.name)}</b> v${r.bot.version}<br><small>${esc(r.bot.blurb)}</small></td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td><b>${r.points}</b></td><td>${r.avgScore.toFixed(1)}</td><td>${r.scoreFor}–${r.scoreAgainst}</td></tr>`).join('')}
  </table>`;
}
function renderCompare() {
  const opponents = ['sprint', 'marge', 'zufall-fix'];
  const seeds = [11, 42, 777, 2026, 5];
  const c = compareBotVersions(state.cmpX, state.cmpY, opponents, seeds);
  const bx = botById(state.cmpX), by = botById(state.cmpY);
  app.innerHTML = `<h1>Version comparison</h1>
  <div class="sub">Same three opponents, same seeds (${seeds.join(', ')}) — only the bot version changes.</div>
  <div class="controls">
    <label>Version X<select id="cmpX">${botOptions(state.cmpX)}</select></label>
    <label>Version Y<select id="cmpY">${botOptions(state.cmpY)}</select></label>
    <button class="act" id="cmpRun">Compare</button>
    <div class="seedhash">${esc(bx.name)} v${bx.version} <span>${c.totalX}</span> vs ${esc(by.name)} v${by.version} <span>${c.totalY}</span>
    · Δ <span class="${c.diff >= 0 ? 'pos' : 'neg'}">${c.diff >= 0 ? '+' : ''}${c.diff}</span> · duel wins ${c.winsX} vs ${c.winsY}</div>
  </div>
  <table><tr><th>Opponent</th><th>${esc(bx.name)} v${bx.version} total</th><th>${esc(by.name)} v${by.version} total</th><th>Difference (Y−X)</th></tr>
  ${c.perOpponent.map(p => `<tr><td><b>${esc(botById(p.opponent).name)}</b></td><td>${p.sumX}</td><td>${p.sumY}</td>
    <td class="${p.diff >= 0 ? 'pos' : 'neg'}">${p.diff >= 0 ? '+' : ''}${p.diff}</td></tr>`).join('')}</table>
  <h1 style="font-size:24px;margin-top:18px">Orders where the result changed (${c.changedOrders.length})</h1>
  <table><tr><th>Opponent</th><th>Seed</th><th>Leg/#</th><th>Size/Ceiling</th><th>Bid X → Y</th><th>Outcome X → Y</th><th>Profit X → Y</th></tr>
  ${c.changedOrders.slice(0, 14).map(o => `<tr><td>${esc(botById(o.opponent).name)}</td><td>${o.seed}</td>
    <td>${o.leg}/${o.index}</td><td>${o.size} / ${o.ceiling}</td><td>${o.bidX ?? 'pass'} → ${o.bidY ?? 'pass'}</td>
    <td>${o.outcomeX} → ${o.outcomeY}</td><td>${o.profitX} → ${o.profitY}</td></tr>`).join('')}
  </table><div class="sub">Showing first 14 of ${c.changedOrders.length} changed orders.</div>`;
  document.getElementById('cmpRun').onclick = () => {
    state.cmpX = document.getElementById('cmpX').value;
    state.cmpY = document.getElementById('cmpY').value; render();
  };
}
function renderDev() {
  const log = ensureLog();
  app.innerHTML = `<h1>Developer</h1>
  <div class="grid2">
   <div class="card"><h2>Bot interface</h2>
    <div class="sub">A bot is a JS function of the visible state returning an integer bid or null (pass).
    Deterministic only: use <code>state.rng()</code>, never Math.random / Date.now.</div>
    <pre>${esc(BOT_INTERFACE_DOC)}</pre></div>
   <div class="card"><h2>Duel log JSON export / import</h2>
    <div class="sub">Current duel: seed <b>${esc(log.seed)}</b> · hash <b>${log.hash}</b> ·
    ${esc(botById(log.botX).name)} ${log.totalX} — ${log.totalY} ${esc(botById(log.botY).name)}</div>
    <textarea id="logJson">${esc(exportDuelLogJson(log))}</textarea>
    <div class="controls" style="margin-top:10px">
      <button class="act" id="exportBtn">Export / download JSON</button>
      <button class="ghost" id="importBtn">Import &amp; verify hash</button>
      <span id="importMsg"></span></div>
    <div class="sub">Import validates format, 30 orders, 2 legs, and recomputes the log hash;
    a verified import opens in Replay.</div></div>
  </div>`;
  document.getElementById('exportBtn').onclick = () => {
    const blob = new Blob([exportDuelLogJson(ensureLog())], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `botarena-duel-seed-${log.seed}.json`; a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById('importBtn').onclick = () => {
    const msg = document.getElementById('importMsg');
    try {
      const { log: imported, hashOk } = importDuelLogJson(document.getElementById('logJson').value);
      if (!hashOk) { msg.innerHTML = '<span class="neg">✗ hash mismatch — log was altered</span>'; return; }
      state.botX = imported.botX; state.botY = imported.botY; state.seed = imported.seed;
      state.log = imported; state.step = 1; state.screen = 'replay'; syncTabs(); render();
    } catch (err) { msg.innerHTML = `<span class="neg">✗ ${esc(err.message)}</span>`; }
  };
}
function syncTabs() {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.screen === state.screen));
}
function render() {
  syncTabs();
  ({ arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard, compare: renderCompare, dev: renderDev })[state.screen]();
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { state.screen = b.dataset.screen; render(); });

// Screenshot / deep-link presets: ?shot=arena|replay|leaderboard|compare&seed=42&step=17
const params = new URLSearchParams(location.search);
if (params.get('seed')) state.seed = params.get('seed');
if (params.get('step')) state.step = +params.get('step');
const shot = params.get('shot');
if (shot) state.screen = { arena: 'arena', replay: 'replay', leaderboard: 'leaderboard', compare: 'compare', dev: 'dev' }[shot] || 'arena';
render();
