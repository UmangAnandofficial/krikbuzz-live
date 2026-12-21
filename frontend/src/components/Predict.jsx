import { useState, useEffect } from 'react'
import { CheckCircle2, CircleHelp, LockKeyhole, Target, Trophy } from 'lucide-react'
import { api, match } from '../services/api'
import { inningsNo, nextOver, buckets } from '../utils/cricket'

export function Predict({ s, session, open, connected, expire }) {
  const { innings, over } = nextOver(s)
  const [picks, set] = useState([])
  const [err, warn] = useState('')
  const [busy, wait] = useState(false)
  const pick = picks.find((p) => p.innings === innings && p.over === over)
  const last = picks.find((p) => p.points !== null && !p.void)
  useEffect(() => {
    let here = true
    warn('')
    if (!session) set([])
    else if (connected)
      api(match + '/predictions', null, session.token)
        .then((r) => {
          if (here) set(r.predictions)
        })
        .catch((e) => {
          if (here) e.status === 401 ? expire() : warn(e.message)
        })
    return () => {
      here = false
    }
  }, [session, connected, innings, over, s.ended, s.legalBalls % 6 === 0])
  async function choose(bucket) {
    if (!session) return open('login')
    wait(true)
    warn('')
    try {
      const { prediction } = await api(match + '/predictions', { innings, over, bucket }, session.token)
      set((old) => [prediction, ...old.filter((r) => r.over !== over || r.innings !== innings)])
    } catch (e) {
      e.status === 401 ? expire() : warn(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="card predict" id="predict">
      <div className="row">
        <h2>
          <Target />
          Predict the over
        </h2>
        <button className="icon" aria-label="How predictions work" onClick={() => open('rules')}>
          <CircleHelp size={18} />
        </button>
      </div>
      <p>
        How many runs in{' '}
        <strong>
          {s.innings !== innings ? 'innings ' + inningsNo(innings) + ', ' : ''}over {over}
        </strong>
        ?
      </p>
      <div className="options">
        {buckets.map((b) => (
          <button
            key={b}
            onClick={() => choose(b)}
            disabled={busy || !!pick || !connected}
            className={pick?.bucket === b ? 'picked' : ''}
            aria-pressed={pick?.bucket === b}
          >
            {b.replace('-', '–')}
          </button>
        ))}
      </div>
      <div className="terms" role="status">
        {err ? (
          <span role="alert">{err}</span>
        ) : pick ? (
          <>
            <CheckCircle2 size={15} />
            Pick saved · {pick.bucket} runs
          </>
        ) : (
          <>
            <LockKeyhole size={14} />
            Locks at the first ball
          </>
        )}
        {last ? (
          <button onClick={() => open('leaders')}>Last pick +{last.points} pts</button>
        ) : (
          <button onClick={() => open('rules')}>
            <Trophy size={14} /> +10 pts
          </button>
        )}
      </div>
    </section>
  )
}
