import { createRootRoute, HeadContent, Link, Outlet, Scripts } from '@tanstack/react-router'
import themeUrl from '../theme.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: "TanStack" },
      { name: 'description', content: "A task board in browser memory. Reload to restore the sample tasks." },
    ],
    links: [{ rel: 'stylesheet', href: themeUrl }],
  }),
  component: RootDocument,
  notFoundComponent: () => <main className="container"><div className="content-panel"><h1>Page not found</h1><Link to="/">Return to the example</Link></div></main>,
})

function RootDocument() {
  return (
    <html lang="en">
      <head><HeadContent /></head>
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <header className="site-header"><Link className="brand" to="/" aria-label="Build examples home"><span className="brand-mark" aria-hidden="true"><svg viewBox="8 8 84 84" aria-hidden="true"><polygon points="50,10 90,30 50,50 10,30" fill="#FFD500" stroke="#000" strokeWidth="4" strokeLinejoin="round"/><polygon points="50,50 90,30 90,70 50,90" fill="#0AB7EF" stroke="#000" strokeWidth="4" strokeLinejoin="round"/><polygon points="10,30 50,50 50,90 10,70" fill="#E21C24" stroke="#000" strokeWidth="4" strokeLinejoin="round"/></svg></span><span>build.io<span className="brand-divider">/</span>examples</span></Link><nav aria-label="Main navigation"><Link to="/">Task board</Link><Link to="/about">About this app</Link></nav></header>
        <div id="main-content" tabIndex={-1}><Outlet /></div>
        <footer className="site-footer"><span>Build examples</span><span>TanStack Start · SPA · browser memory</span></footer>
        <Scripts />
      </body>
    </html>
  )
}
