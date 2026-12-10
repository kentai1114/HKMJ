// 港式麻雀模擬：四個 AI 用 engine.js 打足 N 圈，自動檢查有冇出錯
// 用法：node test/simulate.js [圈數=12] [seed=1]
'use strict';
const MJ = require('../engine.js');

const ROUNDS = +(process.argv[2] || 12);
let seed = +(process.argv[3] || 1);
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const RULES = { minFan: 3, extraFan: 1 };
// 可以用 TUNE='{"perOpp":0.04}' 試唔同防守參數
if (process.env.TUNE) Object.assign(MJ.TUNE, JSON.parse(process.env.TUNE));
if (process.env.STYLE) Object.assign(MJ.STYLE_WEIGHT, JSON.parse(process.env.STYLE)); // 3 番起糊、無花 1 番
const PLAYERS = [
  { name: 'P0 平衡', style: 'balance', mode: 'fan' },
  { name: 'P1 進攻', style: 'attack', mode: 'fan' },
  { name: 'P2 防守', style: 'defense', mode: 'fan' },
  { name: 'P3 純效率', style: 'balance', mode: 'efficiency' },
];
const N = (t) => MJ.tileName(t);
const handStr = (h) => { const a = []; for (let t = 0; t < 34; t++) for (let k = 0; k < h[t]; k++) a.push(N(t)); return a.join(' '); };

// ---------- 獨立食糊檢查（用嚟對照引擎）----------
function completeStd(c, sets) {
  // 窮舉：sets 組面子 + 1 對
  for (let i = 0; i < 34; i++) if (c[i] >= 2) {
    c[i] -= 2; const ok = setsOnly(c, sets); c[i] += 2; if (ok) return true;
  }
  return false;
}
function setsOnly(c, sets) {
  let i = 0; while (i < 34 && !c[i]) i++;
  if (i === 34) return sets === 0;
  if (sets === 0) return false;
  if (c[i] >= 3) { c[i] -= 3; const ok = setsOnly(c, sets - 1); c[i] += 3; if (ok) return true; }
  if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
    c[i]--; c[i + 1]--; c[i + 2]--; const ok = setsOnly(c, sets - 1); c[i]++; c[i + 1]++; c[i + 2]++; if (ok) return true;
  }
  return false;
}
function completeKokushi(c) {
  let pair = false;
  for (const t of MJ.TERMINALS_HONORS) { if (!c[t]) return false; if (c[t] >= 2) pair = true; }
  return pair && c.reduce((a, b) => a + b, 0) === 14;
}

// ---------- 統計 ----------
const DUMPED = [];
const stats = {
  hands: 0, draws: 0, analyzeCalls: 0, maxMs: 0, totalMs: 0,
  errors: [], warnings: [], samples: {},
  wins: [0, 0, 0, 0], tsumo: [0, 0, 0, 0], dealIn: [0, 0, 0, 0], points: [0, 0, 0, 0],
  fanHist: {}, routeHist: {}, calls: { pung: 0, chow: 0, kong: 0, ckong: 0, addkong: 0 },
  calib: {}, brokeTenpai: 0, brokeTenpaiDef: 0, brokeBy: [0, 0, 0, 0], thirdDragonFed: 0, minFanMisses: 0,
};
function note(kind, msg) {
  stats.samples[kind] = stats.samples[kind] || [];
  if (stats.samples[kind].length < 4) stats.samples[kind].push(msg);
}
function timed(fn) {
  const t0 = process.hrtime.bigint();
  const r = fn();
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  stats.analyzeCalls++; stats.totalMs += ms; if (ms > stats.maxMs) stats.maxMs = ms;
  return r;
}

