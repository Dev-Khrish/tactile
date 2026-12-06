import type { Metadata, Viewport } from 'next'
import { Inter, JetBrains_Mono, Fraunces } from 'next/font/google'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono-tc' })
const serif = Fraunces({ subsets: ['latin'], variable: '--font-serif-tc' })

export const metadata: Metadata = {
  title: 'TACTILE - Control Panel',
  description:
    'TACTILE touch deck control panel: OBS, Twitch chat, live Windows audio mixer, stream deck, Spotify, to-do, crypto & Control Centre.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'TACTILE',
  },
}

export const viewport: Viewport = {
  themeColor: '#05060a',
  colorScheme: 'dark',
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable} ${serif.variable} dark`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  )
}
