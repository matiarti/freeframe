import { Card, type CardProps } from '@fluxui-dev/react'

/** App shell panels — solid Flux card, 21st-style borders. */
export function ShellCard({ className = '', ...props }: CardProps) {
  return (
    <Card
      size="sm"
      variant="outline"
      highlight
      body="flush"
      className={[
        'pf-shell-card overflow-hidden rounded-2xl border-zinc-800! bg-zinc-950! text-zinc-100 shadow-none',
        className,
      ].join(' ').trim()}
      {...props}
    />
  )
}