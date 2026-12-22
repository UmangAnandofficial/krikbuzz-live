import { test, expect } from '@playwright/test'

const button = (page, name) => page.getByRole('button', { name, exact: true })

test('service worker displays a simulated browser push after the match tab closes', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['notifications'])
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  const origin = new URL(page.url()).origin
  const blank = await context.newPage()
  const cdp = await context.newCDPSession(blank)
  let registrationId
  cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
    for (const r of registrations) {
      if (r.scopeURL === origin + '/' && !r.isDeleted) registrationId = r.registrationId
    }
  })
  await cdp.send('ServiceWorker.enable')
  await expect.poll(() => registrationId).toBeTruthy()
  await page.close()
  expect(context.pages().map((p) => p.url())).toEqual(['about:blank'])
  // Chromium injects a PushEvent at the browser boundary. No live provider is contacted.
  const data = {
    type: 'wicket',
    seq: 812,
    timestamp: Date.now(),
    title: 'Wicket! India 43/2 (5.4)',
    body: 'Starc gets Sharma.',
  }
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin,
    registrationId,
    data: JSON.stringify(data),
  })
  const worker = context.serviceWorkers().find((w) => w.url() === origin + '/sw.js')
  await expect
    .poll(() =>
      worker.evaluate(async () => {
        const list = await self.registration.getNotifications()
        return list.map((n) => [n.title, n.body, n.tag])
      })
    )
    .toEqual([[data.title, data.body, 'ball-812']])
})

test('mobile alert controls register once and allow opt-out after sign-out', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['notifications'])
  await page.setViewportSize({ width: 360, height: 800 })
  const calls = []
  await page.route('**/demo/push**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (req.method() === 'GET') return route.fulfill({ json: { enabled: true, publicKey: 'AQID' } })
    calls.push([path.split('/').at(-1), !!req.headers().authorization, req.postDataJSON().endpoint])
    return route.fulfill({
      json: path.endsWith('/subscribe') ? { expiresAt: Date.now() + 1800000 } : { ok: true },
    })
  })
  await page.addInitScript(() => {
    let device = null
    const manager = {
      getSubscription: async () => device,
      subscribe: async (options) => {
        device = {
          options,
          toJSON: () => ({ endpoint: 'test-device' }),
          unsubscribe: async () => {
            device = null
            return true
          },
        }
        return device
      },
    }
    Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', { get: () => manager })
  })
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await button(page, 'Wicket alerts').click()
  await button(page, 'Sign in for background alerts').click()
  await button(page, 'New here? Create account').click()
  await page.getByLabel('Display name').fill('Isha')
  await page.getByLabel('Email').fill('isha-' + Date.now() + '@example.org')
  await page.getByLabel('Password').fill('example-only-42')
  await button(page, 'Create account').click()
  await expect(button(page, 'My account')).toBeVisible()
  await button(page, 'Wicket alerts').click()
  await button(page, 'Enable background alerts').click()
  await expect(button(page, 'Wicket alerts')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'My account').click()
  await button(page, 'Sign out').click()
  await button(page, 'Wicket alerts').click()
  await expect(page.getByRole('dialog')).toContainText('on until')
  await button(page, 'Turn off alerts').click()
  await expect(button(page, 'Wicket alerts')).toHaveAttribute('aria-pressed', 'false')
  expect(calls).toEqual([
    ['subscribe', true, 'test-device'],
    ['unsubscribe', false, 'test-device'],
  ])
})

test('declined permission keeps notifications off', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'requestPermission', { value: async () => 'denied' })
  })
  await page.goto('/')
  await button(page, 'Wicket alerts').click()
  await button(page, 'Enable in-tab alerts').click()
  await expect(page.getByRole('alert')).toContainText('Allow notifications')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Wicket alerts')).toHaveAttribute('aria-pressed', 'false')
})
