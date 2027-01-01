// 写真は撮るか選ぶかして、長辺を縮めてから送る（通信量と保存容量を抑える）。
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'
import { Platform } from 'react-native'
import { client, parseResponse } from '~/lib/api-client'
import { sessionCookie } from '~/lib/auth-client'
import { apiBaseUrl } from '~/lib/api-base-url'

const MAX_EDGE = 1024
const QUALITY = 0.85

export type PickSource = 'camera' | 'library'
export type Picked = { uri: string; width: number; height: number }

/** 選ばなければ null。カメラの許可が無ければ 'denied'。許可は撮る瞬間にだけ求める。 */
export async function pickPhoto(source: PickSource): Promise<Picked | 'denied' | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync()
    if (!permission.granted) return 'denied'
  }
  const launch =
    source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync
  const result = await launch({ mediaTypes: ['images'], quality: 1, exif: false })
  const asset = result.canceled ? undefined : result.assets[0]
  return asset ? { uri: asset.uri, width: asset.width, height: asset.height } : null
}

async function shrink({ uri, width, height }: Picked) {
  const context = ImageManipulator.manipulate(uri)
  if (Math.max(width, height) > MAX_EDGE) {
    context.resize(width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE })
  }
  const image = await context.renderAsync()
  return image.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY })
}

/** 縮めて送り、画像のキーを返す。 */
export async function uploadPhoto(picked: Picked): Promise<string> {
  const { uri } = await shrink(picked)
  const form = new FormData()
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob()
    form.append('image', new File([blob], 'photo.jpg', { type: 'image/jpeg' }))
  } else {
    // React Native はファイルの場所を渡すと、その中身を送る
    form.append('image', { uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob)
  }
  const response = await parseResponse(
    client.api.v1.upload.$post(undefined, { init: { body: form } }),
  )
  if (!response.data) throw new Error('写真を送れませんでした')
  return response.data.objectKey
}

/** 使わなくなった写真を消す（残っても害は無いので、失敗は無視する）。 */
export function discardPhoto(imageKey: string) {
  void client.api.v1.upload[':key{.+}']
    .$delete({ param: { 'key{.+}': imageKey } } as never)
    .catch(() => {})
}

/** 画像の取得にはログインが要るので、ネイティブは Cookie を付ける。 */
export function photoSource(imageKey: string) {
  const uri = `${apiBaseUrl}/api/v1/upload/${imageKey}`
  const cookie = sessionCookie()
  return cookie ? { uri, headers: { cookie }, cacheKey: imageKey } : { uri, cacheKey: imageKey }
}
