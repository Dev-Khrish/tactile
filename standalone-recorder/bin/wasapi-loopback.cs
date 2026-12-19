using System;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Threading;

namespace TactileWasapi {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
  class MMDeviceEnumerator {}

  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
  }

  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
  }

  [Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioClient {
    int Initialize(int ShareMode, int StreamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr pFormat, IntPtr AudioSessionGuid);
    int GetBufferSize(out uint pNumBufferFrames);
    int GetStreamLatency(out long phnsLatency);
    int GetCurrentPadding(out uint pNumPaddingFrames);
    int IsFormatSupported(int ShareMode, IntPtr pFormat, out IntPtr ppClosestMatch);
    int GetMixFormat(out IntPtr ppDeviceFormat);
    int GetDevicePeriod(out long phnsDefaultDevicePeriod, out long phnsMinimumDevicePeriod);
    int Start();
    int Stop();
    int Reset();
    int SetEventHandle(IntPtr eventHandle);
    int GetService(ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
  }

  [Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioCaptureClient {
    int GetBuffer(out IntPtr ppData, out uint pNumFramesToRead, out uint pdwFlags, out ulong pu64DevicePosition, out ulong pu64QPCPosition);
    int ReleaseBuffer(uint NumFramesRead);
    int GetNextPacketSize(out uint pNumFramesInNextPacket);
  }

  [StructLayout(LayoutKind.Sequential)]
  struct WAVEFORMATEX {
    public ushort wFormatTag;
    public ushort nChannels;
    public uint nSamplesPerSec;
    public uint nAvgBytesPerSec;
    public ushort nBlockAlign;
    public ushort wBitsPerSample;
    public ushort cbSize;
  }

  class Program {
    static void Main(string[] args) {
      int port = args.Length > 0 ? int.Parse(args[0]) : 48765;
      TcpClient client = null;
      for (int i = 0; i < 40; i++) {
        try {
          client = new TcpClient("127.0.0.1", port);
          break;
        } catch {
          Thread.Sleep(100);
        }
      }
      if (client == null) return;
      var stream = client.GetStream();

      var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumerator();
      IMMDevice device;
      int hrDev = enumerator.GetDefaultAudioEndpoint(0, 0, out device); // eRender, eConsole (default output)
      if (hrDev != 0 || device == null) {
        Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out device)); // fallback eMultimedia
      }

      Guid iidAudioClient = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
      object objClient;
      Marshal.ThrowExceptionForHR(device.Activate(ref iidAudioClient, 23, IntPtr.Zero, out objClient));
      var audioClient = (IAudioClient)objClient;

      IntPtr fmtPtr;
      Marshal.ThrowExceptionForHR(audioClient.GetMixFormat(out fmtPtr));
      var fmt = (WAVEFORMATEX)Marshal.PtrToStructure(fmtPtr, typeof(WAVEFORMATEX));
      int srcRate = (int)fmt.nSamplesPerSec;
      int srcCh = (int)fmt.nChannels;
      int srcBits = (int)fmt.wBitsPerSample;
      bool isFloat = (fmt.wFormatTag == 3) || (fmt.wFormatTag == 0xFFFE && srcBits == 32);

      // AUDCLNT_SHAREMODE_SHARED = 0, AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000
      Marshal.ThrowExceptionForHR(audioClient.Initialize(0, 0x00020000, 10000000, 0, fmtPtr, IntPtr.Zero));

      Guid iidCapture = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
      object objCap;
      Marshal.ThrowExceptionForHR(audioClient.GetService(ref iidCapture, out objCap));
      var capture = (IAudioCaptureClient)objCap;

      Marshal.ThrowExceptionForHR(audioClient.Start());

      // Output 48000Hz 16-bit stereo PCM in 20ms chunks (960 frames = 3840 bytes)
      const int outRate = 48000;
      const int chunkFrames = 960;
      byte[] silence = new byte[chunkFrames * 4];
      var sw = System.Diagnostics.Stopwatch.StartNew();
      long framesSent = 0;

      try {
        while (client.Connected) {
          uint packetFrames = 0;
          capture.GetNextPacketSize(out packetFrames);
          bool gotAudio = false;

          while (packetFrames > 0) {
            IntPtr dataPtr;
            uint numFrames;
            uint flags;
            ulong devPos, qpcPos;
            capture.GetBuffer(out dataPtr, out numFrames, out flags, out devPos, out qpcPos);

            if (numFrames > 0) {
              gotAudio = true;
              bool silentFlag = (flags & 2) != 0;
              int outFrames = srcRate == outRate ? (int)numFrames : (int)((long)numFrames * outRate / srcRate);
              if (outFrames < 1) outFrames = 1;
              byte[] pcm = new byte[outFrames * 4];

              if (!silentFlag) {
                int byteLen = (int)numFrames * fmt.nBlockAlign;
                byte[] raw = new byte[byteLen];
                Marshal.Copy(dataPtr, raw, 0, byteLen);

                for (int i = 0; i < outFrames; i++) {
                  int si = srcRate == outRate ? i : (int)((long)i * srcRate / outRate);
                  if (si >= (int)numFrames) si = (int)numFrames - 1;
                  int offset = si * fmt.nBlockAlign;

                  float l = 0f, r = 0f;
                  if (isFloat && srcBits == 32) {
                    l = BitConverter.ToSingle(raw, offset);
                    r = srcCh > 1 ? BitConverter.ToSingle(raw, offset + 4) : l;
                  } else if (srcBits == 16) {
                    l = BitConverter.ToInt16(raw, offset) / 32768f;
                    r = srcCh > 1 ? BitConverter.ToInt16(raw, offset + 2) / 32768f : l;
                  }
                  short sl = (short)Math.Max(-32768, Math.Min(32767, (int)(l * 32767f)));
                  short sr = (short)Math.Max(-32768, Math.Min(32767, (int)(r * 32767f)));
                  int oi = i * 4;
                  pcm[oi] = (byte)(sl & 0xff);
                  pcm[oi + 1] = (byte)((sl >> 8) & 0xff);
                  pcm[oi + 2] = (byte)(sr & 0xff);
                  pcm[oi + 3] = (byte)((sr >> 8) & 0xff);
                }
              }

              stream.Write(pcm, 0, pcm.Length);
              framesSent += outFrames;
            }

            capture.ReleaseBuffer(numFrames);
            capture.GetNextPacketSize(out packetFrames);
          }

          // Keep audio stream locked to wall clock during silence so A/V never drifts
          long expectedFrames = (long)(sw.Elapsed.TotalSeconds * outRate);
          while (framesSent + chunkFrames <= expectedFrames) {
            stream.Write(silence, 0, silence.Length);
            framesSent += chunkFrames;
            gotAudio = true;
          }

          if (!gotAudio) Thread.Sleep(8);
        }
      } catch {
      } finally {
        try { audioClient.Stop(); } catch {}
        try { client.Close(); } catch {}
      }
    }
  }
}
