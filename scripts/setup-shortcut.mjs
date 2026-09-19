// One-time local provisioning. Never writes credentials to tracked files or stdout.
import { randomBytes, createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const owner = process.argv[2]
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(owner || '')) {
  throw new Error('Usage: node scripts/setup-shortcut.mjs OWNER_USER_UUID')
}
const directory = resolve('.shortcut-private')
await mkdir(directory, { recursive: true, mode: 0o700 })
const token = randomBytes(32).toString('hex')
// wx refuses to overwrite an existing credential (rotation must be deliberate).
await writeFile(resolve(directory, 'token.txt'), token, { flag: 'wx', mode: 0o600 })
await writeFile(resolve(directory, 'secrets.env'), `SHORTCUT_TOKEN_HASH=${createHash('sha256').update(token).digest('hex')}\nSHORTCUT_OWNER_USER_ID=${owner}\n`, { flag: 'wx', mode: 0o600 })
console.log('Created .shortcut-private/token.txt and secrets.env. Transfer token privately to iPhone, set Supabase secrets, then remove both local files. Do not share the shortcut with its token.')
