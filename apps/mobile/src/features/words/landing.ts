// 集めた紙片が飛んでいく先。画面は自分の場所を登録し、
// 集める画面は閉じるときにその位置を測って紙片を運ぶ。
import { useCallback, useMemo } from 'react'
import type { View } from 'react-native'
import { haptics } from '~/lib/haptics'
import { createStore, useStore } from '~/lib/store'

export type Rect = { x: number; y: number; width: number; height: number }

export type FlightPlan = {
  id: string
  text: string
  /** 言葉の文字の左上と行の高さ（画面の座標） */
  from: Rect
  to: Rect
  fromSize: number
  toSize: number
  /** 長い距離を運ぶときは、放つ前に少し引いて行き先を予告する */
  pull?: boolean
  /** 行き先に本物の言葉が無い（タブの中へしまう） */
  intoIcon?: boolean
  onArrive: () => void
}

type LandingState = {
  /** 空中にある言葉。着くまで、行き先の本物は隠しておく */
  flying: string | null
  /** いま着いた言葉。その言葉が一度だけ沈む */
  landed: string | null
  flights: readonly FlightPlan[]
}

/** 言葉が沈んで戻るまで */
const LANDED_MS = 900

export function createLandingStore() {
  const store = createStore<LandingState>({ flying: null, landed: null, flights: [] })
  let timer: ReturnType<typeof setTimeout> | undefined

  /** 紙片が着いた。手応えを返し、言葉を沈ませる */
  const land = (wordId: string) => {
    haptics.land()
    clearTimeout(timer)
    store.set((state) => ({ ...state, flying: null, landed: wordId }))
    timer = setTimeout(() => store.set((state) => ({ ...state, landed: null })), LANDED_MS)
  }

  return {
    ...store,
    anchors: new Map<string, View>(),
    land,

    /** 空を飛ばす。flying を渡すと、着くまで行き先の言葉を隠す */
    fly(plan: FlightPlan, flying?: string) {
      store.set((state) => ({
        ...state,
        flying: flying ?? state.flying,
        flights: [...state.flights.filter((item) => item.id !== plan.id), plan],
      }))
    },

    finishFlight(id: string) {
      const plan = store.get().flights.find((item) => item.id === id)
      if (!plan) return
      store.set((state) => ({ ...state, flights: state.flights.filter((item) => item.id !== id) }))
      plan.onArrive()
    },
  }
}

export type LandingStore = ReturnType<typeof createLandingStore>

export const anchorKey = (screen: string, wordId: string) => `${screen}:${wordId}`
export const tabAnchorKey = (route: string) => `tab:${route}`

export const useFlights = (landing: LandingStore) => useStore(landing, (state) => state.flights)

export const measureRect = (view: View | null | undefined): Promise<Rect | null> =>
  new Promise((resolve) => {
    if (!view) return resolve(null)
    view.measureInWindow((x, y, width, height) =>
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null),
    )
  })

/** 一覧やホームの言葉1件ぶんの着地点。 */
export function useLandingTarget(landing: LandingStore, screen: string, wordId: string) {
  const isFlying = useStore(
    landing,
    useMemo(() => (state: LandingState) => state.flying === wordId, [wordId]),
  )
  const justLanded = useStore(
    landing,
    useMemo(() => (state: LandingState) => state.landed === wordId, [wordId]),
  )
  const ref = useCallback(
    (view: View | null) => {
      const key = anchorKey(screen, wordId)
      if (view) landing.anchors.set(key, view)
      else landing.anchors.delete(key)
    },
    [landing, screen, wordId],
  )
  return { ref, isFlying, justLanded }
}
