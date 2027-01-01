import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { SHELF_FLIGHT_ID, useFlight, wordFlightId } from '~/components/motion/flight'
import { useToast } from '~/components/ui/toast'
import { useCompletionStream, type CompletionHandle } from '~/hooks/use-completion-stream'
import {
  EMPTY_DRAFT,
  nextDraft,
  normalizeWordText,
  toCollectInput,
  type CaptureDraft,
} from '~/lib/capture/draft'
import { haptic } from '~/lib/haptic'
import { createId } from '~/lib/id'
import { lookupWord } from '~/lib/words/api'
import { isHiddenWord } from '~/lib/words/hidden'
import { wordKeys } from '~/lib/words/keys'

/** 集める面の中で、その言葉を置く場所の id */
export const captureFlightId = (key: string) => `capture:${key}`

/** この面で扱った言葉1つ */
export interface CaptureRow {
  rowId: string
  setId: string
  draft: CaptureDraft
  /** checking: 重複を確かめている / duplicate: 集め済み / collected: 送った */
  state: 'checking' | 'duplicate' | 'collected'
  /** 集め済みだった言葉の id */
  existingId?: string
  /** 書きかけの状態を引く鍵 */
  key?: string
}

export type CollectResult =
  | { duplicate: { id: string } }
  | { handle: CompletionHandle }
  /** 空、または同じ面で送ったばかり */
  | null

/** 重複の確認を待つ長さ。これ以上かかるなら、先に集める */
const CHECK_TIMEOUT_MS = 800
const FAILED_TOAST_MS = 20_000

export interface FlightOrigin {
  /** 紙片の出発点 */
  from: Element | DOMRect
  /** 手前に重なっている面 */
  cover?: Element | null
  /** 背面へは飛ばさず、面の中の行に収める（スマホの面） */
  stay?: boolean
}

/** 下書き・送った言葉・重複の扱いを持つ。面を閉じても、書きかけの下書きと失敗は残る */
export function useCaptureSession({
  isOpen,
  reopen,
}: {
  isOpen: () => boolean
  /** 失敗した言葉を持って開き直す */
  reopen: (draft: CaptureDraft, setId: string) => void
}) {
  const queryClient = useQueryClient()
  const { collect } = useCompletionStream()
  const { launch } = useFlight()
  const toast = useToast()
  const [draft, setDraft] = useState<CaptureDraft>(EMPTY_DRAFT)
  const [rows, setRows] = useState<CaptureRow[]>([])
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const reopenRef = useRef(reopen)
  reopenRef.current = reopen

  const updateRow = useCallback(
    (rowId: string, patch: Partial<CaptureRow>) =>
      setRows((current) => current.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row))),
    [],
  )

  const send = useCallback(
    (rowId: string, setId: string, sent: CaptureDraft, origin: FlightOrigin | null) => {
      const handle = collect(toCollectInput(setId, sent))
      updateRow(rowId, { state: 'collected', key: handle.key })
      if (origin) {
        launch({
          text: sent.text.trim(),
          from: origin.from,
          to: [
            ...(origin.stay ? [] : [wordFlightId(handle.key)]),
            captureFlightId(handle.key),
            SHELF_FLIGHT_ID,
          ],
          cover: origin.cover,
        })
      }
      void handle.finished.then((entry) => {
        // 面が閉じていると失敗に気付けないので、知らせて取り戻せるようにする
        if (entry.phase !== 'rejected' || entry.limit || isOpen()) return
        toast.show({
          tone: 'danger',
          message: `「${entry.text}」を保存できませんでした`,
          duration: FAILED_TOAST_MS,
          action: { label: 'もう一度', onAction: () => reopenRef.current(sent, setId) },
        })
      })
      return handle
    },
    [collect, launch, toast, updateRow, isOpen],
  )

  /** 同じ言葉がもうセットにあれば、その id */
  const findExisting = useCallback(
    async (setId: string, text: string) => {
      const request = queryClient
        .fetchQuery({
          queryKey: [...wordKeys.bySet(setId), 'lookup', text],
          queryFn: ({ signal }) => lookupWord(setId, text, signal),
          staleTime: 30_000,
        })
        .then((result) => result.existing)
        .catch(() => null)
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), CHECK_TIMEOUT_MS))
      const existing = await Promise.race([request, timeout])
      return existing && !isHiddenWord(existing.id) ? existing : null
    },
    [queryClient],
  )

  /** 下書き1つを集める。集め済みなら送らない */
  const collectWord = useCallback(
    async (setId: string, sent: CaptureDraft, origin: FlightOrigin | null): Promise<CollectResult> => {
      const text = sent.text.trim()
      if (!text) return null
      const normalized = normalizeWordText(text)
      // 同じ面で続けて同じ言葉を送った場合は、問い合わせを待たない
      const twin = rowsRef.current.find(
        (row) =>
          row.setId === setId &&
          row.state !== 'duplicate' &&
          normalizeWordText(row.draft.text) === normalized,
      )
      if (twin) {
        // 並びの先頭へ出して、もうあることを見せる
        setRows((current) => [twin, ...current.filter((row) => row.rowId !== twin.rowId)])
        haptic('light')
        return null
      }
      haptic('medium')
      const rowId = createId()
      const row: CaptureRow = { rowId, setId, draft: sent, state: 'checking' }
      rowsRef.current = [row, ...rowsRef.current]
      setRows((current) => [row, ...current])

      const existing = await findExisting(setId, text)
      if (existing) {
        updateRow(rowId, { state: 'duplicate', existingId: existing.id })
        return { duplicate: existing }
      }
      return { handle: send(rowId, setId, sent, origin) }
    },
    [findExisting, send, updateRow],
  )

  /** 入力欄の内容を集めて、すぐ次の言葉を打てるようにする */
  const submit = useCallback(
    (setId: string, origin: FlightOrigin) => {
      const sent = draft
      if (!sent.text.trim()) return
      setDraft(nextDraft(sent))
      void collectWord(setId, sent, origin)
    },
    [draft, collectWord],
  )

  /** 保存できなかった言葉を、同じ内容で送り直す */
  const resend = useCallback(
    (row: CaptureRow) => void send(row.rowId, row.setId, row.draft, null),
    [send],
  )

  /** 面を閉じるときに、片付いた行を捨てる */
  const forgetFinished = useCallback((isFailed: (row: CaptureRow) => boolean) => {
    setRows((current) => current.filter(isFailed))
  }, [])

  /** 取り消した言葉の行を除く */
  const forget = useCallback((key: string) => {
    rowsRef.current = rowsRef.current.filter((row) => row.key !== key)
    setRows((current) => current.filter((row) => row.key !== key))
  }, [])

  return { draft, setDraft, rows, submit, collectWord, resend, forget, forgetFinished }
}

export type CaptureSession = ReturnType<typeof useCaptureSession>
