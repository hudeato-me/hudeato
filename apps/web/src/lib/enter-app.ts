import { animate } from 'motion/react'
import { DURATION, prefersReducedMotion, SPRING_SURFACE, TRANSITION } from '~/lib/motion'

// ログインから中へ入るまでを、1枚の紙のままに見せる。
// 画面の切り替えの間だけ紙の面を上に敷き、それをアプリの部品の形へ移してから外す。
// React の外に置くので、経路が変わっても動き続ける

/** 紙が移る先（サイドバー・下部ナビ・案内のカード） */
const TARGET = '[data-enter-target]'
// これ以上かかるときは、形を移さずに下の画面を見せる
const TARGET_WAIT_MS = 1500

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

const waitForTarget = () =>
  new Promise<Element | undefined>((resolve) => {
    const startedAt = performance.now()
    const look = () => {
      const target = findTarget()
      if (target || performance.now() - startedAt > TARGET_WAIT_MS) resolve(target)
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })

const createSheet = (className: string) => {
  const element = document.createElement('div')
  element.className = className
  element.style.cssText = 'position:absolute;inset:0;opacity:0;'
  return element
}

/**
 * sheet（ログイン画面の紙の面）を残したまま navigate し、行き先の部品へ移す。
 */
export async function enterApp(navigate: () => unknown, sheet: Element | null) {
  if (!sheet || prefersReducedMotion()) {
    await navigate()
    return
  }
  const from = shapeOf(sheet)
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.dataset.enterApp = ''
  layer.style.cssText = 'position:fixed;inset:0;z-index:400;pointer-events:none;'
  // 下地は文字を紙に戻し、面は形だけを残す
  const ground = createSheet('bg-paper')
  const surface = createSheet('paper-grain')
  surface.style.clipPath = from.clipPath
  surface.style.backgroundColor = from.backgroundColor
  layer.append(ground, surface)
  document.body.append(layer)

  try {
    await Promise.all([
      animate(ground, { opacity: 1 }, TRANSITION.exit),
      animate(surface, { opacity: 1 }, TRANSITION.exit),
    ])
    await navigate()
    const target = await waitForTarget()
    if (!target) {
      await animate(layer, { opacity: 0 }, TRANSITION.enter)
      return
    }
    const to = shapeOf(target)
    // 地の無い部品（紙片の並び）へは、中身を隠さないよう、移りながら薄れる
    const isBare = to.backgroundColor === 'rgba(0, 0, 0, 0)'
    if (isBare) to.backgroundColor = from.backgroundColor
    void animate(ground, { opacity: 0 }, TRANSITION.enter)
    await Promise.all([
      animate(
        surface,
        {
          clipPath: [from.clipPath, to.clipPath],
          backgroundColor: [from.backgroundColor, to.backgroundColor],
        },
        SPRING_SURFACE,
      ),
      // 形がほぼ重なったところで面を外し、下の本物の部品を見せる
      animate(surface, { opacity: 0 }, { ...TRANSITION.enter, delay: isBare ? 0 : DURATION.enter }),
    ])
  } finally {
    layer.remove()
  }
}
