using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace RushTune
{
    public class InstallerForm : Form
    {
        private Label lblTitle;
        private Label lblSubtitle;
        private Label lblStatus;
        private ProgressBar progressBar;
        private CheckBox chkLaunch;
        private Button btnFinish;
        private Panel panelHeader;

        private string installDir;
        private bool isCompleted = false;

        public InstallerForm()
        {
            this.Text = "Instalasi RushTune";
            this.Size = new Size(500, 360);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.FormBorderStyle = FormBorderStyle.FixedDialog;
            this.MaximizeBox = false;
            this.MinimizeBox = false;
            this.BackColor = Color.FromArgb(13, 14, 21);
            this.ForeColor = Color.White;
            this.Font = new Font("Segoe UI", 9F, FontStyle.Regular);

            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            installDir = Path.Combine(localAppData, "Programs", "RushTune");

            InitUI();
        }

        private void InitUI()
        {
            // Header panel
            panelHeader = new Panel();
            panelHeader.Dock = DockStyle.Top;
            panelHeader.Height = 100;
            panelHeader.BackColor = Color.FromArgb(20, 22, 34);
            panelHeader.Padding = new Padding(24, 18, 24, 12);

            lblTitle = new Label();
            lblTitle.Text = "RUSHTUNE";
            lblTitle.Font = new Font("Segoe UI", 16F, FontStyle.Bold);
            lblTitle.ForeColor = Color.FromArgb(85, 242, 147); // Accent color
            lblTitle.AutoSize = true;
            lblTitle.Location = new Point(24, 20);

            lblSubtitle = new Label();
            lblSubtitle.Text = "Pemutar Musik Modern (100% Rust Core + AMLL Lyrics Engine)";
            lblSubtitle.Font = new Font("Segoe UI", 9.5F, FontStyle.Regular);
            lblSubtitle.ForeColor = Color.FromArgb(148, 163, 184);
            lblSubtitle.AutoSize = true;
            lblSubtitle.Location = new Point(25, 54);

            panelHeader.Controls.Add(lblTitle);
            panelHeader.Controls.Add(lblSubtitle);
            this.Controls.Add(panelHeader);

            // Status label
            lblStatus = new Label();
            lblStatus.Text = "Menyiapkan proses instalasi...";
            lblStatus.Location = new Point(28, 130);
            lblStatus.Size = new Size(440, 24);
            lblStatus.ForeColor = Color.FromArgb(226, 232, 240);
            this.Controls.Add(lblStatus);

            // Progress bar
            progressBar = new ProgressBar();
            progressBar.Location = new Point(28, 160);
            progressBar.Size = new Size(430, 24);
            progressBar.Style = ProgressBarStyle.Continuous;
            progressBar.Value = 10;
            this.Controls.Add(progressBar);

            // Checkbox launch
            chkLaunch = new CheckBox();
            chkLaunch.Text = "Jalankan RushTune setelah selesai";
            chkLaunch.Checked = true;
            chkLaunch.Location = new Point(28, 210);
            chkLaunch.AutoSize = true;
            chkLaunch.ForeColor = Color.FromArgb(203, 213, 225);
            chkLaunch.Visible = false;
            this.Controls.Add(chkLaunch);

            // Button finish
            btnFinish = new Button();
            btnFinish.Text = "Memasang...";
            btnFinish.Location = new Point(338, 260);
            btnFinish.Size = new Size(120, 36);
            btnFinish.FlatStyle = FlatStyle.Flat;
            btnFinish.FlatAppearance.BorderSize = 0;
            btnFinish.BackColor = Color.FromArgb(30, 41, 59);
            btnFinish.ForeColor = Color.FromArgb(148, 163, 184);
            btnFinish.Enabled = false;
            btnFinish.Click += (s, e) => {
                if (isCompleted)
                {
                    if (chkLaunch.Checked)
                    {
                        string launcherExe = Path.Combine(installDir, "RushTune.exe");
                        if (File.Exists(launcherExe))
                        {
                            ProcessStartInfo psi = new ProcessStartInfo(launcherExe);
                            psi.WorkingDirectory = installDir;
                            Process.Start(psi);
                        }
                    }
                    this.Close();
                }
            };
            this.Controls.Add(btnFinish);
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            Thread t = new Thread(DoInstall);
            t.IsBackground = true;
            t.Start();
        }

        private void SetStatus(string msg, int progress)
        {
            if (this.InvokeRequired)
            {
                this.Invoke(new Action(() => SetStatus(msg, progress)));
                return;
            }
            lblStatus.Text = msg;
            progressBar.Value = Math.Min(100, Math.Max(0, progress));
        }

        public void RunSilentInstall()
        {
            try
            {
                string[] procs = new string[] { "rushtune", "rushtune-engine", "RushTune", "rushtify", "rushtify-engine", "Rushtify" };
                foreach (string p in procs)
                {
                    try
                    {
                        foreach (Process proc in Process.GetProcessesByName(p))
                        {
                            try { proc.Kill(); } catch { }
                        }
                    }
                    catch { }
                }
                Thread.Sleep(300);

                if (!Directory.Exists(installDir))
                {
                    Directory.CreateDirectory(installDir);
                }

                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream resStream = asm.GetManifestResourceStream("Payload"))
                {
                    if (resStream != null)
                    {
                        string tempZip = Path.Combine(Path.GetTempPath(), "rushtune_payload_" + Guid.NewGuid().ToString("N") + ".zip");
                        using (FileStream fs = new FileStream(tempZip, FileMode.Create, FileAccess.Write))
                        {
                            resStream.CopyTo(fs);
                        }
                        ZipFile.ExtractToDirectory(tempZip, installDir);
                        try { File.Delete(tempZip); } catch { }
                    }
                }

                string targetExe = Path.Combine(installDir, "RushTune.exe");
                string iconPath = Path.Combine(installDir, "app.ico");

                string desktopPath = Environment.GetFolderPath(Environment.SpecialFolder.Desktop);
                string desktopLnk = Path.Combine(desktopPath, "RushTune.lnk");
                CreateShortcut(desktopLnk, targetExe, installDir, iconPath, "RushTune - Pemutar Musik Modern");

                string startMenuPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs");
                string startMenuLnk = Path.Combine(startMenuPath, "RushTune.lnk");
                CreateShortcut(startMenuLnk, targetExe, installDir, iconPath, "RushTune - Pemutar Musik Modern");

                RegisterInWindows(targetExe, iconPath);
                Console.WriteLine("RushTune successfully installed to " + installDir);
            }
            catch (Exception ex)
            {
                Console.WriteLine("Installation error: " + ex.Message);
            }
        }

        private void DoInstall()
        {
            try
            {
                // 1. Kill old processes
                SetStatus("Menghentikan proses RushTune lama...", 20);
                string[] procs = new string[] { "rushtune", "rushtune-engine", "RushTune", "rushtify", "rushtify-engine", "Rushtify" };
                foreach (string p in procs)
                {
                    try
                    {
                        foreach (Process proc in Process.GetProcessesByName(p))
                        {
                            try { proc.Kill(); } catch { }
                        }
                    }
                    catch { }
                }
                Thread.Sleep(300);

                // 2. Prepare target directory
                SetStatus("Menyiapkan folder instalasi...", 35);
                if (!Directory.Exists(installDir))
                {
                    Directory.CreateDirectory(installDir);
                }

                // 3. Extract payload
                SetStatus("Mengekstrak file aplikasi & mesin Rust...", 50);
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream resStream = asm.GetManifestResourceStream("Payload"))
                {
                    if (resStream == null)
                    {
                        throw new Exception("Sumber daya paket instalasi (Payload) tidak ditemukan!");
                    }

                    string tempZip = Path.Combine(Path.GetTempPath(), "rushtune_payload_" + Guid.NewGuid().ToString("N") + ".zip");
                    using (FileStream fs = new FileStream(tempZip, FileMode.Create, FileAccess.Write))
                    {
                        resStream.CopyTo(fs);
                    }

                    ZipFile.ExtractToDirectory(tempZip, installDir);
                    try { File.Delete(tempZip); } catch { }
                }

                // 4. Create Shortcuts
                SetStatus("Membuat pintasan Desktop & Menu Mulai...", 75);
                string targetExe = Path.Combine(installDir, "RushTune.exe");
                string iconPath = Path.Combine(installDir, "app.ico");

                // Desktop shortcut
                string desktopPath = Environment.GetFolderPath(Environment.SpecialFolder.Desktop);
                string desktopLnk = Path.Combine(desktopPath, "RushTune.lnk");
                CreateShortcut(desktopLnk, targetExe, installDir, iconPath, "RushTune - Pemutar Musik Modern");

                // Start Menu shortcut
                string startMenuPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs");
                string startMenuLnk = Path.Combine(startMenuPath, "RushTune.lnk");
                CreateShortcut(startMenuLnk, targetExe, installDir, iconPath, "RushTune - Pemutar Musik Modern");

                // 5. Windows Registry
                SetStatus("Mendaftarkan aplikasi ke Windows...", 90);
                RegisterInWindows(targetExe, iconPath);

                // 6. Complete
                SetStatus("Instalasi berhasil selesai! RushTune siap digunakan.", 100);
                this.Invoke(new Action(() => {
                    isCompleted = true;
                    chkLaunch.Visible = true;
                    btnFinish.Text = "Selesai";
                    btnFinish.Enabled = true;
                    btnFinish.BackColor = Color.FromArgb(85, 242, 147);
                    btnFinish.ForeColor = Color.FromArgb(13, 14, 21);
                    btnFinish.Font = new Font("Segoe UI", 9.5F, FontStyle.Bold);
                }));
            }
            catch (Exception ex)
            {
                this.Invoke(new Action(() => {
                    lblStatus.Text = "Gagal memasang: " + ex.Message;
                    lblStatus.ForeColor = Color.FromArgb(248, 113, 113);
                    btnFinish.Text = "Tutup";
                    btnFinish.Enabled = true;
                    btnFinish.BackColor = Color.FromArgb(220, 38, 38);
                    btnFinish.ForeColor = Color.White;
                }));
            }
        }

        private void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string iconPath, string description)
        {
            try
            {
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                if (shellType != null)
                {
                    dynamic shell = Activator.CreateInstance(shellType);
                    dynamic shortcut = shell.CreateShortcut(shortcutPath);
                    shortcut.TargetPath = targetPath;
                    shortcut.WorkingDirectory = workingDir;
                    shortcut.IconLocation = iconPath + ",0";
                    shortcut.Description = description;
                    shortcut.Save();
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine("Shortcut error: " + ex.Message);
            }
        }

        private void RegisterInWindows(string targetExe, string iconPath)
        {
            try
            {
                string uninstallerExe = Path.Combine(installDir, "Uninstall.exe");
                string keyPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\RushTune";
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(keyPath))
                {
                    if (key != null)
                    {
                        key.SetValue("DisplayName", "RushTune");
                        key.SetValue("DisplayVersion", "2.0.0");
                        key.SetValue("Publisher", "RushTune Team");
                        key.SetValue("InstallLocation", installDir);
                        key.SetValue("DisplayIcon", iconPath + ",0");
                        key.SetValue("UninstallString", "\"" + uninstallerExe + "\"");
                        key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                        key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                        key.SetValue("EstimatedSize", 42000, RegistryValueKind.DWord);
                    }
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine("Registry error: " + ex.Message);
            }
        }
    }

    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            bool isSilent = false;
            foreach (string a in args)
            {
                if (a.Equals("/s", StringComparison.OrdinalIgnoreCase) || a.Equals("/silent", StringComparison.OrdinalIgnoreCase))
                {
                    isSilent = true;
                    break;
                }
            }

            if (isSilent)
            {
                InstallerForm form = new InstallerForm();
                form.RunSilentInstall();
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new InstallerForm());
        }
    }
}
