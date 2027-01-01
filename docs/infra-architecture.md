# インフラ構成

## 本番

定義は `infra/production.run.ts`、反映は GitHub の workflow「Deploy (production)」（手動実行のみ）。手順は [deploy.md](./deploy.md)。

```mermaid
graph TB
    classDef client fill:#f9f,stroke:#333,stroke-width:2px,color:black;
    classDef cf fill:#fa8,stroke:#333,stroke-width:2px,color:black;
    classDef ext fill:#add,stroke:#333,stroke-width:2px,color:black;
    classDef ai fill:#dcf,stroke:#333,stroke-width:2px,color:black;

    subgraph Client [Client Side]
        Browser[Web<br/>ブラウザ / PWA]:::client
        Extension[ブラウザ拡張<br/>Chrome / Edge]:::client
        Mobile[Mobile App<br/>React Native]:::client
    end

    subgraph Cloudflare [Cloudflare]
        Web[Web Worker<br/>TanStack Start<br/>公開ホスト名]:::cf
        API[API Worker<br/>Hono<br/>公開 URL なし]:::cf
        Queue[Queue<br/>word-completion]:::cf
        DLQ[デッドレター<br/>14日保持]:::cf
        R2[(R2<br/>写真)]:::cf
        KV[(Workers KV<br/>AI出力・音声のキャッシュ)]:::cf
        WorkersAI[Workers AI<br/>生成 / 埋め込み]:::ai
        Email[Email Service<br/>send_email]:::cf
    end

    subgraph External [External Services]
        DB[(Turso libSQL + Vector)]:::ext
        Redis[(Upstash Redis<br/>レート制限・ログインのセッション)]:::ext
        Google[Google<br/>ログイン / Text-to-Speech]:::ext
        Polar[Polar<br/>決済]:::ext
        Claude[Claude API<br/>鍵を入れたときだけ]:::ai
    end

    Browser -->|HTTPS| Web
    Extension -->|HTTPS| Web
    Mobile -->|HTTPS| Web
    Web -->|"/api/* と /health を Service Binding で中継"| API

    API --> DB
    API --> Redis
    API --> R2
    API --> KV
    API --> WorkersAI
    API --> Email
    API --> Google
    API --> Polar
    API -.-> Claude
    API -->|補完の予備| Queue
    Queue -->|consumer は同じ API Worker| API
    Queue -->|記録もできなかったもの| DLQ
    Polar -->|Webhook| Web
```

- Web と API は同一オリジン。ブラウザから見ると Cookie・CORS はひとつのサイトで完結する。
- 補完は登録した応答の中で行い、Queue は失敗や打ち切りの引き継ぎに使う（[data-flow.md](./data-flow.md)）。
- 定期実行（cron）は無い。
- データを持つ資源（Turso / R2 / KV / Queue）は、削除や作り直しを含む反映が失敗する設定にしている。
- 観測: Workers Logs と Metrics。利用者の言葉を残さないため、呼び出しログ（URL が載る）は切る。

## 手元の開発

`pnpm dev:local` は Turso・Upstash・R2・KV・Queues・Workers AI を手元の代わりの実装に置き換えて動かす（README）。E2E も同じ実装を使うので、CI は秘密を持たずに流せる。

## PR プレビュー環境

PR ごとに `https://pr-<番号>-preview.hudeato.me` を立てる。定義は `infra/`（Alchemy）、作成は `.github/workflows/preview.yml`、削除は `.github/workflows/preview-cleanup.yml`。

```mermaid
graph LR
    Dev[開発者<br/>GitHub ログイン] -->|pr-N-preview.hudeato.me| Access[Cloudflare Access<br/>許可メールのみ]
    Access --> Web[Web Worker<br/>TanStack Start]
    Web -->|"/api/* を Service Binding で中継"| Api[API Worker<br/>公開 URL なし]
    Api --> DB[(Turso preview group<br/>PR ごとの空 DB)]
    Api --> R2[R2 / KV / Queue<br/>PR ごと]
    Api --> Redis[(Upstash Redis<br/>プレビュー共用)]
```

- PR を開く・push する → stage `pr-<番号>` を作成/更新し、URL を PR にコメントする。閉じる（マージ含む）→ stage ごと削除する。削除はコンフリクト中の PR でも動くよう `pull_request_target` で、PR のコードは実行せず base ブランチのコードで行う。fork からの PR と、メンテナー（syuya2036・ssk-yt・hudeato-me）以外が作成した PR では動かない。
- Web と API は同一オリジン（Web が `/api/*` を API に中継）なので CORS・Cookie の問題が起きない。
- DB は空の状態から `apps/api/migrations` を流して作る。本番・dev のデータは入らない。
- 拡張機能の ID、Google ログイン、メール送信はプレビューに入れないので、その機能は出ない。
- 意味の生成は、secret `PREVIEW_ANTHROPIC_API_KEY` が無ければ Workers AI を使う（プレビュー全体は動く）。
- 共有リソース（Turso の `preview` group、Access の GitHub IdP）は `infra/shared.run.ts` で管理し、`pnpm --filter infra deploy:shared` で手元から反映する。
- CI に渡す Turso トークンは `preview` group だけを操作できる group-scoped token（DB の作成・削除・設定・接続トークン発行のみ）。PR のコードから dev DB には届かない。group 自体の作成・変更は shared スタックを手元から反映するときに組織のトークンで行う。
- 状態は Cloudflare 上の Alchemy state store（`alchemy-state-store` Worker + Secrets Store）に保存される。
