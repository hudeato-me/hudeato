import { MotionConfig } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LuEllipsis, LuPencil, LuPlus, LuTrash2 } from 'react-icons/lu'
import { LimitDialogProvider, useLimitDialog } from '~/components/billing/limit-dialog'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { FlightLayer, SHELF_FLIGHT_ID, useFlight, useFlightTarget } from '~/components/motion/flight'
import { InkSequence, InkText } from '~/components/motion/InkText'
import { PaperCard } from '~/components/motion/PaperCard'
import { Button } from '~/components/ui/Button'
import { ConfirmDialog, Dialog } from '~/components/ui/Dialog'
import { IconButton } from '~/components/ui/IconButton'
import { Menu } from '~/components/ui/Menu'
import { Popover } from '~/components/ui/Popover'
import { Progress } from '~/components/ui/Progress'
import { SegmentedControl } from '~/components/ui/SegmentedControl'
import { Sheet } from '~/components/ui/Sheet'
import { useToast } from '~/components/ui/toast'

// 開発中だけ使う、動きの見本。本番のビルドには含めない

const MEANING =
  '偶然の出会いから、思いがけない幸運や発見を手にすること。探していたものとは別の、価値のあるものに出会う力。'
const EXAMPLE = 'Finding that little bookshop was pure serendipity — I was only looking for shelter from the rain.'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-line py-8">
      <h2 className="mb-4 text-sm font-medium text-ink-muted">{title}</h2>
      {children}
    </section>
  )
}

function Surfaces() {
  const toast = useToast()
  const limit = useLimitDialog()
  const [dialog, setDialog] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [segment, setSegment] = useState('all')
  const [phase, setPhase] = useState<'idle' | 'loading' | 'done'>('idle')
  const count = useRef(0)

  const save = () => {
    setPhase('loading')
    setTimeout(() => setPhase('done'), 900)
    setTimeout(() => setPhase('idle'), 2200)
  }

  return (
    <Section title="面と操作">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          label="習得の状態"
          options={[
            { value: 'all', label: 'すべて' },
            { value: 'mastered', label: '覚えた' },
            { value: 'unmastered', label: '未習得' },
          ]}
          value={segment}
          onChange={setSegment}
        />
        <Button loading={phase === 'loading'} done={phase === 'done'} onClick={save}>
          保存する
        </Button>
        <Button variant="secondary" loading loadingLabel="送っています">
          送る
        </Button>
        <Menu
          label="言葉の操作"
          trigger={(props) => <IconButton {...props} label="操作を開く" icon={<LuEllipsis />} />}
          items={[
            { id: 'edit', label: '編集', icon: <LuPencil />, onSelect: () => {} },
            { id: 'add', label: '別のセットに追加', icon: <LuPlus />, onSelect: () => {} },
            { id: 'delete', label: '削除', icon: <LuTrash2 />, tone: 'danger', onSelect: () => {} },
          ]}
        />
        <Popover
          label="説明"
          className="w-64 p-4 text-sm"
          trigger={(props) => (
            <Button variant="ghost" {...props}>
              説明を見る
            </Button>
          )}
        >
          {() => <p>押した場所のそばに開き、そこへ帰ります。</p>}
        </Popover>
        <Button variant="secondary" onClick={() => setDialog(true)}>
          ダイアログ
        </Button>
        <Button variant="secondary" onClick={() => setConfirm(true)}>
          確認
        </Button>
        <Button variant="secondary" onClick={() => setSheet(true)}>
          シート
        </Button>
        <Button variant="secondary" onClick={() => limit.open({ limit: 'words', plan: 'free', max: 500 })}>
          上限
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            count.current += 1
            toast.show({
              message: `「言葉 ${count.current}」を削除しました`,
              action: { label: '取り消す', onAction: () => {} },
            })
          }}
        >
          知らせ
        </Button>
        <Button
          variant="secondary"
          onClick={() => toast.show({ tone: 'success', message: 'セットを作りました' })}
        >
          成功の知らせ
        </Button>
      </div>

      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="セットの名前を変える"
        description="一覧とサイドバーの名前が変わります。"
        footer={<Button onClick={() => setDialog(false)}>保存する</Button>}
      />
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => setConfirm(false)}
        tone="danger"
        title="「英単語」を削除しますか"
        description="このセットに集めた言葉もすべて削除されます。"
        confirmLabel="削除する"
      />
      <Sheet open={sheet} onClose={() => setSheet(false)} title="セット" footer={<Button block>新しいセット</Button>}>
        <ul className="space-y-1">
          {['英単語', '日本語', '仕事のことば'].map((name) => (
            <li key={name} className="rounded-control border border-line px-4 py-3">
              {name}
            </li>
          ))}
        </ul>
        <Button variant="ghost" className="mt-3" onClick={() => toast.show({ message: 'シートの上の知らせ' })}>
          シートから知らせを出す
        </Button>
      </Sheet>
    </Section>
  )
}

