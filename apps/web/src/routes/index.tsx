import { createFileRoute, Link } from '@tanstack/react-router'
import { FlightLayer } from '~/components/motion/flight'
import { buttonClassName } from '~/components/ui/Button'
import { AccordionItem } from '~/components/lp/AccordionItem'
import { AnywhereSection } from '~/components/lp/AnywhereSection'
import { DrawingCanvas } from '~/components/lp/DrawingCanvas'
import { FeatureSection } from '~/components/lp/FeatureSection'
import { HeroSwirl } from '~/components/lp/HeroSwirl'
import { Phrases } from '~/components/lp/Phrases'
import { PillarSection } from '~/components/lp/PillarSection'
import { PricingSection } from '~/components/lp/PricingSection'
import { TryCapture } from '~/components/lp/TryCapture'
import { usePricing, useSignedIn } from '~/components/lp/use-lp-data'
import { LegalLinks } from '~/components/public/LegalLinks'
import { SITE_URL } from '~/config/site'
import { seo } from '~/utils/seo'

const TITLE = 'hudeato — 出会った言葉を、記憶ごと集める'
const DESCRIPTION =
  '気になった言葉を書くだけで、AIが意味や例文を書き足す言葉集めアプリ。出会った場所や写真といっしょに残して、4択クイズと単語帳で覚えられます。'

const PRIMARY = 'rounded-full bg-slate-800 hover:bg-slate-700'
const QUIET = 'rounded-full text-slate-700'

