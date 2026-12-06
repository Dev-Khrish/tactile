import type { MetadataRoute } from 'next'

export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TACTILE',
    short_name: 'TACTILE',
    description: 'TACTILE touch deck & widget control panel',
    start_url: '/',
    display: 'standalone',
    orientation: 'landscape',
    background_color: '#05060a',
    theme_color: '#05060a',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
      {
        src: '/apple-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  }
}
