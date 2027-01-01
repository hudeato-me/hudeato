import { useQuery } from '@tanstack/react-query'
import { LuLogOut } from 'react-icons/lu'
import { Button } from '~/components/ui/Button'
import { useLinkedAccounts } from '~/hooks/use-account'
import { useLogout } from '~/hooks/use-logout'
import { authConfigKey, fetchAuthConfig } from '~/lib/auth/auth-config'
import type { Session } from '~/types'
import { DeleteAccountGroup } from './DeleteAccountGroup'
import { GoogleGroup } from './GoogleGroup'
import { PasskeyGroup } from './PasskeyGroup'
import { PasswordGroup } from './PasswordGroup'
import { ProfileGroup } from './ProfileGroup'
import { ErrorRow, LoadingRows } from './QueryRows'
import { SessionsGroup } from './SessionsGroup'
import { SettingsGroup } from './SettingsGroup'

export function AccountSection({ session }: { session: Session }) {
    const { logout, isLeaving } = useLogout()
    const config = useQuery({ queryKey: authConfigKey, queryFn: () => fetchAuthConfig() }).data
    const accounts = useLinkedAccounts()
    const providers = accounts.data?.map((account) => account.providerId)
    const hasPassword = !!providers?.includes('credential')
    const hasGoogle = !!providers?.includes('google')
    const { name, email } = session.user

    return (
        <>
            <ProfileGroup name={name} email={email} />

            {!providers ? (
                <SettingsGroup title="パスワード">
                    {accounts.isError ? (
                        <ErrorRow
                            subject="ログインの手段"
                            onRetry={() => void accounts.refetch()}
                            isRetrying={accounts.isFetching}
                        />
                    ) : (
                        <LoadingRows count={1} />
                    )}
                </SettingsGroup>
            ) : (
                <PasswordGroup email={email} hasPassword={hasPassword} />
            )}

            {config?.passkey && <PasskeyGroup />}

            {providers && (config?.google || hasGoogle) && (
                <GoogleGroup isLinked={hasGoogle} canUnlink={hasPassword} isAvailable={!!config?.google} />
            )}

            <SessionsGroup currentToken={session.session.token} />

            <div className="mt-7 flex justify-center">
                <Button
                    variant="secondary"
                    icon={<LuLogOut aria-hidden />}
                    loading={isLeaving}
                    onClick={() => void logout()}
                >
                    ログアウト
                </Button>
            </div>

            {providers && <DeleteAccountGroup hasPassword={hasPassword} />}
        </>
    )
}
