// 言葉が紙片になって、一筆の弧で自分の場所へ移る。消して別の場所に出すのではなく、
// 同じ言葉が通り道を進む。筆あとは頭から引かれ、尾から乾いて消える。
import { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, {
  interpolate,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { FullWindowOverlay } from 'react-native-screens'
import Svg, { Path } from 'react-native-svg'
import { scheduleOnRN } from 'react-native-worklets'
import { EASE_OUT, SPRING_PAPER } from '~/lib/motion'
import { colors, radius, shadow } from '~/theme'
import { Text } from '~/ui/Text'
import { useFlights, type FlightPlan, type LandingStore } from './landing'

/** 放つ前に少しだけ引く */
const PULL_MS = 60
const PULL = -0.035
/** 弧の高さの上限 */
const MAX_ARC = 72
/** 着いたとみなす進み具合。触覚はここに合わせる */
const ARRIVED = 0.985
/** 筆あとが尾から消え始めるまでの長さ（道のりに対する割合） */
const TRAIL = 0.42

const AnimatedPath = Animated.createAnimatedComponent(Path)

const pathLength = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) => {
  let length = 0
  let px = x0
  let py = y0
  for (let i = 1; i <= 24; i += 1) {
    const t = i / 24
    const x = (1 - t) ** 2 * x0 + 2 * t * (1 - t) * cx + t ** 2 * x1
    const y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * cy + t ** 2 * y1
    length += Math.hypot(x - px, y - py)
    px = x
    py = y
  }
  return length
}

/** 画面やモーダルの上を飛ぶための層。 */
export function FlightOverlay({ landing }: { landing: LandingStore }) {
  const flights = useFlights(landing)
  const ref = useRef<View>(null)
  // この層の原点が画面の左上からずれることがあるので、測ってから飛ばす
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null)

  if (flights.length === 0) {
    if (origin) setOrigin(null)
    return null
  }

  const layer = (
    <View
      ref={ref}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={() => ref.current?.measureInWindow((x, y) => setOrigin({ x, y }))}
    >
      {origin &&
        flights.map((plan) => (
          <Flight key={plan.id} plan={plan} origin={origin} onArrive={landing.finishFlight} />
        ))}
    </View>
  )
  // iOS のモーダルは React の画面より上に出るので、その上に重ねる
  return Platform.OS === 'ios' ? <FullWindowOverlay>{layer}</FullWindowOverlay> : layer
}

function Flight({
  plan,
  origin,
  onArrive,
}: {
  plan: FlightPlan
  origin: { x: number; y: number }
  onArrive: (id: string) => void
}) {
  const { fromSize, toSize, intoIcon } = plan
  const { width } = useWindowDimensions()
  const progress = useSharedValue(0)
  const arrived = useSharedValue(false)
  const done = useRef(false)

  const arrive = () => {
    if (done.current) return
    done.current = true
    onArrive(plan.id)
  }

  useEffect(() => {
    progress.value = plan.pull
      ? withSequence(
          withTiming(PULL, { duration: PULL_MS, easing: EASE_OUT }),
          withSpring(1, SPRING_PAPER),
        )
      : withSpring(1, SPRING_PAPER)
  }, [progress, plan.pull])

  useAnimatedReaction(
    () => progress.value >= ARRIVED,
    (reached) => {
      if (reached && !arrived.value) {
        arrived.value = true
        scheduleOnRN(arrive)
      }
    },
  )

  const geometry = useMemo(() => {
    const from = { ...plan.from, x: plan.from.x - origin.x, y: plan.from.y - origin.y }
    const to = { ...plan.to, x: plan.to.x - origin.x, y: plan.to.y - origin.y }
    const x0 = from.x
    const y0 = from.y + from.height / 2
    const x1 = to.x
    const y1 = to.y + to.height / 2
    const dx = x1 - x0
    const dy = y1 - y0
    const distance = Math.hypot(dx, dy) || 1
    // 進む向きと直角にふくらませる。横の移動は上へ、縦の移動は画面の内側へ
    let normalX = -dy / distance
    let normalY = dx / distance
    const isSideways = Math.abs(dx) >= Math.abs(dy)
    const isFlipped = isSideways ? normalY > 0 : normalX * (width / 2 - (x0 + x1) / 2) < 0
    if (isFlipped) {
      normalX = -normalX
      normalY = -normalY
    }
    const arc = Math.min(MAX_ARC, 24 + distance * 0.12)
    const bendX = normalX * arc
    const bendY = normalY * arc
    // 2次ベジェの制御点。t におけるふくらみは 4·bend·t(1−t) になる
    const cx = (x0 + x1) / 2 + bendX * 2
    const cy = (y0 + y1) / 2 + bendY * 2
    return {
      from,
      dx,
      dy,
      bendX,
      bendY,
      path: `M ${x0} ${y0} Q ${cx} ${cy} ${x1} ${y1}`,
      length: pathLength(x0, y0, cx, cy, x1, y1),
    }
  }, [plan, origin, width])

  const scaleTo = toSize / fromSize
  const slipStyle = useAnimatedStyle(() => {
    const t = progress.value
    const swell = 4 * t * (1 - t)
    // 弧の上の点は言葉の行の中央を通るので、高さの差の半分を戻す
    const scale = interpolate(t, [0, 1], [1, scaleTo])
    const { from, dx, dy, bendX, bendY } = geometry
    const centerY = from.y + from.height / 2 + dy * t
    return {
      opacity: intoIcon ? interpolate(t, [0, 0.7, 1], [1, 1, 0], 'clamp') : 1,
      transform: [
        { translateX: from.x + dx * t + bendX * swell },
        { translateY: centerY - (from.height * scale) / 2 + bendY * swell },
        { scale },
      ],
    }
  })
  // 紙の地は、行き先の面に近づくと薄れて、言葉だけが残る
  const paperStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.12, 0.7, 1], [0, 1, 1, 0], 'clamp'),
  }))

  const trail = useAnimatedProps(() => {
    const head = Math.max(0, Math.min(1, progress.value))
    const tail = Math.max(0, head - TRAIL * (1 - head * head))
    const visible = (head - tail) * geometry.length
    const dashes = [visible, geometry.length * 2]
    return {
      // web の SVG は配列ではなく文字列で受け取る
      strokeDasharray: Platform.OS === 'web' ? dashes.join(' ') : dashes,
      strokeDashoffset: -tail * geometry.length,
      opacity: visible < 1 ? 0 : 1,
    }
  })

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <AnimatedPath
          animatedProps={trail}
          d={geometry.path}
          fill="none"
          stroke={colors.ink}
          strokeOpacity={0.22}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      </Svg>
      <Animated.View style={[styles.slip, slipStyle]}>
        <Animated.View style={[styles.paper, paperStyle]} />
        <Text
          font="word"
          numberOfLines={1}
          maxFontSizeMultiplier={1}
          style={{ fontSize: fromSize, lineHeight: plan.from.height }}
        >
          {plan.text}
        </Text>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  slip: { position: 'absolute', left: 0, top: 0, transformOrigin: 'left top' },
  paper: {
    position: 'absolute',
    top: -6,
    bottom: -6,
    left: -12,
    right: -12,
    borderRadius: radius.control,
    backgroundColor: colors.paperRaised,
    boxShadow: shadow.float,
  },
})
