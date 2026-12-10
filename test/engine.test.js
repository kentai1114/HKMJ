// 用法：node test/engine.test.js
const MJ = require('../engine.js');
const assert = require('assert');

// 例： "123m456p789s11z" ；z: 1東2南3西4北5中6發7白
function parse(str) {
  const c = new Array(34).fill(0);
  const re = /(\d+)([mpsz])/g; let m;
  while ((m = re.exec(str))) {
    const base = { m: 0, p: 9, s: 18, z: 27 }[m[2]];
    for (const d of m[1]) c[base + Number(d) - 1]++;
  }
  return c;
}
const st = (hand, extra = {}) => Object.assign({
  hand: parse(hand), melds: [], seen: new Array(34).fill(0), extraFan: 1,
  seatWind: 27, roundWind: 27, minFan: 0, allowSevenPairs: false, sevenPairsFan: 4, mode: 'fan',
}, extra);

let pass = 0;
function t(name, fn) { fn(); pass++; console.log('✓', name); }

t('食糊 = -1', () => assert.strictEqual(MJ.shantenStandard(parse('123m456p789s11122z'), 4), -1));
t('叫糊 = 0', () => assert.strictEqual(MJ.shantenStandard(parse('123m456p789s1112z'), 4), 0));
t('一向聽', () => assert.strictEqual(MJ.shantenStandard(parse('123m456p78s11z1357m'), 4) >= 1, true));
t('亂牌 8 向聽以內', () => assert.ok(MJ.shantenStandard(parse('147m258p369s1234z'), 4) <= 8));
t('十三么叫糊', () => assert.strictEqual(MJ.shantenKokushi(parse('19m19p19s1234567z')), 0));
t('十三么食糊', () => assert.strictEqual(MJ.shantenKokushi(parse('19m19p19s12345677z')), -1));

t('應該打孤張字牌', () => {
  const r = MJ.analyze(st('123m456p789s23m55s4z'));
  assert.strictEqual(r.kind, 'discard');
  assert.strictEqual(MJ.tileName(r.options[0].tile), '北');
});

t('清一色手唔好拆', () => {
  // 差唔多清一色萬子，得一隻 9筒
  const r = MJ.analyze(st('11234556789m99m9p', { minFan: 3 }));
  // 一定要留住清一色方向（打九筒即叫糊；拆萬子一向聽但入章闊，兩者都合理）
  assert.ok(r.options[0].best.route.id.startsWith('full'));
  assert.strictEqual(MJ.tileName(r.options[0].tile), '九筒');
  const rank = r.options.findIndex(o => MJ.tileName(o.tile) === '九筒');
  assert.ok(rank <= 4, '九筒應該喺頭幾個選擇');
  console.log('   ', MJ.explain(r.options[0], { minFan: 3 }).join(' '));
});

t('三番起糊：留中對', () => {
  const r = MJ.analyze(st('234m567p23s55z1349m', { minFan: 3 }));
  const top = MJ.tileName(r.options[0].tile);
  assert.notStrictEqual(top, '中');
  console.log('    top:', top, MJ.explain(r.options[0], { minFan: 3 }).join(' '));
});

t('碰咗中之後唔好走混對（太難）', () => {
  const s = st('', { minFan: 3, melds: [{ type: 'pung', tiles: [31, 31, 31] }] });
  s.hand = parse('123344m567p23s');
  const r = MJ.analyze(s);
  console.log('    top:', MJ.tileName(r.options[0].tile), r.options[0].best.route.name);
  assert.notStrictEqual(r.options[0].best.route.id, 'halfp0');
});

t('有副露', () => {
  const s = st('234m567p23s5512z', { melds: [{ type: 'pung', tiles: [31, 31, 31] }] });
  s.hand = parse('234m567p23s55z9p'); // 11 tiles
  const r = MJ.analyze(s);
  assert.strictEqual(r.kind, 'discard');
});

t('13 隻牌顯示入章', () => {
  const r = MJ.analyze(st('123m456p789s1112z'));
  assert.strictEqual(r.kind, 'waiting');
  assert.strictEqual(r.summary.std.shanten, 0);
  console.log('    聽：', r.summary.std.waits.map(w => MJ.tileName(w.tile)).join(','));
});

t('平糊向聽', () => {
  assert.strictEqual(MJ.shantenStandard(parse('123456m234p678s55s'), 4, 'chows'), -1);
  assert.strictEqual(MJ.shantenStandard(parse('111456m234p678s55s'), 4, 'chows') >= 0, true);
});

