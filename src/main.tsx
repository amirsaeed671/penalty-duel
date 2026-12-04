import { createRoot } from 'react-dom/client'
import '@fontsource/bungee/400.css'
import '@fontsource/rubik/400.css'
import '@fontsource/rubik/600.css'
import '@fontsource/rubik/800.css'
import './index.css'
import App from './App'
import { setupNative } from './lib/native'

setupNative()
createRoot(document.getElementById('root')!).render(<App />)
