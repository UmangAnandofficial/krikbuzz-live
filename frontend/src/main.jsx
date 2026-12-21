import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/main.css'
createRoot(document.querySelector('#root')).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/sw.js').catch(() => {})
