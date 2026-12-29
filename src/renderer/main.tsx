import '@fontsource-variable/epunda-slab/wght.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './editor/editor.css'
import './style.css'

document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') ?? 'standard'
createRoot(document.getElementById('root')!).render(<App />)
