// 介面亂撳測試：喺瀏覽器 console（或者自動化工具）入面跑
//   await runFuzz({ steps: 3000, seed: 1 })
// 每一步都檢查：牌數唔超過 4、手牌唔超過 14、副露形狀啱、冇 JS 錯誤、
// 畫面冇 NaN／undefined、撤銷可以還原到上一步。
async function runFuzz({ steps = 2000, seed = 1 } = {}) {
  const STORE = 'hk-mj-ai-v1';
  const $ = (id) => document.getElementById(id);
  let x = seed >>> 0;
  const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const all = (sel) => [...document.querySelectorAll(sel)];
  const read = () => localStorage.getItem(STORE);
  const winds = () => $('roundWind').value + '/' + $('seatWind').value;
  const errors = [];
  const onErr = (e) => errors.push(String(e.message || e.reason || e));
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onErr);
  const fails = [];
  const fail = (step, act, msg) => { if (fails.length < 15) fails.push(step + ' ' + act + '：' + msg); };

  function check(step, act) {
    const s = JSON.parse(read());
    const used = new Array(34).fill(0);
    for (let t = 0; t < 34; t++) {
      if (s.hand[t] < 0 || s.seen[t] < 0) fail(step, act, '負數 ' + t);
      used[t] += s.hand[t] + s.seen[t];
    }
    const shape = (m, who) => {
      const a = m.tiles;
      const ok = m.type === 'pung' ? a.length === 3 && a.every(v => v === a[0])
        : m.type === 'kong' ? a.length === 4 && a.every(v => v === a[0])
        : m.type === 'chow' ? a.length === 3 && a[0] < 27 && a[1] === a[0] + 1 && a[2] === a[0] + 2 && Math.floor(a[0] / 9) === Math.floor(a[2] / 9)
        : false;
      if (!ok) fail(step, act, who + '副露形狀錯 ' + JSON.stringify(m));
      for (const v of a) used[v]++;
    };
    s.melds.forEach(m => shape(m, '自己'));
    if (s.melds.length > 4) fail(step, act, '自己副露多過 4');
    s.opp.forEach((l, i) => { l.forEach(m => shape(m, '對手' + i)); if (l.length > 4) fail(step, act, '對手副露多過 4'); });
    used.forEach((n, t) => { if (n > 4) fail(step, act, '牌 ' + t + ' 用咗 ' + n + ' 隻'); });
    const hc = s.hand.reduce((a, b) => a + b, 0);
    if (hc > 14 - 3 * s.melds.length) fail(step, act, '手牌 ' + hc + ' 隻，多過 ' + (14 - 3 * s.melds.length));
    if (!Array.isArray(s.flowers) || s.flowers.length !== 8) fail(step, act, '花資料錯');
    const txt = $('result').innerText + $('handCount').textContent + $('flowerFan').textContent;
    if (/NaN|undefined|Infinity/.test(txt)) fail(step, act, '畫面有 NaN/undefined：' + txt.match(/.{0,30}(NaN|undefined|Infinity).{0,30}/)[0]);
    // 畫面同儲存一致
    const shown = all('#hand .tile').length;
    if (shown !== hc) fail(step, act, '畫面手牌 ' + shown + ' ≠ 儲存 ' + hc);
    const badgeBad = all('#keyboard .tile').some((b, t) => +b.querySelector('.badge').textContent !== 4 - used[t]);
    if (badgeBad) fail(step, act, '鍵盤剩餘數目錯');
    if (errors.length) { fail(step, act, 'JS 錯誤：' + errors.join(' | ')); errors.length = 0; }
  }

  const actions = [
    [30, 'tapKey', () => { const tg = pick(['hand', 'hand', 'hand', 'seen', 'seen', 'meld', 'opp']); $('target').querySelector('[data-t="' + tg + '"]').click();
      if (tg === 'meld' || tg === 'opp') $('meldType').querySelector('[data-m="' + pick(['pung', 'pung', 'chow', 'kong']) + '"]').click();
      if (tg === 'opp') $('oppSel').querySelector('[data-p="' + pick(['0', '1', '2']) + '"]').click();
      pick(all('#keyboard .tile')).click(); }],
    [6, 'delHand', () => { const a = all('#hand .tile'); if (a.length) pick(a).click(); }],
    [4, 'delSeen', () => { const a = all('#seen .tile'); if (a.length) pick(a).click(); }],
    [3, 'delMeld', () => { const a = all('#melds .tile'); if (a.length) pick(a).click(); }],
    [3, 'delOpp', () => { const a = all('#oppMelds .meld .tile'); if (a.length) pick(a).click(); }],
    [10, 'discard', () => { const a = all('#result .actions .primary, #result table .small-btn'); if (a.length) pick(a).click(); }],
    [4, 'flower', () => pick(all('#flowers .flower')).click()],
    [8, 'undo', () => $('undo').click()],
    [2, 'clearHand', () => $('clearHand').click()],
    [1, 'clearSeen', () => $('clearSeen').click()],
    [1, 'newGame', () => { $('clearAll').click(); $('clearAll').click(); }],
    [1, 'keepDealer', () => { $('keepDealer').click(); $('keepDealer').click(); }],
    [3, 'winChip', () => { const a = all('#result .chips button'); if (a.length) pick(a).click(); }],
    [1, 'wind', () => { const el = $(pick(['seatWind', 'roundWind'])); el.value = pick(['27', '28', '29', '30']); el.dispatchEvent(new Event('change')); }],
    [1, 'setting', () => { const el = $(pick(['noFlowerFan', 'sevenPairs'])); el.checked = !el.checked; el.dispatchEvent(new Event('change')); }],
  ];
  const total = actions.reduce((a, b) => a + b[0], 0);
  const choose = () => { let r = rnd() * total; for (const a of actions) { r -= a[0]; if (r < 0) return a; } return actions[0]; };

  let undoChecks = 0, maxMs = 0;
  const t0 = performance.now();
  for (let step = 0; step < steps; step++) {
    const [, name, fn] = choose();
    const before = read(), wBefore = winds();
    const undoWasOn = !$('undo').disabled;
    const ts = performance.now();
    try { fn(); } catch (e) { fail(step, name, '例外：' + e.message); }
    maxMs = Math.max(maxMs, performance.now() - ts);
    check(step, name);
    // 撤銷檢查：改咗嘢就撤銷一次，要完全還原（新一局要連風都還原）
    if (name !== 'undo' && name !== 'wind' && read() !== before && rnd() < 0.35) {
      $('undo').click();
      undoChecks++;
      if (read() !== before) fail(step, name, '撤銷之後同之前唔一樣');
      if (name === 'newGame' && winds() !== wBefore) fail(step, name, '撤銷新一局冇還原風 ' + winds() + ' vs ' + wBefore);
      check(step, name + '+undo');
    }
    if (name === 'undo' && !undoWasOn && read() !== before) fail(step, name, '撤銷掣灰咗但都改咗嘢');
  }
  window.removeEventListener('error', onErr);
  window.removeEventListener('unhandledrejection', onErr);
  const s = JSON.parse(read());
  return { steps, seed, ms: Math.round(performance.now() - t0), maxStepMs: Math.round(maxMs), undoChecks, fails,
    end: { hand: s.hand.reduce((a, b) => a + b, 0), melds: s.melds.length, seen: s.seen.reduce((a, b) => a + b, 0), opp: s.opp.map(l => l.length).join('/') } };
}
if (typeof window !== 'undefined') window.runFuzz = runFuzz;
