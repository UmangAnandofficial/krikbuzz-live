import { MapPin } from 'lucide-react'
import { rate, overs, teams } from '../utils/cricket'

function Bat() {
  return (
    <svg viewBox="0 0 25 25" width="20" height="20" fill="currentColor" aria-label="Batting" role="img">
      <path d="m2 17 11-11 4 1 1 4L7 22q-1 1-2 0l-3-3q-1-1 0-2M17 6l5-5 2 2-5 5z" />
      <circle cx="18.7" cy="19.4" r="3.3" />
    </svg>
  )
}
export function Ball({ value, blank }) {
  return (
    <span
      className={'ball b' + (blank ? 'blank' : value)}
      aria-label={
        blank
          ? 'Yet to bowl'
          : { W: 'Wicket', Wd: 'Wide', Nb: 'No-ball', 0: 'Dot ball' }[value] || value + ' runs'
      }
    >
      {blank ? '' : value === '0' ? '•' : value}
    </span>
  )
}
function Team({ idx, s, other }) {
  const cur = s.team === idx
  const line = cur ? s : other
  const team = teams[idx]
  return (
    <div className={'team ' + (cur ? 'current' : '')}>
      <div className="sideName">
        <img alt="" src={idx === 0 ? '/in.svg' : '/au.svg'} />
        <span>{team.name}</span>
        {cur && !s.ended && <Bat />}
      </div>
      {line ? (
        <div className="score">
          {line.runs}/{line.wickets} <span>({overs(line.legalBalls)})</span>
        </div>
      ) : (
        <div className="yet">Yet to bat</div>
      )}
    </div>
  )
}
export function Hero({ data, status }) {
  const s = data.state
  const first =
    s.team === 1
      ? data.previous?.innings === s.innings - 1
        ? data.previous
        : data.last?.state?.innings === s.innings - 1
          ? data.last.state
          : { runs: s.target - 1, wickets: '–', legalBalls: 120 }
      : null
  const blanks = Math.max(0, 6 - s.recent.filter((x) => !['Wd', 'Nb'].includes(x)).length)
  return (
    <section className="hero" aria-label="Match scoreboard">
      <div className="meta">
        <span className={'livePill ' + (status === 'Live' ? '' : 'paused')}>
          <i />
          {status}
        </span>
        <span>
          T20 <span className="wide">International</span>
        </span>
        <i className="separator" />
        <span className="venue">
          <MapPin size={15} />
          Wankhede<span className="wide"> Stadium</span>, Mumbai
        </span>
      </div>
      <h1 className="sr">India versus Australia, simulated T20</h1>
      <div className="teams" aria-live="polite" aria-atomic="true">
        <Team idx={s.team} s={s} />
        <Team idx={1 - s.team} s={s} other={first} />
      </div>
      <div className="rates">
        {s.result ? (
          <b>{s.result}</b>
        ) : (
          <>
            <span>
              <abbr title="Current run rate">CRR</abbr> <b>{rate(s.runs, s.legalBalls)}</b>
            </span>
            <i />
            {!s.target ? (
              <span>
                Projected <b>{Math.round((s.runs * 120) / (s.legalBalls || 1))}</b>
              </span>
            ) : (
              <span>
                Need{' '}
                <b>
                  {s.target - s.runs} off {120 - s.legalBalls}
                </b>
              </span>
            )}
          </>
        )}
      </div>
      <div className="thisOver">
        <div className="overHead">
          <span>This over</span>
          <strong>
            {s.overRuns} run{s.overRuns === 1 ? '' : 's'}
          </strong>
        </div>
        <div className="overBalls">
          {s.recent.slice(-8).map((v, i) => (
            <Ball value={v} key={i} />
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <Ball key={'f' + i} blank />
          ))}
        </div>
      </div>
    </section>
  )
}
