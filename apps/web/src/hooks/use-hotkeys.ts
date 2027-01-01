import { useEffect, useRef } from 'react'
import { hasOpenOverlay } from '~/lib/overlay-stack'

export type HotkeyMap = Record<string, (event: KeyboardEvent) => void>

export interface HotkeyOptions {
  enabled?: boolean
  /** ダイアログやシートが開いていても動かす（その中で使うショートカット） */
  allowInOverlay?: boolean
  /** 押しっぱなしで繰り返す（J/K の移動など） */
  allowRepeat?: boolean
}

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.closest('input, textarea, select, [role="textbox"], [role="combobox"]') !== null)

// Enter と Space は、フォーカス中のボタンやリンクを押す操作を優先する
const isPressable = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest('button, a, summary, [role="button"]') !== null

function matches(combo: string, event: KeyboardEvent): boolean {
  const parts = combo.toLowerCase().split('+')
  const key = parts[parts.length - 1]
  const hasMod = parts.includes('mod')
  const pressedMod = event.metaKey || event.ctrlKey
  if (hasMod !== pressedMod) return false
  if (parts.includes('alt') !== event.altKey) return false
  // '?' のように Shift を押して打つ記号は、Shift の有無を問わない
  const isSymbol = key.length === 1 && !/[a-z0-9]/.test(key)
  if (!isSymbol && parts.includes('shift') !== event.shiftKey) return false
  const pressed = event.key === ' ' ? 'space' : event.key.toLowerCase()
  return pressed === key
}

/**
 * 画面全体のキーボードショートカット。
 * キーは 'n' / 'mod+k' / 'shift+enter' / 'escape' / '?' のように書く（mod は ⌘ か Ctrl）。
 * 入力中は mod を含むものだけが動き、IME の変換中は何も動かない。
 */
export function useHotkeys(hotkeys: HotkeyMap, options: HotkeyOptions = {}) {
  const { enabled = true, allowInOverlay = false, allowRepeat = false } = options
  const hotkeysRef = useRef(hotkeys)
  hotkeysRef.current = hotkeys

  useEffect(() => {
    if (!enabled) return
    const handleKeyDown = (event: KeyboardEvent) => {
      // keyCode 229 は、isComposing が立たないブラウザの変換中のキー
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
      if (event.repeat && !allowRepeat) return
      if (!allowInOverlay && hasOpenOverlay()) return

      for (const [combo, handler] of Object.entries(hotkeysRef.current)) {
        if (!matches(combo, event)) continue
        const usesMod = combo.toLowerCase().startsWith('mod+')
        if (!usesMod && isEditable(event.target)) return
        if (/(^|\+)(enter|space)$/i.test(combo) && isPressable(event.target)) return
        event.preventDefault()
        handler(event)
        return
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enabled, allowInOverlay, allowRepeat])
}
