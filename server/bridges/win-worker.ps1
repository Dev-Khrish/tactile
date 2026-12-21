$ErrorActionPreference = "SilentlyContinue"
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$script:winFormsLoaded = $false
$script:winRtLoaded = $false
$script:asTaskGeneric = $null
$script:mediaMgr = $null

function Ensure-WinForms {
  if (-not $script:winFormsLoaded) {
    Add-Type -AssemblyName System.Windows.Forms
    $script:winFormsLoaded = $true
  }
}

function Ensure-WinRt {
  if (-not $script:winRtLoaded) {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    $null = [Windows.Media.MediaPlaybackAutoRepeatMode, Windows.Media, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
    $script:asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    $script:winRtLoaded = $true
  }
}

function AwaitOp($WinRtTask, $ResultType) {
  Ensure-WinRt
  $asTask = $script:asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}

$audioCode = @"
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

    public static class InputBridge {
        [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int x, y; public uint data, flags, time; public UIntPtr extra; }
        [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public UIntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Explicit)] struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public INPUTUNION u; }

        [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool LockWorkStation();
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        public static string GetActiveProcessName() {
            try {
                IntPtr h = GetForegroundWindow();
                if (h == IntPtr.Zero) return "";
                uint pid = 0;
                GetWindowThreadProcessId(h, out pid);
                if (pid == 0) return "";
                return Process.GetProcessById((int)pid).ProcessName ?? "";
            } catch { return ""; }
        }

        static INPUT MakeKey(ushort vk, ushort scan, uint flags) {
            return new INPUT { type = 1, u = new INPUTUNION { ki = new KEYBDINPUT { wVk = vk, wScan = scan, dwFlags = flags } } };
        }

        static uint ExtFlag(int vk) {
            if ((vk >= 0x21 && vk <= 0x2E) || vk == 0x5B || vk == 0x5C || vk == 0x6F || (vk >= 0xA6 && vk <= 0xB7)) return 1u;
            return 0u;
        }

        static int ParseKey(string token) {
            string t = (token ?? "").Trim().ToLowerInvariant();
            switch (t) {
                case "ctrl": case "control": return 0x11;
                case "alt": return 0x12;
                case "shift": return 0x10;
                case "win": case "windows": return 0x5B;
                case "esc": case "escape": return 0x1B;
                case "enter": case "return": return 0x0D;
                case "tab": return 0x09;
                case "space": return 0x20;
                case "backspace": case "back": return 0x08;
                case "del": case "delete": return 0x2E;
                case "ins": case "insert": return 0x2D;
                case "home": return 0x24;
                case "end": return 0x23;
                case "pgup": case "pageup": return 0x21;
                case "pgdn": case "pagedown": return 0x22;
                case "up": return 0x26;
                case "down": return 0x28;
                case "left": return 0x25;
                case "right": return 0x27;
                case "prtsc": case "printscreen": return 0x2C;
                case "volumeup": return 175;
                case "volumedown": return 174;
                case "mute": return 173;
                case "playpause": return 179;
                case "next": return 176;
                case "previous": case "prev": return 177;
                case "stop": return 178;
            }
            if (t.Length == 1) {
                char c = char.ToUpperInvariant(t[0]);
                if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) return (int)c;
            }
            if (t.StartsWith("f")) {
                int fn;
                if (int.TryParse(t.Substring(1), out fn) && fn >= 1 && fn <= 24) return 0x6F + fn;
            }
            throw new Exception("Unknown key: " + token);
        }

        public static void TapChord(string expression) {
            if (string.IsNullOrWhiteSpace(expression)) return;
            var parts = expression.Split(new[] { '+' }, StringSplitOptions.RemoveEmptyEntries);
            var keys = new List<int>();
            foreach (var p in parts) {
                int vk = ParseKey(p);
                if (!keys.Contains(vk)) keys.Add(vk);
            }
            if (keys.Count == 0) return;
            var list = new List<INPUT>();
            foreach (int k in keys) list.Add(MakeKey((ushort)k, 0, ExtFlag(k)));
            for (int i = keys.Count - 1; i >= 0; i--) list.Add(MakeKey((ushort)keys[i], 0, ExtFlag(keys[i]) | 2u));
            SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INPUT)));
        }

        public static void TypeText(string text) {
            if (string.IsNullOrEmpty(text)) return;
            var list = new List<INPUT>();
            foreach (char c in text) {
                list.Add(MakeKey(0, (ushort)c, 4u));
                list.Add(MakeKey(0, (ushort)c, 6u));
            }
            SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INPUT)));
        }
    }

    [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
    internal class PolicyConfigClient {}

    [Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPolicyConfig {
        int GetMixFormat(string pszDeviceName, IntPtr ppFormat);
        int GetDeviceFormat(string pszDeviceName, int bDefault, IntPtr ppFormat);
        int ResetDeviceFormat(string pszDeviceName);
        int SetDeviceFormat(string pszDeviceName, IntPtr pEndpointFormat, IntPtr mixFormat);
        int GetProcessingPeriod(string pszDeviceName, int bDefault, IntPtr pmftDefaultPeriod, IntPtr pmftMinimumPeriod);
        int SetProcessingPeriod(string pszDeviceName, IntPtr pmftPeriod);
        int GetShareMode(string pszDeviceName, IntPtr pMode);
        int SetShareMode(string pszDeviceName, IntPtr mode);
        int GetPropertyValue(string pszDeviceName, int bStore, ref PROPERTYKEY key, out PROPVARIANT pv);
        int SetPropertyValue(string pszDeviceName, int bStore, ref PROPERTYKEY key, ref PROPVARIANT pv);
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string wszDeviceId, int eRole);
    }

    public class AudioOutputItem {
        public string id;
        public string name;
        public bool active;
    }

    public static class OutputSwitch {
        public static List<AudioOutputItem> ListOutputs() {
            var list = new List<AudioOutputItem>();
            var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            string curId = "";
            IMMDevice curDev;
            if (enumerator.GetDefaultAudioEndpoint(EDataFlow.eRender, ERole.eMultimedia, out curDev) == 0 && curDev != null) {
                curDev.GetId(out curId);
            }
            IMMDeviceCollection col;
            if (enumerator.EnumAudioEndpoints(EDataFlow.eRender, 1, out col) == 0 && col != null) {
                uint count = 0;
                col.GetCount(out count);
                for (uint i = 0; i < count; i++) {
                    IMMDevice dev;
                    if (col.Item(i, out dev) != 0 || dev == null) continue;
                    string id = "";
                    dev.GetId(out id);
                    string name = "Audio Output";
                    try {
                        IPropertyStore store;
                        dev.OpenPropertyStore(0, out store);
                        var pk = new PROPERTYKEY { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };
                        PROPVARIANT pv;
                        store.GetValue(ref pk, out pv);
                        if (pv.vt == 31 && pv.p1 != IntPtr.Zero) name = Marshal.PtrToStringUni(pv.p1) ?? name;
                    } catch {}
                    list.Add(new AudioOutputItem {
                        id = id,
                        name = name,
                        active = string.Equals(id, curId, StringComparison.OrdinalIgnoreCase)
                    });
                }
            }
            return list;
        }

        public static string SwitchOutput(string targetId) {
            var outputs = ListOutputs();
            if (outputs.Count == 0) throw new Exception("No active Windows audio outputs found");
            AudioOutputItem chosen = null;
            if (string.IsNullOrWhiteSpace(targetId) || string.Equals(targetId, "next", StringComparison.OrdinalIgnoreCase)) {
                int idx = outputs.FindIndex(o => o.active);
                chosen = outputs[(idx + 1) % outputs.Count];
            } else {
                chosen = outputs.Find(o => string.Equals(o.id, targetId, StringComparison.OrdinalIgnoreCase) || o.name.IndexOf(targetId, StringComparison.OrdinalIgnoreCase) >= 0);
            }
            if (chosen == null) throw new Exception("Audio output not found");
            var policy = (IPolicyConfig)(new PolicyConfigClient());
            for (int role = 0; role < 3; role++) policy.SetDefaultEndpoint(chosen.id, role);
            return chosen.name;
        }
    }
}
"@

