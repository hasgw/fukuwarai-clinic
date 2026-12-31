// 計算のテスト。画面のない所で動かす
const assert = require('assert'), { C, L, seeded, spec } = require('./load');
const OPS = Object.keys(C.ops), HOSPS = Object.keys(C.hospitals), TRENDS = Object.keys(C.trends), all = C.order;
const json = v => JSON.stringify(v), same = (a, b) => assert.equal(json(a), json(b));
const start = (t = 'wasurebana', face = L.normal) => ({ ...L.newRound(t), face: L.copyFace(face), before: L.copyFace(face) });
const rolls = (...v) => () => v.shift();   // 破れる見込みがあれば、最初に破れるか。次に、失敗するか（小さいと失敗）。最後に、失敗なら種類、うまくいけば効き目（0が最小、1が最大）
const S = require('./sim');
const tear = (r, o) => L.operate({ ...r, wear: { ...r.wear, [C.ops[o].part]: 5 } }, o, 'shochikubai', () => 0);   // 必ず破れる
const wild = rng => { const f = { outline: { s: .7 + rng() * .6 } }; for (const id of all) f[id] = { x: 25 + rng() * 250, y: 25 + rng() * 310, s: .3 + rng() * 1.7, a: rng() * 360 - 180 }; return f; };
const tests = [], test = (name, fn) => tests.push([name, fn]);

