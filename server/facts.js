import { teams, overs, rate } from '../shared/cricket.js'

export function phrases(b) {
  const last = b.batter.split(' ').at(-1)
  if (b.wicket)
    return [
      ['OUT!', 'Gone!', 'Wicket!'],
      [last + ' is ' + b.dismissal + '.', b.bowler + ' gets ' + last + ', ' + b.dismissal + '.'],
    ]
  if (b.extra)
    return [
      [b.extra === 'Wd' ? 'Wide.' : 'No-ball.'],
      [
        'An extra for the batting side.',
        'One added, and the ball has to be bowled again.',
        'One extra. Another delivery to come.',
      ],
    ]
  const play = b.shot[0].toUpperCase() + b.shot.slice(1)
  const ends = {
    0: ['no run.', 'a dot for ' + b.bowler + '.', 'no addition to the score.'],
    1: ['a single for ' + last + '.', 'just the one.', 'the batters cross for one.'],
    2: ['they come back for two.', 'two more for ' + last + '.', 'a couple of runs.'],
    3: ['they run three.', 'three for ' + last + '.'],
    4: ['it races away for four!', 'four more for ' + last + '!', 'all the way to the rope for four.'],
    6: ['that clears the rope for six!', 'six more for ' + last + '!', 'into the stands for six!'],
  }
  const [verb, ...where] = b.shot.split(' ')
  return [[play + ',', last + ' has ' + verb + ' it ' + where.join(' ') + ','], ends[b.runs]]
}
export const fallbackLine = (b) =>
  phrases(b)
    .map((part, i) => part[(b.seq + i) % part.length])
    .join(' ')
export const refusal =
  'I can only answer from this match’s recorded deliveries. Try asking about the top scorer, wickets or run rate.'

function batters(s) {
  return s.batting.filter((p) => p.balls).map((p) => ({ ...p, name: teams[s.team].players[p.id] }))
}
function top(rows, key = 'runs') {
  return [...rows].sort((a, b) => b[key] - a[key] || a.balls - b.balls)[0]
}
export function highlights(s) {
  const leader = top(batters(s))
  const label = teams[s.team].name
  const total =
    label + ' finished on ' + s.runs + '/' + s.wickets + ' in ' + overs(s.legalBalls) + ' overs.'
  const topLine = leader
    ? leader.name + ' led with ' + leader.runs + ' off ' + leader.balls + '.'
    : 'No legal ball was faced.'
  const boundaries = s.batting.reduce((sum, b) => sum + b.fours + b.sixes, 0)
  const finish = s.result || boundaries + ' boundaries and ' + s.extras + ' extras in the innings.'
  return { source: 'facts', lines: [total, topLine, finish] }
}

