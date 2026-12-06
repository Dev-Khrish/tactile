'use client'

import { AirQualityWidget } from './air-quality'
import { ClipboardWidget } from './clipboard'
import { EndTaskWidget } from './end-task'
import { FocusTimer } from './focus'
import { NewsWidget } from './news'

export type CatalogWidgetId =
  | 'airquality'
  | 'clipboard'
  | 'endtask'
  | 'focus'
  | 'hackernews'

export function CatalogWidget({ id }: { id: CatalogWidgetId }) {
  if (id === 'airquality') return <AirQualityWidget />
  if (id === 'focus') return <FocusTimer />
  if (id === 'endtask') return <EndTaskWidget />
  if (id === 'clipboard') return <ClipboardWidget />
  return <NewsWidget />
}
