import type { Task } from './contracts'

export function createDemoTasks(): Task[] {
  return [
    { id: '00000000-0000-4000-8000-000000000001', title: 'Create your first Build example', completed: true, tags: ['demo'], checklist: [], createdAt: '2026-10-27T12:00:00.000Z', updatedAt: '2026-10-27T12:00:00.000Z' },
    { id: '00000000-0000-4000-8000-000000000002', title: 'Try the task filters', completed: false, tags: ['explore'], checklist: [], createdAt: '2026-10-27T12:01:00.000Z', updatedAt: '2026-10-27T12:01:00.000Z' },
    { id: '00000000-0000-4000-8000-000000000003', title: 'Read the example README', completed: false, tags: ['docs'], checklist: [{ id: 'readme', text: 'Follow the local setup instructions', completed: false }], createdAt: '2026-10-27T12:02:00.000Z', updatedAt: '2026-10-27T12:02:00.000Z' },
  ]
}
