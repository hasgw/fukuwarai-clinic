# 書体を作り直す。index.html に出てくる字を集め、その字だけを取り出して、index.html に埋め込む
# 最初の画面を遅くしないよう、2つに分ける。題名の画面の字は、先頭の <style id="fonts">。残りの字は、いちばん下の <script id="fonts-rest">（ただの文字として置き、最初の絵が出た後に、ゲームが <style> にする）
# 使い方：python3 fonts/make.py          セリフや術の名前など、画面に出す言葉を変えた後に、毎回実行する
#         python3 fonts/make.py --check  足りない字がないかだけを見る（書き換えない）
# 用意：pip install fonttools brotli
import base64, io, re, sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

here = Path(__file__).resolve().parent
page = here.parent / 'index.html'
FACES = [('Dela Gothic One', 400, 'DelaGothicOne-Regular.ttf'), ('M PLUS 1p', 400, 'MPLUS1p-Regular.ttf'), ('M PLUS 1p', 700, 'MPLUS1p-Bold.ttf'), ('M PLUS 1p', 900, 'MPLUS1p-Black.ttf')]
NOTE = '''/* 書体。このかたまりは fonts/make.py が作る。手で直さない。言葉を変えたら python3 fonts/make.py を実行する
   使う字だけを取り出して埋め込んだ。どちらも SIL Open Font License 1.1（https://openfontlicense.org）
   M PLUS 1p：Copyright 2016 The M+ Project Authors.  Dela Gothic One：Copyright 2020 The Dela Gothic Project Authors (https://github.com/syakuzen/DelaGothic) */'''

def letters(html):
    """画面に出る字。見た目の決まり（CSS）、音の計算、コメントを除いた所にある字の全部と、半角の英数字と記号"""
    body = re.sub(r'<style.*?</style>|<script id="kit">.*?</script>|<script type="text/plain".*?</script>|/\*.*?\*/', '', html[html.index('</title>'):], flags=re.S)
    body = re.sub(r'(^|[\s;{}(),])//\s.*', r'\1', body, flags=re.M)
    return sorted({c for c in body if ord(c) > 126 and not c.isspace()} | {chr(n) for n in range(32, 127)})

def opening(html, weight):
    """最初に出る題名の画面の字を、太さごとに。ここから漏れた字も残りの方に入るので、読むのが少し後になるだけで、欠けない"""
    scene = re.search(r'^  title\(signal\) \{\n.*?^  \},', html, re.S | re.M).group(0); part = lambda tag: ''.join(re.findall(rf'<{tag}[ >].*?</{tag}>', scene, re.S))
    text = {400: part('small'), 700: re.sub(r'<button class="main".*?</button>', '', part('p') + part('button')) + '音なし', 900: part('button') + '0123456789/'}[weight]
    text = re.sub(r'<[^>]*>|\$\{.*?\}', '', re.sub(r'失敗図鑑', '', text) if weight == 900 else text)
    return {c for c in text if not c.isspace()}

def span(points):
    """unicode-range の書き方にする"""
    out, a = [], sorted(points); start = last = a[0]
    for n in a[1:] + [None]:
        if n != last + 1: out.append(f'U+{start:X}' + (f'-{last:X}' if last > start else '')); start = n
        last = n
    return ','.join(out)

def cut(name, chars):
    """書体から、chars だけを取り出す。輪郭は変えない"""
    font = TTFont(here / name, recalcTimestamp=False); have = font.getBestCmap(); lost = [c for c in chars if ord(c) not in have]
    if lost: sys.exit(f'{name} にない字：{"".join(lost)}')
    opt = subset.Options(); opt.flavor = 'woff2'; opt.layout_features = ['kern']; opt.hinting = False; opt.name_IDs = [0, 1, 2, 4, 6, 13, 14]
    job = subset.Subsetter(opt); job.populate(unicodes=[ord(c) for c in chars]); job.subset(font)
    font.flavor = 'woff2'; out = io.BytesIO(); font.save(out); return out.getvalue()   # 日付を変えないので、同じ字なら同じ中身になる

html = page.read_text(encoding='utf-8'); chars = letters(html); title = sorted(set(re.search(r'<title>(.*?)</title>', html).group(1))); first = {w: opening(html, w) & set(chars) for w in (400, 700, 900)}
old = re.search(r'^<style id="fonts">\n.*?^</style>\n', html, re.S | re.M); rest = re.search(r'^<script type="text/plain" id="fonts-rest">\n.*?^</script>\n', html, re.S | re.M)
if '--check' in sys.argv:
    kept = re.search(r'字の一覧：(.*?) \*/', old.group(0)).group(1) if old and rest else ''
    lost = [c for c in chars if ord(c) > 126 and c not in kept]
    print('足りない字：' + ''.join(lost) if lost else f'足りない字はない（{len(chars)}字）'); sys.exit(bool(lost))
size = 0
def face(family, weight, name, chars, points=None):
    global size
    data = cut(name, chars); size += len(data)
    return f'@font-face{{font-family:"{family}";font-weight:{weight};font-display:block;' + (f'unicode-range:{span(points)};' if points else '') + f'src:url(data:font/woff2;base64,{base64.b64encode(data).decode()}) format("woff2")}}'
early = {w: {ord(c) for c in first[w]} for w in first}; late = {w: set(range(0x20, 0x10000)) - early[w] for w in first}
head = [NOTE, '/* 字の一覧：' + ''.join(c for c in chars if ord(c) > 126) + ' */'] + [face(f, w, n, title) if f.startswith('Dela') else face(f, w, n, sorted(first[w]), early[w]) for f, w, n in FACES]
tail = ['/* 書体の残り。題名の画面にない字。fonts/make.py が作る */'] + [face(f, w, n, [c for c in chars if c not in first[w]], late[w]) for f, w, n in FACES if not f.startswith('Dela')]
if old: html = html.replace(old.group(0), '')
if rest: html = html.replace(rest.group(0), '')
html = html.replace('</style>\n</head>', '</style>\n<style id="fonts">\n' + '\n'.join(head) + '\n</style>\n</head>', 1).replace('</script>\n</body>', '</script>\n<script type="text/plain" id="fonts-rest">\n' + '\n'.join(tail) + '\n</script>\n</body>', 1)
assert html.count('<style id="fonts">\n') == html.count('id="fonts-rest">\n') == 1
page.write_text(html, encoding='utf-8'); print(f'{len(chars)}字（先に読む字 {' '.join(str(len(first[w])) for w in first)}）、書体4つで {size // 1024}KB。index.html は {len(html.encode()) // 1024}KB')
