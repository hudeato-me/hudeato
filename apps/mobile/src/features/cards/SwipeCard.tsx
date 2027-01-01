// 束の1枚。指で 1:1 に動き、掴んだ点を支点に傾き、離した速さのまま飛ぶ。
import type { Card, QuizDirection } from '@hudeato/schema'
import { useEffect, useId, useImperativeHandle, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  clamp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { scheduleOnRN } from 'react-native-worklets'
import { haptics } from '~/lib/haptics'
import { DURATION, EASE_OUT, SPRING_PAPER, SPRING_UI } from '~/lib/motion'
import { colors, radius, space } from '~/theme'
import { Text } from '~/ui/Text'
import { CardBack, CardFront, backText, frontText } from './CardFace'

// 指を離したときに仕分けが決まる距離と速さ
const COMMIT_RATIO = 0.3
const COMMIT_MAX_DISTANCE = 120
const FLING_VELOCITY = 600
const FLING_MIN_DISTANCE = 30
// ボタンで仕分けるときに与える初速
const BUTTON_VELOCITY = 900
// 横に 1px 動くごとの傾きと、その上限（度）
const TILT_PER_PX = 0.06
const MAX_TILT = 16
// 縦は抵抗をかけて、仕分けの向きを迷わせない
const MAX_LIFT_Y = 90
// めくる途中の陰りの、いちばん濃いところ
const SHADE_OPACITY = 0.08
// 下の紙が1枚ごとに縮む割合と、下にのぞく幅
const STACK_SCALE = 0.045
const STACK_PEEK = 10
const SPRING_FLING = { stiffness: 180, damping: 30, mass: 1, overshootClamping: true }

export type CardStatus = 'top' | 'under' | 'leaving'

export type SwipeCardHandle = {
  /** instant はキーボード操作。動きを挟まずに進める */
  fling: (remembered: boolean, instant?: boolean) => void
  flip: (instant?: boolean) => void
}

const tick = () => haptics.selection()
const resist = (value: number) => {
  'worklet'
  return MAX_LIFT_Y * Math.tanh(value / (MAX_LIFT_Y * 1.6))
}

export function SwipeCard({
  card,
  direction,
  status,
  position,
  head,
  lift,
  width,
  offscreen,
  enterFrom,
  showHint,
  onCommit,
  onGone,
  onFlip,
  ref,
}: {
  card: Card
  direction: QuizDirection
  status: CardStatus
  /** 束の中で何枚目か */
  position: number
  /** いま一番上にある位置（動いている間は小数） */
  head: SharedValue<number>
  /** 一番上の札を引いている量（0〜1）。下の紙が連れて持ち上がる */
  lift: SharedValue<number>
  width: number
  /** 画面の外と言える横の距離 */
  offscreen: number
  /** 取り消しで戻ってくるときの向き。0 は戻りではない */
  enterFrom: -1 | 0 | 1
  showHint: boolean
  onCommit: (remembered: boolean) => void
  onGone: () => void
  onFlip: (isBack: boolean, text: string) => void
  ref?: React.Ref<SwipeCardHandle>
}) {
  const reduceMotion = useReducedMotion()
  const [isBack, setBack] = useState(false)
  const x = useSharedValue(reduceMotion ? 0 : enterFrom * offscreen)
  const y = useSharedValue(0)
  const originX = useSharedValue(0)
  const originY = useSharedValue(0)
  const tiltSign = useSharedValue(1)
  const startX = useSharedValue(0)
  const startY = useSharedValue(0)
  // 指を置いた場所。ドラッグと認めるまでの遊びぶんも遅れずに付いていく
  const downX = useSharedValue(0)
  const downY = useSharedValue(0)
  const isArmed = useSharedValue(false)
  const flip = useSharedValue(0)
  const cardHeight = useSharedValue(0)
  const threshold = Math.min(COMMIT_MAX_DISTANCE, width * COMMIT_RATIO)

  // 向きを変えたら表に戻す
  const [shownDirection, setShownDirection] = useState(direction)
  if (shownDirection !== direction) {
    setShownDirection(direction)
    setBack(false)
  }
  useEffect(() => {
    flip.value = 0
  }, [direction, flip])

  // 下に回った札は表に戻し、裏のまま次に出てこないようにする
  if (status === 'under' && isBack) setBack(false)
  useEffect(() => {
    if (status === 'under') flip.value = 0
    // 一番上に戻ってきた札（取り消し・引き戻し）は中央へ帰る
    if (status !== 'top') return
    x.value = withSpring(0, SPRING_PAPER)
    y.value = withSpring(0, SPRING_PAPER)
  }, [status, flip, x, y])

  const flyOut = (sign: 1 | -1, velocityX: number, velocityY: number) => {
    'worklet'
    // 下の紙は、指が引いた量から続けて持ち上がる
    head.value = position + lift.value
    lift.value = 0
    head.value = withSpring(position + 1, SPRING_UI)
    y.value = withSpring(y.value + velocityY * 0.08, SPRING_FLING)
    x.value = withSpring(sign * offscreen, { ...SPRING_FLING, velocity: velocityX }, (finished) => {
      if (finished) scheduleOnRN(onGone)
    })
  }

  const toggle = (instant = false) => {
    const next = !isBack
    setBack(next)
    const target = next ? 1 : 0
    flip.value = instant
      ? target
      : reduceMotion
        ? withTiming(target, { duration: DURATION.enter, easing: EASE_OUT })
        : withSpring(target, SPRING_UI)
    haptics.selection()
    onFlip(next, next ? backText(card, direction) : frontText(card, direction))
  }

  useImperativeHandle(ref, () => ({
    fling: (remembered, instant = false) => {
      const sign = remembered ? 1 : -1
      haptics.press()
      if (instant || reduceMotion) {
        head.value = position + 1
        lift.value = 0
        onCommit(remembered)
        onGone()
        return
      }
      tiltSign.value = 1
      originX.value = 0
      originY.value = 0
      onCommit(remembered)
      flyOut(sign, sign * BUTTON_VELOCITY, 0)
    },
    flip: toggle,
  }))

  const pan = Gesture.Pan()
    .enabled(status === 'top')
    .minDistance(8)
    .onBegin((event) => {
      downX.value = event.absoluteX
      downY.value = event.absoluteY
    })
    .onStart((event) => {
      startX.value = x.value
      startY.value = y.value
      // 戻る途中で掴み直したときは、傾きが跳ばないように支点を変えない
      if (Math.abs(x.value) < 1) {
        const grabX = event.x - (event.absoluteX - downX.value) - width / 2
        const grabY = event.y - (event.absoluteY - downY.value) - cardHeight.value / 2
        originX.value = grabX
        originY.value = grabY
        // 下半分を掴んだら、逆に傾く
        tiltSign.value = grabY > 0 ? -1 : 1
      }
      isArmed.value = false
    })
    .onUpdate((event) => {
      x.value = startX.value + event.absoluteX - downX.value
      y.value = startY.value + resist(event.absoluteY - downY.value)
      lift.value = Math.min(1, Math.abs(x.value) / threshold)
      const armed = Math.abs(x.value) > threshold
      if (armed !== isArmed.value) {
        isArmed.value = armed
        if (armed) scheduleOnRN(tick)
      }
    })
    .onEnd((event) => {
      const isFlung =
        Math.abs(event.velocityX) > FLING_VELOCITY &&
        Math.abs(x.value) > FLING_MIN_DISTANCE &&
        Math.sign(event.velocityX) === Math.sign(x.value)
      // しきい値を越えても、戻す向きにはらったら仕分けない
      const isThrownBack =
        Math.abs(event.velocityX) > FLING_VELOCITY &&
        Math.sign(event.velocityX) !== Math.sign(x.value)
      if (!isThrownBack && (Math.abs(x.value) > threshold || isFlung)) {
        const sign = x.value > 0 ? 1 : -1
        // 動きを減らす設定では飛び終わりが即座に来るので、記録を先に伝える
        scheduleOnRN(onCommit, sign > 0)
        flyOut(sign, event.velocityX, event.velocityY)
      } else {
        x.value = withSpring(0, { ...SPRING_PAPER, velocity: event.velocityX })
        y.value = withSpring(0, { ...SPRING_PAPER, velocity: event.velocityY })
        lift.value = withSpring(0, SPRING_UI)
      }
    })

  const tap = Gesture.Tap()
    .enabled(status === 'top')
    .maxDistance(8)
    .runOnJS(true)
    .onEnd((_event, success) => {
      if (success) toggle()
    })

  const dragStyle = useAnimatedStyle(() => {
    // 束の中の深さ。0 が一番上で、飛んでいる札は下がらない
    const depth = status === 'leaving' ? 0 : clamp(position - head.value - lift.value, 0, 3)
    const tilt = reduceMotion
      ? 0
      : clamp(x.value * TILT_PER_PX, -MAX_TILT, MAX_TILT) * tiltSign.value
    return {
      // 束の一番下は、めくられて見えてくるまで隠しておく
      opacity: clamp(3 - depth, 0, 1),
      transform: [
        { translateX: x.value },
        // 縮んだぶんも下げて、下の紙の端がのぞくようにする
        { translateY: y.value + depth * ((cardHeight.value * STACK_SCALE) / 2 + STACK_PEEK) },
        { scale: 1 - depth * STACK_SCALE },
        { translateX: originX.value },
        { translateY: originY.value },
        { rotate: `${tilt}deg` },
        { translateX: -originX.value },
        { translateY: -originY.value },
      ],
    }
  }, [status, position, reduceMotion])

  const frontStyle = useAnimatedStyle(() => {
    if (reduceMotion) return { opacity: 1 - flip.value, transform: [] }
    return {
      opacity: flip.value < 0.5 ? 1 : 0,
      transform: [{ perspective: 1200 }, { rotateY: `${flip.value * 180}deg` }],
    }
  })
  const backStyle = useAnimatedStyle(() => {
    if (reduceMotion) return { opacity: flip.value, transform: [] }
    return {
      opacity: flip.value >= 0.5 ? 1 : 0,
      transform: [{ perspective: 1200 }, { rotateY: `${flip.value * 180 - 180}deg` }],
    }
  })
  // 立ち上がった紙は、光の届かない側から薄く陰る
  const shadeStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 0 : Math.max(0, Math.sin(Math.PI * clamp(flip.value, 0, 1))),
  }))

  // 下の紙は白紙で、持ち上がるのに合わせて中身が現れる（裏返す間に次の言葉が覗かない）
  const contentStyle = useAnimatedStyle(() => ({
    opacity: status === 'leaving' ? 1 : clamp(1 - (position - head.value - lift.value), 0, 1),
  }), [status, position])

  const knownStyle = useAnimatedStyle(() => ({
    opacity: clamp((x.value - 16) / (threshold - 16), 0, 1),
  }))
  const unknownStyle = useAnimatedStyle(() => ({
    opacity: clamp((-x.value - 16) / (threshold - 16), 0, 1),
  }))

  const isTop = status === 'top'
  const spoken = isBack
    ? `裏、${card.text}、${card.meanings.map((meaning) => meaning.meaning).join('、')}`
    : `表、${frontText(card, direction)}`

  return (
    <GestureDetector gesture={Gesture.Race(pan, tap)}>
      <Animated.View
        pointerEvents={isTop ? 'auto' : 'none'}
        onLayout={(event) => {
          cardHeight.value = event.nativeEvent.layout.height
        }}
        accessible={isTop}
        testID="swipe-card"
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint="ダブルタップで裏返します"
        accessibilityActions={[
          { name: 'activate' },
          { name: 'known', label: '覚えた' },
          { name: 'unknown', label: 'まだ' },
        ]}
        onAccessibilityAction={(event) => {
          const name = event.nativeEvent.actionName
          if (name === 'activate') toggle()
          else {
            onCommit(name === 'known')
            onGone()
          }
        }}
        aria-hidden={!isTop}
        accessibilityElementsHidden={!isTop}
        importantForAccessibility={isTop ? 'yes' : 'no-hide-descendants'}
        style={[
          styles.card,
          // 飛んでいく札は束の上。束は上の札ほど手前
          { zIndex: status === 'leaving' ? 100000 - position : 10000 - position },
          dragStyle,
        ]}
      >
        <Animated.View style={[styles.side, styles.front, frontStyle]}>
          <Animated.View style={[styles.content, contentStyle]}>
            <CardFront card={card} direction={direction} showHint={showHint} />
          </Animated.View>
          <Animated.View style={[styles.shade, shadeStyle]}>
            <Shade color={colors.ink} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.side, styles.back, backStyle]}>
          <CardBack card={card} direction={direction} />
          {/* 墨の面は暗くできないので、光の当たる側を明るくする */}
          <Animated.View style={[styles.shade, shadeStyle]}>
            <Shade color={colors.paper} />
          </Animated.View>
        </Animated.View>

        <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampKnown, knownStyle]}>
          <View style={[styles.stampBox, { borderColor: colors.success }]}>
            <Text variant="heading" tone="success">
              覚えた
            </Text>
          </View>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampUnknown, unknownStyle]}>
          <View style={[styles.stampBox, { borderColor: colors.inkSoft }]}>
            <Text variant="heading" tone="soft">
              まだ
            </Text>
          </View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  )
}

