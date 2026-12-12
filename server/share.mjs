export const SHARE_MIGRATION = `
ALTER TABLE projects ADD COLUMN share_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS projects_share_token ON projects(share_token) WHERE share_token IS NOT NULL;
`.trim()

export function shareTokenFromRequest(req) {
  const h = req.headers['x-share-token']
  return String(h || '').trim()
}

export async function resolveProjectAccess(db, projectId, userId, shareToken) {
  if (await db.ownsProject(projectId, userId)) return { role: 'owner' }
  const row = await db.getProjectShare(projectId)
  if (!row?.share_token || !shareToken || shareToken !== row.share_token) return null
  return { role: 'collaborator', ownerId: row.user_id }
}