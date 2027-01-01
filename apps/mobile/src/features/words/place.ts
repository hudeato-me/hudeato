// 出会った場所。位置情報の許可は「場所」を押したときにだけ求め、断られても名前を手で書ける。
// 保存するのは場所の名前だけ（座標は送らない）。
import * as Location from 'expo-location'

const TIMEOUT_MS = 8000

export type PlaceResult =
  | { status: 'ok'; label: string }
  | { status: 'denied' }
  /** 場所や地名が取れない */
  | { status: 'unavailable' }

const withTimeout = <T>(work: Promise<T>) =>
  Promise.race([
    work,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)),
  ])

// 「渋谷区 神南」のように、あとで思い出せる細かさにする
export function placeLabel(address: Location.LocationGeocodedAddress): string {
  const area = address.city ?? address.subregion ?? address.region
  const spot = address.district ?? address.street ?? address.name
  return [...new Set([area, spot].filter((part): part is string => !!part))].join(' ')
}

export async function findPlace(): Promise<PlaceResult> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync()
    if (!permission.granted) return { status: 'denied' }
    const position =
      (await Location.getLastKnownPositionAsync({ maxAge: 60_000 }).catch(() => null)) ??
      (await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      ))
    const [address] = await withTimeout(Location.reverseGeocodeAsync(position.coords))
    const label = address ? placeLabel(address) : ''
    return label ? { status: 'ok', label } : { status: 'unavailable' }
  } catch {
    return { status: 'unavailable' }
  }
}
