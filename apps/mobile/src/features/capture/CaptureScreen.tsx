// 集める画面。下からせり上がる1枚の紙に言葉を書くと、紙片になって積まれ、
// AI が意味を書き添える。閉じると、最新の紙片が一覧やホームの自分の場所へ移る。
import { WORD_TEXT_MAX_LENGTH } from '@hudeato/schema'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type TextStyle,
} from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import {
  isWriting,
  LIMIT_MESSAGE,
  normalizeWord,
  type Capture,
  type CaptureStore,
} from '~/features/words/capture-store'
import { anchorKey, measureRect, tabAnchorKey, type Rect } from '~/features/words/landing'
import { OfflineNotice } from '~/features/words/OfflineNotice'
import { SourceView } from '~/features/words/SourceView'
import { useWordsStores } from '~/features/words/WordsProvider'
import { client, parseResponse } from '~/lib/api-client'
import { haptics } from '~/lib/haptics'
import { DURATION, EASE_IN, fade, SPRING_SURFACE } from '~/lib/motion'
import { useStore } from '~/lib/store'
import { colors, fonts, radius, SCREEN_PADDING, shadow, space, TOUCH_TARGET } from '~/theme'
import { Button } from '~/ui/Button'
import { Icon } from '~/ui/Icon'
import { IconButton } from '~/ui/IconButton'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'
import { useToast } from '~/ui/Toast'
import {
  Attachments,
  placeName,
  releasePhoto,
  type PhotoDraft,
  type PlaceDraft,
} from './Attachments'
import { CaptureSlip, SLIP_WORD_LINE, SLIP_WORD_SIZE } from './CaptureSlip'

const INPUT_SIZE = 34
const INPUT_LINE = 46
const LOOKUP_DEBOUNCE_MS = 350
const WIDE_BREAKPOINT = 700
const TAB_BAR_HEIGHT = 56

type CaptureParams = { text?: string; url?: string; title?: string; context?: string }

/** 出会った文脈（出典欄に残す）。選択を含む一文・ページ名・URL の順 */
function sourceFromParams({ context, title, url }: CaptureParams) {
  const parts = [context?.trim() ? `「${context.trim()}」` : null, title?.trim(), url?.trim()]
  return parts.filter(Boolean).join('\n') || null
}

