// 流行ごとに機械で遊ばせて、85点までの金額と回数、到達できる最高点、手ごたえのない施術の割合を表にする
// 使い方：node tests/sim.js [回数]。はじめに、紙が破れるルールの釣り合い（でたらめな人と、点の見込みで選ぶ人）を1つの表にする
const { C, L, seeded } = require('./load');
const times = +process.argv[2] || 300, ops = Object.keys(C.ops), hosps = Object.keys(C.hospitals);
const feeOf = h => C.hospitals[h].fees.reduce((s, f) => s + f[1], 0);

// 置き方：覚えた場所に、縦横それぞれ標準偏差 miss の間違いで置く。15がふつう、30は雑
const place = (rng, trend, miss = 15) => {
  const noise = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng()), r = L.newRound(trend);
  for (const id of C.order) r.face[id] = L.drop(L.shiftPaper(rng), { x: L.normal[id].x + noise() * miss, y: L.normal[id].y + noise() * miss });
  r.before = L.copyFace(r.face); return r;
};
// その術で上がりそうなビジュ。効き目は幅の中を7つに分けて平均し、失敗と破れは確率どおりに見込む
const expect = (r, op, hosp, now) => {
  const h = C.hospitals[hosp], { part } = C.ops[op], bad = { ...r.fails, ...r.torn }, { [part]: _, ...fixed } = bad, tear = L.risk(r, part) / 100, n = h.power[0] === h.power[1] ? 1 : 7;
  let up = 0; for (let i = 0; i < n; i++) up += L.rawScore(L.change(r, op, h.power[0] + (h.power[1] - h.power[0]) * (i + .5) / n), r.trendId, fixed) / n;
  const good = (1 - tear) * (1 - h.fail);   // 破れるか失敗すると、その部位の点は半分
  return good * up + (1 - good) * L.rawScore(r.face, r.trendId, { ...bad, [part]: true }) - now;
};
const nowOf = r => L.rawScore(r.face, r.trendId, { ...r.fails, ...r.torn });
// 1円あたりの伸びが、いちばん大きい施術を選ぶ
const choose = (r, allowed) => {
  let best = null; const now = nowOf(r);
  for (const op of ops) {
    if (!L.works(r, op)) continue;
    for (const h of allowed) {
      const q = L.quote(r, op, h); if (!q.ok) continue;
      const gain = expect(r, op, h, now), v = gain / (q.yen + feeOf(h));
      if (gain > .05 && (!best || v > best.v)) best = { op, h, v };
    }
  }
  return best;
};
const play = (r, allowed, rng, goal) => {
  for (let b; L.visu(r) < goal && r.log.length < 80 && (b = choose(r, allowed)); ) r = L.operate(r, b.op, b.h, rng);
  return r;
};
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

