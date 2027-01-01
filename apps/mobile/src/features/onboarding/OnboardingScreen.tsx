import type { WordSetPreset } from '@hudeato/schema'
import { useQuery } from '@tanstack/react-query'
import { router, type Href } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { createWordSetErrorMessage, useCreateWordSet } from '~/features/word-sets/queries'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { client, parseResponse } from '~/lib/api-client'
import { haptics } from '~/lib/haptics'
import { pendingDestination } from '~/lib/pending-destination'
import { useCurrentUser, useSession } from '~/lib/session'
import { colors, CONTENT_MAX_WIDTH, radius, SCREEN_PADDING, space } from '~/theme'
import { Button } from '~/ui/Button'
import { ErrorState } from '~/ui/ErrorState'
import { SegmentedControl } from '~/ui/SegmentedControl'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { Text } from '~/ui/Text'
import { completeOnboarding, useNeedsOnboarding } from './completion'
import { FlipCard } from './FlipCard'

type Choice = 'start' | 'later'

/** 何を集めるかを選び、例の札を裏返して試してから、最初のセットを作る。 */
export function OnboardingScreen() {
  const user = useCurrentUser()
  const { state } = useSession()
  const needsOnboarding = useNeedsOnboarding(user, state.status === 'signedIn' && state.isOffline)
  const presets = useQuery({
    queryKey: ['presets'],
    queryFn: async () => (await parseResponse(client.api.v1.presets.$get())).presets,
    staleTime: Infinity,
  })
  const { wordSets, status, selectWordSet, refetch } = useWordSets()
  const createSet = useCreateWordSet()
  const [presetId, setPresetId] = useState<string | null>(null)
  const [busy, setBusy] = useState<Choice | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [done, setDone] = useState<{ choice: Choice; destination: Href | null } | null>(null)
  const wasNeeded = useRef(needsOnboarding)

  const preset: WordSetPreset | undefined =
    presets.data?.find((item) => item.id === presetId) ?? presets.data?.[0]

  useEffect(() => {
    // 済んだ扱いになってから移る（それまで、ほかの画面は開けない）
    if (needsOnboarding) return
    if (done) {
      if (router.canGoBack()) router.back()
      else router.replace('/')
      if (done.destination) router.push(done.destination)
      else if (done.choice === 'start') router.push('/capture')
    } else if (wasNeeded.current && !busy) {
      // ほかの端末で済ませていたと分かった
      router.replace('/')
    }
  }, [needsOnboarding, done, busy])

  const finish = async (choice: Choice) => {
    if (busy) return
    setBusy(choice)
    setErrorMessage(null)
    try {
      if (preset) {
        // やり直しで同じセットを2つ作らない
        let setId = wordSets.find((set) => set.name === preset.name)?.id
        if (!setId && (choice === 'start' || wordSets.length === 0)) {
          const created = await createSet.mutateAsync({ name: preset.name, presetId: preset.id })
          setId = created.data?.id
        }
        if (setId) selectWordSet(setId)
      }
      // 深いリンクで来た人は、開こうとしていた画面へ進める
      const destination = pendingDestination() as Href | null
      await completeOnboarding(user.id)
      haptics.success()
      setDone({ choice, destination })
    } catch (error) {
      haptics.error()
      setErrorMessage(createWordSetErrorMessage(error))
      setBusy(null)
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.column}>
          <View style={styles.heading}>
            <Text variant="title">どんな言葉を集めますか</Text>
            <Text tone="muted">集める項目は、あとから変えられます。</Text>
          </View>
          {presets.isError || status === 'error' ? (
            <ErrorState
              title="はじめの準備ができませんでした"
              isRetrying={presets.isFetching}
              onRetry={() => {
                refetch()
                void presets.refetch()
              }}
            />
          ) : preset && presets.data ? (
            <>
              <SegmentedControl
                label="集める言葉の種類"
                options={presets.data.map((item) => ({ value: item.id, label: item.name }))}
                value={preset.id}
                onChange={setPresetId}
              />
              <View style={styles.cards}>
                {preset.examples.map((example) => (
                  <FlipCard key={`${preset.id}:${example.text}`} example={example} />
                ))}
              </View>
            </>
          ) : (
            <SkeletonRegion style={styles.cards}>
              <Skeleton height={52} radius={radius.pill} />
              <Skeleton height={120} radius={radius.card} />
              <Skeleton height={120} radius={radius.card} />
              <Skeleton height={120} radius={radius.card} />
            </SkeletonRegion>
          )}
        </View>
      </ScrollView>
      <View style={[styles.column, styles.footer]}>
        {errorMessage && (
          <Text variant="caption" tone="danger" align="center" accessibilityLiveRegion="polite">
            {errorMessage}
          </Text>
        )}
        <Button
          label="このセットで始める"
          loadingLabel="用意しています"
          size="lg"
          block
          silent
          loading={busy === 'start'}
          disabled={!preset || status !== 'ready' || busy === 'later'}
          onPress={() => void finish('start')}
        />
        <Button
          label="あとで"
          loadingLabel="用意しています"
          variant="ghost"
          block
          loading={busy === 'later'}
          disabled={status !== 'ready' || presets.isPending || busy === 'start'}
          onPress={() => void finish('later')}
        />
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flexGrow: 1, paddingVertical: space(4) },
  column: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: SCREEN_PADDING,
    gap: space(4),
  },
  heading: { gap: space(1), paddingTop: space(2) },
  cards: { gap: space(3) },
  footer: { gap: space(1), paddingTop: space(2), paddingBottom: space(2) },
})
