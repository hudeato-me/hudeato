import { WordSetCreateRequestSchema } from '@hudeato/schema'
import { useState } from 'react'
import { haptics } from '~/lib/haptics'
import { Button } from '~/ui/Button'
import { Sheet } from '~/ui/Sheet'
import { TextField } from '~/ui/TextField'
import { createWordSetErrorMessage, useCreateWordSet } from './queries'
import { WordSetList } from './WordSetList'
import { useWordSets } from './WordSetProvider'

type Mode = 'pick' | 'create' | null

export function WordSetSheet({
  mode,
  onChangeMode,
}: {
  mode: Mode
  onChangeMode: (mode: Mode) => void
}) {
  // 閉じる動きの間も中身が変わらないように、直前の表示を覚えておく
  const [shownMode, setShownMode] = useState(mode)
  if (mode && mode !== shownMode) setShownMode(mode)

  return (
    <Sheet
      visible={mode !== null}
      onClose={() => onChangeMode(null)}
      title={shownMode === 'create' ? '新しいセット' : 'セット'}
    >
      {shownMode === 'create' ? (
        <CreateSetForm onDone={() => onChangeMode(null)} />
      ) : (
        <WordSetList onSelect={() => onChangeMode(null)} onCreate={() => onChangeMode('create')} />
      )}
    </Sheet>
  )
}

function CreateSetForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()
  const { selectWordSet } = useWordSets()
  const createSet = useCreateWordSet()

  const submit = () => {
    const request = WordSetCreateRequestSchema.safeParse({ name: name.trim() })
    if (!request.success) {
      setError(request.error.issues[0]?.message)
      return
    }
    if (createSet.isPending) return
    setError(undefined)
    createSet.mutate(request.data, {
      onSuccess: (result) => {
        haptics.success()
        if (result.data) selectWordSet(result.data.id)
        onDone()
      },
      onError: (cause) => {
        haptics.error()
        setError(createWordSetErrorMessage(cause))
      },
    })
  }

  return (
    <>
      <TextField
        label="セット名"
        placeholder="例: 英単語、好きな日本語"
        value={name}
        onChangeText={setName}
        error={error}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={submit}
        maxLength={100}
      />
      <Button
        label="セットを作る"
        loadingLabel="作っています"
        size="lg"
        block
        loading={createSet.isPending}
        disabled={!name.trim()}
        onPress={submit}
      />
    </>
  )
}