// 選べる術と病院を、でたらめに選ぶ。どれも選べなくなるか、max 回で会計へ
const random = (r, rng, max = 30) => {
  while (r.log.length < max) {
    const can = ops.filter(op => L.works(r, op)).flatMap(op => hosps.filter(h => L.quote(r, op, h).ok).map(h => [op, h])); if (!can.length) break;
    r = L.operate(r, ...can[Math.floor(rng() * can.length)], rng);
  }
  return r;
};
// 部位を上下左右に最大35、傾きを最大20度ずらした顔
const messy = (rng, trend) => {
  const r = L.newRound(trend); for (const id of C.order) { const n = L.normal[id]; r.face[id] = { x: n.x + (rng() * 2 - 1) * 35, y: n.y + (rng() * 2 - 1) * 35, s: 1, a: (rng() * 2 - 1) * 20 }; }
  r.before = L.copyFace(r.face); return r;
};
// 点の見込みがいちばん上がる術と病院を選ぶ。同じ見込みなら、紙が傷まない病院。上がる見込みが stop 点以下なら会計へ
const think = (r, rng, stop = .3) => {
  for (;;) {
    let best = null; const now = nowOf(r), wear = h => C.hospitals[h].wear;
    for (const op of ops) if (L.works(r, op)) for (const h of hosps) { if (!L.quote(r, op, h).ok) continue; const up = expect(r, op, h, now); if (up > stop && (!best || up > best.up + 1e-9 || up > best.up - 1e-9 && wear(h) < wear(best.h))) best = { op, h, up }; }
    if (!best) return r; r = L.operate(r, best.op, best.h, rng);
  }
};
// 予想に合わせる人。合計が予想の1%以内なら会計へ。残りの予算を、まだ効く部位の数で割り、それに近い値段の病院を選ぶ。残りが少なくなったら、予想に届く施術を探す
const aim = (r, rng) => {
  for (;;) {
    const now = nowOf(r), sum = L.total(r), left = r.guess - sum, worth = (s, yen) => s * s * L.bonus(yen, r.guess).times, can = [];
    if (L.bonus(sum, r.guess).times === C.bonus[0][1]) return r;
    for (const op of ops) if (L.works(r, op)) for (const h of hosps) { const q = L.quote(r, op, h); if (q.ok) can.push({ op, h, part: C.ops[op].part, cost: q.yen + feeOf(h), up: expect(r, op, h, now) }); }
    const land = can.map(c => ({ ...c, v: worth(now + c.up, sum + c.cost) })).filter(c => L.bonus(sum + c.cost, r.guess).times >= 3).sort((a, b) => b.v - a.v)[0], fit = can.filter(c => c.cost < left && c.up > .3);
    let pick = null;
    if (left > r.guess * .3 && fit.length) {   // まだ余裕がある。いちばん上がる術を、予算に近い病院で
      const top = Math.max(...fit.map(c => c.up)), parts = new Set(fit.filter(c => c.up > 1).map(c => c.part)).size || 1, each = left / Math.max(2, parts);
      pick = fit.filter(c => c.up > top * .6).sort((a, b) => Math.abs(Math.log(a.cost / each)) - Math.abs(Math.log(b.cost / each)))[0];
    } else pick = land && land.v > worth(now, sum) ? land : fit.filter(c => C.hospitals[c.h].fail === 0).sort((a, b) => a.cost - b.cost)[0];
    if (!pick || pick !== land && L.bonus(sum, r.guess).times > 1 && !fit.length) return r;
    r = L.operate(r, pick.op, pick.h, rng);
  }
};
// 予想を100万円にして、すぐ会計へ行く人。1%か5%以内に入る施術を1つ選ぶ
const quick = (r, rng) => {
  const now = nowOf(r), can = ops.flatMap(op => hosps.map(h => ({ op, h, q: L.quote(r, op, h) }))).filter(c => c.q.ok).map(c => ({ ...c, v: (now + expect(r, c.op, c.h, now)) ** 2 * L.bonus(c.q.yen + feeOf(c.h), r.guess).times })).sort((a, b) => b.v - a.v)[0];
  return can ? L.operate(r, can.op, can.h, rng) : r;
};
// 施術の記録を最初の顔からたどり直し、うまくいった施術で上がった点（失敗と破れの半減は除く）を集める
const gains = r => {
  let now = { ...r, face: r.before }; const out = [];
  for (const e of r.log) { if (e.failed || e.torn) continue; const face = L.change(now, e.op, e.power); out.push({ hosp: e.hosp, up: L.score(face, r.trendId) - L.score(now.face, r.trendId) }); now = { ...now, face }; }
  return out;
};

