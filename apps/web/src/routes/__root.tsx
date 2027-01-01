/// <reference types="vite/client" />
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'
import { QueryClientProvider } from '@tanstack/react-query'
import { persistQueryClient } from '@tanstack/react-query-persist-client'
import * as React from 'react'
import { DefaultCatchBoundary } from '~/components/DefaultCatchBoundary'
import { MotionConfig } from 'motion/react'
import { NotFound } from '~/components/NotFound'
import { ToastProvider } from '~/components/ui/toast'
import appCss from '~/styles/app.css?url'
import { seo } from '~/utils/seo'
import { createQueryClient, asyncPersister } from '~/lib/query-client'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1, viewport-fit=cover',
      },
      {
        // app.css の --color-paper と同じ色
        name: 'theme-color',
        content: '#fcfbf8',
      },
      ...seo({
        title: 'Hudeato - 英語学習をもっとスマートに',
        description:
          'Hudeatoは、AIを活用して英単語を効率的に学習できるプラットフォームです。',
      }),
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      {
        rel: 'preconnect',
        href: 'https://fonts.googleapis.com',
      },
      {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Comfortaa:wght@400;700&family=Inter:wght@400;500;600;700;800&family=Zen+Maru+Gothic:wght@500;700&display=swap',
      },
      {
        // アプリの書体。UI は Noto Sans JP、集めた言葉は Klee One、見せ場は Yuji Syuku。
        // 和文は分割配信されるため、使った字のぶんだけが読み込まれる
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Klee+One&family=Noto+Sans+JP:wght@400;500&family=Yuji+Syuku&display=swap',
      },
      { rel: 'icon', href: '/favicon.ico' },
    ],
  }),
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
  component: () => <Outlet />,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  // SSR環境でのリクエスト間状態汚染を防ぐため、コンポーネント内で初期化する
  const [queryClient] = React.useState(() => createQueryClient())

  React.useEffect(() => {
    persistQueryClient({
      queryClient,
      persister: asyncPersister,
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
      // 保存済みデータの形を変えたら上げる（v2: 意味に id を追加。id の無い古いデータで
      // 編集すると学習記録が消えるため、古い保存分は使わない）
      buster: 'v2',
    })
  }, [])

  return (
    <html lang="ja">
      <head>
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          {/* OS の「動きを減らす」設定では、位置や大きさの動きを止める */}
          <MotionConfig reducedMotion="user">
            <ToastProvider>{children}</ToastProvider>
          </MotionConfig>
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  )
}
