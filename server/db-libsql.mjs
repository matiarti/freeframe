// Remote LibSQL (Turso) — shared persistence for Vercel serverless.
import { createClient } from '@libsql/client'
import crypto from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { stableUserId } from './userId.mjs'
import { MAX_PROJECTS_PER_USER } from './db-core.mjs'
import { CRM_SCHEMA, buildCrmSnapshot, LEAD_STAGES } from './crm.mjs'
import { SHARE_MIGRATION } from './share.mjs'

const gz = (obj) => gzipSync(Buffer.from(JSON.stringify(obj ?? null)))
const ungz = (buf) => {
  if (!buf) return null
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf)
  if (!b.length) return null
  return JSON.parse(gunzipSync(b).toString('utf8'))
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')
const now = () => Date.now()

const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, provider TEXT NOT NULL, provider_id TEXT NOT NULL,
  email TEXT, name TEXT, avatar TEXT, created_at INTEGER NOT NULL, last_login INTEGER NOT NULL,
  UNIQUE (provider, provider_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  canvas BLOB, meta BLOB, chat BLOB
);
CREATE TABLE IF NOT EXISTS user_keys (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, enc BLOB NOT NULL, last4 TEXT NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS user_foundation (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  foundation BLOB, brand BLOB, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_user ON projects (user_id, updated_at DESC);
${CRM_SCHEMA}
`

async function migrate(client) {
  for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) {
    await client.execute(stmt)
  }
  for (const stmt of SHARE_MIGRATION.split(';').map((s) => s.trim()).filter(Boolean)) {
    try { await client.execute(stmt) } catch { /* already migrated */ }
  }
}

function rowsOf(result) {
  return result.rows ?? []
}

export async function openTursoDb(url, authToken) {
  const client = createClient({ url, authToken: authToken || undefined })
  await migrate(client)

  const purge = async () => {
    await client.execute({ sql: 'DELETE FROM sessions WHERE expires_at <= ?', args: [now()] })
  }

  return {
    raw: null,
    driver: 'libsql',
    close: () => client.close(),

    async upsertUser({ provider, providerId, email, name, avatar }) {
      const t = now()
      const pid = String(providerId)
      const found = rowsOf(await client.execute({
        sql: 'SELECT * FROM users WHERE provider = ? AND provider_id = ?',
        args: [provider, pid],
      }))[0]
      if (found) {
        await client.execute({
          sql: 'UPDATE users SET email = ?, name = ?, avatar = ?, last_login = ? WHERE id = ?',
          args: [email ?? null, name ?? null, avatar ?? null, t, found.id],
        })
        return rowsOf(await client.execute({ sql: 'SELECT id, provider, email, name, avatar FROM users WHERE id = ?', args: [found.id] }))[0]
      }
      const id = stableUserId(provider, pid)
      await client.execute({
        sql: 'INSERT INTO users (id, provider, provider_id, email, name, avatar, created_at, last_login) VALUES (?,?,?,?,?,?,?,?)',
        args: [id, provider, pid, email ?? null, name ?? null, avatar ?? null, t, t],
      })
      return rowsOf(await client.execute({ sql: 'SELECT id, provider, email, name, avatar FROM users WHERE id = ?', args: [id] }))[0]
    },

    async createSession(userId, ttlMs = 30 * 24 * 3600 * 1000) {
      await purge()
      const token = crypto.randomBytes(32).toString('base64url')
      await client.execute({
        sql: 'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)',
        args: [sha(token), userId, now(), now() + ttlMs],
      })
      return token
    },

    async userForToken(token) {
      if (!token) return null
      return rowsOf(await client.execute({
        sql: 'SELECT u.id, u.provider, u.email, u.name, u.avatar FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
        args: [sha(token), now()],
      }))[0] ?? null
    },

    async deleteSession(token) {
      if (!token) return
      await client.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [sha(token)] })
    },

    async listProjects(userId) {
      return rowsOf(await client.execute({
        sql: 'SELECT id, name, rev, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC',
        args: [userId],
      }))
    },

    async createProject(userId, name) {
      const count = Number(rowsOf(await client.execute({ sql: 'SELECT COUNT(*) AS n FROM projects WHERE user_id = ?', args: [userId] }))[0]?.n ?? 0)
      if (count >= MAX_PROJECTS_PER_USER) return null
      const id = crypto.randomUUID()
      const t = now()
      const n = String(name || 'Untitled').slice(0, 80)
      await client.execute({
        sql: 'INSERT INTO projects (id, user_id, name, rev, created_at, updated_at) VALUES (?,?,?,0,?,?)',
        args: [id, userId, n, t, t],
      })
      return { id, name: n, rev: 0 }
    },

    async getProject(id, userId) {
      const r = rowsOf(await client.execute({
        sql: 'SELECT * FROM projects WHERE id = ? AND user_id = ?',
        args: [id, userId],
      }))[0]
      if (!r) return null
      return { id: r.id, name: r.name, rev: r.rev, updatedAt: r.updated_at, canvas: ungz(r.canvas), meta: ungz(r.meta), chat: ungz(r.chat) }
    },

    async saveProject(id, userId, { name, canvas, meta, baseRev }) {
      const cur = rowsOf(await client.execute({
        sql: 'SELECT * FROM projects WHERE id = ? AND user_id = ?',
        args: [id, userId],
      }))[0]
      if (!cur) return { status: 404 }
      const r = await client.execute({
        sql: 'UPDATE projects SET name = ?, canvas = ?, meta = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND user_id = ? AND rev = ?',
        args: [String(name ?? cur.name).slice(0, 80), gz(canvas), gz(meta), now(), id, userId, baseRev],
      })
      return r.rowsAffected ? { status: 200, rev: baseRev + 1 } : { status: 409, rev: cur.rev }
    },

    async renameProject(id, userId, name) {
      const r = await client.execute({
        sql: 'UPDATE projects SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        args: [String(name).slice(0, 80) || 'Untitled', now(), id, userId],
      })
      return r.rowsAffected > 0
    },

    async ownsProject(id, userId) {
      return !!(rowsOf(await client.execute({ sql: 'SELECT 1 AS ok FROM projects WHERE id = ? AND user_id = ?', args: [id, userId] }))[0])
    },

    async getChat(id, userId) {
      const r = rowsOf(await client.execute({ sql: 'SELECT chat FROM projects WHERE id = ? AND user_id = ?', args: [id, userId] }))[0]
      return ungz(r?.chat)
    },

    async saveChat(id, userId, chat) {
      const r = await client.execute({
        sql: 'UPDATE projects SET chat = ? WHERE id = ? AND user_id = ?',
        args: [chat ? gz(chat) : null, id, userId],
      })
      return r.rowsAffected > 0
    },

    async deleteProject(id, userId) {
      const r = await client.execute({ sql: 'DELETE FROM projects WHERE id = ? AND user_id = ?', args: [id, userId] })
      return r.rowsAffected > 0
    },

    async getProjectShare(id) {
      const r = rowsOf(await client.execute({ sql: 'SELECT user_id, share_token FROM projects WHERE id = ?', args: [id] }))[0]
      return r ? { user_id: r.user_id, share_token: r.share_token } : null
    },

    async getProjectByShareToken(token) {
      const r = rowsOf(await client.execute({
        sql: 'SELECT id, user_id, name, rev, updated_at, canvas, meta FROM projects WHERE share_token = ?',
        args: [token],
      }))[0]
      if (!r) return null
      return {
        id: r.id,
        ownerId: r.user_id,
        name: r.name,
        rev: r.rev,
        updatedAt: r.updated_at,
        canvas: ungz(r.canvas),
        meta: ungz(r.meta),
      }
    },

    async setProjectShare(id, userId, token) {
      const r = await client.execute({
        sql: 'UPDATE projects SET share_token = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        args: [token, now(), id, userId],
      })
      return r.rowsAffected > 0
    },

    async saveProjectAsCollaborator(id, { name, canvas, meta, baseRev }) {
      const cur = rowsOf(await client.execute({ sql: 'SELECT * FROM projects WHERE id = ?', args: [id] }))[0]
      if (!cur) return { status: 404 }
      const r = await client.execute({
        sql: 'UPDATE projects SET name = ?, canvas = ?, meta = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND rev = ?',
        args: [String(name ?? cur.name).slice(0, 80), gz(canvas), gz(meta), now(), id, baseRev],
      })
      return r.rowsAffected ? { status: 200, rev: baseRev + 1 } : { status: 409, rev: cur.rev }
    },

    async setUserKey(userId, enc, last4) {
      await client.execute({
        sql: `INSERT INTO user_keys (user_id, enc, last4, updated_at) VALUES (?,?,?,?)
              ON CONFLICT(user_id) DO UPDATE SET enc = excluded.enc, last4 = excluded.last4, updated_at = excluded.updated_at`,
        args: [userId, enc, last4, now()],
      })
    },

    async getUserKey(userId) {
      const r = rowsOf(await client.execute({ sql: 'SELECT enc, last4 FROM user_keys WHERE user_id = ?', args: [userId] }))[0]
      return r ? { enc: r.enc, last4: r.last4 } : null
    },

    async deleteUserKey(userId) {
      const r = await client.execute({ sql: 'DELETE FROM user_keys WHERE user_id = ?', args: [userId] })
      return r.rowsAffected > 0
    },

    async getUserFoundation(userId) {
      const r = rowsOf(await client.execute({ sql: 'SELECT foundation, brand, updated_at FROM user_foundation WHERE user_id = ?', args: [userId] }))[0]
      if (!r) return null
      return { foundation: ungz(r.foundation), brand: ungz(r.brand), updatedAt: r.updated_at }
    },

    async setUserFoundation(userId, { foundation, brand }) {
      await client.execute({
        sql: `INSERT INTO user_foundation (user_id, foundation, brand, updated_at) VALUES (?,?,?,?)
              ON CONFLICT(user_id) DO UPDATE SET foundation = excluded.foundation, brand = excluded.brand, updated_at = excluded.updated_at`,
        args: [userId, gz(foundation ?? null), gz(brand ?? null), now()],
      })
    },

    async getCrmDashboard() {
      return buildCrmSnapshot({
        get: async (sql, ...args) => rowsOf(await client.execute({ sql, args }))[0],
        all: async (sql, ...args) => rowsOf(await client.execute({ sql, args })),
      })
    },

    async createLead({ email, name, company, stage, notes }) {
      const st = LEAD_STAGES.includes(stage) ? stage : 'lead'
      const id = crypto.randomUUID()
      const t = now()
      const em = String(email || '').trim().toLowerCase()
      if (!em || !em.includes('@')) return null
      await client.execute({
        sql: 'INSERT INTO crm_leads (id, email, name, company, stage, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
        args: [id, em, name ? String(name).slice(0, 120) : null, company ? String(company).slice(0, 120) : null, st, notes ? String(notes).slice(0, 4000) : null, t, t],
      })
      return rowsOf(await client.execute({ sql: 'SELECT id, email, name, company, stage, notes, created_at, updated_at FROM crm_leads WHERE id = ?', args: [id] }))[0]
    },

    async updateLead(id, { email, name, company, stage, notes }) {
      const cur = rowsOf(await client.execute({ sql: 'SELECT id, email, name, company, stage, notes, created_at, updated_at FROM crm_leads WHERE id = ?', args: [id] }))[0]
      if (!cur) return null
      const st = stage && LEAD_STAGES.includes(stage) ? stage : cur.stage
      const em = email != null ? String(email).trim().toLowerCase() : cur.email
      if (!em || !em.includes('@')) return null
      const t = now()
      await client.execute({
        sql: 'UPDATE crm_leads SET email = ?, name = ?, company = ?, stage = ?, notes = ?, updated_at = ? WHERE id = ?',
        args: [
          em,
          name != null ? (String(name).slice(0, 120) || null) : cur.name,
          company != null ? (String(company).slice(0, 120) || null) : cur.company,
          st,
          notes != null ? (String(notes).slice(0, 4000) || null) : cur.notes,
          t,
          id,
        ],
      })
      return rowsOf(await client.execute({ sql: 'SELECT id, email, name, company, stage, notes, created_at, updated_at FROM crm_leads WHERE id = ?', args: [id] }))[0]
    },

    async deleteLead(id) {
      const r = await client.execute({ sql: 'DELETE FROM crm_leads WHERE id = ?', args: [id] })
      return r.rowsAffected > 0
    },
  }
}
