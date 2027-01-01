# 課金（Polar）

有料プラン（pro）の決済と契約管理は [Polar](https://polar.sh) に任せ、契約状態を `subscription` テーブルに写して上限を判定する。上限の値は `packages/schema` の `PLAN_LIMITS`。

## 有効にする条件

`POLAR_ACCESS_TOKEN` / `POLAR_WEBHOOK_SECRET` / `POLAR_PRO_PRODUCT_ID` の3つが揃うと有効になる。1つでも無ければ課金は無効で、**上限は一切かからない**。

| 変数 | 内容 |
|---|---|
| `POLAR_ACCESS_TOKEN` | Organization Access Token（secret） |
| `POLAR_WEBHOOK_SECRET` | Webhook の署名鍵（secret） |
| `POLAR_PRO_PRODUCT_ID` | pro の商品 ID |
| `POLAR_SERVER` | `sandbox` でテスト環境。未設定は本番 |
| `WEB_ORIGIN` | web のオリジン（例 `https://hudeato.me`）。決済画面からの戻り先。公開環境では省くと `BETTER_AUTH_BASE_URL` のオリジンになる |

本番は GitHub の environment `production` の secret `PRODUCTION_POLAR_ACCESS_TOKEN` / `PRODUCTION_POLAR_WEBHOOK_SECRET` / `PRODUCTION_POLAR_PRO_PRODUCT_ID` に登録する（3つそろえる。一部だけだとデプロイが止まる。[deploy.md](./deploy.md)）。接続先は常に本番の Polar。

有効にする前に、特定商取引法に基づく表記が公開されていること（運営者情報がそろっていること）を確かめる。

## Polar の管理画面で行うこと

テスト環境（sandbox.polar.sh）と本番（polar.sh）は別のアカウントなので、それぞれで行う。

1. **商品を作る**: Products → New。定期課金（月額か年額）、請求間隔は「1」、固定価格を1つ。商品 ID を `POLAR_PRO_PRODUCT_ID` にする。価格はアプリが商品から読むので、コードの変更は要らない（反映まで最大1時間）。値段を変えるときは**商品を作り直さず価格を編集する**（商品 ID が変わると、既存の契約者が次の更新で free になる）。
2. **トークンを作る**: Settings → Developers → New Token。スコープは `products:read` / `checkouts:write` / `customer_sessions:write` / `customers:write`（アカウント削除時の解約に使う）。
3. **Webhook を登録する**: Settings → Webhooks → Add Endpoint。
   - URL: `https://<web のホスト>/api/webhooks/polar`（web の Worker が API に中継する）
   - Format: Raw
   - Secret: 生成された値を `POLAR_WEBHOOK_SECRET` にする
   - Events: `subscription.created` / `subscription.updated` / `subscription.active` / `subscription.canceled` / `subscription.uncanceled` / `subscription.revoked`
4. **支払い失敗の猶予を決める**: サブスクの設定で、`past_due` のまま利用できる期間を選ぶ。アプリは Polar の状態に従い、`past_due` の間は pro のまま扱う。
5. 1ユーザー1契約にするため、複数サブスクの許可はオフのままにする。

## プレビュー環境

GitHub の secret `PREVIEW_POLAR_ACCESS_TOKEN` / `PREVIEW_POLAR_WEBHOOK_SECRET` / `PREVIEW_POLAR_PRO_PRODUCT_ID`（すべて sandbox のもの。任意）。接続先は常に sandbox。

プレビューは Cloudflare Access の内側にあるため、**Polar からの Webhook は届かない**。決済画面までは確認できるが、支払い後もプランは free のまま。状態の反映まで確かめるときは、手元の API をトンネルで公開して sandbox の Webhook 先にする。

## 状態の扱い

| Polar の状態 | プラン |
|---|---|
| `active` / `trialing` / `past_due` | pro |
| 解約予約（`cancel_at_period_end`） | 期間の終わりまで pro |
| `canceled`（終了） | 終了時刻を過ぎたら free（即時の打ち切りはその場で free） |
| `unpaid` / `incomplete` / `incomplete_expired` | free |

- Webhook は順不同・重複して届くため、サブスクの更新時刻が古い通知は反映しない。
- 契約状態は Redis に60秒キャッシュし、Webhook で消す。
- AI補完の回数は UTC の暦月で数える。キャッシュで返せた補完は数えない。
- 生成を呼ぶ直前に1回分を確保し、失敗した分は返す。上限でも言葉の登録は成功し、補完だけを行わない（`/complete` は JSON なら 402、SSE なら `limit` 付きの `error`）。
- Webhook を取りこぼした場合は、管理画面の Webhooks の配信履歴から再送する。
