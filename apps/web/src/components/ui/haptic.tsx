import {
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type MouseEvent,
  type Ref,
} from 'react'
import { markTouchHaptic, needsSwitchHaptic } from '~/lib/haptic'
import { cn } from '~/lib/cn'
import { subscribeHaptics } from '~/lib/preferences'

// Tailwind の初期化がスイッチの見た目（＝触覚を持つネイティブの部品）を消さないよう、いったん戻す
const OVERLAY_STYLE: CSSProperties = {
  all: 'revert',
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  margin: 0,
  opacity: 0,
  zIndex: 1,
  cursor: 'pointer',
  touchAction: 'manipulation',
}

function forwardPress(event: MouseEvent<HTMLInputElement>) {
  // スイッチへのクリックは親に伝えず、親を改めてクリックする。
  // こうすると onClick だけでなく、フォーム送信やリンク遷移などの本来の動作も起きる
  event.stopPropagation()
  markTouchHaptic()
  event.currentTarget.parentElement?.click()
}

/**
 * 押す要素の中に敷く透明なスイッチ。指が触れた瞬間に触覚が鳴る（iOS だけで描画する）。
 * 親には `relative` が必要。button・a のどちらの中でも使える。
 * 読み上げとキーボードからは存在しないものとして扱う。
 */
export function HapticOverlay({ disabled = false }: { disabled?: boolean }) {
  const isNeeded = useSyncExternalStore(subscribeHaptics, needsSwitchHaptic, () => false)
  if (!isNeeded || disabled) return null

  return (
    <input
      type="checkbox"
      {...{ switch: '' }}
      aria-hidden="true"
      tabIndex={-1}
      onClick={forwardPress}
      style={OVERLAY_STYLE}
    />
  )
}

/**
 * 触覚つきの素の button。見た目を自分で決めたい押しどころに使う
 * （見た目も揃えたいときは Button / IconButton）。
 */
export function HapticButton({
  className,
  children,
  disabled,
  type = 'button',
  ref,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      className={cn('relative', className)}
      {...props}
    >
      {children}
      <HapticOverlay disabled={disabled} />
    </button>
  )
}
