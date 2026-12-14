import { Download, ShieldCheck, Smartphone } from 'lucide-react'

export default function InstallPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
      <div className="w-full max-w-lg rounded-[28px] border border-white/10 bg-card p-8 shadow-2xl">
        <div className="flex items-center gap-3 text-brand">
          <Smartphone className="size-6" />
          <span className="text-xs font-semibold uppercase tracking-[0.2em]">Tablet Kiosk Installer</span>
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight">TACTILE</h1>
        <p className="mt-2 text-sm text-white/60">
          Install the Android Kiosk Launcher to lock your tablet to the TACTILE control panel on startup and Home press.
        </p>

        <a
          href="/Tactile-Kiosk.apk"
          download="Tactile-Kiosk.apk"
          className="mt-6 flex w-full items-center justify-center gap-3 rounded-[18px] bg-brand px-6 py-4 text-base font-bold text-brand-foreground transition-transform active:scale-[0.98]"
        >
          <Download className="size-5" />
          Download APK
        </a>

        <div className="mt-6 space-y-2 rounded-[18px] bg-white/[0.04] p-4 text-xs text-white/70">
          <div className="flex items-center gap-2 font-semibold text-white">
            <ShieldCheck className="size-4 text-brand" />
            Setup &amp; Exit Info
          </div>
          <p>1. Tap the downloaded APK and allow installing unknown apps.</p>
          <p>2. Open TACTILE, press Home, and select <strong>TACTILE → Always</strong>.</p>
          <p>3. To exit kiosk mode: tap the <strong>bottom-right corner 7 times</strong>, enter PIN <code className="rounded bg-white/10 px-1.5 py-0.5 text-brand">000000</code>, and hold Unlock for 3 seconds.</p>
        </div>
      </div>
    </main>
  )
}
