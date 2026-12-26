using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace TactileLauncher
{
    static class Program
    {
        private const string MutexName = "TACTILE_SingleInstance_Mutex_v1";
        private const string ShowEventName = "TACTILE_ShowWindow_Event_v1";

        [STAThread]
        static void Main(string[] args)
        {
            bool createdNew;
            using (var mutex = new Mutex(true, MutexName, out createdNew))
            {
                if (!createdNew)
                {
                    try
                    {
                        using (var ev = EventWaitHandle.OpenExisting(ShowEventName))
                        {
                            ev.Set();
                        }
                    }
                    catch { }
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                bool minimized = args != null && Array.Exists(args, a => a == "--minimized");
                var form = new MainForm(minimized);

                var showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, ShowEventName);
                var listener = new Thread(() =>
                {
                    while (true)
                    {
                        showEvent.WaitOne();
                        try
                        {
                            if (!form.IsDisposed)
                                form.BeginInvoke((Action)(() => form.RestoreFromExternal()));
                        }
                        catch { break; }
                    }
                }) { IsBackground = true };
                listener.Start();

                Application.Run(form);
            }
        }
    }

    public class MonitorChoice
    {
        public int Index;
        public Screen Screen;
        public string Label;
        public override string ToString() { return Label; }
    }

    public class MainForm : Form
    {
        private readonly string appDir;
        private readonly string dataDir;
        private readonly string configPath;
        private Process serverProc;
        private Process panelProc;
        private bool panelActive = false;
        private NotifyIcon trayIcon;
        private Label statusLabel;
        private Label ipLabel;
        private Label tokenLabel;
        private Button copyTokenBtn;
        private Button startStopBtn;
        private Button panelBtn;
        private Button openBrowserBtn;
        private Button copyIpBtn;
        private Button refreshScreensBtn;
        private ComboBox monitorBox;
        private CheckBox kioskChk;
        private CheckBox startupChk;
        private CheckBox autoPanelChk;
        private System.Windows.Forms.Timer statusTimer;
        private bool allowClose = false;
        private bool initialHideDone = false;
        private readonly bool startHidden;
        private string lanUrl = "http://localhost:3000";

        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "TACTILE";

        public MainForm(bool startMinimized)
        {
            startHidden = startMinimized;
            appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TACTILE");
            Directory.CreateDirectory(dataDir);
            configPath = Path.Combine(dataDir, "launcher.cfg");
            lanUrl = "http://" + GetLocalIPv4() + ":3000";

            Text = "TACTILE";
            Size = new Size(460, 455);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(11, 12, 15);
            ForeColor = Color.White;
            Font = new Font("Segoe UI", 10f);
            Icon = CreateTactileIcon();

            BuildUi();
            LoadConfig();
            PopulateMonitors();
            BuildTray();

            Resize += (s, e) =>
            {
                if (WindowState == FormWindowState.Minimized)
                {
                    ShowInTaskbar = false;
                    Hide();
                }
            };

            statusTimer = new System.Windows.Forms.Timer { Interval = 1000 };
            statusTimer.Tick += (s, e) => RefreshStatus();
            statusTimer.Start();

            if (startMinimized)
            {
                WindowState = FormWindowState.Minimized;
                ShowInTaskbar = false;
                StartServer();
                if (autoPanelChk.Checked) LaunchPanel();
            }
            else
            {
                RefreshStatus();
            }
        }

        private void BuildUi()
        {
            var header = new Label
            {
                Text = "TACTILE",
                Font = new Font("Segoe UI", 20f, FontStyle.Bold),
                ForeColor = Color.White,
                Location = new Point(24, 16),
                AutoSize = true
            };
            var sub = new Label
            {
                Text = "Windows Control Panel & Spare-Monitor Kiosk",
                Font = new Font("Segoe UI", 9.5f),
                ForeColor = Color.FromArgb(150, 156, 170),
                Location = new Point(26, 52),
                AutoSize = true
            };

            var card = new Panel
            {
                BackColor = Color.FromArgb(20, 21, 26),
                Location = new Point(24, 84),
                Size = new Size(396, 134)
            };

            statusLabel = new Label
            {
                Text = "● Checking server...",
                Font = new Font("Segoe UI", 11f, FontStyle.Bold),
                ForeColor = Color.FromArgb(70, 212, 187),
                Location = new Point(16, 12),
                AutoSize = true
            };

            var pcLbl = new Label
            {
                Text = "PC:     http://localhost:3000",
                Font = new Font("Consolas", 9.5f),
                ForeColor = Color.FromArgb(205, 210, 220),
                Location = new Point(16, 44),
                AutoSize = true
            };

            ipLabel = new Label
            {
                Text = "Phone:  " + lanUrl,
                Font = new Font("Consolas", 9.5f),
                ForeColor = Color.FromArgb(205, 210, 220),
                Location = new Point(16, 70),
                AutoSize = true
            };

            copyIpBtn = new Button
            {
                Text = "Copy",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(35, 37, 46),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                Size = new Size(64, 26),
                Location = new Point(316, 66),
                Cursor = Cursors.Hand
            };
            copyIpBtn.FlatAppearance.BorderSize = 0;
            copyIpBtn.Click += (s, e) =>
            {
                Clipboard.SetText(lanUrl);
                copyIpBtn.Text = "Copied";
            };

            tokenLabel = new Label
            {
                Text = "Token:  " + (ReadPairingToken() ?? "(start server)"),
                Font = new Font("Consolas", 9.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(70, 212, 187),
                Location = new Point(16, 98),
                AutoSize = true
            };

            copyTokenBtn = new Button
            {
                Text = "Copy",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(35, 37, 46),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                Size = new Size(64, 26),
                Location = new Point(316, 94),
                Cursor = Cursors.Hand
            };
            copyTokenBtn.FlatAppearance.BorderSize = 0;
            copyTokenBtn.Click += (s, e) =>
            {
                string tok = ReadPairingToken();
                if (!string.IsNullOrEmpty(tok))
                {
                    Clipboard.SetText(tok);
                    copyTokenBtn.Text = "Copied";
                }
            };

            card.Controls.Add(statusLabel);
            card.Controls.Add(pcLbl);
            card.Controls.Add(ipLabel);
            card.Controls.Add(copyIpBtn);
            card.Controls.Add(tokenLabel);
            card.Controls.Add(copyTokenBtn);

            var monLabel = new Label
            {
                Text = "TARGET MONITOR (SPARE DISPLAY)",
                Font = new Font("Segoe UI", 8f, FontStyle.Bold),
                ForeColor = Color.FromArgb(130, 136, 152),
                Location = new Point(24, 210),
                AutoSize = true
            };

            monitorBox = new ComboBox
            {
                DropDownStyle = ComboBoxStyle.DropDownList,
                BackColor = Color.FromArgb(24, 25, 32),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 9.5f),
                Location = new Point(24, 230),
                Size = new Size(346, 30)
            };
            monitorBox.SelectedIndexChanged += (s, e) => SaveConfig();

            refreshScreensBtn = new Button
            {
                Text = "↻",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(34, 36, 44),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 11f, FontStyle.Bold),
                Size = new Size(42, 29),
                Location = new Point(378, 229),
                Cursor = Cursors.Hand
            };
            refreshScreensBtn.FlatAppearance.BorderSize = 0;
            refreshScreensBtn.Click += (s, e) => PopulateMonitors();

            kioskChk = new CheckBox
            {
                Text = "Borderless Fullscreen Kiosk (Tablet Mode)",
                ForeColor = Color.FromArgb(215, 220, 232),
                Font = new Font("Segoe UI", 9.5f),
                Location = new Point(26, 268),
                AutoSize = true,
                Checked = true
            };
            kioskChk.CheckedChanged += (s, e) => SaveConfig();

            panelBtn = new Button
            {
                Text = "Launch Panel on Monitor",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(70, 212, 187),
                ForeColor = Color.FromArgb(7, 28, 24),
                Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
                Size = new Size(396, 42),
                Location = new Point(24, 300),
                Cursor = Cursors.Hand
            };
            panelBtn.FlatAppearance.BorderSize = 0;
            panelBtn.Click += (s, e) =>
            {
                if (IsPanelRunning()) ClosePanel();
                else LaunchPanel();
            };

            startStopBtn = new Button
            {
                Text = "Start Server",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(34, 36, 44),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Size = new Size(124, 36),
                Location = new Point(24, 350),
                Cursor = Cursors.Hand
            };
            startStopBtn.FlatAppearance.BorderSize = 0;
            startStopBtn.Click += (s, e) =>
            {
                if (IsServerRunning()) StopServer();
                else StartServer();
            };

            var restartBtn = new Button
            {
                Text = "Restart",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(34, 36, 44),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Size = new Size(124, 36),
                Location = new Point(156, 350),
                Cursor = Cursors.Hand
            };
            restartBtn.FlatAppearance.BorderSize = 0;
            restartBtn.Click += (s, e) => RestartServer();

            openBrowserBtn = new Button
            {
                Text = "Open Browser",
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(34, 36, 44),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Size = new Size(132, 36),
                Location = new Point(288, 350),
                Cursor = Cursors.Hand
            };
            openBrowserBtn.FlatAppearance.BorderSize = 0;
            openBrowserBtn.Click += (s, e) => OpenBrowser();

            startupChk = new CheckBox
            {
                Text = "Start with Windows",
                ForeColor = Color.FromArgb(170, 176, 190),
                Font = new Font("Segoe UI", 9f),
                Location = new Point(26, 394),
                AutoSize = true,
                Checked = IsStartupEnabled()
            };
            startupChk.CheckedChanged += (s, e) => SetStartup(startupChk.Checked);

            autoPanelChk = new CheckBox
            {
                Text = "Auto-open Panel on boot",
                ForeColor = Color.FromArgb(170, 176, 190),
                Font = new Font("Segoe UI", 9f),
                Location = new Point(214, 394),
                AutoSize = true,
                Checked = false
            };
            autoPanelChk.CheckedChanged += (s, e) => SaveConfig();

            Controls.Add(header);
            Controls.Add(sub);
            Controls.Add(card);
            Controls.Add(monLabel);
            Controls.Add(monitorBox);
            Controls.Add(refreshScreensBtn);
            Controls.Add(kioskChk);
            Controls.Add(panelBtn);
            Controls.Add(startStopBtn);
            Controls.Add(restartBtn);
            Controls.Add(openBrowserBtn);
            Controls.Add(startupChk);
            Controls.Add(autoPanelChk);
        }

        private void PopulateMonitors()
        {
            int prevIdx = monitorBox.SelectedIndex;
            monitorBox.Items.Clear();
            var screens = Screen.AllScreens;
            int defaultIdx = 0;
            for (int i = 0; i < screens.Length; i++)
            {
                var sc = screens[i];
                string tag = sc.Primary ? " [Primary]" : " [Spare]";
                if (!sc.Primary && defaultIdx == 0) defaultIdx = i;
                monitorBox.Items.Add(new MonitorChoice
                {
                    Index = i,
                    Screen = sc,
                    Label = string.Format("Display {0} ({1}x{2}){3}", i + 1, sc.Bounds.Width, sc.Bounds.Height, tag)
                });
            }
            if (monitorBox.Items.Count > 0)
            {
                monitorBox.SelectedIndex = (prevIdx >= 0 && prevIdx < monitorBox.Items.Count) ? prevIdx : defaultIdx;
            }
        }

        private void BuildTray()
        {
            var menu = new ContextMenuStrip();
            menu.Items.Add("Show Control Window", null, (s, e) => RestoreWindow());
            menu.Items.Add("Launch Panel on Monitor", null, (s, e) => LaunchPanel());
            menu.Items.Add("Close Panel", null, (s, e) => ClosePanel());
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Start Server", null, (s, e) => StartServer());
            menu.Items.Add("Restart Server", null, (s, e) => RestartServer());
            menu.Items.Add("Stop Server", null, (s, e) => StopServer());
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Exit", null, (s, e) =>
            {
                allowClose = true;
                ClosePanel();
                StopServer();
                trayIcon.Visible = false;
                Application.Exit();
            });

            trayIcon = new NotifyIcon
            {
                Icon = Icon,
                Text = "TACTILE",
                Visible = true,
                ContextMenuStrip = menu
            };
            trayIcon.DoubleClick += (s, e) => RestoreWindow();
        }

        public void RestoreFromExternal()
        {
            RestoreWindow();
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                // WS_EX_TOOLWINDOW (0x80) hides TACTILE from Alt+Tab; strip WS_EX_APPWINDOW (0x40000)
                cp.ExStyle |= 0x80;
                cp.ExStyle &= ~0x40000;
                return cp;
            }
        }

        protected override void SetVisibleCore(bool value)
        {
            if (startHidden && !initialHideDone)
            {
                initialHideDone = true;
                if (!IsHandleCreated) CreateHandle();
                value = false;
            }
            base.SetVisibleCore(value);
        }

        private void RestoreWindow()
        {
            ShowInTaskbar = false;
            Show();
            WindowState = FormWindowState.Normal;
            Activate();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!allowClose && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                ShowInTaskbar = false;
                Hide();
                return;
            }
            base.OnFormClosing(e);
        }

        private string FindNodeExe()
        {
            string pf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
            if (File.Exists(pf)) return pf;
            string pfx86 = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe");
            if (File.Exists(pfx86)) return pfx86;
            return "node";
        }

        private string FindChromiumAppBrowser()
        {
            string[] candidates = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"BraveSoftware\Brave-Browser\Application\brave.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"BraveSoftware\Brave-Browser\Application\brave.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
            };
            foreach (var c in candidates)
            {
                if (File.Exists(c)) return c;
            }
            return null;
        }

        private void StartServer()
        {
            if (IsServerRunning()) { RefreshStatus(); return; }
            string entry = Path.Combine(appDir, "server", "index.mjs");
            if (!File.Exists(entry))
            {
                MessageBox.Show("Could not find server\\index.mjs in:\n" + appDir, "TACTILE", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = FindNodeExe(),
                    Arguments = "\"" + entry + "\"",
                    WorkingDirectory = appDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                serverProc = Process.Start(psi);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Failed to start Node.js server. Make sure Node.js is installed.\n\n" + ex.Message, "TACTILE", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            RefreshStatus();
        }

        private void StopServer()
        {
            try
            {
                if (serverProc != null && !serverProc.HasExited)
                {
                    serverProc.Kill();
                    serverProc.WaitForExit(1500);
                }
            }
            catch { }
            serverProc = null;
            RefreshStatus();
        }

        private void RestartServer()
        {
            StopServer();
            Thread.Sleep(250);
            StartServer();
        }

        private void LaunchPanel()
        {
            if (!IsServerRunning())
            {
                StartServer();
                for (int i = 0; i < 20 && !IsServerRunning(); i++) Thread.Sleep(150);
            }

            ClosePanel();

            var choice = monitorBox.SelectedItem as MonitorChoice;
            var sc = choice != null ? choice.Screen : Screen.PrimaryScreen;
            var b = sc.Bounds;

            string browser = FindChromiumAppBrowser();
            if (browser == null)
            {
                OpenBrowser();
                return;
            }

            string profileDir = Path.Combine(dataDir, "PanelProfile");
            Directory.CreateDirectory(profileDir);

            string tok = ReadPairingToken();
            string panelUrl = string.IsNullOrEmpty(tok) ? "http://localhost:3000" : "http://localhost:3000/?pair=" + Uri.EscapeDataString(tok);
            string args = string.Format(
                "--app={0} --user-data-dir=\"{1}\" --window-position={2},{3} --window-size={4},{5} --no-first-run --no-default-browser-check",
                panelUrl, profileDir, b.X, b.Y, b.Width, b.Height
            );
            if (kioskChk.Checked)
            {
                args += " --kiosk --edge-kiosk-type=fullscreen";
            }

            try
            {
                panelProc = Process.Start(new ProcessStartInfo
                {
                    FileName = browser,
                    Arguments = args,
                    UseShellExecute = false
                });
                panelActive = true;
            }
            catch
            {
                panelActive = false;
                OpenBrowser();
            }
            RefreshStatus();
        }

        private void ClosePanel()
        {
            panelActive = false;
            try
            {
                if (panelProc != null && !panelProc.HasExited)
                {
                    panelProc.Kill();
                    panelProc.WaitForExit(1000);
                }
            }
            catch { }
            try
            {
                var killPsi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -NonInteractive -Command \"Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*PanelProfile*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }\"",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                var kp = Process.Start(killPsi);
                if (kp != null) kp.WaitForExit(2000);
            }
            catch { }
            panelProc = null;
            RefreshStatus();
        }

        private void OpenBrowser()
        {
            if (!IsServerRunning()) StartServer();
            try
            {
                string tok = ReadPairingToken();
                string url = string.IsNullOrEmpty(tok) ? "http://localhost:3000" : "http://localhost:3000/?pair=" + Uri.EscapeDataString(tok);
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
            catch { }
        }

        private string ReadPairingToken()
        {
            try
            {
                string authPath = Path.Combine(appDir, "server", "data", "auth.json");
                if (!File.Exists(authPath)) return null;
                string txt = File.ReadAllText(authPath);
                var m = System.Text.RegularExpressions.Regex.Match(txt, "\"token\"\\s*:\\s*\"([^\"]+)\"");
                return m.Success ? m.Groups[1].Value : null;
            }
            catch { return null; }
        }

        private bool IsPanelRunning()
        {
            if (panelActive) return true;
            return panelProc != null && !panelProc.HasExited;
        }

        private bool IsServerRunning()
        {
            if (serverProc != null && !serverProc.HasExited) return true;
            try
            {
                using (var client = new TcpClient())
                {
                    var result = client.BeginConnect("127.0.0.1", 3000, null, null);
                    bool ok = result.AsyncWaitHandle.WaitOne(TimeSpan.FromMilliseconds(180));
                    if (ok && client.Connected)
                    {
                        client.EndConnect(result);
                        return true;
                    }
                }
            }
            catch { }
            return false;
        }

        private void RefreshStatus()
        {
            if (tokenLabel != null)
            {
                string tok = ReadPairingToken();
                tokenLabel.Text = "Token:  " + (string.IsNullOrEmpty(tok) ? "(start server)" : tok);
            }
            bool up = IsServerRunning();
            if (up)
            {
                statusLabel.Text = "● Server Running";
                statusLabel.ForeColor = Color.FromArgb(70, 212, 187);
                startStopBtn.Text = "Stop Server";
                startStopBtn.BackColor = Color.FromArgb(240, 80, 79);
                startStopBtn.ForeColor = Color.White;
            }
            else
            {
                statusLabel.Text = "● Server Stopped";
                statusLabel.ForeColor = Color.FromArgb(145, 150, 165);
                startStopBtn.Text = "Start Server";
                startStopBtn.BackColor = Color.FromArgb(34, 36, 44);
                startStopBtn.ForeColor = Color.White;
            }

            if (IsPanelRunning())
            {
                panelBtn.Text = "Close Monitor Panel";
                panelBtn.BackColor = Color.FromArgb(240, 80, 79);
                panelBtn.ForeColor = Color.White;
            }
            else
            {
                panelBtn.Text = "Launch Panel on Monitor";
                panelBtn.BackColor = Color.FromArgb(70, 212, 187);
                panelBtn.ForeColor = Color.FromArgb(7, 28, 24);
            }
        }

        private void LoadConfig()
        {
            try
            {
                if (!File.Exists(configPath)) return;
                foreach (var line in File.ReadAllLines(configPath))
                {
                    var parts = line.Split('=');
                    if (parts.Length != 2) continue;
                    if (parts[0] == "kiosk") kioskChk.Checked = parts[1] == "1";
                    if (parts[0] == "autoPanel") autoPanelChk.Checked = parts[1] == "1";
                }
            }
            catch { }
        }

        private void SaveConfig()
        {
            try
            {
                File.WriteAllLines(configPath, new[]
                {
                    "kiosk=" + (kioskChk.Checked ? "1" : "0"),
                    "autoPanel=" + (autoPanelChk.Checked ? "1" : "0")
                });
            }
            catch { }
        }

        private bool IsStartupEnabled()
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, false))
                {
                    return key != null && key.GetValue(RunValueName) != null;
                }
            }
            catch { return false; }
        }

        private void SetStartup(bool enable)
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, true))
                {
                    if (key == null) return;
                    if (enable) key.SetValue(RunValueName, "\"" + Application.ExecutablePath + "\" --minimized");
                    else key.DeleteValue(RunValueName, false);
                }
            }
            catch { }
        }

        private static string GetLocalIPv4()
        {
            try
            {
                foreach (var ip in Dns.GetHostEntry(Dns.GetHostName()).AddressList)
                {
                    if (ip.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(ip))
                        return ip.ToString();
                }
            }
            catch { }
            return "localhost";
        }

        private static GraphicsPath RoundedRect(Rectangle bounds, int radius)
        {
            var path = new GraphicsPath();
            int d = radius * 2;
            path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        private static Icon CreateTactileIcon()
        {
            using (var bmp = new Bitmap(32, 32))
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.FromArgb(11, 13, 20));
                using (var bWhite = new SolidBrush(Color.FromArgb(235, 255, 255, 255)))
                using (var bTeal = new SolidBrush(Color.FromArgb(255, 70, 212, 187)))
                using (var bDim = new SolidBrush(Color.FromArgb(55, 255, 255, 255)))
                using (var bDot = new SolidBrush(Color.FromArgb(255, 7, 28, 24)))
                {
                    using (var p1 = RoundedRect(new Rectangle(5, 5, 9, 9), 2)) g.FillPath(bWhite, p1);
                    using (var p2 = RoundedRect(new Rectangle(18, 5, 9, 9), 2)) g.FillPath(bTeal, p2);
                    using (var p3 = RoundedRect(new Rectangle(5, 18, 9, 9), 2)) g.FillPath(bDim, p3);
                    using (var p4 = RoundedRect(new Rectangle(18, 18, 9, 9), 2)) g.FillPath(bWhite, p4);
                    g.FillEllipse(bDot, 21, 8, 3, 3);
                }
                return Icon.FromHandle(bmp.GetHicon());
            }
        }
    }
}
