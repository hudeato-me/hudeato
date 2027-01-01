// Web 書体の読み込み。描画を止めないよう、スタイルシートは JavaScript から差し込む。
// LP とアプリで使う書体が違うので、開いているページに要るものだけを読む。

const google = (query: string) => `https://fonts.googleapis.com/css2?${query}&display=swap`
/** 決まった文字だけを1つの小さなファイルで受け取る */
const subset = (family: string, text: string) =>
  google(`family=${family}&text=${encodeURIComponent([...new Set(text)].sort().join(''))}`)

const INTER = google('family=Inter:wght@400;500;600;700')
const WORD = google('family=Klee+One')
const WORDMARK = subset('Comfortaa:wght@400;700', 'hudeato.me')

// LP の丸ゴシック（見出し・紹介文・付箋・挿絵）で使う字。本文は端末の書体を使う。
// 文言を足したらここにも足す（足し忘れは e2e/tests/lp.spec.ts が見つける）
export const LP_DISPLAY_TEXT = [
  // 見出し
  '出会った言葉を、記憶ごと集めよう。ためしに集めてみる選ぶだけで、集まる。',
  '集めて、ながめて、覚える。言葉ひとつで、ぜんぶ埋まる出会った場所と、写真ごと',
  'テンポよく、4択クイズスワイプでめくる単語帳発音も、ワンタップで集めたいものごとに、本棚を',
  'がんばらなくても、続いていく。入力は、言葉ひとつ。忘れかけたころに、また会える。',
  '似ている言葉で、ちゃんと迷う。読んでいて、気になったらどの Web ページでもスマートフォンでも',
  '無料でも、たっぷり。集めた言葉たちがあなたの「ふであと」になる',
  // 紹介文
  'hudeato(ふであと)は、日常で出会った「言葉」を集めるためのシンプルな言葉収集アプリです。',
  '単語の意味を暗記するだけではありません。その言葉に出会った場所、その時の写真、空気感。',
  '「記憶」ごと保存することで、あなたの言葉たちを色鮮やかに残します。',
  'あなたはただ、琴線に触れた言葉を入力するだけ。あとのことは、AIが静かに補完します。',
  // 挿絵の中の文字
  '木漏れ日意味品詞例文類義語源発音また会えたねきおくじかんまだ知ってる編集',
  'あわいもろいかりそめラーメンねむい冷蔵庫にぎやかはかないこもれびえいえんのあいまいなささやかな',
  '英単語漢字フランス語趣味',
  // 試せる言葉の付箋
  '黄昏逢魔が時',
].join('')

const LP_DISPLAY = subset('Zen+Maru+Gothic:wght@500;700', LP_DISPLAY_TEXT)
const LP_BRAND = subset(
  'Comfortaa:wght@400;700',
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.&/ːɜ',
)

export const LP_FONTS = [INTER, WORD, LP_BRAND, LP_DISPLAY]
export const APP_FONTS = [
  INTER,
  WORD,
  WORDMARK,
  google('family=Noto+Sans+JP:wght@400;500&family=Yuji+Syuku'),
]

export const fontsFor = (pathname: string) => (pathname === '/' ? LP_FONTS : APP_FONTS)

/** head に置いて、本文の描画と並んで書体を取りに行かせる */
export const fontLoaderScript = `(function(){(location.pathname==='/'?${JSON.stringify(
  LP_FONTS,
)}:${JSON.stringify(
  APP_FONTS,
)}).forEach(function(h){var l=document.createElement('link');l.rel='stylesheet';l.href=h;document.head.appendChild(l)})})()`

/** 画面を移ったあとで要る書体を足す（読み込み済みのものは足さない） */
export function loadFonts(pathname: string) {
  const loaded = new Set(
    Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'), (link) => link.getAttribute('href')),
  )
  for (const href of fontsFor(pathname)) {
    if (loaded.has(href)) continue
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    document.head.append(link)
  }
}
