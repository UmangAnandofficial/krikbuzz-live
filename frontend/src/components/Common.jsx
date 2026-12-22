import { useLayoutEffect, useRef } from 'react'
import { X } from 'lucide-react'

export function Modal({ children, title, close, icon: Icon }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    const opener = document.activeElement
    el.showModal()
    return () => {
      el.close()
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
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
