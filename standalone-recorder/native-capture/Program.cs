using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using SharpGen.Runtime;
using Vortice.Direct3D;
using Vortice.Direct3D11;
using Vortice.DXGI;
using Vortice.Mathematics;
using Vortice.MediaFoundation;
using Windows.Graphics;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;
using WinRT;
using static Vortice.Direct3D11.D3D11;
using static Vortice.DXGI.DXGI;
using static Vortice.MediaFoundation.MediaFactory;

internal static class Program
{
    [DllImport("winmm.dll")]
    private static extern uint timeBeginPeriod(uint uPeriod);

    [DllImport("winmm.dll")]
    private static extern uint timeEndPeriod(uint uPeriod);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateWaitableTimerEx(IntPtr lpTimerAttributes, string? lpTimerName, uint dwFlags, uint dwDesiredAccess);

    [DllImport("d3dcompiler_47.dll", CallingConvention = CallingConvention.Winapi, PreserveSig = true)]
    private static extern int D3DCompile(
        [MarshalAs(UnmanagedType.LPStr)] string srcData,
        nuint srcDataSize,
        [MarshalAs(UnmanagedType.LPStr)] string? sourceName,
        IntPtr defines,
        IntPtr include,
        [MarshalAs(UnmanagedType.LPStr)] string entryPoint,
        [MarshalAs(UnmanagedType.LPStr)] string target,
        uint flags1,
        uint flags2,
        out IntPtr code,
        out IntPtr errorMsgs);

    [StructLayout(LayoutKind.Sequential)]
    private struct ShaderParams
    {
        public float CursorX;
        public float CursorY;
        public float CursorW;
        public float CursorH;
        public float IsHdr;
        public float SdrWhiteScale;
        public float Pad2;
        public float Pad3;
    }

    [DllImport("d3d11.dll", EntryPoint = "CreateDirect3D11DeviceFromDXGIDevice", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    private static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgiDevice, out IntPtr graphicsDevice);

    [DllImport("api-ms-win-core-winrt-string-l1-1-0.dll", PreserveSig = true)]
    private static extern int WindowsCreateString([MarshalAs(UnmanagedType.LPWStr)] string sourceString, int length, out IntPtr hstring);

    [DllImport("api-ms-win-core-winrt-string-l1-1-0.dll", PreserveSig = true)]
    private static extern int WindowsDeleteString(IntPtr hstring);

    [DllImport("api-ms-win-core-winrt-l1-1-0.dll", PreserveSig = true)]
    private static extern int RoGetActivationFactory(IntPtr activatableClassId, ref Guid iid, out IntPtr factory);

    [ComImport, Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IGraphicsCaptureItemInterop
    {
        int CreateForWindow(IntPtr window, ref Guid iid, out IntPtr result);
        int CreateForMonitor(IntPtr monitor, ref Guid iid, out IntPtr result);
    }

    [ComImport, Guid("A9B3D012-3DF2-4EE3-B8D1-8695F457D3C1"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IDirect3DDxgiInterfaceAccess
    {
        int GetInterface(ref Guid iid, out IntPtr p);
    }

    private static bool IsMonitorHdrEnabled(IDXGIOutput1 output)
    {
        try
        {
            using var output6 = output.QueryInterface<IDXGIOutput6>();
            return output6.Description1.ColorSpace == ColorSpaceType.RgbFullG2084NoneP2020;
        }
        catch { return false; }
    }

    [DllImport("user32.dll")]
    private static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPathArrayElements, out uint numModeInfoArrayElements);

    [DllImport("user32.dll")]
    private static extern int QueryDisplayConfig(uint flags, ref uint numPathArrayElements, [Out] byte[] pathInfoArray, ref uint numModeInfoArrayElements, [Out] byte[] modeInfoArray, IntPtr currentTopologyId);

    [DllImport("user32.dll")]
    private static extern int DisplayConfigGetDeviceInfo(byte[] requestPacket);

    private static float GetWindowsSdrWhiteScale()
    {
        try
        {
            const uint QDC_ONLY_ACTIVE_PATHS = 2;
            if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, out uint pathCount, out uint modeCount) != 0 || pathCount == 0)
                return 2.5f;
            byte[] paths = new byte[pathCount * 72];
            byte[] modes = new byte[modeCount * 64];
            if (QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, ref pathCount, paths, ref modeCount, modes, IntPtr.Zero) != 0)
                return 2.5f;
            // DISPLAYCONFIG_DEVICE_INFO_GET_SDR_WHITE_LEVEL = 11, struct size = 24 bytes
            byte[] pkt = new byte[24];
            BitConverter.GetBytes(11).CopyTo(pkt, 0);   // type = 11
            BitConverter.GetBytes(24).CopyTo(pkt, 4);   // size = 24
            Array.Copy(paths, 20, pkt, 8, 8);           // targetInfo.adapterId
            Array.Copy(paths, 28, pkt, 16, 4);          // targetInfo.id
            if (DisplayConfigGetDeviceInfo(pkt) == 0)
            {
                uint whiteLevel = BitConverter.ToUInt32(pkt, 20);
                if (whiteLevel >= 1000 && whiteLevel <= 12000)
                    return whiteLevel / 1000.0f;
            }
        }
        catch { }
        return 2.5f;
    }