export function CaptureScreen() {
  const params = useLocalSearchParams<CaptureParams>()
  const navigation = useNavigation()
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const reduceMotion = useReducedMotion()
  const toast = useToast()
  const { captures, landing, captureDraft } = useWordsStores()
  const { selectedSet, wordSets, selectWordSet, status } = useWordSets()
  const setId = selectedSet?.id
  const isWide = window.width >= WIDE_BREAKPOINT

  const restored = params.text ? null : captureDraft.get()
  const [text, setText] = useState(params.text ?? restored?.text ?? '')
  const [source, setSource] = useState(() => sourceFromParams(params) ?? restored?.source ?? null)
  const [photo, setPhoto] = useState<PhotoDraft | null>(null)
  const [place, setPlace] = useState<PlaceDraft>({ status: 'idle' })
  // この画面で集めた言葉（新しい順）。前に保存できなかったものも引き続き見せる
  const [keys, setKeys] = useState<string[]>([])
  const [airborne, setAirborne] = useState<string | null>(null)
  // 飛び立つ直前の言葉。入力欄を空にしてから飛び立つまで、同じ場所に残して瞬きを防ぐ
  const [departing, setDeparting] = useState<string | null>(null)
  const [landed, setLanded] = useState<string | null>(null)
  const [isPickingSet, setPickingSet] = useState(false)
  const [isClosing, setClosing] = useState(false)
  const [inputHeight, setInputHeight] = useState(INPUT_LINE)

  // 開いたまま別のリンクを受け取ったら、その言葉に差し替える
  const linkKey = [params.text, params.context, params.title, params.url].join('\n')
  const [shownLink, setShownLink] = useState(linkKey)
  if (shownLink !== linkKey) {
    setShownLink(linkKey)
    if (params.text) {
      setText(params.text)
      setSource(sourceFromParams(params))
    }
  }

  const word = text.trim()
  const isTooLong = word.length > WORD_TEXT_MAX_LENGTH
  const lookup = useLookup(setId, isTooLong ? '' : word)
  const sessionCaptures = useStore(captures, (state) => state)
  // 送れなかった言葉は、開き直しても（アプリを開き直しても）ここに並べる
  const missing = [...sessionCaptures.values()]
    .filter((item) => item.phase === 'failed' && !keys.includes(item.key))
    .map((item) => item.key)
  if (missing.length > 0) setKeys([...keys, ...missing])
  const shownKeys = keys.filter((key) => sessionCaptures.has(key))
  const collectedHere = [...sessionCaptures.values()].find(
    (item) =>
      item.setId === setId && item.wordId && normalizeWord(item.text) === normalizeWord(word),
  )
  const existingId = word ? (lookup.data?.existing?.id ?? collectedHere?.wordId) : undefined
  const canSubmit = !!word && !isTooLong && !!setId

  const inputRef = useRef<TextInput>(null)
  const surfaceRef = useRef<View>(null)
  const inputBoxRef = useRef<View>(null)
  const slipRefs = useRef(new Map<string, View>())
  const departureRef = useRef<{ key: string; from: Rect } | null>(null)

  // 書きかけは打つたびに残す（閉じても、アプリが終わっても、次に開くとそのまま）
  const isTouched = useRef(!!params.text)
  useEffect(() => {
    if (text || source) isTouched.current = true
    if (isTouched.current) captureDraft.set({ text, source })
  }, [captureDraft, text, source])
  // 起動してすぐ開いたときは、端末から読めてから戻す
  useEffect(() => {
    void captureDraft.ready.then(() => {
      const draft = captureDraft.get()
      if (!draft || isTouched.current) return
      setText(draft.text)
      setSource(draft.source)
    })
  }, [captureDraft])
  const photoRef = useRef(photo)
  useEffect(() => {
    photoRef.current = photo
  }, [photo])
  useEffect(() => () => releasePhoto(photoRef.current), [])

  // ---- 出入り ----
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = reduceMotion ? fade(1) : withSpring(1, SPRING_SURFACE)
  }, [progress, reduceMotion])

  const leaveRef = useRef(false)
  const travel = isWide ? 40 : window.height

  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }))
  const surfaceStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: progress.value }
      : {
          opacity: isWide ? progress.value : 1,
          transform: [{ translateY: (1 - progress.value) * travel }],
        },
  )

  /** 最新の紙片を、一覧やホームの自分の場所（見えていなければタブ）へ移す */
  const sendToPlace = useCallback(
    async (capture: Capture & { wordId: string }, tab: string) => {
      const slip = await measureRect(slipRefs.current.get(capture.key))
      if (!slip || reduceMotion) return landing.land(capture.wordId)
      // 紙片の言葉は、ここから飛び立つ
      setAirborne(capture.key)
      // 言葉が並ぶのはホームと一覧だけ。ほかのタブからはホームのアイコンへしまう
      const anchors = tab === 'list' ? ['list'] : tab === 'index' ? ['cascade', 'recent'] : []
      const bottom = window.height - TAB_BAR_HEIGHT - insets.bottom
      let target: Rect | null = null
      for (const anchor of anchors) {
        const rect = await measureRect(landing.anchors.get(anchorKey(anchor, capture.wordId)))
        if (rect && rect.y >= insets.top && rect.y + rect.height <= bottom) {
          target = rect
          break
        }
      }
      const icon = target
        ? null
        : await measureRect(landing.anchors.get(tabAnchorKey(tab === 'list' ? 'list' : 'index')))
      if (!target && !icon) {
        setAirborne(null)
        return landing.land(capture.wordId)
      }
      const from = { ...slip, height: SLIP_WORD_LINE }
      landing.fly(
        {
          id: `place-${capture.wordId}`,
          text: capture.text,
          from,
          fromSize: SLIP_WORD_SIZE,
          // 行き先の文字の大きさは、高さから割り出す
          to: target ?? { ...icon!, x: icon!.x + icon!.width / 2 - 8 },
          toSize: target ? (target.height / SLIP_WORD_LINE) * SLIP_WORD_SIZE : 8,
          intoIcon: !target,
          pull: true,
          onArrive: () => landing.land(capture.wordId),
        },
        target ? capture.wordId : undefined,
      )
    },
    [landing, reduceMotion, window.height, insets.top, insets.bottom],
  )

  const close = useCallback(
    async (leave: () => void, { sendWord = true } = {}) => {
      if (leaveRef.current) return
      setClosing(true)
      setPickingSet(false)
      Keyboard.dismiss()
      leaveRef.current = true
      const latest = keys[0] ? captures.get().get(keys[0]) : undefined
      const routes = navigation.getState()?.routes
      const below = routes?.[routes.length - 2]
      const tabs = below?.name === '(tabs)' ? below.state : undefined
      const tab = tabs?.routes[tabs.index ?? 0]?.name
      if (sendWord && below?.name === '(tabs)' && latest?.wordId && latest.phase !== 'duplicate') {
        await sendToPlace(latest as Capture & { wordId: string }, tab ?? 'index')
      }
      const finish = (finished?: boolean) => {
        'worklet'
        if (finished) scheduleOnRN(leave)
      }
      progress.value = reduceMotion
        ? fade(0, DURATION.dismiss, finish)
        : withTiming(0, { duration: isWide ? DURATION.exit : 180, easing: EASE_IN }, finish)
    },
    [keys, captures, navigation, sendToPlace, progress, reduceMotion, isWide],
  )

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back()
    else router.replace('/')
  }, [])
  const dismiss = useCallback(() => void close(goBack), [close, goBack])

  // 端末の戻る操作も、同じ閉じ方にする
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        if (leaveRef.current) return
        event.preventDefault()
        void close(() => navigation.dispatch(event.data.action))
      }),
    [navigation, close],
  )

  const openWord = (wordId: string) => {
    if (!setId) return
    void close(() => router.replace({ pathname: '/word/[id]', params: { id: wordId, setId } }), {
      sendWord: false,
    })
  }

  // 閉じたあとに保存できなかった言葉は、通知で知らせて書いた内容を失わせない
  useEffect(
    () => () => {
      for (const capture of captures.get().values()) {
        if (capture.phase === 'saving') watchAfterClose(captures, capture.key, toast)
      }
    },
    [captures, toast],
  )

  // ---- 集める ----
  const submit = async () => {
    if (!canSubmit) {
      if (!word) inputRef.current?.focus()
      return
    }
    if (existingId) {
      haptics.warning()
      openWord(existingId)
      return
    }
    const from = reduceMotion ? null : await measureRect(inputBoxRef.current)
    haptics.press()
    const key = captures.submit({
      setId: setId!,
      text: word,
      source,
      locationLabel: placeName(place),
      photo: photo
        ? {
            source: { uri: photo.uri, width: photo.width, height: photo.height },
            upload: photo.upload,
          }
        : null,
    })
    if (from) {
      departureRef.current = { key, from: { ...from, height: INPUT_LINE } }
      setAirborne(key)
      setDeparting(word)
    }
    setKeys((current) => [key, ...current.filter((item) => item !== key)])
    // 写真は1語だけのもの。場所は同じ場所で続けて集めることが多いので残す
    photoRef.current = null
    setText('')
    setSource(null)
    setPhoto(null)
    setInputHeight(INPUT_LINE)
    inputRef.current?.focus()
  }

  // 新しい紙片の位置が決まったら、書いた言葉をそこへ運ぶ
  useEffect(() => {
    const departure = departureRef.current
    if (!departure || departure.key !== keys[0]) return
    departureRef.current = null
    const arrive = () => {
      setDeparting(null)
      setAirborne((current) => (current === departure.key ? null : current))
      setLanded(departure.key)
    }
    const frame = requestAnimationFrame(async () => {
      const to = await measureRect(slipRefs.current.get(departure.key))
      const capture = captures.get().get(departure.key)
      if (!to || !capture) return arrive()
      setDeparting(null)
      landing.fly({
        id: `slip-${departure.key}`,
        text: capture.text,
        from: departure.from,
        fromSize: INPUT_SIZE,
        to: { ...to, height: SLIP_WORD_LINE },
        toSize: SLIP_WORD_SIZE,
        onArrive: () => {
          haptics.land()
          arrive()
        },
      })
    })
    // 飛べなかった場合も、言葉は必ず見えるようにする
    const fallback = setTimeout(arrive, 900)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(fallback)
    }
  }, [keys, captures, landing])

  const paste = async () => {
    const pasted = (await Clipboard.getStringAsync().catch(() => '')).trim()
    if (!pasted) return toast.show({ message: '貼り付ける言葉がありません' })
    haptics.selection()
    setText(pasted.replace(/\s+/g, ' '))
    inputRef.current?.focus()
  }

  const onEscape = useCallback(() => {
    if (isPickingSet) setPickingSet(false)
    else dismiss()
  }, [isPickingSet, dismiss])

  useEffect(() => {
    if (Platform.OS !== 'web') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing) onEscape()
    }
    globalThis.addEventListener('keydown', onKeyDown)
    return () => globalThis.removeEventListener('keydown', onKeyDown)
  }, [onEscape])

  // 入力欄が自動でフォーカスを取る前の、開いた場所
  const [opener] = useState(() =>
    Platform.OS === 'web' ? (document.activeElement as HTMLElement | null) : null,
  )
  // web では下の画面にも Tab で移れてしまうので、フォーカスを面の中に留める
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const keepInside = (event: FocusEvent) => {
      const surface = surfaceRef.current as unknown as HTMLElement | null
      if (navigation.isFocused() && surface && !surface.contains(event.target as Node)) {
        inputRef.current?.focus()
      }
    }
    document.addEventListener('focusin', keepInside)
    return () => {
      document.removeEventListener('focusin', keepInside)
      // 開いた場所へ戻す
      if (opener?.isConnected) opener.focus()
    }
  }, [navigation, opener])

  const surfaceTop = isWide ? space(12) : insets.top + space(2)

  return (
    <View style={styles.root} pointerEvents={isClosing ? 'none' : 'auto'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
        <Pressable
          style={styles.fill}
          onPress={dismiss}
          accessible={false}
          focusable={false}
          tabIndex={-1}
        />
      </Animated.View>
      <KeyboardAvoidingView
        pointerEvents="box-none"
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
        style={[styles.frame, { paddingTop: surfaceTop, paddingBottom: isWide ? space(12) : 0 }]}
      >
        <Animated.View
          ref={surfaceRef}
          accessibilityViewIsModal
          role="dialog"
          aria-label="言葉を集める"
          style={[styles.surface, isWide && styles.surfaceWide, surfaceStyle]}
        >
          <View style={styles.header}>
            <View style={styles.headerSide}>
              {shownKeys.length > 0 ? (
                <Button
                  label="完了"
                  variant="ghost"
                  size="sm"
                  onPress={dismiss}
                  style={styles.done}
                />
              ) : (
                <IconButton label="閉じる" icon="x" onPress={dismiss} />
              )}
            </View>
            <Text variant="heading" accessibilityRole="header">
              集める
            </Text>
            <View style={[styles.headerSide, styles.headerEnd]}>
              {selectedSet && (
                <PressableScale
                  accessibilityLabel={`保存先のセット: ${selectedSet.name}`}
                  accessibilityState={{ expanded: isPickingSet }}
                  onPress={() => {
                    haptics.press()
                    setPickingSet((open) => !open)
                  }}
                  style={styles.setChip}
                >
                  <Text
                    variant="label"
                    tone="soft"
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.3}
                    style={styles.setName}
                  >
                    {selectedSet.name}
                  </Text>
                  <Icon name="chevron-down" size={16} color={colors.inkMuted} />
                </PressableScale>
              )}
            </View>
          </View>

          <ScrollView
            style={styles.fill}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <OfflineNotice message="オフラインです。つながったら保存します" />
            <View style={styles.inputArea}>
              <View ref={inputBoxRef} collapsable={false}>
                <TextInput
                  ref={inputRef}
                  autoFocus
                  multiline
                  submitBehavior="submit"
                  value={text}
                  onChangeText={(value) => {
                    setText(value.replace(/\n/g, ' '))
                    if (!value) setInputHeight(INPUT_LINE)
                  }}
                  onSubmitEditing={Platform.OS === 'web' ? undefined : () => void submit()}
                  onKeyPress={(event) => {
                    if (Platform.OS !== 'web') return
                    const native = event.nativeEvent as unknown as KeyboardEvent
                    if (native.isComposing || native.keyCode === 229) return
                    if (native.key === 'Enter') {
                      event.preventDefault()
                      void submit()
                    } else if (native.key === 'Escape') {
                      onEscape()
                    }
                  }}
                  onContentSizeChange={
                    Platform.OS === 'web'
                      ? (event) => setInputHeight(event.nativeEvent.contentSize.height)
                      : undefined
                  }
                  placeholder="気になった言葉"
                  // 書いた言葉が飛び立つまで、同じ場所に案内の文字を出さない
                  placeholderTextColor={airborne ? 'transparent' : colors.inkFaint}
                  accessibilityLabel="集める言葉"
                  selectionColor={colors.accent}
                  cursorColor={colors.accent}
                  returnKeyType="done"
                  enterKeyHint="done"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxFontSizeMultiplier={1}
                  style={[
                    styles.input,
                    Platform.OS === 'web' && { height: Math.max(INPUT_LINE, inputHeight) },
                    webNoOutline,
                  ]}
                />
                {departing && !text ? (
                  <Text
                    font="word"
                    numberOfLines={1}
                    maxFontSizeMultiplier={1}
                    pointerEvents="none"
                    aria-hidden
                    style={styles.departing}
                  >
                    {departing}
                  </Text>
                ) : null}
              </View>
              <View style={[styles.rule, isTooLong && styles.ruleError]} />
              <View
                style={[styles.under, !!airborne && styles.unseen]}
                accessibilityLiveRegion="polite"
              >
                {!text ? (
                  <PasteButton onPaste={(value) => setText(value)} onPress={() => void paste()} />
                ) : isTooLong ? (
                  <Text variant="caption" tone="danger">
                    言葉は{WORD_TEXT_MAX_LENGTH}文字までです（いま{word.length}文字）
                  </Text>
                ) : existingId ? (
                  <View style={styles.known}>
                    <Icon name="check-circle" size={16} color={colors.accent} />
                    <Text variant="label" tone="accent">
                      もう集めています
                    </Text>
                  </View>
                ) : lookup.data?.suggestion?.[0] ? (
                  <Text variant="caption" tone="muted" numberOfLines={2}>
                    {lookup.data.suggestion[0].meaning}
                  </Text>
                ) : null}
              </View>
              {source ? (
                <View style={styles.source}>
                  <View style={styles.sourceText}>
                    <Text variant="caption" tone="muted">
                      出会った場面
                    </Text>
                    <SourceView value={source} variant="caption" linked={false} />
                  </View>
                  <IconButton
                    label="出会った場面を付けない"
                    icon="x"
                    color={colors.inkMuted}
                    onPress={() => setSource(null)}
                  />
                </View>
              ) : null}
            </View>

            {status === 'ready' && wordSets.length === 0 && (
              <View style={styles.noSet}>
                <Text variant="label" tone="soft">
                  言葉を入れるセットがまだありません
                </Text>
                <Button
                  label="セットを選んで始める"
                  variant="secondary"
                  onPress={() =>
                    void close(() => router.replace('/onboarding'), { sendWord: false })
                  }
                />
              </View>
            )}

            <View style={styles.slips}>
              {shownKeys.map((key, index) => (
                <CaptureSlip
                  key={key}
                  ref={(view) => {
                    if (view) slipRefs.current.set(key, view)
                    else slipRefs.current.delete(key)
                  }}
                  captureKey={key}
                  expanded={index === 0}
                  hideWord={airborne === key}
                  landed={landed === key}
                  onOpen={openWord}
                />
              ))}
            </View>
            <PendingAnnouncement
              capture={shownKeys[0] ? sessionCaptures.get(shownKeys[0]) : undefined}
            />
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space(3)) }]}>
            <Attachments
              photo={photo}
              onPhotoChange={setPhoto}
              place={place}
              onPlaceChange={setPlace}
            />
            <Button
              label={existingId ? '開く' : '集める'}
              accessibilityLabel={existingId ? '集めた言葉を開く' : '集める'}
              size="lg"
              silent
              disabled={!canSubmit}
              onPress={() => void submit()}
              style={styles.submit}
            />
          </View>

          {isPickingSet && (
            <>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => setPickingSet(false)}
                accessibilityLabel="セットの選択を閉じる"
              />
              <View style={styles.menu} accessibilityRole="menu">
                <ScrollView style={styles.menuScroll}>
                  {wordSets.map((set) => (
                    <PressableScale
                      key={set.id}
                      pressedScale={0.99}
                      accessibilityRole="menuitem"
                      accessibilityState={{ selected: set.id === setId }}
                      onPress={() => {
                        haptics.selection()
                        selectWordSet(set.id)
                        setPickingSet(false)
                        inputRef.current?.focus()
                      }}
                      style={styles.menuItem}
                    >
                      <Text variant="body" numberOfLines={1} style={styles.setName}>
                        {set.name}
                      </Text>
                      {set.id === setId && <Icon name="check" size={18} color={colors.accent} />}
                    </PressableScale>
                  ))}
                </ScrollView>
              </View>
            </>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  )
}

