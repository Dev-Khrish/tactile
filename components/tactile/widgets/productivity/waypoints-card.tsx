'use client'

import { useEffect, useRef } from 'react'

export type WaypointsLog = {
  message: string
  path?: string
  detail?: string
  kind?: string
  ts: number
}

export type WaypointsStep = {
  id: string
  label: string
  status: 'pending' | 'active' | 'done' | 'failed'
  statusText?: string
  startedAt: number
  endedAt: number
  logs: WaypointsLog[]
}

export type WaypointsAgentState = {
  id: string
  name: string
  color: string
  connected: boolean
  state: 'idle' | 'running' | 'waiting' | 'approval' | 'failed' | 'offline' | 'busy' | 'stopped' | 'done'
  title: string
  runId: string
  progress: number
  currentStep: number
  startedAt: number
  notice: string
  retryAt: number
  steps: WaypointsStep[]
  query: { kind: 'waiting' | 'approval'; message: string; choices: string[] } | null
  updatedAt: number
}

type SyncSnapshot = {
  runKey: string
  stepsCount: number
  stepIndex: number
  fill: number
  logCounts: number[]
  state: string
  queryKey: string
  notice: string
}

const escapeHTML = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c)
  )

const timeText = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

const limits = (n: number, a: number, b: number) => Math.min(b, Math.max(n, a))

const BASE_SETTINGS = {
  theme: 'dark',
  trail: 'branch',
  effect: true,
  when: 'step',
  speed: 1.15,
  strength: 1,
  delay: 320,
  cardRoom: 40,
  stepRoom: 26,
  stepCorner: 10,
  flash: '#fff2db',
  hue: 0,
  saturation: 1,
  card: '#141417',
  border: 'rgba(255, 255, 255, 0.08)',
  text: '#f0f0f2',
  secondary: '#929297',
  line: '#44444c',
  accent: '#42aaff',
  warning: '#ffac4a',
  error: '#ff827b',
  font: 15,
  leading: 21,
  indent: 40,
  inset: 16,
  radius: 14,
  gap: 38,
  bubble: 10,
  duration: 420,
  showTime: true,
  autoRetry: false,
}

const WAYPOINTS_CSS = `
:host{display:block;width:100%;--wp-card:#141417;--wp-border:rgba(255,255,255,.08);--wp-text:#f0f0f2;--wp-secondary:#929297;--wp-line:#44444c;--wp-accent:#42aaff;--wp-warning:#ffac4a;--wp-error:#ff827b;--wp-font:15px;--wp-leading:21px;--wp-indent:40px;--wp-inset:16px;--wp-radius:14px;--wp-gap:38px;--wp-bubble:10px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:var(--wp-text)}
*{box-sizing:border-box}article{position:relative;overflow:hidden;border:1px solid var(--wp-border);border-radius:var(--wp-radius);background:var(--wp-card);padding:var(--wp-inset);font-size:var(--wp-font);line-height:var(--wp-leading)}
article.light{color-scheme:light;--panel:#e9e9ed;--action:#f6f6f8;color:#222}article:not(.light){--panel:#202024;--action:#19191b}
header{position:relative;display:flex;align-items:center;justify-content:space-between;gap:10px;line-height:1.3}
h1{font-size:1.05em;font-weight:690;line-height:1.2;letter-spacing:-.03em;margin:0}
.clock,.status,.age{color:var(--wp-secondary);font-variant-numeric:tabular-nums}.clock{font-size:.9em}.status{font-size:.88em;margin-top:3px}
.tools{display:flex;gap:10px;align-items:center;flex:none}.tools button{padding:0;width:30px;height:30px;border:none;background:none;color:var(--wp-secondary);font-size:.95em}
button,input{font:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible{outline:2px solid var(--wp-accent);outline-offset:2px}
.progress{position:relative;display:flex;gap:4px;margin-top:10px;height:3px}.segment{position:relative;flex:1;background:color-mix(in srgb,var(--wp-line) 26%,transparent);border-radius:9px;overflow:hidden;transition:background-color .23s ease}.segment[data-waiting]{background:color-mix(in srgb,var(--wp-warning) 31%,transparent)}.segment b{display:block;height:100%;width:100%;transform-origin:left center;transform:scaleX(var(--fill,0));border-radius:9px;background:var(--tone);transition:background-color .22s ease;will-change:transform}.progress-head{position:absolute;top:50%;width:4px;height:4px;border-radius:50%;background:var(--wp-accent);box-shadow:0 0 5px color-mix(in srgb,var(--wp-accent) 48%,transparent);pointer-events:none;opacity:0;transition:opacity .24s ease,background-color .22s ease}.progress[data-moving] .progress-head{opacity:.9}.trail-head{transition:fill .22s ease,opacity .22s ease}.list[data-head-on-root] .row:is([data-state=active],[data-state=waiting],[data-state=approval]) .node i{opacity:0}.row[data-state=active] .node{position:relative;border-color:var(--wp-line)}.row[data-state=active] .node:after{content:'';position:absolute;inset:-2px;border-radius:50%;border:2px solid transparent;border-top-color:var(--wp-accent);border-right-color:var(--wp-accent);animation:wp-orbit 1.22s linear infinite;will-change:transform;pointer-events:none}@keyframes wp-orbit{to{transform:rotate(360deg)}}@keyframes wp-child-pulse{0%{transform:scale(1);opacity:.75}75%{transform:scale(2.1);opacity:0}100%{transform:scale(2.1);opacity:0}}@keyframes wp-child-in{from{opacity:0;transform:translate3d(-6px,0,0) scale(.98)}to{opacity:1;transform:none}}.log[data-unreached] > .log-main > span,.log[data-unreached] > .log-main > .log-meta,.log[data-unreached] > .log-detail{visibility:hidden}.alert[data-unreached]{visibility:hidden}.trail-child{stroke-width:1.8}.trail-head,.trail-child{pointer-events:none}.wp-departing{position:absolute!important;pointer-events:none;overflow:hidden;margin:0!important;z-index:2}
.list{position:relative;margin:8px 0 -2px;padding:0;list-style:none}.list>svg{position:absolute;inset:0;overflow:visible;pointer-events:none}.row{position:relative;display:flex;align-items:center;gap:12px;min-height:var(--wp-gap)}.node{flex:none;width:22px;height:22px;border-radius:100%;border:2px solid var(--wp-line);background:var(--wp-card);display:grid;place-items:center;padding:0;margin-left:0;z-index:1;color:var(--wp-accent);font-size:13px;line-height:1}
.node[data-state=active],.node[data-state=done]{border-color:var(--wp-accent)}.node[data-state=waiting],.node[data-state=approval],.node[data-state=failed]{border-color:var(--tag);color:var(--tag)}.node[data-asks]{border:2px dashed var(--wp-warning);color:var(--wp-warning)}.node[data-state=active] i,.node[data-state=waiting] i,.node[data-state=approval] i,.node[data-state=failed] i{background:currentColor;width:5px;height:5px;border-radius:50%}
.row-name{flex:1;letter-spacing:-.015em;min-width:0;overflow-wrap:anywhere}.row[data-state=pending] .row-name{color:var(--wp-secondary)}.row[data-state=done] .row-name{color:color-mix(in srgb,var(--wp-text) 66%,var(--wp-card))}.row:not([data-state=pending]):not([data-state=done]) .row-name{font-weight:600}
.tag{white-space:nowrap;font-size:.86em;font-weight:620;color:var(--tag,var(--wp-secondary))}.age{white-space:nowrap;font-size:.86em;min-width:30px;text-align:right;margin-right:10px}.age:empty{min-width:30px}
.logs{position:relative;margin-left:var(--wp-indent);padding:4px 0 10px;display:grid;gap:5px}.logs:empty{display:none}
.log{position:relative;display:grid;gap:3px;line-height:1.35;padding:6px 10px;border-radius:9px;background:color-mix(in srgb,var(--panel) 55%,transparent);border:1px solid color-mix(in srgb,var(--wp-border) 80%,transparent);color:color-mix(in srgb,var(--wp-text) 82%,var(--wp-card));min-height:28px;animation:wp-child-in .26s cubic-bezier(.22,.66,.32,1) both;transition:border-color .2s ease,background-color .2s ease}.log:last-of-type{color:var(--wp-text);font-weight:560;border-color:color-mix(in srgb,var(--wp-accent) 34%,transparent);background:color-mix(in srgb,var(--wp-accent) 8%,var(--panel))}.log-main{display:flex;align-items:center;justify-content:space-between;gap:8px}.log-left{display:flex;align-items:center;gap:6px;min-width:0;flex:1}.log-left>span{overflow-wrap:anywhere}.log-kind{font-size:.78em;font-weight:750;letter-spacing:.04em;text-transform:uppercase;padding:2px 6px;border-radius:5px;flex:none;background:color-mix(in srgb,var(--kind-color,var(--wp-accent)) 18%,transparent);color:var(--kind-color,var(--wp-accent));border:1px solid color-mix(in srgb,var(--kind-color,var(--wp-accent)) 35%,transparent)}.log-meta{display:flex;align-items:center;gap:6px;flex:none;max-width:46%}.log-time{font-size:.82em;color:var(--wp-secondary);font-variant-numeric:tabular-nums}.log-detail{font-size:.88em;color:var(--wp-secondary);overflow-wrap:anywhere}.log code,.alert code{font-size:.86em;color:var(--wp-secondary);font-family:ui-monospace,Consolas,monospace;font-weight:400;overflow-wrap:anywhere;text-align:right;background:rgba(0,0,0,.22);padding:2px 6px;border-radius:4px}.log i,.alert i{position:absolute;left:-14px;top:12px;width:8px;height:8px;background:var(--wp-card);border:2px solid var(--wp-accent);border-radius:50%;transition:transform .2s ease,background-color .2s ease}.log:last-of-type i{background:var(--wp-accent)}.log:last-of-type i:after{content:'';position:absolute;inset:-2px;border-radius:50%;border:1.5px solid var(--wp-accent);animation:wp-child-pulse 1.6s ease-out infinite;will-change:transform,opacity;pointer-events:none}.alert i{background:var(--tag);border:0;box-shadow:0 0 8px var(--tag);top:13px}
.alert{position:relative;border-radius:var(--wp-bubble);padding:10px 12px;background:var(--panel);color:var(--wp-secondary);overflow-wrap:anywhere}.alert strong{color:var(--wp-text);font-weight:560;letter-spacing:-.015em}.alert.ask{background:color-mix(in srgb,var(--wp-warning) 10%,var(--wp-card));color:var(--wp-text)}.alert.fail{background:color-mix(in srgb,var(--wp-error) 9%,var(--wp-card))}
.buttons{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.buttons button,.entry input{min-height:38px;padding:6px 14px;border-radius:10px;background:var(--action);border:1px solid var(--wp-border);color:var(--wp-text);font-weight:580;font-size:.94em}.buttons button:hover{border-color:var(--wp-secondary)}.ask .buttons button{border-color:color-mix(in srgb,var(--wp-warning) 35%,var(--wp-border))}.buttons .primary{background:var(--wp-text);color:var(--wp-card)}.ask-other{display:block;margin-top:6px}.ask-other button{font-weight:500;opacity:.85}.entry{display:flex;align-items:center;gap:6px;margin-top:8px}.entry input{width:0;flex:1;font-weight:400}.entry button{margin:0}.detail{display:flex;align-items:center;justify-content:space-between;gap:6px}
.wp-sweep{position:absolute;inset-inline:0;overflow:hidden;pointer-events:none;z-index:3;will-change:transform,opacity}.wp-sweep i{position:absolute;top:1px;bottom:1px;width:94px;transform:translateX(-50%) skewX(-4deg);background:linear-gradient(90deg,transparent,#9a45e833,#237dff73,#70ffb469,#fff3a842,transparent);mask-image:radial-gradient(ellipse 58% 100% at center,black 24%,transparent 100%);will-change:transform}.wp-sweep i:before,.wp-sweep i:after{content:'';position:absolute;inset-inline:0;height:19px;background:radial-gradient(ellipse 60% 75% at center,#efffc8 0,#5af8c5 12%,#439aff 23%,#984adc 38%,transparent 75%)}.wp-sweep i:before{top:-9px}.wp-sweep i:after{bottom:-9px}.wp-flash{position:absolute;pointer-events:none;z-index:3;will-change:transform,opacity;background:radial-gradient(circle,currentColor 4%,#fffdf4 23%,#fff3dbe6 37%,#ffe7aa69 48%,#b5c7ff38 58%,transparent 72%)}.row[data-state=active] .tag{color:var(--wp-accent)}.by-you{color:var(--wp-warning)!important}.wp-caret{position:absolute;height:1em;border-left:1.5px solid var(--wp-accent);pointer-events:none}.ripple{position:absolute;pointer-events:none;left:var(--fx-x);top:var(--fx-y);width:10px;height:10px;border-radius:var(--fx-radius);border:1px solid var(--fx-tint);animation:ripple var(--fx-time) ease-out both;animation-delay:var(--fx-delay);opacity:0;z-index:2}
@keyframes ripple{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}22%{opacity:var(--fx-alpha)}100%{opacity:0;transform:translate(-50%,-50%) scale(var(--fx-size))}}@keyframes appear{from{opacity:.75;transform:translateY(-2px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){*,*::before{animation:none!important;transition:none!important}}
:host(.wp-lite) .row[data-state=active] .node:after,:host(.wp-lite) .log:last-of-type i:after{animation:none!important}
:host(.wp-lite) .wp-sweep,:host(.wp-lite) .wp-flash{display:none!important}
`