function Ink() {
  const [meaning, setMeaning] = useState(MEANING)
  const [example, setExample] = useState(EXAMPLE)
  const [streaming, setStreaming] = useState(false)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const stop = () => timers.current.splice(0).forEach(clearTimeout)
  useEffect(() => stop, [])

  const write = () => {
    stop()
    setMeaning('')
    setExample('')
    setStreaming(true)
    const meaningParts = MEANING.match(/.{1,7}/gs)!
    const exampleParts = EXAMPLE.match(/.{1,12}/gs)!
    const at = (ms: number, task: () => void) => timers.current.push(setTimeout(task, ms))
    meaningParts.forEach((_, index) =>
      at(900 + index * 120, () => setMeaning(meaningParts.slice(0, index + 1).join(''))),
    )
    const exampleStart = 900 + meaningParts.length * 120
    exampleParts.forEach((_, index) =>
      at(exampleStart + index * 90, () => setExample(exampleParts.slice(0, index + 1).join(''))),
    )
    at(exampleStart + exampleParts.length * 90, () => setStreaming(false))
  }

  return (
    <Section title="AI が書く">
      <Button variant="secondary" onClick={write}>
        書いてもらう
      </Button>
      <div className="mt-4 grid gap-6 sm:grid-cols-2">
        <div data-testid="ink" className="min-w-0">
          <InkSequence streaming={streaming}>
            <InkText text={meaning} reserveLines={3} className="leading-relaxed" />
            <InkText text={example} reserveLines={3} className="mt-3 text-sm leading-relaxed text-ink-muted" />
          </InkSequence>
        </div>
        <div data-testid="plain" className="min-w-0">
          <p className="leading-relaxed">{MEANING}</p>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">{EXAMPLE}</p>
        </div>
      </div>
    </Section>
  )
}

function Brush() {
  const [step, setStep] = useState(3)
  const [isCorrect, setCorrect] = useState(false)
  const [isFlipped, setFlipped] = useState(false)

  return (
    <Section title="一筆の線と紙">
      <div className="flex flex-wrap items-start gap-8">
        <div className="w-48">
          <p className="font-brush text-2xl">言葉を集める</p>
          <BrushStroke variant="underline" drawOnMount className="text-accent" />
          <BrushStroke variant="divider" className="mt-6 h-1.5 text-ink/30" />
        </div>
        <button type="button" onClick={() => setCorrect((value) => !value)} className="w-56 text-left">
          <span className="font-word text-2xl">正解を引く</span>
          <BrushStroke variant="answer" draw={isCorrect} className="h-3 text-success" />
        </button>
        <div className="w-56">
          <Progress label="進み具合" value={step} max={10} />
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => setStep((value) => (value + 2) % 12)}>
            進める
          </Button>
        </div>
        <div className="w-56">
          <PaperCard
            thickness={2}
            flipped={isFlipped}
            faceClassName="flex h-36 items-center justify-center p-4"
            back={<p className="text-center text-sm">思いがけない幸運な発見</p>}
          >
            <p className="font-word text-3xl">serendipity</p>
          </PaperCard>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => setFlipped((value) => !value)}>
            裏返す
          </Button>
        </div>
      </div>
    </Section>
  )
}

const WORDS = ['serendipity', '木漏れ日', 'ephemeral', '余白', 'resilient', 'ことのは']

function Slot({ id, word }: { id: string; word: string }) {
  const ref = useFlightTarget(id)
  return (
    <li className="rounded-card border border-line bg-paper-raised px-4 py-3 shadow-paper">
      <span ref={ref} data-slot className="inline-block font-word text-lg">
        {word}
      </span>
    </li>
  )
}

function Collect() {
  const { launch } = useFlight()
  const shelfRef = useFlightTarget(SHELF_FLIGHT_ID, 'shelf')
  const inputRef = useRef<HTMLInputElement>(null)
  const [items, setItems] = useState<Array<{ id: string; word: string }>>([])
  const next = WORDS[items.length % WORDS.length]

  const collect = (toShelf: boolean) => {
    const id = `gallery:${items.length}`
    launch({ text: next, from: inputRef.current!, to: toShelf ? SHELF_FLIGHT_ID : [id, SHELF_FLIGHT_ID] })
    if (!toShelf) setItems((current) => [{ id, word: next }, ...current])
  }

  return (
    <Section title="集める（紙片の移動）">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          readOnly
          value={next}
          aria-label="集める言葉"
          className="h-12 w-56 rounded-control border border-line-strong bg-paper-raised px-4 font-word text-2xl"
        />
        <Button onClick={() => collect(false)}>集める</Button>
        <Button variant="secondary" onClick={() => collect(true)}>
          しまう
        </Button>
        <span ref={shelfRef} className="ml-auto inline-block rounded-full border border-line px-4 py-2 text-sm">
          一覧
        </span>
      </div>
      <ul className="mt-16 grid gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <Slot key={item.id} {...item} />
        ))}
      </ul>
    </Section>
  )
}

export default function MotionGallery() {
  return (
    <MotionConfig reducedMotion="user">
      <LimitDialogProvider>
        <main className="mx-auto max-w-3xl px-5 pb-40 pt-6">
          <h1 className="text-xl font-medium">動きの見本（開発用）</h1>
          <Collect />
          <Surfaces />
          <Ink />
          <Brush />
        </main>
        <FlightLayer />
      </LimitDialogProvider>
    </MotionConfig>
  )
}
