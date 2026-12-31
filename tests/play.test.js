// 画面のテスト。指とマウス、2つの画面の大きさで、題名から投稿までを続けて3周する
// 使い方：node tests/play.test.js   撮った画面は tests/shots/ に入る。一部だけの時は、大きさや中身（laps、parts、first、bet、sound、mood、trends、rough）を選ぶ：node tests/play.test.js 360x560 390x660 trends
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), assert = require('assert');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
const json = v => JSON.stringify(v);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 文字切れ、画面からのはみ出し、文字どうしの重なりを探す
const layout = () => {
  const bad = [], W = innerWidth, H = innerHeight, texts = [];
  // 字は、行の高さではなく、実際に描かれる上下で見る
  const pen = document.createElement('canvas').getContext('2d');
  const ink = t => { const c = getComputedStyle(t.el); pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; const m = pen.measureText(t.t), base = t.top + m.fontBoundingBoxAscent; return { l: t.l, r: t.r, top: base - m.actualBoundingBoxAscent, b: base + m.actualBoundingBoxDescent }; };
  const walk = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    if (!n.data.trim()) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) {
      texts.push({ t: n.data.trim(), el: n.parentElement, l: b.left, r: b.right, top: b.top, b: b.bottom });
      const k = ink(texts.at(-1)); if (!n.parentElement.closest('ol') && (b.left < 0 || b.right > W || k.top < 0 || k.b > H)) bad.push('画面の外：' + n.data.trim());
    }
    if (n.parentElement.closest('ol')) { texts.pop(); const b = n.parentElement.getBoundingClientRect(); if (b.left < 0 || b.right > W) bad.push('レシートが横に切れる：' + n.data); }   // レシートの中は縦に動く
    for (let e = n.parentElement; e.id !== 'app'; e = e.parentElement)
      if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline' && !e.matches('.peek')) { bad.push(`横に切れる：${n.data.trim()} ${e.className}`); break; }
  }
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], c = texts[j];
    if (a.el !== c.el && !(a.el.closest('h1, .visu p') && a.el.closest('h1, .visu p') === c.el.closest('h1, .visu p')) && Math.min(a.r, c.r) - Math.max(a.l, c.l) > 1) { const p = ink(a), q = ink(c); if (Math.min(p.b, q.b) - Math.max(p.top, q.top) > .5) bad.push(`重なり：${a.t} と ${c.t}`); }
  }
  for (const e of document.querySelectorAll('.face')) {   // 顔の絵が、入れ物からはみ出していないか
    if (!e.checkVisibility()) continue;
    const b = e.getBoundingClientRect(), p = (e.closest('.title') ?? e.parentElement).getBoundingClientRect();   // 題名の顔は、わざと下の台の後ろまで大きくしてある。画面からはみ出さなければよい
    if (b.bottom > p.bottom + 1 || b.right > p.right + 1 || b.bottom > H) bad.push('顔の絵がはみ出す');
  }
  for (const e of document.querySelectorAll('button,input')) {
    const b = e.getBoundingClientRect(); if (!e.checkVisibility()) continue;
    if (b.left < 0 || b.right > W || b.top < 0 || b.bottom > H) bad.push('ボタンが画面の外：' + (e.textContent || e.id));
    if (b.height < 44) bad.push('ボタンが小さい：' + e.textContent);
  }
  // 字：いちばん小さくて13px、操作の案内は14px以上。大きさは、CSS の先頭の表の12種類（画面に合わせて変わる題名、流行の名前、合計、ちらしの値段を除く）。太さは400、700、900だけ。書体は M PLUS 1p で、題名の「福笑いクリニック」だけ Dela Gothic One
  const kept = document.getElementById('fonts').textContent.match(/字の一覧：(.*?) \*\//)[1], heavy = '.head strong, .count, h1:not(.title h1), h1:not(.title h1) *, .mast, .cover small, .cover i, #guess, #visu, .visu p, #total, #total *, .main, #bill, #tab, .stamp, .stamp *, .found, .bonus, .bonus *, .which em, .hosps strong, .hosps [data-hosp] b:not([data-hosp=daigaku] b), .hosps b small, .ops .num b, figcaption, figcaption *, #likes, .facts b, .facts em, .flash strong, #forecast', middle = '.doc p, .granny p, .talk li span, .ops .op, .chips button, .chips i, .mute span, .peek small, .which b, #back, .title p, #book, .quote', light = '.ops .note, .which p > span, .title small, .trend .say, .hosps i:not(.quote):not([data-hosp=morimori] i), .panel p, .panel p *:not(b), .paper li > span';
  const seen = [...new Set(texts.map(t => t.el).concat([...document.querySelectorAll('ol li, ol li *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()))))], buttons = [...document.querySelectorAll('button')].filter(b => b.checkVisibility() && !b.disabled);
  for (const e of seen) {
    if (!e.checkVisibility()) continue;
    const c = getComputedStyle(e), px = parseFloat(c.fontSize), what = `${e.textContent.trim().slice(0, 12)} ${px}px ${c.fontWeight}`;
    if (px < 13) bad.push('字が小さい：' + what);
    if (!['400', '700', '900'].includes(c.fontWeight)) bad.push('太さが3つのほか：' + what);
    for (const [list, w] of [[heavy, '900'], [middle, '700'], [light, '400']]) if (e.matches(list) && !(w !== '900' && e.matches(heavy)) && !(w === '400' && e.matches(middle)) && c.fontWeight !== w) bad.push(`太さが${w}でない：${what}`);
    if (!e.closest('.title h1, .trend h1, #total, .post figcaption, [data-hosp=morimori] strong') && ![13, 14, 15, 16, 17, 18, 20, 22, 26, 34, 44, 84].includes(px)) bad.push('決めた大きさのほか：' + what);
    if (e.matches('.when small, .peek small, .big, .big *, .mute span, .foot > p, .head strong') && px < 14) bad.push('操作の案内が小さい：' + what);
    const own = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data.trim()).join('');
    for (const ch of own) if (ch > '~' && !kept.includes(ch)) bad.push(`埋め込んでいない字：${ch}（${own}）`);
    if (c.fontFamily.split(',')[0].replaceAll('"', '') !== (e.closest('.title h1') ? 'Dela Gothic One' : 'M PLUS 1p') || c.fontSynthesis !== 'none') bad.push('書体が違う：' + what);
  }
  for (const t of texts) for (const b of buttons) {
    if (b.contains(t.el) || t.el.closest('.big') || document.querySelector('.big:not([hidden])')) continue;
    const q = b.getBoundingClientRect(), k = ink(t); if (!t.el.closest('#flip, figcaption, .when, .likes, .stamp') && Math.min(k.r, q.right) - Math.max(k.l, q.left) > 1 && Math.min(k.b, q.bottom) - Math.max(k.top, q.top) > .5) bad.push(`字がボタンに重なる：${t.t} と ${b.textContent.trim() || b.id}`);
  }
  // 背景の付いた札やボタンが、となりの字を隠していない
  const solid = [...document.querySelectorAll('#app *')].filter(e => e.checkVisibility({ visibilityProperty: true }) && /^rgb\(|, 0?\.9\d*\)$/.test(getComputedStyle(e).backgroundColor) && !e.matches('.screen,.paper,svg,svg *'));
  const all = document.head.appendChild(document.createElement('style')); all.textContent = '*{pointer-events:auto!important}';   // 重なりの手前と奥を調べる間だけ
  const over = (e, t, x, y) => { const list = document.elementsFromPoint(x, y), i = list.indexOf(e), k = list.indexOf(t.el); return i >= 0 && (k < 0 || i < k); };
  for (const t of texts) { if (!t.el.checkVisibility({ visibilityProperty: true })) continue; const q = ink(t);
    for (const e of solid) { if (e.contains(t.el) || t.el.closest('.big') || document.querySelector('.big:not([hidden])')) continue; const b = e.getBoundingClientRect();
      const x0 = Math.max(q.l, b.left), x1 = Math.min(q.r, b.right), y0 = Math.max(q.top, b.top), y1 = Math.min(q.b, b.bottom);
      if (x1 - x0 > 1 && y1 - y0 > .5 && over(e, t, (x0 + x1) / 2, (y0 + y1) / 2)) bad.push(`札が字にかかる：${t.t} に ${e.textContent.trim().slice(0, 12) || e.className}`);
      if (e.matches('.facts em') && t.el.matches('.facts span') && t.el.parentElement === e.closest('li') && b.top - q.b < 2) bad.push(`札と字の間が2px未満：${t.t} ${(b.top - q.b).toFixed(1)}`); } }
  all.remove();
  // 見た目の決まり：黒ふち、角丸、文字の縁取り、市松模様がない。下に硬い影を付けない。絵（レジ、雑誌、値札、お盆、手ぬぐい、畳のへり）は除く
  const dark = c => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return a > .3 && r * .3 + g * .59 + b * .11 < 70; };
  for (const e of document.querySelectorAll('#app, #app *')) {
    if (!e.checkVisibility() || e.matches('svg, svg *')) continue; const who = e.className || e.id || e.tagName;
    if (parseFloat(getComputedStyle(e).webkitTextStrokeWidth)) bad.push('文字の縁取り：' + who);
    for (const part of [null, '::before', '::after']) { const c = getComputedStyle(e, part); if (part && c.content === 'none') continue;
      if (/conic-gradient\(rgba?\(255, 255, 255/.test(c.backgroundImage)) bad.push('市松模様：' + who);
      if (!e.closest('.till, .cover, .tag, .tray, .cloth, .stage, .paper') && / 0px [1-9][\d.]*px 0px/.test(c.boxShadow)) bad.push('硬い影：' + who);
      if (e.matches('.till, .till *, .cover, .cover i, .tag, .tray, .kaishi, .cloth *, .dot') || part && e.matches('.stage')) continue;
      if (parseFloat(c.borderTopLeftRadius) || parseFloat(c.borderBottomRightRadius)) bad.push('角丸：' + who);
      if (['Top', 'Right', 'Bottom', 'Left'].some(k => parseFloat(c[`border${k}Width`]) && dark(c[`border${k}Color`])) || /inset/.test(c.boxShadow) && dark(c.boxShadow.match(/^rgba?\([^)]*\)/)[0])) bad.push('黒ふち：' + who); }
  }
  if (document.documentElement.scrollWidth > W) bad.push('画面が横に動く');
  return bad;
};

// what：laps＝題名から投稿まで続けて3周、rough＝連打やアプリの行き来、trends＝流行7つと長い表示、parts＝会計などの細かい確認。待ち時間が多いので、別々のページで同時に進める
async function run(browser, width, height, input, what) {
  const tag = `${width}x${height} ${input === 'touch' ? '指' : 'マウス'}`, touch = input === 'touch';
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch, locale: 'ja-JP' });
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push('エラー：' + e.message));
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
  page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errors.push('外から読んでいる：' + r.url()); });   // 書体も埋め込んであり、外からは何も読まない
  await page.addInitScript(() => { window.cancels = 0; addEventListener('pointercancel', () => window.cancels++, true);
    // 変わった瞬間の長さをはかる：施術を押してから、操作の止めと点が消えるまで
    window.moments = []; let from = 0; const began = new WeakMap(), is = (n, c) => n.nodeType === 1 && n.classList.contains(c);
    new MutationObserver(list => { for (const m of list) { for (const n of m.addedNodes) { if (is(n, 'skip')) from = performance.now(); if (is(n, 'stamp')) began.set(n, from); } for (const n of m.removedNodes) { if (is(n, 'skip')) window.moments.push(performance.now() - from); if (is(n, 'stamp') && began.has(n)) window.moments.push(performance.now() - began.get(n)); } } }).observe(document, { childList: true, subtree: true }); });
  await page.goto(url);
  const cdp = touch && await ctx.newCDPSession(page);
  const finger = {
    down: (x, y) => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }) : page.mouse.move(x, y).then(() => page.mouse.down()),
    move: (x, y) => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }) : page.mouse.move(x, y),
    up: () => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : page.mouse.up()
  };
  const glide = async (from, to, ms) => { const t0 = Date.now(); for (let t = 0; t < 1;) { t = Math.min(1, (Date.now() - t0) / ms); await finger.move(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t); await sleep(12); } };
  const hit = sel => touch ? page.tap(sel) : page.click(sel);
  // 場面が変わった直後に続けて押すと、連打とみなされる。ふつうの遊び方では、少し待ってから押す
  const tap = async sel => { await page.waitForFunction(() => { const p = window.__game.press; return p.from === p.scene || performance.now() - p.at > 420; }); await hit(sel); };
  const state = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__game.round)));
  const box = sel => page.locator(sel).boundingBox(), text = sel => page.textContent(sel);
  const mid = b => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  const screen = name => page.waitForSelector(`#app[data-screen=${name}]`, { timeout: 8000 });
  const check = async where => { await page.waitForFunction(() => document.fonts.size === 7 && [...document.fonts].every(f => f.status === 'loaded'));   // 字の高さを測るので、書体を全部読み終えてから
    const bad = await page.evaluate(layout); assert.equal(bad.length, 0, `${tag} ${where}：${bad.join(' ／ ')}`); };
  const shot = async (lap, name) => { if (lap === 1 && touch) await page.screenshot({ path: path.join(shots, `${width}x${height}-${name}.png`) }); };
  const trendName = t => page.evaluate(t => CONFIG.trends[t].name, t);
  const wan = v => (v / 10000).toLocaleString('ja-JP', { maximumFractionDigits: 4 }) + '万円', en = v => v.toLocaleString('ja-JP') + '円';
  const about = v => v > 0 && v < 5000 ? '1万円未満' : Math.round(v / 10000).toLocaleString('ja-JP') + '万円';   // 投稿の画面の金額
  const finish = async done => { assert.deepEqual(await page.evaluate(() => [scrollX, scrollY, document.body.scrollTop, document.getElementById('app').scrollTop, window.cancels]), [0, 0, 0, 0, 0], `${tag} 画面が動いた`);
    assert.deepEqual(errors, [], `${tag} 画面のエラー`); await ctx.close(); console.log(`ok  ${tag}：${done}、画面のエラー0件`); };
  await screen('title');
  if (what === 'laps') {
  let said = [], forecast = '忘れ鼻', record = { most: 0, max: 0, best: Infinity }, last = null;

  await check('題名'); assert.match(await text('.title small'), /病院は架空。値段は相場を元にしたゲーム用の数字/); await shot(1, '1-title'); await tap('#start');
  for (let lap = 1; lap <= 3; lap++) {
    // 前の回の物が残っていない
    await screen('look'); const fresh = await state();
    assert.deepEqual({ ...fresh, trendId: 0 }, { trendId: 0, placed: 0, face: { outline: { s: 1 } }, before: null, guess: 1000000, log: [], fails: {}, wear: {}, torn: {} }, `${tag} ${lap}周目の初めに前の回が残っている`);
    assert.equal(await trendName(fresh.trendId), forecast, `${tag} ${lap}周目の流行が予告と違う`); await check('お手本');
    const t0 = Date.now(); await screen('blind'); assert(Date.now() - t0 > 2500, 'お手本が3秒見えていない');

    // 福笑い
    assert.equal(await text('.head'), '布の下に置いてね'); await check('福笑い'); await shot(lap, '2-fukuwarai');
    const tray = mid(await box('.tray')), cloth = await box('.cloth'), clip = { x: cloth.x, y: cloth.y, width: cloth.width, height: cloth.height - 70 };   // 右下の折れた角は、布がない所
    const stage = await box('.stage'), whole = { clip: stage }; await page.evaluate(() => { const s = window.__game.sound, play = s.front ||= s.play; window.heard = []; s.play = (n, big) => { window.heard.push(n); play(n, big); }; });
    await finger.down(tray.x, tray.y); await sleep(40); await finger.up(); await sleep(40); assert.equal((await state()).placed, 0, '運ぶ前に置かれた');
    const blank = await page.screenshot({ clip }), still = await page.screenshot(whole);
    for (let i = 0; i < 6; i++) {
      await page.waitForFunction(i => document.querySelector('.tray span')?.textContent.startsWith(String(i + 1)), i);
      const to = { x: cloth.x + cloth.width * (.25 + .5 * Math.random()), y: cloth.y + cloth.height * (.25 + .45 * Math.random()) };
      await finger.down(tray.x, tray.y); await glide(tray, to, 200);
      if (lap === 1 && i === 0) { await sleep(5300); assert.equal((await state()).placed, 0, '時間で落ちた'); }
      // 目隠し：顔も置いたパーツも画面になく、布の見た目は1ドットも変わらない
      assert.equal(await page.locator('[data-face],[data-part]').count(), 0, '目隠しの間に顔がある');
      assert((await page.screenshot({ clip })).equals(blank), `${tag} 目隠しの間に、布の下が透けた`);
      await finger.up(); assert.equal((await state()).placed, i + 1);
      if (i < 5) { await page.waitForSelector('.dot', { state: 'detached' }); assert.equal(await page.locator('[data-face],[data-part]').count(), 0); assert((await page.screenshot(whole)).equals(still), `${tag} 置いた後の布に、何か残っている`); }   // 折れた角やすき間からも見えない
    }

    // お披露目
    await screen('reveal'); assert.equal(await page.locator('[data-face]').count(), 0, '取る前に顔がある'); assert.equal(await page.locator('.granny svg').count(), 1, 'ばあばが最初からいない'); await sleep(700); await check('目隠しを取る前'); await shot(lap, '3-reveal-before'); const calmFace = await page.innerHTML('.granny svg');
    await tap('#open'); await page.waitForSelector('#next'); assert.notEqual(await page.innerHTML('.granny svg'), calmFace, 'ばあばが笑わない'); await check('お披露目'); await shot(lap, '3-reveal');
    // 布の上で置いた所と、顔に出た所が同じ。置いた音6回、手ぬぐい、太鼓の順に鳴る
    await sleep(400); const gaps = await page.evaluate(c => { const k = Math.min(c.width / 330, c.height / 370), f = window.__game.round.face; return CONFIG.order.map(id => { const m = document.querySelector(`.stage [data-part=${id}]`).getScreenCTM(); return Math.hypot(m.e - (c.x + c.width / 2 + (f[id].x - 150) * k), m.f - (c.y + c.height / 2 + (f[id].y - 180) * k)); }); }, cloth);
    assert(Math.max(...gaps) < 1.5, `${tag} 置いた所と顔の場所がずれる ${gaps}`); assert.deepEqual(await page.evaluate(() => window.heard), [...Array(6).fill('place'), 'tap', 'slip', 'drum']);
    let s = await state(); assert.deepEqual(s.face, s.before); for (const id in s.face) if (id !== 'outline') assert(Math.abs(s.face[id].a) <= 20);
    await tap('#next');

    // 流行発表と予想
    await screen('trend'); await tap('[data-by="1"]'); await tap('[data-by="1"]'); await tap('[data-by="-1"]'); assert.equal((await state()).guess, 2000000);
    const bar = await box('#bet'), y0 = bar.y + bar.height / 2, x0 = bar.x + 14 + (bar.width - 28) * 1 / 29;
    await finger.down(x0, y0); await glide({ x: x0, y: y0 }, { x: x0 + 50, y: y0 }, 150); await finger.up(); await sleep(40);
    const guess = (await state()).guess; assert(guess > 2000000 && guess % 1000000 === 0, '予想のスライダーが動かない'); assert.equal(await text('#guess'), wan(guess));
    await check('流行発表'); await shot(lap, '4-trend'); await tap('#next');

    // 施術
    await screen('surgery'); await check('施術'); assert.equal(await page.$eval('#visu', e => getComputedStyle(e).fontSize), height > 545 ? '44px' : '34px', 'ビジュの数字の大きさ'); assert.deepEqual(await page.$eval('#dr .dr', e => [e.dataset.doctor, e.dataset.mood]), ['daigaku', 'ok'], '最初は笑門の教授');
    const calc = fn => page.evaluate(`(r => ${fn})(window.__game.round)`);
    const live = async () => { s = await state();
      assert.equal(await text('#visu'), String(await calc('Logic.visu(r)')));
      assert.equal((await page.$$eval('.chips i', e => e.map(x => x.textContent))).join(''), await calc('Object.keys(CONFIG.parts).map(p => Logic.grade(r, p)).join("")'));
      assert.deepEqual(await page.$$eval('.chips button', e => e.map(x => [x.querySelectorAll('.crease path').length, x.querySelectorAll('.patch').length])), await calc('Object.keys(CONFIG.parts).map(p => [Math.min(5, Math.ceil(r.wear[p] ?? 0)), r.torn[p] ? 1 : 0])'), 'しわの印が、傷みと違う');
      const part = await page.getAttribute('[aria-pressed=true]', 'data-part-id'); assert.equal(await text('#doc'), `${await calc(`Logic.diagnose(r, "${part}")`)}`);
      assert.deepEqual(await page.$eval('#dr .dr', e => [e.dataset.doctor, e.dataset.mood]), await calc('[Logic.speaker(r).hosp, Logic.speaker(r).mood]'), '一言を言う医者が違う');
      const [tab, want] = await calc('[Logic.tab(r), r.guess]'); assert.equal(await text('#tab'), about(tab.yen) + (tab.more ? '〜' : ''), '施術中の合計'); assert((await text('#bill')).includes('予想' + about(want)), '施術中に予想が見えない'); };
    const dice = async (v, fn) => { await page.evaluate(v => { window.real = Math.random; Math.random = () => v.length > 1 ? v.shift() : v[0]; }, v); await fn(); await page.evaluate(() => { Math.random = window.real; }); };
    // お手本は、押すと大きくなり、もう一度押すと閉じる
    const small = await box('#peek .face'); await tap('#peek'); assert((await box('#big .face')).width > small.width * 2.5); await tap('#big'); assert(await page.isHidden('#big')); await live();
    let ways = 0;
    const doOp = async (op, hosp, luck, shots, full) => {
      const part = await page.evaluate(o => CONFIG.ops[o].part, op); await tap(`[data-part-id=${part}]`); await live(); await check('術の一覧 ' + part);
      if (!await page.locator(`[data-op=${op}]`).count()) { assert.match(await text('#doc'), /^現代の医学では、ここまで$|は、破れました。ほかの部位へ$/); if (/破れ/.test(await text('#doc'))) assert.match(await text('.panel'), /の紙が、破れました。この回は、もう手術できません/); return false; }   // どの術も効かなくなった
      if (await page.isDisabled(`[data-op=${op}]`)) { assert.match(await text(`[data-op=${op}]`), /今の顔には効かない/); return false; }
      if (shots) await shot(lap, '5-surgery-ops'); await tap(`[data-op=${op}]`); await check('病院の一覧 ' + op);
      const label = await text(`[data-hosp=${hosp}]`), q = await calc(`Logic.quote(r, "${op}", "${hosp}")`), before = await state(), row = `[data-hosp=${hosp}]`;
      assert(label.includes(wan(q.yen) + (hosp === 'morimori' ? '〜' : '')), label); assert(!/麻酔|アフター/.test(await text('.panel')), '会計の前に麻酔代が見える');
      const risk = await calc(`Logic.risk(r, "${part}")`); assert.equal(await page.locator('.which em').count(), risk ? 1 : 0); if (risk) assert.equal(await text('.which em'), `破れる ${risk}%`);
      if (shots) await shot(lap, '5-surgery-hospitals');
      await dice(luck, () => tap(row)); const after = await state(); ways++;
      assert.equal(after.log.length, before.log.length + 1); assert.equal(after.log.at(-1).yen, q.yen); const e = after.log.at(-1), bad = e.torn ? '破れた！' : e.failed ? '失敗！' + await page.evaluate(id => Logic.book.find(b => b.id === id).name, e.failed) : ''; assert[bad ? 'deepEqual' : 'notDeepEqual'](after.face, before.face, '施術の後の顔の値がおかしい'); assert.equal(after.fails[part] ?? false, e.torn ? before.fails[part] ?? false : e.failed); assert.equal(!!after.torn[part], e.torn);
      const ids = await page.evaluate(o => CONFIG.parts[CONFIG.ops[o].part].ids, op), up = await page.evaluate(([a, b]) => Logic.visu(b) - Logic.visu(a), [before, after]);
      assert.equal(await page.locator('g.gauze').count(), ids.length, 'ガーゼが出ない');
      if (full) await page.waitForSelector('.skip', { state: 'detached', timeout: 2500 });
      else { await page.waitForSelector('.stamp'); await check('点が出た時'); await tap('.skip'); assert.equal((await state()).log.length, after.log.length, '飛ばした時に、次の施術まで押された'); assert.equal(await page.locator('.skip,.gauze,.ghost').count(), 0, '押しても飛ばせない'); }
      if (await page.locator('.stamp').count()) { const [a, b] = await page.evaluate(([a, b, p]) => [Logic.grade(a, p), Logic.grade(b, p)], [before, after, part]);
        const told = await page.evaluate(() => document.querySelector('.stamp')?.textContent); if (told) assert.equal(told, bad + (up > 0 ? '+' + up : up < 0 ? '−' + -up : bad ? '±0' : '+0') + '点' + (a === b ? '' : `${a}→${b}`)); }
      await live(); await check('施術の後');
      // 絵が、計算した顔と同じ所まで動いている。ドヤ顔などの表情の間は動いているので、終わるのを待ってから比べる
      await page.waitForSelector('#patient [data-mood]', { state: 'detached', timeout: 2000 });
      const drawn = await calc('Logic.looks(r)');
      for (const id of ['nose', 'mouth', 'eyeL', 'browR']) { const [x, y, a, z] = (await page.getAttribute(`#patient [data-part=${id}]`, 'transform')).match(/-?[\d.]+(e-\d+)?/g).map(Number), p = drawn[id]; assert(Math.abs(x - p.x) + Math.abs(y - p.y) + Math.abs(z - p.s) < 1e-6 && Math.abs((((a - p.a) % 360) + 540) % 360 - 180) < 1e-6, `${id} の絵がずれている`); }
      return true;
    };
    // 失敗→修正手術1.5倍→もう1.5倍ではない
    await page.evaluate(() => { window.__game.round.face.mouth = { x: 200, y: 190, s: 1, a: 20 }; window.__game.round.before = Logic.copyFace(window.__game.round.face); window.__game.go('surgery'); });
    assert(await doOp('ryogaku', 'morimori', [.1, .5], true, true)); await shot(lap, '5-surgery-failed');
    const hurt = await state(); assert.equal(hurt.fails.mouth, 'tate'); assert.equal(await page.evaluate(() => Math.round(Math.abs(Logic.looks(window.__game.round).mouth.a - window.__game.round.face.mouth.a))), 90); await tap('[data-part-id=mouth]'); await tap('[data-op=ryogaku]'); assert.match(await text('.which'), /修正手術なので、1.5倍/); assert.match(await text('[data-hosp=shochikubai]'), /1,050万円/); await check('修正手術'); await shot(lap, '5-surgery-redo');
    assert(await doOp('ryogaku', 'shochikubai', [.9, .5], false, true)); const mended = await state(); assert.deepEqual(mended.fails, {}); assert.deepEqual(mended.face, await page.evaluate(r => Logic.change(r, 'ryogaku', 1), hurt), '直した後の値が、元の顔からの値と違う');
    // 大学病院のお断り。無理に押しても変わらない
    for (const op of ['maibotsu', 'artmake', 'botox', 'lip']) { await tap(`[data-part-id=${await page.evaluate(o => CONFIG.ops[o].part, op)}]`); if (await page.isDisabled(`[data-op=${op}]`)) continue;
      await tap(`[data-op=${op}]`); assert.match(await text('[data-hosp=daigaku]'), /それは病気ではありません/); assert.deepEqual(await page.$$eval('.hosps .dr', e => e.map(x => x.dataset.doctor + x.dataset.mood)), ['morimoriok', 'daigakuno', 'shochikubaiok']); await shot(lap, '5-surgery-refused'); const b = await state();
      await page.$eval('[data-hosp=daigaku]', e => { e.disabled = false; e.click(); }); assert.deepEqual(await state(), b, '断られたのに施術された'); }
    // 全部の術を、病院を変えながら、効かなくなるまで
    const list = (await page.evaluate(() => Object.keys(CONFIG.ops))).filter((_, i) => lap < 3 || i % 3 === 0), hosps = ['morimori', 'daigaku', 'shochikubai'];
    for (const [i, op] of list.entries()) for (let k = 0; k < 2; k++) { let h = hosps[(i + k + lap) % 3]; if (h === 'daigaku' && ['maibotsu', 'artmake', 'lip', 'botox'].includes(op)) h = 'morimori'; if (!await doOp(op, h, [Math.random(), Math.random(), Math.random(), Math.random()])) break; }
    assert(ways >= (lap < 3 ? 4 : 2), '施術の回数が少なすぎる：' + ways);   // 3周目は術を3分の1しか試さないので、でたらめに置いた顔によっては、3%ほどで3回以下になる
    // 効く術がなくなった時の一言
    const keepFace = await state(); await page.evaluate(() => { const r = window.__game.round; r.face = Logic.copyFace(Logic.goals[r.trendId]); }); await tap('[data-part-id=nose]'); assert.equal(await text('#doc'), '現代の医学では、ここまで'); assert.equal(await page.getAttribute('#dr .dr', 'data-mood'), 'end'); assert.equal(await page.locator('[data-op]').count(), 0); assert.equal(await text('#leave'), '会計へ進む'); await check('ここまで'); await shot(lap, '5-surgery-end');
    await page.evaluate(f => { window.__game.round.face = f; }, keepFace.face);
    const long = (await page.evaluate(() => window.moments)).filter(v => v > 2500); assert.deepEqual(long, [], `${tag} 変わった瞬間が終わらない（${long.map(Math.round)}ミリ秒）`); assert((await page.evaluate(() => window.moments.length)) >= 2);

    // 会計
    s = await state(); const total = await calc('Logic.total(r)'), rows = await calc('Logic.receipt(r).length'); await tap('#bill'); await screen('bill'); await sleep(1300);
    const seen = await page.locator('.paper li:not(.fee), .paper .fee.on').count(), tall = (await box('.paper')).height; assert(seen >= 1 && seen < rows, `レシートが1行ずつ伸びない ${seen}/${rows}`); assert.equal(await text('#total'), '？？？', '終わる前に合計が見える'); await check('会計の途中'); await shot(lap, '6-bill-half');
    await sleep(700); assert((await box('.paper')).height > tall || seen >= rows - 1, '紙が伸びない');
    const t1 = Date.now(); await tap('.bill h1'); await page.waitForSelector('.bill #next'); assert(Date.now() - t1 < 5000, '早送りにならない'); await sleep(700); await check('会計'); await shot(lap, '6-bill');
    const paid = await page.$$eval('.paper li b', e => e.map(x => +x.textContent.replace(/[円,]/g, ''))); assert.equal(paid.length, rows); assert.equal(paid.reduce((a, b) => a + b, 0), total, 'レシートの行を足しても合計にならない'); assert.equal(await text('#total'), en(total));
    const fees = s.log.filter(e => e.hosp === 'morimori').length; assert.equal(await page.locator('.paper .fee.on').count(), fees * 2);
    assert.equal(await text('.granny p'), total < 5000000 ? 'あら、安いねえ' : total < 10000000 ? '車が買えたねえ' : 'ひーっ、腹いたい！');

    // 投稿
    await page.evaluate(() => { window.heard = []; window.turn = []; new MutationObserver(() => { const e = document.querySelector('#when')?.textContent; if (e && e !== window.turn.at(-1)?.[0]) window.turn.push([e, performance.now()]); }).observe(document, { childList: true, subtree: true, characterData: true }); });
    await tap('#next'); await screen('post');
    // 術前の間は、いいね、記録、「もう一回」が見えない。術後に替わっても、どこも動かない
    const spots = () => page.evaluate(() => ['.likes', '.facts', '#again', '.talk', '.flash', '#flip', '.when'].map(q => { const e = document.querySelector(q), b = e.getBoundingClientRect(); return [q, Math.round(b.left * 10), Math.round(b.top * 10), q === '.when' || q === '.likes' ? 0 : Math.round(b.height * 10)].slice(q === '.when' || q === '.likes' ? 2 : 0).join(); }));
    const quiet = await page.evaluate(() => [document.querySelector('#when').textContent, ...['.likes', '.facts', '#again', 'figcaption'].map(q => getComputedStyle(document.querySelector(q)).visibility)].join()), was0 = await spots(); if (lap === 1) await shot(1, '7-post-opening');
    assert.equal(quiet, '術前,hidden,hidden,hidden,hidden', '術前の間に、結果が見えている');
    // 術前が約0.8秒大きく出て、太鼓と一緒に術後へ。いいねが増え、コメント3つが順に付き、最後に速報。前の投稿と同じコメントは出ない
    const on = () => page.$$eval('.late', e => e.map(x => +x.classList.contains('on')).join('')), likes = async () => +(await text('#likes')).replace(/,/g, '');
    const face = () => page.evaluate(() => [document.querySelector('#when').textContent, ...[...document.querySelectorAll('#flip .face')].filter(e => getComputedStyle(e).visibility === 'visible').map(e => e.getAttribute('aria-label'))].join());
    const drums = () => page.evaluate(() => window.heard.filter(n => n === 'drum').length);
    if (lap === 1) { const log = await page.evaluate(() => window.turn), seen = [], count = []; await page.waitForFunction(() => window.turn.at(-1)[0] === '術後'); const [a, b] = await page.evaluate(() => window.turn); assert(a[0] === '術前' && b[1] - a[1] > 700 && b[1] - a[1] < 1300, `術前が見える時間 ${log} ${b[1] - a[1]}`); assert.equal(await drums(), 1, '太鼓が1回');
      for (const t = Date.now(); Date.now() - t < 5000 && seen.at(-1) !== '1111';) { const v = await on(); if (v !== seen.at(-1)) seen.push(v); count.push(await likes()); await sleep(30); }
      assert.equal(seen.at(-1), '1111'); assert(seen.every(v => /^1*0*$/.test(v)), '出る順が違う ' + seen); assert(count.every((v, i) => !i || v >= count[i - 1]) && new Set(count).size > 4, 'いいねが増えていかない'); }
    else { await tap('.post h1'); assert.equal(await on(), '1111', '押しても全部出ない'); }
    assert.deepEqual(await page.evaluate(() => ['.likes', '.facts', '#again', 'figcaption'].map(q => getComputedStyle(document.querySelector(q)).visibility)), Array(4).fill('visible')); await sleep(700); assert.deepEqual(await spots(), was0, '術後に替わった時に、画面が動いた');
    // 顔を押すたびに入れ替わる。太鼓は最初だけで、コメントや速報は変わらない
    await sleep(300); assert.equal(await face(), '術後,術後の顔'); for (const want of ['術前,術前の顔', '術後,術後の顔', '術前,術前の顔']) { await tap('#flip'); assert.equal(await face(), want); await check('投稿 ' + want); } assert.equal(await drums(), 1); assert.equal(await page.isHidden('.post figcaption'), true, '術前に、術後の点と金額が出ている'); if (lap === 1) await shot(1, '7-post-before'); await tap('#flip'); assert(await page.isVisible('.post figcaption'));
    await sleep(500); await check('投稿'); await shot(lap, '7-post'); assert(await likes() >= 3);
    const talk = await page.$$eval('.talk span', e => e.map(x => x.textContent)); assert.equal(new Set([...talk, ...said]).size, talk.length + said.length, '前と同じコメント'); assert.equal(talk.length, 3); said = talk;
    const now = await calc('Logic.visu(r)'), was = await calc('Logic.score(r.before, r.trendId)');
    assert.equal(await text('#point'), String(now)); assert.equal(await text('#sum'), about(total)); assert.equal(await text('#diff'), Math.abs(total - guess) < 5000 ? '予想どおり' : `予想より${about(Math.abs(total - guess))}${total > guess ? '高い' : '安い'}`);
    // 予想の倍率：札が付くのは2倍以上の時だけ。いいねは、いつもの数のちょうど何倍か
    const { times, words } = await calc('Logic.result(r)'), liked = await likes(), [low, high] = [1, 1.6].map(v => (3 + Math.round(now * now * v)) * times);
    assert.equal(await page.locator('.bonus.on').count(), times > 1 ? 1 : 0); if (times > 1) assert.equal(await text('.bonus'), words.join('') + ` ${times}倍`); assert(liked % times === 0 && liked >= low && liked <= high, `いいね ${liked}（${low}〜${high}、${times}倍）`);
    assert((await text('#most')).endsWith(en(Math.max(record.most, liked)).replace('円', '')), '最多いいね'); assert.equal(await page.locator('#most em').count(), liked > record.most ? 1 : 0); last = total;
    record = { most: Math.max(record.most, liked), max: Math.max(record.max, total), best: now >= 85 ? Math.min(record.best, total) : record.best };
    assert((await text('#max')).endsWith(about(record.max))); assert((await text('#best')).endsWith(record.best < Infinity ? about(record.best) : 'まだない'));
    forecast = await text('#forecast'); assert.notEqual(forecast, await trendName(s.trendId)); await tap('#again');
  }
  await screen('look'); assert.equal(await trendName((await state()).trendId), forecast);
  // 開き直しても、予告した流行から始まり、記録も残っている
  await sleep(1000);   // ブラウザは保存を少し遅れて書き込む。0.3秒未満で開き直すと間に合わないことがある
  await page.reload(); await tap('#start'); await screen('look'); assert.equal(await trendName((await state()).trendId), forecast, '開き直すと予告が外れる');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('fukuwarai-records-yabure'))), { most: record.most, max: record.max, best: record.best < Infinity ? record.best : null, last });
  // 紙が破れるルールになる前の記録は、読まず、消しもしない
  await page.evaluate(() => { localStorage.removeItem('fukuwarai-records-yabure'); localStorage.setItem('fukuwarai-records-85', '{"max":1230000,"best":450000}'); }); await sleep(1000); await page.reload(); await screen('title');
  await page.evaluate(() => { const r = window.__game.round; r.face = Logic.copyFace(Logic.normal); r.before = Logic.copyFace(r.face); window.__game.go('post'); }); assert.equal(await text('#max'), 'まだない'); assert.equal(await page.evaluate(() => localStorage.getItem('fukuwarai-records-85')), '{"max":1230000,"best":450000}');
  await finish('続けて3周'); return;
  }
  if (what === 'rough') {
  // 乱暴な使い方：連打、別のアプリへ移って戻る、画面を横にして戻す
  const spot = async sel => mid(await box(sel)), jab = async (p, n, gap = 90) => { for (let i = 0; i < n; i++) { if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); await sleep(gap); } };
  const now = () => page.evaluate(() => window.__game.screen), logs = async () => (await state()).log.length, turned = () => page.evaluate(() => localStorage.getItem('fukuwarai-months'));
  const away = async sec => {   // 画面を止めて、隠れたことにする。戻ると、止まっていた間の時間が一度に進む
    const c = cdp || await ctx.newCDPSession(page); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('pagehide')); });
    await c.send('Page.setWebLifecycleState', { state: 'frozen' }); await sleep(sec * 1000); await c.send('Page.setWebLifecycleState', { state: 'active' });
    await page.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('pageshow')); }); };
  const side = async () => { await page.setViewportSize({ width: Math.max(height, 667), height: 375 }); await sleep(250); await page.setViewportSize({ width, height }); await sleep(250); };
  const start = () => page.evaluate(() => { const r = window.__game.round = Logic.newRound('heian'); r.placed = 6; r.face = Logic.toFace(CONFIG.normal); r.face.mouth = { x: 110, y: 170, s: 1, a: 90 }; r.face.nose = { x: 120, y: 215, s: 1, a: 45 }; r.before = Logic.copyFace(r.face); window.__game.go('surgery'); });
  const paid = async () => { const [sum, rows, total] = await page.evaluate(() => [[...document.querySelectorAll('.paper li b')].reduce((s, e) => s + +e.textContent.replace(/[円,]/g, ''), 0), Logic.total(window.__game.round), document.querySelector('#total').textContent]); assert.equal(sum, rows, 'レシートの行の合計が違う'); assert.equal(total, en(rows)); return rows; };
  // 連打。題名から流行発表まで、押し続けても画面を飛ばさない
  await jab(await spot('#start'), 6); assert.equal(await now(), 'look');
  await page.evaluate(() => { const r = window.__game.round; r.placed = 6; r.face = Logic.toFace(CONFIG.normal); r.face.mouth.a = 90; window.__game.go('reveal'); }); await sleep(450); await jab(await spot('#open'), 16); assert.equal(await now(), 'reveal', 'お披露目を飛ばした'); await sleep(450);
  await jab(await spot('#next'), 8); assert.equal(await now(), 'trend', '流行発表を飛ばした'); await sleep(450); await jab(await spot('#next'), 8); assert.equal(await now(), 'surgery');
  // 病院のボタンを連打しても、施術は1回。少し待って押せば、次の施術ができる
  await page.evaluate(() => { window.real = Math.random; Math.random = () => .1; });   // いつも失敗して、同じ術がまた選べるようにする
  for (const gap of [40, 130, 260]) { await start(); await sleep(450); await tap('[data-part-id=mouth]'); await tap('[data-op=ryogaku]'); const p = await spot('[data-hosp=morimori]'); await jab(p, Math.ceil(2200 / (gap + 30)), gap); assert.equal(await logs(), 1, `連打（${gap}ミリ秒おき）で、施術が ${await logs()}回になった`); await page.waitForSelector('.skip', { state: 'detached' }); await check('連打の後'); }
  await page.evaluate(() => { Math.random = window.real; }); await sleep(450); await tap('[data-hosp=shochikubai]'); assert.equal(await logs(), 2, '待ってから押しても、施術できない'); await sleep(450); await jab(await spot('#patient'), 1); assert.equal(await page.locator('.skip').count(), 0, '押しても飛ばせない'); assert.equal(await logs(), 2);
  // 施術の途中で、別のアプリへ移る、横にする
  for (const [name, fn] of [['別のアプリ', () => away(2)], ['横向き', side]]) { await start(); await sleep(450); await tap('[data-part-id=nose]'); await tap('[data-op=shabi]'); await tap('[data-hosp=shochikubai]'); await sleep(200); assert.equal(await page.locator('.skip').count(), 1); const b = await state(); await fn();
    await page.waitForSelector('.skip', { state: 'detached', timeout: 2500 }); await sleep(300); assert.deepEqual(await state(), b, name + 'から戻ると、顔や記録が変わった'); assert.equal(await page.locator('.gauze,.ghost').count(), 0); await sleep(1200); await check(`施術の途中で${name}`); await tap('[data-part-id=mouth]'); await tap('[data-op=ryogaku]'); await tap('[data-hosp=daigaku]'); assert.equal(await logs(), 2); await page.waitForSelector('.skip', { state: 'detached' }); }
  // 会計の途中。印字の間と、合計の間の両方で
  for (const [name, fn] of [['連打', async () => jab(await spot('.foot'), 24)], ['別のアプリ', () => away(3)], ['横向き', side]]) for (const at of ['印字', '合計']) {
    await start(); await page.evaluate(() => { const r = window.__game.round; r.log = Array.from({ length: 5 }, (_, i) => ({ op: 'ryogaku', hosp: ['morimori', 'shochikubai'][i % 2], yen: 1400000, redo: false, failed: false, power: 1 })); }); await sleep(450);
    await jab(await spot('#bill'), name === '連打' ? 5 : 1); assert.equal(await now(), 'bill'); assert.equal(await text('#total'), '？？？', '会計へ、の連打で合計まで飛んだ'); await sleep(900);
    if (at === '合計') { await tap('.bill h1'); await page.waitForFunction(() => document.querySelector('#total i')); }
    await fn(); await page.waitForSelector('.bill #next', { timeout: 15000 }); await sleep(700); assert.equal(await now(), 'bill', '会計を飛ばした'); assert.equal(await paid(), 7000000 + 3 * 70000); await check(`会計の${at}の間に${name}`);
    const gap = await page.evaluate(() => document.querySelector('.shade').getBoundingClientRect().top - document.querySelector('.feed').getBoundingClientRect().top); assert(Math.abs(gap) < 1, '機械の影がずれた ' + gap);
    // 投稿するを連打しても、投稿は1回。来月へ進むのも1回
    if (at === '合計') { const months = await page.evaluate(() => JSON.parse(localStorage.getItem('fukuwarai-months'))); await sleep(450); await jab(await spot('#next'), 14); assert.equal(await now(), 'post', '投稿を飛ばした'); const next = JSON.parse(await turned()); assert.notDeepEqual(next, months); if (months?.length > 1) assert.deepEqual(next, months.slice(1), '来月へ2回進んだ');
      await sleep(450); if (name !== '連打') { await fn(); } await tap('.post h1'); await sleep(500); await check('投稿の途中で' + name); assert.equal(await text('#sum'), '721万円');
      await jab(await spot('#again'), 6); assert.equal(await now(), 'look'); assert.deepEqual((await state()).log, []); assert.deepEqual(JSON.parse(await turned()), next); }
  }
  // 投稿を開いて術前の間に、「もう一回」が出る場所を押しても、次の回は始まらない
  await start(); await sleep(450); await page.evaluate(() => window.__game.go('post')); await sleep(100); const again = await spot('#again'); await jab(again, 1); await sleep(100); assert.equal(await now(), 'post'); assert.equal(await text('#when'), '術後');
  await finish('連打、別のアプリへの行き来、横向き'); return;
  }
  if (what === 'first') {
  // 失敗と破れの時は、札より先に、変わった顔だけを0.5秒見せる。時計を止めて、その間の絵が、何も重なっていない最後の絵とぴったり同じか比べる
  await page.clock.install(); await page.reload(); await screen('title'); await page.clock.pauseAt(new Date(Date.now() + 5000)); await page.evaluate(() => { const s = window.__game.sound, play = s.play; window.heard = []; s.play = (n, big) => { if (n !== 'tap') window.heard.push(n); play(n, big); }; });
  const kinds = await page.evaluate(() => [...Object.entries(CONFIG.fails).flatMap(([part, list]) => list.map((f, i) => [part, f.id, i])), ...Object.keys(CONFIG.parts).map(p => [p, 'torn-' + p, -1])]); assert.equal(kinds.length, 15);
  const act = (i, part, kind) => page.evaluate(([i, part, kind]) => {
    localStorage.removeItem('fukuwarai-zukan'); const g = window.__game, T = Object.keys(CONFIG.trends)[i % 7], r = g.round = Logic.newRound(T), f = r.face = Logic.toFace(CONFIG.normal), R = Math.random, luck = kind < 0 ? [0] : [.1, kind ? .9 : 0];
    for (const id of CONFIG.order) Object.assign(f[id], { x: f[id].x + 18, a: 14 }); f.outline.s = T === 'heian' ? 1 : 1.12; r.before = Logic.copyFace(f); if (kind < 0) r.wear[part] = 5; g.go('surgery');
    document.querySelector(`[data-part-id=${part}]`).click(); document.querySelector('[data-op]:enabled').click(); window.heard = []; Math.random = () => luck.length > 1 ? luck.shift() : luck[0]; document.querySelector('[data-hosp=morimori]').click(); Math.random = R;
  }, [i, part, kind]);
  const seen = () => page.evaluate(() => ({ heard: window.heard.join(), cards: document.querySelectorAll('.stamp,.found').length, cloth: [...document.querySelectorAll('g.gauze,.ghost')].some(e => +(e.getAttribute('opacity') ?? 1) > 0), point: document.querySelector('#visu')?.textContent, done: window.__game.round.log.length })), look = () => page.locator('#patient').screenshot(), late = [];
  for (const [i, [part, id, kind]] of kinds.entries()) {
    const where = `${tag} ${id}`; await act(i, part, kind); await page.clock.runFor(500); let s = await seen(); const point = s.point; assert.deepEqual([s.heard, s.cards], ['snip', 0], where + '：顔より先に、音か札が出た'); assert(point);
    await page.clock.runFor(70); s = await seen(); assert.deepEqual(s, { heard: 'snip,' + (kind < 0 ? 'tear' : 'fail_mokugyo'), cards: 0, cloth: false, point, done: 1 }, where + '：顔が見えた時');
    await page.clock.runFor(130); const a = await look(); if (touch) require('fs').writeFileSync(path.join(shots, `${width}x${height}-6-first-${id}.png`), a);
    await page.clock.runFor(310); s = await seen(); assert.deepEqual([s.cards, s.cloth, s.point], [0, false, point], where + '：0.5秒たつ前に、札か点が出た'); const b = await look();
    await page.clock.runFor(60); s = await seen(); assert.deepEqual([s.heard, s.cards], ['snip,' + (kind < 0 ? 'tear' : 'fail_mokugyo'), 2], where + '：0.5秒の後に、札と「図鑑に追加」が出ない'); assert.equal(s.point, await page.evaluate(() => String(Logic.visu(window.__game.round))));
    await page.clock.runFor(4000); await page.evaluate(() => { document.querySelectorAll('.stamp,.found,.sweat').forEach(e => e.remove()); document.querySelectorAll('.swim,.blink').forEach(e => e.classList.remove('swim', 'blink')); }); const c = await look();
    if (!a.equals(c) || !b.equals(c)) { late.push(id); require('fs').writeFileSync(path.join(shots, `NG-${width}-${id}-a.png`), a); require('fs').writeFileSync(path.join(shots, `NG-${width}-${id}-c.png`), c); }
  }
  assert.deepEqual(late, [], `${tag} 札が出る前の顔に、何かが重なっている`);
  // 札が出る前に押しても、すぐ決まる。音は1回だけ。札は点の1枚だけ（図鑑には、もう入っている）
  for (const at of [250, 700]) for (const [part, kind] of [['mouth', 1], ['eye', -1]]) { await act(0, part, kind); await page.clock.runFor(at); await page.evaluate(() => document.querySelector('.skip').click()); const s = await seen(); assert.deepEqual([s.heard, s.cards, s.cloth, s.done], ['snip,' + (kind < 0 ? 'tear' : 'fail_mokugyo'), 1, false, 1], `${tag} ${at}ミリ秒で押した時`); assert.equal(await page.locator('.skip').count(), 0); await page.clock.runFor(3000); assert.equal((await seen()).heard, 'snip,' + (kind < 0 ? 'tear' : 'fail_mokugyo')); }
  await finish('失敗10種と破れ5種は、札より先に顔だけが0.5秒見える'); return;
  }
  if (what === 'paper') {
  // 紙の目は、最初に3枚だけ作り、画面を替えても作り直さない。文字と地の明るさの差は、描いた画面の点で見る。押すと、2px沈む
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--morimori')); const made = () => page.evaluate(() => ['--lit', '--dim', '--morimori'].map(n => document.documentElement.style.getPropertyValue(n))), first = await made(); assert(first.every(v => /^url\("?blob:/.test(v)) && new Set(first).size === 3, '紙の目ができていない');
  const thin = [], clear = async where => {
    await check(where); const list = await page.evaluate(() => { const all = document.head.appendChild(document.createElement('style')), out = [], walk = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT); all.textContent = '*{pointer-events:auto!important}';
      for (let n; (n = walk.nextNode());) { const e = n.parentElement, r = document.createRange(), c = getComputedStyle(e), px = parseFloat(c.fontSize); if (!n.data.trim() || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue; r.selectNodeContents(n);
        for (const b of r.getClientRects()) { const top = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); if (e.closest('ol') && !top?.closest('ol')) continue; out.push({ t: n.data.trim(), x: b.left, y: b.top + b.height * .2, w: b.width, h: b.height * .6, color: c.color, need: px >= 24 || px >= 18.66 && c.fontWeight >= 700 ? 3 : 4.5 }); } }   // レシートは、下の台に隠れた行を除く
      all.textContent = '*{color:transparent!important;-webkit-text-fill-color:transparent!important}'; all.id = 'blank'; return out; });
    const png = (await page.screenshot({ scale: 'css' })).toString('base64');
    thin.push(...(await page.evaluate(async ([png, list]) => { document.getElementById('blank').remove(); const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0);
      const lum = p => { const [r, g, b] = p.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
      return list.flatMap(t => { const d = g.getImageData(Math.max(0, t.x), Math.max(0, t.y), Math.max(1, t.w), Math.max(1, t.h)).data, [r, gr, b, a = 1] = t.color.match(/[\d.]+/g).map(Number), s = [];
        for (let k = 0; k < d.length; k += 12) { const p = [d[k], d[k + 1], d[k + 2]], q = [r, gr, b].map((v, j) => v * a + p[j] * (1 - a)), [x, y] = [lum(q), lum(p)].sort((m, n) => n - m); s.push((x + .05) / (y + .05)); }
        const worst = s.sort((m, n) => m - n)[Math.floor(s.length / 20)]; return worst < t.need ? [`${t.t} ${worst.toFixed(2)}`] : []; }); }, [png, list])).map(v => where + '：' + v)); };
  const go = async (name, ms = 450) => { await page.evaluate(n => window.__game.go(n), name); await sleep(ms); }, press = async sel => { await page.evaluate(s => document.querySelector(s).click(), sel); await sleep(60); };
  const set = (more = {}) => page.evaluate(m => { const f = Logic.toFace(CONFIG.normal); Object.assign(f.eyeL, { x: 128, y: 130, a: -15 }); Object.assign(f.nose, { x: 178, y: 186, a: 18 }); Object.assign(f.mouth, { x: 118, y: 276, a: -14 }); window.__game.round = Object.assign(Logic.newRound('tsurime'), { placed: 6, face: f, before: Logic.copyFace(f) }, m); }, more);
  // 押している間は、2px沈んで、影が消える。紙に線だけで区切ったボタンや、字だけのボタンも同じ
  const sinks = async (...list) => { for (const sel of list) {
    const at = await box(sel), pose = () => page.$eval(sel, e => [getComputedStyle(e).translate, getComputedStyle(e.querySelector('.photo') ?? e).boxShadow]), up = await pose(); assert.equal(up[0], 'none', sel);
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2); await page.mouse.down(); assert.deepEqual(await pose(), ['0px 2px', 'none'], sel + ' を押しても沈まない'); await page.mouse.move(1, 1); await page.mouse.up(); assert.deepEqual(await pose(), up, sel + ' が戻らない'); } };
  await sinks('#start', '#book', '#mute');
  await clear('題名'); await go('book'); await clear('図鑑'); await page.evaluate(() => localStorage.setItem('fukuwarai-zukan', JSON.stringify(Logic.book.filter((_, i) => i % 3).map(b => b.id)))); await set(); await go('look'); await clear('お手本');
  await page.evaluate(() => { window.__game.round = Logic.newRound('tsurime'); }); await go('blind'); await clear('福笑い'); await set(); await go('reveal'); await clear('目隠しを取る前'); await press('#open'); await page.waitForSelector('#next'); await sleep(450); await clear('お披露目');
  for (const t of await page.evaluate(() => Object.keys(CONFIG.trends))) { await page.evaluate(t => { window.__game.round = Logic.newRound(t); }, t); await go('trend', 60); await clear('流行発表 ' + t); }
  await set({ wear: { nose: 2.5, eye: 5, mouth: 1 }, torn: { brow: true }, fails: { nose: 'sakasa' } }); if (!await page.evaluate(() => CONFIG.fails.nose.some(f => f.id === 'sakasa'))) await page.evaluate(() => { window.__game.round.fails = { nose: CONFIG.fails.nose[0].id }; }); await go('surgery'); await sinks('#peek', '#mute', '#bill', '[data-part-id=nose]', '[data-op=maibotsu]'); await press('[data-op=maibotsu]'); await sinks('#back', '[data-hosp=morimori]', '[data-hosp=shochikubai]');
  for (const p of ['eye', 'brow', 'nose', 'mouth', 'outline']) { await press(`[data-part-id=${p}]`); await clear('術 ' + p); const ops = await page.$$eval('[data-op]:enabled', e => e.map(x => x.dataset.op)); for (const o of ops) { await press(`[data-op=${o}]`); await clear('病院 ' + o); await press('#back'); } }
  for (const [name, luck] of [['成功', [.99, .9]], ['失敗', [0, 0]], ['破れ', [0]]]) { await set({ wear: { nose: name === '破れ' ? 5 : 0 } }); await go('surgery'); await press('[data-part-id=nose]'); await press('[data-op]:enabled'); await page.evaluate(l => { const real = Math.random, q = [...l]; Math.random = () => q.length > 1 ? q.shift() : q[0]; document.querySelector('[data-hosp=morimori]').click(); Math.random = real; }, luck); await page.waitForSelector('.stamp'); await page.evaluate(() => document.getAnimations().forEach(a => { if (/stamp/.test(a.animationName)) { a.currentTime = 400; a.pause(); } })); await clear(name + 'の札'); assert.equal(await page.locator('.stamp.bad').count(), +(name !== '成功')); }
  await set({ log: Array.from({ length: 6 }, (_, i) => ({ op: 'ryogaku', hosp: ['morimori', 'shochikubai'][i % 2], yen: 1400000, redo: false, failed: false, power: 1 })) }); await go('bill'); await clear('印字の間'); for (let i = 0; i < 3; i++) { await page.dispatchEvent('.till', 'pointerdown'); await sleep(350); } await page.waitForSelector('.bill #next'); await sleep(600); await clear('会計');
  await page.evaluate(() => { const r = window.__game.round; r.guess = Math.round(Logic.total(r) / 1e6) * 1e6; }); await go('post', 300); await clear('投稿 術前'); await page.dispatchEvent('.post h1', 'pointerdown'); await sleep(500); await clear('投稿'); assert.equal(await page.locator('.bonus.on').count(), 1);
  assert.deepEqual(thin, [], `${tag} 文字と地の明るさの差が足りない ${thin.join(' ／ ')}`); assert.deepEqual(await made(), first, '紙の目を作り直した');
  await finish('黒ふち、角丸、縁取り、市松なし。文字と地の差は、本文4.5倍、大きい字3倍以上。紙の目は最初の3枚だけ'); return;
  }
  if (what === 'bet') {
  // 予想の倍率：札と太鼓の順、押して飛ばした時、1倍の時、記録、前回の合計。合計が大きくても施術中のボタンに収まる
  const store = v => page.evaluate(v => { if (v) localStorage.setItem('fukuwarai-records-yabure', JSON.stringify(v)); else localStorage.removeItem('fukuwarai-records-yabure'); }, v), saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('fukuwarai-records-yabure')));
  await tap('#start'); await screen('look'); await page.evaluate(() => window.__game.go('trend')); assert.equal(await text('.hint'), 'ぴったりなら、いいね5倍'); await check('予想 初めて');
  const post = (total, guess) => page.evaluate(([total, guess]) => { const g = window.__game, r = g.round = Logic.newRound('wasurebana'), play = g.sound.front ||= g.sound.play; r.face = Logic.copyFace(Logic.goals.wasurebana); r.face.mouth.x += 14; r.before = Logic.toFace(CONFIG.normal); r.guess = guess; if (total) r.log = [{ op: 'ryogaku', hosp: 'shochikubai', yen: total, redo: false, failed: false, power: 1 }];
    const seen = window.seen = { sound: [], open: 0, card: 0, top: [], start: performance.now() }; g.sound.last = {}; g.sound.play = (n, big) => { seen.sound.push([n, performance.now()]); play(n, big); }; g.go('post');
    (function look() { if (g.screen !== 'post' || window.seen !== seen) return; const now = performance.now(), v = +document.querySelector('#likes').textContent.replace(/,/g, ''); if (!seen.open && document.querySelector('#when').textContent === '術後') seen.open = now; if (!seen.card && document.querySelector('.bonus.on')) seen.card = now; if (seen.open && v !== seen.top.at(-1)?.[0]) seen.top.push([v, now]); requestAnimationFrame(look); })(); }, [total, guess]);
  const look = () => page.evaluate(() => ({ ...window.seen, likes: +document.querySelector('#likes').textContent.replace(/,/g, '') })), drums = s => s.sound.filter(x => x[0] === 'drum').length;
  for (const [total, times, words] of [[9090000, 5, '予想ぴったり！ 5倍'], [8550000, 3, 'ほぼぴったり！ 3倍'], [10800000, 2, '予想に近い！ 2倍'], [10800001, 1, ''], [0, 1, '']]) {
    // 待って見る：太鼓と術後→いいねを数え終わる→一拍→札と太鼓→一気に増える
    await store({ most: 1000, max: 100, best: 100 }); await page.reload(); await screen('title'); await post(total, 9000000); await page.waitForFunction(() => document.querySelector('.flash.on'), null, { timeout: 9000 }); await sleep(200); let s = await look();
    assert.equal(s.sound.length, times > 1 ? 2 : 1, `${times}倍の音 ${s.sound.map(x => x[0])}`); assert.equal(drums(s), s.sound.length); assert.equal(await page.locator('.bonus').count(), times > 1 ? 1 : 0); assert(s.top.every((x, i) => !i || x[0] > s.top[i - 1][0]), 'いいねが減った');
    if (times > 1) { assert.equal(await text('.bonus'), words); assert(Math.abs(s.card - s.sound[1][1]) < 60, '札と太鼓がずれる'); const base = s.likes / times, hold = s.top.filter(x => x[0] === base)[0], next = s.top.find(x => x[0] > base); assert(hold && next, 'いつもの数で止まらない'); const rest = next[1] - hold[1]; assert(rest > 350 && rest < 900, `一拍の長さ ${rest}`); assert(s.card - s.open > 2200 && s.card - s.open < 2600, `札の時刻 ${s.card - s.open}`); assert(next[1] >= s.card - 20 && s.top.at(-1)[1] - s.card < 700, '一気に増えない'); assert(s.top.filter(x => x[0] < base).length > 4); }
    await check(`投稿 ${times}倍`); await shot(1, '7-post-bonus-' + times); assert.equal(await text('#most'), '新記録' + s.likes.toLocaleString('ja-JP')); assert.deepEqual(await saved(), { most: s.likes, max: Math.max(100, total), best: 100, last: total });
    // どこで押して飛ばしても、最後の数と札は同じで、音は重ならない
    if (total === 9090000 || total === 0) for (const at of [0, 850, 1700, 3150, 3500]) { await post(total, 9000000); await sleep(at); await page.locator('.post h1').dispatchEvent('pointerdown'); s = await look(); const quick = s.likes; await page.locator('.post h1').dispatchEvent('pointerdown'); await sleep(at ? 700 : 3600); s = await look();
      assert.equal(quick % times, 0); assert.equal(s.likes, quick, '飛ばした後に、数が変わった'); assert.equal(await page.locator('.bonus.on').count(), times > 1 ? 1 : 0); assert.equal(await page.locator('.late.on').count(), 4); const d = s.sound.map(x => x[1]); assert.equal(d.length, drums(s)); assert.equal(d.length, times === 1 || at < 1200 ? 1 : 2, `${at}ミリ秒で飛ばした時の太鼓 ${d.length}`); if (d.length > 1) assert(d[1] - d[0] >= 480, '太鼓が重なる'); }
  }
  // 動きを減らす設定：初めから札と、倍率を掛けた数。太鼓は鳴らない
  await page.emulateMedia({ reducedMotion: 'reduce' }); await store({ most: 999999, max: 100 }); await page.reload(); await screen('title'); await post(9000000, 9000000); await sleep(300); const calm = await look(); assert.equal(calm.sound.length, 0); assert.equal(calm.likes % 5, 0); assert.equal(await page.locator('.bonus.on').count(), 1); assert.equal(await text('#most'), '999,999'); await check('動きを減らす投稿'); await page.emulateMedia({ reducedMotion: 'no-preference' });
  // 予想の画面に、前回の合計。会計の前なのに代金が大きい時も、施術中のボタンに収まる
  for (const [v, want] of [[8920000, '892万円'], [0, '0万円'], [312345678, '31,235万円']]) { await store({ last: v }); await page.reload(); await screen('title'); await page.evaluate(() => { window.__game.round.guess = 30000000; window.__game.go('trend'); }); assert.equal(await text('.hint small'), '前回は' + want); await check('予想 前回 ' + want); await shot(1, '4-trend-last'); }
  for (const yen of [0, 4800000, 312345678]) for (const hosp of ['morimori', 'daigaku']) { await page.evaluate(([yen, hosp]) => { const r = window.__game.round = Logic.newRound('heian'); r.face = Logic.toFace(CONFIG.normal); r.before = Logic.copyFace(r.face); r.guess = 30000000; r.log = yen ? [{ op: 'ryogaku', hosp, yen, redo: false, failed: false, power: 1 }] : []; window.__game.go('surgery'); }, [yen, hosp]);
    assert.equal(await text('#bill'), `会計へ今${about(yen)}${yen && hosp === 'morimori' ? '〜' : ''}予想3,000万円`); await check(`施術 ${yen} ${hosp}`); const wide = await page.$$eval('#bill, #bill span', e => e.map(x => x.scrollWidth - x.clientWidth)); assert(Math.max(...wide) <= 0, `会計のボタンからはみ出す ${wide}`); }
  await shot(1, '5-surgery-big'); await finish('倍率の札（5倍、3倍、2倍、なし）、飛ばした時、前回の合計、施術中の合計'); return;
  }
  if (what === 'sound') {
  // 音：実際に鳴り始めた物を、場面ごとに数える。使う音は、最初に押した後に、画面と別の所で3つずつ作る
  await page.addInitScript(() => { const start = AudioBufferSourceNode.prototype.start; window.hits = [];
    AudioBufferSourceNode.prototype.start = function (...a) { if (this.context instanceof OfflineAudioContext) return start.apply(this, a); const takes = window.__game.sound.takes, key = Object.keys(takes).find(k => takes[k].includes(this.buffer)); window.hits.push({ key, buffer: this.buffer, at: performance.now() }); return start.apply(this, a); }; });
  await page.reload(); await screen('title'); await sleep(300); await page.evaluate(() => { const make = KIT.make; window.made = 0; KIT.make = (...a) => { window.made++; return make(...a); }; });
  const KEYS = ['tap0', 'place0', 'slip0', 'drum0', 'snip0', 'up_tsuzumi1', 'up_tsuzumi0.5', 'up_tsuzumi0', 'fail_mokugyo0', 'tear0', 'print0', 'stamp0', 'total0'], heard = async () => { const list = await page.evaluate(() => window.hits.splice(0).map(h => h.key)); return list.join(); };
  const ready = () => page.waitForFunction(n => Object.values(window.__game.sound.takes).filter(l => l.length === 3).length === n, KEYS.length, { timeout: 20000 });
  assert.equal(await page.evaluate(() => window.__game.sound.ctx), null, '押す前に音を始めた'); await tap('#start'); await sleep(400); assert.equal(await heard(), 'tap0', '最初に押した時の音'); await ready();
  assert.deepEqual(await page.evaluate(() => Object.keys(window.__game.sound.takes).sort()), [...KEYS].sort()); assert.equal(await page.evaluate(() => window.made), 1, '画面の側で音を作っている');
  // 3つは別の音で、順に使う。同じ物は続かない
  assert(await page.evaluate(() => Object.values(window.__game.sound.takes).every(l => new Set(l.map(b => [...b.getChannelData(0).slice(0, 4000)].join())).size === 3)), '同じ音が入っている');
  const turns = await page.evaluate(async () => { const s = window.__game.sound, out = []; for (let i = 0; i < 7; i++) { s.play('tap'); out.push(window.hits.at(-1).buffer); await new Promise(r => setTimeout(r, 110)); } window.hits.length = 0; return out.map(b => out.indexOf(b)); }); assert.deepEqual(turns, [0, 1, 2, 0, 1, 2, 0], '同じ音が続く');
  // 福笑い：置いた時だけ。運ぶ間や、お盆に触った時は鳴らない
  await screen('blind'); const cloth = await box('.cloth'), tray = mid(await box('.tray')); await heard();
  for (let i = 0; i < 6; i++) { await page.waitForFunction(i => document.querySelector('.tray span')?.textContent.startsWith(String(i + 1)), i); if (!i) { await finger.down(tray.x, tray.y); await sleep(30); await finger.up(); await sleep(60); assert.equal(await heard(), '', 'お盆に触って鳴った'); } await finger.down(tray.x, tray.y); await glide(tray, { x: cloth.x + cloth.width * (.3 + .08 * i), y: cloth.y + cloth.height * .5 }, 120); await finger.up(); await sleep(60); assert.equal(await heard(), 'place0'); }
  await screen('reveal'); await sleep(500); assert.equal(await heard(), ''); await tap('#open'); await page.waitForSelector('#next'); await sleep(300); assert.equal(await heard(), 'tap0,slip0,drum0', 'お披露目'); await tap('#next'); await screen('trend'); assert.equal(await heard(), 'tap0');
  await tap('[data-by="1"]'); await sleep(100); await tap('[data-by="-1"]'); assert.equal(await heard(), 'tap0,tap0'); await sleep(100); await tap('#next'); await screen('surgery'); assert.equal(await heard(), 'tap0');
  // 施術：上がった点で強さが変わる。失敗と破れは、顔が見えた瞬間。飛ばしても1回だけ
  const set = (up, wear = 0) => page.evaluate(([lo, hi, wear]) => { for (let x = 190; x > 110; x -= 2) for (const a of [0, 8, 20]) for (const op of Object.keys(CONFIG.ops).filter(o => CONFIG.ops[o].part === 'mouth')) { const r = Logic.newRound('wasurebana'); r.face = Logic.copyFace(Logic.normal); r.face.mouth = { x, y: 190, s: 1, a }; r.before = Logic.copyFace(r.face); r.wear.mouth = wear; if (!Logic.works(r, op) || !Logic.quote(r, op, 'morimori').ok) continue; const d = Logic.visu(Logic.operate(r, op, 'morimori', () => .9)) - Logic.visu(r); if (d >= lo && d <= hi) { window.__game.round = r; window.__game.go('surgery'); return [op, d]; } } return null; }, [...up, wear]);
  const cut = async (op, luck) => { await tap('[data-part-id=mouth]'); await sleep(100); await tap(`[data-op=${op}]`); assert.equal(await heard(), 'tap0,tap0'); await sleep(100); await page.evaluate(luck => { window.real ||= Math.random; Math.random = () => luck; }, luck); await tap('[data-hosp=morimori]'); await page.evaluate(() => { Math.random = window.real; }); };
  for (const [range, key] of [[[1, 4], 'up_tsuzumi0'], [[5, 9], 'up_tsuzumi0.5'], [[10, 60], 'up_tsuzumi1']]) { const got = await set(range); assert(got, '強さを試す顔がない ' + range); await cut(got[0], .9); await page.waitForSelector('.skip', { state: 'detached' }); await sleep(200); assert.equal(await heard(), 'tap0,snip0,' + key, `上がった点 ${got[1]}`);
    assert(await set(range)); await cut(got[0], .9); await sleep(120); await hit('.skip'); await sleep(400); assert.equal(await heard(), 'tap0,snip0,' + key, '飛ばした時'); await sleep(450); }
  for (const [luck, wear, key] of [[.05, 0, 'fail_mokugyo0'], [.01, 5, 'tear0']]) for (const skip of [false, true]) { const [op] = await set([5, 60], wear); await cut(op, luck); if (skip) { await sleep(120); await hit('.skip'); await sleep(400); } else { await page.waitForSelector('.stamp.bad'); assert.equal(await heard(), 'tap0,snip0,' + key, '札より先に鳴っていない'); await page.waitForSelector('.skip', { state: 'detached' }); await sleep(200); } assert.equal(await heard(), skip ? 'tap0,snip0,' + key : '', '失敗と破れ'); await sleep(450); }
  // 会計と投稿：普通に待った時と、押して飛ばした時
  const goBill = () => page.evaluate(() => { const r = window.__game.round = Logic.newRound('wasurebana'); r.face = Logic.toFace(CONFIG.normal); r.before = Logic.copyFace(r.face); r.guess = 1000000; r.log = [{ op: 'ryogaku', hosp: 'morimori', yen: 465000, redo: false, failed: false, power: 1 }, { op: 'ryogaku', hosp: 'morimori', yen: 390000, redo: false, failed: false, power: 1 }]; window.__game.go('surgery'); });
  for (const quick of [false, true]) { await goBill(); await sleep(450); await heard(); await tap('#bill'); await screen('bill'); await sleep(quick ? 750 : 0); if (quick) { await hit('.bill h1'); await sleep(60); await hit('.bill h1'); } await page.waitForSelector('.bill #next', { timeout: 15000 }); await sleep(300); const got = (await heard()).split(','), n = k => got.filter(x => x === k).length; assert.equal(got[0], 'tap0'); assert.equal(got.at(-1), 'total0'); assert.equal(n('total0'), 1); if (!quick) assert.deepEqual([n('tap0'), n('print0'), n('stamp0')], [1, 2, 4], '会計の音 ' + got); else assert(n('tap0') === 1 && n('print0') <= 2 && n('stamp0') <= 4, '飛ばした会計の音 ' + got);
    await tap('#next'); await screen('post'); if (quick) await sleep(1000); else await page.waitForSelector('.flash.on', { timeout: 9000 }); if (quick) { await hit('.post h1'); await sleep(500); } assert.equal(await heard(), quick ? 'tap0,drum0' : 'tap0,drum0,drum0', `投稿の音 ${quick}`); await tap('#flip'); assert.equal(await heard(), 'tap0'); }
  // 重ねても割れない。1つだけの時は、大きい所のほかは形が変わらない
  const peaks = await page.evaluate(async () => { const s = window.__game.sound, rate = s.ctx.sampleRate, all = Object.values(s.takes), top = b => b.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const mix = async list => { const o = new OfflineAudioContext(1, rate * 4, rate), out = s.mixer(o); for (const [b, t] of list) { const n = o.createBufferSource(); n.buffer = b; n.connect(out); n.start(t); } return o.startRendering(); };
    const alone = []; for (const l of all) { const got = (await mix([[l[0], 0]])).getChannelData(0), src = l[0].getChannelData(0); let off = 0; for (let i = 0; i < src.length; i++) off = Math.max(off, Math.abs(got[i] - (Math.abs(src[i]) <= CONFIG.sound.knee ? src[i] : got[i]))); alone.push(off); }
    const near = [['drum0', 0], ['drum0', .5], ['tap0', .66], ['total0', 0], ['stamp0', .16]].map(([k, t], i) => [s.takes[k][i % 3], t]); return { every: top(await mix(all.flatMap(l => l.map(b => [b, 0])))), near: top(await mix(near)), raw: near.length, alone: Math.max(...alone) }; }); await heard();
  assert(peaks.every <= .99 && peaks.near <= .99, '割れる ' + json(peaks)); assert(peaks.alone < .002, '1つだけの音の形が変わる ' + peaks.alone);
  // 音を消した時：鳴っている音も止まり、何をしても鳴らない。音のボタンそのものには、音がない
  await goBill(); await sleep(450); await page.evaluate(() => window.__game.sound.play('total')); await heard(); await tap('#mute'); await sleep(100); assert.deepEqual(await page.evaluate(() => [window.__game.sound.live.size, window.__game.sound.ctx.state]), [0, 'suspended']); await tap('#bill'); await page.waitForSelector('.bill #next', { timeout: 15000 }); await tap('#next'); await screen('post'); await page.waitForSelector('.flash.on', { timeout: 9000 }); assert.equal(await heard(), '', '消したのに鳴った'); await tap('#mute'); await sleep(200); assert.equal(await heard(), ''); await tap('#flip'); assert.equal(await heard(), 'tap0', '入れ直すと鳴る'); assert.equal(await page.evaluate(() => window.made), 1, '鳴らす時に計算している');
  // 消したまま始めた時は、用意もしない。別の所で作れない時は、手の空いた時に作る
  for (const kind of ['off', 'none', 'broken']) { const p = await ctx.newPage(), wrong = []; p.on('pageerror', e => wrong.push(e.message)); await p.addInitScript(kind => { try { localStorage.setItem('fukuwarai-mute', String(kind === 'off')); } catch {} if (kind === 'none') window.Worker = undefined; if (kind === 'broken') { const W = window.Worker; window.Worker = function () { return new W(URL.createObjectURL(new Blob(['throw 1']))); }; } }, kind); await p.goto(url); await p.waitForSelector('#start'); await p.click('#start');
    if (kind === 'off') { await sleep(600); assert.deepEqual(await p.evaluate(() => [window.__game.sound.ctx, Object.keys(window.__game.sound.takes).length]), [null, 0]); } else await p.waitForFunction(n => Object.values(window.__game.sound.takes).filter(l => l.length === 3).length === n, KEYS.length, { timeout: 30000 }); assert.deepEqual(wrong, []); await p.close(); }
  console.log(`    ${tag}：全部の音を3つずつ重ねた最大 ${peaks.every.toFixed(2)}、太鼓2回と合計とハンコの最大 ${peaks.near.toFixed(2)}`); await finish('音13種を3つずつ、場面ごとの回数、飛ばした時、重ねた時、消した時'); return;
  }
  if (what === 'mood') {
  // 表情。見た目だけで、終わったら、部位の値どおりの絵にぴったり戻る
  await page.evaluate(() => {
    window.plain = () => { const f = Logic.looks(window.__game.round), at = p => `translate(${p.x} ${p.y}) rotate(${p.a}) scale(${p.s}${p.long ? ` ${p.s / p.long}` : ''})`, bad = []; for (const e of document.querySelectorAll('#patient [data-part]')) if (e.getAttribute('transform') !== at(f[e.dataset.part])) bad.push(e.dataset.part); if (document.querySelectorAll('#patient [data-part]').length !== (f.nose2 ? 7 : 6)) bad.push('数'); if (document.querySelector('#patient .gloom,#patient .tear,#patient [data-mood]')) bad.push('残り'); return bad; };
    // 施術する。押してから、点と表情が出た時と、終わった時を控える
    window.play = (hosp, luck) => { const R = Math.random, face = document.querySelector('#patient .face'), t0 = performance.now(), log = window.times = {}, now = () => performance.now() - t0; Math.random = () => luck.length > 1 ? luck.shift() : luck[0]; document.querySelector(`[data-hosp=${hosp}]`).click(); Math.random = R;
      (function look() { if (!log.point && document.querySelector('.stamp')) log.point = now(); if (!log.free && !document.querySelector('.skip')) log.free = now(); if (!log.mood && face.dataset.mood) { log.mood = now(); log.name = face.dataset.mood; } if (log.mood && !log.end && !face.dataset.mood) log.end = now(); if (now() < 4000 && face.isConnected && !log.end) requestAnimationFrame(look); })(); };
    window.ready = (trend, part, wear = 0, op) => { const r = window.__game.round = Logic.newRound(trend), f = r.face = Logic.toFace(CONFIG.normal); for (const id of CONFIG.order) Object.assign(f[id], { x: f[id].x + 18, y: f[id].y - 12, a: 14 }); f.mouth = { x: 190, y: 200, s: 1, a: 20 }; f.outline.s = 1.12; r.before = Logic.copyFace(f); r.wear[part] = wear; window.__game.go('surgery'); document.querySelector(`[data-part-id=${part}]`).click(); document.querySelector(op ? `[data-op=${op}]` : '[data-op]:enabled').click(); };
  });
  const ready = (...a) => page.evaluate(a => window.ready(...a), a), play = (...a) => page.evaluate(a => window.play(...a), a), plain = async where => assert.deepEqual(await page.evaluate(() => window.plain()), [], `${tag} ${where}：元の顔に戻らない`), times = () => page.evaluate(() => window.times), faceOf = () => page.evaluate(() => document.querySelector('#patient .face').dataset.mood ?? '');
  const kinds = [['mouth', 0, 'shochikubai', [.9, .5], 'smug', 'ryogaku'], ['eye', 0, 'morimori', [.1, .9], 'shock'], ['nose', 5, 'daigaku', [0], 'cry'], ['mouth', 0, 'morimori', [.1, .9], 'shock'], ['brow', 5, 'shochikubai', [0], 'cry'], ['outline', 0, 'morimori', [.1, 0], 'shock']];
  for (const [part, wear, hosp, luck, name, op] of kinds) {
    const where = `${part} ${name}`; await ready('dekakuchi', part, wear, op); await play(hosp, luck); await page.waitForSelector(`#patient [data-mood=${name}]`, { timeout: 3000 }); const kept = (await state()); await sleep(60); await check('表情 ' + where);
    // 頼まれた形：ドヤ顔は眉と口の片側、失敗は点の目と青い縦線、破れは涙
    const drawn = await page.evaluate(() => { const f = Logic.looks(window.__game.round), a = id => +document.querySelector(`#patient [data-part=${id}]`).getAttribute('transform').match(/rotate\(([^)]+)/)[1] - f[id].a, y = id => +document.querySelector(`#patient [data-part=${id}]`).getAttribute('transform').match(/translate\(\S+ ([^)]+)/)[1] - f[id].y; return { brow: [y('browL'), y('browR')], mouth: a('mouth'), gloom: document.querySelectorAll('#patient .gloom').length, tear: document.querySelectorAll('#patient .tear').length, ball: document.querySelectorAll('#patient .ball').length }; });
    if (name === 'smug') assert(drawn.brow[1] < -8 && drawn.brow[0] >= 0 && drawn.mouth < -8, json(drawn)); if (name === 'shock') assert(drawn.gloom === 1 && drawn.ball === 0, json(drawn)); if (name === 'cry') assert.equal(drawn.tear, 2);
    await page.waitForSelector('#patient .stamp', { state: 'detached' }); await shot(1, `9-mood-${part}-${name}`); await check('札が消えた後 ' + where);
    await page.waitForFunction(() => window.times.end, null, { timeout: 4000 }); const t = await times(); assert.equal(t.name, name); assert(t.mood > t.point && t.mood - t.point < 1000, `点の後、1秒以内に出ない ${json(t)}`); assert(t.end - t.mood < 1000, `1秒より長い ${json(t)}`); assert(t.free <= (name === 'smug' ? 1500 : 2000), `次の操作を待たせた ${json(t)}`); await plain(where); assert.deepEqual(await state(), kept);
  }
  // 5点より少ない時は、表情を変えない
  await ready('dekakuchi', 'eye'); const small = await page.evaluate(() => { const r = window.__game.round; for (const p in CONFIG.parts) for (const o of Logic.opsOf(p)) if (Logic.works(r, o)) { const d = Logic.visu(Logic.operate(r, o, 'shochikubai', () => .5)) - Logic.visu(r); if (d > 0 && d < 5) return [p, o, d]; } }); assert(small); await ready('dekakuchi', small[0], 0, small[1]); await play('shochikubai', [.9, .5]); await sleep(2100); assert.equal((await times()).mood, undefined); await plain('4点以下');
  // 出ている間に押すと、表情は消え、その1回はそのままボタンに効く。続けて次の施術もできる
  for (const [part, wear, hosp, luck, name, op] of kinds.slice(0, 3)) {
    await ready('dekakuchi', part, wear, op); await play(hosp, luck); const next = part === 'brow' ? 'mouth' : 'brow';
    // 操作できるようになってから表情が消えるまでは0.4秒ほど。外から読むと間に合わないことがあるので、その瞬間に画面の中で読んで押す
    const quick = await page.evaluate(next => new Promise(ok => (function look() { if (document.querySelector('.skip')) { requestAnimationFrame(look); return; } const mood = () => document.querySelector('#patient .face').dataset.mood ?? '', was = mood(), b = document.querySelector(`[data-part-id=${next}]`); b.click(); ok([was, mood(), document.querySelector(`[data-part-id=${next}]`).getAttribute('aria-pressed')]); })()), next);
    assert.equal(quick[0], name, '施術の後に、表情が残っていない'); assert.equal(quick[1], '', '押しても表情が消えない'); assert.equal(quick[2], 'true', '押したのに効かない'); await plain('押して飛ばす');
    await page.evaluate(() => { document.querySelector('[data-op]:enabled').click(); }); await play('shochikubai', [.9, .5]); await page.waitForSelector('.skip'); await page.evaluate(() => document.querySelector('.skip').click()); assert.equal(await faceOf(), ''); await plain('瞬間を飛ばす'); assert.equal((await state()).log.length, 2); await sleep(1300); assert.equal(await faceOf(), '', '飛ばした後に、表情が出た'); await plain('飛ばした後');
    // 表情が出ている間に、会計へ進んでも止まらない
    await ready('dekakuchi', part, wear, op); await play(hosp, luck); await page.waitForSelector(`#patient [data-mood], #patient .face[data-mood]`); await page.evaluate(() => { document.querySelector('.skip')?.click(); window.__game.go('bill'); }); await sleep(1000); assert.equal(await page.getAttribute('#app', 'data-screen'), 'bill');
  }
  // 病院を選んでいる間だけ、黒目が泳ぐ。破れる確率が25%以上なら冷や汗。お手本は動かない
  const nervous = () => page.evaluate(() => ({ swim: [...document.querySelectorAll('#patient .ball')].map(e => e.getAnimations().length).join(), sweat: document.querySelectorAll('#patient .sweat path').length, model: [...document.querySelectorAll('.side .face, .side .face *, .big .face *')].reduce((n, e) => n + e.getAnimations().length, 0), other: document.querySelectorAll('.side .sweat, .big .sweat, .side .blink, .big .blink').length }));
  for (const [wear, risk, wet] of [[0, 0, 0], [2.5, 18, 0], [3, 25, 2], [5, 70, 2]]) { await ready('dekakuchi', 'mouth', wear); assert.equal(await page.evaluate(() => Logic.risk(window.__game.round, 'mouth')), risk); assert.deepEqual(await nervous(), { swim: '1,1', sweat: wet, model: 0, other: 0 }); if (wear === 5) { await sleep(900); await check('冷や汗'); await shot(1, '9-mood-sweat'); } await tap('#back'); assert.deepEqual(await nervous(), { swim: '0,0', sweat: 0, model: 0, other: 0 }); await plain('戻る'); }
  // まばたき。値も、部位の場所も変わらない
  await page.evaluate(() => { window.winks = []; let from = 0; const face = document.querySelector('#patient .face'); (function look() { const on = face.classList.contains('blink'); if (on && !from) { from = performance.now(); window.shut = [...face.querySelectorAll('.open')].every(e => getComputedStyle(e).display === 'none') && [...face.querySelectorAll('.shut')].every(e => getComputedStyle(e).display !== 'none'); } if (!on && from) { window.winks.push(performance.now() - from); from = 0; } if (face.isConnected) requestAnimationFrame(look); })(); });
  await page.waitForFunction(() => window.winks.length > 1, null, { timeout: 9000 }); const winks = await page.evaluate(() => [window.winks, window.shut]); assert(winks[1] && winks[0].every(v => v < 400), json(winks)); await plain('まばたき');
  // 動きを減らす設定：動かさずに、表情だけ替わる
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [part, wear, hosp, luck, name, op] of kinds.slice(0, 3)) { await ready('dekakuchi', part, wear || 3, op); assert.equal(await page.evaluate(() => [...document.querySelectorAll('#patient .ball, #patient .sweat path')].reduce((n, e) => n + e.getAnimations().length, 0)), 0); assert.equal((await nervous()).sweat, 2); await play(hosp, [wear ? 0 : .99, ...luck]); await page.waitForSelector(`#patient [data-mood=${name}]`); assert.equal(await page.evaluate(() => [...document.querySelectorAll('#patient .face, #patient .face *')].reduce((n, e) => n + e.getAnimations().length, 0)), 0, '動きを減らす設定なのに動いた'); await page.waitForFunction(() => window.times.end, null, { timeout: 4000 }); await plain('動きを減らす'); }
  await sleep(3000); assert.equal(await page.locator('#patient .blink').count(), 0); await page.emulateMedia({ reducedMotion: 'no-preference' });
  // 投稿：術前はしょんぼり。術後は85点以上でドヤ顔、60点未満で遠い目、間はふだんの顔。値は変えない
  for (const [score, name] of [[100, 'smug'], [70, ''], [40, 'far']]) {
    const kept = await page.evaluate(want => { const r = window.__game.round = Logic.newRound('heian'), goal = Logic.goals.heian; r.before = Logic.toFace(CONFIG.normal); for (const id of CONFIG.order) Object.assign(r.before[id], { x: r.before[id].x + 20, a: 12 }); for (let k = 0; k <= 200; k++) { r.face = Logic.copyFace(goal); for (const id of CONFIG.order) { r.face[id].x += k * .4; r.face[id].a += k * .2; } if (Logic.visu(r) <= want) break; } window.__game.go('post'); return JSON.stringify(r); }, score);
    const lines = () => page.evaluate(() => [...document.querySelectorAll('#flip .face')].map(e => [e.querySelector('[data-part=mouth] path[fill=none]').getAttribute('d'), +e.querySelector('[data-part=browR]').getAttribute('transform').match(/rotate\(([^)]+)/)[1]])), got = await lines(), r = await state(), base = [r.before.browR.a, r.face.browR.a];
    assert.equal(await text('#when'), '術前'); await sleep(150); await check('術前の表情'); await shot(1, `9-post-${score}-before`); await tap('.post h1'); await sleep(500); await check('術後の表情 ' + score); await shot(1, `9-post-${score}`); assert.equal(JSON.stringify(await state()), JSON.stringify(JSON.parse(kept)));
    assert.equal(got[0][0], 'M-14 5Q0 -7 14 5'); assert.equal(Math.round(got[0][1] - base[0]), 18); assert.equal(got[1][0], { smug: 'M-14 1Q4 6 17 -6', far: 'M-13 0H13', '': 'M-15 -2Q0 7 15 -2' }[name]); assert.equal(Math.round(got[1][1] - base[1]), name === 'smug' ? -12 : 0);
    const cut = await page.evaluate(() => { const box = document.querySelector('#flip').getBoundingClientRect(); return [...document.querySelectorAll('#flip .face [data-part]')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.left < box.left - 2 || b.right > box.right + 2 || b.top < box.top - 2 || b.bottom > box.bottom + 2); }).map(e => e.dataset.part); }); assert.deepEqual(cut, [], '投稿の顔が切れる');
  }
  await finish('表情6回、押して飛ばす、黒目、冷や汗、まばたき、投稿の顔'); return;
  }
  if (what === 'trends') {
  // 流行7つとも、いちばん長い表示で文字が切れない：修正手術の両顎を何度も松竹梅で、失敗続きのモリモリも
  for (const t of await page.evaluate(() => Object.keys(CONFIG.trends))) {
    await page.evaluate(t => { const f = Logic.toFace(CONFIG.normal); f.mouth = { x: 30, y: 30, s: 1, a: 170 }; const r = { ...Logic.newRound(t), face: f, before: Logic.copyFace(f), fails: Object.fromEntries(Object.keys(CONFIG.parts).map((p, i) => [p, CONFIG.fails[p][(Object.keys(CONFIG.trends).indexOf(t) + i) % 2].id])), wear: Object.fromEntries(Object.keys(CONFIG.parts).map(p => [p, 5])) }; window.__game.round = r; window.__game.go('trend'); }, t);
    await check('流行発表 ' + t); await shot(1, '4-trend-' + t);
    // 表紙の見出しと丸い印が、目鼻や、ほかの字にかからない
    const clash = await page.evaluate(() => { const box = e => e.getBoundingClientRect(), hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0, bad = [], cover = box(document.querySelector('.cover')), letters = [...document.querySelectorAll('.cover li b')], marks = [...document.querySelectorAll('.cover i')], band = document.querySelector('.cover li:nth-child(3)'), h1 = document.createRange(); h1.selectNodeContents(document.querySelector('.cover h1'));
      for (const e of [...letters, ...marks, band]) { const b = box(e); if (b.left < cover.left + 3 + (letters.includes(e) ? 4 : 0) || b.right > cover.right - 3 - (letters.includes(e) ? 4 : 0)) bad.push('表紙の外：' + e.textContent); for (const f of document.querySelectorAll('.cover [data-part]')) if (hit(b, box(f))) bad.push(e.textContent + ' が ' + f.dataset.part + ' にかかる'); }
      for (const e of [...letters, ...marks]) { if (hit(box(e), h1.getBoundingClientRect())) bad.push(e.textContent + ' が名前にかかる'); if (hit(box(e), box(band))) bad.push(e.textContent + ' が帯にかかる'); }
      for (const e of marks) for (const l of letters) if (hit(box(e), box(l))) bad.push('丸い印が ' + l.textContent + ' にかかる'); return bad; }); assert.equal(clash.length, 0, `${tag} 表紙 ${t}：${clash.join(' ／ ')}`); await page.evaluate(() => window.__game.go('surgery')); await check('施術 ' + t);
    for (const p of ['eye', 'brow', 'nose', 'mouth', 'outline']) { await tap(`[data-part-id=${p}]`); await check(`${t} ${p}`); for (const o of await page.$$eval('[data-op]:enabled', e => e.map(x => x.dataset.op))) { await tap(`[data-op=${o}]`); await check(`${t} ${o}`); await tap('#back'); } }
    await page.evaluate(() => { const r = window.__game.round; r.log = Array.from({ length: 80 }, (_, i) => { const op = Object.keys(CONFIG.ops)[i % 24], hosp = ['morimori', 'shochikubai'][i % 2]; return { op, hosp, yen: Math.round(CONFIG.ops[op].yen * CONFIG.hospitals[hosp].rate * 1.5), redo: true, failed: false, power: 1 }; }); window.__game.go('bill'); });
    await sleep(600); await tap('.bill h1'); await page.waitForSelector('.bill #next', { timeout: 20000 }); await sleep(700); await check('長いレシート ' + t); await shot(1, '6-bill-long');
    const under = await page.evaluate(() => { const f = document.querySelector('.feed'); f.scrollTop = 1e6; return [f.scrollTop, document.querySelector('.foot').getBoundingClientRect().top - document.querySelector('.paper').getBoundingClientRect().bottom]; }); assert(under[0] > 500 && under[1] > 9, `紙の下の端まで動かせない ${under}`);
    await tap('#next'); await screen('post'); await check('投稿の始め ' + t); await tap('.post h1'); await sleep(500); await check('投稿 ' + t); await shot(1, '7-post-long');
  }
  // 鼻の術6つと目の術8つが、どれも押せる。その術が選べる顔を作って、1つずつ押す
  for (const [part, n] of [['nose', 6], ['eye', 8]]) for (const op of await page.evaluate(p => Object.keys(CONFIG.ops).filter(o => CONFIG.ops[o].part === p), part)) {
    await page.evaluate(op => { const R = Math.random, T = Object.keys(CONFIG.trends), r = window.__game.round = Logic.newRound('heian'); for (let k = 0; k < 9000; k++) { r.trendId = T[k % T.length]; r.face = Logic.copyFace(Logic.goals[r.trendId]); for (const id of CONFIG.parts[CONFIG.ops[op].part].ids) { const f = r.face[id]; Object.assign(f, { x: f.x + R() * 80 - 40, y: f.y + R() * 80 - 40, s: f.s * (.6 + R() * .8), a: f.a + R() * 40 - 20 }); } if (Logic.works(r, op)) break; } r.before = Logic.copyFace(r.face); window.__game.go('surgery'); }, op);
    await tap(`[data-part-id=${part}]`); const seen = await page.$$eval('[data-op]', e => e.map(x => { const b = x.getBoundingClientRect(), at = (px, py) => x.contains(document.elementFromPoint(b.left + b.width * px, b.top + b.height * py)); return b.height >= 44 && b.width >= 44 && at(.5, .5) && at(.05, .5) && at(.95, .5) && at(.5, .1) && at(.5, .9); }));
    assert.deepEqual(seen, Array(n).fill(true), `${tag} ${part} の術のボタンが押せない`);
    const grid = await page.$$eval('[data-op]', e => [...new Set(e.map(x => Math.round(x.getBoundingClientRect().left)))].length + '列' + [...new Set(e.map(x => Math.round(x.getBoundingClientRect().top)))].length + '段'); assert.equal(grid, n === 8 ? '2列4段' : '2列3段'); await check(`${part} の術の一覧 ${op}`); if (op === 'mouko') await shot(1, '5-surgery-eye8'); await tap(`[data-op=${op}]`); assert.match(await text('.which'), new RegExp(await page.evaluate(o => CONFIG.ops[o].name, op)));
  }
  await finish('流行7つ、長い表示、鼻の術6つと目の術8つ'); return;
  }
  // 音のボタンは前半の4画面にもあり、消したことを次の画面でも覚えている。押しても、パーツは動かない
  const mute = async want => assert.equal(await page.getAttribute('#mute', 'aria-pressed'), want); await mute('false'); await tap('#mute'); await mute('true'); await tap('#start'); await screen('look'); await mute('true'); await screen('blind'); await mute('true'); await tap('#mute'); await mute('false'); assert.equal((await state()).placed, 0);
  // お披露目の一言4つと、ばあばの顔。動きを減らす設定でも、手ぬぐいが外れて進める
  for (const [n, calm] of [[0, false], [1, true], [2, false], [3, true]]) {
    await page.emulateMedia({ reducedMotion: calm ? 'reduce' : 'no-preference' });
    const line = await page.evaluate(n => { const r = window.__game.round = Logic.newRound('heian'); for (let d = 0; Logic.reaction(r.face = Logic.toFace(Object.fromEntries(Object.entries(CONFIG.normal).map(([id, v]) => [id, id === 'outline' ? v : [v[0], v[1] + d, v[2] ?? 1, Math.min(20, d)]])))) !== CONFIG.laugh[n][1]; d++) if (d > 90) throw Error('顔が作れない'); r.placed = 6; window.__game.go('reveal'); return CONFIG.laugh[n][1]; }, n);
    await mute('false'); await tap('#open'); await page.waitForSelector('#next'); await sleep(700); assert.equal(await text('#voice'), line); assert.equal(await page.locator('.granny svg').count(), 1); assert.equal(await page.locator('.cloth').count(), 0); await check('お披露目 ' + line); await shot(1, '3-reveal-' + n);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // 何もせずに会計しても、最後まで進める
  await page.evaluate(() => { const r = window.__game.round = Logic.newRound('heian'); r.face = Logic.toFace(CONFIG.normal); r.before = Logic.copyFace(r.face); window.__game.go('surgery'); });
  await tap('#bill'); await page.waitForSelector('.bill #next'); assert.equal(await text('#total'), '0円'); await sleep(700); await check('0円の会計'); await tap('#next'); await screen('post'); assert.equal(await page.locator('.bonus').count(), 0); await tap('.post h1'); await sleep(500); await check('0円の投稿'); assert.equal(await text('#sum'), '0万円');
  // コメントは、続けて10回投稿しても、前の2回と同じ物が出ない。動きを減らす設定なら、最初から全部出ている
  await page.emulateMedia({ reducedMotion: 'reduce' }); const talks = [];
  for (let i = 0; i < 10; i++) { await page.evaluate(() => window.__game.go('post')); assert.equal(await page.locator('.late.on').count(), 4, '動きを減らす設定なのに、待たせる'); assert.equal(await text('#when'), '術後', '動きを減らす設定なのに、術前から始まる'); const now = await page.$$eval('.talk span', e => e.map(x => x.textContent)); assert.equal(new Set([...now, ...talks.slice(-2).flat()]).size, 3 + 3 * Math.min(2, i)); talks.push(now); }
  await tap('#flip'); assert.equal(await text('#when'), '術前', '動きを減らす設定でも、押せば入れ替わる');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // 投稿の音のボタン。消していれば太鼓も鳴らず、押しても早送りや入れ替えにならない。術前の間に顔を押すと、すぐ術後
  await page.evaluate(() => window.__game.go('post')); await tap('#mute'); await mute('true'); assert.equal(await text('#when'), '術前'); assert.equal(await page.locator('.late.on').count(), 0, '音のボタンで早送りになった'); await sleep(1000); assert.equal(await text('#when'), '術後'); assert.equal(await page.evaluate(() => window.__game.sound.ctx.state), 'suspended');
  await page.evaluate(() => window.__game.go('post')); await mute('true'); await tap('#mute'); await mute('false'); await page.evaluate(() => window.__game.go('post')); await tap('#flip'); assert.equal(await text('#when'), '術後', '術前の間に押しても替わらない'); assert(await page.locator('.late.on').count() < 4); await tap('#flip'); assert.equal(await text('#when'), '術前');
  await page.evaluate(() => window.__game.go('post')); const spot = mid(await box('#flip')); await finger.down(spot.x, spot.y); await sleep(1100); assert.equal(await text('#when'), '術後'); await finger.up(); await sleep(80); assert.equal(await text('#when'), '術後', '押している間に替わったのに、離したら術前へ戻った');
  // 施術の音は、ガーゼが1回と、点が上がった時か失敗の時に1回。音を消していても、失敗は字と医者の顔で分かる
  for (const [luck, muted, want] of [[.9, false, ['snip', 'up_tsuzumi']], [.05, false, ['snip', 'fail_mokugyo']], [.05, true, ['snip', 'fail_mokugyo']]]) {
    await page.evaluate(luck => { const g = window.__game, r = g.round = Logic.newRound('wasurebana'), real = Math.random, play = g.sound.realPlay ||= g.sound.play; r.face = Logic.toFace(CONFIG.normal); r.face.mouth = { x: 200, y: 190, s: 1, a: 20 }; r.before = Logic.copyFace(r.face); g.go('surgery'); window.heard = []; g.sound.play = (n, big) => { if (n !== 'tap') window.heard.push(n); play(n, big); }; }, luck);
    if (muted) { await tap('#mute'); await mute('true'); } await tap('[data-part-id=mouth]'); await tap('[data-op=ryogaku]');
    await page.evaluate(v => { window.real = Math.random; Math.random = () => v; }, luck); await tap('[data-hosp=morimori]'); await page.evaluate(() => { Math.random = window.real; }); await page.waitForSelector('.stamp');
    if (luck < .2) { assert.equal(await text('.stamp.bad strong'), '失敗！'); assert(parseFloat(await page.$eval('.stamp strong', e => getComputedStyle(e).fontSize)) >= (height > 545 ? 34 : 26)); await shot(1, muted ? '5-surgery-muted-failed' : '5-surgery-failed-now'); }
    await page.waitForSelector('.skip', { state: 'detached' }); assert.deepEqual(await page.evaluate(() => window.heard), want); assert.deepEqual(await page.$eval('#dr .dr', e => [e.dataset.doctor, e.dataset.mood]), ['morimori', luck < .2 ? 'bad' : 'ok']);
    if (muted) { assert.equal(await page.evaluate(() => window.__game.sound.off), true); await tap('#mute'); await mute('false'); }
  }
  // 顔の紙が破れる：1つずつ、全部の部位が破れるまで。お金はかかり、その部位はもう手術できず、会計と投稿まで進める
  await page.evaluate(() => { const r = window.__game.round = Logic.newRound('heian'), f = r.face = Logic.toFace(CONFIG.normal); for (const id of CONFIG.order) Object.assign(f[id], { x: f[id].x + 18, a: 14 }); r.before = Logic.copyFace(f); r.wear = Object.fromEntries(Object.keys(CONFIG.parts).map(p => [p, 5])); window.__game.go('surgery'); }); const kept = (await state()).face; let paidFor = 0;
  for (const [i, part] of ['eye', 'mouth', 'outline', 'brow', 'nose'].entries()) {
    await tap(`[data-part-id=${part}]`); const op = await page.$eval('[data-op]:enabled', e => e.dataset.op); await tap(`[data-op=${op}]`); assert.equal(await text('.which em'), '破れる 70%'); await check(`破れる前 ${part}`); if (!i) await shot(1, '5-surgery-risk');
    paidFor += await page.evaluate(o => Logic.quote(window.__game.round, o, 'shochikubai').yen, op); await page.evaluate(() => { window.heard = []; window.real = Math.random; Math.random = () => .5; }); await tap('[data-hosp=shochikubai]'); await page.evaluate(() => { Math.random = window.real; });
    await page.waitForSelector('.stamp'); assert.equal(await text('.stamp.bad strong'), '破れた！'); await sleep(250); await check(`破れた時 ${part}`); await shot(1, '5-surgery-torn-' + part); await page.waitForSelector('.skip', { state: 'detached' }); const s = await state(); assert.deepEqual(s.face, kept); assert.equal(s.torn[part], true); assert.equal(s.log.length, i + 1); assert.deepEqual(await page.evaluate(() => window.heard), ['snip', 'tear']);
    assert.equal(await page.locator('[data-op],[data-hosp]').count(), 0, '破れた部位で、術が選べる'); await page.waitForSelector('.stamp', { state: 'detached' }); await check(`破れた後 ${part}`); if (i < 4) { assert.match(await text('.panel'), /の紙が、破れました。この回は、もう手術できません/); assert.equal(await page.getAttribute('#dr .dr', 'data-mood'), 'bad'); }
    // 絵は、紙の外へ出ない
    assert.deepEqual(await page.evaluate(() => { const a = document.querySelector('#patient .sheet').getBoundingClientRect(); return [...document.querySelectorAll('#patient [data-part],#patient [data-outline]')].filter(e => { const b = e.getBoundingClientRect(); return b.left < a.left - 6 || b.right > a.right + 6 || b.top < a.top - 6 || b.bottom > a.bottom + 6; }).map(e => e.dataset.part ?? '輪郭'); }), [], '破れた絵が、紙の外に出る');
  }
  assert.equal(await text('.panel p'), 'この顔に効く術は、もうありません'); await shot(1, '5-surgery-alltorn'); await tap('#leave'); await page.waitForSelector('.bill #next', { timeout: 15000 }); assert.equal(await text('#total'), en(paidFor)); await sleep(700); await tap('#next'); await screen('post'); await tap('.post h1'); await sleep(500); await check('全部破れた投稿'); await shot(1, '7-post-alltorn'); assert.equal(await text('#point'), String(await page.evaluate(() => Logic.visu(window.__game.round))));
  // 失敗10種：それぞれ、名前が出て、図鑑に1つずつ増え、紙の外に出ない。失敗→また失敗→破れ、失敗のまま会計、のどれも止まらない
  await page.evaluate(() => { localStorage.removeItem('fukuwarai-zukan'); }); await page.reload(); await screen('title'); assert.equal(await text('#book b'), '0/15'); await tap('#book'); await screen('book'); await check('図鑑 0'); assert.equal(await page.locator('.book li').count(), 15); assert.equal(await page.locator('.book .got').count(), 0); assert.equal(await page.locator('.book li > b').count(), 15); await shot(1, '8-book-0'); await tap('#back'); await screen('title');
  const names = await page.evaluate(() => Object.entries(CONFIG.fails).flatMap(([part, list]) => list.map((f, i) => [part, f.id, f.name, i])));
  for (const [i, [part, id, name, kind]] of names.entries()) {
    const T = await page.evaluate(i => { const T = Object.keys(CONFIG.trends)[i % 7], r = window.__game.round = Logic.newRound(T), f = r.face = Logic.toFace(CONFIG.normal); for (const id of CONFIG.order) Object.assign(f[id], { x: f[id].x + 18, a: 14 }); f.outline.s = T === 'heian' ? 1 : 1.12; r.before = Logic.copyFace(f); window.__game.go('surgery'); return T; }, i); const kept = (await state()).face;
    const go = async (hosp, luck, tell) => { await tap(`[data-part-id=${part}]`); await tap('[data-op]:enabled'); await page.evaluate(v => { window.real = Math.random; Math.random = () => v.length > 1 ? v.shift() : v[0]; }, luck); await tap(`[data-hosp=${hosp}]`); await page.evaluate(() => { Math.random = window.real; }); await page.waitForSelector('.stamp'); await sleep(230); await tell?.(); await page.waitForSelector('.skip', { state: 'detached' }); await page.waitForSelector('.stamp', { state: 'detached' }); };
    const inside = () => page.evaluate(() => { const a = document.querySelector('#patient .sheet').getBoundingClientRect(), box = document.querySelector('#patient').getBoundingClientRect(); return [...document.querySelectorAll('#patient [data-part],#patient [data-outline]')].filter(e => { const b = e.getBoundingClientRect(); return b.left < Math.max(a.left - 3, box.left) || b.right > Math.min(a.right + 3, box.right) || b.top < Math.max(a.top - 3, box.top) || b.bottom > Math.min(a.bottom + 3, box.bottom); }).map(e => e.dataset.part ?? '輪郭'); });
    await go('morimori', [.1, kind ? .9 : 0], async () => { assert.equal(await text('.stamp.bad strong'), '失敗！'); assert.equal(await text('.stamp em'), name); assert.equal(await text('.found'), `図鑑に追加 ${i + 1}/15`); await check('失敗 ' + name); await shot(1, '5-fail-' + id); });
    let s = await state(); assert.deepEqual(s.face, kept); assert.equal(s.fails[part], id); assert.deepEqual(await inside(), [], `${T} ${name} が、紙の外に出る`); await check('失敗の後 ' + name); await page.waitForSelector('.found', { state: 'detached' });
    if (i % 2) { await go('morimori', [.1, kind ? .9 : 0], async () => assert.equal(await page.locator('.found').count(), 0, '2回目なのに、図鑑に追加と出る')); assert.equal((await state()).fails[part], id); await page.evaluate(p => { window.__game.round.wear[p] = 5; }, part); await go('shochikubai', [0]); s = await state(); assert(s.torn[part] && s.fails[part] === id); assert.deepEqual(s.face, kept); assert.deepEqual(await inside(), [], `${T} ${name}と破れが、紙の外に出る`); await page.waitForSelector('.found', { state: 'detached' }); await page.evaluate(() => { localStorage.setItem('fukuwarai-zukan', localStorage.getItem('fukuwarai-zukan').replace(/"torn-\w+",?/g, '').replace(',]', ']')); }); await page.reload(); await screen('title'); assert.equal(await text('#book b'), `${i + 1}/15`, '図鑑が残っていない'); }
    else if (i % 4 === 0) { const all = s; await tap('#bill'); await page.waitForSelector('.bill #next', { timeout: 15000 }); await sleep(500); await tap('#next'); await screen('post'); await tap('.post h1'); await sleep(500); await check('失敗のままの投稿 ' + name); await shot(1, '7-post-' + id); assert((await page.$$eval('.talk span', e => e.map(x => x.textContent))).some(c => all && ['直す前の写真を、上げちゃった？', '修正手術の予約、来年だって', 'これはこれで、来月の流行かも', '説明書を、さかさに読んだ医者がいる'].includes(c)), '失敗が残った時のコメントが出ない'); }
  }
  // 「図鑑に追加」が出ている間に次の施術をしても、点の札と重ならない
  await page.evaluate(() => { localStorage.removeItem('fukuwarai-zukan'); }); await page.reload(); await screen('title');
  await page.evaluate(() => { const r = window.__game.round = Logic.newRound('heian'), f = r.face = Logic.toFace(CONFIG.normal); f.mouth = { x: 200, y: 190, s: 1, a: 20 }; r.before = Logic.copyFace(f); window.__game.go('surgery'); });
  for (const luck of [.1, .9]) { await tap('[data-part-id=mouth]'); await tap('[data-op=ryogaku]'); await page.evaluate(v => { const R = Math.random; Math.random = () => v; document.querySelector('[data-hosp=morimori]').click(); Math.random = R; }, luck); await page.waitForSelector('.stamp'); await sleep(230); assert.equal(await page.locator('.found').count(), luck < .5 ? 1 : 0); await check('続けて施術 ' + luck); await page.evaluate(() => document.querySelector('.skip')?.click()); await page.waitForSelector('.stamp', { state: 'detached' }); }
  // 図鑑が全部そろった時。保存できない端末でも、開いている間は数え、遊べる
  await page.evaluate(() => localStorage.setItem('fukuwarai-zukan', JSON.stringify(Logic.book.map(b => b.id)))); await page.reload(); await screen('title'); assert.equal(await text('#book b'), '15/15'); await check('題名 15/15'); await tap('#book'); await screen('book'); await check('図鑑 15'); assert.equal(await page.locator('.book .got').count(), 15); assert.deepEqual(await page.$$eval('.book li p', e => e.map(x => x.textContent)), await page.evaluate(() => Logic.book.map(b => b.name))); await shot(1, '8-book-15'); assert.deepEqual(await page.$$eval('.book li', e => e.filter(x => x.querySelector('.face').getBoundingClientRect().bottom > x.querySelector('p').getBoundingClientRect().top + 1).map(x => x.dataset.page)), [], '図鑑の顔が、名前に重なる'); await tap('#back'); await screen('title');
  const blocked = await ctx.newPage(); await blocked.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('使えない'); } }); }); const wrong = []; blocked.on('pageerror', e => wrong.push(e.message)); await blocked.goto(url);
  await blocked.evaluate(() => { const r = window.__game.round = Logic.newRound('heian'); r.face = Logic.toFace(CONFIG.normal); r.face.mouth = { x: 200, y: 190, s: 1, a: 20 }; r.before = Logic.copyFace(r.face); window.__game.go('surgery'); document.querySelector('[data-part-id=mouth]').click(); document.querySelector('[data-op=ryogaku]').click(); const R = Math.random; Math.random = () => .1; document.querySelector('[data-hosp=morimori]').click(); Math.random = R; });
  await blocked.waitForSelector('.found'); await blocked.waitForSelector('.skip', { state: 'detached' }); await blocked.evaluate(() => window.__game.go('title')); assert.equal(await blocked.textContent('#book b'), '1/15'); assert.deepEqual(wrong, []); await blocked.close();
  await tap('#start'); await screen('look');
  // 会計：施術0回、1回、20回。1行ずつ出る紙、ハンコ、一の位から決まる合計、3つの音の回数
  for (const [n, muted, calm] of [[0, false, false], [1, false, false], [3, true, false], [20, false, true], [30, false, false]]) {
    await page.emulateMedia({ reducedMotion: calm ? 'reduce' : 'no-preference' });
    const start = Date.now(); await page.evaluate(([n, muted]) => { const g = window.__game, r = g.round = Logic.newRound('heian'); r.face = Logic.toFace(CONFIG.normal); r.before = Logic.copyFace(r.face); const ops = Object.keys(CONFIG.ops), hosps = ['morimori', 'shochikubai', 'morimori', 'daigaku'];
      r.log = Array.from({ length: n }, (_, i) => { const op = ops[(i * 5 + 1) % ops.length], hosp = hosps[i % 4]; return { op, hosp, yen: Math.round(CONFIG.ops[op].yen * CONFIG.hospitals[hosp].rate), redo: false, failed: false, power: 1 }; });
      const seen = window.seen = { sounds: [], times: [], digits: [], wide: [], moved: 0, paper: 0 }; g.sound.last = {}; g.sound.mute(false); const play = g.sound.realPlay ||= g.sound.play; g.sound.play = (name, big) => { if (name !== 'tap') { seen.sounds.push(name); seen.times.push(performance.now()); } play(name, big); }; g.go('bill'); if (muted) document.querySelector('#mute').click();
      new MutationObserver(() => { const settled = [...document.querySelectorAll('#total i:not(.spin)')].map(e => e.textContent).join(''); if (settled && settled !== seen.digits.at(-1)) seen.digits.push(settled); }).observe(document.querySelector('#total'), { childList: true });
      (function look() { if (g.screen !== 'bill') return;
        for (const e of document.querySelectorAll('.fee.on .hanko')) { const b = e.getBoundingClientRect(); if (b.left < 0 || b.right > innerWidth) seen.wide.push([b.left, b.right]); } requestAnimationFrame(look); })();
      const p = document.querySelector('.paper'), slide = p.animate; p.animate = function (...a) { seen.moved++; return slide.apply(this, a); }; }, [n, muted]);
    await page.waitForSelector('.bill #next', { timeout: 25000 }); const took = Date.now() - start; await sleep(700); await check(`会計 ${n}回`); await shot(1, '6-bill-' + n);
    const got = await page.evaluate(() => ({ ...window.seen, total: Logic.total(window.__game.round), rows: Logic.receipt(window.__game.round) })), fees = got.rows.filter(r => r.fee).length, end = String(got.total);
    assert.equal((await page.$$eval('.paper li b', e => e.map(x => +x.textContent.replace(/[円,]/g, '')))).reduce((a, b) => a + b, 0), got.total); assert.equal(await text('#total'), en(got.total)); assert.equal(await page.locator('.paper .fee.on').count(), fees);
    // 一の位から順に決まり、いちばん上の桁が最後に出る
    assert.deepEqual(got.digits, Array.from(end, (_, i) => end.slice(-1 - i)), `${tag} 合計の出る順が違う ${got.digits}`); assert.deepEqual(got.wide, [], 'ハンコが画面からはみ出す');
    const count = k => got.sounds.filter(s => s === k).length; assert.deepEqual([count('print'), count('stamp'), count('total')], [Math.max(1, n), fees, 1]); assert.equal(got.sounds.at(-1), 'total');
    // 上がいちばん新しい施術。それぞれの下に、その代金のハンコ
    if (n) assert.deepEqual(await page.$$eval('.paper li:not(.fee) span', e => e.map(x => x.firstChild.data)), got.rows.filter(r => !r.fee).map(r => r.label).reverse());
    assert.equal(await page.evaluate(() => window.__game.sound.off), muted); assert.equal(await page.getAttribute('#mute', 'aria-pressed'), String(muted)); assert.equal(await page.evaluate(() => window.__game.sound.ctx?.state), muted ? 'suspended' : 'running', '音の入り切り');
    if (calm) { assert.equal(got.moved, 0, '動きを減らす設定なのに、紙が動く'); assert(took < 7500, '動きが短くならない ' + took); } else assert.equal(got.moved, Math.max(1, n) + fees, '紙が送られた回数');
    if (n === 30) { const sec = (got.times.at(-2) - got.times[0]) / 1000; assert(sec > 6 && sec < 8.6, '行を出す時間が8秒を超える ' + sec); }
    // 音のボタンを押しても早送りにならず、消したことは次の会計でも覚えている
    if (muted) { await page.evaluate(() => window.__game.go('bill')); assert.equal(await page.getAttribute('#mute', 'aria-pressed'), 'true'); await tap('#mute'); assert.equal(await page.getAttribute('#mute', 'aria-pressed'), 'false'); await sleep(900); assert(await page.locator('.paper li:not(.fee)').count() < 3, '音のボタンで早送りになった');
      // 合計の途中で押すと、すぐ決まる
      await tap('.till'); await page.waitForFunction(() => document.querySelector('#total i')); await tap('.till'); assert.equal(await text('#total'), en(got.total)); await page.waitForSelector('.bill #next'); }
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // 効く術がない顔なら、案内のボタンから会計へ進める
  await page.evaluate(() => { const r = window.__game.round = Logic.newRound('heian'); r.face = Logic.copyFace(Logic.goals.heian); r.before = Logic.copyFace(r.face); window.__game.go('surgery'); }); await tap('#leave'); await screen('bill');
  // いちばん長い点の表示（失敗、2けた、印の変化）でも切れない。動きを減らす設定なら、弾まず、途中の形も出ない
  for (const calm of [false, true]) {
    await page.emulateMedia({ reducedMotion: calm ? 'reduce' : 'no-preference' });
    for (const luck of [0, .9]) {
      await page.evaluate(() => { const f = Logic.copyFace(Logic.goals.wasurebana); f.nose = { x: 160, y: 204, s: .62, a: 0 }; const r = window.__game.round = Logic.newRound('wasurebana'); r.face = f; r.before = Logic.copyFace(f); window.__game.go('surgery'); });
      const got = await page.evaluate(luck => new Promise(ok => { const real = Math.random, seen = new Set(); Math.random = () => luck; document.querySelector('[data-part-id=nose]').click(); document.querySelector('[data-op=kobana]').click(); document.querySelector('[data-hosp=morimori]').click(); Math.random = real;
        (function look() { seen.add(+document.querySelector('#patient [data-part=nose]').getAttribute('transform').match(/scale\(([^)]+)\)/)[1]); if (document.querySelector('.skip')) requestAnimationFrame(look); else ok([...seen]); })(); }), luck);
      const end = await page.evaluate(() => Logic.looks(window.__game.round).nose.s), first = .62;
      if (calm) assert.deepEqual(got, [first, end], '動きを減らす設定なのに動いた'); else if (luck) assert(got.length > 6 && Math.max(...got.slice(1)) > end * 1.03 && Math.min(...got) < end * .9, '弾んでいない ' + got); else assert(got.length === 3 && got[1] < first && got[2] === end && end === .8, '失敗が、2段で出ていない ' + got);
    }
    await page.evaluate(() => { document.querySelector('.stamp')?.remove(); document.getElementById('patient').insertAdjacentHTML('beforeend', '<div class="stamp bad" style="animation-duration:9s"><strong class="fat">失敗！</strong><em>目と口のお引っ越し</em><b class="num fat">−18点</b><span>◎→×</span></div>'); }); await sleep(1700); await check('いちばん長い失敗の表示');
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await finish('会計0回・1回・20回、施術の音、コメント、破れ5種、失敗10種、失敗図鑑、動きを減らす設定');
}

