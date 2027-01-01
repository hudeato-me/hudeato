// この端末にだけある分（まだ送れていない学習の記録と言葉、書きかけ）。消す前に扱いを決める。
import { useMemo } from 'react'
import { useStudyRecords } from '~/features/study/StudyRecordsProvider'
import { useWordsStores } from '~/features/words/WordsProvider'

const SEND_WAIT_MS = 4000

export function useLocalWork() {
  const records = useStudyRecords()
  const { captures, captureDraft } = useWordsStores()
  return useMemo(
    () => ({
      /** 送れる分を送り切り、残った件数を返す */
      async send() {
        records.resume()
        captures.resume()
        await Promise.all([records.idle(SEND_WAIT_MS), captures.idle(SEND_WAIT_MS)])
        return records.size() + captures.unsentCount()
      },
      /** 消したあとに書き戻さないようにする */
      stop() {
        records.dispose()
        captures.stop()
        captureDraft.stop()
      },
    }),
    [records, captures, captureDraft],
  )
}
