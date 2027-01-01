import { createFileRoute, notFound } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'

// 開発中だけの見本。本番では import.meta.env.DEV が false になり、中身はビルドに含まれない
const Gallery = import.meta.env.DEV ? lazy(() => import('~/dev/MotionGallery')) : null

export const Route = createFileRoute('/dev/motion')({
    ssr: false,
    beforeLoad: () => {
        if (!import.meta.env.DEV) throw notFound()
    },
    component: () =>
        Gallery && (
            <Suspense fallback={null}>
                <Gallery />
            </Suspense>
        ),
})
