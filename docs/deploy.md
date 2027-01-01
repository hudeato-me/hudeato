# 本番デプロイの手順

上から順に進めれば公開できる。定義は `infra/production.run.ts`（中身は `infra/src/production-stack.ts`）、反映は GitHub の workflow **Deploy (production)**。`wrangler deploy` は本番には使わない（`apps/api/wrangler.toml` は手元の開発用）。

## 0. 全体像

| 資源 | 名前 | 消えない設定 |
| --- | --- | --- |
| Web Worker（TanStack Start） | `hudeato-production-web`（公開するホスト名を付ける） | |
| API Worker（公開 URL なし。Web が `/api/*` と `/health` を中継） | `hudeato-production-api` | |
| Turso の group と DB | `hudeato-production-db` | Turso の削除保護 + protect |
| R2（写真） | `hudeato-production-images` | protect |
| Workers KV（AI 出力と音声のキャッシュ） | `hudeato-production-meaning-cache` | protect |
| Queue / デッドレター（14日保持） | `hudeato-production-word-completion` / `…-dlq` | protect |
| Upstash Redis（レート制限・ログインのセッション） | 手で作る | |

- **protect** は Alchemy の設定で、削除や作り直しを含む反映は、何も変えないうちに失敗する。本当に消すときは定義から protect を外して反映してから行う。
- 同じ名前の資源がすでにあると、デプロイは失敗する（勝手に引き継がない）。
- cron は無い。定期実行する処理が無いため。

## 1. 公開前に決めること

- [ ] **ホスト名**。コードの既定は `hudeato.me` だが、これは推定。使うドメインを決める。`hudeato.me` 以外にするときは `apps/web/public/robots.txt` の Sitemap 行も直す
- [ ] **運営者情報**（利用規約・プライバシーポリシー・特定商取引法の表記に出る）。事業者名、責任者、住所、電話、問い合わせ先、制定日、返金の方針。空の項目があるページは公開されない
- [ ] **規約類の文面**（`apps/web/src/components/legal/`）。実装から起こした下書きなので、運営者が確かめ、必要なら専門家に見てもらう
- [ ] **有料プランを出すか**。出すなら価格。特定商取引法の表記が出る状態（運営者情報が全部そろった状態）にしてから有効にする
- [ ] **再設定メールの差出人**（例 `noreply@<ドメイン>`）

パスキーはホスト名に結びつく。後からドメインを変えると、登録済みのパスキーは使えなくなる。

## 2. アカウントと土台

1. **Cloudflare**
   - 公開するドメインのゾーンをアカウントに追加し、有効（Active）にする。そのホスト名に既存の DNS レコードがあると、Worker のドメインを付けられないので消しておく
   - Workers の有料プランにする（利用者へのメール送信や、Workers AI・Queues の量の上限に余裕を持たせるため。必要な条件は Cloudflare の料金ページで確かめる）
   - API トークンを作る。プレビューで使っているトークンと同じ権限に、公開するゾーンの DNS と Workers のドメイン・ルートの編集を加える。足りないと plan か deploy が権限エラーで止まる
   - アカウント ID を控える
2. **Turso**: 組織名（slug）を控え、組織の API トークンを発行する（`turso auth api-tokens mint hudeato-production`）。プレビュー用の group だけに絞ったトークンは使えない（group と DB を作るため）
3. **Upstash**: Redis のデータベースを作る（東京に近いリージョン）。REST の URL とトークンを控える。本番専用にする（プレビューと共有しない）

## 3. 外部サービス（使うものだけ）

どれも後から足せる。値が無い間、その機能は画面に出ないか使えないだけで、ほかは動く。

### Google ログイン

Google Cloud コンソール → APIs & Services → Credentials → OAuth client ID（Web application）。

- 承認済みの JavaScript 生成元: `https://<ホスト>`
- 承認済みのリダイレクト URI: `https://<ホスト>/api/auth/callback/google`
- OAuth 同意画面は「本番環境」にする。アプリのドメイン、プライバシーポリシー（`https://<ホスト>/privacy`）、利用規約（`https://<ホスト>/terms`）を登録する

クライアント ID とシークレットは **2つそろえて** 設定する（片方だけだとデプロイが止まる）。

### パスワード再設定のメール

Cloudflare ダッシュボードの Email Service（Email Sending）で送信ドメインを登録し、表示される DNS レコード（SPF / DKIM など）を有効にする。差出人アドレスを `PRODUCTION_EMAIL_FROM` にすると、API に `send_email` バインディング `EMAIL` が付き、ログイン画面に「パスワードを忘れた」が出る。

### 発音の読み上げ（Google Cloud TTS）

Google Cloud で Cloud Text-to-Speech API を有効にし（請求先の設定が要る）、API キーを作って **使える API をこの API だけに制限** する。予算アラートも設定しておく。

