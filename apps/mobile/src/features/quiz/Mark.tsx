import Svg, { Path } from 'react-native-svg'
import { colors } from '~/theme'

/** 答案の丸とばつ。筆で書いた形にする。 */
export function Mark({ correct, size = 26 }: { correct: boolean; size?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {correct ? (
        <Path
          d="M17 3.5C9 3.6 3.4 9.4 3.6 16.6C3.8 23.8 9.4 28.8 16.4 28.6C23.6 28.4 28.6 22.8 28.4 15.8C28.2 9.6 23.8 4.6 17.6 4.2"
          stroke={colors.success}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <Path
          d="M8 8.5C13 12.8 18.6 18.6 24.5 24.5M24 8C19.4 13.2 14 18.4 7.5 24.8"
          stroke={colors.danger}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      )}
    </Svg>
  )
}
