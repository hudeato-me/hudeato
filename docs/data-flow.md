
### 単語の取得

> **未実装（構想）**: 以下のユーザー別リストキャッシュ（`user:{uid}:words:list`）は現在実装されておらず、APIは毎回 Turso から取得している。導入時はこの図に沿う。

```mermaid
sequenceDiagram
    autonumber
    participant App as Mobile App
    participant API as API (Hono)
    participant Redis as Upstash Redis<br/>(User Cache)
    participant DB as Turso (Main DB)

    Note over App, DB: 1. 単語リスト取得（自分用キャッシュ）

    App->>API: GET /words

    API->>Redis: GET user:{uid}:words:list

    alt キャッシュヒット (高速)
        Redis-->>API: JSON Data
    else キャッシュミス (初回/更新後)
        Redis-->>API: null
        API->>DB: SELECT * FROM words WHERE user_id = ...
        DB-->>API: Words Data
        API->>Redis: SETEX user:{uid}:words:list 3600 (Data)
    end

    API-->>App: 200 OK (Words List)
```

### 単語の追加

```mermaid
sequenceDiagram
    autonumber
    participant App as App (Web / Mobile)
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

- `Accept: text/event-stream` を付けない `POST /words`・`/complete` は JSON を返し、同じ補完を `waitUntil` で即時に実行する（共有キャッシュにある言葉は応答前に反映して `done` で返す）。
- SSE は切断されても生成と保存を続ける。応答後・切断後に Worker が生きられるのは約30秒なので、25秒で打ち切ってキューに引き継ぐ。
- 補完中（pending）の言葉は重ねて実行しない。Worker が落ちて2分以上 pending のままの言葉は、`/complete` で再実行できる。
- 意味生成は `ANTHROPIC_API_KEY` があれば Claude API、なければ Workers AI（gpt-oss）。埋め込みは常に Workers AI（768次元）。
- AI出力の共有キャッシュは Workers KV（`global:meaning:{word}:{lang}`）。長さ・件数を検証した結果だけを書く。Upstash Redis はレート制限・認証セッション用に残る。
- カスタムprompt付き・上書き指定（targets）付きの生成は文脈依存のため、共有キャッシュを読まない・書かない。
- 言葉や意味を手で編集したときは、埋め込みを `waitUntil` で作り直す。

### 4択クイズ生成

```mermaid
sequenceDiagram
    autonumber
    participant App as Mobile App
    participant API as API (Hono)
    participant DB as Turso (DB)
    participant Vec as Turso Vector

    Note over App, Vec: 3. クイズ出題フロー

    App->>API: GET /quiz (出題要求)

    Note right of API: ① 正解の決定
    API->>DB: 忘却曲線/スケジュールから正解語彙を選択
    DB-->>API: 正解データ (Target Word)

    Note right of API: ② ダミー選択肢の取得
    API->>Vec: 正解語のVectorで近傍検索 (Limit 10)
    Vec-->>API: 近い単語のIDリスト (Candidate IDs)

    Note right of API: ③ 4択の構築
    API->>DB: Candidate IDsの詳細情報を取得
    DB-->>API: 詳細データ
    API->>API: 正解1 + ダミー3 をランダム構成

    API-->>App: クイズデータ (4択)

    App->>App: ユーザー回答
    App->>API: POST /quiz/answer (結果送信)
    API->>DB: 正誤記録・次回スケジュール更新
```

補足:

- 回答は `POST /quiz/:setId/answer` が `review_log` 記録と `isRemembered`/`isMastered` の更新を同一トランザクションで行う。
- セッション結果は `quiz_session` に表示用スナップショットとして保存され、履歴一覧・再表示に使う。
- 発音音声は `GET /tts` が Google Cloud Text-to-Speech を呼び出し、結果を Workers KV に30日キャッシュする。

### 画像アップロード

```mermaid
sequenceDiagram
    autonumber
    participant App as Mobile App
    participant API as API (Hono)
    participant R2 as Cloudflare R2
    participant DB as Turso (DB)

    Note over App, DB: 4. 画像アップロード

    App->>API: POST /upload/presign (拡張子等)
    API->>R2: 署名付きPUT URL発行要求
    R2-->>API: Signed URL
    API-->>App: Signed URL + Object Key

    Note right of App: モバイルから直接R2へ
    App->>R2: PUT (画像バイナリ)
    R2-->>App: 200 OK

    Note right of App: DB紐付け
    App->>API: PATCH /words/{id} (image_key, meta)
    API->>DB: 画像パスとメタデータを保存
    API-->>App: 更新完了
```
