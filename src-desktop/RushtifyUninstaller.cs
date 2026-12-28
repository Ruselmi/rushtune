using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;
using Microsoft.Win32;

namespace RushTune
{
    static class RushTuneUninstaller
    {
        [STAThread]
        static void Main(string[] args)
        {
            DialogResult res = MessageBox.Show(
                "Apakah Anda yakin ingin menghapus (uninstall) RushTune dari laptop Anda?",
                "Uninstall RushTune",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question
            );

            if (res != DialogResult.Yes)
            {
                return;
            }

            try
            {
                // 1. Terminate running processes
                string[] procsToKill = new string[] { "rushtune", "rushtune-engine", "RushTune", "rushtify", "rushtify-engine", "Rushtify" };
                foreach (string pName in procsToKill)
                {
                    try
                    {
                        Process[] running = Process.GetProcessesByName(pName);
                        foreach (Process p in running)
                        {
                            try { p.Kill(); } catch { }
                        }
                    }
                    catch { }
                }

                // 2. Remove Shortcuts
                string desktopShortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Desktop), "RushTune.lnk");
                if (File.Exists(desktopShortcut))
                {
                    try { File.Delete(desktopShortcut); } catch { }
                }

                string startMenuShortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs", "RushTune.lnk");
                if (File.Exists(startMenuShortcut))
                {
                    try { File.Delete(startMenuShortcut); } catch { }
                }

                // 3. Remove Registry Uninstall Key
                try
                {
                    Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\RushTune", false);
                    Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Rushtify", false);
                }
                catch { }

                // 4. Delete app directory except self, then trigger background cleanup
                string appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
                string[] files = Directory.GetFiles(appDir, "*", SearchOption.AllDirectories);
                foreach (string f in files)
                {
                    if (!f.EndsWith("Uninstall.exe", StringComparison.OrdinalIgnoreCase))
                    {
                        try { File.Delete(f); } catch { }
                    }
                }

                // Self deletion via cmd
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "cmd.exe";
                psi.Arguments = string.Format("/c timeout /t 1 /nobreak >nul & rmdir /s /q \"{0}\"", appDir);
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(psi);

                MessageBox.Show(
                    "RushTune telah berhasil dihapus dari laptop Anda.",
                    "Uninstall Selesai",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information
                );
            }
            catch (Exception ex)
            {
                MessageBox.Show("Gagal menghapus RushTune: " + ex.Message, "Uninstall Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }
}
