import { DOODLE as C, Doodle, Ink, Paint, Sparkle, Wobble, circle, ellipse, roundedRect } from './doodle'

const HANDLE = '#f7dcb0'
const BRISTLE = '#fff6e6'

// 筆が描いた「くるん」。左から走って、ひと回りして、筆の穂先まで届く
const SWIRL = 'M14 112 C40 121 70 117 88 97 C104 79 101 50 80 50 C59 50 58 83 85 96 C107 107 131 110 150 106'
const SWIRL_DURATION = 1.2

/**
 * ヒーローの主役。ピンクのインクで「くるん」と描いたところに、ふでのマスコットがちょこんと立つ。
 * 線が描き終わるころにマスコットが弾んで現れる。
 */
export function HeroSwirl({ className }: { className?: string }) {
  return (
    <Doodle viewBox="0 0 240 150" label="筆のキャラクターがピンクのインクでくるんと線を描いたイラスト" className={className}>
      <Wobble>
        <Ink d={SWIRL} color={C.pink} width={6.5} delay={0.2} duration={SWIRL_DURATION} />
        <Paint d={circle(30, 98, 2.6)} color={C.pink} delay={1.2} />
        <Paint d={circle(22, 128, 1.8)} color={C.pink} delay={1.3} />
      </Wobble>
      <Sparkle x={116} y={38} size={8} color={C.yellow} delay={1.5} />
      <Sparkle x={52} y={60} size={5} color={C.sky} delay={1.6} twinkleDelay={0.9} />
      {/* 穂先が線の終わり (150, 106) に触れるように置く */}
      <g transform="translate(150 106) rotate(28)">
        <g className="doodle-sway">
          <FudeCharacter delay={1.15} />
        </g>
      </g>
    </Doodle>
  )
}

/**
 * ふでのキャラクター。穂先の先端が原点 (0, 0)、からだは上へのびる。
 * まるっとした胴に、ハイライト入りの目・ほっぺ・ぴょこんと跳ねた寝ぐせ。
 */
function FudeCharacter({ delay }: { delay: number }) {
  const body = roundedRect(-22, -100, 44, 62, 22)
  const bristle = 'M-15 -31 C-15 -14 -7 -6 0 0 C7 -6 15 -14 15 -31 Z'
  const inkTip = 'M-11.5 -14 C-8 -8 -4 -4 0 0 C4 -4 8 -8 11.5 -14 C6 -11 -6 -11 -11.5 -14 Z'
  const mouth = 'M-4 -59 Q0 -53 4 -59 Z'
  const at = (offset: number) => delay + offset
  return (
    <>
      <Wobble>
        {/* 穂先 */}
        <Paint d={bristle} color={BRISTLE} delay={at(0)} />
        <Paint d={inkTip} color={C.pink} delay={at(0)} />
        <Ink d={bristle} delay={at(0)} width={2.4} />
        {/* 金具 */}
        <Paint d={roundedRect(-17, -41, 34, 12, 4)} color={C.pink} delay={at(0.05)} />
        <Ink d={roundedRect(-17, -41, 34, 12, 4)} delay={at(0.05)} width={2.4} />
        <Ink d="M-11 -37 H-4" color={C.paper} delay={at(0.4)} width={2} />
        {/* からだ */}
        <Paint d={body} color={HANDLE} delay={at(0.1)} />
        <Ink d={body} delay={at(0.1)} />
        <Ink d="M13 -90 Q17 -84 17 -76" color={C.paper} delay={at(0.45)} width={2.4} />
        {/* 寝ぐせ */}
        <Ink d="M1 -100 C-1 -110 9 -113 8 -105" delay={at(0.5)} width={2.4} />
        {/* ほっぺ */}
        <Paint d={ellipse(-13, -61, 4.6, 2.9)} color={C.pink} opacity={0.75} delay={at(0.35)} />
        <Paint d={ellipse(13, -61, 4.6, 2.9)} color={C.pink} opacity={0.75} delay={at(0.35)} />
        {/* 目（白いハイライト入り） */}
        <Paint d={ellipse(-7.5, -69, 3.2, 4)} color={C.ink} delay={at(0.3)} />
        <Paint d={ellipse(7.5, -69, 3.2, 4)} color={C.ink} delay={at(0.3)} />
        <Paint d={circle(-6.4, -70.6, 1.2)} color={C.paper} delay={at(0.4)} />
        <Paint d={circle(8.6, -70.6, 1.2)} color={C.paper} delay={at(0.4)} />
        {/* 口 */}
        <Paint d={mouth} color={C.ink} delay={at(0.35)} />
        <Paint d="M-2 -56 Q0 -54.4 2 -56 Q0 -57.6 -2 -56 Z" color={C.pink} delay={at(0.4)} />
        {/* 右手は腰に */}
        <Ink d="M22 -62 Q31 -58 31 -50" delay={at(0.45)} width={2.4} />
      </Wobble>
      {/* 左手でごあいさつ */}
      <g className="doodle-wave">
        <Wobble>
          <Ink d="M-22 -64 Q-31 -68 -33 -79" delay={at(0.45)} width={2.4} />
        </Wobble>
      </g>
    </>
  )
}
