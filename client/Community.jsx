import React, { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  CircleHelp,
  LockKeyhole,
  MessageCircle,
  SendHorizontal,
  Target,
  Trophy,
  X,
  Sparkles,
  Mic,
  BellRing,
  ArrowRight,
  UserRound,
} from 'lucide-react'
import { api, match, local } from './live'
import { nextOver, buckets, inningsNo } from '../shared/cricket'

export function Modal({ children, title, close, icon: Icon }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-labelledby="dialogTitle"
    >
      <div className="modalBody">
        <div className="row">
          <h2 id="dialogTitle">
            <Icon />
            {title}
          </h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Avatar({ name }) {
  return (
    <span className={'avatar hue' + ((name.charCodeAt(0) + name.length) % 5)} aria-hidden="true">
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase()}
    </span>
  )
}
export function Login({ session, save, close }) {
  const [signup, mode] = useState(false)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  async function send(e) {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.currentTarget))
    wait(true)
    warn('')
    try {
      const data = await api('/api/auth/' + (signup ? 'signup' : 'login'), body)
      save(data)
      close()
    } catch (e) {
      warn(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title={session ? 'My account' : signup ? 'Create account' : 'Sign in'}
      close={close}
      icon={UserRound}
    >
      {session ? (
        <div className="stack">
          <p>
            {session.user.name} · {session.user.role}
          </p>
          <p>{session.user.email}</p>
          <button
            className="solid"
            onClick={() => {
              api('/api/auth/logout', {}, session.token).catch(() => {})
              save(null)
              close()
            }}
          >
            Sign out
          </button>
        </div>
      ) : (
        <form className="stack" onSubmit={send}>
          <p>Join fan chat and earn points for your predictions.</p>
          {signup && (
            <label>
              Display name
              <input name="name" autoComplete="nickname" required maxLength="36" />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required maxLength="254" />
          </label>
          <label>
            Password
            <input
              name="password"
              placeholder="At least 8 characters"
              type="password"
              autoComplete={signup ? 'new-password' : 'current-password'}
              minLength="8"
              maxLength="256"
              required
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="solid" disabled={busy}>
            {busy ? 'One moment…' : signup ? 'Create account' : 'Sign in'}
          </button>
          <button
            className="link"
            type="button"
            onClick={() => {
              mode(!signup)
              warn('')
            }}
          >
            {signup ? 'Already a member? Sign in' : 'New here? Create account'}
          </button>
        </form>
      )}
    </Modal>
  )
}
export function Predict({ s, session, open, connected, expire }) {
  const { innings, over } = nextOver(s)
  const [picks, set] = useState([])
  const [err, warn] = useState('')
  const [busy, wait] = useState(false)
  const pick = picks.find((p) => p.innings === innings && p.over === over)
  const last = picks.find((p) => p.points !== null && !p.void)
  useEffect(() => {
    let here = true
    warn('')
    if (!session) set([])
    else if (connected)
      api(match + '/predictions', null, session.token)
        .then((r) => {
          if (here) set(r.predictions)
        })
        .catch((e) => {
          if (here) e.status === 401 ? expire() : warn(e.message)
        })
    return () => {
      here = false
    }
  }, [session, connected, innings, over, s.ended, s.legalBalls % 6 === 0])
  async function choose(bucket) {
    if (!session) return open('login')
    wait(true)
    warn('')
    try {
      const { prediction } = await api(match + '/predictions', { innings, over, bucket }, session.token)
      set((old) => [prediction, ...old.filter((r) => r.over !== over || r.innings !== innings)])
    } catch (e) {
      e.status === 401 ? expire() : warn(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="card predict" id="predict">
      <div className="row">
        <h2>
          <Target />
          Predict the over
        </h2>
        <button className="icon" aria-label="How predictions work" onClick={() => open('rules')}>
          <CircleHelp size={18} />
        </button>
      </div>
      <p>
        How many runs in{' '}
        <strong>
          {s.innings !== innings ? 'innings ' + inningsNo(innings) + ', ' : ''}over {over}
        </strong>
        ?
      </p>
      <div className="options">
        {buckets.map((b) => (
          <button
            key={b}
            onClick={() => choose(b)}
            disabled={busy || !!pick || !connected}
            className={pick?.bucket === b ? 'picked' : ''}
            aria-pressed={pick?.bucket === b}
          >
            {b.replace('-', '–')}
          </button>
        ))}
      </div>
      <div className="terms" role="status">
        {err ? (
          <span role="alert">{err}</span>
        ) : pick ? (
          <>
            <CheckCircle2 size={15} />
            Pick saved · {pick.bucket} runs
          </>
        ) : (
          <>
            <LockKeyhole size={14} />
            Locks at the first ball
          </>
        )}
        {last ? (
          <button onClick={() => open('leaders')}>Last pick +{last.points} pts</button>
        ) : (
          <button onClick={() => open('rules')}>
            <Trophy size={14} /> +10 pts
          </button>
        )}
      </div>
    </section>
  )
}
export function Chat({ messages, session, open, connected, expire }) {
  const [draft, set] = useState('')
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const list = useRef()
  const follow = useRef(true)
  useEffect(() => {
    if (follow.current && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages])
  async function send(e) {
    e.preventDefault()
    if (!session) return open('login')
    if (!draft.trim() || busy) return
    wait(true)
    warn('')
    follow.current = true
    try {
      await api(match + '/chat', { text: draft.trim() }, session.token)
      set('')
    } catch (e) {
      e.status === 401 ? expire() : warn(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="card chat" id="chat">
      <div className="row">
        <h2>
          <MessageCircle />
          Fan chat
        </h2>
        <span className={'chatStatus ' + (!connected ? 'muted' : '')}>
          <i />
          {connected ? 'Live' : 'Paused'}
        </span>
      </div>
      <div
        className="chatList"
        role="log"
        aria-label="Fan messages"
        ref={list}
        tabIndex="0"
        onScroll={({ currentTarget: el }) =>
          (follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40)
        }
      >
        {!messages.length && (
          <div className="empty">
            {connected ? 'Start the conversation.' : 'Chat will resume online.'}
          </div>
        )}
        {messages.map(({ name, text, timestamp, id, userId }) => (
          <div className="message" key={id}>
            <Avatar name={name} />
            <div>
              <div className="who">
                <strong>{name}</strong>
                {!userId && <span>Demo</span>}
                <time>
                  {new Date(timestamp).toLocaleTimeString('en-GB', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </div>
              <p>{text}</p>
            </div>
          </div>
        ))}
      </div>
      <form onSubmit={send}>
        <div className="inputRow">
          <input
            aria-label="Chat message"
            value={draft}
            onChange={(e) => set(e.target.value)}
            readOnly={busy || !session}
            maxLength={280}
            placeholder={session ? 'Say something…' : 'Sign in to join the chat'}
            onClick={() => {
              if (!session) open('login')
            }}
            disabled={!connected}
          />
          <button className="send" disabled={busy || !connected} aria-label="Send message">
            <SendHorizontal size={18} />
          </button>
        </div>
        {error && <small role="alert">{error}</small>}
      </form>
    </section>
  )
}
export function Leaders({ close, rows, session }) {
  return (
    <Modal icon={Trophy} title="Leaderboard" close={close}>
      <p>Demo match · Ranked by points, then exact picks.</p>
      {rows.length ? (
        <table className="ranking">
          <thead>
            <tr>
              <th>Rank · Fan</th>
              <th>Exact</th>
              <th>Played</th>
              <th>Pts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId}>
                <th>
                  {r.rank}. {r.name}
                  {r.userId === session?.user.id ? ' (you)' : ''}
                </th>
                <td>{r.correct}</td>
                <td>{r.played}</td>
                <td>
                  <b>{r.points}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">
          <Trophy />
          No picks yet. Make the first prediction to join.
        </div>
      )}
      <button
        className="solid"
        onClick={() => {
          close()
          document.querySelector('#predict')?.scrollIntoView({ block: 'center' })
        }}
      >
        Go to predictions <ArrowRight size={17} />
      </button>
    </Modal>
  )
}
export function Rules({ close }) {
  return (
    <Modal title="How to play" icon={Target} close={close}>
      <div className="stack">
        <p>
          Sign in and tap one runs bucket for the next over. Your pick is final. Entries close on the
          first delivery, including a wide or no-ball.
        </p>
        <p>
          <strong>10 points</strong> for the right bucket, <strong>3</strong> for an adjacent bucket and{' '}
          <strong>0</strong> otherwise.
        </p>
        <p>
          If the innings ends during the over, the runs scored still count. Picks for unplayed overs are
          void.
        </p>
        <button className="solid" onClick={close}>
          Got it
        </button>
      </div>
    </Modal>
  )
}
export function Alerts({ close, on, update }) {
  const [error, warn] = useState('')
  async function toggle() {
    if (!on) {
      if (!('Notification' in window) || !('serviceWorker' in navigator))
        return warn('This browser does not support notifications.')
      if ((await Notification.requestPermission()) !== 'granted')
        return warn('Enable notifications in your browser settings to get alerts.')
    }
    local('wickets', !on)
    update(!on)
    close()
  }
  return (
    <Modal close={close} title="Wicket alerts" icon={BellRing}>
      <div className="stack">
        <p>Get a browser notification for every wicket while this match is open and connected.</p>
        {error && <p role="alert">{error}</p>}
        <button className="solid" onClick={toggle}>
          {on ? 'Turn off alerts' : 'Enable alerts'}
        </button>
      </div>
    </Modal>
  )
}
export function Ask({ close }) {
  const [q, set] = useState('')
  const [answer, show] = useState(null)
  const [busy, wait] = useState(false)
  const [listening, listen] = useState(false)
  const recognition = useRef()
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
  useEffect(() => () => recognition.current?.abort(), [])
  async function ask(question) {
    if (!question.trim() || busy) return
    set(question)
    wait(true)
    show(null)
    try {
      show(await api(match + '/ask', { question }))
    } catch (e) {
      show({ answer: e.message })
    } finally {
      wait(false)
    }
  }
  function voice() {
    if (listening) return recognition.current.stop()
    const audio = (recognition.current = new Speech())
    audio.lang = 'en-IN'
    audio.onresult = (e) => ask(e.results[0][0].transcript)
    audio.onend = () => listen(false)
    audio.onerror = () => show({ answer: 'Voice input unavailable. Please type your question.' })
    audio.start()
    listen(true)
  }
  return (
    <Modal close={close} title="Ask the match" icon={Sparkles}>
      <div className="stack">
        <p>Ask about recorded deliveries in this match.</p>
        <div className="suggestions">
          {[
            'Who is the top scorer?',
            'What’s the run rate?',
            'How many sixes?',
            'What happened on the last ball?',
          ].map((prompt) => (
            <button key={prompt} disabled={busy} onClick={() => ask(prompt)}>
              {prompt}
            </button>
          ))}
        </div>
        <form
          className="inputRow"
          onSubmit={(e) => {
            e.preventDefault()
            ask(q)
          }}
        >
          <input
            aria-label="Match question"
            value={q}
            maxLength={220}
            onChange={(e) => set(e.target.value)}
            placeholder={listening ? 'Listening…' : 'Ask a question…'}
          />
          {Speech && (
            <button
              type="button"
              className="icon"
              aria-label="Ask by voice"
              aria-pressed={listening}
              onClick={voice}
            >
              <Mic size={19} />
            </button>
          )}
          <button className="send" aria-label="Ask question" disabled={busy || !q.trim()}>
            <SendHorizontal size={17} />
          </button>
        </form>
        <div aria-live="polite">
          {busy ? (
            <p>Checking the scorecard…</p>
          ) : (
            answer && (
              <div className="answer">
                <p>{answer.answer}</p>
                {answer.seq != null && (
                  <small>
                    Through delivery #{answer.seq} ·{' '}
                    {answer.source === 'ai'
                      ? 'AI + match data'
                      : answer.source === 'refusal'
                        ? 'Outside match data'
                        : 'Match data'}
                  </small>
                )}
              </div>
            )
          )}
        </div>
      </div>
    </Modal>
  )
}
