// 港式麻雀 AI 引擎
// 牌嘅編號：0-8 萬、9-17 筒、18-26 索、27 東 28 南 29 西 30 北、31 中 32 發 33 白
(function (root) {
  'use strict';

  const SUIT_NAMES = ['萬', '筒', '索'];
  const HONOR_NAMES = ['東', '南', '西', '北', '中', '發', '白'];
  const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const TERMINALS_HONORS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  const TERMINALS = [0, 8, 9, 17, 18, 26];

  function tileName(t) {
    if (t < 27) return CN_NUM[t % 9] + SUIT_NAMES[Math.floor(t / 9)];
    return HONOR_NAMES[t - 27];
  }
  function suitOf(t) { return t < 27 ? Math.floor(t / 9) : 3; }
  function isHonor(t) { return t >= 27; }

  // ---------- 拆牌（每門分開計，再合併） ----------
  // 每門回傳所有可能嘅 (面子 m, 搭子 t, 雀頭 p) 組合
  const groupMemo = new Map();

  // allowSeq：可唔可以組順子；allowPung：可唔可以組刻子（同對子當搭子）
  function decomposeGroup(counts, allowSeq, allowPung) {
    const key = (allowSeq ? 's' : 'h') + (allowPung ? 'p' : 'c') + counts.join('');
    const hit = groupMemo.get(key);
    if (hit) return hit;
    const out = new Set();
    const c = counts.slice();
    const n = c.length;
    (function rec(i, m, t, p) {
      while (i < n && c[i] === 0) i++;
      if (i >= n) { out.add(m * 100 + t * 10 + p); return; }
      // 刻子
      if (allowPung && c[i] >= 3) { c[i] -= 3; rec(i, m + 1, t, p); c[i] += 3; }
      // 順子
      if (allowSeq && i + 2 < n && c[i + 1] && c[i + 2]) {
        c[i]--; c[i + 1]--; c[i + 2]--; rec(i, m + 1, t, p); c[i]++; c[i + 1]++; c[i + 2]++;
      }
      if (c[i] >= 2) {
        // 做雀頭
        if (!p) { c[i] -= 2; rec(i, m, t, 1); c[i] += 2; }
        // 對子當搭子（等碰）
        if (allowPung) { c[i] -= 2; rec(i, m, t + 1, p); c[i] += 2; }
      }
      if (allowSeq) {
        if (i + 1 < n && c[i + 1]) { c[i]--; c[i + 1]--; rec(i, m, t + 1, p); c[i]++; c[i + 1]++; }
        if (i + 2 < n && c[i + 2]) { c[i]--; c[i + 2]--; rec(i, m, t + 1, p); c[i]++; c[i + 2]++; }
      }
      // 散牌
      c[i]--; rec(i, m, t, p); c[i]++;
    })(0, 0, 0, 0);
    const arr = Array.from(out).map(v => [Math.floor(v / 100), Math.floor(v / 10) % 10, v % 10]);
    groupMemo.set(key, arr);
    return arr;
  }

  function mergeStates(a, b) {
    const out = new Set();
    for (const x of a) for (const y of b) {
      const p = x[2] + y[2];
      if (p > 1) continue;
      const m = Math.min(x[0] + y[0], 9), t = Math.min(x[1] + y[1], 9);
      out.add(m * 100 + t * 10 + p);
    }
    return Array.from(out).map(v => [Math.floor(v / 100), Math.floor(v / 10) % 10, v % 10]);
  }

  // 一般型向聽（4 組面子 + 1 對雀頭）
  // counts: 34 長度，已經過濾咗唔合資格嘅牌；slots: 仲要幾多組面子（4 - 副露數）
  // struct: 'any' 任何組合、'pungs' 全刻子（對對糊）、'chows' 全順子（平糊）
  function shantenStandard(counts, slots, struct) {
    if (struct === true) struct = 'pungs';
    if (!struct) struct = 'any';
    let n = 0;
    for (let i = 0; i < 34; i++) n += counts[i];
    let states = [[0, 0, 0]];
    if (struct === 'pungs') {
      for (let i = 0; i < 34; i++) {
        if (!counts[i]) continue;
        states = mergeStates(states, decomposeGroup([counts[i]], false, true));
      }
    } else {
      const pungOk = struct === 'any';
      for (let s = 0; s < 3; s++) {
        const g = counts.slice(s * 9, s * 9 + 9);
        if (g.some(x => x)) states = mergeStates(states, decomposeGroup(g, true, pungOk));
      }
      for (let i = 27; i < 34; i++) {
        if (!counts[i]) continue;
        states = mergeStates(states, decomposeGroup([counts[i]], false, pungOk));
      }
    }
    let best = 99;
    for (const [m0, t, p] of states) {
      const m = Math.min(m0, slots);
      const te = Math.min(t, slots - m);
      const sh = 2 * slots - 2 * m - te - p;
      if (sh < best) best = sh;
    }
    // 合資格嘅牌唔夠，要靠摸入嚟補
    const need = 3 * slots + 2;
    return Math.max(best, need - n - 1);
  }

  function shantenKokushi(counts) {
    let kinds = 0, pair = 0, n = 0;
    for (const t of TERMINALS_HONORS) {
      if (counts[t]) kinds++;
      if (counts[t] >= 2) pair = 1;
      n += counts[t];
    }
    return Math.max(13 - kinds - pair, 14 - n - 1);
  }

  function shantenSevenPairs(counts) {
    let pairs = 0, kinds = 0, n = 0;
    for (let i = 0; i < 34; i++) {
      if (counts[i]) kinds++;
      if (counts[i] >= 2) pairs++;
      n += counts[i];
    }
    return Math.max(6 - pairs + Math.max(0, 7 - kinds), 14 - n - 1);
  }

  // ---------- 番數路線 ----------
  function honorValue(t, ctx) {
    if (t >= 31) return 1; // 中發白
    if (t >= 27) return (t === ctx.seatWind ? 1 : 0) + (t === ctx.roundWind ? 1 : 0);
    return 0;
  }

  function buildRoutes(ctx) {
    const routes = [];
    const meldsTiles = ctx.melds.map(m => m.tiles);
    const hasChow = ctx.melds.some(m => m.type === 'chow');
    const hasPung = ctx.melds.some(m => m.type !== 'chow');
    const meldAll = (fn) => meldsTiles.every(ts => ts.every(fn));
    const all = () => true;

    const add = (r) => routes.push(r);
    add({ id: 'std', name: '雞糊／自由組合', base: 0, eligible: all, struct: 'any' });
    if (!hasPung) add({ id: 'ping', name: '平糊', base: 1, eligible: all, struct: 'chows' });
    if (!hasChow) add({ id: 'pung', name: '對對糊', base: 3, eligible: all, struct: 'pungs' });
    const yao = t => TERMINALS_HONORS.includes(t), term = t => TERMINALS.includes(t);
    for (let s = 0; s < 3; s++) {
      const S = '（' + SUIT_NAMES[s] + '）';
      const half = t => suitOf(t) === s || isHonor(t);
      const full = t => suitOf(t) === s;
      if (meldAll(half)) {
        add({ id: 'half' + s, name: '混一色' + S, base: 3, eligible: half, struct: 'any' });
        if (!hasChow) add({ id: 'halfp' + s, name: '混一色對對糊' + S, base: 6, eligible: half, struct: 'pungs' });
        if (!hasPung) add({ id: 'halfc' + s, name: '混一色平糊' + S, base: 4, eligible: half, struct: 'chows' });
        // 混一色花幺：混一色 3 + 花幺 4（花幺唔再計對對糊）
        const hy = t => half(t) && yao(t);
        if (!hasChow && meldAll(hy)) add({ id: 'halfyao' + s, name: '混一色花幺' + S, base: 7, eligible: hy, struct: 'pungs' });
      }
      if (meldAll(full)) {
        add({ id: 'full' + s, name: '清一色' + S, base: 7, eligible: full, struct: 'any' });
        if (!hasPung) add({ id: 'fullc' + s, name: '清一色平糊' + S, base: 8, eligible: full, struct: 'chows' });
        if (!hasChow) add({ id: 'fullp' + s, name: '清一色對對糊' + S, base: 10, eligible: full, struct: 'pungs' });
      }
    }
    if (!hasChow && meldAll(isHonor)) add({ id: 'honors', name: '字一色', base: 10, eligible: isHonor, struct: 'pungs' });
    // 花幺：只有一、九同番子（唔再計對對糊，另計番牌）；清幺九：只有一、九
    if (!hasChow && meldAll(yao)) add({ id: 'yao', name: '花幺', base: 4, eligible: yao, struct: 'pungs' });
    if (!hasChow && meldAll(term)) add({ id: 'term', name: '清幺九', base: 10, eligible: term, struct: 'pungs' });
    if (ctx.melds.length === 0) {
      add({ id: 'kokushi', name: '十三么', base: 13, eligible: t => TERMINALS_HONORS.includes(t), special: 'kokushi' });
      if (ctx.allowSevenPairs) add({ id: 'seven', name: '七對子', base: ctx.sevenPairsFan, eligible: all, special: 'seven' });
    }
    return routes;
  }

  function routeShanten(route, counts, slots) {
    const f = new Array(34);
    for (let i = 0; i < 34; i++) f[i] = route.eligible(i) ? counts[i] : 0;
    if (route.special === 'kokushi') return shantenKokushi(f);
    if (route.special === 'seven') return shantenSevenPairs(f);
    return shantenStandard(f, slots, route.struct);
  }

  const DRAGONS = [31, 32, 33], WINDS = [27, 28, 29, 30];

  // 字牌番：pungs = 做咗刻子嘅字牌，pairs = 仲係對子嘅字牌（可以做雀頭）
  function honorFan(pungs, pairs, ctx) {
    const parts = [];
    const dp = DRAGONS.filter(t => pungs.has(t)).length;
    const dPair = DRAGONS.some(t => pairs.has(t));
    const wp = WINDS.filter(t => pungs.has(t)).length;
    const wPair = WINDS.some(t => pairs.has(t));
    if (wp === 4) return { parts: [{ name: '大四喜', fan: 13 }], fan: 13 };
    if (dp === 3) parts.push({ name: '大三元', fan: 8 });
    else if (dp === 2 && dPair) parts.push({ name: '小三元', fan: 5 });
    else for (const t of DRAGONS) if (pungs.has(t)) parts.push({ name: tileName(t) + '刻', fan: 1 });
    if (wp === 3 && wPair) parts.push({ name: '小四喜', fan: 6 }); // 唔再計門風圈風；另計混一色等
    else for (const t of WINDS) {
      const v = honorValue(t, ctx);
      if (pungs.has(t) && v) parts.push({ name: tileName(t) + '刻' + (v > 1 ? '（圈＋門風）' : ''), fan: v });
    }
    return { parts, fan: parts.reduce((a, b) => a + b.fan, 0) };
  }

  // 估計路線番數
  // secured：而家已經穩陣有嘅番；bonus：碰到字牌對子最多再加幾多番；fan：計分用嘅期望值（未計自摸）
  function routeFan(route, counts, ctx) {
    const parts = [];
    const limit = (name) => ({ fan: 13, secured: 13, bonus: 0, bonusTiles: [], parts: [{ name, fan: 13 }] });
    if (route.base >= 13) return limit(route.name);
    if (ctx.melds.length === 4 && ctx.melds.every(m => m.type === 'kong')) return limit('十八羅漢');
    if (route.base) parts.push({ name: route.name.replace(/（.*）/, ''), fan: route.base });
    // 門前清：只喺雞糊／平糊、而且冇番牌嘅手先計（有花打法，有番種就唔再加門前清）；暗槓唔影響門前清
    const mq = (route.id === 'std' || route.id === 'ping') && ctx.melds.every(m => m.concealed) ? 1 : 0;
    const MQ = { name: '門前清', fan: 1 };
    const withMq = (honor) => honor + (honor === 0 ? mq : 0); // 有字牌番就冇門前清
    if (ctx.flowerParts) for (const f of ctx.flowerParts) parts.push(f);
    else if (ctx.extraFan) parts.push({ name: '花／無花', fan: ctx.extraFan });
    let bonus = 0, bonusTiles = [], expect = 0;
    let base = parts.reduce((a, b) => a + b.fan, 0);
    // 平糊、七對子冇字牌刻子
    if (route.special !== 'seven' && route.struct !== 'chows') {
      const pungs = new Set(), pairs = [];
      for (let t = 27; t < 34; t++) {
        if (!route.eligible(t)) continue;
        const meldHas = ctx.melds.some(m => m.tiles[0] === t && m.type !== 'chow');
        if (meldHas || counts[t] >= 3) pungs.add(t);
        else if (counts[t] === 2) pairs.push(t);
      }
      // 逐個組合試：每對字牌假設有 40% 機會碰到
      const now = honorFan(pungs, new Set(pairs), ctx);
      if (now.fan >= 13) return limit(now.parts[0].name);
      if (now.fan === 0 && mq) parts.splice(route.base ? 1 : 0, 0, MQ);
      parts.push(...now.parts);
      const nowEff = withMq(now.fan);
      let best = nowEff, bestSet = [];
      const k = Math.min(pairs.length, 6);
      for (let mask = 0; mask < (1 << k); mask++) {
        const P = new Set(pungs), rest = new Set(pairs);
        let prob = 1;
        const chosen = [];
        for (let i = 0; i < k; i++) {
          if (mask & (1 << i)) { P.add(pairs[i]); rest.delete(pairs[i]); prob *= 0.4; chosen.push(pairs[i]); }
          else prob *= 0.6;
        }
        const f = withMq(honorFan(P, rest, ctx).fan);
        expect += prob * f;
        if (f > best) { best = f; bestSet = chosen; }
      }
      bonus = best - nowEff;
      bonusTiles = bestSet.map(tileName);
      expect -= nowEff;
    } else if (mq) parts.splice(route.base ? 1 : 0, 0, MQ);
    const secured = Math.min(13, parts.reduce((a, b) => a + b.fan, 0));
    return { fan: secured + Math.max(0, expect), secured, bonus: secured >= 13 ? 0 : bonus, bonusTiles, parts };
  }

  function fanText(f, short) {
    if (f.secured >= 13) return '爆棚';
    if (short) return f.secured + (f.bonus ? '(+' + f.bonus + ')' : '') + ' 番';
    return f.secured + ' 番' + (f.bonus ? '（碰到' + f.bonusTiles.join('／') + '再 +' + f.bonus + '）' : '');
  }

  function fanBreakdown(f) {
    if (!f.parts.length) return '0 番（雞糊）';
    if (f.parts.length === 1) return f.parts[0].name + ' ' + (f.parts[0].fan >= 13 ? '爆棚' : f.parts[0].fan + ' 番');
    return f.parts.map(p => p.name + ' ' + p.fan).join(' + ') + ' = ' + (f.secured >= 13 ? '爆棚' : f.secured + ' 番');
  }

  // 港式「半辣上」番數 → 分數（0-10 番，10 番爆棚）
  const PAYOUT = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128];
  function payout(fan) {
    const f = Math.max(0, Math.min(fan, 10));
    const lo = Math.floor(f), hi = Math.min(10, lo + 1);
    return PAYOUT[lo] * Math.pow(PAYOUT[hi] / PAYOUT[lo], f - lo);
  }
  function weightAt(fan, minFan) {
    if (fan >= minFan) return payout(fan);
    return payout(fan) * Math.pow(0.2, minFan - fan); // 未夠起糊：大幅扣分
  }
  // 約 30% 食糊係自摸（+1 番）
  const TSUMO_RATE = 0.3;
  function fanWeight(fan, minFan) {
    return (1 - TSUMO_RATE) * weightAt(fan, minFan) + TSUMO_RATE * weightAt(fan + 1, minFan);
  }

  // 估計食糊機會：而家入章決定第一步要摸幾耐，之後每步假設入章收窄
  // W = 未見牌總數，T = 估計仲有幾多次摸牌機會
  // 港式可以食任何人打出嘅牌：最後一步（食糊）大約快 2.5 倍；
  // 中間步驟可以碰／上，大約快 1.2 倍
  const RON_SPEED = 2.5, CALL_SPEED = 1.2;
  function efficiency(sh, uk, route, ctx) {
    if (sh < 0) return 1;
    const W = ctx.wallLeft, T = ctx.turnsLeft;
    const later = Math.max(1, Math.min(uk, 4)); // 將來叫糊時嘅入章，通常得 4 隻左右
    let draws;
    if (sh === 0) draws = W / (uk + 1) / RON_SPEED;
    else draws = W / (uk + 1) / CALL_SPEED + (sh - 1) * W / later / CALL_SPEED + W / later / RON_SPEED;
    return Math.exp(-draws / T);
  }

  // ---------- 主分析 ----------
  // state: { hand: [34], melds: [{type:'pung'|'chow'|'kong', tiles:[...]}], seen: [34],
  //          seatWind, roundWind, minFan, extraFan, allowSevenPairs, sevenPairsFan, mode }
  function remainingCounts(state) {
    const rem = new Array(34).fill(4);
    for (let i = 0; i < 34; i++) rem[i] -= state.hand[i] + (state.seen[i] || 0);
    for (const m of state.melds) for (const t of m.tiles) rem[t]--;
    for (const o of state.opp || []) for (const m of o) for (const t of m.tiles) rem[t]--;
    return rem.map(x => Math.max(0, x));
  }

  function analyzeThirteen(counts, state, routes, rem) {
    const slots = 4 - state.melds.length;
    const result = [];
    for (const r of routes) {
      const sh = routeShanten(r, counts, slots);
      const waits = [];
      let uk = 0;
      for (let t = 0; t < 34; t++) {
        if (!r.eligible(t) || counts[t] >= 4) continue;
        counts[t]++;
        const sh2 = routeShanten(r, counts, slots);
        counts[t]--;
        if (sh2 < sh) { waits.push({ tile: t, left: rem[t] }); uk += rem[t]; }
      }
      const fanInfo = routeFan(r, counts, state);
      const value = efficiency(sh, uk, r, state) * fanWeight(fanInfo.fan, state.minFan);
      result.push({ route: r, shanten: sh, ukeire: uk, waits, fan: fanInfo, value });
    }
    result.sort((a, b) => b.value - a.value);
    return result;
  }

  function summarize(routeResults) {
    const std = routeResults.find(x => x.route.id === 'std');
    // 分數差唔多（3% 以內）嘅路線，優先揀向聽少、再揀自由組合
    const top = routeResults[0];
    const near = routeResults.filter(x => x.value >= top.value * 0.97);
    near.sort((a, b) => a.shanten - b.shanten || (a.route.id === 'std' ? -1 : 0) - (b.route.id === 'std' ? -1 : 0));
    const best = near[0];
    let total = 0;
    for (const r of routeResults) total += r.value;
    const score = top.value + 0.15 * (total - top.value);
    return { std, best, score };
  }

  // ---------- 防守：估計打呢隻牌會唔會出銃 ----------
  // rem = 由你角度睇，仲未見到嘅牌（唔計你自己手上）
  // 對每隻牌，數下人哋有幾多種「等呢隻牌」嘅形狀，再按未見牌數量加權
  const avail1 = c => (c <= 0 ? 0 : c === 1 ? 0.5 : c === 2 ? 0.8 : 1); // 人哋手上有 1 隻嘅機會
  const avail2 = c => (c <= 1 ? 0 : c === 2 ? 0.4 : 0.8);               // 人哋手上有一對嘅機會
  const DANGER_MAX = 3.3;

  function dangerOf(t, rem) {
    const reasons = [];
    let raw = 0;
    const c = rem[t];
    if (t >= 27) {
      raw = 0.8 * avail2(c) + 0.4 * avail1(c);
      if (c === 0) reasons.push('未見嘅已經冇晒，冇人食得');
      else if (c === 1) reasons.push('得返 1 隻未見，最多單吊');
      else if (c === 2) reasons.push('仲有 2 隻未見，可能有人對碰');
      else reasons.push('生張字牌（一隻都未見過）');
    } else {
      const n = t % 9, base = t - n;
      const r = k => (k >= 0 && k <= 8 ? rem[base + k] : 0);
      let seqWays = 0;
      // 兩面／邊張：(n-2,n-1) 同 (n+1,n+2)
      if (n >= 2) { const w = (n - 2 === 0 ? 0.5 : 1) * avail1(r(n - 2)) * avail1(r(n - 1)); raw += w; seqWays += w; }
      if (n <= 6) { const w = (n + 2 === 8 ? 0.5 : 1) * avail1(r(n + 1)) * avail1(r(n + 2)); raw += w; seqWays += w; }
      // 嵌張 (n-1,n+1)
      if (n >= 1 && n <= 7) { const w = 0.5 * avail1(r(n - 1)) * avail1(r(n + 1)); raw += w; seqWays += w; }
      // 對碰、單吊
      raw += 0.6 * avail2(c) + 0.3 * avail1(c);
      const seen = 4 - c;
      if (c === 0) reasons.push('未見嘅已經冇晒，只可能係人哋順子');
      const walls = [];
      for (const k of [n - 2, n - 1, n + 1, n + 2]) if (k >= 0 && k <= 8 && r(k) === 0) walls.push(tileName(base + k));
      if (walls.length) reasons.push(walls.join('、') + '見晒（壁），少咗順子等');
      if (seqWays < 0.3 && c > 0) reasons.push('冇乜順子形可以等，最多對碰／單吊');
      if ((n === 0 || n === 8) && !walls.length) reasons.push('么九牌，得一邊兩面可以等');
      if (seen >= 2 && c > 0) reasons.push('場上 ＋ 你手上已見 ' + seen + ' 隻');
      if (!reasons.length) reasons.push(n >= 2 && n <= 6 ? '中張，兩面都有可能等' : '有機會有人等');
    }
    const score = Math.min(1, raw / DANGER_MAX);
    return { score, level: dangerLevel(score), reasons };
  }

  // ---------- 對手副露：估計佢做緊咩 ----------
  const PLAYER_NAMES = ['上家', '對家', '下家'];
  const MELD_TENPAI = [0, 0.25, 0.45, 0.7, 0.9]; // 落咗幾多組 → 叫糊機會

  // 回傳每個對手：叫糊機會 p、估計番數 fan、rules（每條規則對每隻牌嘅影響）
  // rule(t) → { m: 危險倍數, direct?: 直接出銃／俾人碰機會, fan?: 嗰種牌嘅番數 } 或者 null
  function opponentThreats(state, seenEq, rem) {
    const out = [];
    const opps = state.opp || [[], [], []];
    const base = baseRate(seenEq) / 3; // 每個對手嘅基本出銃率
    for (let i = 0; i < 3; i++) {
      const melds = opps[i] || [];
      const n = Math.min(4, melds.length);
      const p = MELD_TENPAI[n];                       // 落咗幾多組 → 叫糊機會（用喺大牌直接威脅）
      const k = base * TUNE.meldBoost[n];             // 一般出銃率（落得多組嘅人高啲）
      const th = { player: PLAYER_NAMES[i], p, k, fan: Math.max(state.minFan, 3) + 1, notes: [], rules: [] };
      const add = (note, fn, quiet) => { th.notes.push(note); th.rules.push({ note, fn, quiet }); };
      if (n) {
        const suits = new Set(), dragons = [], winds = [];
        let allPung = true;
        for (const m of melds) {
          const t = m.tiles[0];
          if (m.type === 'chow') allPung = false;
          if (t < 27) suits.add(suitOf(t));
          else if (t >= 31) dragons.push(t);
          else winds.push(t);
        }
        const honorMeld = dragons.length + winds.length > 0;
        // 三元：第三隻三元牌可以俾人碰／食大三元
        if (dragons.length >= 2) {
          const left = DRAGONS.filter(t => !dragons.includes(t));
          add('碰咗 ' + dragons.length + ' 組三元牌，' + left.map(tileName).join('') + '千祈唔好打（大三元）',
            t => (left.includes(t) ? { m: 4, direct: rem[t] >= 2 ? 0.5 : rem[t] === 1 ? 0.3 : 0, fan: 10 } : null));
        }
        // 四喜
        if (winds.length >= 2) {
          const left = WINDS.filter(t => !winds.includes(t));
          const big = winds.length >= 3;
          add('碰咗 ' + winds.length + ' 組風牌，' + left.map(tileName).join('') + '要小心（' + (big ? '大／小四喜' : '四喜') + '）',
            t => (left.includes(t) ? { m: big ? 4 : 2, direct: big ? (rem[t] >= 2 ? 0.5 : rem[t] === 1 ? 0.3 : 0) : 0, fan: big ? 13 : 6 } : null));
        }
        // 一色
        if (n >= 2 && suits.size === 1) {
          const S = [...suits][0], name = SUIT_NAMES[S];
          th.fan = Math.max(th.fan, honorMeld ? 4 : 6);
          // 清一色已經落咗三組：再俾佢碰／上第四組（十二章落地）就要包自摸
          const bao = n === 3 && !honorMeld;
          add('碰／上咗 ' + n + ' 組都係' + name + (honorMeld ? '同字' : '') + '，似做' + name + (honorMeld ? '子混一色' : '子一色') +
            (bao ? '；再打' + name + '俾佢碰／上就係十二章落地，要包自摸' : ''),
            t => (suitOf(t) === S ? { m: 2, payMul: bao ? 2.5 : 1, bao } : isHonor(t) ? { m: 1.5 } : { m: 0.15 }));
        } else if (n >= 2 && suits.size === 0 && dragons.length < 2) {
          th.fan = Math.max(th.fan, 8);
          const bao = n === 3;
          add('落晒字牌，似做字一色' + (bao ? '；再打字牌俾佢碰就係十二章落地，要包自摸' : ''),
            t => (isHonor(t) ? { m: 2, payMul: bao ? 2.5 : 1, bao } : { m: 0.4 }));
        }
        // 對對糊
        if (n >= 2 && allPung) {
          th.fan = Math.max(th.fan, 4);
          // 對對糊影響大部分牌，唔逐隻寫原因
          add(n + ' 組都係碰，似做對對糊', t => ({ m: rem[t] >= 2 ? 1.3 : rem[t] === 1 ? 0.7 : 0.2 }), true);
        }
        if (n >= 3) th.notes.push('落咗 ' + n + ' 組，好大機會叫緊糊');
      }
      out.push(th);
    }
    return out;
  }

  // 綜合三個對手：出銃機會、預計要賠幾多、顯示用嘅危險度同原因
  function dealInRisk(t, danger, threats) {
    let prob = 0, loss = 0, shown = danger.score;
    const warn = [], safe = [];
    for (const th of threats) {
      // 揀對呢隻牌影響最大嘅規則
      let best = null;
      for (const r of th.rules) {
        const v = r.fn(t);
        if (v && (!best || v.m > best.v.m)) best = { v, note: r.note, quiet: r.quiet };
      }
      const m = best ? best.v.m : 1;
      const d = Math.min(1, danger.score * m);
      let pr = th.k * Math.pow(d, TUNE.dangerPow);
      let fan = th.fan;
      if (best && best.v.direct) { pr = Math.max(pr, th.p * best.v.direct); fan = best.v.fan; }
      prob += pr;
      loss += pr * payout(best && best.v.fan ? best.v.fan : fan) * (best && best.v.payMul ? best.v.payMul : 1);
      if (best) {
        shown = Math.max(shown, best.v.direct ? 1 : d);
        if (best.v.bao) warn.push(th.player + '：十二章落地包自摸 — 佢已經落咗三組，呢隻俾佢碰／上你就要包');
        else if (m >= 1.5 && !best.quiet) warn.push(th.player + '：' + best.note);
      }
    }
    return { prob, loss, shown, extra: warn, safe };
  }
  function dangerLevel(score) { return score < 0.12 ? '安全' : score < 0.42 ? '低' : score < 0.72 ? '中' : '高'; }

  // 牌局進度：0 = 啱開局，0.9 = 好可能有人叫糊
  // 現物：最近有人打過、冇人食嘅牌。HK 冇「振聽」，但嗰陣冇人等緊佢，
  // 隔得越耐（其他人摸過牌、換過聽）就越唔安全。recent：由舊到新嘅打出牌
  function genbutsuFactor(t, recent) {
    if (!recent || !recent.length) return { f: 1 };
    const n = recent.length;
    for (let age = 0; age < Math.min(n, TUNE.genbutsuWindow); age++) {
      if (recent[n - 1 - age] === t) {
        const f = TUNE.genbutsuMin + (1 - TUNE.genbutsuMin) * age / TUNE.genbutsuWindow;
        return { f, age };
      }
    }
    return { f: 1 };
  }
  // 「已見牌數」：自動就用真實數目；揀咗前／中／後段就用代表數字
  function seenEquivalent(state, seenTotal) {
    const fixed = { early: 12, mid: 38, late: 65 };
    return fixed[state.stage] !== undefined ? fixed[state.stage] : seenTotal;
  }
  function stageOf(seenEq) { return Math.max(0, Math.min(1, (seenEq - 10) / 60)); }
  // 實測：每單位危險度嘅出銃率（三家合計），隨已見牌數上升
  function baseRate(seenEq) {
    const tb = TUNE.rateTable;
    if (seenEq <= tb[0][0]) return tb[0][1];
    for (let i = 1; i < tb.length; i++) {
      if (seenEq <= tb[i][0]) {
        const [x0, y0] = tb[i - 1], [x1, y1] = tb[i];
        return y0 + (y1 - y0) * (seenEq - x0) / (x1 - x0);
      }
    }
    return tb[tb.length - 1][1];
  }
  function stageText(x) { return x < 0.25 ? '前段' : x < 0.6 ? '中段' : '後段'; }
  // 防守參數（用模擬打 12 圈校正過）
  // rateTable：[已見牌數, 出銃率]，由模擬 72 圈（約 4 萬隻打出嘅牌）實測得出
  const TUNE = {
    rateTable: [[10, 0.001], [27, 0.014], [42, 0.034], [57, 0.055], [72, 0.11], [90, 0.14]],
    dangerPow: 1.5,
    genbutsuWindow: 12,  // 最近 12 隻打出嘅牌（大約三個圈）當現物
    genbutsuMin: 0.1,    // 啱啱打出：出銃率乘 0.1，越舊越接近 1（模擬實測：0–1 隻前 ≈0.1、2–7 隻前 ≈0.3–0.4）
    meldBoost: [0.8, 1, 1.3, 1.8, 2.5],
  };
  const STYLE_WEIGHT = { attack: 0.4, balance: 1, defense: 1.6 };

  function analyze(state) {
    const counts = state.hand.slice();
    const concealed = counts.reduce((a, b) => a + b, 0);
    const slots = 4 - state.melds.length;
    const target = 3 * slots + 2;
    const rem = remainingCounts(state);
    const routes = buildRoutes(state);
    let seenTotal = (state.seen || []).reduce((a, b) => a + b, 0);
    for (const o of state.opp || []) for (const m of o) seenTotal += m.tiles.length;
    state = Object.assign({}, state, {
      wallLeft: Math.max(20, rem.reduce((a, b) => a + b, 0)),
      turnsLeft: Math.max(4, 18 - Math.floor(seenTotal / 4)),
    });

    if (concealed === target - 1) {
      const rr = analyzeThirteen(counts, state, routes, rem);
      return { kind: 'waiting', routes: rr, summary: summarize(rr), rem };
    }
    if (concealed !== target) {
      return { kind: 'invalid', concealed, target };
    }

    // 已經食糊？
    const winRoutes = routes
      .map(r => ({ r, sh: routeShanten(r, counts, slots) }))
      .filter(x => x.sh < 0)
      .map(x => ({ route: x.r, fan: routeFan(x.r, counts, state) }));
    winRoutes.sort((a, b) => b.fan.secured - a.fan.secured);

    // 防守參數
    const seenEq = seenEquivalent(state, seenTotal);
    const stage = stageOf(seenEq);
    const styleW = STYLE_WEIGHT[state.style] || 1;
    const threats = opponentThreats(state, seenEq, rem);
    const options = [];
    for (let t = 0; t < 34; t++) {
      if (!counts[t]) continue;
      counts[t]--;
      const rr = analyzeThirteen(counts, state, routes, rem);
      counts[t]++;
      const sum = summarize(rr);
      const seenCopies = 4 - rem[t] - counts[t];
      const danger = dangerOf(t, rem);
      const risk = dealInRisk(t, danger, threats);            // 估計出銃機會同要賠幾多
      const g = genbutsuFactor(t, state.recent);
      if (g.f < 1) {
        risk.prob *= g.f; risk.loss *= g.f; risk.shown *= g.f;
        risk.extra.unshift('現物：' + (g.age === 0 ? '啱啱' : g.age + ' 隻牌之前') + '有人打過，冇人食');
      }
      danger.score = risk.shown;
      danger.level = dangerLevel(risk.shown);
      danger.reasons = risk.extra.concat(danger.reasons, risk.safe);
      const dealIn = risk.prob;
      const defPenalty = risk.loss * styleW;
      options.push({
        tile: t, routes: rr, std: sum.std, best: sum.best, seenCopies, danger, dealIn, stage,
        attack: sum.score, defPenalty, score: sum.score - defPenalty,
      });
    }

    if (state.mode === 'efficiency') {
      options.sort((a, b) =>
        a.std.shanten - b.std.shanten || b.std.ukeire - a.std.ukeire || a.danger.score - b.danger.score);
    } else {
      options.sort((a, b) => b.score - a.score);
    }
    // 純進攻會打邊隻（用嚟比較）
    const attackTop = options.slice().sort((a, b) => b.attack - a.attack)[0];
    const safest = options.slice().sort((a, b) => a.danger.score - b.danger.score || b.attack - a.attack)[0];
    for (const o of options) o.attackTop = attackTop;
    return { kind: 'discard', options, win: winRoutes, rem, stage, seenTotal, attackTop, safest, threats };
  }

  // 輕量食糊檢查（唔計打邊隻）：回傳最高番嘅食糊路線，冇就 null
  function checkWin(state) {
    const counts = state.hand;
    const slots = 4 - state.melds.length;
    if (counts.reduce((a, b) => a + b, 0) !== 3 * slots + 2) return null;
    let best = null;
    for (const r of buildRoutes(state)) {
      if (routeShanten(r, counts, slots) >= 0) continue;
      const fan = routeFan(r, counts, state);
      if (!best || fan.secured > best.fan.secured) best = { route: r, fan };
    }
    return best;
  }

  function shantenText(sh) {
    if (sh < 0) return '食糊';
    if (sh === 0) return '叫糊（聽牌）';
    return sh + ' 向聽';
  }

  function explain(opt, state) {
    const lines = [];
    const s = opt.std, b = state.mode === 'efficiency' ? s : opt.best;
    lines.push('建議打「' + tileName(opt.tile) + '」。');
    if (b.route.id === 'std') {
      lines.push('打完 ' + shantenText(s.shanten) + '，入章 ' + s.waits.length + ' 款共 ' + s.ukeire + ' 隻。');
    } else {
      lines.push('目標走「' + b.route.name + '」：' + shantenText(b.shanten) + '，入章 ' + b.ukeire + ' 隻。');
      lines.push('（唔理番數嘅話：' + shantenText(s.shanten) + '，入章 ' + s.ukeire + ' 隻）');
    }
    const f = b.fan;
    lines.push('番數：' + fanBreakdown(f) + (f.bonus ? '；碰到' + f.bonusTiles.join('／') + '再 +' + f.bonus + ' 番' : '') +
      (f.secured < 13 ? '；自摸 +1' : ''));
    if (opt.danger) {
      lines.push('防守：危險度「' + opt.danger.level + '」— ' + opt.danger.reasons[0] +
        '（牌局' + stageText(opt.stage) + (opt.stage >= 0.25 ? '，估計出銃機會約 ' + Math.round(opt.dealIn * 100) + '%' : '') + '）');
    }
    if (opt.attackTop && opt.attackTop.tile !== opt.tile && opt.attackTop.attack > opt.attack * 1.05 && state.mode !== 'efficiency') {
      lines.push('🛡️ 純進攻會打「' + tileName(opt.attackTop.tile) + '」，但危險度「' + opt.attackTop.danger.level + '」，所以改打呢隻。');
    }
    if (opt.stage >= 0.6 && s.shanten >= 2) {
      lines.push('⚠️ 牌局後段你仲 ' + s.shanten + ' 向聽，食糊機會細，應該以防守為主。');
    }
    const min = state.minFan;
    if (f.secured < min) {
      if (f.secured + f.bonus >= min) lines.push('⚠️ 要碰到' + f.bonusTiles.join('／') + '（或者自摸）先夠 ' + min + ' 番起糊。');
      else if (f.secured + 1 >= min) lines.push('⚠️ 而家要自摸先夠 ' + min + ' 番起糊。');
      else if (f.secured + f.bonus + 1 >= min) lines.push('⚠️ 要碰到' + f.bonusTiles.join('／') + '再自摸先夠 ' + min + ' 番起糊。');
      else lines.push('⚠️ 未夠 ' + min + ' 番起糊，要做番。');
    }
    return lines;
  }

  // 食糊時嘅額外番（運氣番，打牌嗰陣冇得預計）
  // group：同一組只可以揀一個（自摸／槓上開花／槓上槓自摸）
  const WIN_EXTRAS = [
    { id: 'tsumo', name: '自摸', fan: 1, label: '+1', group: 'tsumo' },
    { id: 'kongTsumo', name: '槓上開花', fan: 2, label: '+2', group: 'tsumo' },
    { id: 'kongKong', name: '槓上槓自摸', fan: 8, label: '8 番', group: 'tsumo' },
    { id: 'haitei', name: '海底撈月', fan: 1, label: '+1' },
    { id: 'heaven', name: '天糊', fan: 13, label: '爆棚' },
    { id: 'earth', name: '地糊', fan: 13, label: '爆棚' },
  ];
  function winTotal(baseFan, extras) {
    if (baseFan >= 13 || extras.heaven || extras.earth) return 13;
    let f = baseFan;
    const tsumo = extras.tsumo || extras.kongTsumo || extras.kongKong || extras.haitei;
    if (extras.kongTsumo) f += 2; else if (tsumo) f += 1;   // 槓上開花計兩番自摸
    if (extras.haitei) f += 1;                               // 海底撈月計兩番自摸（自摸 1 + 1）
    if (extras.kongKong) f = Math.max(f, 8);                 // 槓上槓自摸：例牌 8 番
    return Math.min(f, 13);
  }

  const api = {
    tileName, genbutsuFactor, suitOf, isHonor, shantenStandard, shantenKokushi, shantenSevenPairs,
    analyze, checkWin, TUNE, STYLE_WEIGHT, explain, shantenText, dangerOf, stageText, opponentThreats, fanText, fanBreakdown, winTotal, WIN_EXTRAS, payout, honorValue, TERMINALS_HONORS,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MJ = api;
})(this);
