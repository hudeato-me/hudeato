import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react'
import { cn } from '~/lib/cn'

interface FieldProps {
  label: string
  /** ラベルを画面に出さない（読み上げには残す） */
  hideLabel?: boolean
  hint?: ReactNode
  /** 何が起きたか・どう直すかを書く */
  error?: ReactNode
}

const CONTROL =
  'w-full rounded-control border border-line-strong bg-paper-raised text-base text-ink outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-ink-muted/80 focus:border-accent focus:ring-2 focus:ring-accent/40 focus-visible:outline-none disabled:opacity-50 aria-invalid:border-danger aria-invalid:focus:ring-danger/30 lg:text-sm'

function useFieldIds(id: string | undefined, hint: ReactNode, error: ReactNode) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const hintId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  return { fieldId, hintId, errorId, describedBy: cn(errorId, hintId) || undefined }
}

function FieldFrame({
  fieldId,
  hintId,
  errorId,
  label,
  hideLabel,
  hint,
  error,
  className,
  children,
}: FieldProps & {
  fieldId: string
  hintId?: string
  errorId?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label
        htmlFor={fieldId}
        className={hideLabel ? 'sr-only' : 'px-1 text-[13px] text-ink-muted'}
      >
        {label}
      </label>
      {children}
      {error && (
        <p id={errorId} role="alert" className="px-1 text-[13px] leading-relaxed text-danger">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="px-1 text-[13px] leading-relaxed text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  )
}

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement>, FieldProps {
  /** 入力欄の内側、左端に置く飾り（検索の虫眼鏡など） */
  leading?: ReactNode
  /** 入力欄の内側、右端に置くもの（消去ボタンや Kbd など） */
  trailing?: ReactNode
  /** 入力欄そのものに足すクラス。className は外枠に付く */
  inputClassName?: string
  ref?: Ref<HTMLInputElement>
}

export function TextField({
  id,
  label,
  hideLabel,
  hint,
  error,
  leading,
  trailing,
  className,
  inputClassName,
  type = 'text',
  ref,
  ...props
}: TextFieldProps) {
  const { fieldId, hintId, errorId, describedBy } = useFieldIds(id, hint, error)

  return (
    <FieldFrame {...{ fieldId, hintId, errorId, label, hideLabel, hint, error, className }}>
      <div className="relative flex items-center">
        {leading && (
          <span aria-hidden="true" className="pointer-events-none absolute left-3.5 text-ink-muted">
            {leading}
          </span>
        )}
        <input
          ref={ref}
          id={fieldId}
          type={type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            CONTROL,
            'h-12 px-3.5',
            leading ? 'pl-10' : undefined,
            trailing ? 'pr-12' : undefined,
            inputClassName,
          )}
          {...props}
        />
        {trailing && <span className="absolute right-1.5 flex items-center">{trailing}</span>}
      </div>
    </FieldFrame>
  )
}

export interface TextAreaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement>,
    FieldProps {
  inputClassName?: string
  ref?: Ref<HTMLTextAreaElement>
}

export function TextArea({
  id,
  label,
  hideLabel,
  hint,
  error,
  className,
  inputClassName,
  rows = 3,
  ref,
  ...props
}: TextAreaProps) {
  const { fieldId, hintId, errorId, describedBy } = useFieldIds(id, hint, error)

  return (
    <FieldFrame {...{ fieldId, hintId, errorId, label, hideLabel, hint, error, className }}>
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        // field-sizing が使える環境では、入力に合わせて高さが伸びる
        className={cn(CONTROL, 'px-3.5 py-3 leading-relaxed [field-sizing:content]', inputClassName)}
        {...props}
      />
    </FieldFrame>
  )
}
