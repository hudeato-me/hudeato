// 写真と場所。どちらも任意で、許可は押した瞬間にだけ求める。
import { Image } from 'expo-image'
import { useEffect, useRef, useState } from 'react'
import { Linking, Platform, StyleSheet, TextInput, View, type TextStyle } from 'react-native'
import {
  discardPhoto,
  pickPhoto,
  uploadPhoto,
  type Picked,
  type PickSource,
} from '~/features/words/photo'
import { findPlace } from '~/features/words/place'
import { haptics } from '~/lib/haptics'
import { colors, radius, space, TOUCH_TARGET } from '~/theme'
import { Icon, type IconName } from '~/ui/Icon'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'

export type PhotoDraft = Picked & {
  upload: Promise<string>
  failed?: boolean
}

export type PlaceDraft =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'found'; label: string }
  /** 手で書く（許可が無い・地名が取れないときも、ここから続けられる） */
  | { status: 'manual'; label: string; note?: string }

export const placeName = (place: PlaceDraft) =>
  place.status === 'found' || place.status === 'manual' ? place.label.trim() || null : null

/** 添付を外す。送り終えた写真はサーバーからも消す */
export const releasePhoto = (photo: PhotoDraft | null) => {
  void photo?.upload.then(discardPhoto).catch(() => {})
}

type AttachmentsProps = {
  photo: PhotoDraft | null
  onPhotoChange: (photo: PhotoDraft | null) => void
  place: PlaceDraft
  onPlaceChange: (place: PlaceDraft) => void
}

export function Attachments({ photo, onPhotoChange, place, onPlaceChange }: AttachmentsProps) {
  const [isChoosing, setChoosing] = useState(false)
  const [cameraDenied, setCameraDenied] = useState(false)
  // 場所を調べている間に手で書き始めたら、あとから届いた結果で上書きしない
  const placeRef = useRef(place)
  useEffect(() => {
    placeRef.current = place
  }, [place])

  const attach = (picked: Picked, upload: Promise<string>) => {
    upload.catch(() => onPhotoChange({ ...picked, upload, failed: true }))
    onPhotoChange({ ...picked, upload })
  }

  const pick = async (source: PickSource) => {
    setChoosing(false)
    setCameraDenied(false)
    const picked = await pickPhoto(source).catch(() => null)
    if (picked === 'denied') return setCameraDenied(true)
    if (!picked) return
    haptics.selection()
    releasePhoto(photo)
    attach(picked, uploadPhoto(picked))
  }

  const locate = async () => {
    haptics.press()
    onPlaceChange({ status: 'locating' })
    const result = await findPlace()
    if (placeRef.current.status !== 'locating') return
    onPlaceChange(
      result.status === 'ok'
        ? { status: 'found', label: result.label }
        : {
            status: 'manual',
            label: '',
            note:
              result.status === 'denied'
                ? '位置情報は使わずに、名前を書いて残せます'
                : '現在地の名前が取れませんでした',
          },
    )
  }

  return (
    <View style={styles.wrap}>
      {place.status === 'manual' && (
        <View style={styles.manual}>
          <View style={styles.manualField}>
            <Icon name="map-pin" size={16} color={colors.inkMuted} />
            <TextInput
              autoFocus
              value={place.label}
              onChangeText={(label) => onPlaceChange({ ...place, label })}
              placeholder="場所（例: 駅前の本屋）"
              placeholderTextColor={colors.inkMuted}
              accessibilityLabel="場所の名前"
              selectionColor={colors.accent}
              maxLength={80}
              returnKeyType="done"
              style={[styles.manualInput, webNoOutline]}
            />
            <ChipButton
              icon="x"
              label="場所を付けない"
              onPress={() => onPlaceChange({ status: 'idle' })}
            />
          </View>
          {place.note && (
            <Text variant="caption" tone="muted">
              {place.note}
            </Text>
          )}
        </View>
      )}
      {cameraDenied && (
        <View style={styles.denied} accessibilityLiveRegion="polite">
          <Text variant="caption" tone="soft" style={styles.deniedText}>
            カメラが許可されていません。写真は選んで付けられます
          </Text>
          <PressableScale onPress={() => void Linking.openSettings()} style={styles.deniedAction}>
            <Text variant="label" tone="accent">
              設定を開く
            </Text>
          </PressableScale>
        </View>
      )}
      <View style={styles.row}>
        {photo ? (
          <View style={[styles.chip, styles.photoChip, photo.failed && styles.failed]}>
            <Image source={{ uri: photo.uri }} style={styles.thumb} contentFit="cover" alt="" />
            {photo.failed ? (
              <PressableScale
                accessibilityLabel="写真を送れませんでした。もう一度送る"
                onPress={() => {
                  haptics.press()
                  void pick('library')
                }}
                style={styles.retry}
              >
                <Text variant="caption" tone="danger">
                  送れません
                </Text>
              </PressableScale>
            ) : null}
            <ChipButton
              icon="x"
              label="写真を外す"
              onPress={() => {
                releasePhoto(photo)
                onPhotoChange(null)
              }}
            />
          </View>
        ) : isChoosing ? (
          <>
            <Chip icon="camera" label="撮る" onPress={() => void pick('camera')} />
            <Chip icon="image" label="選ぶ" onPress={() => void pick('library')} />
            <ChipButton icon="x" label="写真を付けない" onPress={() => setChoosing(false)} />
          </>
        ) : (
          <Chip
            icon="camera"
            label="写真"
            accessibilityLabel="写真を付ける"
            // web はファイルを選ぶだけなので、撮るか選ぶかは聞かない
            onPress={() => (Platform.OS === 'web' ? void pick('library') : setChoosing(true))}
          />
        )}
        {!isChoosing && place.status === 'idle' && (
          <Chip
            icon="map-pin"
            label="場所"
            accessibilityLabel="いまいる場所を付ける"
            onPress={() => void locate()}
          />
        )}
        {!isChoosing && place.status === 'locating' && (
          <Chip
            icon="map-pin"
            label="探しています"
            accessibilityLabel="場所を探すのをやめる"
            onPress={() => onPlaceChange({ status: 'idle' })}
          />
        )}
        {!isChoosing && place.status === 'found' && (
          <View style={[styles.chip, styles.placeChip]}>
            <Icon name="map-pin" size={16} color={colors.accent} />
            <PressableScale
              accessibilityLabel={`場所: ${place.label}。名前を直す`}
              onPress={() => onPlaceChange({ status: 'manual', label: place.label })}
              style={styles.placeName}
            >
              <Text variant="label" numberOfLines={1} maxFontSizeMultiplier={1.4}>
                {place.label}
              </Text>
            </PressableScale>
            <ChipButton
              icon="x"
              label="場所を外す"
              onPress={() => onPlaceChange({ status: 'idle' })}
            />
          </View>
        )}
      </View>
    </View>
  )
}

