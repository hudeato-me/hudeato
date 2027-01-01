import { useId, useState } from 'react'
import { ChevronDownIcon } from './icons'

export function AccordionItem({ question, answer }: { question: string; answer: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const id = useId()

  return (
    <div className="w-full rounded-2xl border border-slate-900/8 bg-white/70">
      <h3>
        <button
          type="button"
          id={`${id}-question`}
          aria-expanded={isOpen}
          aria-controls={`${id}-answer`}
          onClick={() => setIsOpen(!isOpen)}
          className="flex w-full items-center justify-between rounded-2xl px-5 py-4 text-left transition-colors hover:bg-white sm:px-6 sm:py-5"
        >
          <span className="flex items-start text-sm leading-relaxed font-bold text-slate-800">
            <span aria-hidden className="mr-3 text-slate-500">
              Q.
            </span>
            {question}
          </span>
          <ChevronDownIcon
            aria-hidden
            className={`ml-4 h-5 w-5 flex-shrink-0 text-slate-500 transition-transform duration-(--motion-enter) ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </h3>

      <div
        id={`${id}-answer`}
        role="region"
        aria-labelledby={`${id}-question`}
        inert={!isOpen}
        className={`grid transition-[grid-template-rows] duration-(--motion-enter) ${
          isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="overflow-hidden">
          <div className="flex border-t border-slate-900/6 px-5 pt-3 pb-5 text-sm leading-loose text-slate-600 sm:px-6">
            <span aria-hidden className="mr-3 font-bold text-slate-500">
              A.
            </span>
            <div>{answer}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
