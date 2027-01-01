// 集めた言葉を紙の上に置く場所を決める。新しい言葉ほど大きく、紙の中ほどに置き、
// 空いているところを外へ向かって埋めていく。日本語の短い言葉は縦書きにする

export interface CascadeWord {
  id: string
  text: string
}

export interface Placement {
  id: string
  /** 実際に書く文字（紙に収まらない長い言葉は省略する） */
  label: string
  x: number
  y: number
  width: number
  height: number
  size: number
  vertical: boolean
}

export interface CascadeLayout {
  width: number
  height: number
  placements: Placement[]
  /** 紙に置ききれなかった数 */
  overflow: number
}

/** 文字の大きさ1に対する幅を返す */
export type MeasureWidth = (text: string) => number

interface Options {
  width: number
  height: number
  measure: MeasureWidth
  minSize?: number
  maxSize?: number
  /** 前に置いた場所。残っている言葉は動かさない */
  previous?: CascadeLayout
}

// 空きを調べる升目の大きさ(px)
const CELL = 4
// 置き場所の候補の間隔(px)
const STEP = 6
// 紙の面積のうち、文字で埋める割合の目安
const FILL = 0.3
// 言葉1つが使う面積の目安(px²)。大きさは、紙に乗る数から見積もる
const AREA_PER_WORD = 3800
const LINE_HEIGHT = 1.3
// 縦書きにする長さの上限。長い言葉は横のほうが読みやすい
const VERTICAL_MAX_CHARS = 8
// これだけ続けて置けなければ、紙はもう埋まっている
const GIVE_UP_AFTER = 12

const JAPANESE_ONLY = /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー々〆]+$/u

const isVertical = (text: string) =>
  JAPANESE_ONLY.test(text) && [...text].length >= 2 && [...text].length <= VERTICAL_MAX_CHARS

/** 新しさに応じた大きさの比。先頭だけが大きく、後ろはほぼ揃う */
const weightOf = (rank: number, count: number) =>
  0.75 + 1.25 * Math.exp(-rank / Math.max(2.5, count * 0.07))

const createBoard = (width: number, height: number) => {
  const columns = Math.floor(width / CELL)
  const rows = Math.floor(height / CELL)
  const cells = new Uint8Array(columns * rows)
  // 行ごとの左からの累計。箱が空いているかを、升目を1つずつ見ずに行あたり2回の参照で調べる
  const stride = columns + 1
  const filled = new Uint16Array(stride * rows)

  const range = (box: { x: number; y: number; width: number; height: number }, gap: number) => ({
    left: Math.max(0, Math.floor((box.x - gap) / CELL)),
    right: Math.min(columns - 1, Math.floor((box.x + box.width + gap) / CELL)),
    top: Math.max(0, Math.floor((box.y - gap) / CELL)),
    bottom: Math.min(rows - 1, Math.floor((box.y + box.height + gap) / CELL)),
  })

  return {
    /** その点がすでに埋まっている */
    isTaken: (x: number, y: number) => cells[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] === 1,
    isFree(box: { x: number; y: number; width: number; height: number }, gap: number) {
      const { left, right, top, bottom } = range(box, gap)
      for (let row = top; row <= bottom; row++) {
        if (filled[row * stride + right + 1] !== filled[row * stride + left]) return false
      }
      return true
    },
    take(box: { x: number; y: number; width: number; height: number }) {
      const { left, right, top, bottom } = range(box, 0)
      for (let row = top; row <= bottom; row++) {
        cells.fill(1, row * columns + left, row * columns + right + 1)
        for (let column = left; column < columns; column++) {
          filled[row * stride + column + 1] = filled[row * stride + column] + cells[row * columns + column]
        }
      }
    },
  }
}

interface Candidate {
  x: number
  y: number
  distance: number
}

// 紙の大きさは滅多に変わらないので、直前の分を使い回す（並べ替えがいちばん重い）
let lastCandidates: { key: string; points: Candidate[] } | null = null

/** 紙の中ほどから外へ向かう順に並べた、置き場所の候補 */
const candidatesFor = (width: number, height: number) => {
  const key = `${width}x${height}`
  if (lastCandidates?.key === key) return lastCandidates.points
  const points: Candidate[] = []
  for (let y = STEP / 2; y < height; y += STEP) {
    for (let x = STEP / 2; x < width; x += STEP) {
      const dx = (x - width / 2) / width
      // わずかに上寄りを中心にすると、紙の上で落ち着いて見える
      const dy = (y - height * 0.47) / height
      points.push({ x, y, distance: dx * dx + dy * dy })
    }
  }
  points.sort((a, b) => a.distance - b.distance)
  lastCandidates = { key, points }
  return points
}

interface Shape {
  label: string
  width: number
  height: number
  size: number
  vertical: boolean
}

const shapeOf = (
  text: string,
  size: number,
  { width, height, measure }: Options,
): Shape => {
  if (isVertical(text)) {
    const length = [...text].length
    const fitted = Math.min(size, (height * 0.8) / length)
    return {
      label: text,
      width: Math.ceil(fitted * LINE_HEIGHT),
      height: Math.ceil(fitted * length * 1.02),
      size: fitted,
      vertical: true,
    }
  }
  const maxWidth = width * 0.86
  const unit = measure(text)
  const fitted = Math.max(Math.min(size, maxWidth / unit), Math.min(size, 15))
  let label = text
  if (unit * fitted > maxWidth) {
    const characters = [...text]
    while (characters.length > 1 && measure(`${characters.join('')}…`) * fitted > maxWidth) {
      characters.pop()
    }
    label = `${characters.join('')}…`
  }
  return {
    label,
    width: Math.ceil(measure(label) * fitted) + 2,
    height: Math.ceil(fitted * LINE_HEIGHT),
    size: fitted,
    vertical: false,
  }
}

