import { test, expect } from '@playwright/test'
import { startRecap, addMissed } from '../src/utils/recap.js'

test('recap counts events across innings, including extras, without subtracting scores', () => {
  const recap = startRecap(50)
  for (const b of [
    { seq: 51, innings: 1, runs: 0, wicket: true, legal: true },
    { seq: 52, innings: 2, runs: 1, wicket: false, legal: false },
    { seq: 53, innings: 2, runs: 6, wicket: false, legal: true },
  ])
    addMissed(recap, b)
  expect(recap).toMatchObject({ count: 3, legal: 2, wickets: 1, runs: 7 })
})
test('long outage keeps every run in totals while bounding detailed review', () => {
  const recap = startRecap(0)
  for (let seq = 1; seq <= 700; seq++) addMissed(recap, { seq, runs: 2, wicket: false, legal: true })
  expect(recap).toMatchObject({ count: 700, legal: 700, wickets: 0, runs: 1400 })
  expect(recap.deliveries.length).toBe(90)
  expect(recap.deliveries[0].seq).toBe(611)
})
