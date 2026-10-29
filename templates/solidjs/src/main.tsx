import { render } from 'solid-js/web'
import { TaskBoard } from './lib/task-board'
import './theme.css'

const root = document.getElementById('app')
if (!root) throw new Error('The application mount element is missing.')
render(() => <TaskBoard title="Solid task board" mode="memory" description="A reactive task board powered by Solid signals. Reload to restore the sample tasks." />, root)