Add-Type -TypeDefinition $audioCode -Language CSharp

function Get-SpotifySession {
  Ensure-WinRt
  if (-not $script:mediaMgr) {
    $script:mediaMgr = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  }
  $sessions = $script:mediaMgr.GetSessions()
  return ($sessions | Where-Object { $_.SourceAppUserModelId -match 'Spotify' } | Select-Object -First 1)
}

function Handle-MediaStatus {
  $session = Get-SpotifySession
  if (-not $session) { return @{ active = $false } }

  $props = AwaitOp ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  $pb = $session.GetPlaybackInfo()
  $tl = $session.GetTimelineProperties()

  $thumbBase64 = $null
  if ($null -ne $props.Thumbnail) {
    try {
      $stream = AwaitOp ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
      $size = [uint32]$stream.Size
      if ($size -gt 0 -and $size -lt 5000000) {
        $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
        $loaded = AwaitOp ($reader.LoadAsync($size)) ([uint32])
        $bytes = New-Object byte[] $loaded
        $reader.ReadBytes($bytes)
        $ct = if ($stream.ContentType) { $stream.ContentType } else { "image/jpeg" }
        $thumbBase64 = "data:$ct;base64," + [Convert]::ToBase64String($bytes)
        $reader.Dispose()
      }
      $stream.Dispose()
    } catch {}
  }

  $pos = $tl.Position.TotalSeconds
  $dur = $tl.EndTime.TotalSeconds
  if ($pb.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing) {
    $elapsedSinceUpdate = ([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalSeconds
    if ($elapsedSinceUpdate -gt 0 -and $elapsedSinceUpdate -lt 3600) {
      $pos = [Math]::Min($dur, $pos + $elapsedSinceUpdate)
    }
  }

  $shuffleActive = ($pb.IsShuffleActive -eq $true)
  $repeatActive = ($null -ne $pb.AutoRepeatMode -and $pb.AutoRepeatMode.ToString() -ne 'None')

  return @{
    active = $true
    app = $session.SourceAppUserModelId
    title = $props.Title
    artist = $props.Artist
    album = $props.AlbumTitle
    playing = ($pb.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
    shuffle = $shuffleActive
    repeat = $repeatActive
    position = [Math]::Round($pos, 2)
    duration = [Math]::Round($dur, 2)
    thumbnail = $thumbBase64
  }
}

function Handle-MediaControl($arg) {
  $session = Get-SpotifySession
  if (-not $session) { return @{ active = $false; ok = $false } }
  $ok = $false
  switch ($arg) {
    "toggle" { $ok = AwaitOp ($session.TryTogglePlayPauseAsync()) ([bool]) }
    "play"   { $ok = AwaitOp ($session.TryPlayAsync()) ([bool]) }
    "pause"  { $ok = AwaitOp ($session.TryPauseAsync()) ([bool]) }
    "next"   { $ok = AwaitOp ($session.TrySkipNextAsync()) ([bool]) }
    "prev"   { $ok = AwaitOp ($session.TrySkipPreviousAsync()) ([bool]) }
    default {
      if ($arg -match '^seek:(\d+(?:\.\d+)?)$') {
        $ticks = [long]([double]$Matches[1] * 10000000)
        $ok = AwaitOp ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
      } elseif ($arg -match '^shuffle:(true|false)$') {
        $val = ($Matches[1] -eq 'true')
        $ok = AwaitOp ($session.TryChangeShuffleActiveAsync($val)) ([bool])
      } elseif ($arg -match '^repeat:(true|false)$') {
        $mode = if ($Matches[1] -eq 'true') { [Windows.Media.MediaPlaybackAutoRepeatMode]::Track } else { [Windows.Media.MediaPlaybackAutoRepeatMode]::None }
        $ok = AwaitOp ($session.TryChangeAutoRepeatModeAsync($mode)) ([bool])
      }
    }
  }
  return @{ ok = $ok }
}

function Handle-Processes($mode) {
  if ($mode -eq "advanced") {
    $skip = @('Idle','System','Registry','Memory Compression','smss','csrss','wininit','services','lsass','svchost','dwm','fontdrvhost','conhost','node')
    $list = @(Get-Process | Where-Object { $skip -notcontains $_.ProcessName -and $_.WorkingSet64 -gt 20MB } |
      Group-Object ProcessName |
      ForEach-Object {
        $mem = [math]::Round((($_.Group | Measure-Object WorkingSet64 -Sum).Sum / 1MB))
        $t = ($_.Group | Where-Object { $_.MainWindowTitle } | Select-Object -First 1 -ExpandProperty MainWindowTitle)
        [PSCustomObject]@{ name = $_.Name; title = $(if ($t) { [string]$t } else { $null }); memoryMb = $mem; count = $_.Count }
      } | Sort-Object memoryMb -Descending | Select-Object -First 18)
    return $list
  } else {
    $bg = @('Idle','System','Secure System','Registry','Memory Compression','smss','csrss','wininit','services','lsass','svchost','dwm','fontdrvhost','conhost','node','explorer','powershell','pwsh','cmd','msedgewebview2','NVIDIA Overlay','nvcontainer','NVDisplay.Container','language_server','codex','MsMpEng','NisSrv','SearchIndexer','TextInputHost','ShellExperienceHost','SearchHost','StartMenuExperienceHost','ApplicationFrameHost','SystemSettings','RuntimeBroker','LockApp','Widgets','WidgetService','SecurityHealthService','SecurityHealthSystray','audiodg','spoolsv','dllhost','taskhostw','sihost','ctfmon','WmiPrvSE','lghub_system_tray','lghub_agent','lghub_updater')
    $list = @(Get-Process | Where-Object {
      $bg -notcontains $_.ProcessName -and
      $_.WorkingSet64 -gt 25MB -and
      (-not $_.Path -or ($_.Path -notlike "$env:WINDIR\*" -or @('Taskmgr','notepad','mspaint') -contains $_.ProcessName))
    } | Group-Object ProcessName | ForEach-Object {
      $mem = [math]::Round((($_.Group | Measure-Object WorkingSet64 -Sum).Sum / 1MB))
      $t = ($_.Group | Where-Object { $_.MainWindowTitle } | Select-Object -First 1 -ExpandProperty MainWindowTitle)
      [PSCustomObject]@{ name = $_.Name; title = $(if ($t) { [string]$t } else { $null }); memoryMb = $mem; count = $_.Count }
    } | Sort-Object memoryMb -Descending | Select-Object -First 12)
    return $list
  }
}

while (($line = [Console]::In.ReadLine()) -ne $null) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $id = $null
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $data = $null

    switch ($req.op) {
      "ping" { $data = @{ ok = $true } }
      "audio_status" { $data = [TactileAudio.Bridge]::GetStatus() }
      "audio_set" {
        $vol = if ($null -ne $req.volume) { [int]$req.volume } else { -1 }
        $muteStr = if ($null -ne $req.mute) { ([string]$req.mute).ToLowerInvariant() } else { "" }
        $ok = [TactileAudio.Bridge]::SetChannel([string]$req.target, $vol, $muteStr)
        $data = @{ ok = $ok }
      }
      "media_status" { $data = Handle-MediaStatus }
      "media_control" { $data = Handle-MediaControl ([string]$req.arg) }
      "processes" { $data = Handle-Processes ([string]$req.mode) }
      "kill_process" {
        $targetName = ([string]$req.name).Trim() -replace '\.exe$',''
        $procs = @(Get-Process -Name $targetName -ErrorAction SilentlyContinue)
        if ($procs.Count -eq 0) {
          $data = @{ ok = $true }
        } else {
          foreach ($p in $procs) {
            try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}
          }
          Start-Sleep -Milliseconds 120
          $left = @(Get-Process -Name $targetName -ErrorAction SilentlyContinue)
          foreach ($p in $left) {
            try { & taskkill.exe /F /PID $p.Id 2>$null | Out-Null } catch {}
          }
          Start-Sleep -Milliseconds 120
          $finalLeft = @(Get-Process -Name $targetName -ErrorAction SilentlyContinue)
          if ($finalLeft.Count -eq 0) {
            $data = @{ ok = $true }
          } else {
            $data = @{ ok = $false; error = "Access denied — $targetName requires Administrator" }
          }
        }
      }
      "clipboard_get" {
        Ensure-WinForms
        $txt = ""
        if ([System.Windows.Forms.Clipboard]::ContainsText()) {
          $txt = [System.Windows.Forms.Clipboard]::GetText()
        }
        $data = @{ text = $txt }
      }
      "clipboard_set" {
        Ensure-WinForms
        $t = [string]$req.text
        if ([string]::IsNullOrEmpty($t)) {
          [System.Windows.Forms.Clipboard]::Clear()
        } else {
          [System.Windows.Forms.Clipboard]::SetText($t)
        }
        $data = @{ ok = $true }
      }
      "clipboard_paste" {
        Ensure-WinForms
        $t = [string]$req.text
        if (-not [string]::IsNullOrEmpty($t)) {
          [System.Windows.Forms.Clipboard]::SetText($t)
          Start-Sleep -Milliseconds 60
          [System.Windows.Forms.SendKeys]::SendWait('^v')
        }
        $data = @{ ok = $true }
      }
      "open_url" {
        Start-Process -FilePath ([string]$req.url)
        $data = @{ ok = $true }
      }
      "launch_app" {
        $target = [string]$req.target
        if ($target -like "shell:AppsFolder\*") {
          $subId = $target.Substring("shell:AppsFolder\".Length)
          $shell = New-Object -ComObject Shell.Application
          $folder = $shell.NameSpace("shell:AppsFolder")
          $item = if ($folder) { $folder.ParseName($subId) } else { $null }
          if ($item) {
            $item.InvokeVerb()
          } else {
            Start-Process -FilePath "explorer.exe" -ArgumentList $target
          }
        } else {
          Start-Process -FilePath $target
        }
        $data = @{ ok = $true }
      }
      "list_apps" {
        $shell = New-Object -ComObject Shell.Application
        $folder = $shell.NameSpace("shell:AppsFolder")
        $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
        $apps = New-Object 'System.Collections.Generic.List[object]'
        if ($folder) {
          foreach ($item in $folder.Items()) {
            $name = [string]$item.Name
            $p = [string]$item.Path
            if ([string]::IsNullOrWhiteSpace($name) -or [string]::IsNullOrWhiteSpace($p)) { continue }
            $appId = if ($p -like "shell:AppsFolder\*") { $p } else { "shell:AppsFolder\$p" }
            if ($seen.Add($appId)) {
              $apps.Add([PSCustomObject]@{ name = $name; appId = $appId })
            }
          }
        }
        $data = @($apps | Sort-Object name)
      }
      "hotkey" {
        [TactileAudio.InputBridge]::TapChord([string]$req.keys)
        $data = @{ ok = $true }
      }
      "type_text" {
        [TactileAudio.InputBridge]::TypeText([string]$req.text)
        $data = @{ ok = $true }
      }
      "run_script" {
        $script = [string]$req.script
        if ([string]::IsNullOrWhiteSpace($script)) { throw "Empty script" }
        $enc = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($script))
        Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", $enc) -WindowStyle Hidden
        $data = @{ ok = $true }
      }
      "power" {
        $act = ([string]$req.action).ToLowerInvariant()
        switch ($act) {
          "lock" { $null = [TactileAudio.InputBridge]::LockWorkStation() }
          "hibernate" { Start-Process -FilePath "shutdown.exe" -ArgumentList "/h" -WindowStyle Hidden }
          "shutdown" { Start-Process -FilePath "shutdown.exe" -ArgumentList "/s /t 0" -WindowStyle Hidden }
          default { throw "Unknown power action: $act" }
        }
        $data = @{ ok = $true }
      }
      "audio_outputs_list" {
        $data = [TactileAudio.OutputSwitch]::ListOutputs()
      }
      "audio_outputs_switch" {
        $switched = [TactileAudio.OutputSwitch]::SwitchOutput([string]$req.targetId)
        $data = @{ ok = $true; name = $switched }
      }
      "active_window" {
        $data = @{ processName = [TactileAudio.InputBridge]::GetActiveProcessName() }
      }
      "sound" {
        if ($null -eq $script:soundPlayer) { $script:soundPlayer = $null }
        $act = ([string]$req.action).ToLowerInvariant()
        if ($act -eq "stop") {
          if ($script:soundPlayer) { $script:soundPlayer.Stop() }
        } else {
          $p = [string]$req.path
          if ([string]::IsNullOrWhiteSpace($p) -or -not (Test-Path $p)) { throw "Sound file not found" }
          if ($script:soundPlayer) { $script:soundPlayer.Stop(); $script:soundPlayer.Dispose() }
          $script:soundPlayer = New-Object System.Media.SoundPlayer($p)
          $script:soundPlayer.Load()
          $script:soundPlayer.Play()
        }
        $data = @{ ok = $true }
      }
      default {
        throw "Unknown op: $($req.op)"
      }
    }

    $out = @{ id = $id; ok = $true; data = $data } | ConvertTo-Json -Depth 5 -Compress
    [Console]::Out.WriteLine($out)
    [Console]::Out.Flush()
  } catch {
    $errOut = @{ id = $id; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Depth 3 -Compress
    [Console]::Out.WriteLine($errOut)
    [Console]::Out.Flush()
  }
}
