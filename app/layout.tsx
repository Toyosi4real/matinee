import '@fontsource-variable/archivo/wdth.css'
import '@/styles/globals.css'
import type { Metadata, Viewport } from 'next'
import { Shell } from '@/components/shell'

export const metadata: Metadata = {
  title: { default: 'Matinee: free films, in full', template: '%s · Matinee' },
  description: 'Thousands of films that are free to watch in full, sorted into deep categories, with a room to watch them together.',
  icons: { icon: '/icon.svg' },
}
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#0c0b14' }, { color: '#f1f0f7' }], colorScheme: 'dark light' }

// Runs before the first paint, so the page never flashes in the wrong theme.
const theme = `try{var t=localStorage.getItem('matinee-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body><Shell>{children}</Shell></body>
    </html>
  )
}
