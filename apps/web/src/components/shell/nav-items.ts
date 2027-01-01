import { LuBookOpen, LuGalleryVerticalEnd, LuHouse, LuList } from 'react-icons/lu'

// サイドバーと下部ナビで共有する行き先
export const NAV_ITEMS = {
  home: { to: '/dashboard', label: 'ホーム', icon: LuHouse, paths: ['/dashboard'] },
  list: { to: '/list', label: '一覧', icon: LuList, paths: ['/list'] },
  browse: { to: '/browse', label: '眺める', icon: LuGalleryVerticalEnd, paths: ['/browse'] },
  // クイズと単語帳は学習の中の画面
  study: { to: '/study', label: '学習', icon: LuBookOpen, paths: ['/study', '/quiz', '/cards'] },
} as const

export type NavItem = (typeof NAV_ITEMS)[keyof typeof NAV_ITEMS]

export const isActivePath = (item: NavItem, pathname: string) =>
  (item.paths as readonly string[]).includes(pathname)
