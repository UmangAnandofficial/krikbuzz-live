import { useState } from 'react'
import { UserRound } from 'lucide-react'
import { api } from '../services/api'
import { Modal } from './Common'

export function Login({ session, save, close }) {
  const [signup, mode] = useState(false)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  async function send(e) {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.currentTarget))
    wait(true)
    warn('')
    try {
      const data = await api('/api/auth/' + (signup ? 'signup' : 'login'), body)
      save(data)
      close()
    } catch (e) {
      warn(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title={session ? 'My account' : signup ? 'Create account' : 'Sign in'}
      close={close}
      icon={UserRound}
    >
      {session ? (
        <div className="stack">
          <p>
            {session.user.name} · {session.user.role}
          </p>
          <p>{session.user.email}</p>
          <button
            className="solid"
            onClick={() => {
              api('/api/auth/logout', {}, session.token).catch(() => {})
              save(null)
              close()
            }}
          >
            Sign out
          </button>
        </div>
      ) : (
        <form className="stack" onSubmit={send}>
          <p>Join fan chat and earn points for your predictions.</p>
          {signup && (
            <label>
              Display name
              <input name="name" autoComplete="nickname" required maxLength="36" />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required maxLength="254" />
          </label>
          <label>
            Password
            <input
              name="password"
              placeholder="At least 8 characters"
              type="password"
              autoComplete={signup ? 'new-password' : 'current-password'}
              minLength="8"
              maxLength="256"
              required
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="solid" disabled={busy}>
            {busy ? 'One moment…' : signup ? 'Create account' : 'Sign in'}
          </button>
          <button
            className="link"
            type="button"
            onClick={() => {
              mode(!signup)
              warn('')
            }}
          >
            {signup ? 'Already a member? Sign in' : 'New here? Create account'}
          </button>
        </form>
      )}
    </Modal>
  )
}
