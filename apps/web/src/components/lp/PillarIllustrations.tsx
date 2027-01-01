import { DOODLE as C, Doodle, Ink, Label, Paint, Sparkle, Wobble, circle, roundedRect } from './doodle'

const VIEWBOX = '0 0 280 200'
const SVG_CLASS = 'h-full w-full'

/** 入力は言葉ひとつ。残りの欄は AI が埋める */
export function OneWordIllustration() {
  const fields = [
    { label: '意味', color: C.yellow },
    { label: '品詞', color: C.sky },
    { label: '例文', color: C.mint },
    { label: '類語', color: C.lilac },
    { label: '語源', color: C.pinkSoft },
    { label: '発音', color: C.peach },
  ]
  const chips = fields.map((field, index) => ({
    ...field,
    x: 156 + (index % 2) * 62,
    y: 36 + Math.floor(index / 2) * 46,
    delay: 1.1 + index * 0.12,
  }))
  return (
    <Doodle viewBox={VIEWBOX} label="言葉をひとつ書くと、意味・品詞・例文・類語・語源・発音がAIで埋まるイラスト" className={SVG_CLASS}>
      <Wobble>
        <Paint d={roundedRect(18, 85, 100, 42, 21)} color={C.ink} opacity={0.08} />
        <Paint d={roundedRect(14, 80, 100, 42, 21)} color={C.paper} />
        <Ink d={roundedRect(14, 80, 100, 42, 21)} />
        <Ink d="M120 101 q6 -8 12 0 t12 0" color={C.pink} delay={0.6} width={3} />
        <Ink d="M139 94 L146 101 L138 107" color={C.pink} delay={0.85} width={3} />
        {chips.map((chip) => {
          const shape = roundedRect(chip.x, chip.y, 56, 32, 16)
          return (
            <g key={chip.label}>
              <Paint d={shape} color={chip.color} delay={chip.delay} />
              <Ink d={shape} delay={chip.delay} width={2.2} />
            </g>
          )
        })}
      </Wobble>
      <Label x={64} y={106.5} size={16} delay={0.2}>
        木漏れ日
      </Label>
      {chips.map((chip) => (
        <Label key={chip.label} x={chip.x + 28} y={chip.y + 20.5} size={12} delay={chip.delay + 0.1}>
          {chip.label}
        </Label>
      ))}
      <Sparkle x={132} y={72} size={9} color={C.yellow} delay={0.9} />
      <Sparkle x={40} y={56} size={7} color={C.pink} delay={1} twinkleDelay={0.7} />
      <Sparkle x={70} y={152} size={6} color={C.sky} delay={1.1} twinkleDelay={1.3} />
    </Doodle>
  )
}

/** 忘れかけたころに、また出題される */
export function ForgettingCurveIllustration() {
  // 復習のたびに記憶がもどり、忘れるまでの間隔がゆっくり延びていく
  const curves = [
    'M34 44 C48 92 62 116 82 124',
    'M82 48 C104 84 124 104 146 110',
    'M146 50 C176 74 204 88 226 92',
    'M226 52 C240 58 252 62 262 64',
  ]
  const reviews = [
    { x: 82, top: 48, bottom: 124 },
    { x: 146, top: 50, bottom: 110 },
    { x: 226, top: 52, bottom: 92 },
  ]
  return (
    <Doodle viewBox={VIEWBOX} label="復習のたびに記憶が戻り、忘れるまでの間隔が延びていく忘却曲線のイラスト" className={SVG_CLASS}>
      <Wobble>
        <Ink d="M28 26 V172 H266" width={2.5} />
        {reviews.map((review, index) => (
          <Paint
            key={review.x}
            d={`M${review.x} ${review.bottom} V${review.top + 8}`}
            stroke={C.pink}
            dash="2 6"
            width={2.5}
            delay={0.75 + index * 0.45}
          />
        ))}
        {curves.map((curve, index) => (
          <Ink key={curve} d={curve} delay={0.3 + index * 0.45} width={3} />
        ))}
        {reviews.map((review, index) => (
          <g key={review.x} className="doodle-float" style={{ animationDelay: `${index * 0.4}s` }}>
            <Paint d={circle(review.x, review.top, 7)} color={C.pink} delay={0.8 + index * 0.45} />
            <Ink d={circle(review.x, review.top, 7)} delay={0.8 + index * 0.45} width={2.2} />
          </g>
        ))}
        <Paint d={roundedRect(178, 8, 88, 26, 13)} color={C.paper} delay={2.1} />
        <Ink d="M218 34 H252 Q266 34 266 21 Q266 8 252 8 H192 Q178 8 178 21 Q178 34 192 34 H210 L214 42 Z" delay={2.1} width={2.2} />
      </Wobble>
      <Label x={222} y={25} size={10.5} delay={2.35}>
        また会えたね
      </Label>
      <Label x={36} y={20} size={9} weight={500} color={C.muted} anchor="start">
        きおく
      </Label>
      <Label x={266} y={190} size={9} weight={500} color={C.muted} anchor="end">
        じかん
      </Label>
    </Doodle>
  )
}

