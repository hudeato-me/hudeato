import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'
import { wordRenderKey } from '~/hooks/use-words'
import { useWindowRange } from '~/hooks/use-window-range'
import { cn } from '~/lib/cn'
import type { Word } from '~/types'
import { ROW_HEIGHT, WordRow, type RowActions } from './WordRow'

export interface WordListHandle {
  /** その行を画面内に入れて、フォーカスを移す */
  reveal: (wordId: string) => void
}

/** 高さの揃った行を、画面に入る分だけ描く一覧 */
export function WordList({
  words,
  isDesktop,
  activeId,
  openId,
  selecting,
  selected,
  actions,
  topInset,
  ref,
}: {
  words: Word[]
  isDesktop: boolean
  activeId: string | null
  openId: string | null
  selecting: boolean
  selected: ReadonlySet<string>
  actions: Omit<RowActions, 'register'>
  /** 上に貼りついている道具の下端(px)。行をここより下に出す */
  topInset: () => number
  ref?: Ref<WordListHandle>
}) {
  const rowHeight = isDesktop ? ROW_HEIGHT.desktop : ROW_HEIGHT.mobile
  const containerRef = useRef<HTMLUListElement>(null)
  const { start, end } = useWindowRange(containerRef, words.length, rowHeight)
  const buttonsRef = useRef(new Map<string, HTMLButtonElement>())
  const wantedFocusRef = useRef<string | null>(null)

  const actionsRef = useRef(actions)
  actionsRef.current = actions
  // 行を描き直さずに済むよう、行へ渡す操作は同じ参照のままにする
  const stableRef = useRef<RowActions>(null)
  stableRef.current ??= {
    open: (word) => actionsRef.current.open(word),
    toggleSelect: (word, range) => actionsRef.current.toggleSelect(word, range),
    toggleMastered: (word) => actionsRef.current.toggleMastered(word),
    remove: (word) => actionsRef.current.remove(word),
    retry: (word) => actionsRef.current.retry(word),
    focus: (word) => actionsRef.current.focus(word),
    register: (wordId, element) => {
      if (element) buttonsRef.current.set(wordId, element)
      else buttonsRef.current.delete(wordId)
    },
  }

  useImperativeHandle(
    ref,
    () => ({
      reveal: (wordId) => {
        const index = words.findIndex((word) => word.id === wordId)
        const container = containerRef.current
        if (index < 0 || !container) return
        const top = container.getBoundingClientRect().top + index * rowHeight
        const upper = topInset()
        const lower = window.innerHeight - (isDesktop ? 16 : 96)
        if (top < upper) window.scrollBy(0, top - upper)
        else if (top + rowHeight > lower) window.scrollBy(0, top + rowHeight - lower)
        const button = buttonsRef.current.get(wordId)
        if (button) button.focus({ preventScroll: true })
        // まだ描いていない行は、描いた直後に移る
        else wantedFocusRef.current = wordId
      },
    }),
    [words, rowHeight, isDesktop, topInset],
  )

  useLayoutEffect(() => {
    const wordId = wantedFocusRef.current
    const button = wordId ? buttonsRef.current.get(wordId) : undefined
    if (!button) return
    wantedFocusRef.current = null
    button.focus({ preventScroll: true })
  })

  const activeIndex = activeId ? words.findIndex((word) => word.id === activeId) : -1
  const indexes: number[] = []
  for (let index = start; index < end; index++) indexes.push(index)
  // 現在地の行は画面の外でも残し、フォーカスを失わないようにする
  if (activeIndex >= 0 && (activeIndex < start || activeIndex >= end)) {
    indexes.push(activeIndex)
    indexes.sort((a, b) => a - b)
  }

  return (
    <ul ref={containerRef} className="relative" style={{ height: words.length * rowHeight }}>
      {indexes.map((index) => {
        const word = words[index]
        return (
          <li
            key={wordRenderKey(word.id)}
            aria-setsize={words.length}
            aria-posinset={index + 1}
            data-row-shift
            className={cn(
              'absolute inset-x-0 top-0 transition-transform duration-(--motion-enter) ease-out',
              index < words.length - 1 && 'border-b border-line',
            )}
            style={{ height: rowHeight, transform: `translateY(${index * rowHeight}px)` }}
          >
            <WordRow
              word={word}
              isDesktop={isDesktop}
              isActive={word.id === activeId}
              isOpen={word.id === openId}
              isTabStop={activeIndex >= 0 ? index === activeIndex : index === start}
              selecting={selecting}
              selected={selected.has(word.id)}
              actions={stableRef.current!}
            />
          </li>
        )
      })}
    </ul>
  )
}
