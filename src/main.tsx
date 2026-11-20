import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { isTouchDevice } from './input/touch'
import './index.css'
import App from './App.tsx'

// phones get the compact HUD (see index.css html.touch rules)
if (isTouchDevice()) document.documentElement.classList.add('touch')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
