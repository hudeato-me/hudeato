import { defaultShouldDehydrateQuery, QueryClient } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { persistQueryClient, type PersistedClient } from '@tanstack/react-query-persist-client';
import { get, set, del } from 'idb-keyval';
import { OWNER_KEY } from '~/lib/cache-hint';
import { wordKeys, wordSetKeys } from '~/lib/words/keys';

const PERSIST_KEY = 'REACT_QUERY_OFFLINE_CACHE';
// 画面の内容を手元で書き換えた時刻。端末への保存は少し遅れるので、その前に読み込み直すと分かるように残す
const WRITTEN_KEY = 'hudeato:cache-written';

const readWrittenAt = () => {
  try {
    return Number(window.localStorage.getItem(WRITTEN_KEY) ?? 0);
  } catch {
    return 0;
  }
};

const createQueryClient = () => new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 1000 * 60 * 60 * 24, // 24 hours
      staleTime: 1000 * 60 * 5,    // 5 minutes
    },
  },
});

let browserClient: QueryClient | undefined;
/** ブラウザでは画面をまたいで1つを持ち回る。サーバーでは、利用者が混ざらないよう毎回作る */
export const getQueryClient = () =>
  typeof window === 'undefined' ? createQueryClient() : (browserClient ??= createQueryClient());

// Tanstack Queryが呼び出すメソッドをidb-keyvalのメソッドを使って実装する
const asyncPersister = createAsyncStoragePersister({
  key: PERSIST_KEY,
  storage: {
    getItem: async (key) => await get(key),
    setItem: async (key, value) => await set(key, value),
    removeItem: async (key) => await del(key),
  },
  // idb-keyvalはオブジェクトを直接保存できるため、JSON文字列化のオーバーヘッドをバイパスする
  serialize: (client) => client as unknown as string,
  deserialize: (cachedString) => {
    const saved = cachedString as unknown as PersistedClient;
    // 書き換えより前の控えは、古い内容を見せてしまうので使わない
    return saved && saved.timestamp < readWrittenAt()
      ? { ...saved, clientState: { mutations: [], queries: [] } }
      : saved;
  },
});

// 言葉まわりは、拡張やアプリで集めると、このタブの知らないうちに増える
const CHANGED_ELSEWHERE = new Set<unknown>([wordKeys.all[0], wordSetKeys.all[0], 'dashboard']);
// 別のタブから戻ったときに取り直すまでの間合い
const REVALIDATE_ON_RETURN_MS = 10_000;

/** 一覧・まとめの refetchOnWindowFocus。拡張で集めて戻ると、そのまま並んでいる */
export const refetchOnReturn = (query: { state: { dataUpdatedAt: number } }) =>
  Date.now() - query.state.dataUpdatedAt > REVALIDATE_ON_RETURN_MS ? ('always' as const) : false;

let markRestored: () => void;
// 端末からの復元が終わったら解決する。復元より先に消すと、消したはずのデータが戻ってくる
const restored = new Promise<void>((resolve) => {
  markRestored = resolve;
});

const persisted = new WeakSet<QueryClient>();

/** キャッシュを端末から復元し、以降の変化を保存する。同じものには一度だけ。 */
export function persistUserCache(queryClient: QueryClient) {
  if (persisted.has(queryClient)) return;
  persisted.add(queryClient);
  const startedAt = Date.now();
  queryClient.getQueryCache().subscribe((event) => {
    // 取得した内容ではなく、手元で書き換えたときだけ
    if (event.type !== 'updated' || event.action.type !== 'success' || !event.action.manual) return;
    try {
      window.localStorage.setItem(WRITTEN_KEY, String(Date.now()));
    } catch {
      // 記録できない環境では、取り直しに任せる
    }
  });
  const [, restorePromise] = persistQueryClient({
    queryClient,
    persister: asyncPersister,
    maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
    // 保存済みデータの形を変えたら上げる（v3: 一覧を続き読みの形に変えた）
    buster: 'v3',
    dehydrateOptions: {
      // ログイン中の端末の一覧には認証の鍵が含まれるので、端末に保存しない
      shouldDehydrateQuery: (query) =>
        query.queryKey[0] !== 'account' && defaultShouldDehydrateQuery(query),
    },
  });
  restorePromise
    .then(() => {
      // 言葉まわりは、控えを見せつつ取り直す。別の端末や拡張、保存の直後の内容を古いまま見せ続けない
      void queryClient.invalidateQueries(
        {
          predicate: (query) =>
            CHANGED_ELSEWHERE.has(query.queryKey[0]) && query.state.dataUpdatedAt < startedAt,
        },
        { cancelRefetch: false },
      );
    })
    .catch(console.error)
    .finally(() => markRestored());
}

// 持ち主が変わるときに、キャッシュの外に持っている状態も忘れさせる。
// 使う側が登録する（ここから読み込むと、アプリのコードがログイン前の画面にも載る）
const userStateResets = new Set<(queryClient: QueryClient) => void>();

export const onUserCacheClear = (reset: (queryClient: QueryClient) => void) => {
  userStateResets.add(reset);
};

/** ログイン中の人に紐づくデータを、メモリと端末の両方から消す。 */
export async function clearUserCache(queryClient: QueryClient) {
  userStateResets.forEach((reset) => reset(queryClient));
  queryClient.clear();
  // 端末の保存領域が使えない環境では、残るものも無いので続行する
  await del(PERSIST_KEY).catch(() => {});
}

/** 残っているのが別の人のデータなら、画面に出る前に消して持ち主を入れ替える。 */
export async function claimUserCache(queryClient: QueryClient, userId: string) {
  await restored;
  try {
    if (window.localStorage.getItem(OWNER_KEY) === userId) return;
    await clearUserCache(queryClient);
    window.localStorage.setItem(OWNER_KEY, userId);
  } catch {
    // 持ち主を記録できない環境では、毎回消して取り直す
    await clearUserCache(queryClient);
  }
}
