import { uploadImage } from '~/hooks/use-image-upload'
import { resizeImageToJpeg } from '~/lib/image-resize'

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif'

/** 選んだ写真を小さくして送り、保存先の鍵を返す */
export async function pickImage(file: File): Promise<string> {
  const resized = await resizeImageToJpeg(file).catch(() => {
    throw new Error('この形式の写真は読み込めませんでした')
  })
  return uploadImage(resized).catch(() => {
    throw new Error('写真を送れませんでした。通信を確かめて、もう一度選んでください')
  })
}
