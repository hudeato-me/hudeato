import { DOODLE as C, Doodle, Ink, Paint, Wobble, circle, ellipse, roundedRect } from './doodle'

const HANDLE = '#f6dfb8'

/** ふでのマスコット。手をふりながら、足もとに筆あとを残す */
export function FudeMascot({ className }: { className?: string }) {
  const handle = roundedRect(44, 14, 32, 82, 15)
  const bristle = 'M45 106 C45 126 53 140 60 154 C67 140 75 126 75 106 Z'
  return (
    <Doodle viewBox="0 0 120 170" label="手をふる筆のキャラクター" className={className}>
      <Wobble>
        <Ink d="M64 156 C48 166 24 164 8 152" color={C.pink} width={4} delay={1.1} />
      </Wobble>
      <g transform="rotate(10 60 90)">
        <g className="doodle-float">
          <Wobble>
            {/* 吊り紐 */}
            <Ink d="M60 14 C52 2 68 -2 60 14" width={2} delay={0.9} />
            <Paint d={handle} color={HANDLE} />
            <Ink d={handle} />
            {/* 顔 */}
            <Paint d={circle(53, 50, 2.6)} color={C.ink} delay={0.5} />
            <Paint d={circle(67, 50, 2.6)} color={C.ink} delay={0.55} />
            <Paint d={ellipse(49, 58, 4.2, 2.6)} color={C.pink} opacity={0.7} delay={0.6} />
            <Paint d={ellipse(71, 58, 4.2, 2.6)} color={C.pink} opacity={0.7} delay={0.6} />
            <Ink d="M56 57 Q60 61 64 57" width={2.2} delay={0.7} />
            {/* 金具と穂先 */}
            <Paint d={roundedRect(42, 94, 36, 13, 4)} color={C.pink} delay={0.2} />
            <Ink d={roundedRect(42, 94, 36, 13, 4)} delay={0.2} />
            <Paint d={bristle} color={C.ink} delay={0.3} />
            <Ink d={bristle} delay={0.3} />
            {/* 腕 */}
            <Ink d="M76 70 Q88 70 92 82" width={2.4} delay={0.8} />
          </Wobble>
          <g className="doodle-wave">
            <Wobble>
              <Ink d="M44 70 Q32 66 28 52" width={2.4} delay={0.8} />
            </Wobble>
          </g>
        </g>
      </g>
    </Doodle>
  )
}
