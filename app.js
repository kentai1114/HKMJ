(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const STORE = 'hk-mj-ai-v1';

  let state = load() || newState();
  let target = 'hand';
  let meldType = 'pung';
  let oppSel = 2; // 0 上家、1 對家、2 下家
  // 食糊時剔咗嘅運氣番；默認乜都唔揀＝食出銃
  const defaultExtras = () => ({});
  let winExtras = defaultExtras();

  function newState() {
    return { hand: new Array(34).fill(0), melds: [], seen: new Array(34).fill(0), opp: [[], [], []],
      flowers: new Array(8).fill(false), recent: [] };
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && Array.isArray(s.hand) && s.hand.length === 34 && Array.isArray(s.seen) && Array.isArray(s.melds)) {
        if (!Array.isArray(s.opp) || s.opp.length !== 3) s.opp = [[], [], []];
        if (!Array.isArray(s.flowers) || s.flowers.length !== 8) s.flowers = new Array(8).fill(false);
        if (!Array.isArray(s.recent)) s.recent = [];
        return s;
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  function save() {
    winExtras = defaultExtras();
    const json = JSON.stringify(state);
    pushUndo(json);
    try { localStorage.setItem(STORE, json); } catch (e) { /* 唔畀儲存就算 */ }
  }

  // ---------- 撤銷 ----------
  // 每次改動前記低上一個狀態（連圈風、門風），最多 50 步
  const UNDO_MAX = 50;
  const undoStack = [];
  let lastSnap = null; // 而家（已儲存）嘅狀態
  function snapshot(json) {
    return { state: json || JSON.stringify(state), roundWind: $('roundWind').value, seatWind: $('seatWind').value };
  }
  function pushUndo(json) {
    if (lastSnap && lastSnap.state !== json) {
      undoStack.push(lastSnap);
      if (undoStack.length > UNDO_MAX) undoStack.shift();
    }
    lastSnap = snapshot(json);
    updateUndoBtn();
  }
  function refreshSnap() { lastSnap = snapshot(); }
  function updateUndoBtn() {
    const b = $('undo');
    if (b) b.disabled = undoStack.length === 0;
  }
  function undo() {
    const prev = undoStack.pop();
    if (!prev) return;
    state = JSON.parse(prev.state);
    const windsChanged = prev.roundWind !== $('roundWind').value || prev.seatWind !== $('seatWind').value;
    setWind('roundWind', prev.roundWind);
    setWind('seatWind', prev.seatWind);
    winExtras = defaultExtras();
    try { localStorage.setItem(STORE, prev.state); } catch (e) { /* ignore */ }
    lastSnap = prev;
    updateUndoBtn();
    showRot();
    flash(windsChanged ? '已撤銷（圈風、門風都還原咗）' : '已撤銷');
    render();
  }
  function getPref(k) { try { return localStorage.getItem(STORE + ':' + k); } catch (e) { return null; } }
  function setPref(k, v) { try { localStorage.setItem(STORE + ':' + k, v); } catch (e) { /* ignore */ } }

  function handCount() { return state.hand.reduce((a, b) => a + b, 0); }
  // 碰／上嗰隻（人哋打出）：幾隻候選之中揀最近打出嗰隻（現物記錄），冇記錄就揀第一隻
  function pickClaimed(cands) {
    let best = cands[0], bestIdx = -1;
    for (const x of cands) { const i = state.recent.lastIndexOf(x); if (i > bestIdx) { bestIdx = i; best = x; } }
    return best;
  }
  // 每隻牌用咗幾多（手牌 + 副露 + 已見）
  function used(t) {
    let n = state.hand[t] + state.seen[t];
    for (const m of state.melds) for (const x of m.tiles) if (x === t) n++;
    for (const o of state.opp) for (const m of o) for (const x of m.tiles) if (x === t) n++;
    return n;
  }

  const SUIT_CLASS = ['m', 'p', 's'];
  const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  function tileEl(t, opts = {}) {
    const el = document.createElement('button');
    el.type = 'button';
    if (t < 27) {
      el.className = 'tile ' + SUIT_CLASS[Math.floor(t / 9)];
      const num = t % 9;
      el.innerHTML = '<span class="n">' + (t < 9 ? NUM[num] : num + 1) + '</span><span class="s">' + ['萬', '筒', '索'][Math.floor(t / 9)] + '</span>';
    } else {
      el.className = 'tile z z' + (t - 26);
      el.innerHTML = '<span class="n">' + MJ.tileName(t) + '</span>';
    }
    if (opts.small) el.classList.add('sm');
    if (opts.badge !== undefined) {
      const b = document.createElement('span');
      b.className = 'badge' + (opts.badge === 0 ? ' zero' : '');
      b.textContent = opts.badge;
      el.appendChild(b);
    }
    if (opts.dim) el.classList.add('dim');
    if (opts.best) el.classList.add('best');
    if (opts.onClick) el.addEventListener('click', opts.onClick);
    else el.tabIndex = -1;
    el.title = MJ.tileName(t);
    return el;
  }

  // ---------- 輸入 ----------
  function addTile(t) {
    if (target === 'hand') {
      if (used(t) >= 4) return flash('呢隻牌已經用晒 4 隻');
      const limit = 14 - 3 * state.melds.length;
      if (handCount() >= limit) return flash('手牌已經有 ' + limit + ' 隻，請先打出一隻（或者撳手牌刪除）');
      state.hand[t]++;
    } else if (target === 'seen') {
      if (used(t) >= 4) return flash('呢隻牌已經用晒 4 隻');
      state.seen[t]++;
      logDiscard(t);
    } else if (target === 'opp') {
      if (!addOppMeld(t)) return;
    } else {
      let tiles;
      if (meldType === 'pung') tiles = [t, t, t];
      else if (meldType === 'kong') tiles = [t, t, t, t];
      else {
        if (t >= 27 || t % 9 > 6) return flash('「上」要撳順子最細嗰隻（例如 3-4-5 撳 3）');
        tiles = [t, t + 1, t + 2];
      }
      // 加槓：已經碰咗嘅牌再槓，就將嗰組碰升級做槓
      if (meldType === 'kong') {
        const pung = state.melds.find(m => m.type === 'pung' && m.tiles[0] === t);
        if (pung) {
          if (state.hand[t] > 0) { state.hand[t]--; pung.fromHand = (pung.fromHand || []).concat(t); }
          else if (used(t) >= 4) return flash('呢隻牌已經用晒 4 隻');
          pung.type = 'kong'; pung.tiles = [t, t, t, t];
          save(); render();
          return;
        }
      }
      if (state.melds.length >= 4) return flash('最多 4 組副露');
      // 碰／上：手牌出兩隻 + 人哋打出嗰隻；槓：手牌出三隻（暗槓四隻）
      const fromHand = [];
      const maxFromHand = meldType === 'kong' ? 4 : tiles.length - 1;
      const handCopy = state.hand.slice();
      for (const x of tiles) {
        if (fromHand.length < maxFromHand && handCopy[x] > 0) { handCopy[x]--; fromHand.push(x); }
      }
      // 落副露之後手牌數唔可以超過上限（例如手牌入面根本冇嗰兩隻牌）
      const after = handCount() - fromHand.length, limitAfter = 14 - 3 * (state.melds.length + 1);
      if (after > limitAfter) {
        const need = tiles.length - 1;
        return flash('手牌入面要有 ' + need + ' 隻先' + (meldType === 'chow' ? '上' : meldType === 'kong' ? '槓' : '碰') + '得（而家手牌 ' + handCount() + ' 隻，落完會多過 ' + limitAfter + ' 隻）');
      }
      for (const x of fromHand) state.hand[x]--;
      // 碰／上／明槓：人哋打出嗰隻如果已經記咗喺已見，就搬過嚟，唔好計多咗
      const fromSeen = [];
      const notInHand = tiles.slice();
      for (const x of fromHand) notInHand.splice(notInHand.indexOf(x), 1);
      const isConcealed = meldType === 'kong' && fromHand.length === 4;
      const cands = notInHand.filter(x => state.seen[x] > 0);
      if (!isConcealed && cands.length) { const x = pickClaimed(cands); state.seen[x]--; fromSeen.push(x); }
      const need = {};
      for (const x of tiles) need[x] = (need[x] || 0) + 1;
      for (const x in need) {
        while (used(+x) + need[x] > 4 && state.seen[x] > 0) { state.seen[x]--; fromSeen.push(+x); }
        if (used(+x) + need[x] > 4) {
          for (const y of fromHand) state.hand[y]++;
          for (const y of fromSeen) state.seen[y]++;
          return flash('隻牌數目唔夠組成呢個副露');
        }
      }
      // 四隻都係手牌出 = 暗槓（港式暗槓仍然計門前清）
      state.melds.push({ type: meldType, tiles, fromHand, fromSeen, concealed: meldType === 'kong' && fromHand.length === 4 });
    }
    save(); render();
  }

  // 對手副露：被碰／上嗰隻牌如果已經記咗喺「已見」，就搬過嚟，唔會計多咗
  function addOppMeld(t) {
    const list = state.opp[oppSel];
    const who = ['上家', '對家', '下家'][oppSel];
    if (meldType === 'kong') {
      const pung = list.find(m => m.type === 'pung' && m.tiles[0] === t);
      if (pung) {
        if (used(t) >= 4) { if (state.seen[t] > 0) { state.seen[t]--; pung.fromSeen = (pung.fromSeen || []).concat(t); } else { flash('呢隻牌已經用晒 4 隻'); return false; } }
        pung.type = 'kong'; pung.tiles = [t, t, t, t];
        return true;
      }
    }
    let tiles;
    if (meldType === 'pung') tiles = [t, t, t];
    else if (meldType === 'kong') tiles = [t, t, t, t];
    else {
      if (t >= 27 || t % 9 > 6) { flash('「上」要撳順子最細嗰隻（例如 3-4-5 撳 3）'); return false; }
      tiles = [t, t + 1, t + 2];
    }
    if (list.length >= 4) { flash(who + '最多 4 組副露'); return false; }
    const fromSeen = [];
    // 碰／槓：打出嗰隻通常已經記咗喺已見
    if (meldType !== 'chow' && state.seen[t] > 0) { state.seen[t]--; fromSeen.push(t); }
    if (meldType === 'chow') {
      const cands = tiles.filter(x => state.seen[x] > 0);
      if (cands.length) { const x = pickClaimed(cands); state.seen[x]--; fromSeen.push(x); }
    }
    // 仲係超過 4 隻，就再由已見度扣
    const need = {};
    for (const x of tiles) need[x] = (need[x] || 0) + 1;
    for (const x in need) {
      while (used(+x) + need[x] > 4 && state.seen[x] > 0) { state.seen[x]--; fromSeen.push(+x); }
      if (used(+x) + need[x] > 4) {
        for (const y of fromSeen) state.seen[y]++;
        flash('隻牌數目唔夠組成呢個副露');
        return false;
      }
    }
    list.push({ type: meldType, tiles, fromSeen });
    return true;
  }

  let flashTimer;
  function flash(msg) {
    const h = $('targetHint');
    const old = h.dataset.orig || h.textContent;
    h.dataset.orig = old;
    h.textContent = (/^(門風|連莊|已撤銷|有新版本)/.test(msg) ? '🔄 ' : '⚠️ ') + msg;
    h.style.color = '#ffd27a';
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { h.textContent = h.dataset.orig; h.style.color = ''; }, 2500);
  }

  const HINTS = {
    hand: '撳下面嘅牌加入手牌（摸牌後應有 14 隻）。撳手牌可以刪除。',
    meld: '揀「碰／上／槓」，再撳隻牌加入你自己嘅副露。',
    seen: '撳下面嘅牌記低其他人打出咗嘅牌。',
    opp: '揀邊個對手、碰／上／槓，再撳隻牌。AI 會估佢做緊咩大牌。',
  };

  $('target').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    target = b.dataset.t;
    for (const x of $('target').children) x.classList.toggle('on', x === b);
    $('meldType').classList.toggle('show', target === 'meld' || target === 'opp');
    $('oppSel').classList.toggle('show', target === 'opp');
    $('targetHint').textContent = HINTS[target];
    delete $('targetHint').dataset.orig;
  });
  $('oppSel').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    oppSel = +b.dataset.p;
    for (const x of $('oppSel').children) x.classList.toggle('on', x === b);
  });
  $('meldType').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    meldType = b.dataset.m;
    for (const x of $('meldType').children) x.classList.toggle('on', x === b);
  });
  $('clearHand').addEventListener('click', () => { state.hand.fill(0); state.melds = []; state.flowers = new Array(8).fill(false); save(); render(); });
  $('clearSeen').addEventListener('click', () => {
    state.seen.fill(0); state.recent = [];
    // 清咗已見之後，刪副露唔好再將打出嗰隻變返出嚟
    for (const m of state.melds) m.fromSeen = [];
    for (const list of state.opp) for (const m of list) m.fromSeen = [];
    save(); render();
  });
  // 撳兩下先清（artifact 入面唔可以用 confirm）
  function twoTap(id, label, action) {
    let armed = null;
    $(id).addEventListener('click', () => {
      const b = $(id);
      if (armed) {
        clearTimeout(armed); armed = null; b.textContent = label;
        action();
        return;
      }
      b.textContent = '再撳確認';
      armed = setTimeout(() => { armed = null; b.textContent = label; }, 3000);
    });
  }
  // 新一局：清牌＋轉風
  twoTap('clearAll', '新一局', () => { state = newState(); save(); rotateWinds(); render(); });
  // 連莊：清牌，唔轉風、唔加次數
  twoTap('keepDealer', '連莊', () => { state = newState(); save(); flash('連莊：門風、圈風唔變'); render(); });

  // 轉風：莊家過咗下家，自己門風 東→北→西→南→東
  // 門風轉返去「起手門風」即係成個圈打完，就轉圈風 東→南→西→北
  const NEXT_SEAT = { 27: 30, 30: 29, 29: 28, 28: 27 };
  const NEXT_ROUND = { 27: 28, 28: 29, 29: 30, 30: 27 };
  function stepsFromStart() {
    let t = +$('startSeat').value, n = 0;
    while (t !== +$('seatWind').value && n < 4) { t = NEXT_SEAT[t]; n++; }
    return n;
  }
  function showRot() { $('rotInfo').textContent = '已轉 ' + stepsFromStart() + '／4'; }
  function setWind(id, v) { $(id).value = String(v); setPref(id, String(v)); refreshSnap(); }
  function rotateWinds() {
    const seat = +$('seatWind').value, round = +$('roundWind').value;
    const next = NEXT_SEAT[seat];
    setWind('seatWind', next);
    let msg = '門風轉咗做「' + MJ.tileName(next) + '」';
    if (next === +$('startSeat').value) {
      setWind('roundWind', NEXT_ROUND[round]);
      msg += '，圈風轉咗做「' + MJ.tileName(NEXT_ROUND[round]) + '」';
    }
    showRot();
    flash(msg);
  }
  // 改起手門風（開台時）：門風跟住變做起手門風
  $('startSeat').addEventListener('change', () => {
    setPref('startSeat', $('startSeat').value);
    setWind('seatWind', +$('startSeat').value);
    showRot(); render();
  });
  { const v = getPref('startSeat'); if (v !== null) $('startSeat').value = v; }
  $('seatWind').addEventListener('change', showRot);

  for (const id of ['roundWind', 'seatWind', 'minFan', 'noFlowerFan', 'mode', 'sevenPairs', 'style', 'stage']) {
    const el = $(id);
    const saved = getPref(id);
    if (saved !== null) { if (el.type === 'checkbox') el.checked = saved === '1'; else el.value = saved; }
    el.addEventListener('change', () => {
      setPref(id, el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value);
      if (id === 'roundWind' || id === 'seatWind') refreshSnap();
      render();
    });
  }

  showRot();
  refreshSnap();
  $('undo').addEventListener('click', undo);
  updateUndoBtn();

  function settings() {
    return {
      roundWind: +$('roundWind').value, seatWind: +$('seatWind').value, minFan: +$('minFan').value,
      flowerParts: flowerParts(), mode: $('mode').value,
      allowSevenPairs: $('sevenPairs').checked, sevenPairsFan: 3,
      style: $('style').value, stage: $('stage').value,
    };
  }

  // 現物記錄：打出／記低已見嘅次序（冇人食先會繼續打落去，所以全部當現物）
  function logDiscard(t) {
    state.recent.push(t);
    if (state.recent.length > 40) state.recent.splice(0, state.recent.length - 40);
  }
  function unlogDiscard(t) {
    const i = state.recent.lastIndexOf(t);
    if (i >= 0) state.recent.splice(i, 1);
  }

  // ---------- 花牌 ----------
  // 0–3 春夏秋冬，4–7 梅蘭菊竹；東 1、南 2、西 3、北 4
  const FLOWER_NAMES = ['春', '夏', '秋', '冬', '梅', '蘭', '菊', '竹'];
  function seatNo() { return +$('seatWind').value - 27; } // 0–3
  function flowerParts() {
    const f = state.flowers || [];
    const cnt = f.filter(Boolean).length;
    if (cnt === 0) return $('noFlowerFan').checked ? [{ name: '無花', fan: 1 }] : [];
    const parts = [];
    const me = seatNo();
    for (const set of [0, 4]) {
      const has = [0, 1, 2, 3].map(i => !!f[set + i]);
      if (has.every(Boolean)) parts.push({ name: '一台花（' + (set ? '梅蘭菊竹' : '春夏秋冬') + '）', fan: 2 });
      else if (has[me]) parts.push({ name: '正花（' + FLOWER_NAMES[set + me] + '）', fan: 1 });
    }
    return parts;
  }
  // 花糊：七隻花即刻食糊 3 番、八隻（八仙過海）8 番；唔使理手牌，亦唔加其他番
  function flowerWin() {
    const cnt = (state.flowers || []).filter(Boolean).length;
    if (cnt === 8) return { name: '八仙過海', fan: 8 };
    if (cnt === 7) return { name: '七隻花', fan: 3 };
    return null;
  }
  function renderFlowers() {
    const box = $('flowers'); box.innerHTML = '';
    const me = seatNo();
    FLOWER_NAMES.forEach((nm, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'flower' + (state.flowers[i] ? ' on' : '') + (i % 4 === me ? ' mine' : '');
      b.innerHTML = nm + '<small>' + (i % 4 + 1) + '</small>';
      b.title = (i % 4 === me ? '正花' : '') + nm;
      b.addEventListener('click', () => { state.flowers[i] = !state.flowers[i]; save(); render(); });
      box.appendChild(b);
    });
    const fw = flowerWin();
    const parts = flowerParts();
    $('flowerFan').textContent = fw ? '🌸 花糊：' + fw.name + ' ' + fw.fan + ' 番'
      : parts.length ? parts.map(p => p.name + ' ' + p.fan).join('、') + ' 番' : '冇花番';
  }

  // 打出一隻牌：由手牌移去已見
  function discard(t) {
    if (!state.hand[t]) return;
    state.hand[t]--; state.seen[t]++;
    logDiscard(t);
    save(); render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- 畫面 ----------
  function render() {
    // 鍵盤
    const kb = $('keyboard'); kb.innerHTML = '';
    for (let t = 0; t < 34; t++) {
      const left = 4 - used(t);
      kb.appendChild(tileEl(t, { badge: left, dim: left <= 0, onClick: () => addTile(t) }));
    }

    // 副露
    const md = $('melds'); md.innerHTML = '';
    state.melds.forEach((m, i) => {
      const g = document.createElement('div'); g.className = 'meld';
      g.title = '撳一下刪除（手牌會還返）';
      const remove = () => {
        state.melds.splice(i, 1);
        for (const x of m.fromHand || []) if (used(x) < 4) state.hand[x]++;
        for (const x of m.fromSeen || []) if (used(x) < 4) state.seen[x]++;
        save(); render();
      };
      for (const t of m.tiles) g.appendChild(tileEl(t, { small: true, onClick: remove }));
      if (m.concealed) { const tag = document.createElement('span'); tag.className = 'hint'; tag.textContent = '暗'; tag.style.alignSelf = 'center'; g.appendChild(tag); }
      md.appendChild(g);
    });
    md.style.display = state.melds.length ? '' : 'none';

    // 手牌
    const hd = $('hand'); hd.innerHTML = '';
    let n = 0;
    for (let t = 0; t < 34; t++) for (let k = 0; k < state.hand[t]; k++) {
      n++;
      hd.appendChild(tileEl(t, { onClick: () => { state.hand[t]--; save(); render(); } }));
    }
    const target14 = 14 - 3 * state.melds.length;
    $('handCount').textContent = '（' + n + '／' + target14 + '）';
    if (!n) hd.innerHTML = '<div class="empty">未有手牌 — 用上面鍵盤輸入</div>';

    // 對手副露
    const od = $('oppMelds'); od.innerHTML = '';
    ['上家', '對家', '下家'].forEach((who, pi) => {
      const row = document.createElement('div'); row.className = 'opp-row';
      const lab = document.createElement('span'); lab.className = 'opp-name'; lab.textContent = who;
      row.appendChild(lab);
      const list = state.opp[pi];
      if (!list.length) { const e = document.createElement('span'); e.className = 'hint'; e.textContent = '未有'; row.appendChild(e); }
      list.forEach((m, i) => {
        const g = document.createElement('div'); g.className = 'meld';
        const remove = () => { list.splice(i, 1); for (const x of m.fromSeen || []) if (used(x) < 4) state.seen[x]++; save(); render(); };
        for (const t of m.tiles) g.appendChild(tileEl(t, { small: true, onClick: remove }));
        row.appendChild(g);
      });
      od.appendChild(row);
    });

    // 已見
    const sd = $('seen'); sd.innerHTML = '';
    let sc = 0;
    for (let t = 0; t < 34; t++) for (let k = 0; k < state.seen[t]; k++) {
      sc++;
      sd.appendChild(tileEl(t, { small: true, onClick: () => { state.seen[t]--; unlogDiscard(t); save(); render(); } }));
    }
    $('seenCount').textContent = sc ? '（' + sc + '）' : '';

    // 現物：最近打出、冇人食嘅牌（新到舊）
    const gd = $('genbutsu'); gd.innerHTML = '';
    const recent = state.recent.slice(-MJ.TUNE.genbutsuWindow).reverse();
    recent.forEach((t, age) => {
      const el = tileEl(t, { small: true });
      el.style.opacity = String(1 - 0.6 * age / MJ.TUNE.genbutsuWindow);
      gd.appendChild(el);
    });
    $('genbutsuRow').style.display = recent.length ? '' : 'none';

    // 花
    renderFlowers();

    renderResult(n, target14);
  }

  function waitsHtml(waits) {
    const box = document.createElement('div'); box.className = 'waits';
    for (const w of waits) box.appendChild(tileEl(w.tile, { small: true, badge: w.left, dim: w.left === 0 }));
    return box;
  }

  const fanText = (f, short) => MJ.fanText(f, short);

  function routeTable(routes, limit) {
    const box = document.createElement('div'); box.className = 'route-list';
    routes.slice(0, limit).forEach(r => {
      const d = document.createElement('div'); d.className = 'r';
      d.innerHTML = '<span>' + r.route.name + '</span><span>' + MJ.shantenText(r.shanten) + '・入章 ' + r.ukeire + '・' + fanText(r.fan, true) + '</span>';
      box.appendChild(d);
    });
    return box;
  }

  // 食糊卡：可以剔自摸、槓上開花、槓上槓自摸、海底撈月、天糊、地糊
  function winCard(w, minFan) {
    const c = document.createElement('div'); c.className = 'rec win';
    const txt = document.createElement('div'); txt.className = 'txt';
    c.appendChild(txt);
    const draw = () => {
      const total = MJ.winTotal(w.fan.secured, winExtras);
      const extra = MJ.WIN_EXTRAS.filter(x => winExtras[x.id]).map(x => x.name);
      txt.innerHTML = '<b>🎉 食糊！' + (total >= 13 ? '爆棚' : total + ' 番') + '</b><br>' + MJ.fanBreakdown(w.fan) +
        (extra.length ? '<br>＋ ' + extra.join('、') : '') +
        (total < minFan ? '<br>⚠️ 未夠 ' + minFan + ' 番起糊，唔食得' : '');
      for (const b of chips.children) b.classList.toggle('on', !!winExtras[b.dataset.id]);
    };
    const chips = document.createElement('div'); chips.className = 'chips';
    for (const x of MJ.WIN_EXTRAS) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.id = x.id;
      b.textContent = x.name + ' ' + x.label;
      b.onclick = () => {
        winExtras[x.id] = !winExtras[x.id];
        // 自摸／槓上開花／槓上槓自摸 只揀一個
        if (x.group && winExtras[x.id]) for (const y of MJ.WIN_EXTRAS) if (y.group === x.group && y !== x) winExtras[y.id] = false;
        // 冇揀任何自摸（食出銃）就唔可以有海底撈月
        if (x.group && !MJ.WIN_EXTRAS.some(y => y.group === 'tsumo' && winExtras[y.id])) winExtras.haitei = false;
        // 海底撈月一定係自摸
        if (x.id === 'haitei' && winExtras.haitei && !MJ.WIN_EXTRAS.some(y => y.group === 'tsumo' && winExtras[y.id])) winExtras.tsumo = true;
        draw();
      };
      chips.appendChild(b);
    }
    txt.after(chips);
    const wrap = document.createElement('div'); wrap.style.flex = '1';
    wrap.appendChild(txt); wrap.appendChild(chips);
    c.appendChild(wrap);
    draw();
    return c;
  }

  const DANGER_CLASS = { '安全': 'd0', '低': 'd1', '中': 'd2', '高': 'd3' };
  function dangerTd(d) { return '<td><span class="dg ' + DANGER_CLASS[d.level] + '">' + d.level + '</span></td>'; }

  // 手牌每隻牌嘅危險度（由安全排到危險）
  function dangerList(res) {
    const det = document.createElement('details');
    det.open = res.stage >= 0.6;
    det.innerHTML = '<summary>🛡️ 防守：手牌危險度（牌局' + MJ.stageText(res.stage) + '，場上已見 ' + res.seenTotal + ' 隻）</summary>';
    const notes = [];
    for (const th of res.threats || []) for (const n of th.notes) notes.push('🎯 ' + th.player + '：' + n);
    if (notes.length) {
      const w = document.createElement('div'); w.className = 'warn'; w.innerHTML = notes.join('<br>');
      det.appendChild(w);
      det.open = true;
    }
    const box = document.createElement('div'); box.className = 'route-list';
    const list = res.options.slice().sort((a, b) => a.danger.score - b.danger.score);
    for (const o of list) {
      const row = document.createElement('div'); row.className = 'r dgrow';
      row.appendChild(tileEl(o.tile, { small: true }));
      const t = document.createElement('span'); t.style.flex = '1'; t.style.marginLeft = '8px';
      t.innerHTML = '<span class="dg ' + DANGER_CLASS[o.danger.level] + '">' + o.danger.level + '</span> ' + o.danger.reasons.join('；');
      row.appendChild(t);
      box.appendChild(row);
    }
    det.appendChild(box);
    if (res.seenTotal < 8 && $('stage').value === 'auto') {
      const p = document.createElement('p'); p.className = 'hint';
      p.textContent = '提示：記低「場上已見」嘅牌，防守先計得準；或者喺設定揀「進度」。';
      det.appendChild(p);
    }
    return det;
  }

  function renderResult(n, target14) {
    const out = $('result'); out.innerHTML = '';
    const fw = flowerWin();
    if (fw) {
      const b = document.createElement('div'); b.className = 'rec win';
      b.innerHTML = '<div class="txt"><b>🌸 花糊！' + fw.fan + ' 番</b><br>' + fw.name + ' 花糊 ' + fw.fan + ' = ' + fw.fan + ' 番<br>即刻食糊，唔計手牌番。</div>';
      out.appendChild(b);
      return;
    }
    if (n === 0) { out.innerHTML = '<div class="empty">輸入手牌之後會即刻分析。</div>'; return; }
    const s = Object.assign({}, settings(), state);
    const res = MJ.analyze(s);

    if (res.kind === 'invalid') {
      out.innerHTML = '<div class="empty">而家有 ' + n + ' 隻手牌。摸牌後應該有 <b>' + target14 + '</b> 隻（等緊摸牌時 ' + (target14 - 1) + ' 隻）。</div>';
      return;
    }

    if (res.kind === 'waiting') {
      const std = res.summary.std, best = res.summary.best;
      const card = document.createElement('div'); card.className = 'rec';
      card.innerHTML = '<div class="txt"><b>' + MJ.shantenText(std.shanten) + '</b><br>' +
        (std.shanten === 0 ? '聽緊以下牌（數字 = 仲剩幾多隻）：' : '有用嘅入章（共 ' + std.ukeire + ' 隻）：') + '</div>';
      out.appendChild(card);
      out.appendChild(waitsHtml(std.waits));
      if (best.route.id !== 'std') {
        const p = document.createElement('p'); p.className = 'hint';
        p.textContent = '做番方向：' + best.route.name + '（' + MJ.shantenText(best.shanten) + '，' + fanText(best.fan) + '）';
        out.appendChild(p);
        out.appendChild(waitsHtml(best.waits));
      }
      const det = document.createElement('details');
      det.innerHTML = '<summary>所有路線</summary>';
      det.appendChild(routeTable(res.routes, 12));
      out.appendChild(det);
      return;
    }

    // 14 隻：揀打邊隻
    if (res.win.length) {
      out.appendChild(winCard(res.win[0], s.minFan));
      out.appendChild(document.createElement('br'));
    }

    const top = res.options[0];
    const card = document.createElement('div'); card.className = 'rec';
    card.appendChild(tileEl(top.tile));
    const txt = document.createElement('div'); txt.className = 'txt';
    const lines = MJ.explain(top, s);
    txt.innerHTML = '<b>' + lines[0] + '</b><br>' + lines.slice(1).join('<br>');
    card.appendChild(txt);
    out.appendChild(card);

    const showWaits = top.best.route.id === 'std' ? top.std : top.best;
    if (showWaits.waits.length) {
      const p = document.createElement('p'); p.className = 'hint'; p.style.margin = '8px 0 0';
      p.textContent = showWaits.shanten === 0 ? '打完聽：' : '打完之後等呢啲牌入章：';
      out.appendChild(p);
      out.appendChild(waitsHtml(showWaits.waits));
    }

    const act = document.createElement('div'); act.className = 'actions';
    const b1 = document.createElement('button'); b1.className = 'primary';
    b1.textContent = '✅ 打出' + MJ.tileName(top.tile);
    b1.onclick = () => discard(top.tile);
    act.appendChild(b1);
    out.appendChild(act);

    // 其他選擇
    const tbl = document.createElement('table');
    tbl.innerHTML = '<tr><th>打</th><th>向聽</th><th>入章</th><th>方向</th><th>番(估)</th><th>危險</th><th></th></tr>';
    res.options.slice(0, 8).forEach((o, i) => {
      const tr = document.createElement('tr'); if (i === 0) tr.className = 'top';
      const td0 = document.createElement('td'); td0.appendChild(tileEl(o.tile, { small: true }));
      tr.appendChild(td0);
      const r = s.mode === 'efficiency' ? o.std : o.best;
      tr.insertAdjacentHTML('beforeend',
        '<td>' + (r.shanten < 0 ? '糊' : r.shanten === 0 ? '叫糊' : r.shanten) + '</td>' +
        '<td>' + r.ukeire + '</td><td>' + (r.route.id === 'std' ? '自由' : r.route.name) + '</td><td>' + fanText(r.fan, true) + '</td>' + dangerTd(o.danger));
      const tdb = document.createElement('td');
      const b = document.createElement('button'); b.className = 'small-btn'; b.textContent = '打';
      b.onclick = () => discard(o.tile);
      tdb.appendChild(b); tr.appendChild(tdb);
      tbl.appendChild(tr);
    });
    const det0 = document.createElement('details'); det0.open = true;
    det0.innerHTML = '<summary>其他選擇</summary>';
    det0.appendChild(tbl);
    out.appendChild(det0);

    out.appendChild(dangerList(res));

    const det = document.createElement('details');
    det.innerHTML = '<summary>打「' + MJ.tileName(top.tile) + '」之後各路線分析</summary>';
    det.appendChild(routeTable(top.routes, 12));
    out.appendChild(det);
  }

  render();

  // 離線用（PWA）：只喺 https 或者本機先登記
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* 唔支援就算 */ });
      // 已經有舊版喺度，新版裝好就提一提（牌局記錄唔會冇）
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.addEventListener('controllerchange', () => flash('有新版本，下次開就用到'));
      }
    });
  }
})();