// 変わった瞬間の長さ。ほかの画面を動かしていない時に、1つだけではかる
async function moment(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 660 } }); await page.goto(url);
  const took = await page.evaluate(async () => { const out = [], gap = [];
    for (const [luck, worn] of [[.9, 0], [.05, 0], [.05, 5], [.9, 0], [.05, 0], [.05, 5]]) {
      const g = window.__game, r = g.round = Logic.newRound('wasurebana'), real = Math.random; r.face = Logic.toFace(CONFIG.normal); r.face.mouth = { x: 200, y: 190, s: 1, a: 20 }; r.before = Logic.copyFace(r.face); r.wear.mouth = worn; g.go('surgery');
      document.querySelector('[data-part-id=mouth]').click(); document.querySelector('[data-op=ryogaku]').click(); Math.random = () => luck; const t = performance.now(); document.querySelector('[data-hosp=morimori]').click(); Math.random = real;
      let seen = false, face = 0; const play = g.sound.play; g.sound.play = (n, big) => { if (n === 'fail_mokugyo' || n === 'tear') face = performance.now(); play(n, big); };
      await new Promise(ok => (function look() { const now = document.querySelector('.stamp'); if (now && !seen && face) gap.push(Math.round(performance.now() - face)); seen ||= !!now; if (seen && !now && !document.querySelector('.skip')) ok(); else requestAnimationFrame(look); })()); g.sound.play = play; out.push(Math.round(performance.now() - t));
    } return { out, gap }; });
  const good = [took.out[0], took.out[3]], bad = took.out.filter((_, i) => i % 3); await page.close();
  assert(good.every(v => v > 800 && v <= 1500), '成功の時が1.5秒より長い ' + good); assert(bad.every(v => v > 1900 && v <= 2000), '失敗と破れの時が、2秒に合わない ' + bad); assert(took.gap.length === 4 && took.gap.every(v => v >= 480 && v < 560), '顔だけの時間が0.5秒でない ' + took.gap);
  console.log(`ok  変わった瞬間：成功 ${good.join('、')}、失敗と破れ ${bad.join('、')}、そのうち顔だけ ${took.gap.join('、')}ミリ秒`);
}

