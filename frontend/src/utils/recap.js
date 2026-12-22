// Totals include every missed delivery. Bound the review list for long outages.
export function startRecap(since) {
  return { since, count: 0, runs: 0, wickets: 0, legal: 0, deliveries: [] }
}

export function addMissed(recap, ball) {
  // The caller checks sequence continuity before applying this event.
  recap.count++
  recap.runs += ball.runs
  recap.wickets += Number(ball.wicket)
  recap.legal += Number(ball.legal)
  recap.deliveries.push(ball)
  if (recap.deliveries.length > 90) recap.deliveries.shift()
}
