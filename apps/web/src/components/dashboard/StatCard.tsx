interface StatCardProps {
  label: string
  value: number
  cardClass: string
}

export function StatCard({ label, value, cardClass }: StatCardProps) {
  return (
    <div className={`rounded-card border border-line p-4 lg:p-5 ${cardClass}`}>
      <div className="mb-1.5 text-[13px] text-ink-muted">{label}</div>
      <div className="text-[2rem] leading-none tabular-nums text-ink">{value}</div>
    </div>
  )
}
