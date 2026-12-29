import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import 'katex/dist/katex.min.css'
import './styles.css'
import './library.css'
import './guest.css'

// Apply the saved theme before React paints, so the login screen and the app
// use the same light/dark/eye-care colours from the very first frame.
try {
  const saved = localStorage.getItem('st_theme')
  if (saved === 'light' || saved === 'dark' || saved === 'eye') document.documentElement.setAttribute('data-theme', saved)
} catch {
  /* storage may be blocked; system theme still applies */
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
