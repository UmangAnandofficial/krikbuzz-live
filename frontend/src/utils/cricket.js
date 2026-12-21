import teams from '../../../shared/teams.json' with { type: 'json' }
export { teams }
export const buckets = ['0-5', '6-10', '11+']
export const overs = (n) => Math.floor(n / 6) + '.' + (n % 6)
export const rate = (runs, balls, per = 6) => (balls ? (runs * per) / balls : 0).toFixed(2)
export const outcome = (b) => (b.wicket ? 'W' : b.extra || String(b.runs))
export const inningsNo = (i) => ((i - 1) % 2) + 1
export const gameNo = (i) => Math.ceil(i / 2)
export const maxOvers = 20

export function fresh(innings = 1, target = null) {
  return {
    innings,
    team: (innings - 1) % 2,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    striker: 0,
    partner: 1,
    batting: [batter(0), batter(1)],
    bowling: {},
    over: 1,
    recent: [],
    overRuns: 0,
    ended: false,
    result: '',
  }
}
const batter = (id) => ({ id, runs: 0, balls: 0, fours: 0, sixes: 0, out: false })
const swap = (s) => {
  ;[s.striker, s.partner] = [s.partner, s.striker]
}
export function nextOver(s) {
  return s.ended || (s.over === maxOvers && s.recent.length && s.legalBalls < maxOvers * 6)
    ? { innings: s.innings + 1, over: 1 }
    : { innings: s.innings, over: s.over + (s.recent.length ? 1 : 0) }
}
// The browser applies the very same state transitions during live play and replay.
export function applyBall(previous, b) {
  const s = previous.ended
    ? fresh(previous.innings + 1, previous.team === 0 ? previous.runs + 1 : null)
    : structuredClone(previous)
  if (s.over !== b.over) {
    s.recent = []
    s.overRuns = 0
    s.over = b.over
  }
  const bat = s.batting[s.striker]
  const bowl = (s.bowling[b.bowler] ??= { balls: 0, runs: 0, wickets: 0 })
  s.recent.push(outcome(b))
  s.runs += b.runs
  s.overRuns += b.runs
  bowl.runs += b.runs
  if (!b.legal) s.extras += b.runs
  else {
    s.legalBalls++
    bowl.balls++
    bat.balls++
    bat.runs += b.runs
    if (b.runs === 4) bat.fours++
    if (b.runs === 6) bat.sixes++
    if (b.wicket) {
      bat.out = true
      s.wickets++
      bowl.wickets++
      if (s.wickets < 10 && s.legalBalls < maxOvers * 6) {
        s.striker = s.batting.length
        s.batting.push(batter(s.striker))
      }
    } else if (b.runs % 2) swap(s)
    if (s.legalBalls % 6 === 0) swap(s)
  }
  s.ended = !!(s.wickets === 10 || s.legalBalls === maxOvers * 6 || (s.target && s.runs >= s.target))
  if (s.ended && s.target) {
    const diff = s.target - 1 - s.runs
    s.result =
      diff === 0
        ? 'Match tied'
        : diff > 0
          ? 'India win by ' + diff + ' run' + (diff === 1 ? '' : 's')
          : 'Australia win by ' + (10 - s.wickets) + ' wicket' + (s.wickets === 9 ? '' : 's')
  }
  return s
}
