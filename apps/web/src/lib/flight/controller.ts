import { animate, type AnimationPlaybackControls } from 'motion/react'
import { haptic } from '~/lib/haptic'
import {
  DURATION,
  prefersReducedMotion,
  SPRING_PAPER,
  SPRING_SURFACE,
  TRANSITION,
} from '~/lib/motion'
import { arcPoint, clampToViewport, pickTarget, type Point } from './geometry'

// 集めた言葉が紙片になって、出発点から着地先へ一筆の弧で移る。
// 描画は React を通さず、1枚の層の上で直接動かす

export type FlightTargetKind =
  /** その言葉の場所。着地するまで空けておく */
  | 'slot'
  /** 言葉がしまわれる先（ナビなど）。吸い込まれて、受けた側が沈む */
  | 'shelf'

export interface FlightRequest {
  /** 紙片に書く言葉 */
  text: string
  /** 出発点。文字のある要素か入力欄、消えてしまうなら先に測った矩形 */
  from: Element | DOMRect
  /** 着地先の id。先に書いたものを優先する */
  to: string | string[]
  /** 手前に重なっている面。この面に隠れる場所へは向かわない */
  cover?: Element | null
}

/** 優先の着地先が描かれるのを待つ時間 */
const TARGET_WAIT_MS = 400
/** ほかの言葉の場所が見えていれば、この描画回数で待つのをやめる */
const TARGET_WAIT_FRAMES = 3
const MAX_FLIGHTS = 4
/** 軌道をここまで進んだら着地とする */
const LANDED_AT = 0.99

interface Source extends Point {
  fontSize: number
  color: string
  fontFamily: string
}

interface Flight {
  /** 優先の着地先。同じ行き先の紙片を見分ける */
  key: string
  /** 空けて待っている着地先。行き先が決まったら、その1つだけになる */
  ids: string[]
  cancel: () => void
}

const targets = new Map<string, Map<Element, FlightTargetKind>>()
const flights = new Set<Flight>()
let layer: HTMLElement | null = null

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight })

/** 文字の1行目の左端・中央の高さと、文字の見た目 */
function measureText(element: Element): Source {
  const style = getComputedStyle(element)
  const base = {
    fontSize: parseFloat(style.fontSize) || 16,
    color: style.color,
    fontFamily: style.fontFamily,
  }
  const rect = element.getBoundingClientRect()
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const lineHeight = parseFloat(style.lineHeight) || base.fontSize * 1.5
    const top = rect.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth)
    return {
      ...base,
      x: rect.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth),
      y: element instanceof HTMLTextAreaElement ? top + lineHeight / 2 : rect.top + rect.height / 2,
    }
  }
  const range = document.createRange()
  range.selectNodeContents(element)
  const line = range.getClientRects()[0] ?? rect
  return { ...base, x: line.left, y: line.top + line.height / 2 }
}

const measureSource = (from: Element | DOMRect): Source => {
  if (from instanceof Element) return measureText(from)
  const style = getComputedStyle(document.body)
  return {
    x: from.left,
    y: from.top + from.height / 2,
    fontSize: Math.min(Math.max(from.height / 1.5, 14), 32),
    color: style.color,
    fontFamily: 'var(--font-word)',
  }
}

const HIDDEN_BOX = { left: 0, top: 0, width: 0, height: 0 }

/** 手前の面か、画面の下に浮いているナビ（data-bottom-chrome）に隠れる場所は、大きさを持たせない */
const boxOf = (element: Element, cover: Element | null) => {
  const box = element.getBoundingClientRect()
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  const chrome = document.querySelector('[data-bottom-chrome]')
  if (chrome && !chrome.contains(element)) {
    const bar = chrome.getBoundingClientRect()
    // ナビが隠れている画面では高さが無い
    if (bar.height > 0 && y >= bar.top) return HIDDEN_BOX
  }
  if (cover && !cover.contains(element)) {
    const over = cover.getBoundingClientRect()
    if (x >= over.left && x <= over.right && y >= over.top && y <= over.bottom) return HIDDEN_BOX
  }
  return box
}

