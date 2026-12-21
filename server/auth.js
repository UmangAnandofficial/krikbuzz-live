import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { fail } from './store.js'
const derive = promisify(scrypt)
const digest = (token) => createHash('sha256').update(token).digest('hex')
const key = (password, salt) =>
  derive(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })

export function auth(store) {
  const { sql } = store
  async function create(email, name, password, role = 'fan') {
    if (
      typeof email !== 'string' ||
      email.length > 254 ||
      !/^\S+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof name !== 'string' ||
      !name.trim() ||
      name.trim().length > 36
    )
      fail(400, 'Enter a valid email and a display name up to 36 characters.')
    if (typeof password !== 'string' || password.length < 8 || password.length > 256)
      fail(400, 'Use 8–256 characters for your password.')
    const salt = randomBytes(16).toString('hex')
    const hash = salt + ':' + (await key(password, salt)).toString('hex')
    const u = sql(
      'INSERT OR IGNORE INTO users(email,name,hash,role) VALUES(?,?,?,?) RETURNING id,name,role,email'
    ).get(email.toLowerCase(), name.trim(), hash, role)
    if (!u) fail(409, 'This email is already registered.')
    return u
  }
  function issue(user) {
    const token = randomBytes(32).toString('base64url')
    sql('DELETE FROM sessions WHERE expires<=?').run(Date.now())
    sql('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), user.id, Date.now() + 7 * 86400000)
    return { token, user }
  }
  async function login(email, password) {
    if (typeof email !== 'string' || typeof password !== 'string' || password.length > 256)
      fail(400, 'Enter an email and password.')
    const row = sql('SELECT * FROM users WHERE email=?').get(email.trim().toLowerCase())
    const [salt, hash] = (row?.hash || '00000000000000000000000000000000:').split(':')
    const value = await key(password, salt)
    if (!row || !timingSafeEqual(value, Buffer.from(hash, 'hex')))
      fail(401, 'The email or password is incorrect.')
    delete row.hash
    return issue(row)
  }
  function requireUser(req, res, next) {
    const token = /^Bearer ([\w-]+)$/i.exec(req.get('authorization') || '')?.[1]
    const u =
      token &&
      sql(
        'SELECT users.id,name,email,role FROM users JOIN sessions ON users.id=userId WHERE digest=? AND expires>?'
      ).get(digest(token), Date.now())
    if (!u) fail(401, 'Sign in to continue.')
    req.user = u
    req.digest = digest(token)
    next()
  }
  return { create, issue, login, requireUser }
}
