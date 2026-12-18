import { DOODLE as C, Doodle, Ink, Label, Paint, Sparkle, Wobble, circle, ellipse, roundedRect, scribble } from './doodle'

const VIEWBOX = '0 0 240 180'
const SVG_CLASS = 'h-full w-full'

/** 言葉を書くだけで、空いた欄が AI で埋まっていく */
export function AiFillIllustration() {
  const rows = [
    { y: 96, chip: C.yellow, end: 170 },
    { y: 116, chip: C.sky, end: 150 },
    { y: 136, chip: C.mint, end: 162 },
  ]
  return (
    <Doodle viewBox={VIEWBOX} label="言葉を書くと、意味や例文の欄がAIで埋まっていくイラスト" className={SVG_CLASS}>
      <Wobble>
        <Paint d={roundedRect(52, 32, 148, 128, 16)} color={C.ink} opacity={0.08} />
        <Paint d={roundedRect(46, 26, 148, 128, 16)} color={C.paper} />
        <Ink d={roundedRect(46, 26, 148, 128, 16)} />
        <Ink d={scribble(64, 124, 76, 2.5, 10)} color={C.pink} width={3} delay={0.35} />
        {rows.map((row, index) => (
          <g key={row.y}>
            <Paint d={roundedRect(64, row.y - 6, 20, 12, 6)} color={row.chip} delay={0.5 + index * 0.1} />
            <Paint d={`M94 ${row.y} H176`} stroke={C.ghost} dash="2 6" width={2.5} delay={0.5 + index * 0.1} />
            <Ink d={scribble(94, row.end, row.y, 2.6, 7)} delay={0.9 + index * 0.35} width={2.2} />
          </g>
        ))}
      </Wobble>
      <Label x={64} y={46} size={8} weight={500} color={C.muted} anchor="start" delay={0.2}>
        こもれび
      </Label>
      <Label x={64} y={66} size={19} anchor="start" delay={0.15}>
        木漏れ日
      </Label>
      {/* 右下に貼られた AI ステッカー */}
      <g transform="translate(192 148)">
        <g className="doodle-wiggle">
          <Wobble>
            <Paint d={circle(0, 0, 16)} color={C.pink} delay={1.8} />
            <Ink d={circle(0, 0, 16)} delay={1.8} />
          </Wobble>
          <Label x={0} y={4.5} size={12} color={C.paper} latin delay={2}>
            AI
          </Label>
        </g>
      </g>
      <Sparkle x={210} y={36} size={10} color={C.yellow} delay={1.2} />
      <Sparkle x={224} y={64} size={6} color={C.pink} delay={1.35} twinkleDelay={0.6} />
      <Sparkle x={28} y={132} size={8} color={C.sky} delay={1.5} twinkleDelay={1.1} />
    </Doodle>
  )
}

/** 言葉を知った場所と写真をいっしょに残す */
export function MemoryIllustration() {
  const sun = circle(122, 54, 9)
  const pin = 'M184 110 C176 98 167 88 167 72 A17 17 0 1 1 201 72 C201 88 192 98 184 110 Z'
  return (
    <Doodle viewBox={VIEWBOX} label="風景写真と地図のピンのイラスト" className={SVG_CLASS}>
      <Wobble>
        <Paint d="M182 128 C178 150 150 162 112 160" stroke={C.ink} opacity={0.35} dash="1 7" width={2.5} delay={1.3} />
      </Wobble>
      {/* ポラロイド写真 */}
      <g transform="rotate(-7 98 86)">
        <Wobble>
          <Paint d={roundedRect(52, 30, 104, 124, 6)} color={C.ink} opacity={0.08} />
          <Paint d={roundedRect(46, 24, 104, 124, 6)} color={C.paper} />
          <Ink d={roundedRect(46, 24, 104, 124, 6)} />
          <Paint d={roundedRect(56, 34, 84, 78, 3)} color={C.sky} delay={0.25} />
          <Paint d={sun} color={C.yellow} delay={0.55} />
          <Ink d={sun} delay={0.55} width={2.2} />
          <Paint d="M56 112 L80 78 L96 96 L110 82 L140 112 Z" color={C.mint} delay={0.4} />
          <Ink d="M57 111 L80 78 L96 96 L110 82 L139 111" delay={0.4} width={2.2} />
          <Ink d={roundedRect(56, 34, 84, 78, 3)} delay={0.25} width={2.2} />
          <Ink d={scribble(60, 112, 130, 2.4, 7)} delay={0.9} width={2} />
          <Paint d={roundedRect(84, 16, 28, 14, 2)} color={C.yellow} opacity={0.85} delay={0.7} />
        </Wobble>
      </g>
      {/* ふわふわ浮かぶピン */}
      <Wobble>
        <Paint d={ellipse(184, 122, 10, 3)} color={C.ink} opacity={0.12} delay={1} />
      </Wobble>
      <g className="doodle-float">
        <Wobble>
          <Paint d={pin} color={C.pink} delay={1} />
          <Ink d={pin} delay={1} />
          <Paint d={circle(184, 72, 6.5)} color={C.paper} delay={1.2} />
          <Ink d={circle(184, 72, 6.5)} delay={1.2} width={2.2} />
        </Wobble>
      </g>
      <Sparkle x={214} y={34} size={8} color={C.yellow} delay={1.5} />
    </Doodle>
  )
}

