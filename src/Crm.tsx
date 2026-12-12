import { useCallback, useEffect, useMemo, useState } from 'react'
import { Avatar, Badge, Button, Callout, Heading, Input, Modal, Select, Skeleton, Text, Textarea } from '@fluxui-dev/react'
import { api } from './api'
import { APP_NAME } from './appMeta'
import { AccountMenu, type User } from './Auth'
import { ShellCard } from './shellCard'

type Dashboard = {
  generatedAt: number
  kpis: {
    totalUsers: number
    newUsers7d: number
    newUsers30d: number
    wau: number
    mau: number
    totalProjects: number
    usersWithProjects: number
    usersWithKey: number
    usersWithFoundation: number
    activation: { signedUp: number; withProject: number; withApiKey: number; withFoundation: number }
  }
  byProvider: { provider: string; n: number }[]
  signupsByDay: { day: string; n: number }[]
  accounts: {
    id: string
    email: string | null
    name: string | null
    provider: string
    createdAt: number
    lastLogin: number
    projectCount: number
    lastProjectAt: number | null
    hasKey: boolean
    hasFoundation: boolean
  }[]
  leads: Lead[]
}

type Lead = {
  id: string
  email: string
  name: string | null
  company: string | null
  stage: string
  notes: string | null
  createdAt: number
  updatedAt: number
}

const STAGES = ['lead', 'contacted', 'trial', 'active', 'churned', 'lost'] as const

function pct(part: number, total: number) {
  if (!total) return '—'
  return `${Math.round((part / total) * 100)}%`
}