/** 画面を閉じたあとで保存の結果が出たら、通知で伝える */
function watchAfterClose(captures: CaptureStore, key: string, toast: ReturnType<typeof useToast>) {
  const unsubscribe = captures.subscribe(() => {
    const capture = captures.get().get(key)
    if (!capture || capture.phase === 'saving') return
    unsubscribe()
    if (capture.phase === 'duplicate') {
      toast.show({ message: `「${capture.text}」はもう集めています` })
    } else if (capture.phase === 'failed' && capture.isWaiting) {
      toast.show({ message: `「${capture.text}」は、つながったら保存します` })
    } else if (capture.phase === 'failed') {
      toast.show({
        tone: 'danger',
        message: capture.canRetry ? `「${capture.text}」を保存できませんでした` : LIMIT_MESSAGE,
        action: capture.canRetry
          ? {
              label: 'もう一度',
              onAction: () => {
                captures.retry(key)
                watchAfterClose(captures, key, toast)
              },
            }
          : undefined,
      })
    }
  })
}

function useLookup(setId: string | undefined, word: string) {
  const [debounced, setDebounced] = useState(word)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(word), LOOKUP_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [word])
  const query = useQuery({
    queryKey: ['words', setId, 'lookup', debounced],
    queryFn: () =>
      parseResponse(
        client.api.v1.sets[':setId'].words.lookup.$get({
          param: { setId: setId! },
          query: { text: debounced },
        }),
      ),
    enabled: !!setId && !!debounced,
    staleTime: 10_000,
    retry: false,
  })
  // 打っている途中は、前の言葉の結果を見せない
  return { data: debounced === word ? query.data : undefined }
}

