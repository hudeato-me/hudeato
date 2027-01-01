export const seo = ({
  title,
  description,
  image,
  url,
}: {
  title: string
  description?: string
  /** 共有されたときの画像（絶対 URL） */
  image?: string
  /** 正規の URL（絶対） */
  url?: string
}) => [
  { title },
  { name: 'description', content: description },
  { property: 'og:type', content: 'website' },
  { property: 'og:site_name', content: 'hudeato' },
  { property: 'og:locale', content: 'ja_JP' },
  { property: 'og:title', content: title },
  { property: 'og:description', content: description },
  ...(url ? [{ property: 'og:url', content: url }] : []),
  ...(image
    ? [
        { property: 'og:image', content: image },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { name: 'twitter:card', content: 'summary_large_image' },
      ]
    : []),
]
