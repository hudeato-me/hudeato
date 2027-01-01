import type { QueryClient } from '@tanstack/react-query'
import { animate } from 'motion/react'
import { DURATION, prefersReducedMotion, SPRING_SURFACE, TRANSITION } from '~/lib/motion'

// ログインから中へ入るまでを、1枚の紙のままに見せる。
// 行き先の中身が整うまでは前の画面の写しを手前に残し、整ってから退場と入場を重ねる
// （何も無い画面を挟まない）。React の外に置くので、経路が変わっても動き続ける

/** 紙が移る先（サイドバー・下部ナビ・案内のカード） */
const TARGET = '[data-enter-target]'
// これ以上かかるときは、整うのを待たずに行き先を見せる（読み込み中の表示に任せる）
const READY_WAIT_MS = 6000
// 整ったとみなす前に、続けて確かめる描画の回数（読み込みは描いた直後に始まる）
const SETTLED_FRAMES = 2

/** 画面の四辺からの距離で、紙の形を表す */
const shapeOf = (element: Element) => {
  const rect = element.getBoundingClientRect()
  const style = getComputedStyle(element)
  const radius = (value: string) => Math.min(parseFloat(value) || 0, rect.height / 2)
  const inset = [
    rect.top,
    window.innerWidth - rect.right,
    window.innerHeight - rect.bottom,
    rect.left,
  ]
  const corners = [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomRightRadius,
    style.borderBottomLeftRadius,
  ].map(radius)
  return {
    clipPath: `inset(${inset.map((v) => `${v}px`).join(' ')} round ${corners.map((v) => `${v}px`).join(' ')})`,
    backgroundColor: style.backgroundColor,
  }
}

const findTarget = () =>
  Array.from(document.querySelectorAll(TARGET)).find((element) => element.getClientRects().length > 0)

/** 行き先の骨組みと、初めての読み込みと、置き途中の中身が無くなった */
const isFilled = (layer: Element, queryClient: QueryClient) =>
  queryClient.isFetching({ predicate: (query) => query.state.data === undefined }) === 0 &&
  Array.from(document.querySelectorAll('[role="status"][aria-busy="true"], [data-enter-pending]')).every(
    // 大きさの無いもの（その画面の幅では出さない部品）は待たない
    (element) => layer.contains(element) || element.clientWidth === 0,
  )

const waitUntilFilled = (layer: Element, queryClient: QueryClient) =>
  new Promise<void>((resolve) => {
    const startedAt = performance.now()
    let settled = 0
    const look = () => {
      settled = findTarget() && isFilled(layer, queryClient) ? settled + 1 : 0
      if (settled >= SETTLED_FRAMES || performance.now() - startedAt > READY_WAIT_MS) resolve()
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })

/** いま見えている画面の写し。欄の中身・焦点の枠・待ちの線の進みも引き継ぐ */
const copyScreen = (screen: Element) => {
  const copy = screen.cloneNode(true) as HTMLElement
  const originals = [screen, ...screen.querySelectorAll('*')]
  const copies = [copy, ...copy.querySelectorAll('*')] as HTMLElement[]
  const focused = document.activeElement ? originals.indexOf(document.activeElement) : -1
  if (focused >= 0) {
    const { borderColor, boxShadow, outline } = getComputedStyle(originals[focused])
    Object.assign(copies[focused].style, { borderColor, boxShadow, outline })
  }
  // 同じ名前の欄が2つあると、行き先や自動入力が取り違える
  for (const element of copies) {
    element.removeAttribute('id')
    element.removeAttribute('name')
    element.removeAttribute('autocomplete')
  }
  copy.inert = true
  Object.assign(copy.style, {
    position: 'absolute',
    top: `${-window.scrollY}px`,
    left: '0',
    width: '100%',
  })

  const times = screen.getAnimations({ subtree: true }).map((animation) => ({
    index: originals.indexOf((animation.effect as KeyframeEffect).target as Element),
    time: animation.currentTime,
  }))
  /** 写しを画面に置いたあとで呼ぶ */
  const resume = () => {
    for (const { index, time } of times) {
      for (const animation of copies[index]?.getAnimations() ?? []) animation.currentTime = time
    }
  }
  return { copy, resume }
}

const createSurface = () => {
  const element = document.createElement('div')
  element.className = 'paper-grain'
  element.style.cssText = 'position:absolute;inset:0;opacity:0;'
  return element
}

/**
 * sheet（ログイン画面の紙の面）を残したまま navigate し、行き先の部品へ移す。
 * 画面全体は sheet を含む [data-auth-screen]。
 */
export async function enterApp(
  navigate: () => unknown,
  sheet: Element | null,
  queryClient: QueryClient,
) {
  const screen = sheet?.closest('[data-auth-screen]')
  if (!sheet || !screen) {
    await navigate()
    return
  }
  const from = shapeOf(sheet)
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.dataset.enterApp = ''
  // 前の画面が見えている間は、下の行き先に触れさせない
  layer.style.cssText = 'position:fixed;inset:0;z-index:400;overflow:hidden;'
  const { copy, resume } = copyScreen(screen)
  layer.append(copy)
  document.body.append(layer)
  resume()

  try {
    await navigate()
    await waitUntilFilled(layer, queryClient)
    const target = findTarget()
    layer.style.pointerEvents = 'none'
    const leave = animate(copy, { opacity: 0 }, TRANSITION.exit)
    if (!target || prefersReducedMotion()) {
      await leave
      return
    }

    const surface = createSurface()
    surface.style.clipPath = from.clipPath
    surface.style.backgroundColor = from.backgroundColor
    layer.append(surface)
    const to = shapeOf(target)
    // 地の無い部品（紙片の並び）へは、中身を隠さないよう、移りながら薄れる
    const isBare = to.backgroundColor === 'rgba(0, 0, 0, 0)'
    if (isBare) to.backgroundColor = from.backgroundColor
    await Promise.all([
      leave,
      animate(
        surface,
        {
          clipPath: [from.clipPath, to.clipPath],
          backgroundColor: [from.backgroundColor, to.backgroundColor],
        },
        SPRING_SURFACE,
      ),
      // 縮みながら紙になり、形がほぼ重なったところで外して下の本物の部品を見せる
      animate(surface, { opacity: 1 }, TRANSITION.exit).then(() =>
        animate(
          surface,
          { opacity: 0 },
          { ...TRANSITION.enter, delay: isBare ? 0 : DURATION.enter - DURATION.exit },
        ),
      ),
    ])
  } finally {
    layer.remove()
  }
}
