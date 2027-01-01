import {
  parseFieldSettings,
  WORD_FIELDS,
  WordFieldKeySchema,
  type FieldSetting,
  type WordFieldKey,
} from '@hudeato/schema'
import { Reorder, useDragControls } from 'motion/react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { LuEye, LuEyeOff, LuGripVertical } from 'react-icons/lu'
import { Button } from '~/components/ui/Button'
import { IconButton } from '~/components/ui/IconButton'
import { Sheet } from '~/components/ui/Sheet'
import { TextField } from '~/components/ui/TextField'
import { useToast } from '~/components/ui/toast'
import { useUpdateWordSet } from '~/hooks/use-words'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { isKeyboardInput, SPRING_ROW, TRANSITION } from '~/lib/motion'
import type { WordSet } from '~/types'

// 「意味」は常に先頭。ほかの項目は並べ替えられる
const FIXED_KEY: WordFieldKey = 'meaning'

/** 保存されている設定に無い項目は、隠した状態で後ろに足して、すべての項目を並べる */
function toRows(settings: string | null | undefined): FieldSetting[] {
  const saved = parseFieldSettings(settings).sort((a, b) => a.order - b.order)
  const missing = WordFieldKeySchema.options
    .filter((key) => !saved.some((field) => field.key === key))
    .map((key) => ({ key, visible: false, order: 0 }))
  const all = [...saved, ...missing]
  return [
    ...all.filter((field) => field.key === FIXED_KEY),
    ...all.filter((field) => field.key !== FIXED_KEY),
  ]
}

const numbered = (rows: FieldSetting[]) => rows.map((field, index) => ({ ...field, order: index + 1 }))

/**
 * セットの名前と、言葉の詳細に出す項目。閉じ方を問わず、変えた内容は保存する
 * （言葉の編集と同じで、保存し忘れを作らない）。
 */
export function WordSetSettingsSheet({
  open,
  wordSet,
  onClose,
}: {
  open: boolean
  wordSet: WordSet | undefined
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [rows, setRows] = useState<FieldSetting[]>([])
  const initialRef = useRef<{ setId: string; name: string; rows: string } | null>(null)
  const updateWordSet = useUpdateWordSet()
  const toast = useToast()

  // 開いた時点の内容を写す。開いている間の取り直しでは上書きしない
  useEffect(() => {
    if (!open) {
      initialRef.current = null
      return
    }
    if (!wordSet || initialRef.current?.setId === wordSet.id) return
    const initialRows = toRows(wordSet.settings)
    initialRef.current = { setId: wordSet.id, name: wordSet.name, rows: JSON.stringify(numbered(initialRows)) }
    setName(wordSet.name)
    setRows(initialRows)
  }, [open, wordSet])

  const saveAndClose = () => {
    const initial = initialRef.current
    onClose()
    if (!initial) return
    initialRef.current = null
    const nextName = name.trim() || initial.name
    const nextRows = numbered(rows)
    const nameChanged = nextName !== initial.name
    const rowsChanged = JSON.stringify(nextRows) !== initial.rows
    if (!nameChanged && !rowsChanged) return

    updateWordSet.mutate(
      {
        setId: initial.setId,
        data: { name: nextName, ...(rowsChanged ? { settings: nextRows } : {}) },
      },
      {
        onSuccess: () => toast.show({ tone: 'success', message: `「${nextName}」の設定を保存しました` }),
        onError: () => {
          haptic('error')
          toast.show({
            tone: 'danger',
            message: '設定を保存できませんでした。通信環境を確認して、もう一度お試しください',
          })
        },
      },
    )
  }

  const toggle = (key: WordFieldKey) =>
    setRows((current) =>
      current.map((field) => (field.key === key ? { ...field, visible: !field.visible } : field)),
    )

  const move = (key: WordFieldKey, step: -1 | 1) =>
    setRows((current) => {
      const from = current.findIndex((field) => field.key === key)
      const to = from + step
      if (to < 1 || to >= current.length) return current
      const next = [...current]
      ;[next[from], next[to]] = [next[to], next[from]]
      haptic('light')
      return next
    })

  const [fixed, ...movable] = rows

  return (
    <Sheet
      open={open}
      onClose={saveAndClose}
      title="セットの設定"
      footer={
        <Button block onClick={saveAndClose}>
          完了
        </Button>
      }
    >
      <TextField
        label="セット名"
        value={name}
        maxLength={100}
        autoComplete="off"
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) saveAndClose()
        }}
      />
      <h3 className="mt-6 px-1 text-[13px] text-ink-muted">言葉の詳細に出す項目と順番</h3>
      <div data-sheet-nodrag className="mt-1">
        {fixed && (
          <div className="flex min-h-12 items-center gap-2 border-b border-line">
            <span aria-hidden="true" className="size-11 shrink-0" />
            <FieldName field={fixed} />
            <VisibilityButton field={fixed} onToggle={toggle} />
          </div>
        )}
        <Reorder.Group
          axis="y"
          values={movable}
          onReorder={(next: FieldSetting[]) => setRows(fixed ? [fixed, ...next] : next)}
        >
          {movable.map((field) => (
            <FieldRow key={field.key} field={field} onToggle={toggle} onMove={move} />
          ))}
        </Reorder.Group>
      </div>
    </Sheet>
  )
}

function FieldName({ field }: { field: FieldSetting }) {
  return (
    <span className={cn('min-w-0 flex-1 text-sm', !field.visible && 'text-ink-muted')}>
      {WORD_FIELDS[field.key].label}
    </span>
  )
}

function VisibilityButton({
  field,
  onToggle,
}: {
  field: FieldSetting
  onToggle: (key: WordFieldKey) => void
}) {
  const { label } = WORD_FIELDS[field.key]
  return (
    <IconButton
      label={field.visible ? `${label}を隠す` : `${label}を表示する`}
      icon={field.visible ? <LuEye /> : <LuEyeOff />}
      onClick={() => onToggle(field.key)}
      className="-mr-2"
    />
  )
}

function FieldRow({
  field,
  onToggle,
  onMove,
}: {
  field: FieldSetting
  onToggle: (key: WordFieldKey) => void
  onMove: (key: WordFieldKey, step: -1 | 1) => void
}) {
  const dragControls = useDragControls()

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    onMove(field.key, event.key === 'ArrowUp' ? -1 : 1)
  }

  return (
    <Reorder.Item
      value={field}
      dragListener={false}
      dragControls={dragControls}
      transition={isKeyboardInput() ? TRANSITION.instant : SPRING_ROW}
      className="relative flex min-h-12 select-none items-center gap-2 border-b border-line bg-paper-raised has-[[data-handle]:active]:shadow-float"
    >
      <button
        type="button"
        data-handle
        aria-label={`${WORD_FIELDS[field.key].label}の順番を変える（上下キーでも移せます）`}
        className="flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-ink-muted active:cursor-grabbing"
        onPointerDown={(event) => {
          haptic('light')
          dragControls.start(event)
        }}
        onKeyDown={handleKeyDown}
      >
        <LuGripVertical aria-hidden="true" />
      </button>
      <FieldName field={field} />
      <VisibilityButton field={field} onToggle={onToggle} />
    </Reorder.Item>
  )
}
