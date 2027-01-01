// 言葉の編集。見ている画面のまま、文字を直せる欄に変える。
import {
  WORD_FIELDS,
  WORD_TEXT_MAX_LENGTH,
  WordMutationRequestSchema,
  type WordFieldKey,
  type WordMutationRequest,
} from '@hudeato/schema'
import { Image } from 'expo-image'
import { useNavigation } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { client, parseResponse } from '~/lib/api-client'
import { haptics } from '~/lib/haptics'
import { colors, CONTENT_MAX_WIDTH, fonts, radius, SCREEN_PADDING, space } from '~/theme'
import { Button } from '~/ui/Button'
import { confirm } from '~/ui/confirm'
import { IconButton } from '~/ui/IconButton'
import { Text } from '~/ui/Text'
import { TextField } from '~/ui/TextField'
import { discardPhoto, photoSource, pickPhoto, uploadPhoto } from '../photo'
import { findPlace } from '../place'
import type { WordDetail } from '../queries'

const MAX_MEANINGS = 5
const MULTILINE: readonly WordFieldKey[] = ['meaning', 'example', 'etymology', 'source']
const EDITABLE = [
  'meaning',
  'partOfSpeech',
  'phonetic',
  'example',
  'collocation',
  'synonym',
  'etymology',
  'source',
] as const satisfies readonly WordFieldKey[]

type Draft = {
  text: string
  locationLabel: string
  imageKey: string | null
  meanings: ({ id?: string; slot: number } & Record<WordFieldKey, string>)[]
}

const emptyMeaning = (slot: number) => ({
  slot,
  ...(Object.fromEntries(EDITABLE.map((field) => [field, ''])) as Record<WordFieldKey, string>),
})

const toDraft = (word: WordDetail): Draft => ({
  text: word.text,
  locationLabel: word.locationLabel ?? '',
  imageKey: word.imageKey,
  meanings: word.meanings.length
    ? word.meanings.map((meaning) => ({
        id: meaning.id,
        slot: meaning.slot,
        ...(Object.fromEntries(EDITABLE.map((field) => [field, meaning[field] ?? ''])) as Record<
          WordFieldKey,
          string
        >),
      }))
    : [emptyMeaning(1)],
})

const toRequest = (draft: Draft, hadMeaning: boolean): WordMutationRequest => {
  const meanings = draft.meanings.map(({ id, slot, meaning, ...rest }) => ({
    id,
    slot,
    meaning: meaning.trim(),
    ...(Object.fromEntries(
      Object.entries(rest).map(([field, value]) => [field, value.trim() || null]),
    ) as Record<Exclude<WordFieldKey, 'meaning'>, string | null>),
  }))
  return {
    text: draft.text.trim(),
    locationLabel: draft.locationLabel.trim() || null,
    imageKey: draft.imageKey,
    meanings,
    // 意味がまだ無い言葉（書いている途中・失敗）は、意味なしのまま直せるようにする
    autoComplete: !hadMeaning && meanings.every((meaning) => !meaning.meaning),
  }
}

