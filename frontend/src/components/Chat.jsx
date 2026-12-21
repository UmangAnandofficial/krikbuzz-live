import { useState, useEffect, useRef } from 'react'
import { MessageCircle, SendHorizontal } from 'lucide-react'
import { api, match } from '../services/api'
import { Avatar } from './Common'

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
