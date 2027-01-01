import { useEffect, useState } from 'react'
import { useTopModal } from '~/lib/overlay-stack'

/**
 * 画面のいちばん手前に重ねる層の置き場所。モーダルの外は操作できず背面に隠れるため、
 * 開いている間は一番手前のダイアログの中へ移す。要素そのものを移すので、
 * 中で動いているものは作り直されない。
 */
export function useOverlayHost(): HTMLElement | null {
  const modal = useTopModal()
  const [host, setHost] = useState<HTMLElement | null>(null)

  useEffect(() => {
    const element = document.createElement('div')
    element.dataset.overlayHost = ''
    // 置き場所そのものは、移した先の並びに影響させない
    element.style.display = 'contents'
    setHost(element)
    return () => element.remove()
  }, [])

  useEffect(() => {
    if (host) (modal ?? document.body).appendChild(host)
  }, [host, modal])

  return host
}
