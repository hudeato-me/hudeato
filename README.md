
言葉を知った場所や写真と一緒に集め、思い出せるようにするアプリ。言葉だけ書けば、空いた欄は AI が書きます。

- 要件と実装の状態: [docs/要件定義.md](docs/要件定義.md)
- データの流れ: [docs/data-flow.md](docs/data-flow.md) / 構成: [docs/infra-architecture.md](docs/infra-architecture.md) / 技術選定: [docs/tech-stack.md](docs/tech-stack.md)
- 公開の手順: [docs/deploy.md](docs/deploy.md) / 実機の確認: [docs/qa.md](docs/qa.md)

## 構成

pnpm workspace + turbo のモノレポです。

| 場所 | 中身 |
| --- | --- |
| `apps/api` | Hono（Cloudflare Workers）。`routes/` と、ドメインごとの `modules/` |
| `apps/web` | React + TanStack Start |
| `apps/mobile` | React Native（Expo） |
| `apps/extension` | ブラウザ拡張（Chrome / Edge）。[README](apps/extension/README.md) |
| `packages/schema` | zod の共有の型（API との約束の正） |
| `packages/shared` / `packages/config` | 共有の処理 / eslint・tsconfig |
| `e2e` | Playwright |
| `infra` | Alchemy（本番とプレビュー） |

モバイルは `pnpm --filter mobile dev` で起動します。接続先は `apps/mobile/.env.example` を参照してください。

## ローカルで動かす（外部サービスなし）

Turso・Upstash・Cloudflare（R2 / KV / Queues / Workers AI）のアカウントや `.dev.vars` がなくても、
手元の偽物を使って API と web を動かせます。

```bash
pnpm install
pnpm dev:local              # API http://localhost:8787 と web http://localhost:3000 を起動
pnpm --filter api seed:local  # 別のターミナルで。テスト用のデータを入れる
```

シードを入れると `test@example.com` / `password1234` でログインできます。
英単語と日本語のセットに、習得済みや復習期限切れを混ぜた言葉が入ります。何度実行しても重複しません。

| 偽物 | 中身 |
| --- | --- |
| Turso | `apps/api/.local/local.db`（起動のたびに未適用のマイグレーションを当てる） |
| R2 | `apps/api/.local/r2/` |
| Upstash Redis / Workers KV / Queues | メモリ（API を再起動するとログアウトする） |
| Workers AI | 固定の辞書と、辞書に無い言葉への仮の説明（`apps/api/src/dev/fake-dictionary.ts`） |

発音（Google TTS）と課金（Polar）は無効です。`LOCAL_BILLING=1` を付けて起動すると偽の Polar で課金が有効になり、
無料プランの上限を確かめられます（実際の Polar には接続しません。価格の表示と決済画面は使えません）。
最初からやり直すときは `apps/api/.local` を消します。

API だけを動かすときは `pnpm --filter api dev:local` を使います。指定できる環境変数は次のとおりです。

| 変数 | 既定 | 用途 |
| --- | --- | --- |
| `PORT` | `8787` | API のポート（`dev:local` をルートから実行するときは `API_PORT` と `WEB_PORT`） |
| `LOCAL_DATA_DIR` | `.local`（`apps/api` から） | データの置き場所。シードにも同じ値を渡す |
| `WEB_ORIGIN` | `http://localhost:3000` | web のオリジン |
| `FAKE_AI_DELAY_MS` | `1500` | 偽の AI が生成にかける時間 |
| `LOCAL_BILLING` | なし | `1` で偽の Polar につなぎ、プランの上限をかける |

## E2E テスト

```bash
pnpm e2e
```

Playwright が API（ポート 8801）と web（ポート 3801）を起動し、デスクトップ幅とスマホ幅の両方で確かめます。
テストごとに別の利用者を作るので、繰り返し流せます。データは `e2e/.data` に実行のたびに作り直します。ポートは `E2E_API_PORT` / `E2E_WEB_PORT` で変えられます。

モバイルアプリは、web 版に書き出したものを確かめます（ポート 8802 / 3802。`E2E_APP_API_PORT` / `E2E_APP_PORT`）。

```bash
pnpm --filter e2e e2e:app
```

CI では web（デスクトップ幅とスマホ幅で分割）とアプリを別の job で流し、失敗したときは画面の写しを成果物に残します。

ブラウザは `/opt/pw-browsers/chromium` があればそれを、なければ Playwright の既定を使います
（未取得なら `pnpm --filter e2e exec playwright install chromium`。別の場所のものは `PW_CHROMIUM_PATH` で指定）。