// 左上から光が当たる紙の、右へ向かって深くなる陰り
function Shade({ color }: { color: string }) {
  const id = useId()
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0.25">
          <Stop offset="0" stopColor={color} stopOpacity={0} />
          <Stop offset="1" stopColor={color} stopOpacity={SHADE_OPACITY} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  )
}

const CARD_RADIUS = radius.card + 6

const styles = StyleSheet.create({
  card: { ...StyleSheet.absoluteFillObject, cursor: 'pointer', userSelect: 'none' },
  side: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: CARD_RADIUS,
    overflow: 'hidden',
    backfaceVisibility: 'hidden',
    boxShadow: '0px 6px 24px rgba(29, 28, 26, 0.10)',
  },
  front: { backgroundColor: colors.paperRaised, borderWidth: 1, borderColor: colors.line },
  content: { flex: 1 },
  back: { backgroundColor: colors.ink },
  shade: { ...StyleSheet.absoluteFillObject, pointerEvents: 'none' },
  stamp: { position: 'absolute', top: space(5) },
  stampKnown: { left: space(5) },
  stampUnknown: { right: space(5) },
  stampBox: {
    paddingHorizontal: space(3.5),
    paddingVertical: space(1),
    borderWidth: 2,
    borderRadius: radius.control,
    backgroundColor: colors.paperRaised,
  },
})
