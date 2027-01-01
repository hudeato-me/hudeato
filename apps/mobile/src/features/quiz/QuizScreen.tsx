import {
  QuizSessionItemSchema,
  type QuizDirection,
  type QuizQuestion,
  type QuizScope,
  type QuizSessionItem,
  type QuizTimeLimit,
} from '@hudeato/schema'
import { useQueryClient } from '@tanstack/react-query'
import { Stack } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { prepareAnswerSounds } from '~/features/speech/sounds'
import { WordSetGate } from '~/features/word-sets/WordSetGate'
import { useWordSets } from '~/features/word-sets/WordSetProvider'
import { usePreferences } from '~/lib/preferences'
import { colors, radius, SCREEN_PADDING, space } from '~/theme'
import { Button } from '~/ui/Button'
import { confirm } from '~/ui/confirm'
import { ErrorState } from '~/ui/ErrorState'
import { Screen, ScreenHeader } from '~/ui/Screen'
import { Skeleton, SkeletonRegion } from '~/ui/Skeleton'
import { useToast } from '~/ui/Toast'
import { sendAnswer, useGenerateQuiz, useQuizSession, useSaveQuizSession } from './queries'
import { QuizConfig, type StartProblem } from './QuizConfig'
import { QuizPlaying } from './QuizPlaying'
import { QuizResult } from './QuizResult'

type Run = {
  /** 同じ問題をやり直したときに、画面を作り直すための番号 */
  round: number
  questions: QuizQuestion[]
  scope: QuizScope
  direction: QuizDirection
  timeLimit: QuizTimeLimit
}

type Phase =
  | { name: 'config' }
  | { name: 'playing'; run: Run; index: number }
  | { name: 'result'; run: Run; items: QuizSessionItem[] }
  | { name: 'history'; sessionId: string }

export function QuizScreen() {
  const { selectedSet } = useWordSets()
  if (!selectedSet) {
    return (
      <Screen title="4択クイズ" leading="back">
        <WordSetGate>{null}</WordSetGate>
      </Screen>
    )
  }
  return <Quiz key={selectedSet.id} setId={selectedSet.id} setName={selectedSet.name} />
}

