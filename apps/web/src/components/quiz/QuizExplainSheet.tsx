import { WORD_FIELDS } from '@hudeato/schema'
import { useRef, useState } from 'react'
import { LuPencil } from 'react-icons/lu'
import { Button } from '~/components/ui/Button'
import { ErrorState } from '~/components/ui/ErrorState'
import { Phrases } from '~/components/ui/Phrases'
import { Sheet } from '~/components/ui/Sheet'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { FitWord } from '~/components/word/FitWord'
import { SourceView } from '~/components/word/SourceView'
import { WordSheet } from '~/components/word/WordSheet'
import { useInvalidateQuizAfterWordEdit, useQuizExplanation } from '~/hooks/use-quiz'
import type { QuizExplainMeaning } from '~/types'

// 結果から1語を開いたときの解説。直すときは、この面を閉じて言葉の編集を開く
export function QuizExplainSheet({
    wordSetId,
    wordId,
    onClose,
}: {
    wordSetId: string
    wordId: string | null
    onClose: () => void
}) {
    // 閉じる動きの間も中身を保つため、直前の言葉を覚えておく
    const lastWordIdRef = useRef(wordId)
    if (wordId) lastWordIdRef.current = wordId
    const shownWordId = lastWordIdRef.current ?? ''
    const word = useQuizExplanation(wordSetId, shownWordId, wordId !== null)
    const invalidate = useInvalidateQuizAfterWordEdit(wordSetId)
    const [editingId, setEditingId] = useState<string | null>(null)

    return (
        <>
            <Sheet
                open={wordId !== null}
                onClose={onClose}
                title="解説"
                hideTitle
                footer={
                    <Button
                        variant="secondary"
                        size="lg"
                        block
                        icon={<LuPencil aria-hidden />}
                        onClick={() => {
                            onClose()
                            setEditingId(shownWordId)
                        }}
                    >
                        この言葉を直す
                    </Button>
                }
            >
                <div className="space-y-5 pt-2">
                    {word.data ? (
                        <>
                            <div className="min-w-0 space-y-1">
                                <h2 className="@container break-words font-word text-[1.75rem] text-ink">
                                    <FitWord text={word.data.text} />
                                </h2>
                                {word.data.locationLabel && (
                                    <p className="text-[13px] text-ink-muted">{word.data.locationLabel}で出会った言葉</p>
                                )}
                            </div>
                            {word.data.meanings.map((meaning, index) => (
                                <MeaningBlock
                                    key={meaning.id}
                                    meaning={meaning}
                                    number={word.data.meanings.length > 1 ? index + 1 : null}
                                />
                            ))}
                        </>
                    ) : word.isError ? (
                        <ErrorState
                            title="解説を読み込めませんでした"
                            onRetry={() => void word.refetch()}
                            isRetrying={word.isFetching}
                        />
                    ) : (
                        <SkeletonRegion className="space-y-4">
                            <Skeleton className="h-8 w-32" />
                            <Skeleton className="h-28" />
                        </SkeletonRegion>
                    )}
                </div>
            </Sheet>
            <WordSheet
                wordSetId={wordSetId}
                wordId={editingId}
                onClose={() => {
                    if (editingId) invalidate(editingId)
                    setEditingId(null)
                }}
            />
        </>
    )
}

function MeaningBlock({ meaning, number }: { meaning: QuizExplainMeaning; number: number | null }) {
    const fields = (['partOfSpeech', 'phonetic', 'example', 'collocation', 'synonym', 'etymology', 'source'] as const)
        .map((key) => ({ key, label: WORD_FIELDS[key].label, value: meaning[key] }))
        .filter((field) => field.value?.trim())

    return (
        <div className="space-y-3 border-t border-line pt-4">
            <p className="break-words text-[15px] leading-relaxed text-ink">
                {number && <span className="mr-2 text-[13px] text-ink-muted">{number}</span>}
                <Phrases text={meaning.meaning} />
            </p>
            {fields.length > 0 && (
                <dl className="space-y-2 text-[13px] leading-relaxed">
                    {fields.map((field) => (
                        <div key={field.label} className="flex gap-3">
                            <dt className="w-24 shrink-0 text-ink-muted">{field.label}</dt>
                            <dd className="min-w-0 break-words text-ink-soft">
                                {field.key === 'source' ? <SourceView value={field.value ?? ''} /> : <Phrases text={field.value ?? ''} />}
                            </dd>
                        </div>
                    ))}
                </dl>
            )}
        </div>
    )
}
