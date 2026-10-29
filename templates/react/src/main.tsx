import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { TaskBoard } from './components/task-board'
import './styles/theme.css'

const root = document.getElementById('root')
if (!root) throw new Error('The root element is missing.')

createRoot(root).render(
  <StrictMode>
    <TaskBoard title="React task board" mode="memory" />
  </StrictMode>,
)
