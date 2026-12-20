```mermaid
graph TB
    %% スタイル定義
    classDef client fill:#f9f,stroke:#333,stroke-width:2px,color:black;
    classDef cf fill:#fa8,stroke:#333,stroke-width:2px,color:black;
    classDef ext fill:#add,stroke:#333,stroke-width:2px,color:black;
    classDef ai fill:#dcf,stroke:#333,stroke-width:2px,color:black;

    %% クライアント
    subgraph Client [Client Side]
        Mobile[Mobile App<br/>React Native]:::client
    end

    %% Cloudflare エコシステム
    subgraph Cloudflare [Cloudflare Ecosystem]
        Edge[Cloudflare Edge<br/>DNS / CDN / WAF]:::cf

        subgraph Workers [Workers Platform]
            API[API Server<br/>Hono on Workers]:::cf
            Consumer[Queue Consumer<br/>Async Worker]:::cf
            Cron[Cron Trigger]:::cf
        end

        Queue[Cloudflare Queues]:::cf
        R2[Cloudflare R2<br/>Object Storage]:::cf
        KV[(Workers KV<br/>AI出力 共有キャッシュ)]:::cf
        WorkersAI[Workers AI<br/>gpt-oss-120b /<br/>embeddinggemma-300m]:::ai
    end

    %% 外部サービス
    subgraph External [External Services]
        DB[(Turso libSQL<br/>Main DB)]:::ext
        Vector[(Turso Vector<br/>Embeddings)]:::ext
        Redis[(Upstash Redis<br/>Rate Limit / Auth Session)]:::ext
        TTS[Google Cloud<br/>Text-to-Speech]:::ext
    end

    %% 接続線
    Mobile -->|HTTPS / REST| Edge
    Mobile -->|Direct Upload| R2
    Edge --> API

    %% APIの責務
    API -->|Auth / CRUD| DB
    API -->|Vector Search| Vector
    API -->|Limit / Session| Redis
    API -->|Read Cache| KV
    API -->|Signed URL| R2
    API -->|Enqueue Job| Queue
    API -->|Synthesize Speech| TTS
    API -->|Cache Audio| KV

    %% 非同期ワーカーの責務
    Queue --> |Job| Consumer
    Cron --> Consumer
    Consumer -->|Gen Content / Embedding| WorkersAI
    Consumer -->|Upsert Data| DB
    Consumer -->|Upsert Vector| Vector
    Consumer -->|Cache Result| KV
```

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
- 共有リソース（Turso の `preview` group、Access の GitHub IdP）は `infra/shared.run.ts` で管理し、`pnpm --filter infra deploy:shared` で手元から反映する。
- CI に渡す Turso トークンは `preview` group だけを操作できる group-scoped token（DB の作成・削除・設定・接続トークン発行のみ）。PR のコードから dev DB には届かない。group 自体の作成・変更は shared スタックを手元から反映するときに組織のトークンで行う。
- 状態は Cloudflare 上の Alchemy state store（`alchemy-state-store` Worker + Secrets Store）に保存される。
