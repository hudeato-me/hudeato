import type { QuizExplainResponse, WordMutationRequest } from '@hudeato/schema'
import { WORD_TEXT_MAX_LENGTH } from '@hudeato/schema'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '~/components/ui/Button'
import { Dialog } from '~/components/ui/Dialog'
import { ErrorState } from '~/components/ui/ErrorState'
import { Sheet } from '~/components/ui/Sheet'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { TextArea, TextField } from '~/components/ui/TextField'
import { WordSheet } from '~/components/word/WordSheet'
import { useIsDesktop } from '~/hooks/use-media-query'
import { quizExplainQuery, useInvalidateQuizAfterWordEdit, useQuizExplanation } from '~/hooks/use-quiz'
import { useUpdateWord } from '~/hooks/use-words'

export interface QuickEditTarget {
    wordId: string
    meaningId: string
}

export interface WordEdit extends QuickEditTarget {
    text: string
    meaning: string
}

const FORM_ID = 'quick-edit-word'

/** 直していない欄（場所・写真・例文など）はそのまま送り返す */
const toMutation = (
    word: QuizExplainResponse,
    meaningId: string,
    text: string,
    meaning: string,
): WordMutationRequest => ({
    text,
    locationLabel: word.locationLabel,
    imageKey: word.imageKey,
    // 覚えたかどうかはサーバーが持つ値なので、送られても読まれない
    meanings: word.meanings.map((item) => (item.id === meaningId ? { ...item, meaning } : item)),
})

/** 学習の途中で、言葉と意味だけをその場で直す */
export function QuickEditDialog({
    wordSetId,
    target,
    onClose,
    onSaved,
}: {
    wordSetId: string
    target: QuickEditTarget | null
    onClose: () => void
    onSaved: (edit: WordEdit) => void
}) {
    const isDesktop = useIsDesktop()
    // 閉じる動きの間も中身を保つ
    const lastTargetRef = useRef(target)
    if (target) lastTargetRef.current = target
    const shown = lastTargetRef.current

    const word = useQuizExplanation(wordSetId, shown?.wordId ?? '', target !== null)
    const update = useUpdateWord(wordSetId)
    const invalidate = useInvalidateQuizAfterWordEdit(wordSetId)
    const queryClient = useQueryClient()
    // 詳細で全部の欄を直している言葉
    const [detail, setDetail] = useState<QuickEditTarget | null>(null)
    const [isSaving, setSaving] = useState(false)

    const save = (text: string, meaning: string) => {
        if (!shown || !word.data || isSaving) return
        setSaving(true)
        update.mutate(
            { wordId: shown.wordId, data: toMutation(word.data, shown.meaningId, text, meaning) },
            {
                onSuccess: () => {
                    invalidate(shown.wordId)
                    onSaved({ ...shown, text, meaning })
                    onClose()
                },
                onSettled: () => setSaving(false),
            },
        )
    }

    const close = () => {
        update.reset()
        onClose()
    }

    // 詳細で直した言葉と意味を、出題中の画面にも映す
    const closeDetail = async () => {
        const edited = detail
        setDetail(null)
        if (!edited) return
        invalidate(edited.wordId)
        try {
            const latest = await queryClient.fetchQuery(quizExplainQuery(wordSetId, edited.wordId))
            const current =
                latest.meanings.find((item) => item.id === edited.meaningId) ?? latest.meanings[0]
            if (current) onSaved({ ...edited, text: latest.text, meaning: current.meaning })
        } catch {
            // 取り直せなくても、出題はそのまま続けられる
        }
    }

    const meaning = word.data?.meanings.find((item) => item.id === shown?.meaningId)
    const body =
        word.data && meaning ? (
            <EditForm
                key={meaning.id}
                initialText={word.data.text}
                initialMeaning={meaning.meaning}
                hasFailed={update.isError}
                onSubmit={save}
            />
        ) : word.isError || word.data ? (
            <ErrorState
                title="この言葉を読み込めませんでした"
                onRetry={() => void word.refetch()}
                isRetrying={word.isFetching}
                className="py-4"
            />
        ) : (
            <SkeletonRegion className="space-y-3">
                <Skeleton className="h-17" />
                <Skeleton className="h-26" />
            </SkeletonRegion>
        )

    const footer = (
        <>
            <Button
                variant="ghost"
                className="mr-auto"
                onClick={() => {
                    if (!shown) return
                    close()
                    setDetail(shown)
                }}
            >
                くわしく直す
            </Button>
            <Button type="submit" form={FORM_ID} loading={isSaving} disabled={!meaning} haptic="medium">
                保存する
            </Button>
        </>
    )

    return (
        <>
            {isDesktop ? (
                <Dialog open={target !== null} onClose={close} title="言葉を直す" size="md" footer={footer}>
                    {body}
                </Dialog>
            ) : (
                <Sheet
                    open={target !== null}
                    onClose={close}
                    title="言葉を直す"
                    footer={<div className="flex justify-end gap-2">{footer}</div>}
                >
                    <div className="pt-2">{body}</div>
                </Sheet>
            )}
            <WordSheet
                wordSetId={wordSetId}
                wordId={detail?.wordId ?? null}
                onClose={() => void closeDetail()}
            />
        </>
    )
}

function EditForm({
    initialText,
    initialMeaning,
    hasFailed,
    onSubmit,
}: {
    initialText: string
    initialMeaning: string
    hasFailed: boolean
    onSubmit: (text: string, meaning: string) => void
}) {
    const [text, setText] = useState(initialText)
    const [meaning, setMeaning] = useState(initialMeaning)

    const submit = (event?: FormEvent) => {
        event?.preventDefault()
        if (text.trim() && meaning.trim()) onSubmit(text.trim(), meaning.trim())
    }

    const submitOnModEnter = (event: KeyboardEvent) => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) submit(event as unknown as FormEvent)
    }

    return (
        <form id={FORM_ID} onSubmit={submit} className="space-y-4 pb-1">
            <TextField
                label="言葉"
                value={text}
                maxLength={WORD_TEXT_MAX_LENGTH}
                onChange={(event) => setText(event.target.value)}
                error={text.trim() ? undefined : '言葉を入力してください'}
                data-autofocus
            />
            <TextArea
                label="意味"
                value={meaning}
                rows={3}
                onChange={(event) => setMeaning(event.target.value)}
                onKeyDown={submitOnModEnter}
                error={meaning.trim() ? undefined : '意味を入力してください'}
            />
            <p role="alert" className="min-h-5 text-[13px] text-danger">
                {hasFailed && '保存できませんでした。もう一度「保存する」を押してください。'}
            </p>
        </form>
    )
}
