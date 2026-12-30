import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
// The UI font (v56, neo-brutalism): DM Sans, bundled, never fetched (the app sends nothing anywhere)
import '@fontsource/dm-sans/500.css'
import '@fontsource/dm-sans/600.css'
import '@fontsource/dm-sans/700.css'
import '@fontsource/dm-sans/800.css'
// v141: the preview tab's name (500, 700 while it needs you)
import '@fontsource/dm-sans/500-italic.css'
import '@fontsource/dm-sans/700-italic.css'
// One stylesheet per area, imported here rather than by each component: rules of different areas override
// each other at equal specificity, so their order must stay fixed (e.g. the colour utilities in base.css
// lose to later single-class rules, and the sidebar's compact group headers come after the overview's)
import './styles/base.css'
import './styles/overview.css'
import './styles/sidebar.css'
import './styles/terminal-panel.css'
import './styles/pr.css'
import './styles/files.css'
import './styles/dialogs.css'
import './styles/reviews.css'
import './styles/settings.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
