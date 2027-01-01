// Web 版の URL。規約のページや、メールから開く再設定の画面の行き先に使う。
const DEFAULT_WEB_URL = 'https://hudeato.me'

const override = process.env.EXPO_PUBLIC_WEB_URL?.trim().replace(/\/+$/, '')

export const webBaseUrl = override || DEFAULT_WEB_URL
