// 発音の再生。1度聞いた音は端末に残し、2回目からは通信せずに鳴らす。
import { detectTtsLang } from '@hudeato/shared'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import { fetch as expoFetch } from 'expo/fetch'
import { Directory, File, Paths } from 'expo-file-system'
import { Platform } from 'react-native'
import { apiBaseUrl } from '~/lib/api-base-url'
import { sessionCookie } from '~/lib/auth-client'

export type SpeechResult = 'played' | 'stale' | 'unavailable' | 'failed'

const isWeb = Platform.OS === 'web'

// 音声の設定が無いサーバーでは、自動再生を繰り返し試さない
let isUnavailable = false
let player: AudioPlayer | null = null
let latestRequest = 0
const webUrls = new Map<string, string>()

// ファイル名にできるように短くする（FNV-1a）
const hashOf = (value: string) => {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `${hash.toString(16)}-${value.length}`
}

const requestUrl = (text: string, lang: string) =>
  `${apiBaseUrl}/api/v1/tts?text=${encodeURIComponent(text)}&lang=${lang}`

/** 再生できる場所（端末のファイルか Blob URL）を返す。 */
async function load(text: string): Promise<string | 'unavailable' | 'failed'> {
  const lang = detectTtsLang(text)
  const key = `${lang}:${text}`
  if (isWeb) {
    const cached = webUrls.get(key)
    if (cached) return cached
  }
  const directory = isWeb ? null : new Directory(Paths.cache, 'tts')
  const file = directory ? new File(directory, `${hashOf(key)}.mp3`) : null
  if (file?.exists) return file.uri

  const cookie = sessionCookie()
  const response = isWeb
    ? await fetch(requestUrl(text, lang), { credentials: 'include' })
    : await expoFetch(requestUrl(text, lang), {
        headers: cookie ? { cookie } : {},
        credentials: 'omit',
      })
  if (response.status === 503) return 'unavailable'
  if (!response.ok) return 'failed'

  if (file && directory) {
    const bytes = new Uint8Array(await response.arrayBuffer())
    directory.create({ intermediates: true, idempotent: true })
    file.create({ overwrite: true })
    file.write(bytes)
    return file.uri
  }
  const url = URL.createObjectURL(await (response as Response).blob())
  webUrls.set(key, url)
  return url
}

/**
 * 読み上げる。explicit は指で押した再生で、iOS の消音スイッチがオンでも鳴らす
 * （自動再生は消音に従う）。
 */
export async function speak(
  text: string,
  { explicit = false }: { explicit?: boolean } = {},
): Promise<SpeechResult> {
  const trimmed = text.trim().slice(0, 200)
  if (!trimmed) return 'failed'
  if (isUnavailable && !explicit) return 'unavailable'
  const request = ++latestRequest
  try {
    const source = await load(trimmed)
    if (source === 'unavailable') isUnavailable = true
    if (source === 'unavailable' || source === 'failed') return source
    // 待っている間に次の言葉へ移ったら、鳴らさない
    if (request !== latestRequest) return 'stale'
    await setAudioModeAsync({ playsInSilentMode: explicit, interruptionMode: 'mixWithOthers' }).catch(
      () => {},
    )
    if (request !== latestRequest) return 'stale'
    if (!player) player = createAudioPlayer({ uri: source })
    else player.replace({ uri: source })
    player.play()
    return 'played'
  } catch {
    return 'failed'
  }
}

export function stopSpeaking() {
  latestRequest++
  player?.pause()
}
