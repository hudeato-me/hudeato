import { useEffect, useRef } from 'react'
import { surfaceStack, type CloseSurface } from '~/lib/surface-history'

/**
 * 開いている間、ブラウザの「戻る」を「この面を閉じる」にする。
 * ModalLayer（Dialog・Sheet・パレット）は自分で呼ぶので、ネイティブの dialog を
 * 使わない独自の面だけで呼ぶ。onBack は閉じる処理を呼び、閉じられないときは false を返す。
 */
export function useSurfaceHistory(isOpen: boolean, onBack: CloseSurface) {
  const onBackRef = useRef(onBack)
  onBackRef.current = onBack

  useEffect(() => {
    if (!isOpen) return
    return surfaceStack().open(() => onBackRef.current())
  }, [isOpen])
}
