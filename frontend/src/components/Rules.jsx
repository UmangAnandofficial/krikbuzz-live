import { Target } from 'lucide-react'
import { Modal } from './Common'

export function Rules({ close }) {
  return (
    <Modal title="How to play" icon={Target} close={close}>
      <div className="stack">
        <p>
          Sign in and tap one runs bucket for the next over. Your pick is final. Entries close on the
          first delivery, including a wide or no-ball.
        </p>
        <p>
          <strong>10 points</strong> for the right bucket, <strong>3</strong> for an adjacent bucket and{' '}
          <strong>0</strong> otherwise.
        </p>
        <p>
          If the innings ends during the over, the runs scored still count. Picks for unplayed overs are
          void.
        </p>
        <button className="solid" onClick={close}>
          Got it
        </button>
      </div>
    </Modal>
  )
}
