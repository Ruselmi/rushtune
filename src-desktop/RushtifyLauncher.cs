using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace Rushtify
{
    static class RushtifyLauncher
    {
        private static Process engineProc = null;
        private static NotifyIcon trayIcon = null;

        [STAThread]
        static void Main(string[] args)
        {
            try
            {
                string appDir = AppDomain.CurrentDomain.BaseDirectory;
                string engineExe = Path.Combine(appDir, "rushtify-engine.exe");
                if (!File.Exists(engineExe))
                {
                    engineExe = Path.Combine(appDir, "rushtify.exe");
                }

                string appUrl = "http://127.0.0.1:7180";

                // Check if server is already running
                bool isRunning = IsServerOnline(appUrl);
                if (!isRunning && File.Exists(engineExe))
                {
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = engineExe;
                    psi.WorkingDirectory = appDir;
                    psi.CreateNoWindow = true;
                    psi.WindowStyle = ProcessWindowStyle.Hidden;
                    psi.UseShellExecute = false;
                    engineProc = Process.Start(psi);

                    // Wait up to 6 seconds for server to start
                    for (int i = 0; i < 60; i++)
                    {
                        Thread.Sleep(100);
                        if (IsServerOnline(appUrl))
                        {
                            isRunning = true;
                            break;
                        }
                    }
                }

                // Launch desktop app window
                Process browserProc = LaunchAppWindow(appUrl);

                // Set up tray icon so Rushtify runs smoothly in the background
                SetupTray(appUrl, appDir);

                if (browserProc != null)
                {
                    browserProc.WaitForExit();
                }

                Cleanup();
            }
            catch (Exception ex)
            {
                MessageBox.Show("Gagal membuka Rushtify:\n" + ex.Message, "Rushtify", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Cleanup();
            }
        }

        static void SetupTray(string appUrl, string appDir)
        {
            try
            {
                trayIcon = new NotifyIcon();
                string iconPath = Path.Combine(appDir, "app.ico");
                if (File.Exists(iconPath))
                {
                    trayIcon.Icon = new Icon(iconPath);
                }
                else
                {
                    trayIcon.Icon = SystemIcons.Application;
                }
                trayIcon.Text = "Rushtify - Pemutar Musik";
                trayIcon.Visible = true;

                ContextMenu menu = new ContextMenu();
                menu.MenuItems.Add("Buka Rushtify", (s, e) => LaunchAppWindow(appUrl));
                menu.MenuItems.Add("Keluar", (s, e) => {
                    Cleanup();
                    Environment.Exit(0);
                });
                trayIcon.ContextMenu = menu;
                trayIcon.DoubleClick += (s, e) => LaunchAppWindow(appUrl);
            }
            catch { }
        }

        static void Cleanup()
        {
            try
            {
                if (trayIcon != null)
                {
                    trayIcon.Visible = false;
                    trayIcon.Dispose();
                }
            }
            catch { }

            try
            {
                if (engineProc != null && !engineProc.HasExited)
                {
                    engineProc.Kill();
                }
            }
            catch { }
        }

        static bool IsServerOnline(string url)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Timeout = 1000;
                req.Method = "GET";
                using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
                {
                    return (res.StatusCode == HttpStatusCode.OK);
                }
            }
            catch
            {
                return false;
            }
        }

        static Process LaunchAppWindow(string url)
        {
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string profileDir = Path.Combine(localAppData, "Rushtify", "BrowserProfile");
            Directory.CreateDirectory(profileDir);

            string[] candidateBrowsers = new string[]
            {
                @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
            };

            string chosenBrowser = null;
            foreach (string b in candidateBrowsers)
            {
                if (File.Exists(b))
                {
                    chosenBrowser = b;
                    break;
                }
            }

            if (chosenBrowser != null)
            {
                string arguments = string.Format(
                    "--app=\"{0}\" --user-data-dir=\"{1}\" --window-size=1280,820 --no-first-run --no-default-browser-check --app-id=RushtifyApp",
                    url, profileDir
                );

                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = chosenBrowser;
                psi.Arguments = arguments;
                psi.UseShellExecute = false;
                return Process.Start(psi);
            }
            else
            {
                return Process.Start(url);
            }
        }
    }
}
