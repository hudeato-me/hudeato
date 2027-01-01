import { useState, type ChangeEvent } from 'react'
import { LuImage, LuTrash2, LuX } from 'react-icons/lu'
import { Button } from '~/components/ui/Button'
import { IconButton } from '~/components/ui/IconButton'
import { InkWaiting } from '~/components/ui/InkWaiting'
import { ModalLayer } from '~/components/ui/ModalLayer'
import { getImageUrl } from '~/hooks/use-image-upload'
import { haptic } from '~/lib/haptic'
import { IMAGE_ACCEPT, pickImage } from '~/lib/image-pick'

/** 言葉に添える写真。無ければ1回で選べ、あれば押して大きく見る */
export function PhotoBlock({
  imageKey,
  editable,
  onChange,
}: {
  imageKey: string | null
  editable: boolean
  onChange: (imageKey: string | null) => void
}) {
  const [isUploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isZoomed, setZoomed] = useState(false)

  const handlePick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    setUploading(true)
    try {
      onChange(await pickImage(file))
      haptic('success')
    } catch (cause) {
      haptic('error')
      setError(cause instanceof Error ? cause.message : '写真を送れませんでした')
    } finally {
      setUploading(false)
    }
  }

  if (!imageKey) {
    if (!editable) return null
    return (
      <div>
        <label className="relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3 text-[13px] text-ink-muted before:absolute before:inset-x-0 before:-inset-y-1 has-focus-visible:outline-2 has-focus-visible:outline-accent active:bg-wash lg:hover:bg-wash">
          <LuImage aria-hidden />
          写真を添える
          <input type="file" accept={IMAGE_ACCEPT} onChange={handlePick} className="sr-only" />
          {isUploading && <InkWaiting className="absolute inset-x-3 bottom-1 w-auto" />}
        </label>
        {error && (
          <p role="alert" className="mt-1 text-[13px] text-danger">
            {error}
          </p>
        )}
      </div>
    )
  }

  const url = getImageUrl(imageKey)
  return (
    <>
      <button
        type="button"
        aria-label="写真を大きく見る"
        onClick={() => setZoomed(true)}
        className="block w-full overflow-hidden rounded-card border border-line bg-paper-sunken p-2 shadow-paper"
      >
        <img src={url} alt="添えた写真" className="h-52 w-full rounded-control object-cover" />
      </button>
      <ModalLayer
        open={isZoomed}
        onClose={() => setZoomed(false)}
        aria-label="写真"
        className="flex-col items-center justify-center gap-4 p-4"
      >
        <IconButton
          data-autofocus
          label="写真を閉じる"
          icon={<LuX />}
          onClick={() => setZoomed(false)}
          className="absolute right-3 top-[max(env(safe-area-inset-top),0.75rem)] bg-paper-raised"
        />
        <img src={url} alt="添えた写真" className="relative max-h-[75%] max-w-full rounded-card bg-paper-raised p-2 shadow-overlay" />
        {editable && (
          <Button
            variant="secondary"
            icon={<LuTrash2 aria-hidden />}
            className="relative"
            onClick={() => {
              setZoomed(false)
              onChange(null)
            }}
          >
            写真を外す
          </Button>
        )}
      </ModalLayer>
    </>
  )
}