module.exports = { place, play, random, messy, think, aim, quick, gains, hosps };
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads');
const man = v => Math.round(v / 1e4).toLocaleString('ja-JP') + '万';
const ways = { おまかせ: hosps, モリモリだけ: ['morimori'], 大学病院だけ: ['daigaku'], 松竹梅だけ: ['shochikubai'] };
// 正解から40以上外れたパーツ
const far = (face, t) => C.order.filter(id => Math.hypot(face[id].x - L.goals[t][id].x, face[id].y - L.goals[t][id].y) >= 40);
const measure = t => {
  const main = [], small = [], left = [], rate = a => a.length ? (a.filter(g => g.up <= 1).length / a.length * 100).toFixed(1) + '%' : '―';
  for (const [name, allowed] of Object.entries(ways)) {
    const rng = seeded(7), was = [], cost = [], count = [], top = [], topCost = [];
    for (let i = 0; i < times; i++) {
      const r = place(rng, t), a = play(r, allowed, rng, C.cheapLine), b = play(a, allowed, rng, 101);
      was.push(L.score(r.face, t)); top.push(L.visu(b)); topCost.push(L.total(b));
      if (L.visu(a) >= C.cheapLine) { cost.push(L.total(a)); count.push(a.log.length); }
    }
    main.push([C.trends[t].name, mean(was).toFixed(0), name, Math.round(cost.length / times * 100) + '%', cost.length ? man(mean(cost)) : '―', count.length ? mean(count).toFixed(1) : '―', mean(top).toFixed(0), Math.max(...top), man(mean(topCost))]);
  }
  for (const [name, act] of [['最安を選ぶ', (r, rng) => play(r, hosps, rng, 101)], ['でたらめ', random]]) {
    const rng = seeded(11), g = []; for (let i = 0; i < times; i++) g.push(...gains(act(place(rng, t), rng)));
    small.push([C.trends[t].name, name, g.length, rate(g), ...hosps.map(h => { const a = g.filter(x => x.hosp === h); return `${rate(a)}（${a.length}回）`; }), mean(g.map(x => x.up)).toFixed(1)]);
  }
  for (const [name, miss] of [['ふつうに置く', 15], ['雑に置く', 30]]) {
    const rng = seeded(21), was = [], end = [], count = [], parts = {}; let first = 0, last = 0, stuck = 0, low = 0;
    for (let i = 0; i < times; i++) {
      const a = place(rng, t, miss), b = random(a, rng, 60), f = far(b.face, t); if (!L.done(b)) stuck++;
      low += b.face.nose.y - L.goals[t].nose.y >= 15; first += far(a.face, t).length > 0; last += f.length > 0; for (const id of new Set(f.map(id => Object.values(C.parts).find(p => p.ids.includes(id)).name))) parts[id] = (parts[id] || 0) + 1;
      was.push(L.score(a.face, t)); end.push(L.visu(b)); count.push(b.log.length);
    }
    const pct = v => Math.round(v / times * 100) + '%';
    left.push([C.trends[t].name, name, pct(first), pct(last), Object.entries(parts).map(([k, v]) => k + pct(v)).join(' ') || '―', (low / times * 100).toFixed(1) + '%', `${mean(was).toFixed(0)}→${mean(end).toFixed(0)}`, mean(count).toFixed(1), stuck]);
  }
  // でたらめの点は、低い山と高い山に分かれる。中央がぶれないように、5倍の回数で見る
  const both = [['でたらめ', random, times * 5], ['点の見込みで選ぶ', think, times]].map(([name, act, n]) => { const rng = seeded(77), end = [], used = {}, logs = []; let ripped = 0; for (let i = 0; i < n; i++) { const r = act(messy(rng, t), rng); end.push(L.visu(r)); logs.push(r.log.length); ripped += Object.keys(r.torn).length > 0; for (const e of r.log) used[e.hosp] = (used[e.hosp] || 0) + 1; }
    const all = Object.values(used).reduce((s, v) => s + v, 0); return [C.trends[t].name, name, end.sort((a, b) => a - b)[n >> 1], end[Math.floor(n * .1)], end[Math.floor(n * .9)], mean(logs).toFixed(1), Math.round(ripped / n * 100) + '%', ...hosps.map(h => Math.round((used[h] || 0) / all * 100) + '%')]; });
  return { both, main, small, left };
};
if (!isMainThread && workerData?.sim) parentPort.postMessage(measure(workerData.sim));
else if (require.main === module) {
  Promise.all(Object.keys(C.trends).map(t => new Promise((ok, ng) => new Worker(__filename, { argv: [String(times)], workerData: { sim: t } }).on('message', ok).on('error', ng)))).then(all => {
    const table = (head, rows) => console.log([head, ...rows].map(r => r.join('\t')).join('\n'));
    console.log(`流行ごとに${times}回。部位を最大35、傾きを最大20度ずらした顔から`);
    table(['流行', '選び方', '点の中央', '下から1割', '上から1割', '施術の回数', 'どこかが破れた回', ...hosps.map(h => C.hospitals[h].short)], all.flatMap(a => a.both));
    console.log(`\n「${C.cheapLine}点まで」は、届いた回だけの平均`);
    table(['流行', '直す前', '選び方', `${C.cheapLine}点に届いた`, `${C.cheapLine}点までの金額`, '回数', '最高点の平均', 'いちばん高い点', '最高点までの金額'], all.flatMap(a => a.main));
    console.log('\nうまくいった施術で、上がった点が1点以下だった割合');
    table(['流行', '選び方', '施術の回数', '1点以下', ...hosps.map(h => C.hospitals[h].short), '上がった点の平均'], all.flatMap(a => a.small));
    console.log('\n「現代の医学では、ここまで」の時に、正解から40以上外れたパーツが残る割合（でたらめに選ぶ）');
    table(['流行', '置き方', '初めに外れていた', '残った', '残った部位', '鼻が15以上低い', '点の平均', '施術の回数', '途中で止まった回'], all.flatMap(a => a.left));
  });
}
