const $ = (id) => document.getElementById(id)
let socket,
  last,
  active = false,
  historyRows = []
function render() {
  $('log').replaceChildren(
    ...historyRows.filter((row) => !$('only').checked || row.ball).map((row) => row.node)
  )
}
$('only').onchange = render
function stop(message) {
  active = false
  socket?.close()
  socket = null
  $('status').textContent = message
  $('toggle').textContent = 'Connect'
  $('cursor').disabled = false
}
document.querySelector('form').onsubmit = async (event) => {
  event.preventDefault()
  if (active) return stop('Disconnected')
  active = true
  $('toggle').textContent = 'Disconnect'
  $('cursor').disabled = true
  $('status').textContent = 'Connecting…'
  try {
    const res = await fetch('/api/matches', { cache: 'no-store' })
    if (!res.ok) throw Error()
    const tip = (await res.json()).matches[0].seq
    if (!active || socket) return
    last = $('cursor').value === '' ? tip : Number($('cursor').value)
    if (last > tip) return stop('Latest sequence is ' + tip)
    $('cursor').value = last
    const url = new URL('/ws?matchId=demo&since=' + last, location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    $('endpoint').textContent = url.href
    const ws = (socket = new WebSocket(url))
    ws.onopen = () => {
      if (ws === socket) $('status').textContent = last < tip ? 'Replaying' : 'Live'
    }
    ws.onclose = () => {
      if (ws === socket) stop('Connection closed. Reconnect to resume.')
    }
    ws.onmessage = ({ data }) => {
      if (ws !== socket) return
      const e = JSON.parse(data),
        ball = e.type === 'ball'
      if (ball) {
        if (e.seq !== last + 1) return stop('Sequence mismatch. Expected ' + (last + 1))
        $('cursor').value = last = e.seq
        if (last >= tip) $('status').textContent = 'Live'
      }
      const node = document.createElement('details'),
        title = document.createElement('summary'),
        raw = document.createElement('pre')
      title.textContent = ball
        ? (last <= tip ? 'Replay' : 'Live') +
          '  ·  #' +
          last +
          '  ·  ' +
          e.batter +
          '  ·  ' +
          e.score.runs +
          '/' +
          e.score.wickets
        : e.type + (e.seq ? '  ·  #' + e.seq : '')
      raw.textContent = JSON.stringify(e, null, 2)
      node.append(title, raw)
      historyRows.unshift({ node, ball })
      historyRows.length = Math.min(100, historyRows.length)
      render()
    }
  } catch {
    stop('Unable to connect. Try again.')
  }
}