    private static unsafe byte[] CompileHlsl(string source, string entryPoint, string profile)
    {
        int hr = D3DCompile(source, (nuint)source.Length, null, IntPtr.Zero, IntPtr.Zero, entryPoint, profile, 0, 0, out IntPtr codePtr, out IntPtr errPtr);
        if (errPtr != IntPtr.Zero)
        {
            if (hr < 0)
            {
                IntPtr errBuf = ((delegate* unmanaged[Stdcall]<IntPtr, IntPtr>)(*(IntPtr**)errPtr)[3])(errPtr);
                nuint errLen = ((delegate* unmanaged[Stdcall]<IntPtr, nuint>)(*(IntPtr**)errPtr)[4])(errPtr);
                string errText = errBuf != IntPtr.Zero && errLen > 0 ? Marshal.PtrToStringAnsi(errBuf, (int)errLen) : $"hr=0x{hr:X8}";
                ((delegate* unmanaged[Stdcall]<IntPtr, uint>)(*(IntPtr**)errPtr)[2])(errPtr);
                if (codePtr != IntPtr.Zero) ((delegate* unmanaged[Stdcall]<IntPtr, uint>)(*(IntPtr**)codePtr)[2])(codePtr);
                throw new InvalidOperationException($"HLSL {entryPoint} compile failed: {errText}");
            }
            ((delegate* unmanaged[Stdcall]<IntPtr, uint>)(*(IntPtr**)errPtr)[2])(errPtr);
        }
        if (hr < 0 || codePtr == IntPtr.Zero)
        {
            throw new InvalidOperationException($"HLSL {entryPoint} compile failed: hr=0x{hr:X8}");
        }
        try
        {
            IntPtr bufPtr = ((delegate* unmanaged[Stdcall]<IntPtr, IntPtr>)(*(IntPtr**)codePtr)[3])(codePtr);
            nuint bufLen = ((delegate* unmanaged[Stdcall]<IntPtr, nuint>)(*(IntPtr**)codePtr)[4])(codePtr);
            byte[] bytes = new byte[(int)bufLen];
            Marshal.Copy(bufPtr, bytes, 0, bytes.Length);
            return bytes;
        }
        finally
        {
            ((delegate* unmanaged[Stdcall]<IntPtr, uint>)(*(IntPtr**)codePtr)[2])(codePtr);
        }
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetWaitableTimer(IntPtr hTimer, ref long pDueTime, int lPeriod, IntPtr pfnCompletionRoutine, IntPtr lpArgToCompletionRoutine, bool fResume);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    private const uint CREATE_WAITABLE_TIMER_HIGH_RESOLUTION = 0x00000002;
    private const uint TIMER_ALL_ACCESS = 0x1F0003;

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct CURSORINFO { public int cbSize; public int flags; public IntPtr hCursor; public POINT ptScreenPos; }

    [StructLayout(LayoutKind.Sequential)]
    private struct ICONINFO { public bool fIcon; public int xHotspot; public int yHotspot; public IntPtr hbmMask; public IntPtr hbmColor; }

    [StructLayout(LayoutKind.Sequential)]
    private struct BITMAPINFOHEADER
    {
        public uint biSize; public int biWidth; public int biHeight; public ushort biPlanes; public ushort biBitCount;
        public uint biCompression; public uint biSizeImage; public int biXPelsPerMeter; public int biYPelsPerMeter;
        public uint biClrUsed; public uint biClrImportant;
    }

    [DllImport("user32.dll")] private static extern bool GetCursorInfo(ref CURSORINFO pci);
    [DllImport("user32.dll")] private static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO piconinfo);
    [DllImport("user32.dll")] private static extern bool DrawIconEx(IntPtr hdc, int xLeft, int yTop, IntPtr hIcon, int cxWidth, int cyWidth, uint istepIfAniCur, IntPtr hbrFlickerFreeDraw, uint diFlags);
    [DllImport("gdi32.dll")] private static extern IntPtr CreateCompatibleDC(IntPtr hdc);
    [DllImport("gdi32.dll")] private static extern bool DeleteDC(IntPtr hdc);
    [DllImport("gdi32.dll")] private static extern IntPtr SelectObject(IntPtr hdc, IntPtr hgdiobj);
    [DllImport("gdi32.dll")] private static extern bool DeleteObject(IntPtr hObject);
    [DllImport("gdi32.dll")] private static extern IntPtr CreateDIBSection(IntPtr hdc, ref BITMAPINFOHEADER pbmi, uint usage, out IntPtr ppvBits, IntPtr hSection, uint offset);

