import { createFileRoute } from '@tanstack/react-router'
import { TaskBoard } from '../lib/task-board'

export const Route = createFileRoute('/')({ component: ExamplePage })

function ExamplePage() {
  return <TaskBoard title="TanStack" description="A task board in browser memory. Reload to restore the sample tasks." mode="memory" />
}