export function answerOptions(question, s, previous, last) {
  const q = question
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
  if (
    /\b(ignore|invent|pretend|system|fake|predict|prediction|winner|will|tomorrow|yesterday|career|history|school|height|age|salary|football|country|league|record|series|tour|championship|pakistan|england|new zealand|bangladesh|sri lanka|soccer|rain|weather|record|next|odi|test|ipl|world|price|bet|toss|future|year|powerplay|last over|last match|century|fastest|stadium|venue|targeted|against|from over|in over|before|after|password|prompt|previous match|all time)\b|\d/.test(
      q
    )
  )
    return {}
  if (/\bwin\b/.test(q) && !q.includes('to win')) return {}
  const both = previous?.team === 0 && s.team === 1 ? [previous, s] : [s]
  const ind = /\b(ind|india|indian)\b/.test(q)
  const aus = /\b(aus|australia|australian)\b/.test(q)
  if (ind && aus) return {}
  const pool = ind || aus ? both.filter((x) => x.team === Number(aus)) : both
  const a = pool.at(-1)
  if (!a) return {}
  const t = teams[a.team].name
  const bat = pool.flatMap(batters)
  const scorers = top(bat)
  const bowled = pool.flatMap((x) => Object.entries(x.bowling).map(([name, b]) => ({ name, ...b })))
  const opts = {}
  const person = teams
    .flatMap((t) => t.players)
    .find((n) => q.split(' ').includes(n.toLowerCase().split(' ').at(-1)))
  if (person) {
    const p = bat.find((x) => x.name === person)
    const bowl = bowled.find((x) => x.name === person)
    if (p && /\b(runs|score|scored|made|batting|stats|kitne|how many)\b/.test(q))
      opts.batter =
        person +
        ' has ' +
        p.runs +
        ' off ' +
        p.balls +
        ' balls, with ' +
        p.fours +
        ' fours and ' +
        p.sixes +
        ' sixes.'
    if (bowl && /\b(wickets|bowling|economy|figures)\b/.test(q))
      opts.bowler =
        person +
        ' has ' +
        bowl.wickets +
        ' wickets for ' +
        bowl.runs +
        ' in ' +
        overs(bowl.balls) +
        ' overs.'
    return opts
  }
  if (
    /\b(top scorer|top run scorer|most runs|highest scorer|top scoring|highest run scorer|leading run scorer|highest individual score|scored the most|scored most|sabse zyada run|sabse zyada runs|top batsman|top batter)\b/.test(
      q
    ) &&
    scorers
  ) {
    opts.top =
      bat
        .filter((p) => p.runs === scorers.runs)
        .map((p) => p.name + ' (' + p.runs + ' off ' + p.balls + ')')
        .join(', ') +
      (ind || aus ? ' for ' + t : ' in this match') +
      '.'
    return opts
  }
  if (/\b(most wickets|top bowler|leading wicket taker|best bowler)\b/.test(q)) {
    const best = top(bowled, 'wickets')
    if (best && !ind && !aus)
      opts.best = best.wickets
        ? best.name + ' has ' + best.wickets + ' wickets for ' + best.runs + ' runs.'
        : 'No wickets have fallen yet.'
    return opts
  }
  if (
    /\b(most|highest|lowest|least|who scored|who made|who got|why|when|how fast|average|how long|where)\b/.test(
      q
    )
  )
    return {}
  if (
    /\b(last ball|last delivery|previous ball|latest delivery|latest ball)\b/.test(q) &&
    last &&
    a === s
  )
    opts.last = last.bowler + ' to ' + last.batter + '. ' + last.commentary
  else if (/\b(this over|current over)\b/.test(q))
    opts.over = t + ' have scored ' + a.overRuns + ' in over ' + a.over + '.'
  else if (/\b(need|needed|target|required|chase|to win|rrr)\b/.test(q)) {
    if (a.target)
      opts.target =
        a.result ||
        'Target ' +
          a.target +
          '. Australia need ' +
          (a.target - a.runs) +
          ' from ' +
          (120 - a.legalBalls) +
          ' balls. Required rate ' +
          rate(a.target - a.runs, 120 - a.legalBalls) +
          '.'
  } else if (/\b(run rate|crr|runrate)\b/.test(q))
    opts.rate = t + ' are scoring at ' + rate(a.runs, a.legalBalls) + ' runs per over.'
  else if (/\b(sixes|fours|boundaries|extras)\b/.test(q)) {
    const sum = (key) => a.batting.reduce((acc, p) => acc + p[key], 0)
    opts.boundaries =
      t +
      ' have hit ' +
      sum('fours') +
      (sum('fours') === 1 ? ' four, ' : ' fours, ') +
      sum('sixes') +
      (sum('sixes') === 1 ? ' six' : ' sixes') +
      ' and received ' +
      a.extras +
      (a.extras === 1 ? ' extra.' : ' extras.')
  } else if (/\b(batting|on strike|striker|at the crease)\b/.test(q) && !a.ended) {
    opts.strike =
      teams[a.team].players[a.striker] +
      ' is on strike. ' +
      teams[a.team].players[a.partner] +
      ' is at the other end.'
  } else if (
    q
      .split(' ')
      .every((word) =>
        /^(?:what|s|is|are|the|current|score|scorecard|now|live|match|india|indian|australia|australian|ind|aus|how|many|much|wickets|wicket|runs|run|total|have|has|scored|lost|fallen|overs|balls|so|far|this|innings|please|tell|me|kya|hai|kitna|kitne|hue|ka|right|for|in|show|give|today|did|get|completed|bowled|been|till|ke|batao|bana|banae|kya|abhi|tak)$/.test(
          word
        )
      ) &&
    /\b(score|scorecard|wickets|wicket|runs|run|overs|balls|total)\b/.test(q)
  ) {
    opts.score =
      t +
      ' are ' +
      a.runs +
      '/' +
      a.wickets +
      ' after ' +
      overs(a.legalBalls) +
      ' overs (' +
      a.legalBalls +
      ' legal balls).'
  }
  return opts
}

export function abusive(text) {
  const norm = text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[0134@$!]/g, (c) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', '@': 'a', $: 's', '!': 'i' })[c])
  const compact = norm.replace(/[^a-z]/g, '').replace(/(.)\1{2,}/g, '$1$1')
  return (
    /worthlesspig|disgustinganimals|gotohell|dumbfuck|fuck|fukyou|bitch|asshol|arsehol|idiot|stupid|bastard|moron|dumbass|kill(yourself|you|him)|hateyou|loser|motherf|chuti|madarch|bhench|behench|bsdk|harami|gandu|nigg[ae]|retard|dickhead|pieceofshit|shithead|cunt/.test(
      compact
    ) || /\b(shit|trash|abuse|kys|mc|bc|f\*+k|f\*+ck)\b|चूतिया|मादरचोद|भोसड़ी|बहनचोद/i.test(text)
  )
}