(async () => {
  const browser = await chromium.launch();
  try {
    const jobs = [[390, 660, 'touch'], [360, 560, 'touch'], [390, 660, 'mouse'], [360, 560, 'mouse'], [375, 500, 'mouse'],
      [375, 500, 'touch']];   // 完了条件にはない低い画面。アプリの中で開くと、上下が狭くなるため
    const pick = process.argv.slice(2), sizes = pick.filter(p => /x/.test(p)), kinds = pick.filter(p => !/x/.test(p)), all = ['laps', 'parts', 'first', 'bet', 'sound', 'mood', 'trends', 'paper', 'rough'].filter(w => !kinds.length || kinds.includes(w)).flatMap(w => jobs.filter(j => !sizes.length || sizes.includes(`${j[0]}x${j[1]}`)).map(j => [...j, w]));
    // 重くなって時間の計測がぶれないように、6つずつ動かす
    const done = [], line = [...all]; await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = line.shift());) done.push(...await Promise.allSettled([run(browser, ...j)])); }));
    done.push(...await Promise.allSettled([moment(browser)]));
    const bad = done.filter(d => d.status === 'rejected');
    bad.forEach(d => console.error('NG  ' + d.reason.stack.split('\n').slice(0, 12).join('\n')));
    console.log(bad.length ? `画面 ${bad.length}件 失敗` : `画面 ${done.length}件 全部通過`);
    process.exitCode = bad.length ? 1 : 0;
  } finally { await browser.close(); }
})();
