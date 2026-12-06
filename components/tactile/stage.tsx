'use client'

import { DeviceProvider } from './store'
import { Device } from './device'

export function Stage() {
  return (
    <DeviceProvider>
      <div className="relative mx-auto flex min-h-dvh w-full flex-col items-center justify-center">
        <Device />
      </div>
    </DeviceProvider>
  )
}
