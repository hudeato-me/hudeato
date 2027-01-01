import { splitPhrases } from '@hudeato/shared/phrases'
import { Fragment, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'

// 大きく見せる字を詰めても、これより小さくはしない
const MIN_FONT_SIZE = 16

/**
 * 日本語を語の途中で折らずに見せる。文節の間にだけ折る場所を置くので、
 * コピーや読み上げの文字列は変わらない。
 */
export function Phrases({
    text,
    keepClauses = true,
}: {
    text: string
    /** 句読点の切れ目までを、入るかぎりひと行にする。書いている途中の文では行が跳ねるので切る */
    keepClauses?: boolean
}) {
    const ref = useRef<HTMLSpanElement>(null)
    const clauses = useMemo(() => splitPhrases(text), [text])
    useFitPhrases(ref, clauses, keepClauses)
    const isWhole = clauses.length === 1 && clauses[0]?.length === 1

    if (isWhole) return text
    return (
        <span ref={ref} className="phrases">
            {clauses.map((phrases, clause) => (
                <Fragment key={clause}>
                    {clause > 0 && <wbr />}
                    <span data-clause="">
                        {phrases.map((phrase, index) => (
                            <Fragment key={index}>
                                {index > 0 && <wbr />}
                                <span data-phrase="">{phrase}</span>
                            </Fragment>
                        ))}
                    </span>
                </Fragment>
            ))}
        </span>
    )
}

/** InkText の本文を文節で組む */
export const inkPhrases = (text: string, everInked: boolean) => <Phrases text={text} keepClauses={!everInked} />

const blockAround = (element: HTMLElement) => {
    let block = element.parentElement
    while (block && getComputedStyle(block).display === 'inline') block = block.parentElement
    return block
}

const widthInside = (block: HTMLElement) => {
    const { paddingLeft, paddingRight } = getComputedStyle(block)
    return block.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
}

interface FitJob {
    span: HTMLElement
    keepClauses: boolean
    block?: HTMLElement
    fittedWidth: number
    observer?: ResizeObserver
    /** 描き直しや取り外しで捨てた。後から届く予約で見張り直さない */
    disposed?: boolean
}

const pendingJobs = new Set<FitJob>()

// 同じ描き直しの分をまとめ、描く前に一度で測る
function scheduleFit(job: FitJob) {
    if (pendingJobs.size === 0) queueMicrotask(fitPending)
    pendingJobs.add(job)
}

// 最初の一回を待っている言葉
const unfitted = new Map<Element, FitJob>()
let firstLayout: ResizeObserver | undefined

/**
 * ブラウザがレイアウトを済ませた後（描く前）に、最初の一回を測る。
 * 操作の処理の中で測ると、そこでレイアウトを計算させて画面の反応が遅れる。
 */
function fitAfterLayout(job: FitJob) {
    firstLayout ??= new ResizeObserver((entries) => {
        for (const { target } of entries) {
            const waiting = unfitted.get(target)
            if (!waiting) continue
            unfitted.delete(target)
            firstLayout!.unobserve(target)
            scheduleFit(waiting)
        }
    })
    unfitted.set(job.span, job)
    firstLayout.observe(job.span)
}

// 字の幅の見積もり（字の大きさを 1 とする）。どの字も全角より広くはならず、欧文でも半分強はある
const upperWidth = (element: HTMLElement) => Array.from(element.textContent ?? '').length
const lowerWidth = (element: HTMLElement) => upperWidth(element) * 0.55
// 字間などの分を見込んで、測らずに決めるのは余裕があるまとまりだけにする
const SURE_FIT_MARGIN = 0.95

/**
 * 行の幅に合わせて、長い文節があれば字を詰め、入るまとまりは割らないようにする。
 * 字数だけで決まるものは測らず、残りは読むのと書くのを件数分まとめる。
 * 言葉がいくつあっても、開くときのレイアウトの計算を増やさないため。
 */
function fitPending() {
    const jobs = [...pendingJobs].flatMap((job) => {
        const block = job.block ?? blockAround(job.span)
        return block ? [Object.assign(job, { block })] : []
    })
    pendingJobs.clear()

    const groups = jobs.map((job) => [...job.span.querySelectorAll<HTMLElement>('[data-clause]')])
    jobs.forEach(({ block }, index) => {
        groups[index]!.forEach((group) => group.removeAttribute('data-whole'))
        block.style.removeProperty('font-size')
    })

    const measured = jobs.map(({ block }) => ({
        available: widthInside(block),
        size: parseFloat(getComputedStyle(block).fontSize),
        width: block.clientWidth,
    }))

    const longPhrases = jobs.map(({ span }, index) => {
        const { available, size } = measured[index]!
        const phrases = [...span.querySelectorAll<HTMLElement>('[data-phrase]')]
        const mayOverflow = available > 0 && phrases.some((phrase) => upperWidth(phrase) * size > available)
        if (!mayOverflow) return []
        span.setAttribute('data-measure', '')
        return phrases
    })
    const widest = longPhrases.map((phrases) => Math.max(0, ...phrases.map((phrase) => phrase.offsetWidth)))

    const unsure = jobs.flatMap(({ span, block, keepClauses }, index) => {
        span.removeAttribute('data-measure')
        const { available, size } = measured[index]!
        if (available <= 0) return []
        let fitted = size
        if (widest[index]! > available && size > MIN_FONT_SIZE) {
            fitted = Math.max(MIN_FONT_SIZE, Math.floor((size * available) / widest[index]!))
            block.style.fontSize = `${fitted}px`
        }
        if (!keepClauses) return []
        return groups[index]!.flatMap((group) => {
            // 改行を含むまとまりは、ひと行にすると改行が消える
            if (group.textContent?.includes('\n') || lowerWidth(group) * fitted > available) return []
            group.setAttribute('data-whole', '')
            return upperWidth(group) * fitted > available * SURE_FIT_MARGIN ? [{ group, block }] : []
        })
    })

    unsure
        .filter(({ group, block }) => group.offsetWidth > widthInside(block))
        .forEach(({ group }) => group.removeAttribute('data-whole'))

    jobs.forEach((job, index) => {
        job.fittedWidth = measured[index]!.width
        if (job.observer) return
        job.observer = new ResizeObserver(() => {
            if (job.block!.clientWidth !== job.fittedWidth) scheduleFit(job)
        })
        // 見張り始めは次のコマにする（通知の中で親を見張ると、ブラウザが通知の繰り返しとして扱う）
        requestAnimationFrame(() => {
            if (!job.disposed) job.observer?.observe(job.block)
        })
    })
}

function useFitPhrases(ref: RefObject<HTMLSpanElement | null>, clauses: string[][], keepClauses: boolean) {
    useLayoutEffect(() => {
        const span = ref.current
        if (!span) return
        const job: FitJob = { span, keepClauses, fittedWidth: 0 }
        const refit = () => scheduleFit(job)

        fitAfterLayout(job)
        document.fonts.addEventListener('loadingdone', refit)
        return () => {
            job.disposed = true
            unfitted.delete(span)
            firstLayout?.unobserve(span)
            pendingJobs.delete(job)
            job.observer?.disconnect()
            document.fonts.removeEventListener('loadingdone', refit)
        }
    }, [ref, clauses, keepClauses])
}