/** 意味の近い言葉が選択肢に並ぶ */
export function NeighborWordsIllustration() {
  const center = { x: 140, y: 100 }
  const neighbors = [
    { x: 104, y: 56, text: 'あわい' },
    { x: 188, y: 68, text: 'もろい' },
    { x: 122, y: 152, text: 'かりそめ' },
  ]
  const strangers = [
    { x: 38, y: 34, text: 'ラーメン' },
    { x: 246, y: 30, text: 'ねむい' },
    { x: 36, y: 176, text: '冷蔵庫' },
    { x: 246, y: 172, text: 'にぎやか' },
  ]
  return (
    <Doodle viewBox={VIEWBOX} label="「はかない」のまわりに意味の近い言葉が集まっているイラスト" className={SVG_CLASS}>
      <Wobble>
        <Paint d={circle(center.x, center.y, 66)} color="#fff0f4" delay={0} />
        <Paint d={circle(center.x, center.y, 66)} stroke={C.pink} dash="2 7" width={2.5} delay={0} />
        {neighbors.map((word, index) => (
          <Ink
            key={word.text}
            d={`M${center.x} ${center.y} L${word.x} ${word.y}`}
            color={C.muted}
            width={2}
            delay={0.5 + index * 0.15}
          />
        ))}
        <Paint d={roundedRect(98, 86, 84, 28, 14)} color={C.pink} delay={0.2} />
        <Ink d={roundedRect(98, 86, 84, 28, 14)} delay={0.2} />
        {neighbors.map((word, index) => {
          const shape = roundedRect(word.x - 30, word.y - 13, 60, 26, 13)
          return (
            <g key={word.text}>
              <Paint d={shape} color={C.paper} delay={0.8 + index * 0.15} />
              <Ink d={shape} delay={0.8 + index * 0.15} width={2.2} />
            </g>
          )
        })}
        {strangers.map((word, index) => (
          <Paint
            key={word.text}
            d={roundedRect(word.x - 30, word.y - 12, 60, 24, 12)}
            stroke={C.ghost}
            dash="2 5"
            width={2}
            delay={1.3 + index * 0.08}
          />
        ))}
      </Wobble>
      <Label x={center.x} y={104.5} size={12} color={C.paper} delay={0.35}>
        はかない
      </Label>
      {neighbors.map((word, index) => (
        <Label key={word.text} x={word.x} y={word.y + 4} size={10.5} delay={0.95 + index * 0.15}>
          {word.text}
        </Label>
      ))}
      {strangers.map((word, index) => (
        <Label key={word.text} x={word.x} y={word.y + 3.5} size={9.5} weight={500} color={C.muted} delay={1.4 + index * 0.08}>
          {word.text}
        </Label>
      ))}
      <Sparkle x={196} y={112} size={8} color={C.yellow} delay={1.2} />
    </Doodle>
  )
}
