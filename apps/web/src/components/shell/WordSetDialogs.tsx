import { useEffect, useId, useState, type FormEvent } from 'react'
import { Button } from '~/components/ui/Button'
import { ConfirmDialog, Dialog } from '~/components/ui/Dialog'
import { TextField } from '~/components/ui/TextField'
import { useToast } from '~/components/ui/toast'
import { WordSetSettingsModal } from '~/components/wordset/WordSetSettingsModal'
import { useCreateWordSet, useDeleteWordSet } from '~/hooks/use-words'
import { limitOf } from '~/lib/api-error'
import { haptic } from '~/lib/haptic'
import type { WordSet } from '~/types'

export type WordSetDialog =
  | { type: 'create' }
  | { type: 'settings'; setId: string }
  | { type: 'delete'; setId: string }

/** セットの作成・設定・削除。どれを開くかはレイアウトが持つ。 */
export function WordSetDialogs({
  dialog,
  wordSets,
  onClose,
  onCreated,
}: {
  dialog: WordSetDialog | null
  wordSets: WordSet[]
  onClose: () => void
  onCreated: (setId: string) => void
}) {
  const targetId = dialog && dialog.type !== 'create' ? dialog.setId : null
  const target = wordSets.find((set) => set.id === targetId)
  // 閉じる動きの間も名前を保つ
  const [deletingName, setDeletingName] = useState('')
  useEffect(() => {
    if (dialog?.type === 'delete' && target) setDeletingName(target.name)
  }, [dialog?.type, target])

  const toast = useToast()
  const deleteWordSet = useDeleteWordSet()

  const handleDelete = () => {
    if (!targetId) return
    deleteWordSet.mutate(targetId, {
      onSuccess: () => {
        onClose()
        toast.show({ tone: 'success', message: `「${deletingName}」を削除しました` })
      },
      onError: () => {
        haptic('error')
        toast.show({
          tone: 'danger',
          message: '削除できませんでした。通信環境を確認して、もう一度お試しください',
        })
      },
    })
  }

  return (
    <>
      <CreateSetDialog open={dialog?.type === 'create'} onClose={onClose} onCreated={onCreated} />
      <ConfirmDialog
        open={dialog?.type === 'delete'}
        onClose={onClose}
        onConfirm={handleDelete}
        loading={deleteWordSet.isPending}
        tone="danger"
        title={`「${deletingName}」を削除しますか`}
        description="このセットに集めた言葉もすべて削除されます。元には戻せません。"
        confirmLabel="削除する"
      />
      <WordSetSettingsModal
        open={dialog?.type === 'settings'}
        wordSetId={targetId ?? ''}
        wordSetName={target?.name ?? ''}
        currentSettings={target?.settings ?? null}
        onClose={onClose}
      />
    </>
  )
}

function CreateSetDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: (setId: string) => void
}) {
  const formId = useId()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const toast = useToast()
  const createWordSet = useCreateWordSet()

  useEffect(() => {
    if (!open) return
    setName('')
    setError('')
  }, [open])

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('セット名を入力してください')
      return
    }
    if (createWordSet.isPending) return
    createWordSet.mutate(
      { name: trimmed },
      {
        onSuccess: (response) => {
          haptic('success')
          if (response.data) onCreated(response.data.id)
          onClose()
          toast.show({ tone: 'success', message: `「${trimmed}」を作りました` })
        },
        onError: (failure) => {
          // 上限のときは共通のダイアログが出るので、こちらは閉じる
          if (limitOf(failure)) {
            onClose()
            return
          }
          haptic('error')
          setError('作れませんでした。通信環境を確認して、もう一度お試しください')
        },
      },
    )
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="新しいセット"
      description="言葉を分けて集める入れ物です。"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            やめる
          </Button>
          <Button type="submit" form={formId} loading={createWordSet.isPending}>
            作る
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="px-0.5 pb-1">
        <TextField
          data-autofocus
          label="セット名"
          placeholder="例: 読書で出会った言葉"
          maxLength={100}
          autoComplete="off"
          value={name}
          error={error}
          onChange={(event) => {
            setName(event.target.value)
            setError('')
          }}
        />
      </form>
    </Dialog>
  )
}
