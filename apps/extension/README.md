# hudeato ブラウザ拡張

ページで出会った言葉を、その場で集める Chrome / Edge 拡張機能（Manifest V3）。

## できること

| 操作 | 内容 |
| --- | --- |
| 選んで右クリック →「〜」を集める | 権限を足さずに使える基本の入口 |
| 選んで `Alt+Shift+H` | 何も選んでいなければ、書いて集めるポップアップが開く。キーは `chrome://extensions/shortcuts` で変えられる |
| 選んだそばの「集める」 | 最初は切。ポップアップか設定で入れると、全サイトの許可を求める。サイトごとに消せる |
| ツールバーのアイコン | 書いて集める、最近集めた言葉、集める先のセット |

集めた言葉は、ページの上の小さな紙片に意味が書かれていくのが見える。取り消し、セットの移し替え、web で開く、ができる。もう集めた言葉は二重に登録せず、意味を見せる。

出典の欄には「選んだ言葉を含む一文」、ページ名、URL が入る。URL からは追跡用の値とトークンらしい値を落とす。パスワード欄の選択は読まない。

## 導入（開発中の読み込み）

```bash
pnpm install
pnpm --filter extension build
```

1. `chrome://extensions`（Edge は `edge://extensions`）を開き、「デベロッパー モード」を入れる
2. 「パッケージ化されていない拡張機能を読み込む」で `apps/extension/dist` を選ぶ
3. web の hudeato にログインする（拡張機能は web と同じ Cookie を使う。専用のログインは無い）

`pnpm --filter extension dev` は変更を見張って作り直す（拡張機能の再読み込みは手で行う）。

### ローカル環境につなぐ

```bash
pnpm --filter api dev:local          # 別の端末で
pnpm --filter web dev                # 別の端末で
HUDEATO_WEB_ORIGIN=http://localhost:3000 \
HUDEATO_API_ORIGIN=http://localhost:8787 \
pnpm --filter extension build
```

## ビルド時の指定

| 環境変数 | 既定 | 内容 |
| --- | --- | --- |
| `HUDEATO_WEB_ORIGIN` | `https://hudeato.me` | ログインや「web で開く」の行き先 |
| `HUDEATO_API_ORIGIN` | web と同じ | `/api/v1` の呼び出し先 |
| `HUDEATO_OUT_DIR` | `dist` | 出力先 |

`localhost` 以外は https だけを受け付ける。次の2つは画面の検証専用で、提出用の zip には効かない。

| 環境変数 | 内容 |
| --- | --- |
| `HUDEATO_OPEN_SHADOW=1` | 紙片の shadow root を開いて、自動操作から中を触れるようにする |
| `HUDEATO_GRANT_ALL_SITES=1` | 全サイトの許可を最初から与え、許可の確認画面を省く |

## ストアへの提出

```bash
pnpm --filter extension package   # release/hudeato-extension-<version>.zip
```

版は `package.json` の `version`。

公開の API は、許可した拡張機能からの書き込みだけを受け付ける。**ストアが割り当てた拡張機能の ID（Chrome と Edge は別）を、API の `EXTENSION_IDS`（カンマ区切り）に設定する**。未設定のままだと、集めるときに「この拡張機能は、まだサーバーに許可されていません」と出る。

## 権限と理由

| 権限 | 理由 |
| --- | --- |
| `activeTab` | 右クリックや近道キーで頼まれたタブだけを読み、紙片を出す |
| `scripting` | そのタブに紙片の描画を差し込む。選択時ボタンを入れたときは、その登録にも使う |
| `contextMenus` | 右クリックの「集める」 |
| `storage` | 設定と、集めている途中の記録（service worker が止まっても続けるため） |
| `host_permissions`（hudeato のみ） | web のログインのまま API を呼ぶ |
| `optional_host_permissions`（全サイト） | 選択時ボタンを出すときだけ、利用者に求める |

選択時ボタンを切ると、ページへの差し込みの登録を外すので、以後ページは読まない。ただし許可そのものは返さない。Chromium は `permissions.remove` で全サイトの許可を返すと、範囲が重なる hudeato への必須の許可まで外してしまい、API を呼べなくなるため。

外部から取得したコードは実行しない。ページや API から来た文字列は `innerHTML` に入れない。解析や追跡はしない。送る先は hudeato の API だけで、送るのは選んだ言葉と上記の出典だけ。ポップアップは登録済みかを確かめるため、ページで選んでいる言葉や打った言葉を、集める前にも送る（言葉だけ）。

## 仕組み

```
content script（紙片） ── port ──▶ service worker ──▶ /api/v1（SSE）
popup                 ──┘              └─ storage.session に途中の記録
```

- 通信はすべて service worker が行う。紙片は状態を受け取って描くだけ。
- 生成の途中で service worker が止まっても、登録は API 側で完走する。紙片がつなぎ直すと、記録から復元して書き終わりを読み直す。
- 未ログインのときは web のログインを開き、終わったら元のタブに戻って続きから集める。

## 確認

```bash
pnpm --filter extension typecheck
pnpm --filter extension lint
pnpm --filter extension test
```

## 対応していないもの

- Firefox。API の書き込み許可が `chrome-extension://` のオリジンだけなので、`moz-extension://` を足すまで使えない。
- `chrome://` のページや拡張機能ストアなど、ブラウザが差し込みを禁じるページでは、紙片の代わりにポップアップを使う。