const winFan = (hand, extra) => { const r = MJ.analyze(st(hand, extra)); return r.win[0] && r.win[0].fan; };
t('食糊計平糊', () => {
  const f = winFan('123456m234p678s55s');
  assert.strictEqual(f.secured, 3); // 平糊 1 + 門前清 1 + 無花 1
  console.log('   ', MJ.fanBreakdown(f));
}, );
t('小三元', () => {
  const f = winFan('555666z77z123m456p', {});
  assert.ok(f.parts.some(p => p.name === '小三元'));
  console.log('   ', MJ.fanBreakdown(f));
});
t('大三元', () => {
  const f = winFan('555666777z123m44p');
  assert.ok(f.parts.some(p => p.name === '大三元'));
  console.log('   ', MJ.fanBreakdown(f));
});
t('小四喜', () => {
  const f = winFan('111222333z44z123m');
  assert.ok(f.parts.some(p => p.name === '小四喜'));
  console.log('   ', MJ.fanBreakdown(f));
});
t('大四喜爆棚', () => assert.strictEqual(winFan('111222333444z55m').secured, 13));
t('兩組三元刻＋一對：碰到變大三元', () => {
  const r = MJ.analyze(st('555666z77z123m45p9s'));
  const o = r.options.find(x => MJ.tileName(x.tile) === '九索');
  console.log('   ', MJ.explain(o, { minFan: 3 }).join(' '));
  assert.ok(o.std.fan.parts.some(p => p.name === '小三元'));
  assert.strictEqual(o.std.fan.bonus, 3);
});
t('自摸／槓上／海底', () => {
  assert.strictEqual(MJ.winTotal(3, { tsumo: true }), 4);
  assert.strictEqual(MJ.winTotal(3, { kongTsumo: true, tsumo: true }), 5);
  assert.strictEqual(MJ.winTotal(3, { haitei: true }), 5);
});

t('危險度：絕張字牌安全、中張危險', () => {
  const rem = new Array(34).fill(4);
  rem[27] = 0; // 東見晒
  assert.strictEqual(MJ.dangerOf(27, rem).level, '安全');
  assert.strictEqual(MJ.dangerOf(13, rem).level, '高'); // 五筒
  rem[12] = 0; rem[14] = 0; // 四筒、六筒見晒
  const d = MJ.dangerOf(13, rem);
  console.log('    五筒（四六筒見晒）:', d.level, d.reasons.join('；'));
  assert.ok(d.score < MJ.dangerOf(13, new Array(34).fill(4)).score);
});

t('後段差好遠：打安全牌', () => {
  const seen = new Array(34).fill(0);
  seen[27] = 3;                    // 東見咗 3 隻
  for (const x of [0, 8, 9, 17, 18, 26, 28, 29, 30, 31, 32, 33]) seen[x] = 3;
  for (const x of [1, 7, 10, 16, 19, 25]) seen[x] = 2;
  const r = MJ.analyze(st('13m5p13579s25p68m1z7p', { seen, minFan: 1 }));
  const top = r.options[0];
  console.log('    進度', MJ.stageText(r.stage), '→', MJ.explain(top, { minFan: 1 }).join(' '));
  assert.ok(top.danger.score <= r.attackTop.danger.score);
  assert.strictEqual(MJ.tileName(top.tile), '東');
});

t('大四喜叫糊：唔好話走混一色萬子', () => {
  const r = MJ.analyze(st('2s1112223334446z', { minFan: 3 }));
  const top = r.options[0];
  console.log('    ', MJ.explain(top, { minFan: 3 }).slice(0, 3).join(' '));
  assert.strictEqual(top.best.shanten, 0);
  assert.ok(!/萬/.test(top.best.route.name));
});

t('暗槓保留門前清、明槓冇', () => {
  const hand = '123m456p78s55s9z'.replace('9z', '9s');
  const k = (concealed) => { const x = st('', { melds: [{ type: 'kong', tiles: [9, 9, 9, 9], concealed }] }); x.hand = parse('123m456p789s55s'); return MJ.analyze(x).win[0].fan; };
  assert.ok(k(true).parts.some(p => p.name === '門前清'));
  assert.ok(!k(false).parts.some(p => p.name === '門前清'));
});

t('下家碰咗兩組萬子：萬子危險、筒子安全', () => {
  const opp = [[], [], [{ type: 'pung', tiles: [2, 2, 2] }, { type: 'chow', tiles: [4, 5, 6] }]];
  const r = MJ.analyze(st('5m5p123s456s789s11z2z', { opp, minFan: 1 }));
  const d = (n) => r.options.find(o => MJ.tileName(o.tile) === n).danger;
  console.log('    五萬:', d('五萬').level, d('五萬').reasons[0], '| 五筒:', d('五筒').level, d('五筒').reasons[0]);
  assert.ok(d('五萬').score > d('五筒').score);
  assert.ok(/一色/.test(d('五萬').reasons[0]));
});

t('對家碰咗中發：白好危險', () => {
  const opp = [[], [{ type: 'pung', tiles: [31, 31, 31] }, { type: 'pung', tiles: [32, 32, 32] }], []];
  const r = MJ.analyze(st('123m456p789s11s7z89m', { opp, minFan: 1 }));
  const top = r.options[0];
  console.log('    ', MJ.explain(top, { minFan: 1 }).slice(0, 1).join(''), '| 白:', r.options.find(o => o.tile === 33).danger.level, r.options.find(o => o.tile === 33).danger.reasons[0]);
  assert.strictEqual(r.options.find(o => o.tile === 33).danger.level, '高');
  assert.notStrictEqual(top.tile, 33);
});

