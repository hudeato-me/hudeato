// 公開ページで使う、運営者にしか分からない値。
//
// 【公開前に運営者の確認が必要】
// ここが空の間は、利用規約・プライバシーポリシー・特定商取引法に基づく表記と、そのリンクを出さない。
// 規約類の文面（components/legal/）は実装から起こした下書きなので、事業の実態に合うか運営者が確かめ、
// 必要に応じて専門家に見てもらってから値を入れること。
//
// 値はここに直接書いてもよいし、住所や電話番号をリポジトリに載せたくなければ
// ビルド時の環境変数（VITE_...）で渡してもよい。

const env = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** 公開している Web のオリジン（OGP や canonical に使う）。本番のデプロイは実際のドメインを渡す */
export const SITE_URL = env(import.meta.env.VITE_SITE_URL) || 'https://hudeato.me'

export const OPERATOR = {
  /** 事業者名（個人なら氏名） */
  name: env(import.meta.env.VITE_OPERATOR_NAME),
  /** 運営統括責任者の氏名 */
  representative: env(import.meta.env.VITE_OPERATOR_REPRESENTATIVE),
  address: env(import.meta.env.VITE_OPERATOR_ADDRESS),
  phone: env(import.meta.env.VITE_OPERATOR_PHONE),
  /** 問い合わせ先のメールアドレス */
  email: env(import.meta.env.VITE_OPERATOR_EMAIL),
  /** 規約とポリシーの制定日（例: 2027年1月1日） */
  effectiveDate: env(import.meta.env.VITE_OPERATOR_EFFECTIVE_DATE),
  /** 返金の扱い。特定商取引法の表記に載せる（方針は運営者が決める） */
  refundPolicy: env(import.meta.env.VITE_OPERATOR_REFUND_POLICY),
}

/** ストアの掲載先。空のものは案内ごと出さない */
export const STORE_LINKS = {
  /** ブラウザ拡張機能（Chrome ウェブストアなど） */
  extension: env(import.meta.env.VITE_EXTENSION_STORE_URL),
  appStore: env(import.meta.env.VITE_APP_STORE_URL),
  playStore: env(import.meta.env.VITE_PLAY_STORE_URL),
}

const filled = (...values: string[]) => values.every((value) => value !== '')

const hasTerms = filled(OPERATOR.name, OPERATOR.email, OPERATOR.effectiveDate)
// 個人情報保護法では事業者の住所も公表の対象
const hasPrivacy = hasTerms && filled(OPERATOR.address)

/** 載せる事実がそろっているページだけを公開する */
export const LEGAL_PAGES = {
  terms: hasTerms,
  privacy: hasPrivacy,
  commerce:
    hasPrivacy &&
    filled(OPERATOR.representative, OPERATOR.phone, OPERATOR.refundPolicy),
}
