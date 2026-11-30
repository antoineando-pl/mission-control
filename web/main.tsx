import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
// One stylesheet per area, imported here rather than by each component: rules of different areas override
// each other at equal specificity, so their order must stay fixed (e.g. the colour utilities in base.css
// lose to later single-class rules, and the sidebar's compact group headers come after the dashboard's)
import './styles/base.css'
import './styles/dashboard.css'
import './styles/sidebar.css'
import './styles/terminal-panel.css'
import './styles/pr.css'
import './styles/files.css'
import './styles/dialogs.css'
import './styles/reviews.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
