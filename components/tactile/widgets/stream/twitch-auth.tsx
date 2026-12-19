'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, LogOut, ShieldCheck } from 'lucide-react'
import { getApiBase } from '@/lib/api'
import { useDevice } from '../../store'

export function TwitchAuthPanel() {
  const d = useDevice()
  const [clientId, setClientId] = useState('')
  const [connected, setConnected] = useState(false)
  const [login, setLogin] = useState('')
  const [deviceCode, setDeviceCode] = useState('')
  const [userCode, setUserCode] = useState('')
  const [verifyUrl, setVerifyUrl] = useState('https://www.twitch.tv/activate')
  const [statusMsg, setStatusMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const base = getApiBase()

  const loadStatus = async () => {
    try {
      const res = await fetch(`${base}/api/twitch/auth`, { cache: 'no-store', signal: AbortSignal.timeout(3500) })
      if (!res.ok) return
      const data = await res.json()
      if (data.clientId) setClientId(String(data.clientId))
      setConnected(Boolean(data.connected))
      setLogin(String(data.login || ''))
      if (data.connected && data.login && !d.twitchChannel) {
        d.set({ twitchChannel: String(data.login) })
      }
    } catch {}
  }

  useEffect(() => {
    void loadStatus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!deviceCode) return
    let stopped = false
    const poll = async () => {
      try {
        const res = await fetch(`${base}/api/twitch/auth/poll`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceCode }),
          signal: AbortSignal.timeout(5000),
        })
        const data = await res.json().catch(() => null)
        if (stopped || !data) return
        if (data.ok && data.connected) {
          setDeviceCode('')
          setUserCode('')
          setConnected(true)
          setLogin(String(data.login || ''))
          setStatusMsg('')
          if (data.login) d.set({ twitchChannel: String(data.login) })
          window.dispatchEvent(new Event('tactile:twitch-auth'))
          return
        }
        if (!data.pending && data.error) {
          setDeviceCode('')
          setUserCode('')
          setStatusMsg(String(data.error))
        }
      } catch {}
    }
    const id = setInterval(() => void poll(), 4000)
    return () => {
      stopped = true
      clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceCode])

  const startDeviceFlow = async () => {
    setBusy(true)
    setStatusMsg('')
    try {
      const res = await fetch(`${base}/api/twitch/auth/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: clientId.trim() }),
        signal: AbortSignal.timeout(6000),
      })
      const data = await res.json().catch(() => null)
      if (!data?.ok) {
        setStatusMsg(data?.error || 'Could not start Twitch login')
        return
      }
      setDeviceCode(String(data.deviceCode))
      setUserCode(String(data.userCode))
      setVerifyUrl(String(data.verificationUri || 'https://www.twitch.tv/activate'))
    } catch {
      setStatusMsg('Network error starting Twitch login')
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy(true)
    try {
      const res = await fetch(`${base}/api/twitch/auth/logout`, { method: 'POST', signal: AbortSignal.timeout(4000) })
      if (!res.ok) {
        setStatusMsg('Could not disconnect Twitch')
        return
      }
      setConnected(false)
      setLogin('')
      setDeviceCode('')
      setUserCode('')
      window.dispatchEvent(new Event('tactile:twitch-auth'))
    } catch {
      setStatusMsg('Network error disconnecting Twitch')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-[10px] rounded-[14px] border border-[#9146ff]/30 bg-[#9146ff]/[0.07] p-[10px]">
      <div className="flex items-center justify-between gap-[8px]">
        <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/60">
          Twitch Account (Device Login)
        </span>
        {connected && (
          <span className="flex items-center gap-[4px] text-[11px] font-bold text-[#3fd07a]">
            <ShieldCheck className="size-[12px]" />@{login || 'connected'}
          </span>
        )}
      </div>

      {!connected ? (
        <>
          <div className="mt-[6px] flex items-center gap-[6px]">
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Twitch Client ID (Public App)"
              className="h-[34px] min-w-0 flex-1 rounded-[10px] border border-white/10 bg-black/35 px-[10px] text-[12px] text-white outline-none placeholder:text-white/35 focus:border-[#9146ff]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void startDeviceFlow()}
              className="h-[34px] shrink-0 rounded-[10px] bg-[#9146ff] px-[12px] text-[12px] font-bold text-white hover:brightness-110 disabled:opacity-60"
            >
              {busy ? '…' : 'Connect'}
            </button>
          </div>
          {userCode ? (
            <div className="mt-[8px] flex items-center justify-between gap-[8px] rounded-[10px] bg-black/40 px-[10px] py-[7px]">
              <div>
                <div className="text-[10px] text-white/50">Enter code on Twitch:</div>
                <div className="font-mono text-[15px] font-extrabold tracking-[0.14em] text-white">{userCode}</div>
              </div>
              <a
                href={verifyUrl}
                target="_blank"
                rel="noreferrer"
                className="flex shrink-0 items-center gap-[5px] rounded-[8px] bg-[#9146ff] px-[10px] py-[6px] text-[11px] font-bold text-white hover:brightness-110"
              >
                Activate <ExternalLink className="size-[11px]" />
              </a>
            </div>
          ) : (
            <div className="mt-[5px] text-[10px] text-white/40">
              Create a Public app at{' '}
              <a href="https://dev.twitch.tv/console/apps" target="_blank" rel="noreferrer" className="text-[#c9a3ff] underline">
                dev.twitch.tv/console/apps
              </a>{' '}
              and paste its Client ID.
            </div>
          )}
        </>
      ) : (
        <div className="mt-[6px] flex items-center justify-between gap-[8px]">
          <span className="text-[12px] text-white/75">Signed in &amp; ready to send chat as @{login}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void disconnect()}
            className="flex shrink-0 items-center gap-[5px] rounded-[9px] bg-white/[0.08] px-[10px] py-[5px] text-[11px] font-semibold text-white/80 hover:bg-[#f0504f]/25 hover:text-[#ff7b7b]"
          >
            <LogOut className="size-[11px]" />
            Disconnect
          </button>
        </div>
      )}

      {statusMsg && <div className="mt-[6px] text-[11px] text-[#ff7b7b]">{statusMsg}</div>}
    </div>
  )
}
