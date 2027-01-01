/** 見出し語の1字の幅（字の大きさに対する割合）。少し広めに見る */
const GLYPH_WIDTH = 0.62

/**
 * 英単語が行の途中で切れないよう、1行に収まらない長さなら字を小さくする。
 * 幅は、いちばん近い @container（幅が中身に左右されない要素）で測る。
 * 大きさの上限は、外側で指定した字の大きさ
 */
export function FitWord({ text }: { text: string }) {
  const longest = Math.max(0, ...(text.match(/[A-Za-z0-9'’]+/g) ?? []).map((run) => run.length))
  // 短い言葉はどの画面でも収まる
  if (longest <= 8) return text
  return (
    <span style={{ fontSize: `min(1em, max(1rem, ${(100 / (longest * GLYPH_WIDTH)).toFixed(2)}cqi))` }}>
      {text}
    </span>
  )
}
