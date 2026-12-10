// 引擎亂數測試：砌 6000 個隨機牌局（大約一半係食糊），檢查冇例外、冇 NaN、
// 番數加得埋、門前清規則、食糊判斷同 checkWin 一致、建議嘅牌一定喺手。
// 用法：node test/fuzz-engine.js
const MJ = require('../engine.js');
let x = 12345; const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const fails = []; let n = 0, wins = 0, maxMs = 0, kinds = {};
function bad(msg, st) { if (fails.length < 10) fails.push(msg + ' :: ' + JSON.stringify({ hand: st.hand.map((c, i) => c ? i + 'x' + c : '').filter(Boolean).join(' '), melds: st.melds.map(m => m.type + m.tiles[0]) })); }
for (let it = 0; it < 6000; it++) {
  const pool = []; for (let t = 0; t < 34; t++) for (let k = 0; k < 4; k++) pool.push(t);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const left = new Array(34).fill(4);
  const take = t => { if (left[t] <= 0) return false; left[t]--; return true; };
  const melds = [];
  const nm = Math.floor(rnd() * 5);
  for (let i = 0; i < nm; i++) {
    const type = pick(['pung', 'chow', 'kong', 'kong', 'pung']);
    const t = Math.floor(rnd() * 34);
    const tiles = type === 'chow' ? (t < 27 && t % 9 <= 6 ? [t, t + 1, t + 2] : null) : type === 'kong' ? [t, t, t, t] : [t, t, t];
    if (!tiles) continue;
    const need = {}; for (const v of tiles) need[v] = (need[v] || 0) + 1;
    if (Object.keys(need).some(v => left[v] < need[v])) continue;
    for (const v of tiles) left[v]--;
    melds.push({ type, tiles, concealed: type === 'kong' && rnd() < 0.3 });
  }
  const target = 14 - 3 * melds.length - (rnd() < 0.3 ? 1 : 0);
  // 偏向整成食糊／叫糊：一半時間用順子刻子砌
  const hand = new Array(34).fill(0);
  let cnt = 0;
  if (rnd() < 0.8) {
    let guard = 0;
    while (cnt + 3 <= target - 2 && guard++ < 50) {
      const t = Math.floor(rnd() * 34);
      const g = rnd() < 0.5 && t < 27 && t % 9 <= 6 ? [t, t + 1, t + 2] : [t, t, t];
      const need = {}; for (const v of g) need[v] = (need[v] || 0) + 1;
      if (Object.keys(need).some(v => left[v] < need[v])) continue;
      for (const v of g) { left[v]--; hand[v]++; cnt++; }
    }
  }
  if (cnt === target - 2) { for (let g = 0; g < 30; g++) { const t = Math.floor(rnd() * 34); if (left[t] >= 2) { left[t] -= 2; hand[t] += 2; cnt += 2; break; } } }
  for (const t of pool) { if (cnt >= target) break; if (left[t] > 0) { left[t]--; hand[t]++; cnt++; } }
  const seen = new Array(34).fill(0);
  for (let t = 0; t < 34; t++) { const k = Math.floor(rnd() * (left[t] + 1) * 0.6); seen[t] = k; left[t] -= k; }
  const opp = [[], [], []];
  for (let p = 0; p < 3; p++) for (let i = 0; i < Math.floor(rnd() * 4); i++) {
    const t = Math.floor(rnd() * 34); if (left[t] >= 3) { left[t] -= 3; opp[p].push({ type: 'pung', tiles: [t, t, t] }); }
  }
  const flowerParts = pick([[], [{ name: '無花', fan: 1 }], [{ name: '正花', fan: 1 }], [{ name: '一台花', fan: 2 }, { name: '正花', fan: 1 }]]);
  const st = { hand, melds, seen, opp, flowerParts, recent: pool.slice(0, Math.floor(rnd() * 15)),
    seatWind: 27 + Math.floor(rnd() * 4), roundWind: 27 + Math.floor(rnd() * 4), minFan: pick([0, 1, 3]),
    allowSevenPairs: rnd() < 0.3, sevenPairsFan: 3, mode: pick(['fan', 'fan', 'efficiency']), style: pick(['attack', 'balance', 'defense']),
    stage: pick(['auto', 'auto', 'early', 'mid', 'late']) };
  let r;
  const t0 = Date.now();
  try { r = MJ.analyze(st); } catch (e) { bad('例外 ' + e.message, st); continue; }
  maxMs = Math.max(maxMs, Date.now() - t0);
  n++; kinds[r.kind] = (kinds[r.kind] || 0) + 1;
  const seenObj = new WeakSet(); const s = JSON.stringify(r, (k, v) => { if (k === 'attackTop' || k === 'eligible') return undefined; if (v && typeof v === 'object') { if (seenObj.has(v)) return undefined; seenObj.add(v); } return typeof v === 'number' && !isFinite(v) ? 'NaN!' : v; });
  if (s.includes('NaN!')) bad('NaN/Infinity', st);
  if (r.kind === 'discard') {
    for (const o of r.options) {
      if (!['安全', '低', '中', '高'].includes(o.danger.level)) bad('危險度級別錯', st);
      if (!(o.dealIn >= 0 && o.dealIn <= 1.5)) bad('出銃機會怪 ' + o.dealIn, st);
      if (!hand[o.tile]) bad('建議打唔喺手嘅牌', st);
      try { const lines = MJ.explain(o, st); if (lines.some(l => /undefined|NaN/.test(l))) bad('解釋有 undefined/NaN: ' + lines.join('|'), st); } catch (e) { bad('explain 例外 ' + e.message, st); }
    }
    for (let i = 1; i < r.options.length; i++) if (st.mode === 'fan' && r.options[i].score > r.options[i - 1].score + 1e-9) bad('排序錯', st);
    if (r.win.length) {
      wins++;
      const w = r.win[0].fan;
      if (!(w.secured >= 0 && w.secured <= 13)) bad('食糊番數怪 ' + w.secured, st);
      const sum = w.parts.reduce((a, b) => a + b.fan, 0);
      if (Math.min(13, sum) !== w.secured) bad('番數加唔埋 ' + sum + ' vs ' + w.secured + ' ' + MJ.fanBreakdown(w), st);
      const names = w.parts.map(p => p.name);
      if (names.includes('門前清') && !(['雞糊／自由組合', '平糊'].includes(r.win[0].route.name))) bad('大番種有門前清 ' + MJ.fanBreakdown(w), st);
      if (names.includes('門前清') && names.some(n => /刻|三元|四喜/.test(n))) bad('有番牌仲計門前清 ' + MJ.fanBreakdown(w), st);
      if (names.includes('門前清') && melds.some(m => !m.concealed)) bad('有明副露仲計門前清', st);
      if (MJ.checkWin(st) === null) bad('analyze 話食糊但 checkWin 話唔係', st);
    } else if (MJ.checkWin(st)) bad('checkWin 話食糊但 analyze 冇', st);
  }
}
console.log(JSON.stringify({ n, kinds, wins, maxMs, fails }, null, 1));
process.exitCode = fails.length ? 1 : 0;
