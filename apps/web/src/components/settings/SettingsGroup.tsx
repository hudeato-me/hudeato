import { useId, type ReactNode } from 'react'
import { cn } from '~/lib/cn'

/** 見出しのついた、ひとまとまりの紙 */
export function SettingsGroup({
    title,
    description,
    className,
    children,
}: {
    title: string
    description?: ReactNode
    className?: string
    children: ReactNode
}) {
    const id = useId()
    return (
        <section aria-labelledby={id} className={cn('mt-7 first:mt-0', className)}>
            <h3 id={id} className="px-1 text-[13px] font-medium text-ink-muted">
                {title}
            </h3>
            <div className="mt-2 divide-y divide-line rounded-card border border-line bg-paper-raised">
                {children}
            </div>
            {description && (
                <p className="mt-2 px-1 text-phrase text-[13px] leading-relaxed text-ink-muted">
                    {description}
                </p>
            )}
        </section>
    )
}

/** 1行。左に名前と説明、右に操作 */
export function SettingsRow({
    label,
    description,
    children,
    className,
}: {
    label: ReactNode
    description?: ReactNode
    children?: ReactNode
    className?: string
}) {
    return (
        <div className={cn('flex min-h-16 items-center gap-4 px-4 py-3 lg:px-5', className)}>
            <div className="min-w-0 flex-1">
                <div className="break-words text-[15px] leading-snug">{label}</div>
                {description && (
                    <div className="mt-0.5 break-words text-[13px] leading-relaxed text-ink-muted">
                        {description}
                    </div>
                )}
            </div>
            {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
        </div>
    )
}
