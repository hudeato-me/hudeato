import { useState } from 'react'
import { colors } from '~/theme'
import { IconButton, type IconButtonProps } from '~/ui/IconButton'
import { useToast } from '~/ui/Toast'
import { speak } from './speech'

/** 言葉を読み上げるボタン。押して鳴らせなかったときは理由を出す。 */
export function SpeakButton({
  text,
  color = colors.inkSoft,
  filled,
  style,
}: {
  text: string
  color?: string
  filled?: boolean
  style?: IconButtonProps['style']
}) {
  const toast = useToast()
  const [isLoading, setLoading] = useState(false)

  const play = async () => {
    setLoading(true)
    const result = await speak(text, { explicit: true })
    setLoading(false)
    if (result === 'unavailable' || result === 'failed') {
      toast.show({
        id: 'speech',
        tone: 'danger',
        message:
          result === 'unavailable'
            ? 'このサーバーでは発音を再生できません'
            : '発音を再生できませんでした。通信環境を確認してください',
      })
    }
  }

  return (
    <IconButton
      label="発音を聞く"
      icon="volume-2"
      color={color}
      filled={filled}
      accessibilityState={{ busy: isLoading }}
      onPress={() => void play()}
      style={[style, isLoading && { opacity: 0.4 }]}
    />
  )
}