function Chip({
  icon,
  label,
  accessibilityLabel,
  onPress,
}: {
  icon: IconName
  label: string
  accessibilityLabel?: string
  onPress: () => void
}) {
  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={styles.chip}
    >
      <Icon name={icon} size={18} color={colors.inkSoft} />
      <Text variant="label" tone="soft" numberOfLines={1} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </PressableScale>
  )
}

function ChipButton({
  icon,
  label,
  onPress,
}: {
  icon: IconName
  label: string
  onPress: () => void
}) {
  return (
    <PressableScale accessibilityLabel={label} onPress={onPress} style={styles.chipButton}>
      <Icon name={icon} size={16} color={colors.inkMuted} />
    </PressableScale>
  )
}

const webNoOutline =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    height: TOUCH_TARGET,
    paddingHorizontal: space(3.5),
    borderRadius: radius.pill,
    backgroundColor: colors.wash,
  },
  photoChip: { paddingLeft: space(1), paddingRight: 0 },
  failed: { backgroundColor: colors.dangerSoft },
  retry: { height: TOUCH_TARGET, justifyContent: 'center' },
  thumb: { width: 36, height: 36, borderRadius: radius.pill },
  placeChip: { flexShrink: 1, paddingRight: 0 },
  placeName: { flexShrink: 1, height: TOUCH_TARGET, justifyContent: 'center' },
  chipButton: {
    width: TOUCH_TARGET - 8,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manual: { gap: space(1) },
  manualField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingLeft: space(3.5),
    borderRadius: radius.control,
    backgroundColor: colors.wash,
  },
  manualInput: {
    flex: 1,
    minWidth: 0,
    height: TOUCH_TARGET,
    fontSize: 16,
    color: colors.ink,
  },
  denied: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  deniedText: { flex: 1 },
  deniedAction: { height: TOUCH_TARGET, justifyContent: 'center' },
})