function Quiz({ setId, setName }: { setId: string; setName: string }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { preferences } = usePreferences()
  const [phase, setPhase] = useState<Phase>({ name: 'config' })
  const [problem, setProblem] = useState<StartProblem>(null)
  const [isWaiting, setWaiting] = useState(false)
  const [isAskingToQuit, setAskingToQuit] = useState(false)
  const generate = useGenerateQuiz()
  const { mutate: saveSession } = useSaveQuizSession(setId)
  // 出題順は直前の回答で決まるので、次を作る前に送信の終わりを待つ
  const pending = useRef(new Set<Promise<unknown>>())
  const answers = useRef<QuizSessionItem[]>([])
  const round = useRef(0)

  useEffect(prepareAnswerSounds, [])

  // 回答で覚えた状態が変わるので、一覧やホームの数字を取り直す
  const refreshWords = useCallback(() => {
    void Promise.allSettled(pending.current).then(() =>
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'quiz' }),
    )
  }, [queryClient])

  const begin = (run: Omit<Run, 'round'>) => {
    answers.current = []
    setPhase({ name: 'playing', run: { ...run, round: ++round.current }, index: 0 })
  }

  const start = async (scopeOverride?: QuizScope) => {
    if (isWaiting || generate.isPending) return
    const { direction, count, timeLimit } = preferences.quiz
    const scope = scopeOverride ?? preferences.quiz.scope
    setProblem(null)
    setWaiting(true)
    await Promise.allSettled(pending.current)
    try {
      const quiz = await generate.mutateAsync({ setId, scope, direction, count })
      if (quiz.questions.length === 0) {
        setProblem({ kind: 'empty', scope })
        setPhase({ name: 'config' })
      } else {
        begin({ questions: quiz.questions, scope, direction, timeLimit })
      }
    } catch {
      setProblem({ kind: 'error' })
      setPhase({ name: 'config' })
    }
    setWaiting(false)
  }

  const phaseRef = useRef(phase)
  phaseRef.current = phase

  const handleAnswer = useCallback(
    (item: QuizSessionItem) => {
      const current = phaseRef.current
      if (current.name !== 'playing') return
      const sending = sendAnswer(setId, {
        wordId: item.wordId,
        meaningId: item.meaningId,
        correct: item.correct,
      })
        .catch(() => {
          toast.show({
            id: 'quiz-answer',
            tone: 'danger',
            message: '回答を記録できませんでした。通信環境を確認してください',
          })
        })
        .finally(() => pending.current.delete(sending))
      pending.current.add(sending)
      answers.current = [...answers.current, QuizSessionItemSchema.parse(item)]

      const { run, index } = current
      if (index + 1 < run.questions.length) {
        setPhase({ name: 'playing', run, index: index + 1 })
        return
      }
      setPhase({ name: 'result', run, items: answers.current })
      saveSession({
        scope: run.scope,
        direction: run.direction,
        timeLimitSeconds: run.timeLimit,
        items: answers.current,
      })
      refreshWords()
    },
    [refreshWords, saveSession, setId, toast],
  )

  const leaveToConfig = useCallback(() => {
    if (answers.current.length > 0) refreshWords()
    setPhase({ name: 'config' })
  }, [refreshWords])

  const quit = useCallback(async () => {
    // 1問も答えていなければ、失うものが無いので確かめない
    if (answers.current.length > 0) {
      setAskingToQuit(true)
      const accepted = await confirm({
        title: 'クイズをやめますか',
        message: '答えた分の覚え具合は残ります。結果は保存されません。',
        confirmLabel: 'やめる',
        destructive: true,
      })
      setAskingToQuit(false)
      if (!accepted) return
    }
    leaveToConfig()
  }, [leaveToConfig])

  // Android の戻る操作は、画面を閉じる前に1段戻す
  const isInside = phase.name !== 'config'
  const isPlaying = phase.name === 'playing'
  useEffect(() => {
    if (!isInside) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isPlaying) void quit()
      else leaveToConfig()
      return true
    })
    return () => subscription.remove()
  }, [isInside, isPlaying, leaveToConfig, quit])

  return (
    <View style={styles.fill}>
      {/* 出題や結果の上では、端のスワイプで画面ごと閉じない */}
      <Stack.Screen options={{ gestureEnabled: !isInside }} />
      {phase.name === 'config' && (
        <QuizConfig
          setId={setId}
          setName={setName}
          isStarting={isWaiting || generate.isPending}
          problem={problem}
          onDismissProblem={() => setProblem(null)}
          onStart={(scope) => void start(scope)}
          onSelectHistory={(sessionId) => setPhase({ name: 'history', sessionId })}
        />
      )}
      {phase.name === 'playing' && (
        <QuizPlaying
          key={phase.run.round}
          questions={phase.run.questions}
          index={phase.index}
          direction={phase.run.direction}
          timeLimit={phase.run.timeLimit}
          isPaused={isAskingToQuit}
          onAnswer={handleAnswer}
          onQuit={() => void quit()}
        />
      )}
      {phase.name === 'result' && (
        <QuizResult
          setId={setId}
          title="結果"
          items={phase.items}
          direction={phase.run.direction}
          onClose={leaveToConfig}
          footer={
            <>
              <Button
                label="次のクイズへ"
                loadingLabel="問題を作っています"
                size="lg"
                block
                loading={isWaiting || generate.isPending}
                onPress={() => void start()}
              />
              <Button
                label="同じ問題をもう一度"
                variant="ghost"
                block
                onPress={() => begin(phase.run)}
              />
            </>
          }
        />
      )}
      {phase.name === 'history' && (
        <History setId={setId} sessionId={phase.sessionId} onBack={leaveToConfig} />
      )}
    </View>
  )
}

function History({
  setId,
  sessionId,
  onBack,
}: {
  setId: string
  sessionId: string
  onBack: () => void
}) {
  const { data, isError, refetch, isRefetching } = useQuizSession(setId, sessionId)

  if (data) {
    return (
      <QuizResult
        setId={setId}
        title="これまでの結果"
        items={data.items}
        direction={data.direction}
        onClose={onBack}
        footer={<Button label="戻る" variant="secondary" block onPress={onBack} />}
      />
    )
  }
  return (
    <SafeAreaView style={styles.fill}>
      <ScreenHeader title="これまでの結果" />
      {isError ? (
        <ErrorState
          title="結果を読み込めませんでした"
          onRetry={() => void refetch()}
          isRetrying={isRefetching}
        />
      ) : (
        <SkeletonRegion style={styles.skeleton}>
          <Skeleton height={140} radius={radius.card} />
          <Skeleton height={72} radius={radius.card} />
          <Skeleton height={72} radius={radius.card} />
        </SkeletonRegion>
      )}
      <View style={styles.back}>
        <Button label="戻る" variant="secondary" onPress={onBack} />
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.paper },
  skeleton: { paddingHorizontal: SCREEN_PADDING, gap: space(3) },
  back: { paddingTop: space(4), alignItems: 'center' },
})
