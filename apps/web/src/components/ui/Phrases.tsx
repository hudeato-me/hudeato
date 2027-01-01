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

/** 行の幅に合わせて、長い文節があれば字を詰め、入るまとまりは割らないようにする */
function useFitPhrases(ref: RefObject<HTMLSpanElement | null>, clauses: string[][], keepClauses: boolean) {
    useLayoutEffect(() => {
        const span = ref.current
        const block = span && blockAround(span)
        if (!span || !block) return
        let fittedWidth = 0

        const fit = () => {
            const groups = [...span.querySelectorAll<HTMLElement>('[data-clause]')]
            groups.forEach((group) => group.removeAttribute('data-whole'))
            block.style.removeProperty('font-size')

            span.setAttribute('data-measure', '')
            const available = widthInside(block)
            const widest = Math.max(
                ...[...span.querySelectorAll<HTMLElement>('[data-phrase]')].map((phrase) => phrase.offsetWidth),
            )
            span.removeAttribute('data-measure')
            if (available <= 0) return

            const size = parseFloat(getComputedStyle(block).fontSize)
            if (widest > available && size > MIN_FONT_SIZE) {
                block.style.fontSize = `${Math.max(MIN_FONT_SIZE, Math.floor((size * available) / widest))}px`
            }
            if (keepClauses) {
                // 改行を含むまとまりは、ひと行にすると改行が消える
                const candidates = groups.filter((group) => !group.textContent?.includes('\n'))
                candidates.forEach((group) => group.setAttribute('data-whole', ''))
                const width = widthInside(block)
                candidates
                    .filter((group) => group.offsetWidth > width)
                    .forEach((group) => group.removeAttribute('data-whole'))
            }
            fittedWidth = block.clientWidth
        }

        fit()
        const observer = new ResizeObserver(() => {
            if (block.clientWidth !== fittedWidth) fit()
        })
        observer.observe(block)
        document.fonts.addEventListener('loadingdone', fit)
        return () => {
            observer.disconnect()
            document.fonts.removeEventListener('loadingdone', fit)
        }
    }, [ref, clauses, keepClauses])
}
