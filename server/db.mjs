// Storage: SQLite file locally, or Turso (LibSQL) when TURSO_DATABASE_URL is set.
// Project payloads are gzipped JSON blobs: captured pages are big but compress ~10x.
import { DatabaseSync } from 'node:sqlite'
import { gzipSync, gunzipSync } from 'node:zlib'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { stableUserId } from './userId.mjs'
import { MAX_PROJECTS_PER_USER, MAX_PROJECT_BYTES } from './db-core.mjs'
import { openTursoDb } from './db-libsql.mjs'
import { CRM_SCHEMA, buildCrmSnapshot, LEAD_STAGES } from './crm.mjs'
import { SHARE_MIGRATION } from './share.mjs'

export { MAX_PROJECT_BYTES, MAX_PROJECTS_PER_USER }

const gz = (obj) => gzipSync(Buffer.from(JSON.stringify(obj ?? null)))
const ungz = (buf) => (buf ? JSON.parse(gunzipSync(buf).toString('utf8')) : null)
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')
const now = () => Date.now()

function openSqliteDb(file = ':memory:') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode = WAL;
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
    ${CRM_SCHEMA.split(';').map((s) => s.trim()).filter(Boolean).join(';\n    ')};
  `)
  for (const stmt of SHARE_MIGRATION.split(';').map((s) => s.trim()).filter(Boolean)) {
    try { db.exec(stmt) } catch { /* column/index may already exist */ }
  }
  const q = {
    userByProvider: db.prepare('SELECT * FROM users WHERE provider = ? AND provider_id = ?'),
    insertUser: db.prepare('INSERT INTO users (id, provider, provider_id, email, name, avatar, created_at, last_login) VALUES (?,?,?,?,?,?,?,?)'),
    touchUser: db.prepare('UPDATE users SET email = ?, name = ?, avatar = ?, last_login = ? WHERE id = ?'),
    userById: db.prepare('SELECT id, provider, email, name, avatar FROM users WHERE id = ?'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)'),
    sessionUser: db.prepare('SELECT u.id, u.provider, u.email, u.name, u.avatar FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?'),
    delSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    listProjects: db.prepare('SELECT id, name, rev, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC'),
    countProjects: db.prepare('SELECT COUNT(*) AS n FROM projects WHERE user_id = ?'),
    insertProject: db.prepare('INSERT INTO projects (id, user_id, name, rev, created_at, updated_at) VALUES (?,?,?,0,?,?)'),
    getProject: db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?'),
    saveProject: db.prepare('UPDATE projects SET name = ?, canvas = ?, meta = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND user_id = ? AND rev = ?'),
    renameProject: db.prepare('UPDATE projects SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?'),
    saveChat: db.prepare('UPDATE projects SET chat = ? WHERE id = ? AND user_id = ?'),
    owns: db.prepare('SELECT 1 AS ok FROM projects WHERE id = ? AND user_id = ?'),
    getChat: db.prepare('SELECT chat FROM projects WHERE id = ? AND user_id = ?'),
    delProject: db.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?'),
    getShare: db.prepare('SELECT user_id, share_token FROM projects WHERE id = ?'),
    getByShare: db.prepare('SELECT id, user_id, name, rev, updated_at, canvas, meta FROM projects WHERE share_token = ?'),
    setShare: db.prepare('UPDATE projects SET share_token = ?, updated_at = ? WHERE id = ? AND user_id = ?'),
    getById: db.prepare('SELECT * FROM projects WHERE id = ?'),
    saveById: db.prepare('UPDATE projects SET name = ?, canvas = ?, meta = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND rev = ?'),
    setKey: db.prepare('INSERT INTO user_keys (user_id, enc, last4, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET enc = excluded.enc, last4 = excluded.last4, updated_at = excluded.updated_at'),
    getKey: db.prepare('SELECT enc, last4 FROM user_keys WHERE user_id = ?'),
    delKey: db.prepare('DELETE FROM user_keys WHERE user_id = ?'),
    getFoundation: db.prepare('SELECT foundation, brand, updated_at FROM user_foundation WHERE user_id = ?'),
    setFoundation: db.prepare(`
      INSERT INTO user_foundation (user_id, foundation, brand, updated_at) VALUES (?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET foundation = excluded.foundation, brand = excluded.brand, updated_at = excluded.updated_at
    `),
    listLeads: db.prepare('SELECT id, email, name, company, stage, notes, created_at, updated_at FROM crm_leads ORDER BY updated_at DESC'),
    getLead: db.prepare('SELECT id, email, name, company, stage, notes, created_at, updated_at FROM crm_leads WHERE id = ?'),
    insertLead: db.prepare('INSERT INTO crm_leads (id, email, name, company, stage, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)'),
    updateLead: db.prepare('UPDATE crm_leads SET email = ?, name = ?, company = ?, stage = ?, notes = ?, updated_at = ? WHERE id = ?'),
    delLead: db.prepare('DELETE FROM crm_leads WHERE id = ?'),
  }

  return {
    raw: db,
    driver: 'sqlite',
    close: () => db.close(),

    upsertUser({ provider, providerId, email, name, avatar }) {
      const t = now()
      const pid = String(providerId)
      const found = q.userByProvider.get(provider, pid)
      if (found) { q.touchUser.run(email ?? null, name ?? null, avatar ?? null, t, found.id); return q.userById.get(found.id) }
      const id = stableUserId(provider, pid)
      q.insertUser.run(id, provider, pid, email ?? null, name ?? null, avatar ?? null, t, t)
      return q.userById.get(id)
    },

    createSession(userId, ttlMs = 30 * 24 * 3600 * 1000) {
      q.purge.run(now())
      const token = crypto.randomBytes(32).toString('base64url')
      q.insertSession.run(sha(token), userId, now(), now() + ttlMs)
      return token
    },
    userForToken: (token) => (token ? q.sessionUser.get(sha(token), now()) ?? null : null),
    deleteSession: (token) => token && q.delSession.run(sha(token)),

    listProjects: (userId) => q.listProjects.all(userId),
    createProject(userId, name) {
      if (q.countProjects.get(userId).n >= MAX_PROJECTS_PER_USER) return null
      const id = crypto.randomUUID(), t = now()
      q.insertProject.run(id, userId, String(name || 'Untitled').slice(0, 80), t, t)
      return { id, name: String(name || 'Untitled').slice(0, 80), rev: 0 }
    },
    getProject(id, userId) {
      const r = q.getProject.get(id, userId)
      if (!r) return null
      return { id: r.id, name: r.name, rev: r.rev, updatedAt: r.updated_at, canvas: ungz(r.canvas), meta: ungz(r.meta), chat: ungz(r.chat) }
    },
    saveProject(id, userId, { name, canvas, meta, baseRev }) {
      const cur = q.getProject.get(id, userId)
      if (!cur) return { status: 404 }
      const r = q.saveProject.run(String(name ?? cur.name).slice(0, 80), gz(canvas), gz(meta), now(), id, userId, baseRev)
      return r.changes ? { status: 200, rev: baseRev + 1 } : { status: 409, rev: cur.rev }
    },
    renameProject: (id, userId, name) => q.renameProject.run(String(name).slice(0, 80) || 'Untitled', now(), id, userId).changes > 0,
    ownsProject: (id, userId) => !!q.owns.get(id, userId),
    getChat: (id, userId) => ungz(q.getChat.get(id, userId)?.chat),
    saveChat: (id, userId, chat) => q.saveChat.run(chat ? gz(chat) : null, id, userId).changes > 0,
    deleteProject: (id, userId) => q.delProject.run(id, userId).changes > 0,

    getProjectShare(id) {
      const r = q.getShare.get(id)
      return r ? { user_id: r.user_id, share_token: r.share_token } : null
    },
    getProjectByShareToken(token) {
      const r = q.getByShare.get(token)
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
    setProjectShare(id, userId, token) {
      return q.setShare.run(token, now(), id, userId).changes > 0
    },
    saveProjectAsCollaborator(id, { name, canvas, meta, baseRev }) {
      const cur = q.getById.get(id)
      if (!cur) return { status: 404 }
      const r = q.saveById.run(String(name ?? cur.name).slice(0, 80), gz(canvas), gz(meta), now(), id, baseRev)
      return r.changes ? { status: 200, rev: baseRev + 1 } : { status: 409, rev: cur.rev }
    },
    setUserKey: (userId, enc, last4) => { q.setKey.run(userId, enc, last4, now()) },
    getUserKey: (userId) => { const r = q.getKey.get(userId); return r ? { enc: r.enc, last4: r.last4 } : null },
    deleteUserKey: (userId) => q.delKey.run(userId).changes > 0,
    getUserFoundation(userId) {
      const r = q.getFoundation.get(userId)
      if (!r) return null
      return { foundation: ungz(r.foundation), brand: ungz(r.brand), updatedAt: r.updated_at }
    },
    setUserFoundation(userId, { foundation, brand }) {
      q.setFoundation.run(userId, gz(foundation ?? null), gz(brand ?? null), now())
    },

    async getCrmDashboard() {
      return buildCrmSnapshot({
        get: (sql, ...args) => db.prepare(sql).get(...args),
        all: (sql, ...args) => db.prepare(sql).all(...args),
      })
    },

    createLead({ email, name, company, stage, notes }) {
      const st = LEAD_STAGES.includes(stage) ? stage : 'lead'
      const id = crypto.randomUUID()
      const t = now()
      const em = String(email || '').trim().toLowerCase()
      if (!em || !em.includes('@')) return null
      q.insertLead.run(id, em, name ? String(name).slice(0, 120) : null, company ? String(company).slice(0, 120) : null, st, notes ? String(notes).slice(0, 4000) : null, t, t)
      return q.getLead.get(id)
    },

    updateLead(id, { email, name, company, stage, notes }) {
      const cur = q.getLead.get(id)
      if (!cur) return null
      const st = stage && LEAD_STAGES.includes(stage) ? stage : cur.stage
      const em = email != null ? String(email).trim().toLowerCase() : cur.email
      if (!em || !em.includes('@')) return null
      const t = now()
      q.updateLead.run(em, name != null ? (String(name).slice(0, 120) || null) : cur.name, company != null ? (String(company).slice(0, 120) || null) : cur.company, st, notes != null ? (String(notes).slice(0, 4000) || null) : cur.notes, t, id)
      return q.getLead.get(id)
    },

    deleteLead: (id) => q.delLead.run(id).changes > 0,
  }
}

function wrapAsync(store) {
  const wrap = (fn) => (...args) => Promise.resolve(fn(...args))
  return {
    raw: store.raw,
    driver: store.driver,
    close: wrap(store.close),
    upsertUser: wrap(store.upsertUser),
    createSession: wrap(store.createSession),
    userForToken: wrap(store.userForToken),
    deleteSession: wrap(store.deleteSession),
    listProjects: wrap(store.listProjects),
    createProject: wrap(store.createProject),
    getProject: wrap(store.getProject),
    saveProject: wrap(store.saveProject),
    renameProject: wrap(store.renameProject),
    ownsProject: wrap(store.ownsProject),
    getChat: wrap(store.getChat),
    saveChat: wrap(store.saveChat),
    deleteProject: wrap(store.deleteProject),
    setUserKey: wrap(store.setUserKey),
    getUserKey: wrap(store.getUserKey),
    deleteUserKey: wrap(store.deleteUserKey),
    getUserFoundation: wrap(store.getUserFoundation),
    setUserFoundation: wrap(store.setUserFoundation),
    getCrmDashboard: wrap(store.getCrmDashboard),
    createLead: wrap(store.createLead),
    updateLead: wrap(store.updateLead),
    deleteLead: wrap(store.deleteLead),
    getProjectShare: wrap(store.getProjectShare),
    getProjectByShareToken: wrap(store.getProjectByShareToken),
    setProjectShare: wrap(store.setProjectShare),
    saveProjectAsCollaborator: wrap(store.saveProjectAsCollaborator),
  }
}

let tursoPromise

export function tursoEnv() {
  const url = String(
    process.env.TURSO_DATABASE_URL || process.env.TURSO_DB_URL || '',
  ).trim()
  const authToken = String(
    process.env.TURSO_AUTH_TOKEN || process.env.TURSO_DB_AUTH_TOKEN || '',
  ).trim()
  return { url, authToken }
}

/** Open the DB store. Returns a promise when using Turso; otherwise resolves immediately with SQLite. */
export function openDb(file = ':memory:') {
  const { url: tursoUrl, authToken } = tursoEnv()
  if (tursoUrl) {
    if (!tursoPromise) {
      tursoPromise = openTursoDb(tursoUrl, authToken)
    }
    return tursoPromise
  }
  return Promise.resolve(wrapAsync(openSqliteDb(file)))
}