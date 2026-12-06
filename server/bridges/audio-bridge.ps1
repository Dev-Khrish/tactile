param(
  [string]$Command = "status",
  [string]$Target = "",
  [int]$Volume = -1,
  [string]$Mute = ""
)

$ErrorActionPreference = "SilentlyContinue"

$code = @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace TactileAudio {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumeratorComObject {}

    internal enum EDataFlow { eRender = 0, eCapture = 1, eAll = 2 }
    internal enum ERole { eConsole = 0, eMultimedia = 1, eCommunications = 2 }

    [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceCollection {
        int GetCount(out uint pcDevices);
        int Item(uint nDevice, out IMMDevice ppDevice);
    }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator {
        int EnumAudioEndpoints(EDataFlow dataFlow, int dwStateMask, out IMMDeviceCollection ppDevices);
        int GetDefaultAudioEndpoint(EDataFlow dataFlow, ERole role, out IMMDevice ppEndpoint);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice {
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        int OpenPropertyStore(int stgmAccess, out IPropertyStore ppProperties);
        int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
        int GetState(out int pdwState);
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct PROPERTYKEY {
        public Guid fmtid;
        public int pid;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct PROPVARIANT {
        public ushort vt;
        public ushort r1, r2, r3;
        public IntPtr p1;
        public IntPtr p2;
    }

    [Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPropertyStore {
        int GetCount(out int cProps);
        int GetAt(int iProp, out PROPERTYKEY pkey);
        int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
    }

    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr pNotify);
        int UnregisterControlChangeNotify(IntPtr pNotify);
        int GetChannelCount(out uint pnChannelCount);
        int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
        int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
        int GetMasterVolumeLevel(out float pfLevelDB);
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
        int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
        int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
        int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
    }

    [Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioMeterInformation {
        int GetPeakValue(out float pfPeak);
    }

    [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionManager2 {
        int GetAudioSessionControl(IntPtr AudioSessionGuid, int StreamFlags, out IntPtr SessionControl);
        int GetSimpleAudioVolume(IntPtr AudioSessionGuid, int StreamFlags, out IntPtr AudioVolume);
        int GetSessionEnumerator(out IAudioSessionEnumerator SessionEnum);
    }

    [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionEnumerator {
        int GetCount(out int SessionCount);
        int GetSession(int SessionCount, out IAudioSessionControl Session);
    }

    [Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionControl {
        int GetState(out int pRetVal);
        int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string Value, Guid EventContext);
        int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string Value, Guid EventContext);
        int GetGroupingParam(out Guid pRetVal);
        int SetGroupingParam(Guid Override, Guid EventContext);
        int RegisterAudioSessionNotification(IntPtr NewNotifications);
        int UnregisterAudioSessionNotification(IntPtr NewNotifications);
    }

    [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionControl2 {
        int GetState(out int pRetVal);
        int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string Value, Guid EventContext);
        int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string Value, Guid EventContext);
        int GetGroupingParam(out Guid pRetVal);
        int SetGroupingParam(Guid Override, Guid EventContext);
        int RegisterAudioSessionNotification(IntPtr NewNotifications);
        int UnregisterAudioSessionNotification(IntPtr NewNotifications);
        int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        int GetProcessId(out uint pRetVal);
        int IsSystemSoundsSession();
        int SetDuckingPreference(bool optOut);
    }

    [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ISimpleAudioVolume {
        int SetMasterVolume(float fLevel, Guid EventContext);
        int GetMasterVolume(out float pfLevel);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid EventContext);
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
    }

    public class SessionInfo {
        public string key;
        public string name;
        public int volume;
        public bool muted;
        public int peak;
    }

    public class AudioState {
        public string outputName = "Speakers";
        public int masterVolume = 50;
        public bool masterMuted = false;
        public int masterPeak = 0;
        public bool hasMic = false;
        public int micVolume = 80;
        public bool micMuted = false;
        public int micPeak = 0;
        public List<SessionInfo> sessions = new List<SessionInfo>();
    }

    public static class Bridge {
        static readonly Guid IID_IAudioEndpointVolume = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
        static readonly Guid IID_IAudioMeterInformation = new Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");
        static readonly Guid IID_IAudioSessionManager2 = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");

        static string GetDeviceName(IMMDevice dev) {
            try {
                IPropertyStore store;
                dev.OpenPropertyStore(0, out store);
                var pk = new PROPERTYKEY { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };
                PROPVARIANT pv;
                store.GetValue(ref pk, out pv);
                if (pv.vt == 31 && pv.p1 != IntPtr.Zero) {
                    return Marshal.PtrToStringUni(pv.p1) ?? "Speakers";
                }
            } catch {}
            return "Speakers";
        }

        public static AudioState GetStatus() {
            var state = new AudioState();
            var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());

            IMMDevice renderDev;
            if (enumerator.GetDefaultAudioEndpoint(EDataFlow.eRender, ERole.eMultimedia, out renderDev) == 0 && renderDev != null) {
                state.outputName = GetDeviceName(renderDev);
                object epObj;
                var gEp = IID_IAudioEndpointVolume;
                if (renderDev.Activate(ref gEp, 23, IntPtr.Zero, out epObj) == 0 && epObj != null) {
                    var ep = (IAudioEndpointVolume)epObj;
                    float lvl = 0; bool m = false;
                    ep.GetMasterVolumeLevelScalar(out lvl);
                    ep.GetMute(out m);
                    state.masterVolume = (int)Math.Round(lvl * 100);
                    state.masterMuted = m;
                }
                object mObj;
                var gMeter = IID_IAudioMeterInformation;
                if (renderDev.Activate(ref gMeter, 23, IntPtr.Zero, out mObj) == 0 && mObj != null) {
                    float pk = 0;
                    ((IAudioMeterInformation)mObj).GetPeakValue(out pk);
                    state.masterPeak = (int)Math.Round(pk * 100);
                }

                // Enumerate sessions across ALL active render devices so every app appears
                IMMDeviceCollection devCol;
                var seen = new HashSet<string>();
                if (enumerator.EnumAudioEndpoints(EDataFlow.eRender, 1, out devCol) == 0 && devCol != null) {
                    uint devCount = 0;
                    devCol.GetCount(out devCount);
                    for (uint d = 0; d < devCount; d++) {
                        IMMDevice dev;
                        if (devCol.Item(d, out dev) != 0 || dev == null) continue;
                        object smObj;
                        var gSm = IID_IAudioSessionManager2;
                        if (dev.Activate(ref gSm, 23, IntPtr.Zero, out smObj) != 0 || smObj == null) continue;
                        var sm = (IAudioSessionManager2)smObj;
                        IAudioSessionEnumerator sEnum;
                        if (sm.GetSessionEnumerator(out sEnum) != 0 || sEnum == null) continue;
                        int count = 0;
                        sEnum.GetCount(out count);
                        for (int i = 0; i < count; i++) {
                            IAudioSessionControl ctrl;
                            if (sEnum.GetSession(i, out ctrl) != 0 || ctrl == null) continue;
                            var ctrl2 = ctrl as IAudioSessionControl2;
                            if (ctrl2 == null) continue;
                            int sState = 0;
                            ctrl.GetState(out sState);
                            int sPeak = 0;
                            var meter = ctrl as IAudioMeterInformation;
                            if (meter != null) {
                                float p = 0;
                                meter.GetPeakValue(out p);
                                sPeak = (int)Math.Round(p * 100);
                            }
                            if (sState != 1 && sPeak == 0) continue;

                            uint pid = 0;
                            ctrl2.GetProcessId(out pid);
                            if (pid == 0) continue;
                            string procName = "";
                            try {
                                procName = Process.GetProcessById((int)pid).ProcessName;
                            } catch { continue; }
                            if (string.IsNullOrEmpty(procName)) continue;
                            string key = procName.ToLowerInvariant();
                            if (key == "audiodg" || key == "svchost" || key == "idle") continue;
                            if (seen.Contains(key)) continue;

                            var vol = ctrl as ISimpleAudioVolume;
                            if (vol == null) continue;
                            float sLvl = 1f; bool sMute = false;
                            vol.GetMasterVolume(out sLvl);
                            vol.GetMute(out sMute);

                            seen.Add(key);
                            state.sessions.Add(new SessionInfo {
                                key = key,
                                name = char.ToUpper(procName[0]) + procName.Substring(1),
                                volume = (int)Math.Round(sLvl * 100),
                                muted = sMute,
                                peak = sPeak
                            });
                        }
                    }
                }
            }

            IMMDevice micDev;
            if (enumerator.GetDefaultAudioEndpoint(EDataFlow.eCapture, ERole.eCommunications, out micDev) == 0 && micDev != null) {
                state.hasMic = true;
                object epObj;
                var gEp = IID_IAudioEndpointVolume;
                if (micDev.Activate(ref gEp, 23, IntPtr.Zero, out epObj) == 0 && epObj != null) {
                    var ep = (IAudioEndpointVolume)epObj;
                    float lvl = 0; bool m = false;
                    ep.GetMasterVolumeLevelScalar(out lvl);
                    ep.GetMute(out m);
                    state.micVolume = (int)Math.Round(lvl * 100);
                    state.micMuted = m;
                }
                object mObj;
                var gMeter = IID_IAudioMeterInformation;
                if (micDev.Activate(ref gMeter, 23, IntPtr.Zero, out mObj) == 0 && mObj != null) {
                    float pk = 0;
                    ((IAudioMeterInformation)mObj).GetPeakValue(out pk);
                    state.micPeak = (int)Math.Round(pk * 100);
                }
            }

            return state;
        }

        public static bool SetChannel(string target, int volume, string muteStr) {
            var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            string key = (target ?? "").ToLowerInvariant();
            if (key == "master") {
                IMMDevice renderDev;
                if (enumerator.GetDefaultAudioEndpoint(EDataFlow.eRender, ERole.eMultimedia, out renderDev) == 0 && renderDev != null) {
                    object epObj; var gEp = IID_IAudioEndpointVolume;
                    if (renderDev.Activate(ref gEp, 23, IntPtr.Zero, out epObj) == 0 && epObj != null) {
                        var ep = (IAudioEndpointVolume)epObj;
                        if (volume >= 0) ep.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, volume)) / 100f, Guid.Empty);
                        if (muteStr == "true" || muteStr == "false") ep.SetMute(muteStr == "true", Guid.Empty);
                        return true;
                    }
                }
                return false;
            }
            if (key == "mic") {
                IMMDevice micDev;
                if (enumerator.GetDefaultAudioEndpoint(EDataFlow.eCapture, ERole.eCommunications, out micDev) == 0 && micDev != null) {
                    object epObj; var gEp = IID_IAudioEndpointVolume;
                    if (micDev.Activate(ref gEp, 23, IntPtr.Zero, out epObj) == 0 && epObj != null) {
                        var ep = (IAudioEndpointVolume)epObj;
                        if (volume >= 0) ep.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, volume)) / 100f, Guid.Empty);
                        if (muteStr == "true" || muteStr == "false") ep.SetMute(muteStr == "true", Guid.Empty);
                        return true;
                    }
                }
                return false;
            }

            IMMDeviceCollection devCol;
            if (enumerator.EnumAudioEndpoints(EDataFlow.eRender, 1, out devCol) == 0 && devCol != null) {
                uint devCount = 0;
                devCol.GetCount(out devCount);
                bool updated = false;
                for (uint d = 0; d < devCount; d++) {
                    IMMDevice rDev;
                    if (devCol.Item(d, out rDev) != 0 || rDev == null) continue;
                    object smObj; var gSm = IID_IAudioSessionManager2;
                    if (rDev.Activate(ref gSm, 23, IntPtr.Zero, out smObj) != 0 || smObj == null) continue;
                    var sm = (IAudioSessionManager2)smObj;
                    IAudioSessionEnumerator sEnum;
                    if (sm.GetSessionEnumerator(out sEnum) != 0 || sEnum == null) continue;
                    int count = 0; sEnum.GetCount(out count);
                    for (int i = 0; i < count; i++) {
                        IAudioSessionControl ctrl;
                        if (sEnum.GetSession(i, out ctrl) != 0 || ctrl == null) continue;
                        var ctrl2 = ctrl as IAudioSessionControl2;
                        if (ctrl2 == null) continue;
                        uint pid = 0; ctrl2.GetProcessId(out pid);
                        if (pid == 0) continue;
                        string procName = "";
                        try { procName = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { continue; }
                        if (procName != key) continue;
                        var vol = ctrl as ISimpleAudioVolume;
                        if (vol == null) continue;
                        if (volume >= 0) vol.SetMasterVolume(Math.Max(0, Math.Min(100, volume)) / 100f, Guid.Empty);
                        if (muteStr == "true" || muteStr == "false") vol.SetMute(muteStr == "true", Guid.Empty);
                        updated = true;
                    }
                }
                return updated;
            }
            return false;
        }
    }
}
"@

Add-Type -TypeDefinition $code -Language CSharp

if ($Command -eq "set") {
  $ok = [TactileAudio.Bridge]::SetChannel($Target, $Volume, $Mute.ToLowerInvariant())
  @{ ok = $ok } | ConvertTo-Json -Compress
} else {
  [TactileAudio.Bridge]::GetStatus() | ConvertTo-Json -Depth 4 -Compress
}
