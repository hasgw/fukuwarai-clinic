// 字のテスト。書体は index.html に埋め込んである（作り直しは fonts/make.py）
// 1：画面に出る字を、3つの太さと、病院の名前などの実際の大きさで、1字ずつ描く。欠けた字、四角になった字、別の書体になった字が0か
// 2：全部の画面の字が、決めた書体で描かれているか。3：セリフとコメントの全部が、3つの大きさで1行に収まるか（書体が読めない時も）
// 使い方：node tests/fonts.test.js
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), assert = require('assert');
const file = path.join(__dirname, '..', 'index.html'), url = 'file://' + file;

// 画面に出る字。make.py とは別の集め方をする：CONFIG と Logic が持つ言葉、画面のコードの中の言葉、実際に開いた画面の字
const words = page => page.evaluate(() => {
  const got = new Set(), eat = v => { if (typeof v === 'string') for (const c of v) got.add(c); else if (Number.isFinite(v)) eat(v.toLocaleString('ja-JP')); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { eat(k); eat(x); } };
  eat(CONFIG); eat(Logic.lines()); eat(Logic.book); eat(document.title);
  for (const s of document.querySelectorAll('script')) if (s.id !== 'kit') for (const m of s.textContent.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(),])\/\/\s.*$/gm, '$1').matchAll(/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef×→−±〜△◎○・？！]/g)) got.add(m[0]);
  for (const c of '0123456789,.%+-−/#') got.add(c); return [...got].filter(c => c.trim()).sort(); });

async function glyphs(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 660 } }); await page.goto(url); await page.evaluate(() => document.fonts.ready);
  const list = await words(page), cdp = await page.context().newCDPSession(page); await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  // 字ごとに1つの箱を作り、どの書体で描かれたかをブラウザに聞く
  await page.evaluate(list => { document.body.innerHTML = [400, 700, 900].map(w => `<div class="w${w}" style="font-weight:${w};font-size:16px">${list.map(() => '<i style="font-style:normal"></i>').join('')}</div>`).join('') + '<div class="dela" style="font:400 82px \'Dela Gothic One\'"></div>'; for (const d of document.querySelectorAll('[class^=w]')) [...d.children].forEach((e, i) => { e.textContent = list[i]; }); for (const c of '福笑いクリニック') document.querySelector('.dela').append(Object.assign(document.createElement('i'), { textContent: c })); }, list);
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 }); let n = 0;
  for (const [sel, family] of [['.w400 i', 'M PLUS 1p'], ['.w700 i', 'M PLUS 1p'], ['.w900 i', 'M PLUS 1p'], ['.dela i', 'Dela Gothic One']]) {
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: sel }), all = await Promise.all(nodeIds.map(nodeId => cdp.send('CSS.getPlatformFontsForNode', { nodeId })));
    all.forEach(({ fonts }, i) => { const c = sel.startsWith('.dela') ? '福笑いクリニック'[i] : list[i]; assert(fonts.length === 1 && fonts[0].isCustomFont && fonts[0].glyphCount === 1 && fonts[0].familyName.startsWith(family), `別の書体になった字：${c} ${sel} ${JSON.stringify(fonts)}`); n++; });
    if (sel.startsWith('.w')) { const names = new Set(all.map(a => a.fonts[0].postScriptName)); assert.equal(names.size, 1, sel + ' に、ちがう太さが混ざる ' + [...names]); assert([...names][0].endsWith({ 400: 'Regular', 700: 'Bold', 900: 'Black' }[sel.slice(2, 5)]), sel + ' ' + [...names]); }
  }
  // 描いた絵を見る。何も描かれない字と、同じ絵になる別の字（四角になると、全部が同じ絵になる）がない
  const bad = await page.evaluate(list => { const c = Object.assign(document.createElement('canvas'), { width: 48, height: 56 }), g = c.getContext('2d', { willReadFrequently: true }), out = [];
    for (const w of [400, 700, 900]) { const seen = new Map(); g.font = `${w} 40px "M PLUS 1p"`; for (const ch of list) { g.clearRect(0, 0, 48, 56); g.fillText(ch, 3, 44); const d = g.getImageData(0, 0, 48, 56).data; let ink = 0, key = ''; for (let i = 3; i < d.length; i += 4) { if (d[i] > 127) ink++; key += d[i] > 127 ? 1 : 0; } if (!ink) out.push(`描かれない ${ch} ${w}`); else if (seen.has(key)) out.push(`同じ絵 ${ch}と${seen.get(key)} ${w}`); seen.set(key, ch); } } return out; }, list);
  assert.deepEqual(bad.filter(b => !/同じ絵 [Il|へヘりリべベぺペーｰ]と/.test(b)), [], '欠けた字か、四角になった字');
  await page.close(); return `ok  ${list.length}字を、太さ400、700、900で1字ずつ：欠けた字、四角になった字、別の書体になった字は0（題名の8字は Dela Gothic One。合わせて${n}字）`;
}

