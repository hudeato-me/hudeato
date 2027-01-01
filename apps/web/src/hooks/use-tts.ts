import { TTS_TEXT_MAX_LENGTH } from '@hudeato/schema'
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { client } from '~/lib/api-client'

// Google Cloud TTS の言語パラメータ（当面は日・英の2言語）。
export type TtsLang = 'en' | 'ja'

// ひらがな・カタカナ（半角含む）・漢字・々〆。1文字でも含めば日本語として読む。
const JAPANESE_CHAR_PATTERN = /[\u3005\u3006\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/

// 読み上げるテキストの文字から言語を決める。
// 出題方向では決めない（日本語の言葉を集めたセットでは、言葉の側も日本語になるため）。
export const detectTtsLang = (text: string): TtsLang =>
    JAPANESE_CHAR_PATTERN.test(text) ? 'ja' : 'en'

// ===========================================================================
// 音声トグル（学習機能全体で1つの状態。クイズ・カードで共有する）
// localStorageに永続化し、出題画面・設定画面など複数コンポーネントから同じ状態を
// 参照・更新できるよう、モジュールスコープのストア + useSyncExternalStore で同期する。
// ===========================================================================

const VOICE_ENABLED_STORAGE_KEY = 'hudeato:voice'
// クイズ専用だった頃のキー。既存ユーザーの設定を引き継ぐために読み込み時だけ見る。
const LEGACY_VOICE_ENABLED_STORAGE_KEY = 'hudeato:quiz-voice'

const readStoredVoiceEnabled = (): boolean => {
    if (typeof window === 'undefined') return true
    try {
        const raw =
            window.localStorage.getItem(VOICE_ENABLED_STORAGE_KEY) ??
            window.localStorage.getItem(LEGACY_VOICE_ENABLED_STORAGE_KEY)
        // 未設定時は自動再生ONをデフォルトにする（まず機能の価値を体験してもらう）
        return raw === null ? true : raw === 'true'
    } catch {
        return true
    }
}

let voiceEnabled = readStoredVoiceEnabled()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

const getSnapshot = () => voiceEnabled

const setVoiceEnabled = (next: boolean) => {
    voiceEnabled = next
    try {
        window.localStorage.setItem(VOICE_ENABLED_STORAGE_KEY, String(next))
    } catch {
        // localStorage不可（プライベートモード等）でも状態はメモリ内で維持し、UXは止めない
    }
    for (const listener of listeners) listener()
}

// クイズ全体で共有する音声トグルの状態。出題画面・設定画面のどちらから
// 変更しても同期する。OFFにした瞬間は呼び出し側（出題画面）で再生を即停止する。
export function useVoiceEnabled() {
    const enabled = useSyncExternalStore(subscribe, getSnapshot)
    const toggle = useCallback(() => setVoiceEnabled(!voiceEnabled), [])
    return { enabled, toggle }
}

// ===========================================================================
// 発音音声の再生
// ===========================================================================

// 同一 text+lang の音声Blob URLをメモリ内にキャッシュし、同じ単語の再フェッチを防ぐ。
// 取得中に次の指示（停止や別の言葉）が来たら、遅れて届いた音は鳴らさない。
export function useTtsPlayer() {
    const audioRef = useRef<HTMLAudioElement | null>(null)
    const blobUrlCacheRef = useRef<Map<string, Promise<string>>>(new Map())
    const requestRef = useRef(0)

    const load = useCallback((fullText: string) => {
        const text = fullText.slice(0, TTS_TEXT_MAX_LENGTH)
        const lang = detectTtsLang(text)
        const cacheKey = `${lang}:${text}`
        const cached = blobUrlCacheRef.current.get(cacheKey)
        if (cached) return cached
        const url = (async () => {
            const res = await client.api.v1.tts.$get({ query: { text, lang } })
            if (!res.ok) throw new Error(`TTS API Error: ${res.status}`)
            return URL.createObjectURL(await res.blob())
        })()
        blobUrlCacheRef.current.set(cacheKey, url)
        // 失敗は覚えない（次に鳴らすときに取り直す）
        url.catch(() => blobUrlCacheRef.current.delete(cacheKey))
        return url
    }, [])

    const stop = useCallback(() => {
        requestRef.current += 1
        const audio = audioRef.current
        if (!audio) return
        audio.pause()
        audio.currentTime = 0
    }, [])

    /** 鳴らせたかを返す（押して鳴らす画面が、失敗を知らせられるように） */
    const tryPlay = useCallback(
        async (text: string): Promise<boolean> => {
            const trimmed = text.trim()
            if (!trimmed) return false
            stop()
            const request = requestRef.current
            try {
                const url = await load(trimmed)
                if (request !== requestRef.current) return true
                if (!audioRef.current) audioRef.current = new Audio()
                const audio = audioRef.current
                audio.src = url
                audio.currentTime = 0
                await audio.play()
                return true
            } catch (error) {
                // 再生失敗はUXを止めない（次の問題に進む・回答するなどの操作はそのまま続けられる）
                if (request !== requestRef.current) return true
                console.warn('発音を再生できませんでした:', error)
                return false
            }
        },
        [load, stop],
    )

    const play = useCallback(async (text: string) => void (await tryPlay(text)), [tryPlay])

    /** 次に鳴らす言葉の音声を先に取っておく */
    const prefetch = useCallback(
        (text: string) => {
            const trimmed = text.trim()
            if (trimmed) load(trimmed).catch(() => {})
        },
        [load],
    )

    // unmount時（クイズ終了・「やめる」など）は再生を止め、Blob URLを全てrevokeする
    useEffect(() => {
        const blobUrlCache = blobUrlCacheRef.current
        return () => {
            requestRef.current += 1
            audioRef.current?.pause()
            for (const url of blobUrlCache.values()) {
                url.then((value) => URL.revokeObjectURL(value)).catch(() => {})
            }
            blobUrlCache.clear()
        }
    }, [])

    return { play, tryPlay, stop, prefetch }
}
