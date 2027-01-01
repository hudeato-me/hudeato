import { useCallback, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useOverlayHost } from '~/hooks/use-overlay-host'
import { flightController, type FlightRequest, type FlightTargetKind } from '~/lib/flight/controller'

export type { FlightRequest, FlightTargetKind }

/** 言葉の場所（一覧の行や詳細の見出し）の id。key は wordRenderKey(word.id) か CompletionHandle.key */
export const wordFlightId = (key: string) => `word:${key}`

/** しまわれる先（下部ナビとサイドバーの「一覧」）の id */
export const SHELF_FLIGHT_ID = 'shelf'

/** 紙片を描く層。画面に1つだけ置く */
export function FlightLayer() {
  const host = useOverlayHost()
  const layerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!host) return
    flightController.setLayer(layerRef.current)
    return () => flightController.setLayer(null)
  }, [host])

  if (!host) return null
  return createPortal(
    <div ref={layerRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[310] overflow-hidden" />,
    host,
  )
}

/** 紙片を飛ばす */
export function useFlight() {
  return { launch: flightController.launch }
}

/**
 * 着地先の要素に付ける ref。slot は文字そのものの要素（inline-block）に付ける。
 */
export function useFlightTarget(id: string | null | undefined, kind: FlightTargetKind = 'slot') {
  return useCallback(
    (element: Element | null) => {
      if (!element || !id) return
      return flightController.register(id, element, kind)
    },
    [id, kind],
  )
}
