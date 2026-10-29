import { createFileRoute, Link } from '@tanstack/react-router'

export const Route = createFileRoute('/about')({ component: AboutPage })

function AboutPage() {
  return (
    <main className="container"><div className="content-panel">
      <p className="framework-label"><span className="framework-swatch" aria-hidden="true" />TanStack Start / about this example</p>
      <h1>Routes. Components. A task board.</h1>
      <p>A task board in browser memory. Reload to restore the sample tasks.</p>
      <p>Task edits stay in browser memory. Reloading the page restores the fixtures. No database, cookies, local storage, or external API stores your edits.</p>
      <p>Read the application README for local setup, configuration, and production instructions.</p>
      <Link className="page-link" to="/">Open the example</Link>
    </div></main>
  )
}
