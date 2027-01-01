import { useEffect, useRef, useState } from 'react'
import { BsCheck, BsX } from 'react-icons/bs'
import { WordEntryDrawer } from '~/components/WordEntryDrawer'
import { useInvalidateQuizAfterWordEdit } from '~/hooks/use-quiz'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { QuizExplainSheet } from './QuizExplainSheet'
import { QuizSpinner } from './QuizSpinner'
import type { QuizDirection, QuizSessionItem } from '~/types'

// フッターの出し分け。ライブ結果(その場でクイズを終えた直後)は
// やり直す/次へ の2アクション + 開始画面に戻る、履歴結果(過去セッションの再表示)は「戻る」のみを出す。
type QuizResultFooter =
    | {
          mode: 'live'
          isGeneratingNext: boolean
          onNext: () => void
          onRetrySame: () => void
          onQuit: () => void
      }
    | { mode: 'history'; onBack: () => void }

interface QuizResultScreenProps {
    wordSetId: string
    // 表示用レコード配列。ライブ結果・履歴結果のどちらも同じ形（QuizSessionItem）で渡す。
    items: QuizSessionItem[]
    footer: QuizResultFooter
    // 出題の向き。言葉を出している側を言葉の書体にする
    direction: QuizDirection
}

// 結果一覧画面。スコアサマリ + 各問リスト。行タップで解説シートを開く。
// ライブ結果・過去履歴の再表示の両方から呼ばれる（表示用レコード配列を受けるだけの純表示コンポーネント）。
export function QuizResultScreen({ wordSetId, items, footer, direction }: QuizResultScreenProps) {
    const isWordPrompt = direction === 'wordToMeaning'
    const [explainWordId, setExplainWordId] = useState<string | null>(null)
    // 解説シートの「編集」から開く単語編集ドロワー
    const [editingWordId, setEditingWordId] = useState<string | null>(null)
    const invalidateAfterWordEdit = useInvalidateQuizAfterWordEdit(wordSetId)
    // 解説シートを閉じるアニメーション(300ms)が終わってから編集ドロワーを開くためのタイマー
    const editOpenTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        return () => {
            if (editOpenTimeoutRef.current) clearTimeout(editOpenTimeoutRef.current)
        }
    }, [])

    // 解説シートの編集ボタン: 二重シートを避けるため、解説シートを閉じてから編集ドロワーを開く
    const handleEditFromExplain = (wordId: string) => {
        setExplainWordId(null)
        editOpenTimeoutRef.current = setTimeout(() => {
            setEditingWordId(wordId)
        }, 300)
    }

    // 編集ドロワーを閉じたタイミングで解説・履歴詳細のキャッシュを無効化する
    // （解説シートには戻らず結果画面に戻る）
    const handleCloseEdit = () => {
        if (editingWordId) invalidateAfterWordEdit(editingWordId)
        setEditingWordId(null)
    }

    const total = items.length
    const correctCount = items.filter((item) => item.correct).length
    const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0
    const isPerfect = total > 0 && correctCount === total

    return (
        <div className="space-y-6">
            {/* スコアサマリ */}
            <section className="rounded-3xl border border-line bg-paper-sunken backdrop-blur-xl px-6 py-8 text-center space-y-2">
                {isPerfect && (
                    <div className="text-[13px] font-medium text-success">全問正解！お見事です</div>
                )}
                <div className="text-[2.75rem] leading-none font-medium text-ink">
                    {correctCount}
                    <span className="text-ink-muted text-[1.5rem]"> / {total}</span>
                </div>
                <p className="text-sm text-ink-muted">正答率 {accuracy}%</p>
            </section>

            {/* 各問リスト */}
            <section className="space-y-2">
                {items.map((item) => (
                    <button
                        key={`${item.wordId}-${item.meaningId}`}
                        type="button"
                        onClick={() => {
                            haptic('light')
                            setExplainWordId(item.wordId)
                        }}
                        className="w-full bg-white border border-line rounded-[14px] p-4 flex items-start gap-3 text-left shadow-[0_1px_3px_rgba(0,0,0,0.02)] active:scale-[0.98] transition-transform"
                    >
                        <div
                            className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center mt-0.5 ${
                                item.correct ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
                            }`}
                        >
                            {item.correct ? <BsCheck className="h-4 w-4" /> : <BsX className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p
                                className={cn(
                                    'text-ink-soft',
                                    isWordPrompt ? 'font-word text-lg' : 'text-[14px]',
                                    'leading-snug',
                                )}
                            >
                                {item.prompt}
                            </p>
                            {/* 未回答(selectedText=null)は「わからない」と時間切れの2種類。
                                skipped で区別する（既存セッションには skipped が無いため時間切れ扱い） */}
                            <p
                                className={`text-[13px] mt-1 ${
                                    item.selectedText === null ? 'italic text-ink-muted' : 'text-ink-muted'
                                }`}
                            >
                                あなたの回答:{' '}
                                {item.selectedText ? (
                                    <span className={cn(!isWordPrompt && 'font-word')}>{item.selectedText}</span>
                                ) : item.skipped ? (
                                    'わからない'
                                ) : (
                                    '時間切れ'
                                )}
                            </p>
                            {!item.correct && (
                                <p className="text-[13px] text-success mt-0.5">
                                    正解: <span className={cn(!isWordPrompt && 'font-word')}>{item.correctText}</span>
                                </p>
                            )}
                        </div>
                    </button>
                ))}
            </section>

            {/* フッターアクション */}
            {footer.mode === 'live' ? (
                <section className="space-y-3 pt-2">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => {
                                haptic('light')
                                footer.onRetrySame()
                            }}
                            className="flex-1 h-12 rounded-full border border-line text-ink-soft text-[14px] font-medium active:scale-[0.98] transition-transform"
                        >
                            クイズをやり直す
                        </button>
                        <button
                            type="button"
                            disabled={footer.isGeneratingNext}
                            onClick={() => {
                                haptic('medium')
                                footer.onNext()
                            }}
                            className="flex-1 h-12 rounded-full bg-ink text-white text-[14px] font-medium flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60"
                        >
                            {footer.isGeneratingNext ? <QuizSpinner /> : '次のクイズへ'}
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            haptic('light')
                            footer.onQuit()
                        }}
                        className="w-full h-12 rounded-full text-ink-muted text-[14px] font-medium active:scale-[0.98] transition-transform"
                    >
                        開始画面に戻る
                    </button>
                </section>
            ) : (
                <section className="pt-2">
                    <button
                        type="button"
                        onClick={() => {
                            haptic('light')
                            footer.onBack()
                        }}
                        className="w-full h-12 rounded-full border border-line text-ink-soft text-[14px] font-medium active:scale-[0.98] transition-transform"
                    >
                        戻る
                    </button>
                </section>
            )}

            <QuizExplainSheet
                isOpen={explainWordId !== null}
                onClose={() => setExplainWordId(null)}
                wordSetId={wordSetId}
                wordId={explainWordId}
                onEdit={handleEditFromExplain}
            />

            <WordEntryDrawer
                isOpen={editingWordId !== null}
                onClose={handleCloseEdit}
                wordSetId={wordSetId}
                existingWordId={editingWordId}
            />
        </div>
    )
}
