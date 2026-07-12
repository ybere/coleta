import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { loadConfig } from './config'
import './index.css'

const container = document.getElementById('root')
if (!container) {
  throw new Error('Root element #root not found')
}

// The entry point is the only place that reads the environment; the rest of the app gets it by context.
const config = loadConfig()

createRoot(container).render(
  <StrictMode>
    <App config={config} />
  </StrictMode>,
)
