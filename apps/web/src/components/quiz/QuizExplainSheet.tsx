import { Sheet } from '~/components/ui/Sheet'
import { useRef } from 'react'
import { useQuizExplanation } from '~/hooks/use-quiz'
import { haptic } from '~/lib/haptic'
import type { QuizExplainMeaning } from '~/types'

interface QuizExplainSheetProps {
    isOpen: boolean
    onClose: () => void
    wordSetId: string
    wordId: string | null
    // 編集ボタンタップ時。呼び出し側で解説シートを閉じ、編集ドロワーを開く
    onEdit: (wordId: string) => void
}

// 結果一覧タップ時の解説ボトムシート。共通の BottomSheet
// （オーバーレイ + rounded-t-3xl + つまみ・下スワイプで閉じる）を使う。
export function QuizExplainSheet({ isOpen, onClose, wordSetId, wordId, onEdit }: QuizExplainSheetProps) {
    // 閉じる動きの間も中身を保つため、直前の言葉を覚えておく
    const lastWordIdRef = useRef(wordId)
    if (wordId) lastWordIdRef.current = wordId
    const shownWordId = lastWordIdRef.current
    const { data: explain, isLoading, isError } = useQuizExplanation(wordSetId, shownWordId ?? '', isOpen && !!shownWordId)

    return (
        <Sheet open={isOpen} onClose={onClose} title="解説" hideTitle>
            <div className="pt-2 space-y-6">
                    {isError ? (
                        <div className="py-10 text-center text-sm text-ink-muted">
                            解説を読み込めませんでした
                        </div>
                    ) : isLoading || !explain ? (
                        <ExplainSkeleton />
                    ) : (
                        <>
                            <div className="flex items-start justify-between gap-2">
                                <div className="space-y-1 min-w-0">
                                    <h2 className="font-word text-[1.6rem] text-ink break-words">{explain.text}</h2>
                                    {explain.locationLabel && (
                                        <p className="text-[13px] text-ink-muted">{explain.locationLabel}</p>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        haptic('light')
                                        if (wordId) onEdit(wordId)
                                    }}
                                    className="shrink-0 h-9 px-4 rounded-full border border-line text-ink-muted text-[13px] font-medium active:scale-[0.96] active:bg-wash transition-[color,background-color,transform]"
                                >
                                    編集する
                                </button>
                            </div>

                            <div className="space-y-4">
                                {explain.meanings.map((meaning, idx) => (
                                    <MeaningBlock key={meaning.id} meaning={meaning} index={idx} />
                                ))}
                            </div>
                        </>
                    )}
            </div>
        </Sheet>
    )
}

// 意味1件分のブロック。null の欄は出さず、整った階層で表示する。
function MeaningBlock({ meaning, index }: { meaning: QuizExplainMeaning; index: number }) {
    const fields: { label: string; value: string }[] = [
        { label: '品詞', value: meaning.partOfSpeech ?? '' },
        { label: '発音', value: meaning.phonetic ?? '' },
        { label: '例文', value: meaning.example ?? '' },
        { label: 'コロケーション', value: meaning.collocation ?? '' },
        { label: '類語', value: meaning.synonym ?? '' },
        { label: '語源', value: meaning.etymology ?? '' },
        { label: '出典', value: meaning.source ?? '' },
    ].filter((field) => field.value.trim() !== '')

    return (
        <div className="rounded-2xl border border-line bg-paper-sunken p-4 space-y-3">
            <div className="flex items-center gap-2">
                <span className="text-[11px] text-ink-muted font-medium">意味 {index + 1}</span>
                {meaning.isRemembered && (
                    <div className="w-4 h-4 rounded-full bg-success-soft border border-success/40 flex items-center justify-center">
                        <div className="w-1.5 h-1.5 rounded-full bg-success" />
                    </div>
                )}
            </div>
            <p className="text-[15px] text-ink-soft leading-snug">{meaning.meaning}</p>
            {fields.length > 0 && (
                <div className="space-y-2 pt-1">
                    {fields.map((field) => (
                        <div key={field.label} className="flex gap-3 text-[13px]">
                            <span className="text-ink-muted shrink-0 w-[76px]">{field.label}</span>
                            <span className="text-ink-muted leading-snug">{field.value}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

// 解説取得中のスケルトン
function ExplainSkeleton() {
    return (
        <div className="space-y-4 animate-pulse">
            <div className="h-7 w-32 bg-wash rounded-lg" />
            <div className="h-28 w-full bg-wash rounded-2xl" />
            <div className="h-28 w-full bg-wash rounded-2xl" />
        </div>
    )
}
