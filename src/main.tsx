import { createRoot } from 'react-dom/client'
import { FluxProvider, Skeleton, Text } from '@fluxui-dev/react'
import 'tldraw/tldraw.css'
import './index.css'
import { useEffect, useState } from 'react'
import { LoginScreen, useMe } from './Auth'
import { CrmDashboard } from './Crm'
import { Workspace } from './Workspace'

function useAppRoute() {
  const [hash, setHash] = useState(() => location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

function shareTokenFromHash(hash: string) {
  const m = /^#\/s\/([A-Za-z0-9_-]+)$/.exec(hash)
  return m?.[1] || ''
}

function Root() {
  const { user, setUser, crmAdmin } = useMe()
  const route = useAppRoute()
  if (user === undefined) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 p-6 bg-zinc-100 dark:bg-zinc-950">
        <Skeleton className="h-8 w-48" />
        <Text variant="subtle">Checking your session…</Text>
      </div>
    )
  }
  if (!user) return <LoginScreen />
  if (route === '#/crm') return <CrmDashboard user={user} crmAdmin={crmAdmin} onSignOut={() => setUser(null)} />
  const joinShare = shareTokenFromHash(route)
  return (
    <Workspace
      key={`${user.id}:${joinShare || 'home'}`}
      user={user}
      crmAdmin={crmAdmin}
      joinShareToken={joinShare || undefined}
      onSignOut={() => setUser(null)}
    />
  )
}

createRoot(document.getElementById('root')!).render(<FluxProvider><Root /></FluxProvider>)
