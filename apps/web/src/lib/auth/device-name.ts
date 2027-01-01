// ログイン中の端末やパスキーを見分けるための、短い呼び名

const SYSTEMS: Array<[RegExp, string]> = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/CrOS/, 'ChromeOS'],
  [/Mac OS X|Macintosh/, 'Mac'],
  [/Windows/, 'Windows'],
  [/Linux/, 'Linux'],
]

// Edge と Opera は Chrome を、Chrome は Safari を名乗るので、この順で調べる
const BROWSERS: Array<[RegExp, string]> = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
]

const find = (table: Array<[RegExp, string]>, value: string) =>
  table.find(([pattern]) => pattern.test(value))?.[1]

export function describeDevice(userAgent: string | null | undefined): string {
  if (!userAgent) return '不明な端末'
  // モバイルアプリの通信は、ブラウザを名乗らない
  if (/CFNetwork|Darwin/.test(userAgent) && !/Safari/.test(userAgent)) return 'hudeato アプリ（iOS）'
  if (/okhttp/i.test(userAgent)) return 'hudeato アプリ（Android）'
  const names = [find(BROWSERS, userAgent), find(SYSTEMS, userAgent)].filter(Boolean)
  return names.length > 0 ? names.join('・') : '不明な端末'
}
