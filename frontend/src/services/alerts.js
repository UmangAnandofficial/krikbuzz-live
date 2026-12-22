import { api, local, match } from './api'

export function currentAlerts() {
  const saved = local('wickets')
  return saved === true || saved?.expiresAt > Date.now() ? saved : null
}

export async function notificationWorker() {
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('Notification' in window)) {
    throw new Error(
      'Notifications need HTTPS and a supported browser. On iPhone, open this app from your Home Screen.'
    )
  }
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') {
    throw new Error('Allow notifications in browser settings to get wicket alerts.')
  }
  const registration = await navigator.serviceWorker.getRegistration()
  if (registration?.active?.state !== 'activated')
    throw new Error('Notifications are not ready. Reload the installed app and try again.')
  return registration
}

function keyBytes(key) {
  const raw = atob(
    key
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(key.length / 4) * 4, '=')
  )
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

export async function startPush(publicKey, token) {
  const worker = await notificationWorker()
  const key = keyBytes(publicKey)
  let subscription = await worker.pushManager.getSubscription()
  if (subscription) {
    const savedKey = new Uint8Array(subscription.options.applicationServerKey)
    if (key.length !== savedKey.length || key.some((byte, index) => byte !== savedKey[index])) {
      await subscription.unsubscribe()
      subscription = null
    }
  }
  const device =
    subscription ||
    (await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    }))
  try {
    return await api(match + '/push/subscribe', device.toJSON(), token)
  } catch (error) {
    if (!subscription) await device.unsubscribe().catch(() => {})
    throw error
  }
}

export async function stopPush() {
  const registration = await navigator.serviceWorker.getRegistration()
  const device = await registration?.pushManager?.getSubscription()
  if (!device) return
  // Even if the API is temporarily offline, revoke the browser endpoint.
  const removed = await api(match + '/push/unsubscribe', device.toJSON()).catch(() => null)
  const revoked = await device.unsubscribe().catch(() => false)
  if (!removed?.ok && !revoked) throw new Error('Could not stop alerts. Reconnect and try again.')
}
