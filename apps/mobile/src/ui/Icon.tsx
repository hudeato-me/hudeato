import Feather from '@expo/vector-icons/Feather'
import type { ComponentProps } from 'react'
import { colors } from '~/theme'

export type IconName = ComponentProps<typeof Feather>['name']

/** 飾りのアイコン。意味は隣の文言か、押す要素の accessibilityLabel で伝える。 */
export function Icon({
  name,
  size = 22,
  color = colors.ink,
}: {
  name: IconName
  size?: number
  color?: string
}) {
  return (
    <Feather
      name={name}
      size={size}
      color={color}
      accessibilityElementsHidden
      importantForAccessibility="no"
      aria-hidden
    />
  )
}

export const iconFont = Feather.font
