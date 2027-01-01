/**
 * クライアントで発行する id。crypto.randomUUID は安全でない接続（LAN 越しの http）では
 * 使えないので、乱数から組み立てる。
 */
export function createId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}
