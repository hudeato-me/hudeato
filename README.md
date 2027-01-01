
## ディレクトリ構成

### 全体

```bash
> % tree -D
 .
├──  .turbo
│   ├──  cookies
│   └──  daemon
├──  apps
│   ├──  api
│   ├──  mobile
│   └──  web
├──  docs
├──  node_modules
│   ├──  .bin
│   ├──  .pnpm
│   ├──  @eslint
│   └──  @eslint-community
└──  packages
    ├──  config
    ├──  schema
    └──  shared
```

### apps/api
```bash
routes/                 # ルート登録
      index.ts
      users.ts
      auth.ts
      billing.ts
      ai.ts

    modules/                # ドメイン単位の実装（ビジネスロジック）
      user/
        service.ts
        repository.ts
      auth/
        service.ts
      billing/
        service.ts
      ai/
        service.ts
```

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
データは `e2e/.data` に実行のたびに作り直します。ポートは `E2E_API_PORT` / `E2E_WEB_PORT` で変えられます。

ブラウザは `/opt/pw-browsers/chromium` があればそれを、なければ Playwright の既定を使います
（未取得なら `pnpm --filter e2e exec playwright install chromium`。別の場所のものは `PW_CHROMIUM_PATH` で指定）。
