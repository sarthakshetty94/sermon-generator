import '@fontsource-variable/figtree'
import '@fontsource-variable/literata'
import '@fontsource-variable/noto-serif-devanagari'
import '@fontsource-variable/noto-serif-malayalam'
import '@fontsource-variable/noto-serif-tamil'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