export function layoutCascade(words: readonly CascadeWord[], options: Options): CascadeLayout {
  const { width, height, minSize = 15, maxSize = 60, previous } = options
  const count = words.length
  const empty = { width, height, placements: [], overflow: 0 }
  if (count === 0 || width <= 0 || height <= 0) return empty

  // 紙に乗るだけの言葉で大きさを見積もる（何千あっても、新しい言葉は大きく書く）
  const expected = Math.min(count, Math.ceil((width * height) / AREA_PER_WORD))
  let demand = 0
  for (let rank = 0; rank < expected; rank++) {
    const weight = weightOf(rank, expected)
    demand += weight * weight * options.measure(words[rank].text) * LINE_HEIGHT
  }
  const base = Math.sqrt((width * height * FILL) / demand)
  // 数が少ないほど、ゆったり離して置く
  const gap = Math.min(44, Math.max(5, Math.sqrt((width * height) / expected) * 0.14))

  const kept = new Map<string, Placement>()
  if (previous && previous.width === width && previous.height === height) {
    const ids = new Set(words.map((word) => word.id))
    for (const placement of previous.placements) {
      if (ids.has(placement.id)) kept.set(placement.id, placement)
    }
  }

  const board = createBoard(width, height)
  kept.forEach((placement) => board.take(placement))
  const candidates = candidatesFor(width, height)
  const placements: Placement[] = []
  let overflow = 0
  let misses = 0

  // 置けなかった形。紙は埋まる一方なので、これ以上の大きさと間隔は調べ直さない
  const failures: Array<{ width: number; height: number; spacing: number }> = []

  const place = (shape: Shape, spacing: number) => {
    if (failures.some((f) => shape.width >= f.width && shape.height >= f.height && spacing >= f.spacing)) {
      return null
    }
    for (const point of candidates) {
      // 中心が埋まっていれば置けない。ほとんどの候補はここで外れる
      if (board.isTaken(point.x, point.y)) continue
      const box = {
        x: Math.round(point.x - shape.width / 2),
        y: Math.round(point.y - shape.height / 2),
        width: shape.width,
        height: shape.height,
      }
      if (box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height) continue
      if (board.isFree(box, spacing)) {
        board.take(box)
        return { ...shape, ...box }
      }
    }
    failures.push({ width: shape.width, height: shape.height, spacing })
    return null
  }

  for (let rank = 0; rank < count; rank++) {
    const word = words[rank]
    const old = kept.get(word.id)
    if (old) {
      placements.push(old)
      continue
    }
    if (misses >= GIVE_UP_AFTER) {
      overflow++
      continue
    }
    const size = Math.min(maxSize, Math.max(minSize, base * weightOf(rank, expected)))
    let placed = place(shapeOf(word.text, size, options), gap)
    // 空きに入らなければ少しずつ小さくする。後から足した言葉が、極端に小さくならないように
    for (let smaller = size * 0.75; !placed && kept.size > 0 && smaller > minSize; smaller *= 0.75) {
      placed = place(shapeOf(word.text, smaller, options), Math.min(gap, 8))
    }
    placed ??= place(shapeOf(word.text, minSize, options), Math.min(gap, 5))
    if (placed) {
      misses = 0
      placements.push({ id: word.id, ...placed })
    } else {
      misses++
      overflow++
    }
  }

  // 新しい言葉が空きに入らなければ、全体を置き直す
  const newestMissing = words.slice(0, 3).some((word) => !placements.some((p) => p.id === word.id))
  if (kept.size > 0 && newestMissing) return layoutCascade(words, { ...options, previous: undefined })

  return { width, height, placements, overflow }
}

export type Direction = 'left' | 'right' | 'up' | 'down'

/** 矢印キーで隣の言葉へ移る。向きの先にあって、いちばん近いものを選ぶ */
export function nearestInDirection(
  placements: readonly Placement[],
  fromId: string,
  direction: Direction,
): string | undefined {
  const from = placements.find((p) => p.id === fromId)
  if (!from) return placements[0]?.id
  const center = (p: Placement) => ({ x: p.x + p.width / 2, y: p.y + p.height / 2 })
  const origin = center(from)
  let best: { id: string; score: number } | undefined
  for (const placement of placements) {
    if (placement.id === fromId) continue
    const { x, y } = center(placement)
    const dx = x - origin.x
    const dy = y - origin.y
    const along = { left: -dx, right: dx, up: -dy, down: dy }[direction]
    const across = Math.abs(direction === 'left' || direction === 'right' ? dy : dx)
    if (along <= 0) continue
    const score = along + across * 2
    if (!best || score < best.score) best = { id: placement.id, score }
  }
  return best?.id
}

/** 指した位置にいちばん近い言葉。小さな言葉も指で選べるようにする */
export function nearestToPoint(
  placements: readonly Placement[],
  x: number,
  y: number,
  reach = 24,
): Placement | undefined {
  let best: Placement | undefined
  let bestDistance = reach
  for (const p of placements) {
    const dx = Math.max(p.x - x, 0, x - (p.x + p.width))
    const dy = Math.max(p.y - y, 0, y - (p.y + p.height))
    const distance = Math.hypot(dx, dy)
    if (distance <= bestDistance) {
      best = p
      bestDistance = distance
    }
  }
  return best
}
