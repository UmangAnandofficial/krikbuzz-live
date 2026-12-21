export const match = '/api/matches/demo'
export function local(name, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(name))
    if (value === null) localStorage.removeItem(name)
    else localStorage.setItem(name, JSON.stringify(value))
  } catch {}
}
export async function api(path, body, token) {
  const r = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12500),
  })
  const data = await r.json().catch(() => ({ error: 'Server unavailable.' }))
  if (!r.ok) throw Object.assign(new Error(data.error || 'Please try again.'), { status: r.status })
  return data
}