test('二重全切開は、松竹梅75万、大学病院36万、モリモリ15万。会計では22万', () => {
  const r = start(), yen = h => L.quote(r, 'zensekkai', h).yen, bill = h => L.total(L.operate(r, 'zensekkai', h, rolls(.9, .5)));
  assert.deepEqual([yen('shochikubai'), yen('daigaku'), yen('morimori')], [750000, 360000, 150000]);
  assert.deepEqual([bill('shochikubai'), bill('daigaku'), bill('morimori')], [750000, 360000, 220000]);
  assert.equal(L.receipt(L.operate(r, 'zensekkai', 'morimori', rolls(.9, .5))).map(x => x.label + x.yen).join(), '二重全切開150000,麻酔代50000,アフターケア代20000');
});
test('レシートの全行を足すと、合計とぴったり合う。値段は全部、整数の円', () => {
  const rng = seeded(1); let most = 0;
  for (let k = 0; k < 1000; k++) {
    let r = start(TRENDS[k % TRENDS.length], wild(rng)), shown = 0, fees = 0;
    for (let i = 0; i < 40; i++) {
      const o = OPS[Math.floor(rng() * OPS.length)], h = HOSPS[Math.floor(rng() * 3)], q = L.quote(r, o, h), next = L.operate(r, o, h, rng);
      if (next !== r) { shown += q.yen; if (h === 'morimori') fees += 70000; } r = next;
    }
    const rows = L.receipt(r); assert(rows.every(x => Number.isInteger(x.yen) && x.yen > 0));
    assert.equal(rows.reduce((s, x) => s + x.yen, 0), L.total(r)); assert.equal(L.total(r), shown + fees); most = Math.max(most, rows.length);
  }
  return `1,000回、最長${most}行`;
});
test('大学病院は、標準20万未満の4つだけを断る。断られたら何も変わらない', () => {
  const face = L.copyFace(L.normal); face.mouth.s = .9; face.browL.x = 130; const r = start('dekakuchi', { ...face, outline: { s: 1.2 } });
  assert.deepEqual(OPS.filter(o => L.quote(r, o, 'daigaku').reason === 'refuse').map(o => C.ops[o].name), ['二重埋没法', '眉アートメイク', 'リップヒアルロン酸', 'エラボトックス']);
  for (const o of ['maibotsu', 'artmake', 'lip', 'botox']) assert.strictEqual(L.operate(r, o, 'daigaku'), r);
  assert.notStrictEqual(L.operate(r, 'lip', 'shochikubai'), r); assert.equal(C.hospitals.daigaku.refuse, 'それは病気ではありません');
});
test('モリモリは25%で失敗し、効き目は80〜200%。大学病院は80〜100%、松竹梅は100%で、失敗なし', () => {
  const N = 10000, out = [];
  for (const [h, lo, hi, fail] of [['morimori', .8, 2, .25], ['daigaku', .8, 1, 0], ['shochikubai', 1, 1, 0]]) {
    const rng = seeded(2), e = Array.from({ length: N }, () => L.operate(start(), 'zensekkai', h, rng).log[0]), rate = e.filter(x => x.failed).length / N;
    const power = e.filter(x => !x.failed).map(x => x.power); assert(power.every(v => v >= lo && v <= hi) && Math.max(...power) > hi - .01 && Math.min(...power) < lo + .01); assert(Math.abs(rate - fail) <= .01); out.push(rate * 100 + '%');
  }
  return '失敗 ' + out.join('、');
});
test('失敗は、部位ごとの2種類から同じくらい起きる。元の顔の値は動かず、点だけ半分。次に成功すると、失敗が消えて、その術も効く', () => {
  same(Object.values(C.fails).map(f => f.map(x => x.name)), [['目と口のお引っ越し', '片目だけ特盛り'], ['眉がひげになった', '眉が大ゲンカ'], ['さかさ鼻', '鼻がふたつ'], ['おでこに口', 'たて口'], ['おまんじゅう', '細長ごぼう']]);
  const rng = seeded(8), kinds = {}; for (let k = 0; k < 40000; k++) { const f = L.operate(start(), 'zensekkai', 'morimori', rng).fails.eye; if (f) kinds[f] = (kinds[f] || 0) + 1; } const [a, b] = Object.values(kinds); assert(Object.keys(kinds).length === 2 && Math.abs(a / (a + b) - .5) < .02);
  let n = 0;
  for (const t of TRENDS) for (const part in C.parts) for (const kind of [0, .9]) {
    const face = L.copyFace(L.normal); face.outline.s = 1.05; for (const id of all) Object.assign(face[id], { x: face[id].x + 20, y: face[id].y - 18, a: 12 }); const r = start(t, face), o = L.opsOf(part).find(o => L.works(r, o)); if (!o) continue; n++;
    const x = L.operate(r, o, 'morimori', rolls(.24, kind)), id = C.fails[part][kind ? 1 : 0].id; same(x.face, face); same(x.fails, { [part]: id }); assert.equal(x.log[0].failed, id); assert(L.visu(x) <= L.visu(r)); assert.equal(L.rawScore(x.face, t), L.rawScore(face, t));
    let sum = 0, w = 0; for (const id of L.ids) { const k = C.trends[t].oshi.includes(id) ? 2 : 1; sum += k * L.point(id, face[id], t) * (L.partOf[id] === part ? .5 : 1); w += k; } assert.equal(L.visu(x), Math.round(100 * (sum / w) ** 2));
    // 選べる術は、失敗する前と同じ。医者は、どうすればもどるかを言う
    for (const o of OPS) assert.equal(L.works(x, o), L.works(r, o)); assert.equal(L.diagnose(x, part), `${C.parts[part].name}は、次がうまくいけば、もどります`);
    // 直した後は、失敗しなかった時と同じ顔、同じ点。元の値にもどるのは、見た目も
    const fixed = L.operate(x, o, 'shochikubai', rolls(.9, .5)), once = L.operate(r, o, 'shochikubai', rolls(.9, .5)); same(fixed.face, once.face); same(fixed.fails, {}); assert.equal(L.visu(fixed), L.visu(once)); same(L.looks(fixed), L.looks(once)); same(L.looks(r), { ...face, top: [], torn: {} });
    // もう一度失敗しても、点は半分のまま。破れと重なっても半分のまま
    const twice = L.operate(x, o, 'morimori', rolls(.1, 0)), both = L.operate({ ...x, wear: { [part]: 5 } }, o, 'daigaku', rolls(0)); assert.equal(L.visu(twice), L.visu(x)); if (both.log.length > 1) { assert(both.torn[part] && both.fails[part] === id); assert.equal(L.visu(both), L.visu(x)); same(both.face, face); }
  } return `${n}通り`;
});
test('失敗と破れの絵は、どんな顔でも紙の中に収まり、元の値を変えない', () => {
  const rng = seeded(4); let n = 0;
  for (let k = 0; k < 3000; k++) { const t = TRENDS[k % TRENDS.length], r = start(t, wild(rng)); r.face.outline.s = L.goals[t].outline.s;   // 遊びの中でありうる大きさと傾きまで
    for (const id of all) Object.assign(r.face[id], { a: rng() * 40 - 20, s: .35 + rng() * (Math.max(1, ...TRENDS.map(t => L.goals[t][id].s)) - .35) });
    for (const part in C.parts) { if (rng() < .5) r.fails[part] = C.fails[part][rng() < .5 ? 0 : 1].id; if (rng() < .3) r.torn[part] = true; } const was = json(r), f = L.looks(r); assert.equal(json(r), was);
    for (const id of [...f.top, ...(f.nose2 ? ['nose', 'nose2'] : []), 'outline']) { const [x0, y0, x1, y1] = L.extent(id, f[id]); n++; assert(x0 >= 2 && y0 >= 2 && x1 <= 298 && y1 <= 358, `${id} ${json(r.fails)} ${[x0, y0, x1, y1].map(Math.round)}`); }
    // 失敗も破れもない部位は、値のまま（引っ越しに巻き込まれる口は除く）
    for (const id of all) if (!r.fails[L.partOf[id]] && !r.torn[L.partOf[id]] && !(id === 'mouth' && r.fails.eye === 'hikkoshi')) same(f[id], r.face[id]); }
  return `3,000通り、${n}個`;
});
test('失敗図鑑は15個。壊れた保存や、知らない名前は読まない', () => {
  assert.equal(L.book.length, 15); assert.equal(new Set(L.book.map(b => b.name)).size, 15); assert.equal(L.book.filter(b => Object.keys(b.torn).length).length, 5);
  for (const junk of [null, 3, 'hige', {}, ['x', 1, null]]) same(L.validBook(junk), []); same(L.validBook(['torn-eye', 'hige', 'hige', 'x']), ['torn-eye', 'hige']);
  const seen = new Set(), rng = seeded(12); for (let k = 0; k < 4000; k++) { const r = { ...start('tengu', { ...L.normal, mouth: { x: 200, y: 190, s: 1, a: 20 } }), wear: Object.fromEntries(Object.keys(C.parts).map(p => [p, 2.5])) }, o = OPS.filter(o => L.works(r, o))[k % 9]; const page = L.page((o ? L.operate(r, o, 'morimori', rng) : r).log[0] ?? {}); if (page) seen.add(page.id); } assert(seen.size >= 9, seen.size);
});
test('機械に遊ばせる：でたらめに最後まで選ぶと中央78点以下、点の見込みで選ぶと中央88点以上。考える人は、大学病院と松竹梅をどちらも25%以上使う', () => {
  const { messy, random, think } = require('./sim'), mid = a => [...a].sort((x, y) => x - y)[a.length >> 1], N = 1400, out = [];
  for (const [name, act] of [['でたらめ', random], ['考える人', think]]) { const rng = seeded(77), end = [], used = {}; let all = 0; for (let k = 0; k < N; k++) { const r = act(messy(rng, TRENDS[k % TRENDS.length]), rng); end.push(L.visu(r)); for (const e of r.log) { used[e.hosp] = (used[e.hosp] || 0) + 1; all++; } }
    const share = h => Math.round(used[h] / all * 100); if (name === 'でたらめ') assert(mid(end) <= 78, mid(end)); else assert(mid(end) >= 88 && share('daigaku') >= 25 && share('shochikubai') >= 25, `${mid(end)} ${json(used)}`);
    out.push(`${name} 中央${mid(end)}点、平均${(all / N).toFixed(1)}回、${HOSPS.map(h => C.hospitals[h].short + share(h) + '%').join(' ')}`); }
  return `${N}通りずつ。${out.join('。')}`;
});
test('平安リバイバル：でたらめの中央は82点以下、考える人の中央は90点以上', () => {
  // でたらめの点は、76点前後と96点前後の2つに分かれる。少ない回数だと中央がぶれるので、多めに遊ばせる
  const { messy, random, think } = require('./sim'), mid = (act, n) => { const rng = seeded(22); return Array.from({ length: n }, () => L.visu(act(messy(rng, 'heian'), rng))).sort((x, y) => x - y)[n >> 1]; }, a = mid(random, 2500), b = mid(think, 200);
  assert(a <= 82 && b >= 90 && b - a >= 10, `${a} ${b}`); return `でたらめ${a}点、考える人${b}点`;
});
for (const list of [TRENDS.filter(t => t !== 'heian').slice(0, 3), TRENDS.filter(t => t !== 'heian').slice(3)]) test(`考える人は、でたらめより10点以上高い：${list.map(t => C.trends[t].name).join('、')}`, () => {
  const { messy, random, think } = require('./sim'), mid = (act, t, n) => { const rng = seeded(22); return Array.from({ length: n }, () => L.visu(act(messy(rng, t), rng))).sort((x, y) => x - y)[n >> 1]; };
  return list.map(t => { const a = mid(random, t, 600), b = mid(think, t, 100); assert(b - a >= 10, `${t} ${a} ${b}`); return `${a}→${b}点`; }).join('、');
});
test('蒙古ひだ形成は、目だけを、正解の大きさまで小さくする。相場38万円', () => {
  const o = C.ops.mouko; same([o.part, o.name, o.yen, o.does, L.note(start('heian'), 'mouko')], ['eye', '蒙古ひだ形成', 380000, { shrink: .35 }, '目が小さく']); assert.equal(L.opsOf('eye').length, 8);
  const r = start('heian'), to = L.operate(r, 'mouko', 'shochikubai', rolls(.9, .5)).face; for (const id of L.ids) { const eye = id.startsWith('eye'); same(to[id], eye ? { ...r.face[id], s: to[id].s } : r.face[id]); if (eye) assert(Math.abs(to[id].s - .65) < 1e-9); }
  for (const t of TRENDS) { const r = start(t, L.goals[t]); for (const id of ['eyeL', 'eyeR']) r.face[id].s *= 1.4; assert(L.works(r, 'mouko'), t); const f = L.change(r, 'mouko', 2); for (const id of ['eyeL', 'eyeR']) assert(Math.abs(f[id].s - L.goals[t][id].s) < 1e-9, '正解より小さくなった ' + t); }
});
test('失敗した部位の次の1回だけ、どの病院でも術の値段が1.5倍。麻酔代などは増えない', () => {
  const failed = L.operate(start(), 'zensekkai', 'morimori', rolls(.1, .5));
  assert.deepEqual(HOSPS.map(h => L.quote(failed, 'zensekkai', h).yen), [225000, 540000, 1125000]);
  assert.equal(L.quote(failed, 'maibotsu', 'shochikubai').yen, 375000);   // 同じ部位なら、別の術でも
  assert.equal(L.quote(failed, 'kobana', 'shochikubai').yen, 750000);     // 別の部位は、そのまま
  const fixed = L.operate(failed, 'zensekkai', 'morimori', rolls(.9, .5));
  assert.equal(L.receipt(fixed).map(x => x.label + x.yen).join(), '二重全切開150000,麻酔代50000,アフターケア代20000,修正 二重全切開225000,麻酔代50000,アフターケア代20000');
  assert.equal(L.quote(fixed, 'zensekkai', 'shochikubai').yen, 750000);
  assert.equal(L.quote(L.operate(failed, 'zensekkai', 'morimori', rolls(.1, .5)), 'zensekkai', 'shochikubai').yen, 1125000);   // また失敗したら、次もまた
  assert.deepEqual(L.quote(tear(failed, 'zensekkai'), 'kobana', 'shochikubai').redo, false);
  assert.equal(L.quote(L.operate(failed, 'kobana', 'shochikubai', rolls(.9, .5)), 'zensekkai', 'daigaku').yen, 540000);       // 間に別の部位をはさんでも残る
});
test('正解を行きすぎず、上限も超えない。決まった向きの術は、逆へは動かない', () => {
  const rng = seeded(3), side = (from, to, goal) => { const d = to - from, g = goal - from; assert(Math.abs(d) <= Math.abs(g) + 1e-9 && d * g >= -1e-12); return Math.abs(d); };
  for (let k = 0; k < 20000; k++) {
    const t = TRENDS[k % TRENDS.length], r = start(t, wild(rng)), o = OPS[k % OPS.length], { does, part } = C.ops[o], hi = 2, next = { face: L.change(r, o, rng() * hi) };
    for (const id of L.ids) {
      const p = r.face[id], q = next.face[id], g = L.goals[t][id];
      if (!C.parts[part].ids.includes(id)) { same(p, q); continue; }
      const s = side(p.s, q.s, g.s); assert(s <= p.s * ((g.s > p.s ? does.grow : does.shrink) || 0) * hi + 1e-9);
      if (id === 'outline') continue;
      const max = does.side || does.in || does.out || 0; assert(side(p.x, q.x, g.x) <= max * hi + 1e-9);
      side(p.y, q.y, g.y); assert(Math.abs(q.y - p.y) <= (does.vert || does.up || does.down || 0) * hi + 1e-9);
      if (does.up) assert(q.y <= p.y); if (does.down) assert(q.y >= p.y); if (does.vert && Math.abs(g.y - p.y) > 80) assert(q.y !== p.y);
      if (does.in) assert((q.x - p.x) * (id === 'eyeL' ? 1 : -1) >= 0); if (does.out) assert((q.x - p.x) * (id === 'eyeL' ? 1 : -1) <= 0);
      const need = L.normDeg(g.a - p.a), a = L.normDeg(q.a - p.a); assert(Math.abs(a) <= Math.min(Math.abs(need), (does.turn || 0) * hi) + 1e-9 && a * need >= -1e-9);
    }
  }
});

