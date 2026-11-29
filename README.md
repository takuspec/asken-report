# 食事・健康管理レポート

食事記録アプリのスクリーンショットを読み取り、1日分の食事と栄養を iPad の1画面で見せる PWA です。

- 記録・写真は端末の中（IndexedDB）にだけ保存します。端末間の移動はバックアップファイル（JSON）で行います
- AI解析を使うときだけ、スクリーンショットを中継（`worker/`、Cloudflare Worker）経由で Claude API に送ります
- 接続先を設定していないときは、見本の解析結果を返します

```
npm ci
npm run dev
npm test
npm run build
```

`main` に push すると GitHub Actions が GitHub Pages に公開します。
