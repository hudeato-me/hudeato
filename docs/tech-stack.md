# memo
## DB & Auth
- リージョンをtokyoにしたら速度も問題なさそう．

- turso
  - チームプランはお金がかかるので，開発時はローカルのsqliteを使う．
  - デプロイするときとかテストの時に本番を使う
- better auth
  - ログイン手段: メール+パスワード / Google / パスキー。モバイルは @better-auth/expo
  - セッションは Redis に置き、60秒だけ署名付き Cookie の写しで確かめる（ログアウトや削除がほかの端末に届くまで最大60秒）
  - パスワード再設定メールは Cloudflare Email Service（`send_email` バインディング）
  - 公開環境で許可するオリジンは `WEB_ORIGIN` / `DEV_ALLOWED_ORIGINS` / 拡張機能の `EXTENSION_IDS` だけ

### orm

-  drizzle

### in memory db

- upstash (redis)
  - キャッシュやレート制限の管理

### storage

- cloudflare r2
  - 画像とか保存する

## server

- hono on cloudflare workers
  - 公開 URL を持たせず、web の Worker が Service Binding で中継する（同一オリジン）

## infra

- Alchemy（`infra/`）。本番は `production.run.ts`、PR ごとのプレビューは `preview.run.ts`、プレビューの共有は `shared.run.ts`
  - TypeScript で資源・設定・マイグレーションをまとめて書ける。データを持つ資源は削除できない設定にする
- 反映は GitHub Actions。本番は手動実行と承認つき（[deploy.md](./deploy.md)）

## ai

- cloudflare workers ai に決定（2026-07: gemini から移行）
  - 意味生成: `@cf/openai/gpt-oss-120b`（Responses API 形式・json_schema 構造化出力・reasoning effort low・ストリーミング）
    - env `ANTHROPIC_API_KEY`（secret）を設定すると Claude API（公式SDK `@anthropic-ai/sdk`、構造化出力 + ストリーミング）に切り替わる。
      モデルは `ANTHROPIC_COMPLETION_MODEL` で変更できる。プレビュー環境は GitHub の secret `PREVIEW_ANTHROPIC_API_KEY` /
      variable `PREVIEW_ANTHROPIC_COMPLETION_MODEL` から渡す
    - どちらも `MeaningGenerator`（apps/api/src/modules/ai/generator.ts）の実装で、呼び出し側は提供元を知らない
  - 埋め込み: `@cf/google/embeddinggemma-300m`（768次元・Turso Vector のスキーマと互換）
  - バインディング注入なので外部APIキー不要。ローカル開発は wrangler が実リソースにプロキシする
    （複数アカウント環境では `CLOUDFLARE_ACCOUNT_ID` の指定が必要）
- AI出力の共有キャッシュは workers kv（`global:meaning:{word}:{lang}`, TTL 30日）
- upstash redis はレート制限・認証セッション用に残す
- 発音音声（P2）: Google Cloud Text-to-Speech（公式REST API）を採用。env `GOOGLE_TTS_API_KEY`（本番は GitHub environment の secret）
  - 選定理由: 公式APIで従量無料枠内に収まる・Workers から REST で薄く呼べる
  - 生成した音声は workers kv に30日キャッシュ（`tts:{lang}:{voice}:{text}`）

## webfront

- react on cloudflare workers
- tanstack start
- tailwind v4 / motion
- PWA（ホーム画面への追加、Android の共有先）

## mobile

- react native（expo、expo-router）
- コンポーネントは自前（デザインを web と揃えるため、ライブラリは入れない）
- 通信できないときの学習の記録は端末の送信箱に積んで後で送る

## ブラウザ拡張

- Chrome / Edge の Manifest V3（`apps/extension`）。TypeScript と素の DOM で、ビルドは esbuild
- 権限は右クリックとキー操作に要る分だけ。全サイトの許可は、利用者が選んだときだけ

## 決済

- polar をつかう
  - 加盟店（Merchant of Record）として税と請求を任せられる
  - SDK と Webhook で連携（better-auth のプラグインは使わない）。[billing.md](./billing.md)

## 監視

- Workers Logs（1件1オブジェクト。利用者の値は載せない）と `/health`
- 呼び出しログは URL に利用者の言葉が入るので切る

## テスト

- Vitest（unit / 結合）と Playwright（web とモバイルの web 版）。E2E は偽の外部サービスで動くので CI に秘密が要らない
