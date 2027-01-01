import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Sheet } from '~/components/ui/Sheet'
import { editStoreFor } from '~/lib/words/edit-client'
import { WordPanel } from './WordPanel'
import { useTallWhileWritten } from './WordPanelHost'

/** URL に載せずに詳細を重ねる（学習の途中で直すときなど） */
export function WordSheet({
  wordSetId,
  wordId,
  onClose,
}: {
  wordSetId: string
  /** null で閉じる */
  wordId: string | null
  /** 閉じて、直した内容の保存も終わった */
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [isClosing, setClosing] = useState(false)
  // 閉じる動きの間も中身を保つ
  const lastIdRef = useRef(wordId)
  if (wordId) lastIdRef.current = wordId
  const shownId = lastIdRef.current

  useEffect(() => setClosing(false), [wordId])
  const tall = useTallWhileWritten(wordSetId, wordId)

  const close = () => {
    const id = wordId
    setClosing(true)
    // 書きかけの欄が焦点を失って保存を始めるのを待ってから、呼び出し側に知らせる
    setTimeout(() => {
      void (id ? editStoreFor(queryClient).settled(id) : Promise.resolve()).then(onClose)
    }, 0)
  }

  return (
    <Sheet open={!!wordId && !isClosing} onClose={close} title="言葉の詳細" hideTitle width="lg" tall={tall}>
      {shownId && (
        <div className="lg:pt-3">
          <WordPanel key={shownId} wordSetId={wordSetId} wordId={shownId} variant="sheet" onClose={close} />
        </div>
      )}
    </Sheet>
  )
}
