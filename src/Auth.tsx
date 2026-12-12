import { useCallback, useEffect, useState } from 'react'
import { Avatar, Button, Callout, Card, Dropdown, Heading, Skeleton, Text } from '@fluxui-dev/react'
import { api, SIGNED_OUT } from './api'
import { APP_NAME } from './appMeta'
import { ShellCard } from './shellCard'

export type User = { id: string; name: string; email: string | null; avatar: string | null; provider: string }
type Provider = { id: string; label: string }
type Callback = { id: string; label: string; env: string[]; redirectUri: string }

const ERRORS: Record<string, string> = {
  state: 'That sign-in link expired or was not started here. Please try again.',
  denied: 'Sign-in was cancelled.',
  token: 'The provider did not accept the sign-in. Check the client ID, secret and callback URL.',
  profile: 'Could not read your profile from the provider.',
  not_allowed: 'This account is not on the allowed list (ALLOWED_EMAILS).',
  failed: 'Sign-in failed. Please try again.',
}

/** undefined = still loading, null = signed out. */
export function useMe() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [crmAdmin, setCrmAdmin] = useState(false)
  const load = useCallback(() => api<{ user: User; crmAdmin?: boolean }>('/api/me').then((r) => {
    setUser(r?.user?.id ? r.user : null)
    setCrmAdmin(!!r?.crmAdmin)
  }, () => { setUser(null); setCrmAdmin(false) }), [])
  useEffect(() => {
    load()
    const stuck = window.setTimeout(() => setUser((u) => (u === undefined ? null : u)), 14_000)
    const out = () => setUser(null)
    window.addEventListener(SIGNED_OUT, out)
    return () => { window.clearTimeout(stuck); window.removeEventListener(SIGNED_OUT, out) }
  }, [load])
  return { user, setUser, crmAdmin }
}

export function LoginScreen() {
  const [data, setData] = useState<{ providers: Provider[]; callbacks: Callback[] } | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let done = false
    api('/api/auth/providers').then((r) => { done = true; setData(r) }, (e) => { done = true; setErr(e.message) })
    const stuck = window.setTimeout(() => {
      if (done) return
      setErr('Could not reach the API. Run npm run dev (starts Vite and the API on port 8787).')
      setData({ providers: [], callbacks: [] })
    }, 14_000)
    const q = new URLSearchParams(location.search).get('auth_error')
    if (q) { setErr(ERRORS[q] || ERRORS.failed); history.replaceState(null, '', location.pathname) }
    return () => window.clearTimeout(stuck)
  }, [])
  return (
    <div className="fixed inset-0 flex items-center justify-center p-6 bg-zinc-100 dark:bg-zinc-950">
      <ShellCard className="flex w-full max-w-md flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <Heading size="lg">{APP_NAME}</Heading>
          <Text variant="subtle">Sign in to keep your canvases, Foundation, logo and chat history.</Text>
        </div>
        {err && <Callout variant="danger" text={err} />}
        {!data && !err && <Skeleton className="h-10 w-full" />}
        {data?.providers.map((p) => (
          <Button key={p.id} variant="primary" className="w-full" onClick={() => { location.href = `/api/auth/login/${p.id}` }}>
            Continue with {p.label}
          </Button>
        ))}
        {data && data.providers.length === 0 && (
          <Callout
            variant="warning"
            heading="No sign-in provider is configured"
            text={
              <div className="flex flex-col gap-2">
                <span>Create an OAuth app, add these to <code>.env</code> and restart <code>npm run dev</code>:</span>
                {data.callbacks.map((c) => (
                  <div key={c.id} className="text-xs">
                    <b>{c.label}</b>: {c.env.map((e) => <code key={e} className="mr-1">{e}</code>)}<br />
                    callback URL: <code className="break-all">{c.redirectUri}</code>
                  </div>
                ))}
              </div>
            }
          />
        )}
      </ShellCard>
    </div>
  )
}

export function AccountMenu({ user, onSignOut, onApiKey, crmAdmin }: { user: User; onSignOut: () => void; onApiKey: () => void; crmAdmin?: boolean }) {
  return (
    <Dropdown>
      <Dropdown.Trigger>
        <Button size="sm" variant="ghost" square aria-label="Account">
          <Avatar name={user.name} src={user.avatar || undefined} size="xs" circle color="auto" />
        </Button>
      </Dropdown.Trigger>
      <Dropdown.Menu>
        <Dropdown.Heading>{user.name}{user.email ? ` · ${user.email}` : ''}</Dropdown.Heading>
        <Dropdown.Separator />
        {crmAdmin && <Dropdown.Item onClick={() => { location.hash = '#/crm' }}>Metrics & CRM</Dropdown.Item>}
        <Dropdown.Item onClick={onApiKey}>API key…</Dropdown.Item>
        <Dropdown.Item onClick={onSignOut}>Sign out</Dropdown.Item>
      </Dropdown.Menu>
    </Dropdown>
  )
}