// 同じ言葉の場所がいくつもあるときは、画面の上にある方（ホームなら言葉の紙）を採る。
// 描かれた順にすると、あとから置かれる側に着地できない
const inDocumentOrder = ([a]: [Element, unknown], [b]: [Element, unknown]) =>
  a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1

const findTarget = (ids: string[], cover: Element | null) =>
  pickTarget(
    ids.map((id) =>
      [...(targets.get(id) ?? [])].sort(inDocumentOrder).map(([element, kind]) => ({
        value: { element: element as HTMLElement, kind },
        box: boxOf(element, cover),
      })),
    ),
    viewport(),
  )

const isIncoming = (id: string) => [...flights].some((flight) => flight.ids.includes(id))

const reveal = (ids: string[]) => {
  for (const id of ids) {
    if (isIncoming(id)) continue
    for (const element of targets.get(id)?.keys() ?? []) {
      element.removeAttribute('data-flight-incoming')
    }
  }
}

// 着地先の書体へ重ねて溶かすのは、飛んでいる道のりのこの区間
const DISSOLVE_FROM = 0.25
const DISSOLVE_TO = 0.65

/** 着地先の書体で同じ言葉を重ねて持つ。書体が同じなら要らない */
const createLanding = (label: HTMLElement, target: Element) => {
  const style = getComputedStyle(target)
  if (style.fontFamily === getComputedStyle(label).fontFamily) return null
  const landing = document.createElement('span')
  landing.dataset.flightLanding = ''
  landing.textContent = label.textContent
  landing.className = 'leading-snug'
  landing.style.cssText = 'position:absolute;left:0;top:50%;white-space:nowrap;opacity:0;'
  landing.style.fontFamily = style.fontFamily
  landing.style.fontWeight = style.fontWeight
  landing.style.fontSize = style.fontSize
  landing.style.letterSpacing = style.letterSpacing
  landing.style.writingMode = style.writingMode
  landing.style.color = style.color
  label.after(landing)
  // 字が二重に見えないよう、2つの文字の中心と幅を揃えたまま入れ替える（縦書きは幅を合わせない）
  const shift = (landing.offsetWidth - label.offsetWidth) / 2
  const stretch = style.writingMode.startsWith('vertical') ? 1 : landing.offsetWidth / label.offsetWidth || 1
  const between = (from: number, to: number, progress: number) => from + (to - from) * progress
  return (progress: number) => {
    const mix = Math.min(Math.max((progress - DISSOLVE_FROM) / (DISSOLVE_TO - DISSOLVE_FROM), 0), 1)
    label.style.opacity = String(1 - mix)
    label.style.transform = `translateX(${shift * progress}px) scaleX(${between(1, stretch, progress)})`
    landing.style.opacity = String(mix)
    landing.style.transform = `translate(${-shift * (1 - progress)}px, -50%) scaleX(${between(1 / stretch, 1, progress)})`
  }
}

const createSlip = (text: string, source: Source) => {
  const slip = document.createElement('div')
  slip.dataset.flightSlip = ''
  slip.style.cssText =
    'position:fixed;left:0;top:0;transform-origin:0 50%;white-space:nowrap;will-change:transform,opacity;'
  const paper = document.createElement('span')
  paper.className = 'paper-grain rounded-control border border-line-strong bg-paper-raised shadow-float'
  paper.style.cssText = 'position:absolute;inset:-0.2em -0.45em;opacity:0;'
  const label = document.createElement('span')
  label.textContent = text
  label.className = 'relative block max-w-[80vw] overflow-hidden text-ellipsis leading-snug'
  label.style.fontFamily = source.fontFamily
  label.style.color = source.color
  label.style.fontSize = `${source.fontSize}px`
  slip.append(paper, label)
  return { slip, paper, label }
}

