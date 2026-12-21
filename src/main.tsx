import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { askToKeepStorage } from './shell.js'
import './styles.css'

askToKeepStorage()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
