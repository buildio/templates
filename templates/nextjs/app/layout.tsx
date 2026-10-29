import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import '../src/styles/theme.css'

export const metadata: Metadata = {
  title: 'Next.js task board · Build examples',
  description: 'A static Next.js task board with disposable browser-memory state.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>
}
