import { motion, useReducedMotion } from 'motion/react'
import { DURATION, TRANSITION } from '~/lib/motion'
import { DOODLE } from './doodle'
import { Phrases } from './Phrases'

/** セクション見出し。英字の小見出し + 日本語のモットー + 描かれていく下線 */
export function SectionHeading({ id, eyebrow, title }: { id: string; eyebrow: string; title: string }) {
  const instant = useReducedMotion() ?? false
  return (
    <div className="flex flex-col items-center text-center">
      <p className="font-brand mb-3 text-xs tracking-[0.25em] text-slate-500">{eyebrow}</p>
      <h2 id={id} className="font-lp text-[1.7rem] leading-snug font-bold tracking-wide text-slate-800 md:text-[2.1rem]">
        <Phrases text={title} />
      </h2>
      <motion.svg
        viewBox="0 0 120 12"
        className="mt-3 h-3 w-28"
        aria-hidden
        initial="hidden"
        {...(instant ? { animate: 'visible' } : { whileInView: 'visible', viewport: { once: true, amount: 0.5 } })}
      >
        <motion.path
          d="M3 7 q7.5 -6 15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0"
          fill="none"
          className="lp-draw"
          stroke={DOODLE.pink}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          variants={{ hidden: { pathLength: 0 }, visible: { pathLength: 1 } }}
          transition={instant ? TRANSITION.instant : { ...TRANSITION.brush, duration: DURATION.brush * 2 }}
        />
      </motion.svg>
    </div>
  )
}