async function run(browser, width, height, plain) {
  const tag = `${width}x${height} ${plain ? '書体が読めない時' : '埋め込んだ書体'}`, page = await browser.newPage({ viewport: { width, height } }); page.setDefaultTimeout(15000);
  if (plain) await page.route(url, async r => r.fulfill({ contentType: 'text/html', body: fs.readFileSync(file, 'utf8').replace(/^@font-face.*$/gm, '') }));
  await page.goto(url); await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page); await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  // 今の画面の字の全部が、どの書体で描かれたか
  let glyphs = 0; const all = async (what, family = 'M PLUS 1p', sel = '#app *') => { if (plain) return; const { root } = await cdp.send('DOM.getDocument', { depth: 0 }), { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: sel }), got = {};
    for (const a of await Promise.all(nodeIds.map(nodeId => cdp.send('CSS.getPlatformFontsForNode', { nodeId })))) for (const f of a.fonts) { const k = f.isCustomFont ? f.familyName.replace(/ (Black|Regular|Bold)$/, '') : '端末の字 ' + f.familyName; got[k] = (got[k] || 0) + f.glyphCount; glyphs += f.glyphCount; }
    assert.deepEqual(Object.keys(got), [family], `${tag} ${what}：${JSON.stringify(got)}`); };
  const wide = [], put = async (sel, lines) => { const over = await page.evaluate(([sel, lines]) => lines.filter(line => {
    const e = document.querySelector(sel); e.textContent = line; const r = document.createRange(); r.selectNodeContents(e); const box = e.closest('.talk') || e, room = box.getBoundingClientRect(), b = r.getBoundingClientRect(); return r.getClientRects().length > 1 || b.right > room.right - (box === e ? 4 : 8) || b.right > innerWidth || e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0; }), [sel, lines]); wide.push(...over); };
  const go = (name, t = 'heian') => page.evaluate(([name, t]) => { const g = window.__game, r = g.round = Logic.newRound(t); r.before = Logic.toFace(CONFIG.normal); r.face = Logic.copyFace(r.before); r.placed = 6; r.guess = 5e6; r.log = [{ op: 'ryogaku', hosp: 'morimori', yen: 2e6, redo: false, failed: false, power: 1 }]; g.go(name); }, [name, t]);
  const L = await page.evaluate(() => { const T = CONFIG.comments, all = Logic.lines(), comments = [...Object.values(T.hit).flat(), ...T.best, ...T.miss, ...T.yen.flatMap(y => y[1]), ...Object.values(T.hosp).flat(), ...T.fail.flatMap(f => f[1]), ...Object.values(T.left).flat()], granny = [...Object.values(CONFIG.granny), ...CONFIG.laugh.map(l => l[1]), ...CONFIG.bill.says.map(l => l[1])], set = new Set([...comments, ...granny]); return { comments, granny, doctor: all.filter(l => !set.has(l) && !l.startsWith('「') && !l.endsWith('はいい。')), good: all.filter(l => l.endsWith('はいい。')) }; });
  const off = L.doctor.filter(l => /(ひどい|おしい|違う)$/.test(l)), pairs = L.good.flatMap(g => off.map(o => g + o));
  await all('題名', 'Dela Gothic One', '.title h1 b'); await all('題名の下', 'M PLUS 1p', '.title .foot, .title .foot *, .title .mute *');
  await go('look'); await all('お手本'); await page.evaluate(() => { window.__game.round = Logic.newRound('heian'); window.__game.go('blind'); }); await all('福笑い');
  await go('reveal'); await all('お披露目'); await put('#voice', L.granny);
  for (const t of await page.evaluate(() => Object.keys(CONFIG.trends))) { await go('trend', t); await all('流行発表 ' + t); }
  await go('surgery'); await put('#doc', [...L.doctor, ...pairs]); await all('施術');
  await page.evaluate(() => { const r = window.__game.round; r.face.mouth.a = 60; r.face.browL.x -= 30; r.wear.brow = 4; window.__game.go('surgery'); document.querySelector('[data-part-id=brow]').click(); document.querySelector('[data-op=artmake]').click(); }); await all('お断り');
  // 失敗と破れの札、失敗図鑑
  for (const [luck, wear] of [[.1, 0], [.1, 5]]) for (let left = 4; ; left--) { await go('surgery'); await page.evaluate(([luck, wear]) => { const r = window.__game.round; r.face.mouth.x = 200; r.wear.mouth = wear; window.__game.go('surgery'); document.querySelector('[data-part-id=mouth]').click(); document.querySelector('[data-op=ryogaku]').click(); const R = Math.random; Math.random = () => luck; document.querySelector('[data-hosp=morimori]').click(); Math.random = R; }, [luck, wear]); await page.waitForSelector('.stamp.bad'); try { await all('札'); break; } catch (e) { if (!left || !/Could not find node/.test(e.message)) throw e; } }   // 調べている間に札が消えたら、もう一度出す
  await page.evaluate(() => localStorage.setItem('fukuwarai-zukan', JSON.stringify(Logic.book.map(b => b.id)))); await go('book'); await all('図鑑');
  await go('bill'); await page.click('.bill h1'); await page.waitForSelector('.bill #next'); await page.waitForTimeout(500); await all('会計'); await put('.granny p', L.granny);
  await go('post'); await page.waitForTimeout(1200); await page.click('.post h1'); await page.waitForTimeout(400); await all('投稿'); await put('.talk li span', L.comments);
  await page.close(); assert.deepEqual(wide, [], `${tag} 1行に収まらない`);
  return `ok  ${tag}：コメント${L.comments.length}個、ばあば${L.granny.length}個、医者${L.doctor.length + pairs.length}個が1行に収まる${plain ? '' : `。画面の字（のべ${glyphs}字）に、別の書体は0`}`;
}

(async () => {
  const browser = await chromium.launch();
  try {
    const done = await Promise.allSettled([glyphs(browser), ...[[390, 660], [360, 560], [375, 500]].flatMap(([w, h]) => [false, true].map(plain => run(browser, w, h, plain)))]);
    for (const d of done) console.log(d.status === 'rejected' ? 'NG  ' + d.reason.stack.split('\n').slice(0, 8).join('\n').slice(0, 1500) : d.value);
    process.exitCode = done.some(d => d.status === 'rejected') ? 1 : 0;
  } finally { await browser.close(); }
})();
