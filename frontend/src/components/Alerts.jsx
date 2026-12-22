import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { api, local, match } from '../services/api'
import { notificationWorker, startPush, stopPush } from '../services/alerts'
import { Modal } from './Common'

export function Alerts({ close, on, update, session, open, expire }) {
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [key, setKey] = useState(null)
  useEffect(() => {
    if (on) return
    if (!('PushManager' in window) || !('serviceWorker' in navigator)) return setKey('')
    api(match + '/push')
      .then((info) => setKey(info.publicKey))
      .catch(() => setKey(''))
  }, [on])

  async function choose(mode) {
    if (busy) return
    if (mode === 'push' && !session) return open('login')
    warn('')
    wait(true)
    try {
      let next = null
      if (mode === 'push') next = await startPush(key, session.token)
      else if (mode === 'tab') {
        await notificationWorker()
        next = true
      } else if (on?.expiresAt) await stopPush()
      local('wickets', next)
      update(next)
      close()
    } catch (e) {
      if (e.status === 401) expire()
      else warn(e.name === 'Error' ? e.message : 'This browser could not start push. Try in-tab alerts.')
    } finally {
      wait(false)
    }
  }

  return (
    <Modal close={close} title="Wicket alerts" icon={BellRing}>
      <div className="stack" aria-busy={busy}>
        {on ? (
          <>
            <p>
              {on.expiresAt
                ? 'Background alerts are on until ' +
                  new Date(on.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
                  ' on this device, even after sign-out.'
                : 'In-tab alerts are on while this match is open and connected.'}
            </p>
            <button className="solid" disabled={busy} onClick={() => choose('off')}>
              Turn off alerts
            </button>
          </>
        ) : key === null ? (
          <p role="status">Checking notification support…</p>
        ) : (
          <>
            {key ? (
              <>
                <p>
                  Get every wicket for the next 30 minutes, even with the match tab closed. Alerts stay
                  on this device after sign-out.
                </p>
                <button className="solid" disabled={busy} onClick={() => choose('push')}>
                  {session ? 'Enable background alerts' : 'Sign in for background alerts'}
                </button>
              </>
            ) : (
              <p>
                Background push is unavailable here. You can still get alerts while the match is open and
                connected.
              </p>
            )}
            <button className={key ? 'link' : 'solid'} disabled={busy} onClick={() => choose('tab')}>
              Enable in-tab alerts
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