function registerWaypointsElement() {
  if (typeof window === 'undefined' || customElements.get('agent-waypoints')) return

  class WaypointsElement extends HTMLElement {
    #data: Array<{
      id: string
      label: string
      asks: boolean
      logs: Array<{ message: string; path: string; detail?: string; kind?: string; ts?: number; arrived?: boolean; arrivedAt?: number }>
      start: number
      end: number
      status: string
    }> = []
    #current = 0
    #fill = 0
    #trailGrowth: { step: number; at: number; from: number; openUntil?: number } | null = null
    #trailDistance = 0
    #handoff: {
      from: number
      at: number
      preparing?: boolean
      duration?: number
      origin?: { x: number; y: number } | null
      retiring?: { index: number; dots: Array<{ x: number; y: number }>; at?: number }
    } | null = null
    #trailTip: { x: number; y: number } | null = null
    #retiring: { index: number; dots: Array<{ x: number; y: number }>; at?: number } | null = null
    #progressPosition = 0
    #progressTime = 0
    #progressFrame = 0
    #state = 'idle'
    #start = 0
    #timer: ReturnType<typeof setInterval> | undefined
    #retryAt = 0
    #frame = 0
    #motionFrame = 0
    #title = ''
    #run = ''
    #query: {
      kind: 'waiting' | 'approval'
      message: string
      choices: string[]
      arrived?: boolean
      arrivedAt?: number
      resolve: (v: string | null) => void
    } | null = null
    #notice = ''
    #custom = false
    #collapsed = new Set<number>()
    #userExpanded = new Set<number>()
    #settings = { ...BASE_SETTINGS }
    #resize: ResizeObserver

    constructor() {
      super()
      const root = this.attachShadow({ mode: 'open' })
      const style = document.createElement('style')
      style.textContent = WAYPOINTS_CSS
      const stage = document.createElement('div')
      stage.id = 'card'
      root.append(style, stage)
      this.#resize = new ResizeObserver(() => this.#trail())
      root.addEventListener('click', (e) => this.#click(e))
      root.addEventListener('submit', (e) => {
        e.preventDefault()
        const form = e.target as HTMLFormElement | null
        const field = form?.querySelector('input')
        if (field && field.value.trim()) this.#answer(field.value.trim())
      })
    }

    connectedCallback() {
      const stage = this.shadowRoot?.querySelector('#card')
      if (stage) this.#resize.observe(stage)
      if (typeof document !== 'undefined' && document.documentElement.classList.contains('tc-hybrid-lite')) {
        this.classList.add('wp-lite')
      }
      this.#timer = setInterval(() => this.#tick(), 1000)
      this.#draw()
    }

    disconnectedCallback() {
      if (this.#timer) clearInterval(this.#timer)
      cancelAnimationFrame(this.#progressFrame)
      this.#progressFrame = 0
      cancelAnimationFrame(this.#frame)
      cancelAnimationFrame(this.#motionFrame)
      this.#resize.disconnect()
    }

    get state() {
      return this.#state
    }

    get settings() {
      return { ...this.#settings }
    }

    set settings(value: Partial<typeof BASE_SETTINGS>) {
      for (const [key, v] of Object.entries(value || {})) {
        const k = key as keyof typeof BASE_SETTINGS
        if (k in BASE_SETTINGS && typeof v === typeof BASE_SETTINGS[k] && (typeof v !== 'number' || Number.isFinite(v))) {
          ;(this.#settings as Record<string, unknown>)[k] = v
        }
      }
      this.#draw()
    }

    begin(
      config: { title?: string; run?: string; steps?: Array<string | { id?: string; label?: string; title?: string; asks?: boolean }> } | string,
      steps: Array<string | { id?: string; label?: string; title?: string; asks?: boolean }> = [],
      run = '1'
    ) {
      const cfg = typeof config === 'string' ? { title: config, steps, run } : config ?? {}
      this.#resolve(null)
      this.#title = String(cfg.title || 'Agent run')
      this.#run = String(cfg.run ?? '1')
      this.#data = (Array.isArray(cfg.steps) ? cfg.steps : []).map((item, index) => {
        const spec = typeof item === 'string' ? { label: item } : item || {}
        return {
          id: String(spec.id ?? index),
          label: String(spec.label ?? spec.title ?? 'Step ' + (index + 1)),
          asks: !!spec.asks,
          logs: [],
          start: 0,
          end: 0,
          status: '',
        }
      })
      this.#current = 0
      this.#fill = 0
      this.#trailGrowth = null
      this.#trailDistance = 0
      this.#handoff = null
      this.#trailTip = null
      this.#retiring = null
      this.#progressPosition = 0
      this.#progressTime = 0
      this.#start = Date.now()
      this.#notice = ''
      this.#state = 'running'
      this.#collapsed.clear()
      this.#userExpanded.clear()
      this.#custom = false
      this.#retryAt = 0
      if (this.#data[0]) this.#data[0].start = this.#start
      this.#changed()
      return this
    }

    step(index: number | string = this.#current + 1, status = '', animate = true) {
      const found = typeof index === 'string' ? this.#data.findIndex((row) => row.id === index) : index
      if (!Number.isInteger(found) || !this.#data[found]) return this
      const prior = this.#current
      let capturedRetiring: { index: number; dots: Array<{ x: number; y: number }>; at?: number } | null = null
      if (found > prior) {
        const list = this.shadowRoot?.querySelector('.list')
        const priorRow = list?.querySelectorAll('li')?.[prior]
        const nodeEl = priorRow?.querySelector('.node')
        if (list && priorRow && nodeEl && animate) {
          const rect = list.getBoundingClientRect()
          const center = (el: Element) => {
            const p = el.getBoundingClientRect()
            return { x: p.left + p.width / 2 - rect.left, y: p.top + p.height / 2 - rect.top }
          }
          const anchor = center(nodeEl)
          const dots = [...priorRow.querySelectorAll('.logs > * > i')].map(center).map((p) => ({ x: p.x - anchor.x, y: p.y - anchor.y }))
          if (dots.length) capturedRetiring = { index: prior, dots, at: performance.now() }
        }
        const old = this.#data[prior]
        if (old) old.end = Date.now()
        this.#collapsed.add(prior)
      }
      if (found !== prior) {
        const prepared = this.#handoff?.preparing && this.#handoff.from === prior && found === prior + 1
        this.#retiring = prepared ? (this.#handoff?.retiring ?? null) : capturedRetiring
        if (this.#retiring) this.#retiring.at = performance.now()
        this.#handoff = found === prior + 1 && !prepared ? { from: prior, at: performance.now(), origin: this.#trailTip } : null
        this.#fill = 0
        this.#trailGrowth = null
        this.#trailDistance = 0
      }
      this.#resolve(null)
      this.#current = found
      const row = this.#data[found]
      row.start ||= Date.now()
      row.status = status
      this.#state = 'running'
      this.#notice = ''
      this.#retryAt = 0
      this.#changed()
      if (animate && found > prior && this.#settings.when === 'step') this.#effect(prior)
      return this
    }

    progress(value: number) {
      if (!Number.isFinite(value)) return this
      this.#fill = limits(value, 0, 1)
      this.#scheduleProgress()
      return this
    }

    log(message: string, path = '', meta?: { detail?: string; kind?: string; ts?: number }) {
      const row = this.#data[this.#current]
      if (!row) return this
      this.#trailGrowth = { step: this.#current, at: performance.now(), from: this.#trailDistance }
      row.logs.push({
        message: String(message),
        path: String(path),
        detail: meta?.detail ? String(meta.detail) : '',
        kind: meta?.kind ? String(meta.kind) : '',
        ts: meta?.ts || Date.now(),
      })
      this.#draw()
      return this
    }

    ask(message: string, choices: string[] = []) {
      return this.#question('waiting', message, choices)
    }

    confirm(message: string, approve = 'Approve', deny = 'Deny') {
      return this.#question('approval', message, [approve, deny])
    }

    fail(message = 'This step could not be completed.') {
      this.#state = 'failed'
      this.#notice = String(message)
      this.#retryAt = 0
      this.#changed()
      return this
    }

    offline(message = 'No connection. The run picks up where it stopped.', seconds = 3) {
      return this.#hold('offline', message, seconds)
    }

    busy(message = 'The model is busy right now.', seconds = 9) {
      return this.#hold('busy', message, seconds)
    }

    stop() {
      this.#state = 'stopped'
      this.#notice = 'You stopped the run. Nothing after this point will run.'
      this.#retryAt = 0
      this.#changed()
      return this
    }

    resume() {
      this.#state = this.#query?.kind || 'running'
      this.#notice = ''
      this.#retryAt = 0
      this.#changed()
      return this
    }

    done(message = 'Complete') {
      this.#resolve(null)
      this.#state = 'done'
      this.#notice = String(message)
      this.#retryAt = 0
      for (const row of this.#data) row.end ||= Date.now()
      this.#changed()
      this.#scheduleProgress()
      if (this.#settings.when === 'end' || this.#settings.when === 'step') this.#effect(this.#current)
      return this
    }

    finishStep() {
      const list = this.shadowRoot?.querySelector('.list')
      const rows = list?.querySelectorAll('li')
      const index = this.#current
      if (!list || !rows?.[index + 1] || matchMedia('(prefers-reduced-motion: reduce)').matches) return 0
      const rect = list.getBoundingClientRect()
      const center = (el: Element) => {
        const p = el.getBoundingClientRect()
        return { x: p.left + p.width / 2 - rect.left, y: p.top + p.height / 2 - rect.top }
      }
      const nodeEl = rows[index].querySelector('.node')
      if (!nodeEl) return 0
      const anchor = center(nodeEl)
      const dots = [...rows[index].querySelectorAll('.logs > * > i')].map(center).map((p) => ({ x: p.x - anchor.x, y: p.y - anchor.y }))
      const duration = 355
      this.#handoff = { from: index, at: performance.now(), preparing: true, duration, retiring: { index, dots } }
      this.#draw()
      return duration
    }

    #question(kind: 'waiting' | 'approval', message: string, choices: string[]) {
      this.#resolve(null)
      this.#state = kind
      this.#notice = ''
      this.#custom = false
      this.#trailGrowth = { step: this.#current, at: performance.now(), from: this.#trailDistance }
      return new Promise<string | null>((resolve) => {
        this.#query = { kind, message: String(message), choices: choices.map(String), resolve }
        this.#changed()
      })
    }

    #hold(state: 'offline' | 'busy', message: string, seconds: number) {
      this.#state = state
      this.#notice = String(message)
      this.#retryAt = Date.now() + Math.max(0, seconds) * 1000
      this.#changed()
      return this
    }

    #resolve(value: string | null) {
      const query = this.#query
      this.#query = null
      if (query) query.resolve(value)
    }

    #emit(type: string, detail: Record<string, unknown> = {}) {
      this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail: { step: this.#current, ...detail } }))
    }

    #changed() {
      this.#draw()
      this.#emit('statechange', { state: this.#state })
    }

    #answer(value: string) {
      const query = this.#query
      if (!query) return
      this.#resolve(value)
      this.#custom = false
      this.resume()
      this.#emit('answer', { value, kind: query.kind })
    }

    #click(event: Event) {
      const btn = (event.target as Element | null)?.closest('button')
      if (!btn) return
      const { action, choice, row } = btn.dataset
      if (row !== undefined) {
        const i = Number(row)
        if (i < this.#current || this.#state === 'done') {
          if (this.#collapsed.has(i)) {
            this.#collapsed.delete(i)
            this.#userExpanded.add(i)
          } else {
            this.#collapsed.add(i)
            this.#userExpanded.delete(i)
          }
          this.#draw()
        }
      }
      if (choice !== undefined && this.#query) {
        this.#answer(this.#query.choices[Number(choice)])
        return
      }
      if (action === 'other' || action === 'choices') {
        this.#custom = action === 'other'
        this.#draw()
        if (this.#custom) (this.shadowRoot?.querySelector('.entry input') as HTMLInputElement | null)?.focus()
        return
      }
      if (action === 'stop') {
        this.stop()
        this.#emit('stop')
      }
      if (action === 'resume' || action === 'retry') {
        this.resume()
        this.#emit(action)
      }
      if (action === 'restart') this.#emit('restart')
    }

    #tick() {
      if (!this.#start) return
      const title = this.shadowRoot?.querySelector('.clock')
      if (title && this.#settings.showTime && this.#state !== 'done' && this.#state !== 'stopped') {
        title.textContent = timeText(Date.now() - this.#start)
      }
      const age = this.shadowRoot?.querySelector('[data-live-age]')
      const start = this.#data[this.#current]?.start
      if (age && start && this.#settings.showTime && this.#state !== 'stopped') {
        age.textContent = Math.floor((Date.now() - start) / 1000) + 's'
      }
      const counter = this.shadowRoot?.querySelector('.retry-time')
      if (!counter || !this.#retryAt) return
      const remaining = Math.max(0, Math.ceil((this.#retryAt - Date.now()) / 1000))
      counter.textContent = (this.#state === 'busy' ? 'going again in ' : 'trying again in ') + remaining + 's'
      if (remaining === 0 && this.#settings.autoRetry) {
        this.resume()
        this.#emit('retry')
      }
    }

    #bubble(state: string) {
      const esc = escapeHTML
      const query = this.#query
      const button = (label: string, action: string, primary = false) =>
        '<button type="button" data-action="' + action + '"' + (primary ? ' class="primary"' : '') + '>' + label + '</button>'
      let html = ''
      if (query) {
        const choices = query.choices.map((x, i) => '<button type="button" data-choice="' + i + '">' + esc(x) + '</button>').join('')
        const answer = this.#custom
          ? '<form class="entry"><input aria-label="Your answer" placeholder="Type your answer…" required><button type="submit">Send</button></form><div class="buttons">' +
            button('‹ Back to the choices', 'choices') +
            '</div>'
          : '<div class="buttons">' + choices + '</div>' + (query.kind === 'waiting' ? '<div class="buttons ask-other">' + button('Other…', 'other') + '</div>' : '')
        html +=
          '<div class="alert ask" data-prompt' +
          (query.arrived ? '' : ' data-unreached inert') +
          ' style="--tag:var(--wp-warning)"><i></i><strong>' +
          esc(query.message) +
          '</strong>' +
          answer +
          '</div>'
      }
      if (!['failed', 'offline', 'busy', 'stopped'].includes(state)) return html
      const stopped = state === 'stopped'
      const fail = state === 'failed'
      const timed = state === 'offline' || state === 'busy'
      const buttons = stopped
        ? button('Resume', 'resume', true) + button('Start over', 'restart')
        : fail
          ? button('Retry', 'retry', true) + button('Stop run', 'stop')
          : button('Try now', 'retry')
      const glyph = { failed: 'ⓘ', offline: '⌁', busy: '◷', stopped: '▪' }[state] || ''
      return (
        html +
        '<div class="alert ' +
        (fail ? 'fail' : '') +
        '"><span aria-hidden="true">' +
        glyph +
        '&nbsp;&nbsp;</span>' +
        esc(this.#notice) +
        '<div class="detail"><div class="buttons">' +
        buttons +
        '</div>' +
        (timed ? '<code class="retry-time"></code>' : '') +
        '</div></div>'
      )
    }

    #draw() {
      const stage = this.shadowRoot?.querySelector('#card')
      if (!stage) return
      const u = this.#settings
      if (!this.#title) {
        stage.innerHTML = ''
        return
      }
      const light = u.theme === 'light'
      const tones = u
      for (const key of ['card', 'border', 'text', 'secondary', 'line', 'accent', 'warning', 'error'] as const) {
        this.style.setProperty('--wp-' + key, String(tones[key]))
      }
      for (const key of ['font', 'leading', 'indent', 'inset', 'radius', 'gap', 'bubble'] as const) {
        this.style.setProperty('--wp-' + key, limits(Number(u[key]), 3, 110) + 'px')
      }
      this.style.setProperty('--wp-duration', limits(u.duration, 0, 3000) + 'ms')
      const terminal = this.#state === 'done'
      const fault = this.#state === 'failed'
      const waiting = ['waiting', 'approval'].includes(this.#state)
      const paused = ['stopped', 'offline', 'busy'].includes(this.#state)
      const esc = escapeHTML
      const label = terminal ? this.#notice : 'step ' + Math.min(this.#current + 1, Math.max(1, this.#data.length)) + ' of ' + this.#data.length
      const statusText = terminal
        ? label
        : waiting
          ? 'waiting for you · ' + label
          : fault
            ? 'failed at ' + label
            : this.#state === 'stopped'
              ? 'stopped at ' + label
              : paused
                ? this.#state + ' · ' + label
                : label
      const tag = waiting ? 'var(--wp-warning)' : fault ? 'var(--wp-error)' : paused ? 'var(--wp-secondary)' : 'var(--wp-accent)'
      const pieces = '<span class="progress-head" aria-hidden="true"></span>' + this.#data.map(() => '<div class="segment"><b></b></div>').join('')
      const rows = this.#data
        .map((row, i) => {
          const active = i === this.#current && !terminal
          const done = terminal || i < this.#current || (active && !!this.#handoff?.preparing)
          if (done && !this.#userExpanded.has(i)) {
            this.#collapsed.add(i)
          }
          const state = done ? 'done' : !active ? 'pending' : this.#state === 'running' ? 'active' : this.#state
          const trim = active && (waiting || fault) ? tag : 'var(--wp-secondary)'
          const rowStatus = active
            ? ({ waiting: 'Needs you', approval: 'Approval', failed: 'Failed', offline: 'Offline', busy: 'Busy', stopped: 'Stopped' }[this.#state] || row.status)
            : !done && row.asks
              ? 'Asks first'
              : ''
          const age = u.showTime && row.start && state !== 'pending' ? Math.max(0, Math.floor(((row.end || Date.now()) - row.start) / 1000)) + 's' : ''
          const inferKind = (log: { message: string; kind?: string }) => {
            const raw = (log.kind || '').trim().toLowerCase()
            if (raw === 'read' || raw === 'edit' || raw === 'cmd' || raw === 'test' || raw === 'info') return raw
            const m = log.message.toLowerCase()
            if (/\b(read|inspect|scan|search|list|check)\b/.test(m)) return 'read'
            if (/\b(edit|write|update|create|patch|fix|save|bump)\b/.test(m)) return 'edit'
            if (/\b(test|verify|typecheck|lint|build)\b/.test(m)) return 'test'
            if (/\b(run|exec|commit|push|pull|fetch|restart)\b/.test(m)) return 'cmd'
            return 'info'
          }
          const kindStyle: Record<string, { label: string; color: string }> = {
            read: { label: 'READ', color: '#38bdf8' },
            edit: { label: 'EDIT', color: '#3fd07a' },
            cmd: { label: 'CMD', color: '#f59e0b' },
            test: { label: 'TEST', color: '#a78bfa' },
            info: { label: 'STEP', color: '#46d4bb' },
          }
          const logs =
            active || (done && !this.#collapsed.has(i))
              ? row.logs
                  .map((log, logIndex) => {
                    const kind = inferKind(log)
                    const meta = kindStyle[kind] || kindStyle.info
                    const relSec = log.ts && row.start ? Math.max(0, Math.round((log.ts - row.start) / 1000)) : 0
                    const relLabel = log.ts && row.start ? `+${relSec}s` : ''
                    return (
                      '<div class="log" data-log="' +
                      logIndex +
                      '"' +
                      (log.arrived || done ? '' : ' data-unreached') +
                      '><i></i><div class="log-main"><div class="log-left"><span class="log-kind" style="--kind-color:' +
                      meta.color +
                      '">' +
                      meta.label +
                      '</span><span>' +
                      esc(log.message) +
                      '</span></div><div class="log-meta">' +
                      (log.path
                        ? '<code' + (log.path === 'you' ? ' class="by-you"' : '') + '>' + esc(log.path) + '</code>'
                        : '') +
                      (relLabel ? '<span class="log-time">' + relLabel + '</span>' : '') +
                      '</div></div>' +
                      (log.detail ? '<div class="log-detail">' + esc(log.detail) + '</div>' : '') +
                      '</div>'
                    )
                  })
                  .join('')
              : ''
          const alert = active ? this.#bubble(this.#state) : ''
          return (
            '<li><div class="row" data-state="' +
            state +
            '" style="--tag:' +
            trim +
            '"><button type="button" class="node" data-row="' +
            i +
            '" data-state="' +
            state +
            '"' +
            (!done && row.asks ? ' data-asks' : '') +
            ' aria-label="' +
            esc(row.label + (done ? ', completed' : '')) +
            '">' +
            (done ? '✓' : state === 'pending' && row.asks ? '·' : ['active', 'waiting', 'approval', 'failed'].includes(state) ? '<i></i>' : state === 'stopped' ? '▪' : '') +
            '</button><span class="row-name">' +
            esc(row.label) +
            '</span><span class="tag"' +
            (!active && row.asks && !done ? ' style="--tag:var(--wp-warning)"' : '') +
            '>' +
            esc(rowStatus) +
            '</span><span class="age"' +
            (active ? ' data-live-age' : '') +
            '>' +
            age +
            '</span></div>' +
            (logs || alert ? '<div class="logs">' + logs + alert + '</div>' : '') +
            '</li>'
          )
        })
        .join('')

      const previous = stage.querySelector('article')
      const priorRows = [...stage.querySelectorAll('.row')].map((row) => ({
        top: row.getBoundingClientRect().top,
        color: getComputedStyle(row.querySelector('.row-name')!).color,
        border: getComputedStyle(row.querySelector('.node')!).borderColor,
        state: (row as HTMLElement).dataset.state,
      }))
      const oldProgress = previous?.querySelector('.progress')
      const previousLogBlocks = [...stage.querySelectorAll('li > .logs')].map((el) => ({
        el,
        index: [...el.parentElement!.parentElement!.children].filter((x) => x.tagName === 'LI').indexOf(el.parentElement!),
        bounds: el.getBoundingClientRect(),
        alert: el.querySelector('.alert'),
        alertBounds: el.querySelector('.alert')?.getBoundingClientRect(),
      }))
      const cardBounds = previous?.getBoundingClientRect()
      const priorAlert = stage.querySelector('.alert')?.textContent
      const priorStatus = stage.querySelector('.status > span')?.textContent
      const priorHeight = previous?.getBoundingClientRect().height || 0

      stage.innerHTML =
        '<article' +
        (light ? ' class="light"' : '') +
        '><header><h1>' +
        esc(this.#title) +
        '</h1><div class="tools"><span class="clock">' +
        (u.showTime ? timeText(Date.now() - this.#start) : '') +
        '</span><button type="button" data-action="' +
        (paused && this.#state === 'stopped' ? 'resume' : terminal ? 'restart' : 'stop') +
        '" aria-label="' +
        (paused && this.#state === 'stopped' ? 'Resume' : terminal ? 'Replay' : 'Stop') +
        '">' +
        (paused && this.#state === 'stopped' ? '▶' : terminal ? '⟲' : '■') +
        '</button></div></header><div class="status">Run ' +
        esc(this.#run) +
        ' · <span style="color:' +
        (waiting || fault ? tag : 'inherit') +
        '">' +
        esc(statusText) +
        '</span></div><div class="progress" aria-label="Run progress">' +
        pieces +
        '</div><ol class="list"><svg aria-hidden="true"></svg>' +
        rows +
        '</ol></article>'

      const article = stage.querySelector('article')!
      if (oldProgress && oldProgress.querySelectorAll('.segment').length === this.#data.length) {
        article.querySelector('.progress')?.replaceWith(oldProgress)
      }
      this.#scheduleProgress()
      const isLite = this.classList.contains('wp-lite') || (typeof document !== 'undefined' && document.documentElement.classList.contains('tc-hybrid-lite'))
      if (previous && !isLite && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const duration = limits(u.duration, 0, 1000)
        const height = article.getBoundingClientRect().height
        const scale = height / Math.max(1, article.offsetHeight)
        const ease = 'cubic-bezier(.22,.66,.32,1)'
        const shrinking = height < priorHeight - 1
        const growth = this.#trailGrowth
        const opening = height > priorHeight + 1 && growth?.step === this.#current && growth.openUntil === undefined
        const openTime = opening && duration > 0 ? limits(duration * 0.93 + ((height - priorHeight) / scale) * 0.6, 320, 620) : 0
        if (opening && growth) growth.openUntil = performance.now() + openTime * 0.6
        const layoutRows = [...article.querySelectorAll('.list > li')]
        const isDeparting = ({ index, alert }: { index: number; alert: Element | null }) => {
          const next = layoutRows[index]?.querySelector('.logs')
          return !next || (alert && alert.textContent !== next.querySelector('.alert')?.textContent)
        }
        const retracting = shrinking && previousLogBlocks.some(isDeparting)
        const foldTime = this.#foldDuration()
        const overlapStart = foldTime * 0.55
        const waitForBranch = retracting ? (this.#retiring ? Math.max(0, overlapStart - (performance.now() - (this.#retiring.at || 0))) : overlapStart) : 0
        const settle: KeyframeAnimationOptions = {
          duration: opening ? openTime : retracting ? Math.max(duration, 440) : duration,
          delay: waitForBranch,
          easing: opening || retracting ? 'cubic-bezier(.39,0,.29,1)' : ease,
          fill: 'both',
        }
        for (const [i, row] of [...article.querySelectorAll('.row')].entries()) {
          const old = priorRows[i]
          if (!old) continue
          const move = (old.top - row.getBoundingClientRect().top) / scale
          if (Number.isFinite(move) && Math.abs(move) > 0.4) {
            const slide = row.parentElement!.animate([{ transform: 'translateY(' + move + 'px)' }, { transform: 'none' }], settle)
            slide.onfinish = () => slide.cancel()
          }
          if (old.state !== (row as HTMLElement).dataset.state) {
            const name = row.querySelector('.row-name')!
            const node = row.querySelector('.node')!
            name.animate([{ color: old.color }, { color: getComputedStyle(name).color }], { duration, easing: ease })
            node.animate([{ borderColor: old.border }, { borderColor: getComputedStyle(node).borderColor }], { duration, easing: ease })
            if ((row as HTMLElement).dataset.state === 'done') {
              node.animate([{ color: 'transparent' }, { color: getComputedStyle(node).color }], { duration: duration * 0.65, easing: ease })
            }
          }
        }
        for (const { el, index, bounds, alert, alertBounds } of previousLogBlocks) {
          const next = layoutRows[index]?.querySelector('.logs')
          const outgoing = !next ? el : alert && alert.textContent !== next.querySelector('.alert')?.textContent ? alert : null
          if (!outgoing || !cardBounds) continue
          const rect = outgoing === alert && alertBounds ? alertBounds : bounds
          const ghost = outgoing.cloneNode(true) as HTMLElement
          ghost.inert = true
          ghost.setAttribute('aria-hidden', 'true')
          ghost.querySelectorAll('i,.wp-caret').forEach((dot) => dot.remove())
          ghost.classList.add('wp-departing')
          ghost.style.transformOrigin = 'top center'
          Object.assign(ghost.style, {
            left: (rect.left - cardBounds.left) / scale + 'px',
            top: (rect.top - cardBounds.top) / scale + 'px',
            width: rect.width / scale + 'px',
          })
          article.append(ghost)
          ghost.animate(
            [
              { opacity: 1, transform: 'translateY(0) scaleY(1)' },
              { opacity: 0.64, transform: 'translateY(-2px) scaleY(.94)', offset: 0.5 },
              { opacity: 0, transform: 'translateY(-6px) scaleY(.86)' },
            ],
            { duration: retracting ? foldTime : duration * 0.68, easing: 'cubic-bezier(.42,0,.32,1)', fill: 'both' }
          ).onfinish = () => ghost.remove()
        }
        for (const entry of article.querySelectorAll('.list .log:not([data-unreached])')) {
          const index = Number((entry.closest('li')?.querySelector('.node') as HTMLElement | null)?.dataset.row)
          const log = this.#data[index]?.logs[Number((entry as HTMLElement).dataset.log)]
          if (log?.arrivedAt) this.#typeLog(entry as HTMLElement, performance.now() - log.arrivedAt)
        }
        const nextStatus = article.querySelector('.status > span')
        if (nextStatus && priorStatus && nextStatus.textContent !== priorStatus) {
          nextStatus.animate([{ opacity: 0.38 }, { opacity: 1 }], { duration: duration * 0.6, easing: ease })
        }
        const alertEl = article.querySelector('.alert')
        if (alertEl && !alertEl.hasAttribute('data-unreached') && alertEl.textContent !== priorAlert) {
          alertEl.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], {
            duration: duration * 0.85,
            easing: ease,
          })
        }
        cancelAnimationFrame(this.#motionFrame)
        const remainingOpen = Math.max(0, (growth?.openUntil ?? 0) - performance.now())
        const until = performance.now() + Math.max((Number(settle.delay) || 0) + (Number(settle.duration) || 0) + 32, remainingOpen + 650, 660)
        let lastTrail = 0
        const follow = (now: number) => {
          if (now - lastTrail >= 30 || now >= until) {
            lastTrail = now
            this.#trail()
          }
          if (now < until) this.#motionFrame = requestAnimationFrame(follow)
        }
        this.#motionFrame = requestAnimationFrame(follow)
      }
      cancelAnimationFrame(this.#frame)
      this.#frame = requestAnimationFrame(() => {
        this.#trail()
        this.#tick()
      })
    }

    #scheduleProgress() {
      if (this.#progressFrame) return
      this.#progressFrame = requestAnimationFrame(this.#renderProgress)
    }

    #renderProgress = (now: number) => {
      this.#progressFrame = 0
      const track = this.shadowRoot?.querySelector('.progress') as HTMLElement | null
      const bars = track && [...track.querySelectorAll('.segment')]
      if (!track || !bars?.length || !track.clientWidth) return
      const segments = bars.map((el) => {
        const htmlEl = el as HTMLElement
        return { x: htmlEl.offsetLeft, w: htmlEl.offsetWidth, bar: htmlEl.firstElementChild as HTMLElement }
      })
      const active = segments[this.#current] || segments.at(-1)!
      const target = this.#state === 'done' ? segments.at(-1)!.x + segments.at(-1)!.w : active.x + active.w * this.#fill
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      const delta = this.#progressTime ? limits(now - this.#progressTime, 8, 34) : 16
      const distance = target - this.#progressPosition
      const moving = !reduced && Math.abs(distance) > 0.06
      this.#progressPosition = moving ? this.#progressPosition + distance * (1 - Math.exp(-delta / 82)) : target
      this.#progressTime = moving ? now : 0
      const tone =
        this.#state === 'waiting' || this.#state === 'approval'
          ? 'var(--wp-warning)'
          : this.#state === 'failed'
            ? 'var(--wp-error)'
            : this.#state === 'running' || this.#state === 'done'
              ? 'var(--wp-accent)'
              : 'var(--wp-secondary)'
      for (const [i, { x, w, bar }] of segments.entries()) {
        bar.style.setProperty('--fill', String(limits((this.#progressPosition - x) / Math.max(0.1, w), 0, 1)))
        bar.style.setProperty('--tone', i === this.#current ? tone : 'var(--wp-accent)')
        bars[i].toggleAttribute('data-waiting', i === this.#current && (this.#state === 'waiting' || this.#state === 'approval'))
      }
      const head = track.querySelector('.progress-head') as HTMLElement | null
      if (head) {
        head.style.transform = 'translate(' + this.#progressPosition + 'px,-50%) translateX(-50%)'
        head.style.backgroundColor = tone
      }
      track.toggleAttribute('data-moving', this.#progressPosition > 1 && (this.#state !== 'done' || moving))
      if (moving) this.#scheduleProgress()
    }

    #foldDuration() {
      return this.#settings.duration > 0 ? limits(this.#settings.duration * 0.8, 200, 440) : 0
    }

    #trail() {
      const list = this.shadowRoot?.querySelector('.list') as HTMLElement | null
      const svg = list?.querySelector('svg')
      if (!list || !svg || !list.clientWidth) return
      const namespace = 'http://www.w3.org/2000/svg'
      const rect = list.getBoundingClientRect()
      const nodes = [...list.querySelectorAll('.node')]
      const now = performance.now()
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      const point = (el: Element) => {
        const r = el.getBoundingClientRect()
        return { x: r.left + r.width / 2 - rect.left, y: r.top + r.height / 2 - rect.top }
      }
      svg.setAttribute('width', String(list.clientWidth))
      svg.setAttribute('height', String(list.clientHeight))
      svg.setAttribute('viewBox', '0 0 ' + rect.width + ' ' + rect.height)
      let head = svg.querySelector('.trail-head') as SVGCircleElement | null
      if (!head) {
        head = document.createElementNS(namespace, 'circle')
        head.classList.add('trail-head')
        head.setAttribute('r', '2.85')
        svg.append(head)
      }
      for (const el of svg.querySelectorAll('path,.trail-child')) el.remove()
      const line = (d: string, tone: string, role: string) => {
        const element = document.createElementNS(namespace, 'path')
        element.setAttribute('d', d)
        element.setAttribute('fill', 'none')
        element.setAttribute('stroke', tone)
        element.setAttribute('stroke-width', role === 'track' ? '1.65' : '1.9')
        element.setAttribute('stroke-linecap', 'round')
        element.dataset.role = role
        svg.insertBefore(element, head)
        return element
      }
      const curve = (from: { x: number; y: number }, to: { x: number; y: number }) => {
        if (Math.abs(from.x - to.x) < 0.25) return ' L ' + to.x + ' ' + to.y
        const mid = (from.y + to.y) / 2
        return ' C ' + from.x + ' ' + mid + ' ' + to.x + ' ' + mid + ' ' + to.x + ' ' + to.y
      }
      const returnToParent = (from: { x: number; y: number }, to: { x: number; y: number }) => {
        const separation = Math.abs(from.x - to.x)
        const available = to.y - from.y
        if (separation < 0.25 || available < 5) return curve(from, to)
        const depth = Math.min(59, separation * 1.62, available * 0.69)
        const turn = to.y - depth
        return ' L ' + from.x + ' ' + turn + ' C ' + from.x + ' ' + (turn + depth * 0.48) + ' ' + to.x + ' ' + (to.y - depth * 0.48) + ' ' + to.x + ' ' + to.y
      }
      const ease = (t: number) => {
        const c = limits(t, 0, 1)
        return c * c * (3 - 2 * c)
      }
      const handoff = this.#handoff
      const duration = Math.max(280, Math.min(430, this.#settings.duration))
      const transitTime = handoff?.duration ?? duration
      const transfer = !reduced && !!handoff && (!!handoff.preparing || now - handoff.at < transitTime)
      const advance = transfer && handoff ? ease((now - handoff.at) / transitTime) : 1
      const retiring = this.#retiring
      const foldTime = this.#foldDuration()
      const folding = !reduced && !!retiring && now - (retiring.at || 0) < foldTime
      list.toggleAttribute('data-folding', Boolean(folding))
      let tip: { x: number; y: number } | null = null
      let landed = false
      for (const [i, node] of nodes.entries()) {
        const a = point(node)
        const b = nodes[i + 1] ? point(nodes[i + 1]) : null
        const logs = [...node.closest('li')!.querySelectorAll('.logs > * > i')]
        const dots = logs.map(point)
        if (!dots.length && b && folding && retiring && retiring.index === i) {
          const t = ease((now - (retiring.at || 0)) / foldTime)
          const span = Math.max(2, b.y - a.y)
          const last = retiring.dots.at(-1)?.y || 1
          for (const dot of retiring.dots) {
            const x = a.x + dot.x * (1 - t)
            const y = a.y + dot.y * (1 - t) + span * (dot.y / (last + 24)) * t
            dots.push({ x, y: limits(y, a.y + 0.1, b.y - 0.1) })
          }
        }
        const takeoff = transfer && handoff && i === handoff.from && b
        const accents = this.#state === 'done' || i <= this.#current
        let d = 'M ' + a.x + ' ' + a.y
        let end = a
        const anchors: string[] = []
        const growth = this.#trailGrowth
        const extending = !reduced && growth?.step === i && i === this.#current && dots.length > 0
        for (const dot of dots) {
          d += curve(end, dot)
          end = dot
          anchors.push(d)
        }
        if (takeoff && handoff?.origin && !dots.length && b) {
          const bend = {
            x: handoff.origin.x + (a.x - handoff.origin.x) * advance,
            y: handoff.origin.y + (b.y - handoff.origin.y) * advance,
          }
          d += curve(a, bend)
          end = bend
        }
        const complete = i < this.#current || this.#state === 'done'
        const route = b ? d + returnToParent(end, b) : d
        const guide = b || dots.length ? line(route, 'var(--wp-line)', 'track') : null
        if (takeoff && b) {
          const ink = line(route, 'var(--wp-accent)', 'active')
          const length = ink.getTotalLength()
          const tail = returnToParent(end, b)
          const measuring = document.createElementNS(namespace, 'path')
          measuring.setAttribute('d', 'M ' + end.x + ' ' + end.y + tail)
          const remaining = measuring.getTotalLength()
          const shown = length - remaining * (1 - advance)
          ink.style.strokeDasharray = length + ' ' + length
          ink.style.strokeDashoffset = String(length - shown)
          tip = ink.getPointAtLength(shown)
          for (const [j, marker] of logs.entries()) this.#arrive(svg, head, marker, dots[j], i, reduced)
          continue
        }
        if (complete) {
          if (b || dots.length) line(route, 'var(--wp-accent)', 'active')
          for (const [j, marker] of logs.entries()) this.#arrive(svg, head, marker, dots[j], i, true)
          continue
        }
        if (!accents || i !== this.#current || transfer) continue
        tip = end
        if (dots.length) {
          const ink = line(d, 'var(--wp-accent)', 'active')
          const length = ink.getTotalLength()
          const start = extending && growth ? limits(growth.from, 0, length) : length
          const launch = extending && growth ? Math.max(growth.at, growth.openUntil ?? 0) : now
          const travelTime = limits(250 + (length - start) * 2.1, 270, 465)
          const t = extending ? ease((now - launch) / travelTime) : 1
          if (!reduced && extending && now < launch) list.setAttribute('data-opening', '')
          else if (i === this.#current) list.removeAttribute('data-opening')
          const shown = start + (length - start) * t
          if (t < 1) {
            ink.style.strokeDasharray = length + ' ' + length
            ink.style.strokeDashoffset = String(length - shown)
          }
          this.#trailDistance = shown
          tip = ink.getPointAtLength(shown)
          if (t < 1 && guide) {
            if (b) guide.setAttribute('d', 'M ' + tip.x + ' ' + tip.y + returnToParent(tip, b))
            else guide.style.opacity = '0'
          }
          const probe = document.createElementNS(namespace, 'path')
          for (const [j, marker] of logs.entries()) {
            const child = marker.parentElement!
            if (child.hasAttribute('data-unreached') && j !== logs.length - 1) {
              probe.setAttribute('d', anchors[j])
              if (shown + 0.02 < probe.getTotalLength()) continue
            } else if (child.hasAttribute('data-unreached') && t < 1 && length - shown > 0.02) continue
            this.#arrive(svg, head, marker, dots[j], i, reduced)
          }
          landed = t >= 1
        } else {
          this.#trailDistance = 0
        }
      }
      const visible = !!tip && !reduced && ['running', 'waiting', 'approval'].includes(this.#state)
      const origin = nodes[this.#current] ? point(nodes[this.#current]) : null
      list.toggleAttribute('data-head-on-root', !!(visible && origin && tip && Math.hypot(tip.x - origin.x, tip.y - origin.y) < 4))
      head.style.opacity = visible ? (landed ? '.24' : '1') : '0'
      if (tip) {
        this.#trailTip = { x: tip.x, y: tip.y }
        head.setAttribute('cx', String(tip.x))
        head.setAttribute('cy', String(tip.y))
      }
      head.style.fill = this.#state === 'waiting' || this.#state === 'approval' ? 'var(--wp-warning)' : 'var(--wp-accent)'
    }

    #typeLog(entry: HTMLElement, elapsed = 0) {
      const text = entry.querySelector('.log-left > span:last-child') || entry.querySelector('span')
      const code = entry.querySelector('code')
      const value = text?.textContent
      if (!text || !value || elapsed >= 770 || text.childElementCount) return
      const letters = Array.from(value)
      const interval = limits(545 / letters.length, 9, 28)
      const fade = 145
      const duration = (letters.length - 1) * interval + fade
      if (elapsed >= duration + 120) return
      const chars = letters.map((letter) => {
        const item = document.createElement('span')
        item.textContent = letter
        return item
      })
      text.replaceChildren(...chars)
      const curve = 'cubic-bezier(.27,0,.30,1)'
      for (const [i, char] of chars.entries()) {
        const animation = char.animate([{ opacity: 0, filter: 'blur(1.4px)' }, { opacity: 1, filter: 'blur(0)' }], {
          duration: fade,
          delay: i * interval,
          fill: 'backwards',
          easing: curve,
        })
        animation.currentTime = elapsed
      }
      if (code) {
        const suffix = code.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: duration - fade * 0.65, fill: 'backwards', easing: curve })
        suffix.currentTime = elapsed
      }
      if (elapsed >= duration || !entry.offsetWidth) return
      const line = entry.getBoundingClientRect()
      const scale = line.width / entry.offsetWidth
      const caret = document.createElement('b')
      caret.className = 'wp-caret'
      caret.style.left = '0'
      caret.style.top = '0'
      entry.append(caret)
      const keys = chars.map((char, i) => {
        const rect = char.getBoundingClientRect()
        return { offset: i / chars.length, transform: 'translate(' + (rect.left - line.left) / scale + 'px,' + (rect.top - line.top) / scale + 'px)' }
      })
      const last = chars.at(-1)!.getBoundingClientRect()
      keys.push({ offset: 1, transform: 'translate(' + (last.right - line.left) / scale + 'px,' + (last.top - line.top) / scale + 'px)' })
      const cursor = caret.animate(keys, { duration: Math.max(1, letters.length * interval), fill: 'both', easing: 'steps(' + letters.length + ',end)' })
      cursor.currentTime = elapsed
      cursor.onfinish = () => caret.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).finished.then(() => caret.remove())
    }

    #arrive(svg: SVGSVGElement, head: SVGCircleElement, marker: Element, point: { x: number; y: number }, index: number, reduced: boolean) {
      const entry = marker.parentElement as HTMLElement
      const isPrompt = entry.hasAttribute('data-prompt')
      const log = this.#data[index]?.logs[Number(entry.dataset.log)]
      const source = isPrompt ? this.#query : log
      if (entry.hasAttribute('data-unreached')) {
        entry.removeAttribute('data-unreached')
        entry.inert = false
        if (source) {
          source.arrived = true
          source.arrivedAt = performance.now()
        }
        if (!reduced) {
          if (isPrompt) {
            entry.animate([{ opacity: 0, transform: 'translateY(-3px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' })
          } else {
            this.#typeLog(entry)
          }
        }
      }
      const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      ring.classList.add('trail-child')
      ring.setAttribute('cx', String(point.x))
      ring.setAttribute('cy', String(point.y))
      const age = source?.arrivedAt ? performance.now() - source.arrivedAt : 200
      const arrival = reduced ? 1 : limits(age / 160, 0, 1)
      const scale = 1 - (1 - arrival) ** 2
      ring.setAttribute('r', String(2.2 + ((isPrompt ? 3.6 : 3.1) - 2.2) * scale))
      ring.style.opacity = String(scale)
      if (arrival < 1) {
        ring.style.filter = 'drop-shadow(0 0 4px color-mix(in srgb,' + (isPrompt ? 'var(--wp-warning)' : 'var(--wp-accent)') + ' ' + Math.round(72 * (1 - arrival)) + '%,transparent))'
      }
      ring.setAttribute('fill', isPrompt ? 'var(--wp-warning)' : 'var(--wp-card)')
      ring.setAttribute('stroke', isPrompt ? 'var(--wp-warning)' : 'var(--wp-accent)')
      svg.insertBefore(ring, head)
    }

    #effect(index: number) {
      const s = this.#settings
      if (!s.effect || matchMedia('(prefers-reduced-motion: reduce)').matches) return 0
      const article = this.shadowRoot?.querySelector('article')
      const row = article?.querySelectorAll('.row')[index]
      if (!article || !row || !article.offsetWidth) return 0
      const scale = article.getBoundingClientRect().width / article.offsetWidth
      const a = article.getBoundingClientRect()
      const r = row.getBoundingClientRect()
      const nodeEl = row.querySelector('.node')
      if (!nodeEl) return 0
      const node = nodeEl.getBoundingClientRect()
      const logs = row.nextElementSibling?.getBoundingClientRect()
      const top = Math.max(0, (r.top - a.top) / scale - s.stepRoom * 0.46)
      const bottom = ((logs?.bottom || r.bottom) - a.top) / scale
      const speed = Math.max(0.25, s.speed)
      const delay = Math.max(0, s.delay)
      const sweep = 590 / speed
      const impact = 375 / speed
      const band = document.createElement('div')
      band.className = 'wp-sweep'
      Object.assign(band.style, { top: top + 'px', height: bottom - top + s.stepRoom * 0.15 + 'px', borderRadius: s.stepCorner + 'px' })
      band.style.setProperty('--wp-hue', s.hue * 360 + 'deg')
      const ray = document.createElement('i')
      band.append(ray)
      article.append(band)
      const strength = limits(s.strength, 0, 2)
      ray.style.filter = 'hue-rotate(' + s.hue * 360 + 'deg) saturate(' + s.saturation + ')'
      ray.animate(
        [
          { left: '-8%', opacity: 0 },
          { left: '1%', opacity: strength, offset: 0.14 },
          { left: '83%', opacity: strength * 0.85, offset: 0.79 },
          { left: '106%', opacity: 0 },
        ],
        { duration: sweep, delay: delay + 70, easing: 'cubic-bezier(.28,.48,.45,1)', fill: 'both' }
      ).onfinish = () => band.remove()
      const flash = document.createElement('i')
      flash.className = 'wp-flash'
      Object.assign(flash.style, {
        left: (node.left + node.width / 2 - a.left) / scale + 'px',
        top: (node.top + node.height / 2 - a.top) / scale + 'px',
        color: s.flash,
        width: 126 + s.cardRoom * 0.95 + 'px',
        height: 126 + s.cardRoom * 0.95 + 'px',
      })
      article.append(flash)
      flash.animate(
        [
          { opacity: 0, transform: 'translate(-50%,-50%) scale(.32)' },
          { opacity: strength, transform: 'translate(-50%,-50%) scale(.83)', offset: 0.22 },
          { opacity: 0, transform: 'translate(-50%,-50%) scale(1.15)' },
        ],
        { duration: impact, delay, easing: 'ease-out', fill: 'both' }
      ).onfinish = () => flash.remove()
      return delay + sweep + 70
    }
  }

  customElements.define('agent-waypoints', WaypointsElement)
}

type WaypointsElementHandle = HTMLElement & {
  settings: Partial<typeof BASE_SETTINGS>
  begin: (config: { title?: string; run?: string; steps?: Array<{ id?: string; label?: string }> }) => void
  finishStep: () => number
  step: (index: number, status?: string, animate?: boolean) => void
  progress: (value: number) => void
  log: (message: string, path?: string, meta?: { detail?: string; kind?: string; ts?: number }) => void
  ask: (message: string, choices?: string[]) => Promise<string | null>
  confirm: (message: string, approve?: string, deny?: string) => Promise<string | null>
  fail: (message?: string) => void
  offline: (message?: string, seconds?: number) => void
  busy: (message?: string, seconds?: number) => void
  stop: () => void
  resume: () => void
  done: (message?: string) => void
}

function overallToStepFill(progress: number, stepIndex: number, stepCount: number): number {
  if (stepCount <= 0) return 0
  return limits(progress * stepCount - stepIndex, 0, 1)
}

export function WaypointsCard({
  agent,
  onAction,
}: {
  agent: WaypointsAgentState
  onAction: (action: 'answer' | 'stop' | 'resume' | 'retry' | 'restart', value?: string) => void
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const wpRef = useRef<WaypointsElementHandle | null>(null)
  const syncRef = useRef<SyncSnapshot | null>(null)
  const logTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([])
  const onActionRef = useRef(onAction)
  onActionRef.current = onAction

  const clearLogTimers = () => {
    for (const t of logTimersRef.current) clearTimeout(t)
    logTimersRef.current = []
  }

  useEffect(() => {
    registerWaypointsElement()
    const host = hostRef.current
    if (!host) return
    const wp = document.createElement('agent-waypoints') as WaypointsElementHandle
    wpRef.current = wp
    syncRef.current = null
    host.replaceChildren(wp)

    const handleAnswer = (e: Event) => {
      const detail = (e as CustomEvent<{ value?: string }>).detail
      onActionRef.current('answer', detail?.value || 'Approved')
    }
    const handleStop = () => onActionRef.current('stop')
    const handleResume = () => onActionRef.current('resume')
    const handleRetry = () => onActionRef.current('retry')
    const handleRestart = () => onActionRef.current('restart')

    wp.addEventListener('answer', handleAnswer)
    wp.addEventListener('stop', handleStop)
    wp.addEventListener('resume', handleResume)
    wp.addEventListener('retry', handleRetry)
    wp.addEventListener('restart', handleRestart)

    return () => {
      clearLogTimers()
      wp.removeEventListener('answer', handleAnswer)
      wp.removeEventListener('stop', handleStop)
      wp.removeEventListener('resume', handleResume)
      wp.removeEventListener('retry', handleRetry)
      wp.removeEventListener('restart', handleRestart)
      host.replaceChildren()
      wpRef.current = null
      syncRef.current = null
    }
  }, [agent.id])

  useEffect(() => {
    const wp = wpRef.current
    if (!wp) return

    const nextAccent = agent.color || '#42aaff'
    if (wp.settings.accent !== nextAccent) {
      wp.settings = { accent: nextAccent }
    }

    const runKey = `${agent.id}:${agent.runId || agent.title}:${agent.startedAt}`
    const stepCount = agent.steps.length
    const fill = overallToStepFill(agent.progress, agent.currentStep, stepCount)
    const queryKey = agent.query
      ? `${agent.query.kind}:${agent.query.message}:${agent.query.choices.join('|')}`
      : ''
    const prev = syncRef.current

    const applyQueryOrTerminal = () => {
      if (agent.query) {
        if (agent.query.kind === 'approval') {
          void wp.confirm(
            agent.query.message,
            agent.query.choices[0] || 'Approve',
            agent.query.choices[1] || 'Deny'
          )
        } else {
          void wp.ask(agent.query.message, agent.query.choices)
        }
        return
      }
      if (agent.state === 'done') {
        wp.done(agent.notice || 'Complete')
      } else if (agent.state === 'failed') {
        wp.fail(agent.notice || 'This step could not be completed.')
      } else if (agent.state === 'offline') {
        const secs = Math.max(1, Math.ceil((agent.retryAt - Date.now()) / 1000)) || 5
        wp.offline(agent.notice || 'No connection.', secs)
      } else if (agent.state === 'busy') {
        const secs = Math.max(1, Math.ceil((agent.retryAt - Date.now()) / 1000)) || 5
        wp.busy(agent.notice || 'Model is busy.', secs)
      } else if (agent.state === 'stopped') {
        wp.stop()
      }
    }

    if (!prev || prev.runKey !== runKey || prev.stepsCount !== stepCount) {
      clearLogTimers()
      wp.begin({
        title: agent.title || 'Agent Run',
        run: agent.runId || '1',
        steps: agent.steps.map((s) => ({ id: s.id, label: s.label })),
      })
      for (let i = 0; i <= Math.min(agent.currentStep, Math.max(0, stepCount - 1)); i++) {
        if (i > 0) {
          wp.step(i, agent.steps[i]?.statusText || '', false)
        }
        const stepLogs = agent.steps[i]?.logs || []
        for (const l of stepLogs) {
          wp.log(l.message, l.path || '', { detail: l.detail, kind: l.kind, ts: l.ts })
        }
      }
      wp.progress(fill)
      applyQueryOrTerminal()
    } else {
      if (agent.currentStep > prev.stepIndex) {
        clearLogTimers()
        // Flush any logs that arrived on the previous step before advancing
        const prevStepLogs = agent.steps[prev.stepIndex]?.logs || []
        const prevSeen = prev.logCounts[prev.stepIndex] ?? 0
        for (let k = prevSeen; k < prevStepLogs.length; k++) {
          const item = prevStepLogs[k]
          wp.log(item.message, item.path || '', { detail: item.detail, kind: item.kind, ts: item.ts })
        }
        for (let i = prev.stepIndex + 1; i <= agent.currentStep; i++) {
          const animateStep = i === agent.currentStep
          wp.step(i, agent.steps[i]?.statusText || '', animateStep)
          const logs = agent.steps[i]?.logs || []
          logs.forEach((l, idx) => {
            if (animateStep) {
              const t = setTimeout(() => {
                wp.log(l.message, l.path || '', { detail: l.detail, kind: l.kind, ts: l.ts })
              }, 220 + idx * 140)
              logTimersRef.current.push(t)
            } else {
              wp.log(l.message, l.path || '', { detail: l.detail, kind: l.kind, ts: l.ts })
            }
          })
        }
      } else {
        const curLogs = agent.steps[agent.currentStep]?.logs || []
        const prevCount = prev.logCounts[agent.currentStep] ?? 0
        if (curLogs.length > prevCount) {
          for (let j = prevCount; j < curLogs.length; j++) {
            const logItem = curLogs[j]
            const offset = j - prevCount
            if (offset === 0) {
              wp.log(logItem.message, logItem.path || '', { detail: logItem.detail, kind: logItem.kind, ts: logItem.ts })
            } else {
              const t = setTimeout(() => {
                wp.log(logItem.message, logItem.path || '', { detail: logItem.detail, kind: logItem.kind, ts: logItem.ts })
              }, offset * 140)
              logTimersRef.current.push(t)
            }
          }
        }
      }

      if (Math.abs(fill - prev.fill) > 0.005 || agent.currentStep !== prev.stepIndex) {
        wp.progress(fill)
      }

      if (queryKey && queryKey !== prev.queryKey) {
        applyQueryOrTerminal()
      } else if (!queryKey && (agent.state !== prev.state || agent.notice !== prev.notice)) {
        if (agent.state === 'running' && prev.state !== 'running') {
          wp.resume()
        } else {
          applyQueryOrTerminal()
        }
      }
    }

    syncRef.current = {
      runKey,
      stepsCount: stepCount,
      stepIndex: agent.currentStep,
      fill,
      logCounts: agent.steps.map((s) => s.logs.length),
      state: agent.state,
      queryKey,
      notice: agent.notice,
    }
  }, [agent])

  return <div ref={hostRef} className="w-full" />
}
