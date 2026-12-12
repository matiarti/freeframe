import { emailAllowed } from './auth.mjs'

export const LEAD_STAGES = ['lead', 'contacted', 'trial', 'active', 'churned', 'lost']

export const CRM_SCHEMA = `
CREATE TABLE IF NOT EXISTS crm_leads (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT,
  company TEXT,
  stage TEXT NOT NULL DEFAULT 'lead',
  notes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS crm_leads_stage ON crm_leads (stage, updated_at DESC);
`

/** Who may open /api/crm/* and the in-app metrics dashboard. */
export function isCrmAdmin(user, { mock = false } = {}) {
  if (!user?.email) return false
  const crm = String(process.env.CRM_ADMIN_EMAILS || '').trim()
  const profile = { email: user.email, emailVerified: true }
  if (crm === '*') return true
  if (crm) return emailAllowed(profile, crm)
  if (mock) return true
  const allowed = String(process.env.ALLOWED_EMAILS || '').trim()
  if (allowed) return emailAllowed(profile, allowed)
  return false
}

const MS_DAY = 86_400_000

export async function buildCrmSnapshot({ all, get }) {
  const t = Date.now()
  const since7 = t - 7 * MS_DAY
  const since30 = t - 30 * MS_DAY

  const kpis = {
    totalUsers: (await get('SELECT COUNT(*) AS n FROM users')).n,
    newUsers7d: (await get('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', since7)).n,
    newUsers30d: (await get('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', since30)).n,
    wau: (await get('SELECT COUNT(*) AS n FROM users WHERE last_login >= ?', since7)).n,
    mau: (await get('SELECT COUNT(*) AS n FROM users WHERE last_login >= ?', since30)).n,
    totalProjects: (await get('SELECT COUNT(*) AS n FROM projects')).n,
    usersWithProjects: (await get('SELECT COUNT(DISTINCT user_id) AS n FROM projects')).n,
    usersWithKey: (await get('SELECT COUNT(*) AS n FROM user_keys')).n,
    usersWithFoundation: (await get('SELECT COUNT(*) AS n FROM user_foundation WHERE foundation IS NOT NULL OR brand IS NOT NULL')).n,
  }

  kpis.activation = {
    signedUp: kpis.totalUsers,
    withProject: kpis.usersWithProjects,
    withApiKey: kpis.usersWithKey,
    withFoundation: kpis.usersWithFoundation,
  }

  const byProvider = await all('SELECT provider, COUNT(*) AS n FROM users GROUP BY provider ORDER BY n DESC')
  const signupsByDay = await all(
    `SELECT date(created_at / 1000, 'unixepoch') AS day, COUNT(*) AS n
     FROM users WHERE created_at >= ? GROUP BY day ORDER BY day`,
    since30,
  )

  const accounts = (await all(`
    SELECT
      u.id, u.email, u.name, u.provider, u.created_at, u.last_login,
      (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id) AS project_count,
      (SELECT MAX(updated_at) FROM projects p WHERE p.user_id = u.id) AS last_project_at,
      EXISTS (SELECT 1 FROM user_keys k WHERE k.user_id = u.id) AS has_key,
      EXISTS (
        SELECT 1 FROM user_foundation f
        WHERE f.user_id = u.id AND (f.foundation IS NOT NULL OR f.brand IS NOT NULL)
      ) AS has_foundation
    FROM users u
    ORDER BY u.last_login DESC
  `)).map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    provider: r.provider,
    createdAt: r.created_at,
    lastLogin: r.last_login,
    projectCount: r.project_count,
    lastProjectAt: r.last_project_at || null,
    hasKey: !!r.has_key,
    hasFoundation: !!r.has_foundation,
  }))

  const leads = (await all('SELECT id, email, name, company, stage, notes, created_at, updated_at FROM crm_leads ORDER BY updated_at DESC'))
    .map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      company: r.company,
      stage: r.stage,
      notes: r.notes,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }))

  return { generatedAt: t, kpis, byProvider, signupsByDay, accounts, leads }
}

export function mapLeadRow(r) {
  if (!r) return null
  return {
    id: r.id,
    email: r.email,
    name: r.name,
    company: r.company,
    stage: r.stage,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}