/** 発音を聞きながら 4 択で確かめる */
export function QuizIllustration() {
  const options = [
    { x: 44, y: 68, text: 'えいえんの' },
    { x: 124, y: 68, text: 'はかない', correct: true },
    { x: 44, y: 106, text: 'あいまいな' },
    { x: 124, y: 106, text: 'ささやかな' },
  ]
  return (
    <Doodle viewBox={VIEWBOX} label="英単語の4択クイズで正解を選んだイラスト" className={SVG_CLASS}>
      <Wobble>
        <Paint d={roundedRect(48, 20, 152, 38, 14)} color={C.ink} opacity={0.08} />
        <Paint d={roundedRect(44, 16, 152, 38, 14)} color={C.paper} />
        <Ink d={roundedRect(44, 16, 152, 38, 14)} />
        {/* スピーカー */}
        <Ink d="M170 31 H174 L179 27 V41 L174 37 H170 Z" delay={0.5} width={2} />
        <Ink d="M183 30 Q186 34 183 38" delay={0.7} width={2} />
        {options.map((option, index) => {
          const shape = roundedRect(option.x, option.y, 72, 28, 14)
          return (
            <g key={option.text}>
              <Paint d={shape} color={option.correct ? C.pink : C.paper} delay={0.3 + index * 0.1} />
              <Ink d={shape} delay={0.3 + index * 0.1} />
            </g>
          )
        })}
        {/* 正解のはなまる */}
        <g className="doodle-wiggle">
          <Paint d={circle(194, 70, 10)} color={C.yellow} delay={1.2} />
          <Ink d={circle(194, 70, 10)} delay={1.2} width={2.2} />
          <Ink d="M189 70 L193 74 L199 66" delay={1.45} width={2.4} />
        </g>
        <Ink d="M207 58 L212 53" color={C.pink} delay={1.6} width={2.4} />
        <Ink d="M210 70 H217" color={C.pink} delay={1.65} width={2.4} />
        <Ink d="M207 82 L212 87" color={C.pink} delay={1.7} width={2.4} />
        {/* 残り時間 */}
        <Paint d={roundedRect(44, 148, 152, 9, 4.5)} color="#eef2f7" delay={0.6} />
        <Paint d={roundedRect(44, 148, 92, 9, 4.5)} color={C.yellow} delay={0.75} />
        <Ink d={roundedRect(44, 148, 152, 9, 4.5)} delay={0.6} width={2} />
      </Wobble>
      <Label x={112} y={41} size={16} latin delay={0.15}>
        ephemeral
      </Label>
      {options.map((option, index) => (
        <Label
          key={option.text}
          x={option.x + 36}
          y={option.y + 18}
          size={10.5}
          color={option.correct ? C.paper : C.ink}
          delay={0.45 + index * 0.1}
        >
          {option.text}
        </Label>
      ))}
    </Doodle>
  )
}

/** 右で「知ってる」、左で「まだ」、上で編集 */
export function SwipeIllustration() {
  const card = roundedRect(84, 46, 72, 100, 12)
  return (
    <Doodle viewBox={VIEWBOX} label="単語カードを左右と上にスワイプするイラスト" className={SVG_CLASS}>
      <Wobble>
        <g transform="rotate(-10 120 96)">
          <Paint d={card} color={C.lilac} delay={0.1} />
          <Ink d={card} delay={0.1} />
        </g>
        <g transform="rotate(7 120 96)">
          <Paint d={card} color={C.sky} delay={0.2} />
          <Ink d={card} delay={0.2} />
        </g>
      </Wobble>
      {/* 手前のカードはホバーで右へスワイプ */}
      <g className="transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] [transform-box:fill-box] origin-bottom group-hover:translate-x-[10px] group-hover:rotate-[9deg]">
        <Wobble>
          <Paint d={roundedRect(88, 50, 72, 100, 12)} color={C.ink} opacity={0.08} delay={0.3} />
          <Paint d={card} color={C.paper} delay={0.3} />
          <Ink d={card} delay={0.3} />
          <Paint d="M102 112 H138" stroke={C.ghost} dash="2 5" width={2.5} delay={0.7} />
        </Wobble>
        <Label x={120} y={100} size={17} latin delay={0.55}>
          ennui
        </Label>
      </g>
      <Wobble>
        <Ink d="M74 104 Q56 110 38 102" color={C.orange} delay={0.9} width={2.8} />
        <Ink d="M46 96 L38 102 L47 107" color={C.orange} delay={1.15} width={2.8} />
        <Ink d="M166 104 Q184 110 202 102" color={C.green} delay={1.05} width={2.8} />
        <Ink d="M194 96 L202 102 L193 107" color={C.green} delay={1.3} width={2.8} />
        <Ink d="M120 38 V16" color={C.blue} delay={1.2} width={2.8} />
        <Ink d="M113 23 L120 16 L127 23" color={C.blue} delay={1.4} width={2.8} />
      </Wobble>
      <Label x={44} y={128} size={10} color={C.orange} delay={1.2}>
        まだ
      </Label>
      <Label x={196} y={128} size={10} color={C.green} delay={1.35}>
        知ってる
      </Label>
      <Label x={132} y={26} size={10} color={C.blue} anchor="start" delay={1.45}>
        編集
      </Label>
    </Doodle>
  )
}

