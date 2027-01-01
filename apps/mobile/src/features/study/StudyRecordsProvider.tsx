import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'
import { useToast } from '~/ui/Toast'
import { createStudyRecords, type StudyRecords } from './records'

const StudyRecordsContext = createContext<StudyRecords | null>(null)

/** 学習の記録の送り先。1人分ずつ持つので、UserDataProvider の内側に置く。 */
export function StudyRecordsProvider({
  userId,
  children,
}: {
  userId: string
  children: ReactNode
}) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [records, setRecords] = useState<StudyRecords | null>(null)

  useEffect(() => {
    const created = createStudyRecords(userId, queryClient, toast)
    setRecords(created)
    // アプリに戻ったら、待っている分をすぐ送り直す
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') created.resume()
    })
    return () => {
      subscription.remove()
      created.dispose()
    }
  }, [userId, queryClient, toast])

  if (!records) return null
  return <StudyRecordsContext.Provider value={records}>{children}</StudyRecordsContext.Provider>
}

export function useStudyRecords() {
  const records = useContext(StudyRecordsContext)
  if (!records) throw new Error('StudyRecordsProvider の中で使ってください')
  return records
}

/** 学習の画面で呼ぶ。閉じるまで数の取り直しを待つ。 */
export function useStudySession() {
  const records = useStudyRecords()
  useEffect(() => records.holdRefresh(), [records])
  return records
}
