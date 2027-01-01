/**
 * 「|」で区切った文節ごとに折り返す。
 * 日本語の見出しが「覚え/る。」のように 1 文字だけ次の行へ落ちるのを防ぐ（Safari でも効くよう inline-block で組む）。
 */
export function Phrases({ text }: { text: string }) {
  return (
    <>
      {text.split('|').map((phrase, index) => (
        <span key={index} className="inline-block">
          {phrase}
        </span>
      ))}
    </>
  )
}
