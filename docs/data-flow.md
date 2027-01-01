
### 単語の取得

```mermaid
sequenceDiagram
    autonumber
    participant App as App (Web / Mobile)
    participant Cache as 端末のキャッシュ<br/>(TanStack Query)
    participant API as API (Hono)
    participant DB as Turso (Main DB)

    App->>Cache: 前回の一覧を復元（あればすぐ表示）
    App->>API: GET /api/v1/sets/:setId/words（条件・続きの位置）
    API->>DB: 表示する列だけを1ページ分 SELECT
    DB-->>API: rows
    API-->>App: 200 OK（次のページの位置つき）
    App->>Cache: 保存（ログインした人ごと）
```

補足:

- サーバー側で一覧をキャッシュする仕組み（Redis の `user:{uid}:words:list`）は作っていない。毎回 Turso から取り、体感の速さは端末のキャッシュで出す。
- 端末のキャッシュは持ち主を記録し、別の人がログインしたら表示の前に消す。認証まわり（`account`）は保存しない。

### 単語の追加

```mermaid
sequenceDiagram
    autonumber
    participant App as App (Web / Mobile / 拡張機能)
    participant API as API (Hono)
    participant KV as Workers KV<br/>(Global Cache)
    participant DB as Turso (Main DB)
    participant AI as 生成AI<br/>(Workers AI / Claude API)
    participant Q as Queue
    participant W as Worker

    Note over App, AI: 2. 単語登録（応答を返した Worker でそのまま補完する）

    App->>API: GET /words/lookup?text=ephemeral（入力中）
    API->>KV: GET global:meaning:ephemeral:ja
    API-->>App: 登録済みかどうか・生成済みの候補（AIは呼ばない）

    App->>API: POST /words（Accept: text/event-stream）
    API->>DB: INSERT (status="pending")
    API-->>App: event created
    API->>KV: GET global:meaning:ephemeral:ja

    alt キャッシュヒット (誰かが既に生成済み)
        KV-->>API: [{ meaning: "短命な...", example: "..." }]
    else キャッシュミス (未知の単語)
        API->>AI: 生成リクエスト（ストリーム）
        loop 約60msごと
            AI-->>API: 差分
            API-->>App: event partial（そこまでの語義の全体）
        end
        API->>KV: PUT global:meaning:ephemeral:ja (TTL 30日、カスタムprompt無しのみ)
    end

    alt 成功
        API->>DB: UPDATE (status="done", 意味データ)
        API-->>App: event done
        API->>AI: 埋め込み生成 (Workers AI)
        API->>DB: Vector Upsert
    else 失敗・切断後の時間切れ
        API->>Q: Enqueue（保険）
        API-->>App: event error (retrying=true)
        Q->>W: ジョブ取得（status="pending" の言葉だけ処理）
        W->>AI: 生成リクエスト
        W->>DB: UPDATE (status="done" / 再試行を使い切ったら "failed")
    end
```

補足:

- 画面は書かれていく意味をそのまま見せる（web はストリームの `partial` を順に描く）。取りこぼしても、保存された言葉を取り直して追いつく。
- ブラウザ拡張機能も同じ `POST /words`（SSE）を使う。認証は web の Cookie で、API は `EXTENSION_IDS` の拡張機能だけを通す。選んだ一文・ページ名・URL を出典として送る。
- `Accept: text/event-stream` を付けない `POST /words`・`/complete` は JSON を返し、同じ補完を `waitUntil` で即時に実行する（共有キャッシュにある言葉は応答前に反映して `done` で返す）。
- SSE は切断されても生成と保存を続ける。応答後・切断後に Worker が生きられるのは約30秒なので、25秒で打ち切ってキューに引き継ぐ。
- 補完中（pending）の言葉は重ねて実行しない。Worker が落ちて2分以上 pending のままの言葉は、`/complete` で再実行できる。
- 意味生成は `ANTHROPIC_API_KEY` があれば Claude API、なければ Workers AI（gpt-oss）。埋め込みは常に Workers AI（768次元）。
- AI出力の共有キャッシュは Workers KV（`global:meaning:{word}:{lang}`）。長さ・件数を検証した結果だけを書く。Upstash Redis はレート制限・認証セッション用に残る。
- カスタムprompt付き・上書き指定（targets）付きの生成は文脈依存のため、共有キャッシュを読まない・書かない。
- 言葉や意味を手で編集したときは、埋め込みを `waitUntil` で作り直す。

### 4択クイズと学習の記録

```mermaid
sequenceDiagram
    autonumber
    participant App as App (Web / Mobile)
    participant Box as 送信箱（端末に保存）
    participant API as API (Hono)
    participant DB as Turso (DB / Vector)

    App->>API: GET /api/v1/quiz/:setId
    API->>DB: 出題順（忘却曲線）で正解の言葉を選ぶ
    API->>DB: 正解語のベクトルに近い言葉をダミーに選ぶ
    API-->>App: 問題（正解の位置つき。正誤は端末で判定）

    App->>App: 回答・仕分け（画面はすぐ次へ進む）
    App->>Box: 記録を積む（ID を付ける）
    Box->>API: POST /quiz/:setId/answer・/sessions、/cards/:setId/swipe
    API->>DB: 記録・次回の出題日を更新（同じ ID は1回だけ）
    API-->>Box: 結果（失敗は後で送り直す）
```

補足:

- 記録は端末の送信箱に積んでから送る。圏外や通信の失敗、401 / 429 / 5xx は後で送り直し、画面は待たせない。web は localStorage、モバイルは端末内の保存領域を使い、ログインした人ごとに分ける。
- 送り直しで二重に数えないように、端末が ID を作る。単語帳の仕分けと回答は `clientReviewId`（`client_review` テーブル）、クイズの結果は `clientSessionId`。同じ ID の2回目以降は記録せず、最初の応答を返す。
- 単語帳の「戻す」も送信箱を通る。元の仕分けがまだ届いていなければ、同じ ID で送ってから取り消す。
- 回答と仕分けは、`review_log` の記録と習得状態・次回の出題日の更新を同じトランザクションで行う。
- セッション結果は `quiz_session` に表示用の写しとして保存する。
- 発音は `GET /tts` が Google Cloud Text-to-Speech を呼び、結果を Workers KV に30日キャッシュする。新しく合成する回数には別の上限がある。

### 画像アップロード

```mermaid
sequenceDiagram
    autonumber
    participant App as App (Web / Mobile)
    participant API as API (Hono)
    participant R2 as Cloudflare R2
    participant DB as Turso (DB)

    App->>API: POST /api/v1/upload（multipart、5MB まで）
    API->>API: 形式と大きさを確かめる
    API->>R2: PUT（キーに利用者の ID を含める）
    API-->>App: objectKey

    App->>API: POST / PUT /words（imageKey）
    API->>DB: 言葉に紐付ける
    App->>API: GET /api/v1/upload/:key
    API->>R2: 本人のキーだけを読む
    API-->>App: 画像
```
