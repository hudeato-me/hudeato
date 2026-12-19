import type { ComponentType } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Phrases } from './Phrases'
import { SectionHeading } from './SectionHeading'
import { ForgettingCurveIllustration, NeighborWordsIllustration, OneWordIllustration } from './PillarIllustrations'

type Pillar = {
  title: string
  body: string
  tint: string
  Illustration: ComponentType
}

const PILLARS: Pillar[] = [
  {
    title: '入力は、|言葉ひとつ。',
    body: '気になった言葉を書くだけ。意味・品詞・例文・類語・語源・発音は、AIがまとめて埋めておきます。入力がめんどうで続かなかった単語帳とは、もうお別れです。',
    tint: 'bg-[#fff6dc]',
    Illustration: OneWordIllustration,
  },
  {
    title: '忘れかけたころに、|また会える。',
    body: '忘却曲線にそって、ちょうど忘れそうなタイミングで出題します。しっかり覚えた言葉ほど、次に会うまでの間隔はゆっくり広がっていきます。',
    tint: 'bg-[#e8f4ff]',
    Illustration: ForgettingCurveIllustration,
  },
  {
    title: '似ている言葉で、|ちゃんと迷う。',
    body: 'クイズの選択肢には、あなたが集めた言葉のなかから意味の近いものが並びます。消去法では解けない、ほどよい手ごたえ。',
    tint: 'bg-[#ffeef2]',
    Illustration: NeighborWordsIllustration,
  },
]

export function PillarSection() {
  const instant = useReducedMotion() ?? false
  return (
    <section aria-labelledby="pillars-heading" className="w-full">
      <SectionHeading id="pillars-heading" eyebrow="WHY HUDEATO" title="がんばらなくても、|続いていく。" />
      <ol className="mt-16 flex flex-col gap-16 md:gap-24">
        {PILLARS.map(({ title, body, tint, Illustration }, index) => (
          <motion.li
            key={title}
            initial={{ opacity: 0, y: 28 }}
            {...(instant
              ? { animate: { opacity: 1, y: 0 }, transition: { duration: 0 } }
              : {
                  whileInView: { opacity: 1, y: 0 },
                  viewport: { once: true, amount: 0.3 },
                  transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] },
                })}
            className="lp-reveal grid items-center gap-8 md:grid-cols-2 md:gap-14"
          >
            <div className={`aspect-[7/5] rounded-[32px] p-5 md:p-7 ${tint} ${index % 2 === 1 ? 'md:order-last' : ''}`}>
              <Illustration />
            </div>
            <div className="px-1">
              <span
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#ff7a98] text-sm font-bold text-white"
                style={{ fontFamily: 'Comfortaa, sans-serif' }}
              >
                {index + 1}
              </span>
              <h3 className="mt-4 text-[1.45rem] leading-snug font-bold text-slate-800 md:text-[1.7rem]">
                <Phrases text={title} />
              </h3>
              <p className="mt-4 leading-loose text-slate-600">{body}</p>
            </div>
          </motion.li>
        ))}
      </ol>
    </section>
  )
}