function fmtWhen(ts: number) {
  if (!ts) return '—'
  const d = new Date(ts)
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function Kpi({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <ShellCard className="flex min-w-[9rem] flex-1 flex-col gap-1 p-4">
      <Text variant="subtle" className="text-xs uppercase tracking-wide">{label}</Text>
      <Heading size="lg">{value}</Heading>
      {hint && <Text variant="subtle" className="text-xs">{hint}</Text>}
    </ShellCard>
  )
}

function Sparkline({ points }: { points: { day: string; n: number }[] }) {
  const max = Math.max(1, ...points.map((p) => p.n))
  if (!points.length) return <Text variant="subtle">No signups in the last 30 days yet.</Text>
  return (
    <div className="flex h-16 items-end gap-0.5" aria-hidden>
      {points.map((p) => (
        <div
          key={p.day}
          title={`${p.day}: ${p.n}`}
          className="min-w-[3px] flex-1 rounded-sm bg-violet-500/80 dark:bg-violet-400/80"
          style={{ height: `${Math.max(8, (p.n / max) * 100)}%` }}
        />
      ))}
    </div>
  )
}

export function CrmDashboard({ user, crmAdmin, onSignOut }: { user: User; crmAdmin: boolean; onSignOut: () => void }) {
  const [data, setData] = useState<Dashboard | null>(null)
  const [err, setErr] = useState('')
  const [leadOpen, setLeadOpen] = useState(false)
  const [leadForm, setLeadForm] = useState({ email: '', name: '', company: '', stage: 'lead', notes: '' })
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    setErr('')
    return api<Dashboard>('/api/crm/dashboard').then(setData, (e) => { setData(null); setErr(e.message) })
  }, [])

  useEffect(() => { void load() }, [load])

  const funnel = useMemo(() => {
    if (!data) return []
    const a = data.kpis.activation
    const base = a.signedUp || 1
    return [
      { label: 'Signed up', n: a.signedUp, rate: '100%' },
      { label: 'Created a project', n: a.withProject, rate: pct(a.withProject, base) },
      { label: 'Added API key', n: a.withApiKey, rate: pct(a.withApiKey, base) },
      { label: 'Set Foundation', n: a.withFoundation, rate: pct(a.withFoundation, base) },
    ]
  }, [data])

  const addLead = async () => {
    setSaving(true)
    try {
      await api('/api/crm/leads', { method: 'POST', body: leadForm })
      setLeadOpen(false)
      setLeadForm({ email: '', name: '', company: '', stage: 'lead', notes: '' })
      await load()
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  const patchLead = async (id: string, stage: string) => {
    try {
      await api(`/api/crm/leads/${id}`, { method: 'PATCH', body: { stage } })
      await load()
    } catch (e: any) {
      setErr(e.message)
    }
  }

  return (
    <div className="fixed inset-0 overflow-auto bg-zinc-100 dark:bg-zinc-950">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-zinc-200/80 bg-zinc-100/90 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="flex flex-col gap-0.5">
          <Heading size="lg">{APP_NAME} · Metrics</Heading>
          <Text variant="subtle" className="text-sm">Early-stage product CRM — users, activation, and pipeline.</Text>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => { location.hash = '' }}>Back to canvas</Button>
          <Button size="sm" variant="ghost" onClick={() => void load()}>Refresh</Button>
          <AccountMenu user={user} onSignOut={onSignOut} onApiKey={() => { location.hash = '' }} crmAdmin={crmAdmin} />
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 p-4 pb-16">
        {!crmAdmin && (
          <Callout variant="warning" heading="CRM access" text="Your account is not listed in CRM_ADMIN_EMAILS. Metrics are hidden on the server." />
        )}
        {err && <Callout variant="danger" text={err} />}
        {!data && !err && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}
          </div>
        )}

        {data && (
          <>
            <section className="flex flex-wrap gap-3">
              <Kpi label="Users" value={data.kpis.totalUsers} hint={`+${data.kpis.newUsers7d} last 7d · +${data.kpis.newUsers30d} last 30d`} />
              <Kpi label="WAU / MAU" value={`${data.kpis.wau} / ${data.kpis.mau}`} hint="By last login" />
              <Kpi label="Projects" value={data.kpis.totalProjects} hint={`${data.kpis.usersWithProjects} users with ≥1`} />
              <Kpi label="Chat ready" value={data.kpis.usersWithKey} hint="Users with their own API key" />
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <ShellCard className="flex flex-col gap-4 p-4">
                <Heading size="base">Activation funnel</Heading>
                <ul className="flex flex-col gap-2">
                  {funnel.map((step) => (
                    <li key={step.label} className="flex items-center justify-between gap-2 text-sm">
                      <span>{step.label}</span>
                      <span className="tabular-nums text-zinc-600 dark:text-zinc-400">{step.n} <span className="text-zinc-400">({step.rate})</span></span>
                    </li>
                  ))}
                </ul>
              </ShellCard>
              <ShellCard className="flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between">
                  <Heading size="base">Signups (30d)</Heading>
                  <Text variant="subtle" className="text-xs">{data.byProvider.map((p) => `${p.provider}: ${p.n}`).join(' · ') || '—'}</Text>
                </div>
                <Sparkline points={data.signupsByDay} />
              </ShellCard>
            </div>

            <ShellCard className="overflow-hidden p-0">
              <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-800">
                <Heading size="base">Signed-in accounts</Heading>
                <Text variant="subtle" className="text-xs">Updated {fmtWhen(data.generatedAt)}</Text>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/50">
                    <tr>
                      <th className="px-4 py-2 font-medium">User</th>
                      <th className="px-4 py-2 font-medium">Projects</th>
                      <th className="px-4 py-2 font-medium">Signals</th>
                      <th className="px-4 py-2 font-medium">Last active</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.accounts.map((a) => (
                      <tr key={a.id} className="border-t border-zinc-100 dark:border-zinc-800/80">
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-2">
                            <Avatar name={a.name || a.email || '?'} size="xs" circle color="auto" />
                            <div className="min-w-0">
                              <div className="truncate font-medium">{a.name || '—'}</div>
                              <div className="truncate text-xs text-zinc-500">{a.email || a.provider}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2 tabular-nums">{a.projectCount}</td>
                        <td className="px-4 py-2">
                          <div className="flex flex-wrap gap-1">
                            {a.hasKey && <Badge size="sm">API key</Badge>}
                            {a.hasFoundation && <Badge size="sm">Foundation</Badge>}
                            {!a.hasKey && !a.hasFoundation && <Text variant="subtle" className="text-xs">—</Text>}
                          </div>
                        </td>
                        <td className="px-4 py-2 text-xs text-zinc-600 dark:text-zinc-400">{fmtWhen(a.lastLogin)}</td>
                      </tr>
                    ))}
                    {!data.accounts.length && (
                      <tr><td colSpan={4} className="px-4 py-6 text-center text-zinc-500">No users yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </ShellCard>

            <ShellCard className="overflow-hidden p-0">
              <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-800">
                <Heading size="base">Pipeline leads</Heading>
                <Button size="sm" variant="primary" onClick={() => setLeadOpen(true)}>Add lead</Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900/50">
                    <tr>
                      <th className="px-4 py-2 font-medium">Contact</th>
                      <th className="px-4 py-2 font-medium">Stage</th>
                      <th className="px-4 py-2 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.leads.map((l) => (
                      <tr key={l.id} className="border-t border-zinc-100 dark:border-zinc-800/80">
                        <td className="px-4 py-2">
                          <div className="font-medium">{l.name || l.email}</div>
                          <div className="text-xs text-zinc-500">{l.company ? `${l.company} · ` : ''}{l.email}</div>
                        </td>
                        <td className="px-4 py-2">
                          <Select size="sm" value={l.stage} onValueChange={(v) => void patchLead(l.id, v)} className="max-w-[10rem]" aria-label="Stage">
                            {STAGES.map((s) => <Select.Option key={s} value={s}>{s}</Select.Option>)}
                          </Select>
                        </td>
                        <td className="max-w-xs truncate px-4 py-2 text-xs text-zinc-600 dark:text-zinc-400">{l.notes || '—'}</td>
                      </tr>
                    ))}
                    {!data.leads.length && (
                      <tr><td colSpan={3} className="px-4 py-6 text-center text-zinc-500">Track waitlist and design-partner contacts here.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </ShellCard>
          </>
        )}
      </main>

      <Modal open={leadOpen} onOpenChange={setLeadOpen}>
        <div className="flex w-[26rem] max-w-full flex-col gap-3">
          <Heading size="base">Add lead</Heading>
          <Input label="Email" value={leadForm.email} onChange={(e: any) => setLeadForm((f) => ({ ...f, email: e.target.value }))} />
          <Input label="Name" value={leadForm.name} onChange={(e: any) => setLeadForm((f) => ({ ...f, name: e.target.value }))} />
          <Input label="Company" value={leadForm.company} onChange={(e: any) => setLeadForm((f) => ({ ...f, company: e.target.value }))} />
          <Select label="Stage" value={leadForm.stage} onValueChange={(v) => setLeadForm((f) => ({ ...f, stage: v }))}>
            {STAGES.map((s) => <Select.Option key={s} value={s}>{s}</Select.Option>)}
          </Select>
          <Textarea label="Notes" value={leadForm.notes} onChange={(e: any) => setLeadForm((f) => ({ ...f, notes: e.target.value }))} rows={3} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setLeadOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={saving} disabled={!leadForm.email.trim()} onClick={() => void addLead()}>Save</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}