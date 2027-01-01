import { useEffect, useRef } from 'react'
import type { Text } from 'react-native'
import { InkText } from '../InkText'
import type { SelectableTextProps } from './SelectableText'

export function SelectableText({ children, writing, onSelect, style }: SelectableTextProps) {
  const ref = useRef<Text>(null)
  const selected = useRef<string | null>(null)

  useEffect(() => {
    const onChange = () => {
      const node = ref.current as unknown as Node | null
      const selection = window.getSelection()
      const isInside =
        !!node &&
        !!selection?.anchorNode &&
        node.contains(selection.anchorNode) &&
        node.contains(selection.focusNode)
      const next = isInside ? selection.toString().trim() || null : null
      // ほかの文章の選択は、その文章が知らせる
      if (next !== selected.current) {
        selected.current = next
        onSelect(next)
      }
    }
    document.addEventListener('selectionchange', onChange)
    return () => document.removeEventListener('selectionchange', onChange)
  }, [onSelect])

  return (
    <InkText
      ref={ref}
      text={children}
      writing={writing}
      selectable
      variant="label"
      tone="soft"
      style={style}
    />
  )
}
