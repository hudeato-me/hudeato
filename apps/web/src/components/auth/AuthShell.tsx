import { Link } from '@tanstack/react-router'
import type { ReactNode, Ref } from 'react'
import { Wordmark } from './AuthPaper'
import { FeaturedSlip, WordCollage } from './WordCollage'

/**
 * ログインと再設定の画面の紙面。
 * デスクトップは左に集めた言葉、右に入力。スマホは入力を下に寄せて親指で届くようにする。
 * asideRef と sheetRef は、中へ入るときに形を引き継ぐ面。
 */
export function AuthShell({
  asideRef,
  sheetRef,
  children,
}: {
  asideRef?: Ref<HTMLElement>
  sheetRef?: Ref<HTMLDivElement>
  children: ReactNode
}) {
  return (
    <div data-auth-screen className="min-h-dvh bg-paper lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <aside
        ref={asideRef}
        className="paper-grain hidden border-r border-line bg-paper-sunken p-10 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col"
      >
        <Link to="/" className="w-fit rounded-md">
          <Wordmark />
        </Link>
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
          <WordCollage />
        </div>
        <p className="font-word text-2xl">出会った言葉を、記憶ごと。</p>
        <p className="mt-2 text-phrase text-sm leading-relaxed text-ink-muted">
          場所や写真と一緒に残すから、思い出せる。意味は AI が書き足します。
        </p>
      </aside>

      <main className="flex min-h-dvh flex-col lg:items-center lg:justify-center lg:px-10 lg:py-12">
        <div className="flex flex-1 flex-col px-6 pt-[max(env(safe-area-inset-top),1.25rem)] lg:hidden">
          <Link to="/" className="w-fit rounded-md py-2">
            <Wordmark />
          </Link>
          {/* 背の低い画面と、画面キーボードが出ている間は、入力を優先する */}
          <div className="flex flex-1 items-center justify-center py-5 [@media(max-height:739px)]:hidden">
            <FeaturedSlip className="w-full max-w-[19rem] rotate-[-1.5deg]" />
          </div>
        </div>
        <div
          ref={sheetRef}
          className="rounded-t-sheet border-t border-line bg-paper-raised px-6 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-7 shadow-float md:mx-auto md:w-full md:max-w-md lg:max-w-[22rem] lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none"
        >
          {children}
        </div>
      </main>
    </div>
  )
}
