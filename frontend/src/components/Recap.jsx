import { ChevronDown, History, X } from 'lucide-react'
import { Ball } from './Hero'
import { outcome, teams } from '../utils/cricket'

const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

export function Recap({ recap, dismiss }) {
  const { count, runs, wickets, legal, deliveries } = recap
  return (
    <section className="recap card" aria-label="While you were away">
      <div className="recapHeading">
        <History size={19} aria-hidden="true" />
        <h2>While you were away</h2>
        <button aria-label="Dismiss recap" onClick={dismiss}>
          <X size={18} />
        </button>
      </div>
      <p role="status">
        {plural(count, 'delivery', 'deliveries')} · {plural(runs, 'run')} · {plural(wickets, 'wicket')}
      </p>
      <details>
        <summary>
          Review {count > deliveries.length ? 'last ' + deliveries.length : 'missed'} deliveries{' '}
          <ChevronDown size={16} />
        </summary>
        <small>
          {plural(legal, 'legal ball')} · {plural(count - legal, 'extra delivery', 'extra deliveries')} ·
          Oldest first
        </small>
        <ol>
          {deliveries.map((b) => (
            <li key={b.seq}>
              <small>#{b.seq}</small>
              <Ball value={outcome(b)} />
              <span>{b.batter}</span>
              <b>
                {teams[(b.innings - 1) % 2].code} {b.score.runs}/{b.score.wickets}
              </b>
            </li>
          ))}
        </ol>
      </details>
    </section>
  )
}
