import React, { useState, useEffect } from 'react'
import {
  Bell,
  BellRing,
  Radio,
  Trophy,
  Sparkles,
  UserRound,
  LoaderCircle,
  MessageCircle,
  Target,
  WifiOff,
} from 'lucide-react'
import { currentAlerts } from './services/alerts'
import { local } from './services/api'
import { useMatch } from './hooks/useMatch'
import { Avatar } from './components/Common'
import { Login } from './components/Login'
import { Predict } from './components/Predict'
import { Chat } from './components/Chat'
import { Leaders } from './components/Leaders'
import { Rules } from './components/Rules'
import { Alerts } from './components/Alerts'
import { Ask } from './components/Ask'
import { Recap } from './components/Recap'
import { Hero } from './components/Hero'
import { MatchPanel } from './components/MatchPanel'
export default function App() {
  const [session, change] = useState(() => local('session'))
  const [alerts, update] = useState(currentAlerts)
  useEffect(() => {
    const refresh = () => update(currentAlerts())
    const changed = (event) => {
      if (event.key === 'wickets') refresh()
    }
    const timer = alerts?.expiresAt
      ? setTimeout(refresh, Math.max(0, alerts.expiresAt - Date.now()) + 50)
      : null
    window.addEventListener('storage', changed)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('storage', changed)
      window.removeEventListener('focus', refresh)
    }
  }, [alerts])
  const [modal, open] = useState(null)
  const { data, status, retry, recap, dismiss } = useMatch()
  const save = (s) => {
    local('session', s)
    change(s)
  }
  const close = () => open(null)
  const connected = status === 'Live'
  const common = {
    session,
    open,
    connected,
    expire: () => {
      save(null)
      open('login')
    },
  }
  const jump = (id) => document.getElementById(id)?.scrollIntoView({ block: 'start' })
  return (
    <>
      <a href="#centre" className="skip">
        Skip to live match
      </a>
      <header>
        <div className="wrap headerInner">
          <a className="brand" href="#centre" aria-label="Krikbuzz Live">
            <img src="/mark.svg" alt="" />
            Krikbuzz<span>Live</span>
          </a>
          <nav aria-label="Main">
            <button className="active" onClick={() => window.scrollTo(0, 0)}>
              <Radio />
              Match<span className="desktop"> centre</span>
            </button>
            <button className="mobile" onClick={() => jump('predict')}>
              <Target />
              Predict
            </button>
            <button onClick={() => open('leaders')}>
              <Trophy />
              <span className="desktop">Leaderboard</span>
              <span className="mobile">Ranks</span>
            </button>
            <button className="mobile" onClick={() => jump('chat')}>
              <MessageCircle />
              Chat
            </button>
            <button onClick={() => open('ask')}>
              <Sparkles className="spark" />
              Ask<span className="desktop"> the match</span>
            </button>
          </nav>
          <div className="actions">
            <button
              className="icon bell"
              aria-pressed={!!alerts}
              aria-label="Wicket alerts"
              onClick={() => open('alerts')}
            >
              {alerts ? <BellRing className="green" size={21} /> : <Bell size={21} />}
            </button>
            {session ? (
              <button className="me" aria-label="My account" onClick={() => open('login')}>
                <Avatar name={session.user.name} />
              </button>
            ) : (
              <button className="signin" onClick={() => open('login')}>
                <UserRound size={17} />
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>
      <main id="centre" className="wrap">
        {status !== 'Live' && status !== 'Connecting' && (
          <div role="status" className="offline">
            <WifiOff size={17} />
            {status} {data ? '· Last saved score shown' : ''}
            <button onClick={retry}>Retry</button>
          </div>
        )}
        {!data ? (
          <div className="empty">
            <LoaderCircle className="spinner" />
            Loading match…
          </div>
        ) : (
          <>
            <Hero data={data} status={status} />
            {recap && status === 'Live' && <Recap key={recap.since} recap={recap} dismiss={dismiss} />}
            <div className="grid">
              <MatchPanel data={data} />
              <aside>
                <Predict s={data.state} {...common} />
                <Chat messages={data.messages} {...common} />
                <div className="foot">
                  Simulated T20 · India vs Australia
                  <br />A delivery every 2.6 seconds
                </div>
              </aside>
            </div>
          </>
        )}
      </main>
      {modal === 'login' && <Login {...{ session, save, close }} />}
      {modal === 'leaders' && <Leaders rows={data?.leaderboard || []} {...{ session, close }} />}
      {modal === 'rules' && <Rules close={close} />}
      {modal === 'alerts' && <Alerts on={alerts} {...common} {...{ update, close }} />}
      {modal === 'ask' && <Ask close={close} />}
    </>
  )
}
