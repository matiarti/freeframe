// Encrypts secrets (users' own API keys) at rest with AES-256-GCM.
// Key material: SECRETS_KEY from the environment (any string), else a random key kept in <db folder>/secret.key (mode 0600).
// Each blob is bound to its owner (GCM additional data), so a copied row cannot be decrypted as someone else's.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export function createVault({ dbPath = ':memory:', secret = process.env.SECRETS_KEY } = {}) {
  let key
  if (secret) key = crypto.createHash('sha256').update(String(secret)).digest()
  else if (dbPath === ':memory:') key = crypto.randomBytes(32)
  else {
    const file = path.join(path.dirname(path.resolve(dbPath)), 'secret.key')
    try { key = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex') } catch { /* first run */ }
    if (!key || key.length !== 32) {
      key = crypto.randomBytes(32)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, key.toString('hex') + '\n', { mode: 0o600 })
    }
  }
  return {
    encrypt(plain, owner) {
      const iv = crypto.randomBytes(12)
      const c = crypto.createCipheriv('aes-256-gcm', key, iv)
      c.setAAD(Buffer.from(String(owner)))
      const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()])
      return Buffer.concat([iv, c.getAuthTag(), ct])
    },
    /** Returns the plaintext, or null if the blob is damaged, belongs to someone else, or the vault key changed. */
    decrypt(blob, owner) {
      try {
        const b = Buffer.from(blob)
        const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12))
        d.setAAD(Buffer.from(String(owner)))
        d.setAuthTag(b.subarray(12, 28))
        return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
      } catch { return null }
    },
  }
}
