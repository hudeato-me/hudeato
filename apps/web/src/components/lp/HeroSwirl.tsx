import { DOODLE as C, Doodle, Ink, Paint, Sparkle, Wobble, circle } from './doodle'

// 筆が描いた「くるん」。左から走って、ひと回りして、右へ抜ける
const SWIRL = 'M14 112 C40 121 70 117 88 97 C104 79 101 50 80 50 C59 50 58 83 85 96 C107 107 131 110 150 106'
const SWIRL_DURATION = 1.2

/** ヒーローの主役。ピンクのインクで「くるん」とひと筆描き、しぶきときらきらが添えられる */
export function HeroSwirl({ className }: { className?: string }) {
  return (
    // 描いた範囲（しぶき・きらきら込み）に合わせて切り取り、左右の中心をそろえる
    <Doodle viewBox="6 26 152 108" label="ピンクのインクでくるんと描いた筆あと" className={className}>
      <Wobble>
        <Ink d={SWIRL} color={C.pink} width={6.5} delay={0.2} duration={SWIRL_DURATION} />
        <Paint d={circle(30, 98, 2.6)} color={C.pink} delay={1.2} />
        <Paint d={circle(22, 128, 1.8)} color={C.pink} delay={1.3} />
      </Wobble>
      <Sparkle x={116} y={38} size={8} color={C.yellow} delay={1.5} />
      <Sparkle x={52} y={60} size={5} color={C.sky} delay={1.6} twinkleDelay={0.9} />
    </Doodle>
  )
}