// クリップボードは、押されるまで読まない。iOS は OS の貼り付けボタン（確認が出ない）を使う
function PasteButton({
  onPaste,
  onPress,
}: {
  onPaste: (value: string) => void
  onPress: () => void
}) {
  if (Platform.OS === 'ios' && Clipboard.isPasteButtonAvailable) {
    return (
      <Clipboard.ClipboardPasteButton
        acceptedContentTypes={['plain-text']}
        cornerStyle="capsule"
        backgroundColor={colors.paperSunken}
        foregroundColor={colors.inkSoft}
        onPress={(data) => {
          if (data.type === 'text') onPaste(data.text.trim().replace(/\s+/g, ' '))
        }}
        style={styles.nativePaste}
      />
    )
  }
  return (
    <Button
      label="貼り付け"
      variant="secondary"
      size="sm"
      icon="clipboard"
      onPress={onPress}
      style={styles.paste}
    />
  )
}

// 読み上げには、書き終わったことだけを伝える（途中の字は読ませない）
function PendingAnnouncement({ capture }: { capture: Capture | undefined }) {
  const message =
    !capture || isWriting(capture)
      ? ''
      : capture.phase === 'done'
        ? `${capture.text}の意味を書きました`
        : capture.message === LIMIT_MESSAGE
          ? LIMIT_MESSAGE
          : ''
  return (
    <View accessibilityLiveRegion="polite" style={styles.announcement}>
      <Text>{message}</Text>
    </View>
  )
}

