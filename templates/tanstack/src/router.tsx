import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPendingComponent: () => <main className="container"><p role="status">Loading this example…</p></main>,
    defaultErrorComponent: ({ reset }) => (
      <main className="container"><h1>Unable to load this page</h1><p>Please try again.</p><button onClick={reset}>Try again</button></main>
    ),
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
