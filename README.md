# 福笑いクリニック

目隠しで作った変な顔を、整形で「今月の流行顔」に近づけるゲームです。お金は無限。いくらかかるかを予想して、最後にレシートで答え合わせをします。1人用で、スマホの縦画面に合わせています。

**遊ぶ：https://hasgw.github.io/fukuwarai-clinic/**

病院は架空。値段は相場を元にしたゲーム用の数字です。

## 遊び方

1. お手本の顔を3秒見て覚える
2. 目隠しのまま、眉、目、鼻、口を布の下に置く
3. 目隠しを取って、できた顔を見る
4. 「今月の流行顔」を見て、いくらかかるかを予想する
5. 部位、術、病院の順に選んで、顔を流行に近づける。続けるほど顔の紙が傷み、破れやすくなる
6. 好きな所で会計へ進み、レシートで合計を見る
7. 術前と術後の顔を投稿する。合計が予想に近いほど、いいねが増える

負けはありません。いつでも会計に進めます。音は、画面にあるスピーカーのボタンで消せます。

## 手元で動かす

`index.html` をブラウザで開くと遊べます。ゲームは1つのファイルで、外からは何も読み込みません。

## テスト

Node.js が要ります。画面と字のテストには、Playwright と Chromium も要ります。

```
npm install --no-save playwright
npx playwright install chromium
```

| コマンド | 見る所 | 時間の目安 |
| :- | :- | :- |
| `node tests/calc.test.js` | 点、値段、紙の傷みの計算 | 約1分 |
| `node tests/fonts.test.js` | 欠けた字、別の書体になった字 | 約10秒 |
| `node tests/play.test.js` | 3つの画面の大きさで、最初から最後まで遊ぶ | 約13分 |

画面に出す言葉を変えたら、埋め込んだ書体を作り直します。Python が要ります。

```
pip install fonttools brotli
python3 fonts/make.py
```

ゲームの決まりは [SPEC.md](SPEC.md) にあります。

## 使った書体

- Dela Gothic One（題名）：[ライセンス](fonts/OFL-dela.txt)
- M PLUS 1p（ほかの全部）：[ライセンス](fonts/OFL-mplus1p.txt)

どちらも SIL Open Font License 1.1 で配られています。
