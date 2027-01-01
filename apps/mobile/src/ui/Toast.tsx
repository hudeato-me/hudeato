import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, AppState, Platform, Pressable, StyleSheet, View } from 'react-native'
import Animated, { Keyframe, ReduceMotion, useReducedMotion } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FullWindowOverlay } from 'react-native-screens'
import { haptics } from '~/lib/haptics'
import { DURATION, EASE_IN, EASE_OUT } from '~/lib/motion'
import { colors, CONTENT_MAX_WIDTH, radius, shadow, space, TOUCH_TARGET } from '~/theme'
import { Text } from './Text'

type ToastOptions = {
  /** 同じ id で出すと置き換わる */
  id?: string
  message: string
  tone?: 'neutral' | 'success' | 'danger'
  action?: { label: string; onAction: () => void }
  /** 操作ボタンを押さずに閉じたとき（時間切れ・次の通知への交代・取り下げ） */
  onClose?: () => void
}

type ToastApi = {
  show: (options: ToastOptions) => string
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

const VISIBLE_MS = 3500
// 操作があるときは、読んで押す時間を足す
const VISIBLE_WITH_ACTION_MS = 6000
// タブバーや画面下の主ボタンに重ならない高さ
const BOTTOM_OFFSET = 68

type ActiveToast = ToastOptions & { id: string }

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ActiveToast | null>(null)
  const current = useRef<ActiveToast | null>(null)
  const sequence = useRef(0)

  // 表示中の通知を入れ替える。別の通知に替わったら、前の通知は閉じたことにする
  const replace = useCallback((next: ActiveToast | null) => {
    const previous = current.current
    current.current = next
    setToast(next)
    if (previous && previous.id !== next?.id) previous.onClose?.()
  }, [])

  // 操作ボタンで閉じるときは onClose を呼ばない
  const consume = useCallback((id: string) => {
    if (current.current?.id !== id) return
    current.current = null
    setToast(null)
  }, [])

  const show = useCallback(
    (options: ToastOptions) => {
      const id = options.id ?? `toast-${++sequence.current}`
      if (options.tone === 'danger') haptics.error()
      else if (options.tone === 'success') haptics.success()
      AccessibilityInfo.announceForAccessibility(options.message)
      replace({ ...options, id })
      return id
    },
    [replace],
  )

  const dismiss = useCallback(
    (id: string) => {
      if (current.current?.id === id) replace(null)
    },
    [replace],
  )

  // 画面を離れている間は時間を進めない。戻ってから読んで押せるようにする
  useEffect(() => {
    if (!toast) return
    let remaining = toast.action ? VISIBLE_WITH_ACTION_MS : VISIBLE_MS
    let startedAt = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(
      () => dismiss(toast.id),
      remaining,
    )
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active' && timer === undefined) {
        startedAt = Date.now()
        timer = setTimeout(() => dismiss(toast.id), remaining)
      } else if (status !== 'active' && timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
        remaining -= Date.now() - startedAt
      }
    })
    return () => {
      subscription.remove()
      clearTimeout(timer)
    }
  }, [toast, dismiss])

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Viewport toastId={toast?.id}>
        {/* 同じ内容の出し直しは入れ替えず、その場で時間だけ数え直す */}
        {toast && <ToastCard key={toast.id} toast={toast} consume={consume} />}
      </Viewport>
    </ToastContext.Provider>
  )
}

// 下の紙片として 8px だけ持ち上がる。去るときは上に次の1枚を残して奥へ引く
const ENTER = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 8 }, { scale: 1 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: EASE_OUT },
}).duration(220)
const EXIT = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  100: { opacity: 0, transform: [{ translateY: 6 }, { scale: 0.96 }], easing: EASE_IN },
}).duration(160)
const FADE_ENTER = new Keyframe({ 0: { opacity: 0 }, 100: { opacity: 1 } })
  .duration(DURATION.exit)
  .reduceMotion(ReduceMotion.Never)
const FADE_EXIT = new Keyframe({ 0: { opacity: 1 }, 100: { opacity: 0 } })
  .duration(DURATION.dismiss)
  .reduceMotion(ReduceMotion.Never)

// iOS ではモーダルで開いた画面の上にも出るように、最前面のウィンドウに置く
function Viewport({ toastId, children }: { toastId?: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets()
  // 出すたびに載せ直して、後から開いたモーダルより上にする。消える動きの間は残す
  const [overlayId, setOverlayId] = useState(toastId)
  if (toastId && toastId !== overlayId) setOverlayId(toastId)

  useEffect(() => {
    if (toastId) return
    const timer = setTimeout(() => setOverlayId(undefined), DURATION.enter)
    return () => clearTimeout(timer)
  }, [toastId])

  const content = (
    <View pointerEvents="box-none" style={[styles.viewport, { bottom: insets.bottom + BOTTOM_OFFSET }]}>
      {children}
    </View>
  )
  if (Platform.OS !== 'ios') return content
  if (!overlayId) return null
  return (
    // 既定のままだと VoiceOver がトーストの外を読めなくなる
    <FullWindowOverlay key={overlayId} unstable_accessibilityContainerViewIsModal={false}>
      {content}
    </FullWindowOverlay>
  )
}

function ToastCard({ toast, consume }: { toast: ActiveToast; consume: (id: string) => void }) {
  const { action } = toast
  const reduceMotion = useReducedMotion()
  return (
    <Animated.View
      entering={reduceMotion ? FADE_ENTER : ENTER}
      exiting={reduceMotion ? FADE_EXIT : EXIT}
      style={[styles.toast, toast.tone === 'danger' && styles.danger]}
    >
      <Text variant="label" tone="paper" style={styles.message} maxFontSizeMultiplier={1.6}>
        {toast.message}
      </Text>
      {action && (
        <Pressable
          accessibilityRole="button"
          style={styles.action}
          onPress={() => {
            haptics.press()
            consume(toast.id)
            action.onAction()
          }}
        >
          <Text variant="label" tone="paper" style={styles.actionLabel} maxFontSizeMultiplier={1.6}>
            {action.label}
          </Text>
        </Pressable>
      )}
    </Animated.View>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('ToastProvider の中で使ってください')
  return context
}

const styles = StyleSheet.create({
  viewport: { position: 'absolute', left: space(4), right: space(4), height: 0 },
  toast: {
    // 入れ替わりの間は2枚が同じ場所に重なる
    position: 'absolute',
    bottom: 0,
    alignSelf: 'center',
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    borderRadius: radius.card,
    backgroundColor: colors.ink,
    boxShadow: shadow.float,
  },
  danger: { backgroundColor: colors.dangerStrong },
  message: { flex: 1, fontWeight: '400' },
  action: { minHeight: TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: space(2) },
  actionLabel: { textDecorationLine: 'underline' },
})
