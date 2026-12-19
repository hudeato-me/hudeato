import type { ComponentType } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Phrases } from './Phrases'
import { SectionHeading } from './SectionHeading'
import {
  AiFillIllustration,
  MemoryIllustration,
  QuizIllustration,
  SwipeIllustration,
  VoiceIllustration,
  WordSetIllustration,
} from './FeatureIllustrations'

type Feature = {
  title: string
  description: string
  tint: string
  Illustration: ComponentType
}

const FEATURES: Feature[] = [
  {
    title: '言葉ひとつで、|ぜんぶ埋まる',
    description: '意味・品詞・例文・語源まで。空いている欄は、AIがそっと補完します。',
    tint: 'bg-[#fff6dc]',
    Illustration: AiFillIllustration,
  },
  {
    title: '出会った場所と、|写真ごと',
    description: 'どこで、どんな景色のなかで知ったのか。思い出す手がかりも一緒にしまえます。',
    tint: 'bg-[#e8f4ff]',
    Illustration: MemoryIllustration,
  },
  {
    title: 'テンポよく、|4択クイズ',
    description: '音声を聞きながら4つの中から選ぶだけ。終わったら、間違えた言葉の解説も。',
    tint: 'bg-[#ffeef2]',
    Illustration: QuizIllustration,
  },
  {
    title: 'スワイプで|めくる単語帳',
    description: '右で「知ってる」、左で「まだ」。上にはらえば、その場で編集できます。',
    tint: 'bg-[#f0ecff]',
    Illustration: SwipeIllustration,
  },
  {
    title: '発音も、|ワンタップで',
    description: '自然な読み上げ音声つき。目と耳のりょうほうで、言葉を覚えられます。',
    tint: 'bg-[#fff0e4]',
    Illustration: VoiceIllustration,
  },
  {
    title: '集めたいものごとに、|本棚を',
    description: '英単語、漢字、趣味の言葉。セットを分けて、自分だけの本棚をつくれます。',
    tint: 'bg-[#e7f8ef]',
    Illustration: WordSetIllustration,
  },
]

export function FeatureSection() {
  const instant = useReducedMotion() ?? false
  return (
    <section aria-labelledby="features-heading" className="w-full">
      <SectionHeading id="features-heading" eyebrow="FEATURES" title="集めて、|ながめて、|覚える。" />
      <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ title, description, tint, Illustration }, index) => (
          <motion.li
            key={title}
            initial={{ opacity: 0, y: 24 }}
            {...(instant
              ? { animate: { opacity: 1, y: 0 }, transition: { duration: 0 } }
              : {
                  whileInView: { opacity: 1, y: 0 },
                  viewport: { once: true, amount: 0.3 },
                  transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: (index % 3) * 0.08 },
                })}
            className="lp-reveal group pointer-events-auto rounded-[28px] bg-white/80 p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-16px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/5 backdrop-blur-sm transition-[translate,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_1px_2px_rgba(15,23,42,0.04),0_20px_40px_-18px_rgba(15,23,42,0.25)]"
          >
            <div className={`aspect-[4/3] rounded-[22px] px-4 py-3 ${tint}`}>
              <Illustration />
            </div>
            <div className="px-3 pt-4 pb-4">
              <h3 className="text-[1.05rem] font-bold text-slate-800">
                <Phrases text={title} />
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">{description}</p>
            </div>
          </motion.li>
        ))}
      </ul>
    </section>
  )
}
