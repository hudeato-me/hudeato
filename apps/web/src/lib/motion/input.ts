// 直前の操作がキーボードか、指・マウスかを覚えておく。
// キーボードから起こした開閉や移動は動かさない（何十回も繰り返す操作を待たせない）

export type InputModality = 'keyboard' | 'pointer'

export interface KeyInput {
  key: string
  isComposing?: boolean
  keyCode?: number
  metaKey?: boolean
  ctrlKey?: boolean
}

// 入力欄の中でも、操作として扱うキー
const COMMAND_KEYS = new Set([
  'Enter',
  'Escape',
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
])
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'])

/** このキー入力で起点がキーボードに移るか。移らなければ null */
export function modalityForKey(
  event: KeyInput,
  context: { editable: boolean; touch: boolean },
): InputModality | null {
  // IME の変換中と、ソフトキーボードの文字入力（keyCode 229）は数えない
  if (event.isComposing || event.keyCode === 229 || event.key === 'Unidentified') return null
  if (MODIFIER_KEYS.has(event.key)) return null
  if (!context.editable || event.metaKey || event.ctrlKey) return 'keyboard'
  // 文章を打っているだけでは変えない。指で操作中の確定キーはソフトキーボードのもの
  if (!COMMAND_KEYS.has(event.key) || context.touch) return null
  return 'keyboard'
}

let modality: InputModality = 'pointer'
let lastPointer: { x: number; y: number; at: number; type: string } | null = null

const setModality = (next: InputModality) => {
  modality = next
  // CSS で動かす面も同じ判断を使えるようにする
  document.documentElement.dataset.input = next
}

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest('input, textarea, select') !== null)

if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (event) => {
      const next = modalityForKey(event, {
        editable: isEditable(event.target),
        touch: lastPointer?.type === 'touch',
      })
      if (next) setModality(next)
    },
    true,
  )
  window.addEventListener(
    'pointerdown',
    (event) => {
      lastPointer = {
        x: event.clientX,
        y: event.clientY,
        at: performance.now(),
        type: event.pointerType,
      }
      setModality('pointer')
    },
    true,
  )
}

export const inputModality = () => modality
export const isKeyboardInput = () => modality === 'keyboard'

// これより前に押した場所は、今開く面の出どころとは考えない
const ORIGIN_MEMORY_MS = 800

/** 直前に押した場所。面をそこから出すために使う。無ければ null */
export function lastPressPoint(): { x: number; y: number } | null {
  if (!lastPointer || modality === 'keyboard') return null
  return performance.now() - lastPointer.at < ORIGIN_MEMORY_MS ? lastPointer : null
}
