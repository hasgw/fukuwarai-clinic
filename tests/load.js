// index.html の「数字」と「計算」だけを、画面のない所で読み込む
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'index.html'), 'utf8').match(/<script id="logic">([\s\S]*?)<\/script>/)[1];
const { CONFIG, Logic } = vm.runInNewContext(code + ';({ CONFIG, Logic })');
// 同じ種なら、いつも同じ乱数になる。テストの結果を毎回そろえるため
const seeded = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
module.exports = { C: CONFIG, L: Logic, seeded, spec: () => fs.readFileSync(path.join(root, 'SPEC.md'), 'utf8') };
