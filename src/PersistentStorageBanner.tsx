import { useEffect, useState } from 'react'
import { Callout } from '@fluxui-dev/react'

type Health = { persistentDb?: boolean; storageWarning?: string }

/** Shown on production when the API reports ephemeral /tmp storage (no Turso). */
export function PersistentStorageBanner() {
  const [warning, setWarning] = useState<string | null>(null)

  useEffect(() => {
    if (!import.meta.env.PROD) return
    let gone = false
    fetch('/api/health')
      .then((r) => r.json())
      .then((h: Health) => {
        if (gone) return
        if (h.storageWarning) setWarning(h.storageWarning)
        else if (h.persistentDb === false) {
          setWarning('Project storage is not persistent on this server. Configure Turso (TURSO_DATABASE_URL) on Vercel and redeploy.')
        }
      })
      .catch(() => {})
    return () => { gone = true }
  }, [])

  if (!warning) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[9999] flex justify-center p-2">
      <Callout
        className="pointer-events-auto max-w-2xl shadow-lg"
        variant="danger"
        heading="Projects may disappear on refresh"
        text={warning}
      />
    </div>
  )
}