/** ワンタップで発音を聞ける */
export function VoiceIllustration() {
  const speaker = 'M56 74 H76 L102 52 V128 L76 106 H56 Z'
  const waves = ['M116 72 Q128 90 116 108', 'M130 60 Q150 90 130 120', 'M144 48 Q172 90 144 132']
  return (
    <Doodle viewBox={VIEWBOX} label="スピーカーから発音が流れるイラスト" className={SVG_CLASS}>
      <Wobble>
        <g transform="translate(5 6)">
          <Paint d={speaker} color={C.ink} opacity={0.08} />
        </g>
        <Paint d={speaker} color={C.yellow} delay={0.1} />
        <Ink d={speaker} delay={0.1} />
        <Ink d="M76 74 V106" delay={0.4} width={2.2} />
        {waves.map((wave, index) => (
          <g key={wave} className="doodle-pulse" style={{ animationDelay: `${index * 0.25}s` }}>
            <Ink d={wave} color={C.pink} delay={0.6 + index * 0.2} width={3} />
          </g>
        ))}
        <Paint d={roundedRect(156, 18, 74, 28, 14)} color={C.paper} delay={1.2} />
        <Paint d="M170 45 L166 56 L180 45 Z" color={C.paper} delay={1.2} />
        <Ink d="M180 46 H216 Q230 46 230 32 Q230 18 216 18 H170 Q156 18 156 32 Q156 46 170 46 L166 56 Z" delay={1.2} width={2.2} />
      </Wobble>
      <Label x={193} y={36} size={11} weight={500} delay={1.5}>
        /wɜːrd/
      </Label>
      <Sparkle x={36} y={42} size={8} color={C.sky} delay={1.4} />
      <Sparkle x={196} y={140} size={7} color={C.pink} delay={1.6} twinkleDelay={0.8} />
    </Doodle>
  )
}

/** 集めたいものごとにセットを分ける本棚 */
export function WordSetIllustration() {
  const books = [
    { x: 46, y: 56, w: 30, color: C.pink, label: '英単語' },
    { x: 78, y: 72, w: 26, color: C.yellow, label: '漢字' },
    { x: 106, y: 44, w: 32, color: C.sky, label: 'フランス語' },
  ]
  const leaning = { x: 152, y: 64, w: 28, color: C.mint, label: '趣味' }
  const shelfY = 150
  return (
    <Doodle viewBox={VIEWBOX} label="英単語・漢字・フランス語・趣味のノートが並んだ本棚のイラスト" className={SVG_CLASS}>
      {books.map((book, index) => {
        const shape = roundedRect(book.x, book.y, book.w, shelfY - book.y, 5)
        return (
          <g key={book.label}>
            <Wobble>
              <Paint d={shape} color={book.color} delay={0.15 + index * 0.12} />
              <Ink d={shape} delay={0.15 + index * 0.12} />
              <Ink d={`M${book.x} ${book.y + 10} H${book.x + book.w}`} delay={0.5 + index * 0.12} width={2} />
              <Ink d={`M${book.x} ${shelfY - 10} H${book.x + book.w}`} delay={0.55 + index * 0.12} width={2} />
            </Wobble>
            <Label x={book.x + book.w / 2} y={(book.y + shelfY) / 2} size={10} vertical delay={0.7 + index * 0.12}>
              {book.label}
            </Label>
          </g>
        )
      })}
      <g transform={`rotate(14 ${leaning.x} ${shelfY})`}>
        <Wobble>
          <Paint d={roundedRect(leaning.x, leaning.y, leaning.w, shelfY - leaning.y, 5)} color={leaning.color} delay={0.55} />
          <Ink d={roundedRect(leaning.x, leaning.y, leaning.w, shelfY - leaning.y, 5)} delay={0.55} />
          <Ink d={`M${leaning.x} ${leaning.y + 10} H${leaning.x + leaning.w}`} delay={0.9} width={2} />
          <Ink d={`M${leaning.x} ${shelfY - 10} H${leaning.x + leaning.w}`} delay={0.95} width={2} />
        </Wobble>
        <Label x={leaning.x + leaning.w / 2} y={(leaning.y + shelfY) / 2} size={10} vertical delay={1.1}>
          {leaning.label}
        </Label>
      </g>
      <Wobble>
        <Ink d={`M32 ${shelfY} H212`} width={3} delay={0} />
      </Wobble>
      <Sparkle x={206} y={50} size={10} color={C.yellow} delay={1.3} />
      <Sparkle x={30} y={64} size={6} color={C.lilac} delay={1.45} twinkleDelay={0.7} />
    </Doodle>
  )
}
