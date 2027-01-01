import { useNavigate } from '@tanstack/react-router'
import { LuChevronsUpDown, LuLogOut, LuSettings } from 'react-icons/lu'
import { HapticOverlay } from '~/components/ui/haptic'
import { IconButton } from '~/components/ui/IconButton'
import { Menu, type MenuItem } from '~/components/ui/Menu'
import { useLogout } from '~/hooks/use-logout'

export interface Account {
  name: string
  email: string
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink font-word text-sm text-paper"
    >
      {Array.from(name.trim())[0]?.toUpperCase() ?? '?'}
    </span>
  )
}

/** アカウントの操作（設定・ログアウト）。row はサイドバー、icon はスマホのヘッダー。 */
export function AccountMenu({ account, variant }: { account: Account; variant: 'row' | 'icon' }) {
  const navigate = useNavigate()
  const { logout } = useLogout()

  const items: MenuItem[] = [
    {
      id: 'settings',
      label: '設定',
      icon: <LuSettings />,
      onSelect: () => void navigate({ to: '/settings' }),
    },
    { id: 'logout', label: 'ログアウト', icon: <LuLogOut />, onSelect: () => void logout() },
  ]

  return (
    <Menu
      label="アカウント"
      items={items}
      side={variant === 'row' ? 'top' : 'bottom'}
      align={variant === 'row' ? 'start' : 'end'}
      className="w-60"
      header={
        <>
          <p className="truncate text-sm font-medium">{account.name}</p>
          <p className="truncate text-xs text-ink-muted">{account.email}</p>
        </>
      }
      trigger={(props) =>
        variant === 'icon' ? (
          <IconButton {...props} label="アカウント" icon={<Avatar name={account.name} />} />
        ) : (
          <button
            type="button"
            {...props}
            className="relative flex min-h-12 w-full items-center gap-2.5 rounded-control px-2 text-left transition-colors hover:bg-wash"
          >
            <Avatar name={account.name} />
            <span className="sr-only">アカウント</span>
            <span className="min-w-0 flex-1 truncate text-sm">{account.name}</span>
            <LuChevronsUpDown aria-hidden className="shrink-0 text-ink-muted" />
            <HapticOverlay />
          </button>
        )
      }
    />
  )
}