// ---------- 一鋪牌 ----------
function playHand(dealer, roundWind, handNo) {
  const wall = [];
  for (let t = 0; t < 34; t++) for (let k = 0; k < 4; k++) wall.push(t);
  for (let i = wall.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [wall[i], wall[j]] = [wall[j], wall[i]]; }
  const ps = PLAYERS.map((cfg, i) => ({ ...cfg, i, hand: new Array(34).fill(0), melds: [], seat: 27 + ((i - dealer + 4) % 4) }));
  const river = new Array(34).fill(0);
  const discards = []; // 由舊到新，冇人食嘅打出牌（現物用）
  for (let r = 0; r < 13; r++) for (let k = 0; k < 4; k++) ps[(dealer + k) % 4].hand[wall.pop()]++;

  const ctx = (p, hand) => ({
    hand: hand || p.hand, melds: p.melds, seen: river, recent: discards.slice(-12),
    opp: [ps[(p.i + 3) % 4].melds, ps[(p.i + 2) % 4].melds, ps[(p.i + 1) % 4].melds], // 上家、對家、下家
    seatWind: p.seat, roundWind, minFan: RULES.minFan, extraFan: RULES.extraFan,
    mode: p.mode, style: p.style, stage: 'auto', allowSevenPairs: false,
  });
  const conserve = (where) => {
    let n = wall.length;
    for (const p of ps) { n += p.hand.reduce((a, b) => a + b, 0); for (const m of p.melds) n += m.tiles.length; }
    n += river.reduce((a, b) => a + b, 0);
    if (n !== 136) stats.errors.push(`鋪 ${handNo} ${where}：牌數 ${n} ≠ 136`);
  };
  const crossCheck = (p, winInfo) => {
    const sets = 4 - p.melds.length;
    const indep = completeStd(p.hand.slice(), sets) || (p.melds.length === 0 && completeKokushi(p.hand));
    if (!!winInfo !== indep) {
      stats.errors.push(`鋪 ${handNo} ${p.name} 食糊判斷唔一致：引擎=${!!winInfo} 獨立=${indep} 手牌 ${handStr(p.hand)}`);
    }
  };
  const settle = (winner, from, fan, how) => {
    const capped = Math.min(fan, 13);
    const base = MJ.payout(Math.min(capped, 10));
    const P = stats.points;
    if (from === null) { for (const q of ps) if (q !== winner) P[q.i] -= base / 2; P[winner.i] += base * 1.5; }
    else { P[from.i] -= base; P[winner.i] += base; stats.dealIn[from.i]++; }
    stats.wins[winner.i]++; if (from === null) stats.tsumo[winner.i]++;
    const k = capped >= 13 ? '爆棚' : capped + '番';
    stats.fanHist[k] = (stats.fanHist[k] || 0) + 1;
    return { winner: winner.i, how };
  };

  // 13 隻時嘅「而家價值」（攻擊）
  const waitingScore = (p) => {
    const r = timed(() => MJ.analyze(ctx(p)));
    if (r.kind !== 'waiting') { stats.errors.push(`鋪 ${handNo} ${p.name} 13 隻狀態唔係 waiting：${r.kind}`); return 0; }
    return p.mode === 'efficiency' ? -(r.summary.std.shanten * 1000) + r.summary.std.ukeire : r.summary.score;
  };
  const discardScore = (p, hand) => {
    const r = timed(() => MJ.analyze(ctx(p, hand)));
    if (r.kind !== 'discard') return -Infinity;
    const o = r.options[0];
    return p.mode === 'efficiency' ? -(o.std.shanten * 1000) + o.std.ukeire : o.attack;
  };

  let turn = dealer;
  let drawn = true; // 莊家起手 14 隻
  ps[dealer].hand[wall.pop()]++;
  let afterKong = false;
  for (let guard = 0; guard < 400; guard++) {
    const p = ps[turn];
    conserve('摸牌後');
    // 自摸？
    const w = MJ.checkWin(ctx(p));
    crossCheck(p, w);
    if (w) {
      let fan = w.fan.secured;
      if (fan < 13) fan += afterKong ? 2 : 1;                 // 槓上自摸 +2／自摸 +1
      if (fan < 13 && wall.length === 0) fan += 1;            // 海底撈月
      if (fan >= RULES.minFan) {
        stats.routeHist[w.route.name.replace(/（.*）/, '')] = (stats.routeHist[w.route.name.replace(/（.*）/, '')] || 0) + 1;
        return settle(p, null, fan, '自摸');
      }
      stats.minFanMisses++;
      note('食糊但唔夠番', `${p.name} ${handStr(p.hand)} 得 ${fan} 番`);
    }
    afterKong = false;

    // 暗槓／加槓
    let kongDone = false;
    for (let t = 0; t < 34 && !kongDone && wall.length > 0; t++) {
      const pung = p.melds.find(m => m.type === 'pung' && m.tiles[0] === t);
      if (!(p.hand[t] === 4 || (pung && p.hand[t] >= 1))) continue;
      const beforeR = timed(() => MJ.analyze(ctx(p)));
      if (beforeR.kind !== 'discard') continue;
      const before = beforeR.options[0].attack;
      const h2 = p.hand.slice();
      let melds2;
      if (pung) { h2[t] -= 1; melds2 = p.melds.map(m => (m === pung ? { type: 'kong', tiles: [t, t, t, t] } : m)); }
      else { h2[t] -= 4; melds2 = p.melds.concat([{ type: 'kong', tiles: [t, t, t, t], concealed: true }]); }
      const r2 = timed(() => MJ.analyze({ ...ctx(p, h2), melds: melds2 }));
      if (r2.kind !== 'waiting') { stats.errors.push(`鋪 ${handNo} 槓後狀態 ${r2.kind}`); continue; }
      if (r2.summary.score >= before * 0.95) {
        p.hand = h2; p.melds = melds2; kongDone = true;
        stats.calls[pung ? 'addkong' : 'ckong']++;
      }
    }
    if (kongDone) { p.hand[wall.shift()]++; afterKong = true; continue; } // 由牌尾補牌

    // 匯出部分狀態，俾瀏覽器測試介面用
    if (process.env.DUMP && p.i === 0 && rnd() < 0.12) {
      DUMPED.push({ hand: p.hand.slice(), melds: p.melds.map(m => ({ ...m, fromHand: [] })), seen: river.slice(),
        opp: [ps[3].melds, ps[2].melds, ps[1].melds].map(ms => ms.map(m => ({ ...m, fromSeen: [] }))) });
    }
    // 打牌
    const res = timed(() => MJ.analyze(ctx(p)));
    if (res.kind !== 'discard') { stats.errors.push(`鋪 ${handNo} ${p.name} 打牌時狀態 ${res.kind}，手牌 ${handStr(p.hand)}，副露 ${p.melds.length}`); return null; }
    const choice = res.options[0];
    if (!p.hand[choice.tile]) { stats.errors.push(`鋪 ${handNo} 建議打一隻手上冇嘅牌 ${N(choice.tile)}`); return null; }
    try { MJ.explain(choice, ctx(p)); } catch (e) { stats.errors.push('explain 出錯：' + e.message); }
    // 叫糊中拆聽？
    const tenpaiOpt = res.options.find(o => o.std.shanten === 0);
    if (tenpaiOpt && choice.std.shanten > 0 && choice.best.shanten > 0) {
      stats.brokeTenpai++; stats.brokeBy[p.i]++;
      if (choice.defPenalty < tenpaiOpt.defPenalty) {
        stats.brokeTenpaiDef++;
        if (p.i === 0) note('平衡型為防守拆聽', `${p.name} 打 ${N(choice.tile)}（危險${choice.danger.level}）唔打 ${N(tenpaiOpt.tile)}（危險${tenpaiOpt.danger.level}，${tenpaiOpt.danger.reasons[0]}）；進度 ${MJ.stageText(res.stage)}，叫糊入章 ${tenpaiOpt.std.ukeire}；攻 ${choice.attack.toFixed(2)} vs ${tenpaiOpt.attack.toFixed(2)}，扣 ${choice.defPenalty.toFixed(2)} vs ${tenpaiOpt.defPenalty.toFixed(2)}`);
      }
      else note('叫糊都拆', `${p.name} 打 ${N(choice.tile)}（${choice.best.route.name} ${choice.best.shanten} 向聽），可以打 ${N(tenpaiOpt.tile)} 叫糊；手牌 ${handStr(p.hand)}`);
    }
    // 打第三隻三元牌俾碰咗兩組三元嘅人？
    if (choice.tile >= 31) {
      const unseen = 4 - p.hand[choice.tile] - river[choice.tile] - ps.reduce((a, q) => a + q.melds.reduce((b, m) => b + m.tiles.filter(x => x === choice.tile).length, 0), 0);
      for (const q of ps) if (unseen > 0 && q !== p && q.melds.filter(m => m.tiles[0] >= 31 && m.type !== 'chow').length >= 2 && !q.melds.some(m => m.tiles[0] === choice.tile)) {
        stats.thirdDragonFed++; note('打第三隻三元', `${p.name} 打 ${N(choice.tile)}（仲有 ${unseen} 隻未見），${q.name} 已碰兩組三元；手牌 ${handStr(p.hand)}；佢評 ${choice.danger.level}；其他選擇 ${res.options.slice(1, 4).map(o => N(o.tile) + o.danger.level).join(' ')}`);
      }
    }
    const t = choice.tile;
    p.hand[t]--; river[t]++;
    conserve('打牌後');

    // 校正：記低呢隻牌嘅危險度同有冇出銃（用全部四家打出嘅牌）
    const allOpt = res.options.find(o => o.tile === t);
    const bucket = res.seenTotal < 20 ? 'A<20' : res.seenTotal < 35 ? 'B20-34' : res.seenTotal < 50 ? 'C35-49' : res.seenTotal < 65 ? 'D50-64' : 'E65+';
    const ck = bucket + '/' + allOpt.danger.level;
    stats.calib[ck] = stats.calib[ck] || { n: 0, hit: 0, pred: 0, raw: 0 };
    stats.calib[ck].n++; stats.calib[ck].pred += allOpt.dealIn; stats.calib[ck].raw += allOpt.danger.score;
    // 現物校正：呢隻牌最近有冇人打過
    let gAge = -1;
    for (let a = 0; a < Math.min(discards.length, 8); a++) if (discards[discards.length - 1 - a] === t) { gAge = a; break; }
    const gk = 'G' + (gAge < 0 ? '-' : gAge < 2 ? '0-1' : gAge < 4 ? '2-3' : '4-7') + '/' + bucket.slice(0, 1);
    stats.calib[gk] = stats.calib[gk] || { n: 0, hit: 0, pred: 0, raw: 0 };
    stats.calib[gk].n++; stats.calib[gk].pred += allOpt.dealIn; stats.calib[gk].raw += allOpt.danger.score;
    let hitHere = false;
    for (let k = 1; k <= 3; k++) {
      const q = ps[(turn + k) % 4]; const h = q.hand.slice(); h[t]++;
      const wq = MJ.checkWin(ctx(q, h)); if (wq && wq.fan.secured >= RULES.minFan) hitHere = true;
    }
    if (hitHere) { stats.calib[ck].hit++; stats.calib[gk].hit++; }

    // 食糊（截糊：由下家開始）
    for (let k = 1; k <= 3; k++) {
      const q = ps[(turn + k) % 4];
      const h = q.hand.slice(); h[t]++;
      const wq = MJ.checkWin(ctx(q, h));
      if (wq && wq.fan.secured >= RULES.minFan) {
        river[t]--; q.hand = h;
        crossCheck(q, wq);
        stats.routeHist[wq.route.name.replace(/（.*）/, '')] = (stats.routeHist[wq.route.name.replace(/（.*）/, '')] || 0) + 1;
        return settle(q, p, wq.fan.secured, '食 ' + N(t));
      }
    }
    discards.push(t); // 冇人食 → 之後當現物
    if (wall.length === 0) return { winner: null, how: '流局' };

    // 碰／槓（任何人）
    let claimed = false;
    for (let k = 1; k <= 3 && !claimed; k++) {
      const q = ps[(turn + k) % 4];
      if (q.hand[t] < 2 || q.melds.length >= 4) continue;
      const before = waitingScore(q);
      const h = q.hand.slice(); h[t] -= 2;
      const after = discardScore({ ...q, melds: q.melds.concat([{ type: 'pung', tiles: [t, t, t] }]) }, h);
      if (after > before) {
        river[t]--; q.hand = h; q.melds = q.melds.concat([{ type: 'pung', tiles: [t, t, t] }]);
        stats.calls.pung++; turn = q.i; claimed = true;
      }
    }
    // 上（只有下家）
    if (!claimed && t < 27) {
      const q = ps[(turn + 1) % 4];
      const n = t % 9; let best = null;
      const before = q.melds.length < 4 ? waitingScore(q) : Infinity;
      for (const s of [n - 2, n - 1, n]) {
        if (s < 0 || s > 6) continue;
        const tiles = [s, s + 1, s + 2].map(x => t - n + x);
        const need = tiles.filter(x => x !== t);
        if (need.some(x => !q.hand[x]) || (need[0] === need[1] && q.hand[need[0]] < 2)) continue;
        const h = q.hand.slice(); for (const x of need) h[x]--;
        const sc = discardScore({ ...q, melds: q.melds.concat([{ type: 'chow', tiles }]) }, h);
        if (sc > before && (!best || sc > best.sc)) best = { sc, h, tiles };
      }
      if (best) {
        river[t]--; q.hand = best.h; q.melds = q.melds.concat([{ type: 'chow', tiles: best.tiles }]);
        stats.calls.chow++; turn = q.i; claimed = true;
      }
    }
    if (claimed) continue; // 碰／上咗嘅人直接打牌，唔摸
    // 下一家摸牌
    turn = (turn + 1) % 4;
    if (wall.length === 0) return { winner: null, how: '流局' };
    ps[turn].hand[wall.pop()]++;
  }
  stats.errors.push(`鋪 ${handNo} 超過 400 步`);
  return null;
}

