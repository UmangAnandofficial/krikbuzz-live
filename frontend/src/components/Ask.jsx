import { useState, useEffect, useRef } from 'react'
import { SendHorizontal, Sparkles, Mic } from 'lucide-react'
import { api, match } from '../services/api'
import { Modal } from './Common'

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
