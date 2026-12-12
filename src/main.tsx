import { createRoot } from 'react-dom/client'
import { FluxProvider, Skeleton, Text } from '@fluxui-dev/react'
import 'tldraw/tldraw.css'
import './index.css'
import { LoginScreen, useMe } from './Auth'
import { Workspace } from './Workspace'

function Root() {
  const { user, setUser } = useMe()
  if (user === undefined) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 p-6 bg-zinc-100 dark:bg-zinc-950">
        <Skeleton className="h-8 w-48" />
        <Text variant="subtle">Checking your session…</Text>
      </div>
    )
  }
  if (!user) return <LoginScreen />
  return <Workspace key={user.id} user={user} onSignOut={() => setUser(null)} />
}

createRoot(document.getElementById('root')!).render(<FluxProvider><Root /></FluxProvider>)
