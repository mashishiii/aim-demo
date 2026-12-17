# AIM DEMO

店頭デモ用に作ったグリッドショットのエイム練習アプリ

## 遊び方

- 起動すると全画面でタイトルが出るのでクリックでスタート
- 3 秒のカウントのあと 60 秒間 壁の的を撃つ 的はいつも 3 つ出ていて壊すと別の場所に出る
- 終わるとスコア ヒット数 命中率 1 秒あたりのヒット数と上位 10 件のハイスコアが出て 10 秒でタイトルに戻る
- タイトル左下のスライダーで感度を変えられる

## 操作

| 操作 | 内容 |
| --- | --- |
| マウス移動 | 視点移動 |
| 左クリック | 撃つ / スタート / 再開 |
| Esc | ポーズ（クリックで再開 45 秒放置でタイトルへ） |
| Ctrl+Shift+Q | 終了 |

## ダウンロード

[Releases](https://github.com/mashishiii/aim-demo/releases) の `AimDemo-x.x.x-portable.exe` を実行するだけで動く（Windows 10/11 x64 インストール不要）

署名していない exe なので SmartScreen の警告が出たら「詳細情報」→「実行」で起動できる

## 開発

```
npm ci
npm start          # Electron で起動
npm run web        # ブラウザ確認用 http://localhost:8765/
npm run dist:win   # Windows 用 exe を作る
```

Windows 用 exe は `v*` タグを push すると GitHub Actions が作って Release に添付する

ハイスコアと感度はこの PC の中だけに保存される 通信はしない