### 意味の生成（任意）

何も設定しなければ Workers AI で生成する。`PRODUCTION_ANTHROPIC_API_KEY` を入れると Claude API に切り替わる（モデルは `PRODUCTION_ANTHROPIC_COMPLETION_MODEL`、空なら既定）。埋め込みは常に Workers AI。

### 決済（Polar）

手順は [billing.md](./billing.md)。本番（polar.sh）で次を行う。

- 商品（定期課金・固定価格）を作り、商品 ID を控える
- Organization Access Token を作る。権限は `products:read` / `checkouts:write` / `customer_sessions:write` / `customers:write`
- Webhook を `https://<ホスト>/api/webhooks/polar`（Format: Raw）に登録し、`subscription.created` / `updated` / `active` / `canceled` / `uncanceled` / `revoked` を選ぶ。署名鍵を控える

トークン・署名鍵・商品 ID は **3つそろえて** 設定する。有効にすると無料プランの上限がかかる。

## 4. GitHub の environment と値

Settings → Environments で `production` を作り、**Required reviewers を設定してから** 値を入れる（先に workflow を動かすと、承認なしの environment が自動で作られる）。Deployment branches は `main` に絞る。Required reviewers が使えるかはリポジトリの公開状態と GitHub のプランによる。使えないときは、誰が実行してよいかをチームで決める（workflow 側でも main とメンテナーに絞っている）。

### Secrets

| 名前 | 必須 | 入手場所・作り方 |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | ○ | 2-1 |
| `TURSO_API_TOKEN` | ○ | 2-2 |
| `PRODUCTION_BETTER_AUTH_SECRET` | ○ | `openssl rand -base64 32`（32文字以上）。変えると全員がログインし直しになる |
| `PRODUCTION_UPSTASH_REDIS_REST_URL` | ○ | Upstash のコンソール（REST API） |
| `PRODUCTION_UPSTASH_REDIS_REST_TOKEN` | ○ | 同上 |
| `PRODUCTION_GOOGLE_CLIENT_ID` | | 3「Google ログイン」 |
| `PRODUCTION_GOOGLE_CLIENT_SECRET` | | 同上 |
| `PRODUCTION_GOOGLE_TTS_API_KEY` | | 3「発音の読み上げ」 |
| `PRODUCTION_ANTHROPIC_API_KEY` | | Claude の Console |
| `PRODUCTION_POLAR_ACCESS_TOKEN` | | 3「決済」 |
| `PRODUCTION_POLAR_WEBHOOK_SECRET` | | 同上 |
| `PRODUCTION_POLAR_PRO_PRODUCT_ID` | | 同上 |
| `PRODUCTION_HEALTH_CHECK_TOKEN` | | `openssl rand -hex 32`。`/health/ready` を読む監視に渡す合い言葉 |

### Variables

| 名前 | 必須 | 内容 |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | ○ | 2-1 |
| `TURSO_ORGANIZATION` | ○ | 2-2 |
| `PRODUCTION_WEB_HOSTNAME` | ○ | ホスト名だけ（`https://` を付けない） |
| `PRODUCTION_TURSO_LOCATION` | | 空なら `aws-ap-northeast-1`（東京）。DB を作った後は変えない |
| `PRODUCTION_EMAIL_FROM` | | 再設定メールの差出人 |
| `PRODUCTION_ANTHROPIC_COMPLETION_MODEL` | | 空なら既定のモデル |
| `PRODUCTION_EXTENSION_IDS` | | 許可する拡張機能の ID（カンマ区切り。6 の後で入れる） |
| `VITE_OPERATOR_NAME` | | 事業者名（個人なら氏名） |
| `VITE_OPERATOR_REPRESENTATIVE` | | 運営統括責任者 |
| `VITE_OPERATOR_ADDRESS` | | 住所 |
| `VITE_OPERATOR_PHONE` | | 電話番号 |
| `VITE_OPERATOR_EMAIL` | | 問い合わせ先 |
| `VITE_OPERATOR_EFFECTIVE_DATE` | | 規約の制定日（例 `2027年1月1日`） |
| `VITE_OPERATOR_REFUND_POLICY` | | 返金の扱い |
| `VITE_EXTENSION_STORE_URL` | | 拡張機能のストアのページ（空なら案内を出さない） |
| `VITE_APP_STORE_URL` / `VITE_PLAY_STORE_URL` | | アプリのストアのページ（ストア提出は見送り中） |

`VITE_` の値は公開ページに埋め込まれる。秘密を入れない。利用規約は `NAME`・`EMAIL`・`EFFECTIVE_DATE`、プライバシーポリシーはそれに `ADDRESS`、特定商取引法の表記はさらに `REPRESENTATIVE`・`PHONE`・`REFUND_POLICY` がそろうと公開される。

## 5. デプロイ

Actions → **Deploy (production)** → Run workflow（branch は `main`）。

