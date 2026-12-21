import { Trophy, ArrowRight } from 'lucide-react'
import { Modal } from './Common'

export function Leaders({ close, rows, session }) {
  return (
    <Modal icon={Trophy} title="Leaderboard" close={close}>
      <p>Demo match · Ranked by points, then exact picks.</p>
      {rows.length ? (
        <table className="ranking">
          <thead>
            <tr>
              <th>Rank · Fan</th>
              <th>Exact</th>
              <th>Played</th>
              <th>Pts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId}>
                <th>
                  {r.rank}. {r.name}
                  {r.userId === session?.user.id ? ' (you)' : ''}
                </th>
                <td>{r.correct}</td>
                <td>{r.played}</td>
                <td>
                  <b>{r.points}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">
          <Trophy />
          No picks yet. Make the first prediction to join.
        </div>
      )}
      <button
        className="solid"
        onClick={() => {
          close()
          document.querySelector('#predict')?.scrollIntoView({ block: 'center' })
        }}
      >
        Go to predictions <ArrowRight size={17} />
      </button>
    </Modal>
  )
}