    [ComImport, Guid("901db4c7-31ce-41a2-85dc-8fa0bf41b8da"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ICodecAPI
    {
        [PreserveSig] int IsSupported(ref Guid Api);
        [PreserveSig] int IsModifiable(ref Guid Api);
        [PreserveSig] int GetParameterRange(ref Guid Api, out object ValueMin, out object ValueMax, out object SteppingDelta);
        [PreserveSig] int GetParameterValues(ref Guid Api, out IntPtr Values, out uint ValuesCount);
        [PreserveSig] int GetDefaultValue(ref Guid Api, out object Value);
        [PreserveSig] int GetValue(ref Guid Api, out object Value);
        [PreserveSig] int SetValue(ref Guid Api, [In] ref object Value);
    }

    private static readonly Guid CODECAPI_AVEncMPVGOPSize = new("95611b3b-b3a4-4f10-b122-4a207d73f331");
    private static readonly Guid CODECAPI_AVEncCommonLowLatency = new("9d3ecd55-89e8-490a-970a-0c9548d5a56e");

    private static int Main(string[] args)
    {
        int reqFps = 60;
        int reqWidth = 0;
        int reqHeight = 0;
        int bitrateMbps = 32;
        int outputIdx = 0;

        for (int i = 0; i < args.Length - 1; i++)
        {
            if (args[i] == "--fps" && int.TryParse(args[i + 1], out int f)) reqFps = Math.Clamp(f, 15, 240);
            else if (args[i] == "--width" && int.TryParse(args[i + 1], out int w)) reqWidth = Math.Max(0, w);
            else if (args[i] == "--height" && int.TryParse(args[i + 1], out int h)) reqHeight = Math.Max(0, h);
            else if (args[i] == "--bitrate" && int.TryParse(args[i + 1], out int b)) bitrateMbps = Math.Clamp(b, 4, 80);
            else if (args[i] == "--output" && int.TryParse(args[i + 1], out int o)) outputIdx = Math.Max(0, o);
        }

        timeBeginPeriod(1);
        IntPtr hiResTimer = CreateWaitableTimerEx(IntPtr.Zero, null, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
        MFStartup(true);

        try
        {
            using IDXGIFactory1 factory = CreateDXGIFactory1<IDXGIFactory1>();
            IDXGIAdapter1? chosenAdapter = null;
            IDXGIOutput1? chosenOutput = null;
            int srcWidth = 1920;
            int srcHeight = 1080;
            int deskLeft = 0;
            int deskTop = 0;
            IntPtr monitorHandle = IntPtr.Zero;

            int seen = 0;
            for (uint aIdx = 0; factory.EnumAdapters1(aIdx, out IDXGIAdapter1 adapter).Success; aIdx++)
            {
                for (uint oIdx = 0; adapter.EnumOutputs(oIdx, out IDXGIOutput output).Success; oIdx++)
                {
                    if (seen == outputIdx)
                    {
                        var desc = output.Description;
                        monitorHandle = desc.Monitor;
                        deskLeft = desc.DesktopCoordinates.Left;
                        deskTop = desc.DesktopCoordinates.Top;
                        srcWidth = desc.DesktopCoordinates.Right - desc.DesktopCoordinates.Left;
                        srcHeight = desc.DesktopCoordinates.Bottom - desc.DesktopCoordinates.Top;
                        chosenAdapter = adapter;
                        chosenOutput = output.QueryInterface<IDXGIOutput1>();
                        output.Dispose();
                        break;
                    }
                    output.Dispose();
                    seen++;
                }
                if (chosenOutput != null) break;
                adapter.Dispose();
            }

            if (chosenAdapter == null || chosenOutput == null)
            {
                Console.Error.WriteLine("No DXGI output found.");
                return 2;
            }

            using var _adapter = chosenAdapter;
            using var _output = chosenOutput;

            uint outWidth = (uint)(reqWidth > 0 ? (reqWidth & ~1) : (srcWidth & ~1));
            uint outHeight = (uint)(reqHeight > 0 ? (reqHeight & ~1) : (srcHeight & ~1));

            D3D11CreateDevice(
                chosenAdapter,
                DriverType.Unknown,
                DeviceCreationFlags.BgraSupport | DeviceCreationFlags.VideoSupport,
                new[] { FeatureLevel.Level_11_1, FeatureLevel.Level_11_0 },
                out ID3D11Device? deviceNullable,
                out ID3D11DeviceContext? contextNullable).CheckError();

            using ID3D11Device device = deviceNullable!;
            using ID3D11DeviceContext context = contextNullable!;
            using var multithread = device.QueryInterface<ID3D11Multithread>();
            multithread.SetMultithreadProtected(true);

            using IMFDXGIDeviceManager dxgiManager = MFCreateDXGIDeviceManager();
            dxgiManager.ResetDevice(device);

            // GPU BGRA/scRGB -> NV12 converter/scaler with exact sRGB -> BT.709 Studio (16-235) HLSL shaders
            const string hlslSource = @"
cbuffer Params : register(b0) {
    float4 cursorRect; // x, y, w, h in normalized [0..1] screen UV space (w=0 when hidden)
    float4 flags;      // x = isHdr (1.0 when source is linear scRGB R16G16B16A16_Float)
};
Texture2D<float4> bgTex : register(t0);
Texture2D<float4> curTex : register(t1);
SamplerState linSamp : register(s0);

struct VSOut {
    float4 pos : SV_Position;
    float2 uv  : TEXCOORD0;
};

VSOut VS_FullScreen(uint id : SV_VertexID) {
    VSOut o;
    o.uv = float2((id << 1) & 2, id & 2);
    o.pos = float4(o.uv * float2(2.0, -2.0) + float2(-1.0, 1.0), 0.0, 1.0);
    return o;
}

float3 LinearToSrgb(float3 c) {
    c = max(c, 0.0);
    float3 lo = c * 12.92;
    float3 hi = 1.055 * pow(c, 1.0 / 2.4) - 0.055;
    return lerp(lo, hi, step(0.0031308, c));
}

float3 SampleComposited(float2 uv) {
    float3 rgb = bgTex.SampleLevel(linSamp, uv, 0).rgb;
    if (flags.x > 0.5) {
        // scRGB linear HDR (1.0 = 80 nits): scale by exact Windows SDR White Level (flags.y) so SDR matches 1:1
        float whiteScale = max(flags.y, 1.0);
        rgb = max(rgb, 0.0) / whiteScale;
        // Soft highlight rolloff only above 1.0 so SDR (0..1) is untouched
        float peak = max(rgb.r, max(rgb.g, rgb.b));
        if (peak > 1.0) {
            float compressed = 1.0 + (peak - 1.0) / (1.0 + (peak - 1.0) * 1.5) * 0.08;
            rgb *= compressed / peak;
        }
        rgb = LinearToSrgb(saturate(rgb));
    }
    if (cursorRect.z > 0.0) {
        float2 cuv = (uv - cursorRect.xy) / cursorRect.zw;
        if (cuv.x >= 0.0 && cuv.x <= 1.0 && cuv.y >= 0.0 && cuv.y <= 1.0) {
            float4 c = curTex.SampleLevel(linSamp, cuv, 0);
            float a = c.a;
            if (a == 0.0 && max(c.r, max(c.g, c.b)) > 0.0) {
                a = 1.0;
            }
            rgb = c.rgb + rgb * (1.0 - a);
        }
    }
    return saturate(rgb);
}

float PS_Y(VSOut input) : SV_Target {
    float3 rgb = SampleComposited(input.uv);
    return 0.182586 * rgb.r + 0.614231 * rgb.g + 0.062007 * rgb.b + (16.0 / 255.0);
}

float2 PS_UV(VSOut input) : SV_Target {
    float3 rgb = SampleComposited(input.uv);
    float cb = -0.100644 * rgb.r - 0.338572 * rgb.g + 0.439216 * rgb.b + (128.0 / 255.0);
    float cr =  0.439216 * rgb.r - 0.398942 * rgb.g - 0.040274 * rgb.b + (128.0 / 255.0);
    return float2(cb, cr);
}
";
            using var vsShader = device.CreateVertexShader(CompileHlsl(hlslSource, "VS_FullScreen", "vs_5_0"));
            using var psY = device.CreatePixelShader(CompileHlsl(hlslSource, "PS_Y", "ps_5_0"));
            using var psUV = device.CreatePixelShader(CompileHlsl(hlslSource, "PS_UV", "ps_5_0"));
            using var linSampler = device.CreateSamplerState(new SamplerDescription(
                Filter.MinMagMipLinear,
                TextureAddressMode.Clamp,
                TextureAddressMode.Clamp,
                TextureAddressMode.Clamp));
            using var paramBuffer = device.CreateBuffer(new BufferDescription
            {
                ByteWidth = 32,
                Usage = ResourceUsage.Dynamic,
                BindFlags = BindFlags.ConstantBuffer,
                CPUAccessFlags = CpuAccessFlags.Write,
            });

            bool cs1Ok = true;
            const int cursorSize = 64;
            using var cursorTex = device.CreateTexture2D(new Texture2DDescription
            {
                Width = cursorSize,
                Height = cursorSize,
                MipLevels = 1,
                ArraySize = 1,
                Format = Format.B8G8R8A8_UNorm,
                SampleDescription = new SampleDescription(1, 0),
                Usage = ResourceUsage.Default,
                BindFlags = BindFlags.ShaderResource,
            });
            using var cursorSrv = device.CreateShaderResourceView(cursorTex);
            bool cursorStreamSupported = true;

            using var bgraTex = device.CreateTexture2D(new Texture2DDescription
            {
                Width = (uint)srcWidth,
                Height = (uint)srcHeight,
                MipLevels = 1,
                ArraySize = 1,
                Format = Format.B8G8R8A8_UNorm,
                SampleDescription = new SampleDescription(1, 0),
                Usage = ResourceUsage.Default,
                BindFlags = BindFlags.RenderTarget | BindFlags.ShaderResource,
            });
            using var bgraSrv = device.CreateShaderResourceView(bgraTex);

            using var hdrTex = device.CreateTexture2D(new Texture2DDescription
            {
                Width = (uint)srcWidth,
                Height = (uint)srcHeight,
                MipLevels = 1,
                ArraySize = 1,
                Format = Format.R16G16B16A16_Float,
                SampleDescription = new SampleDescription(1, 0),
                Usage = ResourceUsage.Default,
                BindFlags = BindFlags.ShaderResource,
            });
            using var hdrSrv = device.CreateShaderResourceView(hdrTex);

            using var nv12Tex = device.CreateTexture2D(new Texture2DDescription
            {
                Width = outWidth,
                Height = outHeight,
                MipLevels = 1,
                ArraySize = 1,
                Format = Format.NV12,
                SampleDescription = new SampleDescription(1, 0),
                Usage = ResourceUsage.Default,
                BindFlags = BindFlags.RenderTarget | BindFlags.VideoEncoder,
            });
            using var nv12RtvY = device.CreateRenderTargetView(nv12Tex, new RenderTargetViewDescription
            {
                Format = Format.R8_UNorm,
                ViewDimension = RenderTargetViewDimension.Texture2D,
                Texture2D = new Texture2DRenderTargetView { MipSlice = 0 },
            });
            using var nv12RtvUV = device.CreateRenderTargetView(nv12Tex, new RenderTargetViewDescription
            {
                Format = Format.R8G8_UNorm,
                ViewDimension = RenderTargetViewDimension.Texture2D,
                Texture2D = new Texture2DRenderTargetView { MipSlice = 0 },
            });

            // Find Hardware H.264 MFT (NVENC / AMF / QSV): MFT_ENUM_FLAG_HARDWARE(0x4) | LOCALMFT(0x8) | SORTANDFILTER(0x40)
            var outReg = new RegisterTypeInfo { GuidMajorType = MediaTypeGuids.Video, GuidSubtype = VideoFormatGuids.H264 };
            MFTEnumEx(
                TransformCategoryGuids.VideoEncoder,
                0x00000004u | 0x00000008u | 0x00000040u,
                null,
                outReg,
                out IntPtr activatePtrs,
                out uint activateCount);

            if (activateCount == 0 || activatePtrs == IntPtr.Zero)
            {
                Console.Error.WriteLine("No hardware H.264 MFT found.");
                return 3;
            }

            IMFTransform encoder;
            string encName = "Hardware H264 MFT";
            try
            {
                using var firstAct = new IMFActivate(Marshal.ReadIntPtr(activatePtrs, 0));
                encName = firstAct.FriendlyName ?? encName;
                encoder = firstAct.ActivateObject<IMFTransform>();
                for (int i = 1; i < activateCount; i++)
                {
                    using var other = new IMFActivate(Marshal.ReadIntPtr(activatePtrs, i * IntPtr.Size));
                }
            }
            finally
            {
                Marshal.FreeCoTaskMem(activatePtrs);
            }

            using var _enc = encoder;
            using (var attrs = encoder.Attributes)
            {
                if (attrs.GetUInt32(TransformAttributeKeys.TransformAsync, out uint isAsync).Success && isAsync != 0)
                {
                    attrs.Set(TransformAttributeKeys.TransformAsyncUnlock, 1u);
                }
            }
            encoder.ProcessMessage(TMessageType.MessageSetD3DManager, (nuint)dxgiManager.NativePointer);

            try
            {
                if (Marshal.GetObjectForIUnknown(encoder.NativePointer) is ICodecAPI codecApi)
                {
                    object gopVal = (uint)(reqFps * 2);
                    Guid gopGuid = CODECAPI_AVEncMPVGOPSize;
                    codecApi.SetValue(ref gopGuid, ref gopVal);

                    object llVal = true;
                    Guid llGuid = CODECAPI_AVEncCommonLowLatency;
                    codecApi.SetValue(ref llGuid, ref llVal);
                }
            }
            catch { }

            using (var outType = MFCreateMediaType())
            {
                outType.Set(MediaTypeAttributeKeys.MajorType, MediaTypeGuids.Video);
                outType.Set(MediaTypeAttributeKeys.Subtype, VideoFormatGuids.H264);
                outType.Set(MediaTypeAttributeKeys.AvgBitrate, (uint)(bitrateMbps * 1_000_000));
                outType.Set(MediaTypeAttributeKeys.InterlaceMode, (uint)VideoInterlaceMode.Progressive);
                outType.Set(MediaTypeAttributeKeys.FrameSize, ((ulong)outWidth << 32) | outHeight);
                outType.Set(MediaTypeAttributeKeys.FrameRate, ((ulong)(uint)reqFps << 32) | 1u);
                outType.Set(MediaTypeAttributeKeys.Mpeg2Profile, 100u); // High profile
                outType.Set(MediaTypeAttributeKeys.YuvMatrix, 2u); // BT.709
                outType.Set(MediaTypeAttributeKeys.VideoNominalRange, 2u); // 16-235
                outType.Set(MediaTypeAttributeKeys.VideoPrimaries, 2u); // BT.709
                outType.Set(MediaTypeAttributeKeys.TransferFunction, 5u); // 709
                encoder.SetOutputType(0, outType, 0);
            }

            using (var inType = MFCreateMediaType())
            {
                inType.Set(MediaTypeAttributeKeys.MajorType, MediaTypeGuids.Video);
                inType.Set(MediaTypeAttributeKeys.Subtype, VideoFormatGuids.NV12);
                inType.Set(MediaTypeAttributeKeys.InterlaceMode, (uint)VideoInterlaceMode.Progressive);
                inType.Set(MediaTypeAttributeKeys.FrameSize, ((ulong)outWidth << 32) | outHeight);
                inType.Set(MediaTypeAttributeKeys.FrameRate, ((ulong)(uint)reqFps << 32) | 1u);
                inType.Set(MediaTypeAttributeKeys.YuvMatrix, 2u); // BT.709
                inType.Set(MediaTypeAttributeKeys.VideoNominalRange, 2u); // 16-235
                inType.Set(MediaTypeAttributeKeys.VideoPrimaries, 2u); // BT.709
                inType.Set(MediaTypeAttributeKeys.TransferFunction, 5u); // 709
                encoder.SetInputType(0, inType, 0);
            }

            encoder.ProcessMessage(TMessageType.MessageNotifyBeginStreaming, UIntPtr.Zero);
            encoder.ProcessMessage(TMessageType.MessageNotifyStartOfStream, UIntPtr.Zero);

            // Try Windows Graphics Capture (WGC) in FP16 R16G16B16A16Float first; fall back to DXGI DuplicateOutput1
            IDirect3DDevice? winrtDevice = null;
            GraphicsCaptureItem? wgcItem = null;
            Direct3D11CaptureFramePool? wgcPool = null;
            GraphicsCaptureSession? wgcSession = null;
            IDXGIOutputDuplication? dup = null;
            bool wgcActive = false;

            try
            {
                if (monitorHandle != IntPtr.Zero && GraphicsCaptureSession.IsSupported())
                {
                    using var dxgiDev = device.QueryInterface<IDXGIDevice>();
                    Marshal.ThrowExceptionForHR(CreateDirect3D11DeviceFromDXGIDevice(dxgiDev.NativePointer, out IntPtr rawWinrtDev));
                    winrtDevice = MarshalInterface<IDirect3DDevice>.FromAbi(rawWinrtDev);
                    Marshal.Release(rawWinrtDev);

                    string classId = "Windows.Graphics.Capture.GraphicsCaptureItem";
                    Marshal.ThrowExceptionForHR(WindowsCreateString(classId, classId.Length, out IntPtr hstr));
                    IntPtr factoryPtr;
                    try
                    {
                        Guid interopIid = typeof(IGraphicsCaptureItemInterop).GUID;
                        Marshal.ThrowExceptionForHR(RoGetActivationFactory(hstr, ref interopIid, out factoryPtr));
                    }
                    finally
                    {
                        WindowsDeleteString(hstr);
                    }
                    var interop = (IGraphicsCaptureItemInterop)Marshal.GetObjectForIUnknown(factoryPtr);
                    Marshal.Release(factoryPtr);

                    Guid itemIid = new("79C3F95B-31F7-4EC2-A464-632EF5D30760"); // IGraphicsCaptureItem
                    Marshal.ThrowExceptionForHR(interop.CreateForMonitor(monitorHandle, ref itemIid, out IntPtr itemPtr));
                    wgcItem = MarshalInspectable<GraphicsCaptureItem>.FromAbi(itemPtr);
                    Marshal.Release(itemPtr);

                    wgcPool = Direct3D11CaptureFramePool.CreateFreeThreaded(
                        winrtDevice,
                        DirectXPixelFormat.R16G16B16A16Float,
                        2,
                        new SizeInt32(srcWidth, srcHeight));
                    wgcSession = wgcPool.CreateCaptureSession(wgcItem);
                    wgcSession.IsCursorCaptureEnabled = true;
                    // Disable Windows 11 capture border via IGraphicsCaptureSession3::put_IsBorderRequired(false)
                    try
                    {
                        unsafe
                        {
                            IntPtr sessPtr = ((IWinRTObject)wgcSession).NativeObject.ThisPtr;
                            Guid sess3Iid = new("F2CDD966-22AE-5EA1-9596-3A289344C3BE");
                            if (Marshal.QueryInterface(sessPtr, ref sess3Iid, out IntPtr sess3Ptr) == 0 && sess3Ptr != IntPtr.Zero)
                            {
                                try
                                {
                                    int hrBorder = ((delegate* unmanaged[Stdcall]<IntPtr, byte, int>)(*(IntPtr**)sess3Ptr)[7])(sess3Ptr, 0);
                                    Console.Error.WriteLine($"WGC_BORDER_OFF:hr=0x{hrBorder:X8}");
                                }
                                finally
                                {
                                    Marshal.Release(sess3Ptr);
                                }
                            }
                        }
                    }
                    catch { }
                    wgcSession.StartCapture();
                    wgcActive = true;
                }
            }
            catch (Exception wgcEx)
            {
                Console.Error.WriteLine($"WGC_FALLBACK:{wgcEx.Message}");
                wgcSession?.Dispose(); wgcSession = null;
                wgcPool?.Dispose(); wgcPool = null;
                wgcItem = null;
                winrtDevice?.Dispose(); winrtDevice = null;
                wgcActive = false;
            }

            if (!wgcActive)
            {
                try
                {
                    using var output5 = chosenOutput.QueryInterface<IDXGIOutput5>();
                    dup = output5.DuplicateOutput1(device, 0, new[] { Format.R16G16B16A16_Float, Format.B8G8R8A8_UNorm });
                }
                catch
                {
                    dup = chosenOutput.DuplicateOutput(device);
                }
            }
            using var _wgcSessScope = wgcSession;
            using var _wgcPoolScope = wgcPool;
            using var _wgcDevScope = winrtDevice;
            using var _dupScope = dup;
            using Stream stdout = Console.OpenStandardOutput();

            var outStreamInfo = encoder.GetOutputStreamInfo(0);
            bool encoderAllocates = ((OutputStreamInfoFlags)outStreamInfo.Flags & (OutputStreamInfoFlags.OutputStreamProvidesSamples | OutputStreamInfoFlags.OutputStreamCanProvideSamples)) != 0;

            float sdrWhiteScale = GetWindowsSdrWhiteScale();
            bool hdrOn = IsMonitorHdrEnabled(chosenOutput);
            Console.Error.WriteLine($"READY:{outWidth}x{outHeight}@{reqFps}:{encName}:cursor={cursorStreamSupported}:cs1={cs1Ok}:wgc={wgcActive}:hdr={hdrOn}:sdrWhite={sdrWhiteScale:F2}");

            long freq = Stopwatch.Frequency;
            long intervalTicks = freq / reqFps;
            long frameDuration100Ns = 10_000_000L / reqFps;
            long startStamp = Stopwatch.GetTimestamp();
            long frameIndex = 0;
            bool srcIsHdr = wgcActive;
            bool loggedFmt = false;
            bool loggedFirstFrame = false;
            IntPtr lastCursorHandle = IntPtr.Zero;
            int cursorHotX = 0, cursorHotY = 0;
            byte[] cursorPixels = new byte[64 * 64 * 4];
            Guid tex2dIid = typeof(ID3D11Texture2D).GUID;

            while (true)
            {
                long elapsedTicks = Stopwatch.GetTimestamp() - startStamp;
                long targetFrame = (elapsedTicks * reqFps) / freq;
                if (frameIndex > targetFrame)
                {
                    long waitTicks = ((frameIndex * freq) / reqFps) - elapsedTicks;
                    if (waitTicks > 0 && hiResTimer != IntPtr.Zero)
                    {
                        long due100Ns = -(waitTicks * 10_000_000L / freq);
                        if (due100Ns < 0)
                        {
                            SetWaitableTimer(hiResTimer, ref due100Ns, 0, IntPtr.Zero, IntPtr.Zero, false);
                            WaitForSingleObject(hiResTimer, 20);
                        }
                    }
                    else
                    {
                        Thread.Sleep(1);
                    }
                    continue;
                }
                if (frameIndex % 60 == 0)
                {
                    hdrOn = IsMonitorHdrEnabled(chosenOutput);
                }

                if (wgcActive && wgcPool != null)
                {
                    using var wgcFrame = wgcPool.TryGetNextFrame();
                    if (wgcFrame != null)
                    {
                        unsafe
                        {
                            IntPtr surfPtr = ((IWinRTObject)wgcFrame.Surface).NativeObject.ThisPtr;
                            Guid accessIid = new("A9B3D012-3DF2-4EE3-B8D1-8695F457D3C1");
                            if (Marshal.QueryInterface(surfPtr, ref accessIid, out IntPtr accessPtr) == 0 && accessPtr != IntPtr.Zero)
                            {
                                try
                                {
                                    Guid t2d = tex2dIid;
                                    int hrGet = ((delegate* unmanaged[Stdcall]<IntPtr, Guid*, out IntPtr, int>)(*(IntPtr**)accessPtr)[3])(accessPtr, &t2d, out IntPtr texPtr);
                                    if (hrGet == 0 && texPtr != IntPtr.Zero)
                                    {
                                        using var tex = new ID3D11Texture2D(texPtr);
                                        var fmt = tex.Description.Format;
                                        if (!loggedFmt)
                                        {
                                            loggedFmt = true;
                                            Console.Error.WriteLine($"SRC_FORMAT:WGC_{fmt}");
                                        }
                                        if (fmt == Format.R16G16B16A16_Float)
                                        {
                                            srcIsHdr = true;
                                            context.CopyResource(hdrTex, tex);
                                        }
                                        else
                                        {
                                            srcIsHdr = false;
                                            context.CopyResource(bgraTex, tex);
                                        }
                                    }
                                }
                                finally
                                {
                                    Marshal.Release(accessPtr);
                                }
                            }
                        }
                    }
                }
                else if (dup != null)
                {
                    var res = dup.AcquireNextFrame(0, out _, out IDXGIResource? desktopRes);
                    if (res.Success && desktopRes != null)
                    {
                        using (desktopRes)
                        using (var tex = desktopRes.QueryInterface<ID3D11Texture2D>())
                        {
                            var fmt = tex.Description.Format;
                            if (!loggedFmt)
                            {
                                loggedFmt = true;
                                Console.Error.WriteLine($"SRC_FORMAT:{fmt}");
                            }
                            if (fmt == Format.R16G16B16A16_Float)
                            {
                                srcIsHdr = true;
                                context.CopyResource(hdrTex, tex);
                            }
                            else
                            {
                                srcIsHdr = false;
                                context.CopyResource(bgraTex, tex);
                            }
                        }
                        dup.ReleaseFrame();
                    }
                }

                // Composite desktop + cursor -> NV12 (exact Rec.709 Studio 16-235) via HLSL
                ShaderParams sp = new ShaderParams { IsHdr = srcIsHdr ? 1.0f : 0.0f, SdrWhiteScale = hdrOn ? sdrWhiteScale : 1.0f };
                var ci = new CURSORINFO { cbSize = Marshal.SizeOf<CURSORINFO>() };
                if (!wgcActive && GetCursorInfo(ref ci) && (ci.flags & 1) != 0 && ci.hCursor != IntPtr.Zero)
                {
                    if (ci.hCursor != lastCursorHandle)
                    {
                        lastCursorHandle = ci.hCursor;
                        if (GetIconInfo(ci.hCursor, out ICONINFO ii))
                        {
                            cursorHotX = ii.xHotspot;
                            cursorHotY = ii.yHotspot;
                            if (ii.hbmMask != IntPtr.Zero) DeleteObject(ii.hbmMask);
                            if (ii.hbmColor != IntPtr.Zero) DeleteObject(ii.hbmColor);
                        }
                        var bmi = new BITMAPINFOHEADER
                        {
                            biSize = (uint)Marshal.SizeOf<BITMAPINFOHEADER>(),
                            biWidth = 64,
                            biHeight = -64,
                            biPlanes = 1,
                            biBitCount = 32,
                            biCompression = 0,
                        };
                        IntPtr hdc = CreateCompatibleDC(IntPtr.Zero);
                        IntPtr hBmp = CreateDIBSection(hdc, ref bmi, 0, out IntPtr bitsPtr, IntPtr.Zero, 0);
                        if (hBmp != IntPtr.Zero && bitsPtr != IntPtr.Zero)
                        {
                            IntPtr old = SelectObject(hdc, hBmp);
                            Marshal.Copy(new byte[64 * 64 * 4], 0, bitsPtr, 64 * 64 * 4);
                            DrawIconEx(hdc, 0, 0, ci.hCursor, 0, 0, 0, IntPtr.Zero, 3);
                            Marshal.Copy(bitsPtr, cursorPixels, 0, cursorPixels.Length);
                            SelectObject(hdc, old);
                            DeleteObject(hBmp);
                            context.UpdateSubresource(cursorPixels, cursorTex, 0, 64 * 4);
                        }
                        DeleteDC(hdc);
                    }
                    int relX = ci.ptScreenPos.X - deskLeft - cursorHotX;
                    int relY = ci.ptScreenPos.Y - deskTop - cursorHotY;
                    if (relX >= -64 && relY >= -64 && relX < srcWidth && relY < srcHeight)
                    {
                        sp.CursorX = relX / (float)srcWidth;
                        sp.CursorY = relY / (float)srcHeight;
                        sp.CursorW = 64.0f / srcWidth;
                        sp.CursorH = 64.0f / srcHeight;
                    }
                }

                var mapped = context.Map(paramBuffer, 0, MapMode.WriteDiscard, Vortice.Direct3D11.MapFlags.None);
                Marshal.StructureToPtr(sp, mapped.DataPointer, false);
                context.Unmap(paramBuffer, 0);

                context.IASetInputLayout(null);
                context.IASetPrimitiveTopology(PrimitiveTopology.TriangleList);
                context.VSSetShader(vsShader);
                context.PSSetConstantBuffer(0, paramBuffer);
                context.PSSetShaderResources(0, new[] { srcIsHdr ? hdrSrv : bgraSrv, cursorSrv });
                context.PSSetSampler(0, linSampler);

                // Pass 1: Y plane (full outWidth x outHeight)
                context.RSSetViewport(0, 0, outWidth, outHeight);
                context.OMSetRenderTargets(nv12RtvY);
                context.PSSetShader(psY);
                context.Draw(3, 0);

                // Pass 2: UV plane (outWidth/2 x outHeight/2)
                context.RSSetViewport(0, 0, outWidth / 2f, outHeight / 2f);
                context.OMSetRenderTargets(nv12RtvUV);
                context.PSSetShader(psUV);
                context.Draw(3, 0);

                context.OMSetRenderTargets((ID3D11RenderTargetView?)null);

                if (!loggedFirstFrame)
                {
                    loggedFirstFrame = true;
                    Console.Error.WriteLine("FIRST_FRAME");
                }
                using (IMFSample inSample = MFCreateSample())
                using (IMFMediaBuffer dxgiBuf = MFCreateDXGISurfaceBuffer(typeof(ID3D11Texture2D).GUID, nv12Tex, 0, false))
                {
                    inSample.AddBuffer(dxgiBuf);
                    inSample.SampleTime = frameIndex * frameDuration100Ns;
                    inSample.SampleDuration = frameDuration100Ns;

                    for (int attempt = 0; attempt < 25; attempt++)
                    {
                        // Drain any ready output first
                        while (true)
                        {
                            var outBuf = new OutputDataBuffer();
                            IMFSample? ownedSample = null;
                            if (!encoderAllocates)
                            {
                                ownedSample = MFCreateSample();
                                using var buf = MFCreateMemoryBuffer((int)Math.Max((uint)outStreamInfo.Size, 1024u * 1024u));
                                ownedSample.AddBuffer(buf);
                                outBuf.Sample = ownedSample;
                            }
                            var outRes = encoder.ProcessOutput(ProcessOutputFlags.None, 1, ref outBuf, out _);
                            if (outRes == Vortice.MediaFoundation.ResultCode.TransformNeedMoreInput)
                            {
                                ownedSample?.Dispose();
                                break;
                            }
                            if (outRes.Success && outBuf.Sample != null)
                            {
                                using var sample = outBuf.Sample;
                                using var buf = sample.ConvertToContiguousBuffer();
                                buf.Lock(out IntPtr ptr, out _, out int curLen);
                                if (curLen > 0)
                                {
                                    byte[] managed = new byte[curLen];
                                    Marshal.Copy(ptr, managed, 0, curLen);
                                    stdout.Write(managed, 0, curLen);
                                    stdout.Flush();
                                }
                                buf.Unlock();
                            }
                            else
                            {
                                ownedSample?.Dispose();
                                break;
                            }
                        }

                        try
                        {
                            encoder.ProcessInput(0, inSample, 0);
                            break;
                        }
                        catch (SharpGenException ex) when (ex.HResult == unchecked((int)0xC00D36B5))
                        {
                            Thread.Sleep(1);
                        }
                    }
                }

                frameIndex++;
            }
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"ERROR:{ex}");
            return 1;
        }
        finally
        {
            if (hiResTimer != IntPtr.Zero) CloseHandle(hiResTimer);
            MFShutdown();
            timeEndPeriod(1);
        }
    }
}