function Home() {
  const signedIn = useSignedIn()
  const pricing = usePricing()

  return (
    <div className="lp-ink-cursor font-device relative min-h-dvh overflow-x-clip bg-paper text-slate-700">
      <DrawingCanvas />

      <header className="fixed top-0 right-0 left-0 z-50 flex items-center justify-between border-b border-slate-900/6 bg-paper pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-2 pl-[max(1rem,env(safe-area-inset-left))] md:pr-6 md:pl-6">
        <a href="#top" className="flex min-h-11 items-center rounded-sm">
          <img src="/logo.webp" alt="hudeato.me" width={367} height={128} className="h-11 w-auto md:h-14" />
        </a>
        <div className="flex gap-1.5 md:gap-3">
          {signedIn ? (
            <Link to="/dashboard" className={buttonClassName({ className: PRIMARY })}>
              アプリを開く
            </Link>
          ) : (
            <>
              <Link to="/login" className={buttonClassName({ variant: 'ghost', className: QUIET })}>
                ログイン
              </Link>
              <Link to="/login" className={buttonClassName({ className: PRIMARY })}>
                登録
              </Link>
            </>
          )}
        </div>
      </header>

      <main id="top" className="relative z-10 flex flex-col items-center px-5 pb-24 sm:px-6">
        {/* 最初の画面: 何のアプリかと、その場で試せる見本。
            中身の高さで上下に中央寄せすると、HTML が届く途中で全体が動くので、位置は画面の高さから決める */}
        <section
          aria-labelledby="lp-title"
          className="grid w-full max-w-md gap-y-6 pt-[calc(4.75rem+env(safe-area-inset-top))] lg:min-h-dvh lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_minmax(0,29rem)] lg:grid-rows-[auto_1fr] lg:content-start lg:items-start lg:gap-x-16 lg:pt-[max(6rem,calc((100dvh-36rem)/2+2rem))] lg:pb-10"
        >
          <div className="text-center lg:pt-14 lg:text-left">
            <HeroSwirl className="mx-auto h-16 w-auto lg:mx-0 lg:h-36" />
            <h1 id="lp-title" className="font-brand text-[2.5rem] leading-tight font-bold tracking-tight text-slate-800 lg:mt-2 lg:text-6xl">
              hudeato.me
            </h1>
            <p className="font-lp mt-2 text-base font-medium tracking-wide text-slate-700 lg:mt-5 lg:text-2xl">
              出会った言葉を、記憶ごと集めよう。
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600 lg:mx-0 lg:mt-4 lg:text-base lg:leading-loose">
              <Phrases text="気になった言葉を|書くだけで、|AIが意味や例文を|書き足す、|言葉集めのアプリです。" />
            </p>
          </div>

          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <TryCapture signedIn={signedIn} />
          </div>

          <div className="flex flex-col items-center gap-2 lg:col-start-1 lg:row-start-2 lg:items-start">
            <Link
              to={signedIn ? '/dashboard' : '/login'}
              className={buttonClassName({ size: 'lg', className: `${PRIMARY} px-10` })}
            >
              {signedIn ? 'アプリを開く' : 'はじめる'}
            </Link>
            <p className="min-h-5 text-xs text-slate-500">{signedIn ? '' : '登録は無料です'}</p>
          </div>
        </section>

        <div className="font-lp mt-24 flex w-full max-w-2xl flex-col gap-10 text-center font-medium leading-loose text-slate-600 md:text-lg">
          <p>
            <Phrases text="hudeato(ふであと)は、|日常で出会った|「言葉」を集めるための|シンプルな|言葉収集アプリです。" />
          </p>

          <p>
            <Phrases text="単語の意味を|暗記するだけでは|ありません。" />
            <br />
            <Phrases text="その言葉に出会った場所、|その時の写真、|空気感。" />
            <br />
            <Phrases text="「記憶」ごと|保存することで、|あなたの言葉たちを|色鮮やかに残します。" />
          </p>

          <p>
            <Phrases text="あなたはただ、|琴線に触れた言葉を|入力するだけ。" />
            <br />
            <Phrases text="あとのことは、|AIが静かに補完します。" />
          </p>
        </div>

        <div className="mt-32 w-full max-w-5xl md:mt-40">
          <AnywhereSection />
        </div>

        <div className="mt-32 w-full max-w-5xl md:mt-40">
          <FeatureSection />
        </div>

        <div className="mt-32 w-full max-w-5xl md:mt-40">
          <PillarSection />
        </div>

        {pricing && (
          <div className="mt-32 w-full max-w-3xl md:mt-40">
            <PricingSection pricing={pricing} signedIn={signedIn} />
          </div>
        )}

        <section aria-labelledby="faq-heading" className="mt-32 flex w-full max-w-2xl flex-col items-center md:mt-40">
          <h2 id="faq-heading" className="font-brand mb-8 text-xl tracking-widest text-slate-700">
            Q&A
            <span className="sr-only">（よくある質問）</span>
          </h2>
          <div className="flex w-full flex-col gap-4">
            <AccordionItem
              question="集めた言葉は、ほかの人に見えますか？"
              answer="見えません。言葉も、場所や写真も、あなたのアカウントにだけ表示されます。ただし、指示を添えずに AI が書いた意味は、同じ言葉を集めた人にも使い回すことがあります（だれが集めたかは含みません）。"
            />
            <AccordionItem
              question="サービス名「筆跡」の読みは、なぜ「ひっせき」ではなく「ふであと」なのですか？"
              answer={
                <>
                  「ひっせき」は学術的・専門的な用語としての読みであり、やや硬い印象を与えます。本サービスでは、文字を単なる分析対象としてではなく、「書いた人の痕跡」や「人となりが残るもの」として捉えています。
                  <br className="my-3 block" />
                  そのため、「筆（ふで）」と「跡（あと）」という日本語本来の語感を活かした「ふであと」という読みを採用しました。より直感的で親しみやすく、感性的な価値を伝えられる表現だと考えています。
                </>
              }
            />
            <AccordionItem
              question="ローマ字表記は、なぜ「fudeato」ではなく「hudeato」なのですか？"
              answer={
                <>
                  日本語の「ふ」は発音上 /h/ 音に近い性質を持ち、ローマ字表記としても hudeato の方が、日本語話者の感覚に自然に近いと考えています。
                  <br className="my-3 block" />
                  また、/h/ 音は音声学的に柔らかく、開放的で軽やかな印象を与えやすい音であり、サービスの持つ雰囲気とも調和します。
                  <br className="my-3 block" />
                  視覚的にも hudeato は文字の並びが滑らかで、全体として明るくやさしい印象になるため、この表記を採用しています。
                </>
              }
            />
          </div>
        </section>

        <div className="mt-32 w-full max-w-2xl rounded-3xl bg-white p-8 ring-1 ring-slate-900/8 md:p-12">
          <div className="flex flex-col items-center justify-between gap-8 md:flex-row">
            <div className="flex-1 text-center md:text-left">
              <p className="font-lp mb-3 text-lg leading-relaxed font-medium text-slate-800">
                集めた言葉たちが
                <br />
                あなたの「ふであと」になる
              </p>
              <p className="text-sm text-slate-600">あなたの言葉であなただけの筆跡を残しましょう。</p>
              <div className="mt-8">
                <Link
                  to={signedIn ? '/dashboard' : '/login'}
                  className={buttonClassName({ size: 'lg', className: `${PRIMARY} px-8` })}
                >
                  {signedIn ? 'アプリを開く' : 'はじめる'}
                </Link>
              </div>
            </div>
            <img
              src="/card-img2.webp"
              alt=""
              width={338}
              height={285}
              loading="lazy"
              className="h-40 w-40 object-contain md:h-48 md:w-48"
            />
          </div>
        </div>
      </main>

      <footer className="relative z-10 flex flex-col items-center gap-2 px-5 pt-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-xs text-slate-500">
        <LegalLinks />
        <p>© {new Date().getFullYear()} hudeato.me</p>
      </footer>

      <FlightLayer />
    </div>
  )
}

export const Route = createFileRoute('/')({
  head: () => ({
    meta: seo({
      title: TITLE,
      description: DESCRIPTION,
      url: `${SITE_URL}/`,
      image: `${SITE_URL}/og.png`,
    }),
    links: [{ rel: 'canonical', href: `${SITE_URL}/` }],
  }),
  component: Home,
})
