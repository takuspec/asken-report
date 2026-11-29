# あすけんレポート API 中継（Cloudflare Worker）

アプリから受け取ったスクリーンショットを Claude API に送り、読み取った内容（JSON）を返します。
Anthropic の API キーはこの Worker にだけ置き、アプリ（GitHub Pages）には置きません。

## はじめて使うとき

```powershell
cd worker
npm install
npx wrangler login
```

秘密情報を登録します（入力を求められます。画面には残りません）。

```powershell
npx wrangler secret put ANTHROPIC_API_KEY
```

```powershell
npx wrangler secret put APP_TOKEN
```

`APP_TOKEN` は自分で決める長い合言葉です（例：パスワード生成で作った32文字以上）。アプリの「設定 → アクセス用の合言葉」にも同じものを入れます。

`wrangler.toml` の `ALLOWED_ORIGINS` に、アプリを開くアドレスを書きます（カンマ区切り）。
GitHub Pages に置く場合は `https://<ユーザー名>.github.io` を追加します（パスは含めません）。

```powershell
npx wrangler deploy
```

表示された `https://asken-report-api.<アカウント>.workers.dev` を、アプリの「設定 → 中継サーバーの URL」に入れます。

## 手元で試すとき

`worker/.dev.vars` を作り（Git には入れません）、次の2行を書きます。

```
ANTHROPIC_API_KEY=sk-ant-...
APP_TOKEN=任意の合言葉
```

```powershell
npm run dev
```

アプリの設定で URL を `http://localhost:8787` にします。

## 守りの設定

- 合言葉（`Authorization: Bearer <APP_TOKEN>`）が一致しないと 401
- `ALLOWED_ORIGINS` 以外のページからの呼び出しは 403
- 接続元 IP ごとに 1 分 10 回まで（`wrangler.toml` の `ratelimits`）
- モデルは Opus 5.5 / Sonnet 5.5 / Haiku 5.5 のみ、画像は 1 回 20 枚・合計約 24MB まで
- Claude API への再試行は 2 回まで（アプリ側の自動再試行は 1 回まで）
- 安全判定で断られたときは別モデルで自動的にやり直す（`fallbacks: "default"`、Opus 5.5 / Sonnet 5.5 のみ）
