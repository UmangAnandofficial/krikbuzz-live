import { useState, useEffect, useRef } from 'react'
import { SendHorizontal, Sparkles, Mic, Square } from 'lucide-react'
import { api, match } from '../services/api'
import { Modal } from './Common'

export function Ask({ close }) {
  const [q, set] = useState('')
  const [answer, show] = useState(null)
  const [busy, wait] = useState(false)
  const [listening, listen] = useState(false)
  const recognition = useRef()
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
  useEffect(
    () => () => {
      const active = recognition.current
      recognition.current = null
      active?.abort()
    },
    []
  )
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
    const failed = () => {
      recognition.current = null
      listen(false)
      show({ answer: 'Voice input unavailable. Please type your question.' })
    }
    try {
      if (listening) return recognition.current?.stop()
      const audio = (recognition.current = new Speech())
      audio.lang = 'en-IN'
      audio.onresult = (e) => {
        if (recognition.current !== audio) return
        recognition.current = null
        listen(false)
        ask(e.results[0][0].transcript)
      }
      audio.onend = () => {
        if (recognition.current === audio) {
          recognition.current = null
          listen(false)
        }
      }
      audio.onerror = () => {
        if (recognition.current === audio) failed()
      }
      show(null)
      listen(true)
      audio.start()
    } catch {
      failed()
    }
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
            <button key={prompt} disabled={busy || listening} onClick={() => ask(prompt)}>
              {prompt}
            </button>
          ))}
        </div>
        <form
          className="inputRow"
          onSubmit={(e) => {
            e.preventDefault()
            if (!listening) ask(q)
          }}
        >
          <input
            aria-label="Match question"
            value={q}
            readOnly={listening}
            maxLength={220}
            onChange={(e) => set(e.target.value)}
            placeholder={listening ? 'Listening…' : 'Ask a question…'}
          />
          {Speech && (
            <button
              type="button"
              className="icon"
              disabled={busy}
              aria-label={listening ? 'Stop listening' : 'Ask by voice'}
              aria-pressed={listening}
              onClick={voice}
            >
              {listening ? <Square size={16} fill="currentColor" /> : <Mic size={19} />}
            </button>
          )}
          <button className="send" aria-label="Ask question" disabled={busy || listening || !q.trim()}>
            <SendHorizontal size={17} />
          </button>
        </form>
        <div aria-live="polite">
          {listening ? (
            <p role="status">Listening… Say your match question.</p>
          ) : busy ? (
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