export function EditForm({
  word,
  setId,
  fields,
  onDone,
}: {
  word: WordDetail
  setId: string
  fields: readonly WordFieldKey[]
  /** 保存した、またはやめた */
  onDone: (saved: boolean) => void
}) {
  const [draft, setDraft] = useState(() => toDraft(word))
  const [initial] = useState(() => JSON.stringify(toDraft(word)))
  const [error, setError] = useState<{ field: 'text' | 'meaning' | 'form'; message: string }>()
  const [isSaving, setSaving] = useState(false)
  const [isUploading, setUploading] = useState(false)
  const [isLocating, setLocating] = useState(false)
  const [photoUri, setPhotoUri] = useState<string | null>(null)
  const uploaded = useRef<string | null>(null)
  const isDirty = JSON.stringify(draft) !== initial
  const hadMeaning = word.meanings.some((meaning) => meaning.meaning)

  // 表示にしていない項目も、値があれば直せるように出す
  const shown = EDITABLE.filter(
    (field) =>
      field === 'meaning' ||
      fields.includes(field) ||
      word.meanings.some((meaning) => meaning[field]),
  )

  const change = (changes: Partial<Draft>) => {
    setError(undefined)
    setDraft((current) => ({ ...current, ...changes }))
  }
  const changeMeaning = (index: number, field: WordFieldKey, value: string) =>
    change({
      meanings: draft.meanings.map((meaning, position) =>
        position === index ? { ...meaning, [field]: value } : meaning,
      ),
    })

  const cancel = async () => {
    if (
      isDirty &&
      !(await confirm({ title: '変更を捨てますか？', confirmLabel: '捨てる', destructive: true }))
    ) {
      return false
    }
    if (uploaded.current) discardPhoto(uploaded.current)
    onDone(false)
    return true
  }

  // 端末の戻る操作は、画面ではなく編集を閉じる
  const navigation = useNavigation()
  const cancelRef = useRef(cancel)
  useEffect(() => {
    cancelRef.current = cancel
  })
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        event.preventDefault()
        void cancelRef.current()
      }),
    [navigation],
  )
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing) void cancelRef.current()
    }
    globalThis.addEventListener('keydown', onKeyDown)
    return () => globalThis.removeEventListener('keydown', onKeyDown)
  }, [])

  const save = async () => {
    const request = toRequest(draft, hadMeaning)
    if (!request.text) return setError({ field: 'text', message: '言葉を入力してください' })
    const parsed = WordMutationRequestSchema.safeParse(request)
    if (!parsed.success) {
      haptics.warning()
      return setError({ field: 'meaning', message: '意味を入力してください' })
    }
    setSaving(true)
    try {
      if (request.text !== word.text) {
        const found = await parseResponse(
          client.api.v1.sets[':setId'].words.lookup.$get({
            param: { setId },
            query: { text: request.text },
          }),
        )
        if (found.existing && found.existing.id !== word.id) {
          haptics.warning()
          setSaving(false)
          return setError({ field: 'text', message: 'この言葉はもう集めています' })
        }
      }
      await parseResponse(
        client.api.v1.sets[':setId'].words[':wordId'].$put({
          param: { setId, wordId: word.id },
          json: request,
        }),
      )
      haptics.success()
      onDone(true)
    } catch {
      haptics.error()
      setSaving(false)
      setError({
        field: 'form',
        message: '保存できませんでした。通信を確認して、もう一度お試しください',
      })
    }
  }

  const replacePhoto = async () => {
    const picked = await pickPhoto('library').catch(() => null)
    if (!picked || picked === 'denied') return
    setUploading(true)
    try {
      const key = await uploadPhoto(picked)
      if (uploaded.current) discardPhoto(uploaded.current)
      uploaded.current = key
      setPhotoUri(picked.uri)
      change({ imageKey: key })
    } catch {
      haptics.error()
      setError({ field: 'form', message: '写真を送れませんでした' })
    } finally {
      setUploading(false)
    }
  }

  const locate = async () => {
    setLocating(true)
    const result = await findPlace()
    setLocating(false)
    if (result.status === 'ok') return change({ locationLabel: result.label })
    setError({
      field: 'form',
      message:
        result.status === 'denied'
          ? '位置情報が許可されていません。場所の名前は手で書けます'
          : '現在地の名前が取れませんでした',
    })
  }

  return (
    <SafeAreaView style={styles.screen}>
      {/* 保存とやめるは、下まで書き進んでも届く位置に固定する */}
      <View style={[styles.column, styles.bar]}>
        <Button label="やめる" variant="ghost" size="sm" onPress={() => void cancel()} />
        <Button
          label="保存"
          loadingLabel="保存中"
          size="sm"
          loading={isSaving}
          disabled={isUploading}
          onPress={() => void save()}
        />
      </View>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.column, styles.form]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <TextField
            label="言葉"
            value={draft.text}
            onChangeText={(text) => change({ text })}
            maxLength={WORD_TEXT_MAX_LENGTH}
            autoCapitalize="none"
            error={error?.field === 'text' ? error.message : undefined}
            style={styles.word}
          />

          {draft.meanings.map((meaning, index) => (
            <View key={meaning.id ?? `new-${meaning.slot}`} style={styles.meaning}>
              <View style={styles.meaningHead}>
                <Text variant="label" tone="muted">
                  {draft.meanings.length > 1 ? `意味 ${index + 1}` : '意味'}
                </Text>
                {draft.meanings.length > 1 && (
                  <IconButton
                    label={`意味 ${index + 1} を消す`}
                    icon="trash-2"
                    color={colors.inkMuted}
                    onPress={() =>
                      change({
                        meanings: draft.meanings.filter((_, position) => position !== index),
                      })
                    }
                  />
                )}
              </View>
              {shown.map((field) => (
                <TextField
                  key={field}
                  label={WORD_FIELDS[field].label}
                  hideLabel={field === 'meaning'}
                  value={meaning[field]}
                  onChangeText={(value) => changeMeaning(index, field, value)}
                  multiline={MULTILINE.includes(field)}
                  error={
                    field === 'meaning' && error?.field === 'meaning' && !meaning.meaning.trim()
                      ? error.message
                      : undefined
                  }
                  style={MULTILINE.includes(field) && styles.area}
                />
              ))}
            </View>
          ))}
          {draft.meanings.length < MAX_MEANINGS && (
            <Button
              label="意味を足す"
              variant="secondary"
              icon="plus"
              onPress={() => {
                const used = new Set(draft.meanings.map((meaning) => meaning.slot))
                const slot = [1, 2, 3, 4, 5].find((candidate) => !used.has(candidate))!
                change({ meanings: [...draft.meanings, emptyMeaning(slot)] })
              }}
            />
          )}

          <TextField
            label="出会った場所"
            value={draft.locationLabel}
            onChangeText={(locationLabel) => change({ locationLabel })}
            maxLength={80}
            trailing={
              <IconButton
                label="現在地を入れる"
                icon="map-pin"
                color={isLocating ? colors.inkFaint : colors.inkSoft}
                disabled={isLocating}
                onPress={() => void locate()}
                style={styles.locate}
              />
            }
          />

          <View style={styles.photo}>
            <Text variant="label" tone="soft">
              写真
            </Text>
            {draft.imageKey && (
              <Image
                source={photoUri ? { uri: photoUri } : photoSource(draft.imageKey)}
                style={styles.image}
                contentFit="cover"
                alt="添付した写真"
              />
            )}
            <View style={styles.photoActions}>
              <Button
                label={draft.imageKey ? '写真を替える' : '写真を付ける'}
                loadingLabel="送っています"
                variant="secondary"
                icon="image"
                loading={isUploading}
                onPress={() => void replacePhoto()}
              />
              {draft.imageKey && (
                <Button
                  label="写真を外す"
                  variant="ghost"
                  onPress={() => {
                    setPhotoUri(null)
                    change({ imageKey: null })
                  }}
                />
              )}
            </View>
          </View>

          {error?.field === 'form' && (
            <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
              {error.message}
            </Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  form: { gap: space(4), paddingHorizontal: SCREEN_PADDING, paddingBottom: space(8) },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space(3),
    paddingVertical: space(2),
  },
  word: { fontSize: 24, fontFamily: fonts.word },
  meaning: { gap: space(3) },
  meaningHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    marginBottom: -space(2),
  },
  area: { minHeight: 72 },
  locate: { marginRight: -space(3) },
  photo: { gap: space(2) },
  image: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.control },
  photoActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
})