1. `mode: plan` で実行し、ログの変更内容を読む。何も変わらない
2. 問題なければ `mode: deploy` で実行する。順に、マイグレーション（DB の作成と適用）→ API と Queue のコンシューマ → Web。最後に `https://<ホスト>/health` を確かめる

- push や merge では動かない
- マイグレーションは API より先に当たるので、**反映中は古い API が新しいスキーマを読む**。列の追加のように、古いコードが動き続ける変更にする。列の削除や改名は2回に分ける
- 途中で失敗したら、原因を直してもう一度実行する（反映済みの資源は変わらない）
- Alchemy の状態は Cloudflare の state store（`alchemy-state-store` Worker）に置かれる。状態を失ったときは、同じ名前の資源を `--adopt` で引き継ぐ（人が内容を確かめてから手元で実行する）

手元で定義だけ確かめるには `pnpm --filter infra test`（何も作らない）。

## 6. 公開した後にすること

### 確認

[qa.md](./qa.md) の表を本番で確かめる。最低限は次のとおり。

- [ ] `https://<ホスト>/health` が `{"status":"ok"}`
- [ ] （合い言葉を入れたとき）`curl -H "Authorization: Bearer <合い言葉>" https://<ホスト>/health/ready` が `database` と `redis` の `ok` を返す
- [ ] 登録 → セット作成 → 言葉を1つ集める → 意味が書かれる
- [ ] 写真を付けて集められる（R2）
- [ ] `/terms` `/privacy` `/commerce` が出る（運営者情報を入れたとき）

### ブラウザ拡張（ストアへの提出は今回の範囲外）

1. `HUDEATO_WEB_ORIGIN=https://<ホスト> pnpm --filter extension package` で `apps/extension/release/` の zip を作る
2. Chrome ウェブストアと Edge Add-ons に提出する。権限の理由は `apps/extension/README.md`、プライバシーポリシーの URL は `https://<ホスト>/privacy`
3. ストアが割り当てた ID（Chrome と Edge は別）を `PRODUCTION_EXTENSION_IDS` に入れる。入れないと、拡張機能から集められない
4. ストアのページの URL を `VITE_EXTENSION_STORE_URL` に入れる
5. Deploy (production) をもう一度実行する

### モバイルアプリ（ストアへの提出は今回の範囲外）

ビルドするときは `EXPO_PUBLIC_API_URL` と `EXPO_PUBLIC_WEB_URL` を `https://<ホスト>` にする。

## 7. 監視と通知

- **生存確認**: 外部の監視サービスで `https://<ホスト>/health` を見る。DB と Redis まで見るなら `/health/ready` に `Authorization: Bearer <合い言葉>` を付け、200 以外で通知する
- **エラー**: Cloudflare ダッシュボード → Workers & Pages → `hudeato-production-api` → Logs。1件が1つのオブジェクトで、`event` で絞る

  | `event` | 意味 |
  | --- | --- |
  | `request.failed` | 500 を返した。応答の `X-Request-Id` と `requestId` で突き合わせる |
  | `auth.error_response` | ログインまわりで 500 を返した |
  | `queue.completion.gave_up` | 補完を再試行しきれず、言葉が「失敗」になった |
  | `queue.completion.record_failed` | 失敗の記録もできなかった。続くとデッドレターに移る |
  | `health.check_failed` | DB か Redis に届かない |
  | `redis.rate_limit_failed` | レート制限の Redis に届かない |
  | `billing.webhook_rejected` / `billing.webhook_unreadable` | 決済の通知を反映できない |
  | `email.reset_password_failed` | 再設定メールを送れない |

  ログには利用者の言葉を残さないため、呼び出しログ（URL が載る）は切っている。件数とエラー率は Workers の Metrics で見る
- **デッドレター**: Cloudflare ダッシュボード → Queues → `…-dlq` の件数を定期的に見る（14日で消える）
- **使用量**: Cloudflare（Billing の使用量通知）、Turso、Upstash、Google Cloud（予算アラート）、Polar、Claude（使うなら）の上限と通知を設定する

## 8. 戻し方

- **コード**: Cloudflare ダッシュボード → Worker → Deployments で前の版に戻す（API と Web の両方）。次のデプロイで `main` の内容に上書きされるので、原因のコミットは `main` で取り消す
- **DB**: マイグレーションに巻き戻しは無い。壊れたデータを戻すときは Turso の Point-in-Time Recovery で時点を指定して別名の DB を作り（`turso db create <新しい名前> --from-db hudeato-production-db --timestamp <RFC3339>`。保持期間はプランによる）、中身を確かめてから切り替え方を決める（定義は DB の名前を固定しているので、人の判断が要る）
- **写真**: R2 で消したオブジェクトは戻せない
- **決済**: Polar の Webhooks の配信履歴から再送できる
