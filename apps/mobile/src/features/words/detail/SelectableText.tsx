// アプリ内の文章から言葉を選んで集める。OS の選択メニューは残したまま、
// 選んだ範囲を受け取って画面下の「集める」に渡す。
import { useCallback, useState } from 'react'
import { Platform, StyleSheet, TextInput, type StyleProp, type TextStyle } from 'react-native'
import { colors } from '~/theme'
import { InkText } from '../InkText'

export type SelectableTextProps = {
  children: string
  /** AI が書いている途中 */
  writing: boolean
  /** 選んでいる部分。選択が無くなれば null */
  onSelect: (selected: string | null) => void
  style?: StyleProp<TextStyle>
}

export function SelectableText({ children, writing, onSelect, style }: SelectableTextProps) {
  const [selected, setSelected] = useState<string | null>(null)
  const [isWritten, setWritten] = useState(!writing)
  if (writing && isWritten) setWritten(false)
  const finish = useCallback(() => setWritten(true), [])
  // 書いている間は筆の表示。書き終えたら、選べる欄に同じ組み方で置き換える
  if (!isWritten) {
    return (
      <InkText
        text={children}
        writing={writing}
        onSettled={finish}
        variant="label"
        tone="soft"
        style={style}
      />
    )
  }
  return (
    <TextInput
      value={children}
      multiline
      scrollEnabled={false}
      // iOS は編集不可でも選択できる。Android は編集不可だと選べないので、キーボードだけ出さない
      editable={Platform.OS === 'android'}
      showSoftInputOnFocus={false}
      caretHidden
      selectionColor={colors.accent}
      onChangeText={() => {}}
      onSelectionChange={(event) => {
        const { start, end } = event.nativeEvent.selection
        const next = end > start ? children.slice(start, end).trim() || null : null
        if (next !== selected) {
          setSelected(next)
          onSelect(next)
        }
      }}
      style={[styles.text, style]}
    />
  )
}

const styles = StyleSheet.create({ text: { padding: 0, margin: 0, textAlignVertical: 'top' } })
