export const teams = [
  {
    name: 'India',
    code: 'IND',
    players: [
      'Rohit Sharma',
      'Shubman Gill',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Hardik Pandya',
      'Rinku Singh',
      'Ravindra Jadeja',
      'Axar Patel',
      'Kuldeep Yadav',
      'Jasprit Bumrah',
      'Arshdeep Singh',
    ],
  },
  {
    name: 'Australia',
    code: 'AUS',
    players: [
      'Travis Head',
      'Mitchell Marsh',
      'Steve Smith',
      'Glenn Maxwell',
      'Josh Inglis',
      'Tim David',
      'Marcus Stoinis',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
  },
]
export const buckets = ['0-5', '6-10', '11+']
export const bucketFor = (runs) => buckets[runs < 6 ? 0 : runs <= 10 ? 1 : 2]
export const points = (pick, total) =>
  [10, 3, 0][Math.abs(buckets.indexOf(pick) - buckets.indexOf(bucketFor(total)))]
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
export function bowlerId(over) {
  return [8, 10, 7, 8, 10, 6, 9, 3, 9, 6, 7, 3, 9, 6, 9, 7, 8, 10, 7, 8][over - 1]
}

// One delivery, including a wide or a no-ball, always consumes one seq.
export function deliver(previous, seq, kind) {
  const old = previous.ended
    ? fresh(previous.innings + 1, previous.team === 0 ? previous.runs + 1 : null)
    : previous
  const over = Math.floor(old.legalBalls / 6) + 1
  const extra = kind === 'Wd' || kind === 'Nb' ? kind : null
  const ball = {
    type: 'ball',
    matchId: 'demo',
    seq,
    timestamp: Date.now(),
    innings: old.innings,
    over,
    ball: (old.legalBalls % 6) + 1,
    batter: teams[old.team].players[old.striker],
    bowler: teams[1 - old.team].players[bowlerId(over)],
    runs: extra ? 1 : kind === 'W' ? 0 : Number(kind),
    extra,
    legal: !extra,
    wicket: kind === 'W',
  }
  // Shot detail belongs to the simulated event, never inferred by the commentator.
  const choose = (items) => items[Math.floor(Math.random() * items.length)]
  if (ball.wicket)
    ball.dismissal = choose([
      'bowled',
      'caught at mid-off',
      'lbw',
      'caught behind',
      'caught at deep midwicket',
    ])
  else if (!extra)
    ball.shot = choose(
      ball.runs === 0
        ? [
            'defended back to the bowler',
            'cut straight to point',
            'blocked into the off side',
            'driven straight to cover',
          ]
        : ball.runs === 6
          ? [
              'lofted over long-on',
              'pulled over deep square leg',
              'swept over midwicket',
              'launched straight down the ground',
            ]
          : [
              'clipped through midwicket',
              'steered past point',
              'driven through cover',
              'worked towards fine leg',
              'punched down the ground',
            ]
    )
  const s = applyBall(old, ball)
  ball.score = {
    runs: s.runs,
    wickets: s.wickets,
    legalBalls: s.legalBalls,
    overs: overs(s.legalBalls),
    runRate: Number(rate(s.runs, s.legalBalls)),
    overRuns: s.overRuns,
    target: s.target,
  }
  ball.overEnd = s.ended || (ball.legal && s.legalBalls % 6 === 0)
  ball.inningsEnd = s.ended
  return { ball, state: s }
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

export function randomKind(r = Math.random()) {
  if (r < 0.025) return 'Wd'
  if (r < 0.034) return 'Nb'
  if (r < 0.084) return 'W'
  if (r < 0.365) return 0
  if (r < 0.72) return 1
  if (r < 0.827) return 2
  if (r < 0.835) return 3
  if (r < 0.95) return 4
  return 6
}
