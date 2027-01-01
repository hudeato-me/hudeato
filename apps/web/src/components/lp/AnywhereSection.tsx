import { buttonClassName } from '~/components/ui/Button'
import { STORE_LINKS } from '~/config/site'
import { SectionHeading } from './SectionHeading'
import { SelectionDemo } from './SelectionDemo'

const APP_STORES = [
  { href: STORE_LINKS.appStore, label: 'App Store で入手' },
  { href: STORE_LINKS.playStore, label: 'Google Play で入手' },
].filter((store) => store.href)

const StoreLink = ({ href, label }: { href: string; label: string }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className={buttonClassName({ variant: 'secondary', className: 'rounded-full' })}
  >
    {label}
  </a>
)

/** 読んでいるところから、そのまま集める */
export function AnywhereSection() {
  return (
    <section aria-labelledby="anywhere-heading" className="w-full">
      <SectionHeading id="anywhere-heading" eyebrow="ANYWHERE" title="選ぶだけで、|集まる。" />
      <div className="mt-12 grid items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-14">
        <SelectionDemo />
        <div className="flex flex-col gap-8 text-slate-600">
          <div>
            <h3 className="font-lp text-lg font-bold text-slate-800">読んでいて、気になったら</h3>
            <p className="mt-2 leading-loose">
              意味や例文の中の言葉も、選んで「集める」。書き写さなくても、次の一語が増えていきます。
            </p>
          </div>
          {STORE_LINKS.extension && (
            <div>
              <h3 className="font-lp text-lg font-bold text-slate-800">どの Web ページでも</h3>
              <p className="mt-2 mb-3 leading-loose">
                パソコンの Chrome と Edge に拡張機能を入れると、言葉を選んで右クリックし、「集める」を押すだけで残せます。選んだそばに「集める」ボタンを出すこともできます。出会った文と、ページのタイトル・URL もいっしょに残ります。
              </p>
              <StoreLink href={STORE_LINKS.extension} label="拡張機能を追加する" />
            </div>
          )}
          <div>
            <h3 className="font-lp text-lg font-bold text-slate-800">スマートフォンでも</h3>
            <p className="mt-2 leading-loose">
              ブラウザの「ホーム画面に追加」で、アプリのように開けます。Android では、ほかのアプリで選んだ言葉を「共有」から hudeato に送れます。
            </p>
            {APP_STORES.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {APP_STORES.map((store) => (
                  <StoreLink key={store.label} {...store} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
