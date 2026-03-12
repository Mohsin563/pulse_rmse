import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'


import Ai from './Ai.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Ai/>
  </StrictMode>,
)