test('紙の傷みは、大学病院で0.5、ほかの2院で1増える。破れる確率は、それまでの傷みで決まる', () => {
  const want = [0, 0, 0, 5, 10, 18, 25, 35, 45, 58, 70]; same(C.tear, { step: .5, risk: want });
  want.forEach((v, i) => assert.equal(L.risk({ wear: { nose: i / 2 } }, 'nose'), v)); assert.equal(L.risk({ wear: { nose: 9 } }, 'nose'), 70); assert.equal(L.risk(start(), 'nose'), 0);
  const face = L.copyFace(L.normal); face.mouth = { x: 200, y: 190, s: 1, a: 20 }; let r = start('heian', face);
  for (const [h, luck, wear] of [['daigaku', [.5], .5], ['daigaku', [.5], 1], ['morimori', [.1, .5], 2], ['shochikubai', [.99, .9, .5], 3]]) { r = L.operate({ ...r, face }, 'ryogaku', h, rolls(...luck)); assert.equal(r.wear.mouth, wear); }   // 3回目は失敗。それでも増える
  same(Object.keys(r.wear), ['mouth']);
  // 確率どおりに破れる
  const N = 20000, rng = seeded(9); return '破れた割合 ' + want.map((v, i) => { let n = 0; for (let k = 0; k < N; k++) if (L.operate({ ...start(), wear: { eye: i / 2 } }, 'zensekkai', 'shochikubai', rng).torn.eye) n++; assert(Math.abs(n / N * 100 - v) < 1.2, `${v}% ${n / N}`); return Math.round(n / N * 100); }).join('、') + '%';
});
test('破れたら、術は効かず、代金はかかり、その部位はもう手術できない。点は半分になり、元の顔の値は変わらない', () => {
  for (const t of TRENDS) for (const part in C.parts) for (const h of HOSPS) {
    const face = L.copyFace(L.normal); face.outline.s = 1.05; for (const id of all) Object.assign(face[id], { x: face[id].x + 20, y: face[id].y - 18, a: 12 });
    const r = { ...start(t, face), wear: { [part]: 5 } }, o = L.opsOf(part).find(o => L.quote(r, o, h).ok); if (!o) continue;
    const q = L.quote(r, o, h), x = L.operate(r, o, h, rolls(.69)), e = x.log.at(-1); assert.equal(e.torn, true); same(x.face, r.face); assert.equal(e.yen, q.yen); assert.equal(L.total(x), q.yen + C.hospitals[h].fees.reduce((s, f) => s + f[1], 0));
    assert(L.opsOf(part).every(o => !L.works(x, o) && HOSPS.every(h => !L.quote(x, o, h).ok && L.operate(x, o, h) === x))); assert(!L.operate(r, o, h, rolls(.7, .9, .5)).torn[part]);
    // 点は、その部位だけ半分。ほかの部位は、そのまま手術できる
    let sum = 0, w = 0; for (const id of L.ids) { const k = C.trends[t].oshi.includes(id) ? 2 : 1; sum += k * L.point(id, face[id], t) * (L.partOf[id] === part ? .5 : 1); w += k; } assert.equal(L.visu(x), Math.round(100 * (sum / w) ** 2)); assert(L.visu(x) <= L.visu(r));
    for (const o of OPS) if (C.ops[o].part !== part) assert.equal(L.works(x, o), L.works(r, o));
    assert.equal(L.speaker(x).mood, L.done(x) ? 'end' : 'bad'); assert.equal(L.speaker(x).hosp, h); if (!L.done(x)) assert.equal(L.diagnose(x, part), `${C.parts[part].name}は、破れました。ほかの部位へ`);
    assert.equal(L.result(x).now, L.visu(x)); const look = json(x); L.looks(x); assert.equal(json(x), look, '見た目を作ると、元の値が変わる');
  }
  // 全部の部位が破れたら、ビジュは4分の1になり、選べる術がなくなる
  const r = { ...start('heian'), torn: Object.fromEntries(Object.keys(C.parts).map(p => [p, true])) }; assert(L.done(r)); assert.equal(L.visu(r), Math.round(L.rawScore(r.face, 'heian') / 4)); assert.equal(L.diagnose(r, 'eye'), '現代の医学では、ここまで'); assert.equal(L.operate(r, 'zensekkai', 'morimori'), r);
  for (const p in C.parts) assert.equal(L.grade({ ...start('heian', L.goals.heian), torn: { [p]: true } }, p), '△');
});
test('効かない術は選べず、お金も取らない', () => {
  let r = start('wasurebana'); for (let i = 0; i < 4; i++) r = L.operate(r, 'kobana', 'shochikubai', rolls(.9, .5));
  assert.equal(r.log.length, 2); assert.equal(r.face.nose.s, .35); assert.equal(L.quote(r, 'kobana', 'shochikubai').reason, 'same'); assert.strictEqual(L.operate(r, 'kobana', 'shochikubai'), r);
});
test('医者の一言：いちばんひどいずれを言い、効く術がなければ「現代の医学では、ここまで」', () => {
  const say = (t, part, p) => { const f = L.copyFace(L.goals[t]); Object.assign(f[C.parts[part].ids[0]], p); return L.diagnose(start(t, f), part); };
  assert.equal(say('wasurebana', 'nose', { a: 40, s: .5 }), '場所はいい。傾きがひどい'); assert.equal(say('wasurebana', 'mouth', { x: 200 }), '大きさはいい。場所がひどい');
  assert.equal(say('wasurebana', 'outline', { s: 1.2 }), '横幅がひどい'); assert.equal(say('dekakuchi', 'brow', { s: 1 }), '傾きはいい。大きさがおしい'); assert.equal(say('heian', 'eye', { s: 1 }), '傾きはいい。大きさがおしい'); assert.equal(say('heian', 'eye', { s: .68 }), '現代の医学では、ここまで');
  // その部位にだけ効く術がない時は、ほかの部位へ案内する
  const f = L.copyFace(L.goals.wasurebana); f.nose.s = 1; const r = start('wasurebana', f); assert(!L.done(r)); assert.equal(L.diagnose(r, 'eye'), '目は、ここまで。ほかの部位へどうぞ'); assert.equal(L.diagnose(r, 'nose'), '傾きはいい。大きさがひどい');
  for (const t of TRENDS) for (const p in C.parts) assert.equal(L.diagnose(start(t, L.goals[t]), p), '現代の医学では、ここまで');
});
// 目標の場所から、どれだけずれているか
const away = (p, goal) => Math.hypot(p.x - goal.x, p.y - goal.y), FACE = L.ids.filter(id => id !== 'outline');
test('選べるのは、効き目100%で、ビジュが2点以上上がるか、16以上ずれた部位が5以上近づく術だけ', () => {
  same([C.minGain, C.far], [2, { place: 16, near: 5, drop: .5 }]); const rng = seeded(6); let up2 = 0, near5 = 0, no = 0, least = 9;
  for (let k = 0; k < 3000; k++) {
    const t = TRENDS[k % TRENDS.length], r = start(t, wild(rng));
    for (const o of OPS) { const to = L.change(r, o, 1), up = L.rawScore(to, t) - L.rawScore(r.face, t), near = C.parts[C.ops[o].part].ids.some(id => id !== 'outline' && away(r.face[id], L.goals[t][id]) >= 16 && away(r.face[id], L.goals[t][id]) - away(to[id], L.goals[t][id]) >= 5);
      const ok = L.quote(r, o, 'shochikubai').ok; assert.equal(ok, up >= 2 || near && up >= -.5, `${t} ${o}`); if (!ok) { no++; continue; }
      if (up >= 2) { up2++; assert(L.score(L.operate(r, o, 'shochikubai').face, t) - L.score(r.face, t) >= 2); } else { near5++; least = Math.min(least, up); assert.notEqual(C.ops[o].part, 'outline'); } }
  }
  // 輪郭は、点が2点以上上がる時だけ
  for (const t of TRENDS) for (const s of [.7, .85, 1, 1.15, 1.3]) { const r = start(t, L.copyFace(L.goals[t])); r.face.outline = { s }; for (const o of L.opsOf('outline')) assert.equal(L.works(r, o), L.rawScore(L.change(r, o, 1), t) - L.rawScore(r.face, t) >= 2); }
  assert(up2 > 1000 && near5 > 1000 && no > 1000); return `点で選べる${up2}、場所で選べる${near5}（ビジュの変わり方は、いちばん低くて${least.toFixed(2)}点）、選べない${no}`;
});
test('部位を上下左右に最大50ずらした顔から、選べる術がなくなるまで施術する。破れなかった部位は外れたまま残らず、60回以内に終わり、「ここまで」が早すぎない', () => {
  const rng = seeded(31); let left = 0, max = 0, sum = 0, said = 0, rip = 0;
  for (let k = 0; k < 3000; k++) {
    const t = TRENDS[k % TRENDS.length]; let r = start(t); for (const id of FACE) Object.assign(r.face[id], L.keepOnPaper({ x: r.face[id].x + (rng() - .5) * 100, y: r.face[id].y + (rng() - .5) * 100 }));
    for (;;) {
      const can = OPS.filter(o => L.quote(r, o, 'shochikubai').ok), n = r.log.length; assert(n <= 60, `${t} 60回で終わらない`);
      // 医者の「ここまで」と、選べる術が残っているかが合っている。終わった時は全部の回で、途中は5回に1回で見る
      if (k % 5 === 0 || !can.length) { for (const p in C.parts) { const text = L.diagnose(r, p), some = can.some(o => C.ops[o].part === p); said++; assert.equal(/ここまで|破れました/.test(text), !some, `${t} ${p}「${text}」`); assert.equal(text === '現代の医学では、ここまで', !can.length); }
        assert.equal(L.done(r), !can.length); assert.equal(L.speaker(r).mood === 'end', !can.length); }
      if (!can.length) break;
      const o = can[Math.floor(rng() * can.length)], hosps = Object.keys(C.hospitals).filter(h => L.quote(r, o, h).ok); r = L.operate(r, o, hosps[Math.floor(rng() * hosps.length)], rng); assert.equal(r.log.length, n + 1);
    }
    max = Math.max(max, r.log.length); sum += r.log.length; if (FACE.some(id => !r.torn[L.partOf[id]] && away(r.face[id], L.goals[t][id]) >= 16)) left++; if (Object.keys(r.torn).length) rip++;
  }
  assert(left / 3000 <= .01, `16以上ずれた部位が残る回 ${left}`); return `3,000通り。16以上ずれた部位が残る回 ${(left / 30).toFixed(2)}%、施術は平均${(sum / 3000).toFixed(1)}回、最大${max}回、どこかが破れた回 ${(rip / 30).toFixed(0)}%。一言${said}回`;
});
test('部位の点は、位置0.4、傾き0.2、大きさ0.4。上限までずれると、その分は0', () => {
  const g = L.goals.heian, p = d => L.point('nose', { ...g.nose, ...d }, 'heian'), near = (a, b) => assert(Math.abs(a - b) < 1e-9, a + ' ' + b);
  near(p({}), 1); near(p({ x: 170 }), .8); near(p({ x: 190 }), .6); near(p({ x: 275 }), .6); near(p({ a: -15 }), .9); near(p({ a: 30 }), .8); near(p({ a: 170 }), .8); near(p({ s: .8 * Math.exp(.4) }), .8); near(p({ s: .8 * Math.exp(-.8) }), .6); near(p({ x: 275, a: 90, s: 2.5 }), 0);
  const o = s => L.point('outline', { s: 1.12 * Math.exp(s) }, 'heian'); near(o(0), 1); near(o(.1), .5); near(o(-.2), 0); near(o(.5), 0);
});
test('ふつうの顔は、忘れ鼻58、でか口73、離れ目58、平安39、つり目52、真ん中ぎゅっ51、天狗鼻66点。正解どおりの顔は全部100点で◎', () => {
  assert.deepEqual(['wasurebana', 'dekakuchi', 'hanareme', 'heian', 'tsurime', 'mannaka', 'tengu'].map(t => L.score(L.normal, t)), [58, 73, 58, 39, 52, 51, 66]);
  for (const t of TRENDS) { assert.equal(L.score(L.goals[t], t), 100); for (const p in C.parts) assert.equal(L.mark(p, L.goals[t], t), '◎'); }
  const at = v => L.mark('outline', { ...L.goals.heian, outline: { s: 1.12 * Math.exp(.2 * (1 - v)) } }, 'heian'); assert.equal([.99, .851, .849, .601, .599, .301, .299].map(at).join(''), '◎◎○○△△×');
});
test('紙のずれは10〜25、パーツの傾きは20度まで', () => { const rng = seeded(5); let far = 0, tilt = 0; for (let i = 0; i < 5000; i++) { const p = L.shiftPaper(rng), d = Math.hypot(p.dx, p.dy); assert(d >= 10 - 1e-9 && d <= 25 + 1e-9 && Math.abs(p.tilt) <= 20); far = Math.max(far, d); tilt = Math.max(tilt, Math.abs(p.tilt)); } assert(far > 24.5 && tilt > 19.5); });
test('最初は忘れ鼻。全部出るまで同じ流行が出ず、予告どおりに進む', () => {
  for (let k = 0; k < 300; k++) { const rng = seeded(k); let m = L.firstMonths(rng), seen = []; assert.equal(m[0], 'wasurebana');
    for (let i = 0; i < 28; i++) { seen.push(m[0]); m = L.nextMonths(m, rng); assert(L.validMonths(m)); assert.notEqual(m[0], seen.at(-1)); }
    for (let c = 0; c < 4; c++) assert.equal(new Set(seen.slice(c * 7, c * 7 + 7)).size, 7); }
  for (const junk of [null, [], ['x'], 'heian', [1]]) assert(!L.validMonths(junk));
});
test('流行が6つだった頃に保存した順番は、そのまま最後まで進む。天狗鼻は、その次の一巡から出る', () => {
  const old = TRENDS.filter(t => t !== 'tengu'); assert.equal(old.length, 6); assert.equal(TRENDS[0], 'wasurebana');
  for (let k = 0; k < 600; k++) { const rng = seeded(k), saved = JSON.parse(json(old.map(t => [rng(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 1 + k % 6)));
    assert(L.validMonths(saved)); let m = saved; for (let i = 1; i < saved.length; i++) { m = L.nextMonths(m, rng); same(m, saved.slice(i)); }
    const last = m[0]; m = L.nextMonths(m, rng); same([...m].sort(), [...TRENDS].sort()); assert.notEqual(m[0], last); }
});
test('天狗鼻では、隆鼻術が選べる。前の6つの流行には、鼻がふつうより大きい正解はない', () => {
  const r = start('tengu'); assert(L.works(r, 'ryubi') && L.works(r, 'encho') === false); assert(L.score(L.operate(r, 'ryubi', 'shochikubai', rolls(.9, .5)).face, 'tengu') >= 68);
  same(TRENDS.filter(t => L.goals[t].nose.s > 1), ['tengu']); assert(C.comments.hit.tengu.length === 2);
});
test('予想との差、最多いいね、最高額、85点以上の最安、前回の合計', () => {
  const r = { ...L.operate(start(), 'kobana', 'shochikubai', rolls(.9, .5)), guess: 1000000 }, x = L.result(r);
  assert.equal(x.total, 750000); assert.equal(x.diff, -250000); assert(x.now > x.was); assert(!('perPoint' in x)); assert.equal(x.times, 1);
  let rec = L.validRecords(null); same(rec, { most: null, max: null, best: null, last: null });
  rec = L.record(rec, { now: 84, total: 500 }, 30); same(rec, { most: 30, max: 500, best: null, last: 500, newMost: true, newMax: true, newBest: false });
  rec = L.record(rec, { now: 85, total: 900 }, 20); same(rec, { most: 30, max: 900, best: 900, last: 900, newMost: false, newMax: true, newBest: true });
  rec = L.record(rec, { now: 95, total: 700 }, 31); same(rec, { most: 31, max: 900, best: 700, last: 700, newMost: true, newMax: false, newBest: true });
  rec = L.record(rec, { now: 90, total: 0 }, 31); same(rec, { most: 31, max: 900, best: 700, last: 0, newMost: false, newMax: false, newBest: false });
  same(L.validRecords(rec), { most: 31, max: 900, best: 700, last: 0 });
  same(L.validRecords({ max: 900, best: 700 }), { most: null, max: 900, best: 700, last: null });   // 前の版の記録は、そのまま引き継ぐ
  same(L.validRecords({ most: NaN, max: 'x', best: -1, last: -1 }), { most: null, max: null, best: null, last: null });
});
test('予想との差で、いいねの倍率が決まる（境目は、ちょうどまで入る）', () => {
  const guess = 10000000, times = d => L.bonus(guess + d, guess).times;
  for (const sign of [1, -1]) for (const [d, want] of [[0, 5], [100000, 5], [100001, 3], [500000, 3], [500001, 2], [2000000, 2], [2000001, 1], [9000000, 1]]) assert.equal(times(sign * d), want, `差 ${sign * d}`);
  assert.equal(L.bonus(0, 1000000).times, 1); same(C.bonus.map(b => b.slice(0, 2)), [[.01, 5], [.05, 3], [.2, 2]]); same(L.bonus(0, 1000000).words, []);
  for (const [near, n] of C.bonus) assert(spec().includes(`${near * 100}%以内なら${n}倍`), `SPEC.md に ${near * 100}%以内 ${n}倍 がない`);
});
test('施術中に見せる合計は、麻酔代とアフターケア代を入れず、あることだけを伝える', () => {
  same(L.tab(start()), { yen: 0, more: false }); let r = L.operate(start(), 'kobana', 'shochikubai', rolls(.9, .5)); same(L.tab(r), { yen: L.total(r), more: false });
  r = L.operate(r, 'ganken', 'shochikubai', rolls(.9, .5)); assert.equal(r.log.length, 2); same(L.tab(r), { yen: L.total(r), more: false });
  r = L.operate(r, 'glamorous', 'morimori', () => .9); assert.equal(r.log.length, 3); const fees = L.receipt(r).filter(x => x.fee).reduce((s, x) => s + x.yen, 0); assert(fees > 0); same(L.tab(r), { yen: L.total(r) - fees, more: true });
});
test('予想900万円：予算に合わせる人のいいねは、点だけの人の1.5倍以上。予想100万円ですぐ会計は、得にならない', () => {
  const T = Object.keys(C.trends), mid = a => a.sort((x, y) => x - y)[a.length >> 1], n = 140;
  const run = (way, guess) => { const rng = seeded(31), out = []; for (let i = 0; i < n; i++) { const r = way({ ...S.messy(rng, T[i % T.length]), guess }, rng); out.push(L.likes(r, rng) * L.result(r).times); } return mid(out); };
  const plain = run(S.think, 9000000), aim = run(S.aim, 9000000), quick = run(S.quick, 1000000); assert(aim >= plain * 1.5, `予算に合わせる人 ${aim}、点だけの人 ${plain}`); assert(quick < plain && quick < aim, `すぐ会計 ${quick}`);
  return `いいねの中央：点だけ ${plain}、予算に合わせる ${aim}、100万円ですぐ会計 ${quick}`;
});
test('合計が出た時のばあばの一言は、500万円未満、1,000万円未満、それ以上の3つ', () => {
  const say = yen => C.bill.says[L.cheer(yen)][1];
  for (const v of [0, 220000, 4999999]) assert.equal(say(v), 'あら、安いねえ'); for (const v of [5000000, 9999999]) assert.equal(say(v), '車が買えたねえ'); for (const v of [10000000, 1234567890]) assert.equal(say(v), 'ひーっ、腹いたい！');
});
test('コメントは30個以上で、同じ物がなく、19字以内。からかわない物の言葉が入っていない', () => {
  const T = C.comments, every = [...Object.values(T.hit).flat(), ...T.best, ...T.miss, ...T.yen.flatMap(x => x[1]), ...Object.values(T.hosp).flat(), ...T.fail.flatMap(x => x[1]), ...Object.values(T.left).flat()];
  assert(every.length >= 30); assert.equal(new Set(every).size, every.length); same(Object.keys(T.hosp).slice(1), HOSPS); same(Object.keys(T.hit).slice(0, -1), TRENDS);
  for (const c of every) { assert([...c].length <= 19, c); assert(!/肌|色白|色黒|太[いっ]|デブ|やせ|痩|体型|体重|歳|若|老|年寄|おば|おじ|ばば|じじ|男|女|ブス|ブサ|不細工|不美人|きも|血|傷/.test(c), c); }
  return every.length + '個';
});
test('コメントは、点、合計、よく使った病院、失敗した回数に合わせて3つ。前の2回と同じ物は出ない', () => {
  const T = C.comments, rng = seeded(11), log = (...a) => a.map(([hosp, yen = 1, failed = false]) => ({ op: 'ryogaku', hosp, yen, failed })), at = (l, t = 'heian', face = L.goals[t]) => ({ ...start(t, face), log: l });
  assert.equal(L.favorite(at([])), 'none'); assert.equal(L.favorite(at(log(['morimori'], ['daigaku'], ['morimori']))), 'morimori'); assert.equal(L.favorite(at(log(['morimori'], ['daigaku']))), 'daigaku', '同じ回数なら最後の病院'); assert.equal(L.favorite(at(log(['shochikubai'], ['shochikubai'], ['daigaku']))), 'shochikubai');
  assert(T.best.every(c => L.pools(at([]))[0].includes(c))); same(L.pools(at([], 'heian', L.normal))[0], T.miss); assert(T.hit.dekakuchi.every(c => L.pools(at([], 'dekakuchi', L.normal))[0].includes(c)) && !L.pools(at([], 'dekakuchi', L.normal))[0].includes(T.best[0]));
  for (const [yen, i] of [[2999999, 1], [3000000, 2], [9999999, 2], [10000000, 3], [29999999, 3], [30000000, 4]]) same(L.pools(at(log(['daigaku', yen])))[1], T.yen[i][1]); same(L.pools(at([]))[1], T.yen[0][1]);
  const bad = n => L.pools(at(log(...Array(n).fill(['morimori', 1, true]))))[2]; assert(!bad(0).some(c => T.fail[0][1].includes(c))); assert(T.fail[0][1].every(c => bad(1).includes(c)) && !bad(2).includes(T.fail[1][1][0]) && T.fail[1][1].every(c => bad(3).includes(c)));
  // 失敗や破れが残っていれば、3つ目は、そのコメント。修正した後なら、ふつうのコメント
  const rest = v => L.pools({ ...at(log(['morimori', 1, 'tate'])), ...v })[2]; same(rest({ fails: { mouth: 'tate' } }), T.left.fails); same(rest({ torn: { eye: true } }), T.left.torn); same(rest({ fails: { mouth: 'tate' }, torn: { eye: true } }), [...T.left.fails, ...T.left.torn]); assert(!rest({}).some(c => Object.values(T.left).flat().includes(c)));
  for (let i = 0, past = []; i < 30; i++) { const now = L.comments({ ...at(log(['morimori', 1, 'tate'])), fails: { mouth: 'tate' } }, past, rng); assert.equal(new Set([...now, ...past]).size, 3 + past.length); assert(now.some(c => T.left.fails.includes(c))); past = [...now, ...past].slice(0, 6); }
  for (let k = 0; k < 400; k++) { let past = []; const r = at(log(...Array(k % 7).fill([HOSPS[k % 3], [10, 2e6, 9e6][k % 3], k % 2 > 0])), TRENDS[k % TRENDS.length], k % 5 ? L.normal : L.goals[TRENDS[k % TRENDS.length]]);
    for (let i = 0; i < 8; i++) { const now = L.comments(r, past, rng); assert(now.length === 3 && now.every(c => typeof c === 'string')); assert.equal(new Set([...now, ...past]).size, 3 + past.length); past = [...now, ...past].slice(0, 6); } }
});
test('いいねは点が高いほど多い。一言を言うのは最後に施術した医者で、最初は笑門の教授', () => {
  const r = start('heian', L.goals.heian), n = v => L.likes(r, () => v); assert(n(0) === 10003 && n(1) === 16003); assert(L.likes(start('heian'), () => 1) < n(0));
  same(L.speaker(start('dekakuchi')), { hosp: 'daigaku', mood: 'ok' }); same(L.speaker(r), { hosp: 'daigaku', mood: 'end' });
  const f = start(); f.face.mouth = { x: 200, y: 190, s: 1, a: 20 }; same(L.speaker(L.operate(f, 'ryogaku', 'morimori', rolls(.1, .5))), { hosp: 'morimori', mood: 'bad' }); same(L.speaker(L.operate(f, 'ryogaku', 'shochikubai', rolls(.1, .5))), { hosp: 'shochikubai', mood: 'ok' });
});
test('術の説明が、実際に変わることと合っている。全部の流行と術で', () => {
  // 説明の言葉から、変わると言っていることを読み取る。前後や内外は、向きも見る
  const says = text => ({ up: /上へ/.test(text), down: /下へ/.test(text), in: /内側へ/.test(text), out: /外側へ/.test(text), place: /[上下]へ|側へ|左右|場所/.test(text), turn: /傾き/.test(text), grow: /大きく|広く/.test(text), shrink: /小さく|細く/.test(text), size: /大きく|広く|小さく|細く|大きさ/.test(text) });
  const rng = seeded(21), seen = new Set(), near = new Set(); let n = 0, m = 0;
  for (let k = 0; k < 14000; k++) { const t = TRENDS[k % TRENDS.length], w = [0, .15, .6, 1.3][k % 4], r = start(t, L.copyFace(k % 3 ? L.normal : L.goals[t]));
    for (const id of L.ids) { const f = r.face[id]; if (id === 'outline') { f.s *= 1 + (rng() - .5) * .3 * w; continue; } for (const [key, d] of [['x', 90], ['y', 90], ['a', 60]]) if (rng() < .6) f[key] += (rng() - .5) * d * w; if (rng() < .6) f.s *= 1 + (rng() - .5) * w; Object.assign(f, L.keepOnPaper(f)); f.s = L.clamp(f.s, .25, 2.4); }
    for (const o of OPS) { if (!L.works(r, o)) continue; n++; const text = L.note(r, o), to = L.change(r, o, 1), v = says(text), id0 = C.parts[C.ops[o].part].ids, some = fn => id0.some(id => fn(r.face[id], to[id], id)); seen.add(t + o); if (L.rawScore(to, t) - L.rawScore(r.face, t) < 2) { near.add(t + o); m++; } const why = `${C.trends[t].name} ${C.ops[o].name}「${text}」`;
      assert.equal(v.place, some((a, b) => Math.hypot(a.x - b.x, a.y - b.y) >= 1), why + ' 場所'); assert.equal(v.turn, some((a, b) => Math.abs(L.normDeg(a.a - b.a)) >= 1), why + ' 傾き'); assert.equal(v.size, some((a, b) => Math.abs(b.s / a.s - 1) >= .01), why + ' 大きさ');
      if (v.up) assert(some((a, b) => b.y < a.y), why); if (v.down) assert(some((a, b) => b.y > a.y), why); if (v.in) assert(some((a, b, id) => id.endsWith('L') ? b.x > a.x : b.x < a.x), why); if (v.out) assert(some((a, b, id) => id.endsWith('L') ? b.x < a.x : b.x > a.x), why); if (v.grow) assert(some((a, b) => b.s > a.s), why); if (v.shrink) assert(some((a, b) => b.s < a.s), why); } }
  assert(n > 50000, n); assert.equal(seen.size, TRENDS.length * OPS.length, '確かめていない流行と術の組がある');
  // 外れた部位を近づけるので選べる術（点は2点上がらない）も、場所が動く術の全部の組で見た。口が推しの流行の両顎手術は、いつも2点以上上がるので、この組にはならない
  const movers = OPS.filter(o => Object.keys(C.ops[o].does).some(k => ['up', 'down', 'in', 'out', 'side', 'vert'].includes(k)));
  same(TRENDS.flatMap(t => movers.map(o => t + o)).filter(x => !near.has(x)), TRENDS.filter(t => C.trends[t].oshi.includes('mouth')).map(t => t + 'ryogaku'));
  for (const t of TRENDS) for (const o of OPS) { const r = start(t, L.goals[t]); assert(!L.works(r, o)); assert(L.note(r, o)); }   // 効かない術にも説明がある
  const tengu = start('tengu'); assert.equal(L.note(tengu, 'bisen'), '鼻の傾きが変わる'); tengu.face.nose.a = 20; assert(L.works(tengu, 'bisen')); assert.equal(L.note(tengu, 'bisen'), '鼻の傾きが変わる');
  return `選べる場面${n}回。うち、場所だけで選べる物${m}回（${near.size}組）`;
});
test('手書き風の書体に入れる字が、セリフとコメントの全部に足りている', () => {
  for (const t of TRENDS) assert(!/[ー〜]/.test(C.trends[t].points.slice(0, 2).join('')), '縦書きにできない字がある：' + t);
  const have = new Set(L.lines().join('')), T = C.comments, every = o => typeof o === 'string' ? [o] : Array.isArray(o) ? o.flatMap(every) : o && typeof o === 'object' ? Object.values(o).flatMap(every) : [], rng = seeded(5), said = new Set();
  const comments = every(T); assert.equal(comments.length, 73); for (const c of comments) assert(L.lines().includes(c), c);
  for (const c of [...every(C.laugh), ...every(C.bill.says), ...every(C.granny)]) assert(L.lines().includes(c), c); assert(L.lines().includes(`「${C.hospitals.daigaku.refuse}」`));
  for (let k = 0; k < 20000; k++) { const t = TRENDS[k % TRENDS.length], f = L.copyFace(k % 9 ? L.goals[t] : L.normal), w = rng() * 1.2; for (const id of L.ids) if (id !== 'outline') { f[id].x += (rng() - .5) * 90 * w; f[id].y += (rng() - .5) * 90 * w; f[id].a += (rng() - .5) * 60 * w; f[id].s *= 1 + (rng() - .5) * w; } else f.outline.s *= 1 + (rng() - .5) * .3 * w; const r = start(t, f); for (const p of Object.keys(C.parts)) said.add(L.diagnose(r, p)); }
  assert(said.size >= 25, '一言の種類が少ない ' + said.size); for (const line of said) for (const ch of line) assert(have.has(ch), `読み込んでいない字：${ch}（${line}）`);
});
test('新しい1回は、前の回と何も共有しない', () => { const a = L.newRound(); a.log.push(1); a.fails.eye = 'tokumori'; a.face.outline.s = 9; a.guess = 1; a.wear.eye = 2; a.torn.eye = true; same(L.newRound(), { trendId: 'wasurebana', placed: 0, face: { outline: { s: 1 } }, before: null, guess: 1000000, log: [], fails: {}, wear: {}, torn: {} }); });
test('流行、術、病院の数字が、SPEC.md と index.html で同じ', () => {
  const rows = spec().split('\n').filter(l => l.startsWith('| ')).map(l => l.split('|').slice(1, -1).map(s => s.trim())), find = name => rows.find(c => c.includes(name));
  for (const [name, face, oshi] of [['ふつうの顔', C.normal, []], ...TRENDS.map(t => [C.trends[t].name, C.trends[t].face, C.trends[t].oshi])])
    L.ids.forEach((id, i) => { const cell = find(name)[i + 1], [pos, s, a = '0'] = cell.replace(/\*/g, '').split('／'); assert.equal(id === 'outline' ? +pos : [...pos.split(','), s, a].map(Number).join(), id === 'outline' ? face.outline : [...face[id]].join(), name + id); assert.equal(cell.startsWith('**'), oshi.includes(id)); });
  const read = text => { const d = {}; for (const w of text.split('、')) { const v = parseFloat(w.match(/[\d.]+/)[0]); if (/%/.test(w)) d[w.includes('-') ? 'shrink' : 'grow'] = v / 100; else if (/度/.test(w)) d.turn = v; else if (/上下左右/.test(w)) d.side = d.vert = v; else if (/上下/.test(w)) d.vert = v; else d[{ 左右: 'side', 内側: 'in', 外側: 'out', 上へ: 'up', 下へ: 'down' }[w.slice(0, 2)]] = v; } return d; };
  const sort = o => json(Object.entries(o).sort());
  for (const o of OPS) { const [part, , yen, does] = find(C.ops[o].name); assert.equal(part, C.parts[C.ops[o].part].name); assert.equal(Math.round(parseFloat(yen) * 10000), C.ops[o].yen); assert.equal(sort(read(does)), sort(C.ops[o].does), C.ops[o].name); }
  assert.equal(OPS.length, 25); for (const h of HOSPS) { const c = find(C.hospitals[h].name); assert(c[1].includes(C.hospitals[h].rate + '倍')); const { power, fail, wear } = C.hospitals[h]; assert.equal(c[2], [...new Set(power)].map(v => Math.round(v * 100)).join('〜') + '%'); assert.equal(c[3], fail ? fail * 100 + '%' : 'なし'); assert.equal(+c[4], wear); }
  same(find('それまでの傷み').slice(1).map(Number), C.tear.risk.map((_, i) => i * C.tear.step)); same(find('破れる確率（%）').slice(1).map(Number), C.tear.risk); for (const f of Object.values(C.fails).flat()) assert(spec().includes(`「${f.name}」`), f.name);
});

// 4つに分けて同時に動かし、書いた順に結果を出す。1つでも落ちたら、そこを全部見せる
const { Worker, isMainThread, parentPort } = require('worker_threads');
if (!isMainThread) parentPort.on('message', i => { const [name, fn] = tests[i]; let text, ok = true; try { const more = fn(); text = 'ok  ' + name + (more ? `（${more}）` : ''); } catch (e) { ok = false; text = 'NG  ' + name + '\n' + e.stack.split('\n').slice(0, 14).join('\n'); } parentPort.postMessage({ i, ok, text }); });
else {
  const out = []; let next = 0, left = tests.length, shown = 0;
  for (let k = 0; k < 4; k++) { const w = new Worker(__filename), give = () => next < tests.length ? w.postMessage(next++) : w.terminate();
    w.on('message', m => { out[m.i] = m; while (out[shown]) console.log(out[shown++].text); if (!--left) { const bad = out.filter(m => !m.ok).length; console.log(bad ? `計算 ${bad}件 失敗` : `計算 ${tests.length}件 全部通過`); process.exitCode = bad ? 1 : 0; } give(); }); give(); }
}
