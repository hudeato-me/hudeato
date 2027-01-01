import { createFileRoute } from '@tanstack/react-router'
import { LEGAL_PAGES, SITE_URL } from '~/config/site'

// 検索に載せるのは、ログインせずに読めるページだけ。規約類は公開している間だけ載せる
const paths = () => [
  '/',
  ...(LEGAL_PAGES.terms ? ['/terms'] : []),
  ...(LEGAL_PAGES.privacy ? ['/privacy'] : []),
  ...(LEGAL_PAGES.commerce ? ['/legal/commerce'] : []),
]

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: () =>
        new Response(
          `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths()
  .map((path) => `  <url><loc>${SITE_URL}${path}</loc></url>`)
  .join('\n')}
</urlset>
`,
          { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } },
        ),
    },
  },
})
