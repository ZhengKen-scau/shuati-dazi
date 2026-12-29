import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import 'katex/dist/katex.min.css'
import './styles.css'

// Apply the saved theme before React paints, so the login screen and the app
// use the same light/dark colours from the very first frame.
try {
  const saved = localStorage.getItem('st_theme')
  if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved)
} catch {
  /* storage may be blocked; system theme still applies */
}

// Apply the saved theme before React paints, so the login screen and the app
// use the same light/dark colours from the very first frame.
try {
  const saved = localStorage.getItem('st_theme')
  if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved)
} catch {
  /* storage may be blocked; system theme still applies */
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