// ---------- 打 N 圈 ----------
const WIND = ['東', '南', '西', '北'];
let dealer = 0, roundIdx = 0, passes = 0, handNo = 0;
const t0 = Date.now();
const log = [];
while (roundIdx < ROUNDS * 1 && handNo < 400) {
  handNo++;
  const roundWind = 27 + (roundIdx % 4);
  const r = playHand(dealer, roundWind, handNo);
  stats.hands++;
  if (!r) { log.push(`鋪 ${handNo}：出錯中止`); }
  else if (r.winner === null) { stats.draws++; }
  log.push(`第${roundIdx + 1}圈(${WIND[roundIdx % 4]}) 莊 P${dealer}：` + (r && r.winner !== null ? `P${r.winner} ${r.how}` : '流局'));
  const keep = r && (r.winner === dealer || r.winner === null); // 莊家食糊或者流局 → 連莊
  if (!keep) { dealer = (dealer + 1) % 4; passes++; if (passes % 4 === 0) roundIdx++; }
  if (handNo % 10 === 0) process.stderr.write(`…${handNo} 鋪，第 ${roundIdx + 1} 圈\n`);
}
const secs = ((Date.now() - t0) / 1000).toFixed(0);

console.log(`\n===== 模擬結果：${ROUNDS} 圈，${stats.hands} 鋪，用咗 ${secs} 秒 =====`);
console.log(`流局 ${stats.draws} 鋪（${(100 * stats.draws / stats.hands).toFixed(0)}%）`);
for (let i = 0; i < 4; i++) {
  console.log(`${PLAYERS[i].name}：食糊 ${stats.wins[i]}（自摸 ${stats.tsumo[i]}），出銃 ${stats.dealIn[i]}，分數 ${stats.points[i]}`);
}
console.log('番數分佈', stats.fanHist);
console.log('食糊牌型', stats.routeHist);
console.log('碰上槓', stats.calls);
console.log(`引擎分析 ${stats.analyzeCalls} 次，平均 ${(stats.totalMs / stats.analyzeCalls).toFixed(1)} ms，最慢 ${stats.maxMs.toFixed(0)} ms`);
console.log(`叫糊都拆聽 ${stats.brokeTenpai} 次（其中 ${stats.brokeTenpaiDef} 次係為咗防守），每人：${stats.brokeBy.join('/')}`);
console.log(`打第三隻三元俾人 ${stats.thirdDragonFed} 次；食糊但唔夠番 ${stats.minFanMisses} 次`);
if (process.argv.includes('--calib')) {
  console.log('\n危險度校正（實際出銃率 vs 引擎估計）');
  for (const k of Object.keys(stats.calib).sort()) {
    const c = stats.calib[k];
    console.log(`  ${k} n=${c.n} hit=${c.hit} pred=${c.pred.toFixed(3)} raw=${c.raw.toFixed(2)}`);
  }
}
console.log(`\n錯誤 ${stats.errors.length} 個`);
for (const e of stats.errors.slice(0, 15)) console.log('  ❌', e);
for (const k in stats.samples) { console.log(`\n例子：${k}`); for (const s of stats.samples[k]) console.log('  ', s); }
if (process.env.DUMP) require('fs').writeFileSync(process.env.DUMP, JSON.stringify(DUMPED));
if (process.argv.includes('--log')) console.log('\n' + log.join('\n'));

// 有錯誤就失敗（俾 GitHub Actions 用）
process.exitCode = stats.errors.length ? 1 : 0;
