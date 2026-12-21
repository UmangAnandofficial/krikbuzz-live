import React, { useState } from 'react'
import { MapPin, ChevronDown, ListFilter, Radio, Table2, Clock3, Sparkles, Activity } from 'lucide-react'
import { rate, overs, teams, outcome, inningsNo } from '../shared/cricket'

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
const filters = {
  'All balls': () => true,
  Boundaries: (b) => b.runs === 4 || b.runs === 6,
  Wickets: (b) => b.wicket,
  Extras: (b) => !!b.extra,
}
function Feed({ balls, filter }) {
  const rows = balls.filter(filters[filter]).toReversed()
  if (!rows.length)
    return (
      <div className="empty">
        <Activity />
        No {filter.toLowerCase()} in recent play.
      </div>
    )
  return (
    <ol className="feed" aria-label="Most recent deliveries first">
      {rows.map((b, i) => {
        const other = rows[i - 1]
        return (
          <li key={b.seq}>
            {(b.inningsEnd || (b.overEnd && filter === 'All balls')) && (
              <div className="overEnd">
                <span>
                  {b.inningsEnd ? 'End of innings ' + inningsNo(b.innings) : 'End of over ' + b.over}
                </span>
                <span>
                  {b.score.overRuns} runs <i /> {teams[(b.innings - 1) % 2].code} {b.score.runs}/
                  {b.score.wickets}
                </span>
              </div>
            )}
            {other && other.innings !== b.innings && !b.inningsEnd && (
              <div className="overEnd">Innings {inningsNo(b.innings)}</div>
            )}
            <div className="delivery">
              <span className="deliveryNo">
                {b.over - 1}.{b.ball}
              </span>
              <Ball value={outcome(b)} />
              <div className="line">
                <h3>
                  {b.bowler}
                  <span> to </span>
                  {b.batter}
                </h3>
                <p>{b.commentary}</p>
              </div>
              <small className="miniScore">
                {b.score.runs}/{b.score.wickets}
              </small>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
function CardTable({ s }) {
  return (
    <section className="tableWrap">
      <h3>
        {teams[s.team].name}{' '}
        <span>
          {s.runs}/{s.wickets} ({overs(s.legalBalls)})
        </span>
      </h3>
      <table>
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {s.batting.map((p) => (
            <tr key={p.id}>
              <th className={p.out ? 'out' : ''}>
                {teams[s.team].players[p.id]}
                {!p.out && ' *'}
              </th>
              <td>
                <b>{p.runs}</b>
              </td>
              <td>{p.balls}</td>
              <td>{p.fours}</td>
              <td>{p.sixes}</td>
              <td>{rate(p.runs, p.balls, 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Extras <b>{s.extras}</b> · * Not out
      </p>
      <table>
        <thead>
          <tr>
            <th>Bowler</th>
            <th>O</th>
            <th>R</th>
            <th>W</th>
            <th>Econ</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(s.bowling).map(([name, p]) => (
            <tr key={name}>
              <th>{name}</th>
              <td>{overs(p.balls)}</td>
              <td>{p.runs}</td>
              <td>
                <b>{p.wickets}</b>
              </td>
              <td>{rate(p.runs, p.balls)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
function Summary({ last }) {
  if (!last?.summary)
    return (
      <div className="empty">
        <Clock3 />
        Three highlights will appear when the innings ends.
      </div>
    )
  return (
    <div className="summary">
      <h3>
        {teams[last.state.team].name} · Innings {inningsNo(last.state.innings)}
      </h3>
      {last.summary.lines.map((line, i) => (
        <p key={i}>
          <b>{i + 1}</b>
          {line}
        </p>
      ))}
      <small>
        {last.summary.source === 'ai' ? 'AI highlights' : 'Scorecard highlights'} · Latest completed
        innings
      </small>
    </div>
  )
}
export function MatchPanel({ data }) {
  const [tab, setTab] = useState('Ball by ball')
  const [filter, setFilter] = useState('All balls')
  const previous = data.previous?.innings === data.state.innings - 1 ? data.previous : data.last?.state
  return (
    <section className="card matchPanel" aria-label="Match details">
      <div className="tabs">
        {[
          [Radio, 'Ball by ball'],
          [Table2, 'Scorecard'],
          [Sparkles, 'Highlights'],
        ].map(([Icon, label]) => (
          <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>
            <Icon size={18} />
            {label}
          </button>
        ))}
        {tab === 'Ball by ball' && (
          <label className="filter">
            <ListFilter size={16} />
            <span>{filter}</span>
            <ChevronDown size={14} />
            <select
              aria-label="Filter deliveries"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {Object.keys(filters).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {tab === 'Ball by ball' ? (
        <Feed balls={data.balls} filter={filter} />
      ) : tab === 'Scorecard' ? (
        <>
          <CardTable s={data.state} />
          {data.state.team === 1 && previous?.team === 0 && <CardTable s={previous} />}
        </>
      ) : (
        <Summary last={data.last} />
      )}
    </section>
  )
}
