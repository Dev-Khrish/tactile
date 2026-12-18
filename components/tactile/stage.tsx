'use client'

import { DeviceProvider } from './store'
import { Device } from './device'

export function Stage() {
  return (
    <DeviceProvider>
      <a
        href="#tactile-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-[#46d4bb] focus:px-3 focus:py-2 focus:text-xs focus:font-bold focus:text-[#071c18]"
      >
        Skip to workspace
      </a>
      <div className="relative h-dvh w-screen overflow-hidden">
        <Device />
      </div>
    </DeviceProvider>
  )
}