const webNoOutline =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  scrim: { backgroundColor: colors.scrim },
  frame: { flex: 1, alignItems: 'center' },
  surface: {
    flex: 1,
    width: '100%',
    maxWidth: 600,
    backgroundColor: colors.paper,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    boxShadow: shadow.overlay,
    overflow: 'hidden',
  },
  surfaceWide: { borderRadius: radius.sheet, maxHeight: 720 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: space(3),
    paddingTop: space(3),
    paddingBottom: space(1),
  },
  headerSide: { flex: 1, alignItems: 'flex-start' },
  headerEnd: { alignItems: 'flex-end' },
  done: { alignSelf: 'flex-start' },
  setChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    minHeight: TOUCH_TARGET,
    maxWidth: '100%',
    paddingHorizontal: space(3),
    borderRadius: radius.pill,
    backgroundColor: colors.wash,
  },
  setName: { flexShrink: 1 },
  content: { paddingHorizontal: SCREEN_PADDING, paddingBottom: space(6), gap: space(3) },
  inputArea: { paddingTop: space(4), gap: space(2) },
  input: {
    minHeight: INPUT_LINE,
    padding: 0,
    fontFamily: fonts.word,
    fontSize: INPUT_SIZE,
    lineHeight: INPUT_LINE,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  departing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    fontSize: INPUT_SIZE,
    lineHeight: INPUT_LINE,
  },
  rule: { height: 1, backgroundColor: colors.lineStrong },
  ruleError: { backgroundColor: colors.danger },
  // 結果が出ても下の紙片が動かないよう、高さを決めておく
  under: { minHeight: TOUCH_TARGET, justifyContent: 'center' },
  unseen: { opacity: 0 },
  paste: { alignSelf: 'flex-start' },
  nativePaste: { width: 120, height: TOUCH_TARGET },
  known: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  source: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: space(3),
    paddingVertical: space(2),
    borderLeftWidth: 2,
    borderLeftColor: colors.lineStrong,
  },
  sourceText: { flex: 1, gap: space(0.5) },
  noSet: { alignItems: 'flex-start', gap: space(3) },
  slips: { gap: space(2.5) },
  announcement: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space(3),
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: space(3),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
  },
  submit: { alignSelf: 'flex-end', minWidth: 108, minHeight: TOUCH_TARGET },
  menu: {
    position: 'absolute',
    top: 60,
    right: space(3),
    minWidth: 220,
    maxWidth: '80%',
    padding: space(1.5),
    borderRadius: radius.card,
    backgroundColor: colors.paperRaised,
    boxShadow: shadow.float,
  },
  menuScroll: { maxHeight: 320 },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(3),
    minHeight: 48,
    paddingHorizontal: space(3),
    borderRadius: radius.control,
  },
})
