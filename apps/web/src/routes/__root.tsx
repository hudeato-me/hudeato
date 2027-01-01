/// <reference types="vite/client" />
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from '@tanstack/react-router'
import { QueryClientProvider } from '@tanstack/react-query'
import * as React from 'react'
import { DefaultCatchBoundary } from '~/components/DefaultCatchBoundary'
import { MotionConfig } from 'motion/react'
import { NotFound } from '~/components/NotFound'
import { ToastProvider } from '~/components/ui/toast'
import appCss from '~/styles/app.css?url'
import { seo } from '~/utils/seo'
import { fontLoaderScript, loadFonts } from '~/lib/fonts'
import { createQueryClient, persistUserCache } from '~/lib/query-client'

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
        title: 'hudeato',
        description:
          '気になった言葉を書くだけで、AIが意味や例文を書き足す言葉集めアプリ。',
      }),
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      // ホーム画面に追加すると、共有メニューから言葉を持ち込める
      { rel: 'manifest', href: '/site.webmanifest' },
      {
        rel: 'preconnect',
        href: 'https://fonts.googleapis.com',
      },
      {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossOrigin: 'anonymous',
      },
      { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
    ],
    // 書体は描画を止めずに読む
    scripts: [{ children: fontLoaderScript }],
  }),
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
  component: () => <Outlet />,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  // SSR環境でのリクエスト間状態汚染を防ぐため、コンポーネント内で初期化する
  const [queryClient] = React.useState(() => createQueryClient())
  const pathname = useRouterState({ select: (state) => state.location.pathname })

  React.useEffect(() => {
    persistUserCache(queryClient)
  }, [queryClient])

  React.useEffect(() => {
    loadFonts(pathname)
  }, [pathname])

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
