'use client'

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="app-shell"><section className="page-heading"><div><p className="eyebrow">BUILD EXAMPLES</p><h1>Something interrupted this page.</h1><p className="lede">Please try again. If the problem continues, check the application logs without sharing private connection details.</p><button type="button" onClick={reset}>Try again</button></div></section></main>
}