/** 着地した場所に、墨がしみて消える */
const sinkInk = (element: HTMLElement) => {
  if (!layer) return
  const rect = element.getBoundingClientRect()
  const wash = document.createElement('div')
  wash.className = 'rounded-control bg-ink'
  // 動き出す前の1コマが濃く出ないよう、始まりの濃さを先に置く
  wash.style.cssText = `opacity:0.1;position:fixed;left:${rect.left - 6}px;top:${rect.top - 2}px;width:${
    rect.width + 12
  }px;height:${rect.height + 4}px;`
  layer.append(wash)
  void animate(wash, { opacity: [0.1, 0] }, { duration: DURATION.sink, ease: 'linear' }).then(() =>
    wash.remove(),
  )
}

const land = (element: HTMLElement | null, cover: Element | null) => {
  if (!element?.isConnected) return
  haptic('light')
  // 飛んでいる間に手前の面が伸びて隠れた場所には、面の上へ墨が浮かないようにする
  if (boxOf(element, cover) === HIDDEN_BOX) return
  if (!prefersReducedMotion()) {
    animate(element, { scale: [0.96, 1] }, SPRING_PAPER)
  }
  sinkInk(element)
}

function launch({ text, from, to, cover = null }: FlightRequest) {
  const ids = Array.isArray(to) ? to : [to]
  // 同じ行き先へ向かっている紙片は取りやめる
  for (const flight of flights) {
    if (flight.key === ids[0]) flight.cancel()
  }
  while (flights.size >= MAX_FLIGHTS) flights.values().next().value!.cancel()
  if (!layer || !text) return

  const source = measureSource(from)
  const { slip, paper, label } = createSlip(text, source)
  let frame = 0
  let controls: AnimationPlaybackControls | null = null
  let isDone = false

  const place = (point: Point, scale: number) => {
    slip.style.transform = `translate3d(${point.x}px, ${point.y}px, 0) translate(0, -50%) scale(${scale})`
  }

  const finish = (landedOn: HTMLElement | null) => {
    if (isDone) return
    isDone = true
    cancelAnimationFrame(frame)
    controls?.stop()
    slip.remove()
    flights.delete(flight)
    // 飛んできた言葉は、もう一度書き入れない
    landedOn?.removeAttribute('data-write')
    reveal(ids)
    land(landedOn, cover)
  }
  const flight: Flight = { key: ids[0], ids, cancel: () => finish(null) }
  flights.add(flight)
  for (const id of ids) {
    for (const [element, kind] of targets.get(id) ?? []) {
      if (kind === 'slot') element.setAttribute('data-flight-incoming', '')
    }
  }

  const fadeAway = (point: Point, scale: number) => {
    controls = animate(0, 1, {
      ...TRANSITION.enter,
      onUpdate: (t) => {
        place({ x: point.x, y: point.y - 16 * t }, scale)
        slip.style.opacity = String(1 - t)
      },
      onComplete: () => finish(null),
    })
  }

  // 出発点に置いて、着地先が描かれるのを待つ
  const startedAt = performance.now()
  place(source, 1)
  if (!prefersReducedMotion()) {
    layer.append(slip)
    animate(paper, { opacity: [0, 1] }, TRANSITION.fade)
  }

  const fly = (origin: Source, originScale: number, textSize: number) => {
    const found = findTarget(ids, cover)
    if (!found) return fadeAway(origin, originScale)
    const { element, kind } = found.value
    // 向かわない場所は、空けて待たずに見せる
    const chosen = ids.find((id) => targets.get(id)?.has(element))
    flight.ids = chosen ? [chosen] : []
    reveal(ids.filter((id) => id !== chosen))
    const measure = (): Point => {
      if (kind === 'shelf') {
        const rect = element.getBoundingClientRect()
        return { x: rect.left + rect.width / 2 - (label.offsetWidth * 0.5) / 2, y: rect.top + rect.height / 2 }
      }
      const point = measureText(element)
      return found.onScreen ? point : clampToViewport(point, viewport())
    }
    const endScale = kind === 'shelf' ? 0.5 : found.onScreen ? measureText(element).fontSize / textSize : originScale
    slip.querySelector('[data-flight-landing]')?.remove()
    label.style.opacity = ''
    label.style.transform = ''
    const dissolve = kind === 'slot' && found.onScreen ? createLanding(label, element) : null
    let destination = measure()
    let position: Point = origin
    let scale = originScale

    controls = animate(0, 1, {
      ...SPRING_SURFACE,
      onUpdate: (t) => {
        // 途中で画面が変わって着地先が消えたら、いまの位置から次の候補へ向かう
        if (!element.isConnected) {
          controls?.stop()
          fly({ ...source, ...position }, scale, textSize)
          return
        }
        // 着地先が動いても、軌道が跳ねないように寄せていく
        const live = measure()
        const follow = t > 0.9 ? 1 : 0.35
        destination = {
          x: destination.x + (live.x - destination.x) * follow,
          y: destination.y + (live.y - destination.y) * follow,
        }
        position = arcPoint(origin, destination, t)
        scale = originScale + (endScale - originScale) * t
        place(position, scale)
        const clamped = Math.min(Math.max(t, 0), 1)
        dissolve?.(clamped)
        // 着地の手前で紙の縁が消え、文字だけが紙面に収まる
        paper.style.opacity = String(clamped < 0.6 ? 1 : Math.max(0, (1 - clamped) / 0.4))
        if (kind === 'shelf' || !found.onScreen) {
          slip.style.opacity = String(clamped < 0.7 ? 1 : (1 - clamped) / 0.3)
        }
        // 目には着いている。ばねが止まりきるのを待たずに、墨を沈ませる
        if (t >= LANDED_AT) finish(found.onScreen ? element : null)
      },
      onComplete: () => finish(found.onScreen ? element : null),
    })
  }

  let frames = 0
  const waitForTarget = () => {
    frames++
    const found = findTarget([ids[0]], cover)
    const fallback = !found?.onScreen && frames >= TARGET_WAIT_FRAMES ? findTarget(ids, cover) : null
    // 言葉を置き途中の紙があれば、そこへ着地できるように待つ
    const isReady =
      !document.querySelector('[data-placing]') &&
      (found?.onScreen || (fallback?.onScreen && fallback.value.kind === 'slot'))
    if (!isReady && performance.now() - startedAt < TARGET_WAIT_MS) {
      frame = requestAnimationFrame(waitForTarget)
      return
    }
    if (prefersReducedMotion()) {
      // 移動はせず、着地先で墨がしみるだけにする
      const target = findTarget(ids, cover)
      finish(target?.onScreen ? target.value.element : null)
      return
    }
    // 着地先の大きさで文字を描き直すと、着地したときの字がくっきりする
    const target = findTarget(ids, cover)
    const textSize =
      target?.onScreen && target.value.kind === 'slot'
        ? measureText(target.value.element).fontSize
        : source.fontSize
    label.style.fontSize = `${textSize}px`
    fly(source, source.fontSize / textSize, textSize)
  }
  // 呼んだ操作が描き終わってから、着地先を探す
  frame = requestAnimationFrame(waitForTarget)
}

function register(id: string, element: Element, kind: FlightTargetKind) {
  let group = targets.get(id)
  if (!group) {
    group = new Map()
    targets.set(id, group)
  }
  group.set(element, kind)
  // 向かっている紙片があれば、描かれる前に空けておく
  if (kind === 'slot' && isIncoming(id)) element.setAttribute('data-flight-incoming', '')
  return () => {
    group.delete(element)
    if (group.size === 0 && targets.get(id) === group) targets.delete(id)
  }
}

export const flightController = {
  launch,
  register,
  /** 紙片を描く層 */
  setLayer(element: HTMLElement | null) {
    layer = element
    if (!element) for (const flight of flights) flight.cancel()
  },
}
