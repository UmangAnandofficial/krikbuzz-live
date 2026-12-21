import { useState } from 'react'
import { BellRing } from 'lucide-react'
import { local } from '../services/api'
import { Modal } from './Common'

export function Alerts({ close, on, update }) {
  const [error, warn] = useState('')
  async function toggle() {
    if (!on) {
      if (!('Notification' in window) || !('serviceWorker' in navigator))
        return warn('This browser does not support notifications.')
      if ((await Notification.requestPermission()) !== 'granted')
        return warn('Enable notifications in your browser settings to get alerts.')
    }
    local('wickets', !on)
    update(!on)
    close()
  }
  return (
    <Modal close={close} title="Wicket alerts" icon={BellRing}>
      <div className="stack">
        <p>Get a browser notification for every wicket while this match is open and connected.</p>
        {error && <p role="alert">{error}</p>}
        <button className="solid" onClick={toggle}>
          {on ? 'Turn off alerts' : 'Enable alerts'}
        </button>
      </div>
    </Modal>
  )
}
