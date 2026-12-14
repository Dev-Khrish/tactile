import type { Metadata, Viewport } from 'next'
import { Inter, JetBrains_Mono } from 'next/font/google'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono-tc' })
export const metadata: Metadata = {
  title: 'TACTILE — Desktop, within reach',
  description:
    'A thoughtfully designed control surface for your desktop, stream, audio, widgets and everyday workflow.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'TACTILE',
  },
}

export const viewport: Viewport = {
  themeColor: '#0a0c0f',
  colorScheme: 'dark',
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`bg-background ${inter.variable} ${mono.variable} dark`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  )
}
