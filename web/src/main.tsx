import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import '../design/bracket/tokens.css'
import '../design/bracket/components/bundle.css'
import './styles/app.css'
import { App } from './App.tsx'
import { createApi } from './lib/api.ts'

const api = createApi()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App api={api} />
  </StrictMode>,
)
