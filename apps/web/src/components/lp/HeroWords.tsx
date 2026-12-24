import { motion, useReducedMotion } from 'motion/react'

type FloatingWord = {
  text: string
  latin?: boolean
  color: string
  position: string
  rotate: number
  duration: number
  mobile?: boolean
}

// ヒーローのまわりをただよう「集めた言葉」。スマホでは端の 4 つだけ見せる
const WORDS: FloatingWord[] = [
  { text: '木漏れ日', color: 'bg-[#ffe08a]', position: 'left-[2%] top-[4%] md:-left-[14%] md:top-[6%]', rotate: -8, duration: 5.2, mobile: true },
  { text: 'serendipity', latin: true, color: 'bg-[#bfe2ff]', position: 'right-[2%] top-[0%] md:-right-[16%] md:top-[2%]', rotate: 6, duration: 6.1, mobile: true },
  { text: '黄昏', color: 'bg-[#ffd3de]', position: 'md:-left-[22%] md:top-[44%]', rotate: 5, duration: 5.6 },
  { text: 'petrichor', latin: true, color: 'bg-[#bdeed3]', position: 'md:-right-[22%] md:top-[40%]', rotate: -5, duration: 6.6 },
  { text: 'ennui', latin: true, color: 'bg-[#ddd3ff]', position: 'left-[4%] bottom-[2%] md:-left-[10%] md:bottom-[4%]', rotate: 7, duration: 5.9, mobile: true },
  { text: '逢魔が時', color: 'bg-[#ffd9bf]', position: 'right-[4%] bottom-[6%] md:-right-[10%] md:bottom-[0%]', rotate: -7, duration: 5.4, mobile: true },
]

export function HeroWords() {
  const instant = useReducedMotion() ?? false
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {WORDS.map((word, index) => (
        <motion.span
          key={word.text}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={
            instant ? { duration: 0 } : { delay: 0.5 + index * 0.09, duration: 0.6, ease: [0.34, 1.56, 0.64, 1] }
          }
          className={`lp-reveal absolute ${word.position} ${word.mobile ? '' : 'hidden md:block'}`}
        >
          <span
            className="doodle-float block"
            style={{ animationDuration: `${word.duration}s`, animationDelay: `${-index * 0.7}s` }}
          >
            <span
              className={`block rounded-full border-2 border-[#2a2f3a] px-3 py-1 text-xs font-bold whitespace-nowrap text-[#2a2f3a] shadow-[3px_3px_0_rgba(42,47,58,0.12)] md:px-4 md:py-1.5 md:text-sm ${word.color}`}
              style={{
                rotate: `${word.rotate}deg`,
                fontFamily: word.latin ? 'Comfortaa, sans-serif' : undefined,
              }}
            >
              {word.text}
            </span>
          </span>
        </motion.span>
      ))}
    </div>
  )
}
