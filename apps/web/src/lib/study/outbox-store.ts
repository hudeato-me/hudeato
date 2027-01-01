import type { OutboxEntry } from './outbox'

/**
 * 送信箱の保存先。タブで共有し、読み書きのたびに保存してある中身を正とする。
 * 保存できない環境（容量切れ・閲覧の設定）では、開いている間だけ手元に持つ
 */
export function createEntryStore<Payload>(
    key: string,
    storage: () => Pick<Storage, 'getItem' | 'setItem'>,
) {
    let memory: OutboxEntry<Payload>[] | null = null
    return {
        load: (): OutboxEntry<Payload>[] => {
            if (memory) return [...memory]
            try {
                const stored: unknown = JSON.parse(storage().getItem(key) ?? '[]')
                return Array.isArray(stored) ? (stored as OutboxEntry<Payload>[]) : []
            } catch {
                return []
            }
        },
        save: (entries: OutboxEntry<Payload>[]) => {
            try {
                storage().setItem(key, JSON.stringify(entries))
                memory = null
            } catch {
                memory = [...entries]
            }
        },
    }
}