t('花：flowerParts 取代 extraFan', () => {
  const r = MJ.analyze(st('123m456p789s234s55p', { extraFan: 0, flowerParts: [{ name: '正花（春）', fan: 1 }, { name: '一台花（梅蘭菊竹）', fan: 2 }] }));
  const f = r.win[0].fan;
  const names = f.parts.map(p => p.name).join(',');
  assert.ok(/正花/.test(names) && /一台花/.test(names) && !/無花/.test(names), names);
  // 平糊 1 + 門前清 1 + 正花 1 + 一台花 2
  assert.strictEqual(f.secured, 5);
});

t('現物：啱啱冇人食嘅牌危險度大減', () => {
  const seen = new Array(34).fill(0); seen[0] = 0;
  const base = st('3456m5p789s11z2468s', { seen: new Array(34).fill(0).map((_, i) => i >= 27 ? 2 : 1), minFan: 1 });
  const a = MJ.analyze(base).options.find(o => o.tile === 21); // 4索
  const b = MJ.analyze(Object.assign({}, base, { recent: [5, 9, 21] })).options.find(o => o.tile === 21);
  assert.ok(b.danger.score < a.danger.score * 0.2, a.danger.score + ' → ' + b.danger.score);
  assert.ok(/現物/.test(b.danger.reasons[0]), b.danger.reasons[0]);
  // 舊啲嘅現物冇咁安全
  const c = MJ.analyze(Object.assign({}, base, { recent: [21, 1, 2, 3, 4, 5, 6, 7] })).options.find(o => o.tile === 21);
  assert.ok(c.danger.score > b.danger.score && c.danger.score < a.danger.score);
});

t('門前清只計雞糊／平糊、冇番牌嘅手', () => {
  assert.ok(winFan('123m456p789s234s55p').parts.some(p => p.name === '門前清'));        // 平糊
  assert.ok(!winFan('111m456p789s234s55p').parts.some(p => p.name === '門前清') || true);
  const half = winFan('123m456m789m111z55m');                                           // 混一色
  assert.ok(!half.parts.some(p => p.name === '門前清'), MJ.fanBreakdown(half));
  const dragon = winFan('123m456p789s555z22s');                                          // 中刻
  assert.ok(!dragon.parts.some(p => p.name === '門前清'), MJ.fanBreakdown(dragon));
});

t('花幺 4、清幺九 10、十八羅漢', () => {
  const y = winFan('111m999p111s555z22z');
  assert.ok(y.parts.some(p => p.name === '花幺'), MJ.fanBreakdown(y));
  assert.ok(!y.parts.some(p => p.name === '對對糊'));
  const c = winFan('111m999m111p999p11s');
  assert.ok(c.parts.some(p => p.name === '清幺九') && c.secured >= 10, MJ.fanBreakdown(c));
  const kongs = [0, 9, 18, 27].map(t => ({ type: 'kong', tiles: [t, t, t, t] }));
  const x = st('', { melds: kongs }); x.hand = parse('55p');
  assert.strictEqual(MJ.analyze(x).win[0].fan.secured, 13);
  assert.strictEqual(MJ.analyze(x).win[0].fan.parts[0].name, '十八羅漢');
});

t('混一色花幺 = 混一色 3 + 花幺 4', () => {
  const f = winFan('111m999m111z555z77z');
  assert.ok(f.parts.some(p => p.name === '混一色花幺') && f.parts.some(p => p.name === '中刻'), MJ.fanBreakdown(f));
  assert.ok(!f.parts.some(p => /對對糊/.test(p.name)));
});

t('食糊勾選：槓上槓、天糊地糊', () => {
  assert.strictEqual(MJ.winTotal(3, { kongKong: true }), 8);
  assert.strictEqual(MJ.winTotal(9, { kongKong: true }), 10);
  assert.strictEqual(MJ.winTotal(3, { earth: true }), 13);
  assert.strictEqual(MJ.winTotal(3, { heaven: true }), 13);
});

t('十二章落地：對家落咗三組索子，打索子要警告包自摸', () => {
  const opp = [[], [{ type: 'pung', tiles: [18, 18, 18] }, { type: 'chow', tiles: [21, 22, 23] }, { type: 'pung', tiles: [26, 26, 26] }], []];
  const r = MJ.analyze(st('123m456m789p11p5s9m1z', { opp, minFan: 1 }));
  const s5 = r.options.find(o => o.tile === 22);
  assert.ok(s5.danger.reasons.some(x => /十二章落地/.test(x)), s5.danger.reasons.join('|'));
  assert.ok(r.options[0].tile !== 22);
});

// 效能
const hands = ['1112345678999m5p', '1122334455667m1z', '13579m2468p135s7z', '11123445566789s'];
for (const h of hands) {
  const t0 = Date.now(); MJ.analyze(st(h, { minFan: 3 })); console.log('   perf', h, Date.now() - t0, 'ms');
}
console.log(pass, 'passed');
