import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'


import Ai from './ai.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Ai/>
  </StrictMode>,
)
