import { test, expect } from '@playwright/test'

const button = (page, name) => page.getByRole('button', { name, exact: true })

test('voice uses the Ask API once and refuses an unknown player', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  // Substitute the speech recognizer only. The answer comes from the actual FastAPI app.
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        window.capture = this
      }
      stop() {
        this.onend()
      }
      abort() {
        this.onend()
      }
    }
  })
  const questions = []
  page.on('request', (r) => {
    if (r.url().endsWith('/ask')) questions.push(r.postDataJSON().question)
  })
  await page.goto('/')
  await button(page, 'Ask').click()
  await button(page, 'Ask by voice').click()
  await expect(page.getByRole('dialog')).toContainText('Listening…')
  await button(page, 'Stop listening').click()
  await button(page, 'Ask by voice').click()
  await page.evaluate(() => {
    window.capture.onresult({ results: [[{ transcript: 'How many sixes has Messi hit?' }]] })
    window.capture.onend()
  })
  await expect(page.locator('.answer')).toContainText('Outside match data')
  expect(questions).toEqual(['How many sixes has Messi hit?'])
})

test('speech startup failure keeps typed questions usable', async ({ page }) => {
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        throw new Error('microphone denied')
      }
    }
  })
  await page.goto('/')
  await button(page, 'Ask the match').click()
  await button(page, 'Ask by voice').click()
  await expect(page.locator('.answer')).toContainText('Please type')
  await page.getByLabel('Match question').fill('Score?')
  await button(page, 'Ask question').click()
  await expect(page.locator('.answer')).toContainText('legal balls')
})
