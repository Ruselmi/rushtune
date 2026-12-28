using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace RushTune
{
    public class OptionItem
    {
        public string Code;
        public string Label;
        public OptionItem(string code, string label) { Code = code; Label = label; }
        public override string ToString() { return Label; }
    }

    public class AiModelItem
    {
        public string Id;
        public string FileName;
        public string Label;
        public string PrimaryUrl;
        public string FallbackUrl;
        public AiModelItem(string id, string fileName, string label, string primaryUrl, string fallbackUrl)
        {
            Id = id; FileName = fileName; Label = label; PrimaryUrl = primaryUrl; FallbackUrl = fallbackUrl;
        }
        public override string ToString() { return Label; }
    }

    public class InstallerForm : Form
    {
        private static readonly string[] DESKTOP_PKG_URLS = new string[] {
            "https://github.com/Ruselmi/rushtune/releases/latest/download/RushTune-Windows-Desktop.zip",
            "https://github.com/Ruselmi/rushtune/releases/download/v0.4.3.1/RushTune-Windows-Desktop.zip"
        };

        private Label lblTitle;
        private Label lblSubtitle;
        private Label lblLang;
        private ComboBox cmbLang;
        private Label lblCountry;
        private ComboBox cmbCountry;
        private CheckBox chkDownloadAi;
        private ComboBox cmbAiModel;
        private Label lblStatus;
        private ProgressBar progressBar;
        private CheckBox chkLaunch;
        private Button btnAction;
        private Panel panelHeader;

        private string installDir;
        private bool isUpdateMode = false;
        private bool isInstalling = false;
        private bool isCompleted = false;

        private string selectedLang = "id";
        private string selectedCountry = "ID";
        private bool downloadAi = false;
        private AiModelItem selectedAi = null;

        public InstallerForm()
        {
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;

            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            installDir = Path.Combine(localAppData, "Programs", "RushTune");
            isUpdateMode = File.Exists(Path.Combine(installDir, "RushTune.exe"));

            this.Text = isUpdateMode ? "Pembaruan RushTune" : "Instalasi RushTune";
            this.Size = new Size(540, 490);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.FormBorderStyle = FormBorderStyle.FixedDialog;
            this.MaximizeBox = false;
            this.MinimizeBox = false;
            this.BackColor = Color.FromArgb(13, 14, 21);
            this.ForeColor = Color.White;
            this.Font = new Font("Segoe UI", 9F, FontStyle.Regular);

            InitUI();
        }

        private void InitUI()
        {
            panelHeader = new Panel();
            panelHeader.Dock = DockStyle.Top;
            panelHeader.Height = 88;
            panelHeader.BackColor = Color.FromArgb(20, 22, 34);

            lblTitle = new Label();
            lblTitle.Text = isUpdateMode ? "PERBARUI RUSHTUNE" : "RUSHTUNE v0.4.3.1";
            lblTitle.Font = new Font("Segoe UI", 16F, FontStyle.Bold);
            lblTitle.ForeColor = Color.FromArgb(85, 242, 147);
            lblTitle.AutoSize = true;
            lblTitle.Location = new Point(24, 16);

            lblSubtitle = new Label();
            lblSubtitle.Text = isUpdateMode
                ? "RushTune sudah terpasang — perbarui ke versi terbaru dari GitHub Releases"
                : "Web Installer Ringan (unduh Tauri v2 + Rust Core terbaru dari GitHub)";
            lblSubtitle.Font = new Font("Segoe UI", 9F, FontStyle.Regular);
            lblSubtitle.ForeColor = Color.FromArgb(148, 163, 184);
            lblSubtitle.AutoSize = true;
            lblSubtitle.Location = new Point(25, 50);

            panelHeader.Controls.Add(lblTitle);
            panelHeader.Controls.Add(lblSubtitle);
            this.Controls.Add(panelHeader);

            lblLang = new Label();
            lblLang.Text = "Bahasa Antarmuka (25 Bahasa):";
            lblLang.Location = new Point(26, 108);
            lblLang.AutoSize = true;
            lblLang.ForeColor = Color.FromArgb(226, 232, 240);
            this.Controls.Add(lblLang);

            cmbLang = new ComboBox();
            cmbLang.Location = new Point(28, 130);
            cmbLang.Size = new Size(468, 28);
            cmbLang.DropDownStyle = ComboBoxStyle.DropDownList;
            cmbLang.BackColor = Color.FromArgb(28, 31, 46);
            cmbLang.ForeColor = Color.White;
            cmbLang.FlatStyle = FlatStyle.Flat;
            cmbLang.Items.AddRange(new object[] {
                new OptionItem("id", "Indonesia (id)"),
                new OptionItem("en", "English (en)"),
                new OptionItem("jv", "Jawa (jv)"),
                new OptionItem("su", "Sunda (su)"),
                new OptionItem("ms", "Melayu (ms)"),
                new OptionItem("ja", "日本語 / Japanese (ja)"),
                new OptionItem("ko", "한국어 / Korean (ko)"),
                new OptionItem("zh", "中文 / Chinese (zh)"),
                new OptionItem("zh-TW", "繁體中文 / Traditional Chinese (zh-TW)"),
                new OptionItem("es", "Español / Spanish (es)"),
                new OptionItem("fr", "Français / French (fr)"),
                new OptionItem("de", "Deutsch / German (de)"),
                new OptionItem("pt", "Português / Portuguese (pt)"),
                new OptionItem("it", "Italiano / Italian (it)"),
                new OptionItem("nl", "Nederlands / Dutch (nl)"),
                new OptionItem("ru", "Русский / Russian (ru)"),
                new OptionItem("ar", "العربية / Arabic (ar)"),
                new OptionItem("hi", "हिन्दी / Hindi (hi)"),
                new OptionItem("bn", "বাংলা / Bengali (bn)"),
                new OptionItem("th", "ไทย / Thai (th)"),
                new OptionItem("vi", "Tiếng Việt / Vietnamese (vi)"),
                new OptionItem("tl", "Filipino / Tagalog (tl)"),
                new OptionItem("tr", "Türkçe / Turkish (tr)"),
                new OptionItem("pl", "Polski / Polish (pl)"),
                new OptionItem("uk", "Українська / Ukrainian (uk)")
            });
            cmbLang.SelectedIndex = 0;
            this.Controls.Add(cmbLang);

            lblCountry = new Label();
            lblCountry.Text = "Negara / Wilayah Konten (50 Negara):";
            lblCountry.Location = new Point(26, 168);
            lblCountry.AutoSize = true;
            lblCountry.ForeColor = Color.FromArgb(226, 232, 240);
            this.Controls.Add(lblCountry);

            cmbCountry = new ComboBox();
            cmbCountry.Location = new Point(28, 190);
            cmbCountry.Size = new Size(468, 28);
            cmbCountry.DropDownStyle = ComboBoxStyle.DropDownList;
            cmbCountry.BackColor = Color.FromArgb(28, 31, 46);
            cmbCountry.ForeColor = Color.White;
            cmbCountry.FlatStyle = FlatStyle.Flat;
            cmbCountry.Items.AddRange(new object[] {
                new OptionItem("ID", "Indonesia (ID)"),
                new OptionItem("MY", "Malaysia (MY)"),
                new OptionItem("SG", "Singapore (SG)"),
                new OptionItem("TH", "Thailand (TH)"),
                new OptionItem("PH", "Philippines (PH)"),
                new OptionItem("VN", "Vietnam (VN)"),
                new OptionItem("BN", "Brunei (BN)"),
                new OptionItem("JP", "Japan (JP)"),
                new OptionItem("KR", "South Korea (KR)"),
                new OptionItem("TW", "Taiwan (TW)"),
                new OptionItem("HK", "Hong Kong (HK)"),
                new OptionItem("CN", "China (CN)"),
                new OptionItem("IN", "India (IN)"),
                new OptionItem("PK", "Pakistan (PK)"),
                new OptionItem("BD", "Bangladesh (BD)"),
                new OptionItem("US", "United States (US)"),
                new OptionItem("CA", "Canada (CA)"),
                new OptionItem("MX", "Mexico (MX)"),
                new OptionItem("BR", "Brazil (BR)"),
                new OptionItem("AR", "Argentina (AR)"),
                new OptionItem("CO", "Colombia (CO)"),
                new OptionItem("CL", "Chile (CL)"),
                new OptionItem("PE", "Peru (PE)"),
                new OptionItem("GB", "United Kingdom (GB)"),
                new OptionItem("DE", "Germany (DE)"),
                new OptionItem("FR", "France (FR)"),
                new OptionItem("IT", "Italy (IT)"),
                new OptionItem("ES", "Spain (ES)"),
                new OptionItem("NL", "Netherlands (NL)"),
                new OptionItem("BE", "Belgium (BE)"),
                new OptionItem("CH", "Switzerland (CH)"),
                new OptionItem("AT", "Austria (AT)"),
                new OptionItem("SE", "Sweden (SE)"),
                new OptionItem("NO", "Norway (NO)"),
                new OptionItem("DK", "Denmark (DK)"),
                new OptionItem("FI", "Finland (FI)"),
                new OptionItem("PL", "Poland (PL)"),
                new OptionItem("PT", "Portugal (PT)"),
                new OptionItem("IE", "Ireland (IE)"),
                new OptionItem("RU", "Russia (RU)"),
                new OptionItem("UA", "Ukraine (UA)"),
                new OptionItem("TR", "Turkey (TR)"),
                new OptionItem("SA", "Saudi Arabia (SA)"),
                new OptionItem("AE", "United Arab Emirates (AE)"),
                new OptionItem("EG", "Egypt (EG)"),
                new OptionItem("ZA", "South Africa (ZA)"),
                new OptionItem("NG", "Nigeria (NG)"),
                new OptionItem("AU", "Australia (AU)"),
                new OptionItem("NZ", "New Zealand (NZ)"),
                new OptionItem("ZZ", "Global / Semua Negara (ZZ)")
            });
            cmbCountry.SelectedIndex = 0;
            this.Controls.Add(cmbCountry);

            chkDownloadAi = new CheckBox();
            chkDownloadAi.Text = "Unduh Model AI Pemisah Suara (stems.cpp GGUF) sekalian";
            chkDownloadAi.Checked = false;
            chkDownloadAi.Location = new Point(28, 232);
            chkDownloadAi.AutoSize = true;
            chkDownloadAi.ForeColor = Color.FromArgb(85, 242, 147);
            chkDownloadAi.CheckedChanged += (s, e) => { cmbAiModel.Enabled = chkDownloadAi.Checked; };
            this.Controls.Add(chkDownloadAi);

            cmbAiModel = new ComboBox();
            cmbAiModel.Location = new Point(28, 258);
            cmbAiModel.Size = new Size(468, 28);
            cmbAiModel.DropDownStyle = ComboBoxStyle.DropDownList;
            cmbAiModel.BackColor = Color.FromArgb(28, 31, 46);
            cmbAiModel.ForeColor = Color.White;
            cmbAiModel.FlatStyle = FlatStyle.Flat;
            cmbAiModel.Enabled = false;
            cmbAiModel.Items.AddRange(new object[] {
                new AiModelItem(
                    "htdemucs-6s-f16",
                    "htdemucs_6s-27M-v1.0-F16.gguf",
                    "HTDemucs 6-Stem F16 (74.3 MB — Direkomendasikan)",
                    "https://github.com/Ruselmi/rushtune/releases/download/v0.4/htdemucs_6s-27M-v1.0-F16.gguf",
                    "https://huggingface.co/thepatch/htdemucs-GGUF/resolve/main/htdemucs_6s-27M-v1.0-F16.gguf"
                ),
                new AiModelItem(
                    "htdemucs-4s-f16",
                    "htdemucs-42M-v1.0-F16.gguf",
                    "HTDemucs 4-Stem F16 (105 MB — Vokal/Bass/Drum/Lain)",
                    "https://huggingface.co/thepatch/htdemucs-GGUF/resolve/main/htdemucs-42M-v1.0-F16.gguf",
                    null
                )
            });
            cmbAiModel.SelectedIndex = 0;
            this.Controls.Add(cmbAiModel);

            lblStatus = new Label();
            lblStatus.Text = isUpdateMode
                ? "Siap memperbarui RushTune di: " + installDir + " (data lagu & akun tetap aman)"
                : "Siap memasang RushTune ke: " + installDir;
            lblStatus.Location = new Point(28, 302);
            lblStatus.Size = new Size(468, 38);
            lblStatus.ForeColor = Color.FromArgb(203, 213, 225);
            this.Controls.Add(lblStatus);

            progressBar = new ProgressBar();
            progressBar.Location = new Point(28, 344);
            progressBar.Size = new Size(468, 22);
            progressBar.Style = ProgressBarStyle.Continuous;
            progressBar.Value = 0;
            this.Controls.Add(progressBar);

            chkLaunch = new CheckBox();
            chkLaunch.Text = "Jalankan RushTune setelah selesai";
            chkLaunch.Checked = true;
            chkLaunch.Location = new Point(28, 386);
            chkLaunch.AutoSize = true;
            chkLaunch.ForeColor = Color.FromArgb(203, 213, 225);
            chkLaunch.Visible = false;
            this.Controls.Add(chkLaunch);

            btnAction = new Button();
            btnAction.Text = isUpdateMode ? "Perbarui Sekarang" : "Pasang Sekarang";
            btnAction.Location = new Point(336, 382);
            btnAction.Size = new Size(160, 38);
            btnAction.FlatStyle = FlatStyle.Flat;
            btnAction.FlatAppearance.BorderSize = 0;
            btnAction.BackColor = Color.FromArgb(85, 242, 147);
            btnAction.ForeColor = Color.FromArgb(13, 14, 21);
            btnAction.Font = new Font("Segoe UI", 9.5F, FontStyle.Bold);
            btnAction.Cursor = Cursors.Hand;
            btnAction.Click += (s, e) => {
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
                    return;
                }
                if (isInstalling) return;

                isInstalling = true;
                OptionItem lItem = cmbLang.SelectedItem as OptionItem;
                OptionItem cItem = cmbCountry.SelectedItem as OptionItem;
                selectedLang = lItem != null ? lItem.Code : "id";
                selectedCountry = cItem != null ? cItem.Code : "ID";
                downloadAi = chkDownloadAi.Checked;
                selectedAi = cmbAiModel.SelectedItem as AiModelItem;

                cmbLang.Enabled = false;
                cmbCountry.Enabled = false;
                chkDownloadAi.Enabled = false;
                cmbAiModel.Enabled = false;
                btnAction.Enabled = false;
                btnAction.Text = isUpdateMode ? "Memperbarui..." : "Memasang...";
                btnAction.BackColor = Color.FromArgb(30, 41, 59);
                btnAction.ForeColor = Color.FromArgb(148, 163, 184);

                Thread t = new Thread(DoInstall);
                t.IsBackground = true;
                t.Start();
            };
            this.Controls.Add(btnAction);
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

        private bool DownloadFileWithProgress(string[] urls, string outFile, string label, int pctStart, int pctEnd, out string errMsg)
        {
            errMsg = "";
            string partFile = outFile + ".part";
            foreach (string url in urls)
            {
                if (string.IsNullOrEmpty(url)) continue;
                try
                {
                    if (File.Exists(partFile)) File.Delete(partFile);
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                    req.UserAgent = "RushTune-WebSetup/0.4.3.1";
                    req.Timeout = 30000;
                    req.ReadWriteTimeout = 120000;
                    req.AllowAutoRedirect = true;

                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (Stream stream = resp.GetResponseStream())
                    using (FileStream fs = new FileStream(partFile, FileMode.Create, FileAccess.Write))
                    {
                        long total = resp.ContentLength;
                        long received = 0;
                        byte[] buf = new byte[32768];
                        int read;
                        int lastPct = -1;
                        while ((read = stream.Read(buf, 0, buf.Length)) > 0)
                        {
                            fs.Write(buf, 0, read);
                            received += read;
                            int pct = total > 0 ? (int)(pctStart + (received * (pctEnd - pctStart) / total)) : (pctStart + pctEnd) / 2;
                            if (pct != lastPct)
                            {
                                lastPct = pct;
                                double mb = received / (1024.0 * 1024.0);
                                double totMb = total > 0 ? total / (1024.0 * 1024.0) : 0;
                                string msg = totMb > 0
                                    ? string.Format("Mengunduh {0}: {1:0.0} / {2:0.0} MB ({3}%)", label, mb, totMb, (int)(received * 100 / total))
                                    : string.Format("Mengunduh {0}: {1:0.0} MB...", label, mb);
                                SetStatus(msg, pct);
                            }
                        }
                    }

                    if (File.Exists(outFile)) File.Delete(outFile);
                    File.Move(partFile, outFile);
                    return true;
                }
                catch (Exception ex)
                {
                    errMsg = ex.Message;
                    try { if (File.Exists(partFile)) File.Delete(partFile); } catch { }
                }
            }
            return false;
        }

        private void ExtractZipWithOverwrite(string zipPath, string targetDir)
        {
            using (ZipArchive archive = ZipFile.OpenRead(zipPath))
            {
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string destPath = Path.GetFullPath(Path.Combine(targetDir, entry.FullName));
                    if (!destPath.StartsWith(Path.GetFullPath(targetDir), StringComparison.OrdinalIgnoreCase))
                        continue;
                    if (string.IsNullOrEmpty(entry.Name))
                    {
                        Directory.CreateDirectory(destPath);
                        continue;
                    }
                    // Never overwrite user database on update
                    if (entry.Name.Equals("rushtify.db", StringComparison.OrdinalIgnoreCase) && File.Exists(destPath))
                        continue;
                    string dir = Path.GetDirectoryName(destPath);
                    if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
                    entry.ExtractToFile(destPath, true);
                }
            }
        }

        private void WriteSetupPrefs()
        {
            try
            {
                string webDir = Path.Combine(installDir, "web-ui");
                if (!Directory.Exists(webDir)) Directory.CreateDirectory(webDir);
                string aiId = (downloadAi && selectedAi != null) ? selectedAi.Id : "";
                string json = string.Format(
                    "{{\"version\":\"0.4.3.1\",\"lang\":\"{0}\",\"country\":\"{1}\",\"aiModel\":\"{2}\"}}",
                    selectedLang, selectedCountry, aiId
                );
                File.WriteAllText(Path.Combine(webDir, "setup-prefs.json"), json);
            }
            catch { }
        }

        private void KillOldProcesses()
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
        }

        public void RunSilentInstall()
        {
            try
            {
                KillOldProcesses();
                if (!Directory.Exists(installDir)) Directory.CreateDirectory(installDir);
                string tempZip = Path.Combine(Path.GetTempPath(), "rushtune_desktop_latest.zip");
                string err;
                if (!DownloadFileWithProgress(DESKTOP_PKG_URLS, tempZip, "RushTune Desktop", 10, 80, out err))
                    throw new Exception("Gagal mengunduh paket dari GitHub: " + err);
                ExtractZipWithOverwrite(tempZip, installDir);
                try { File.Delete(tempZip); } catch { }
                WriteSetupPrefs();

                string targetExe = Path.Combine(installDir, "RushTune.exe");
                string iconPath = Path.Combine(installDir, "app.ico");
                CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Desktop), "RushTune.lnk"), targetExe, installDir, iconPath, "RushTune - Pemutar Musik Modern");
                CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs", "RushTune.lnk"), targetExe, installDir, iconPath, "RushTune - Pemutar Musik Modern");
                RegisterInWindows(targetExe, iconPath);
                Console.WriteLine("RushTune v0.4.3.1 successfully installed to " + installDir);
            }
            catch (Exception ex)
            {
                Console.WriteLine("Installation error: " + ex.Message);
            }
        }

        private void DoInstall()
        {
            string tempZip = Path.Combine(Path.GetTempPath(), "rushtune_desktop_latest.zip");
            try
            {
                SetStatus("Menghentikan proses RushTune lama...", 6);
                KillOldProcesses();

                SetStatus("Menyiapkan folder instalasi...", 10);
                if (!Directory.Exists(installDir)) Directory.CreateDirectory(installDir);

                SetStatus("Menghubungi GitHub Releases...", 12);
                string dlErr;
                if (!DownloadFileWithProgress(DESKTOP_PKG_URLS, tempZip, "RushTune Desktop", 12, 58, out dlErr))
                {
                    throw new Exception("Gagal mengunduh dari GitHub: " + dlErr);
                }

                SetStatus("Mengekstrak Tauri v2 & mesin Rust terbaru...", 60);
                ExtractZipWithOverwrite(tempZip, installDir);
                try { File.Delete(tempZip); } catch { }
                WriteSetupPrefs();

                string aiNote = "";
                if (downloadAi && selectedAi != null)
                {
                    string modelsDir = Path.Combine(installDir, "downloads", "stems_models");
                    Directory.CreateDirectory(modelsDir);
                    string outFile = Path.Combine(modelsDir, selectedAi.FileName);
                    string aiErr;
                    if (!DownloadFileWithProgress(new string[] { selectedAi.PrimaryUrl, selectedAi.FallbackUrl }, outFile, selectedAi.FileName, 64, 92, out aiErr))
                    {
                        aiNote = " (Catatan: unduh AI gagal: " + aiErr + " — bisa diunduh lagi di Pengaturan AI.)";
                    }
                }

                SetStatus("Membuat pintasan Desktop & Menu Mulai...", 94);
                string targetExe = Path.Combine(installDir, "RushTune.exe");
                string iconPath = Path.Combine(installDir, "app.ico");
                CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Desktop), "RushTune.lnk"), targetExe, installDir, iconPath, "RushTune - Pemutar Musik Modern");
                CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs", "RushTune.lnk"), targetExe, installDir, iconPath, "RushTune - Pemutar Musik Modern");

                SetStatus("Mendaftarkan aplikasi ke Windows...", 97);
                RegisterInWindows(targetExe, iconPath);

                string doneMsg = isUpdateMode
                    ? "Pembaruan selesai! RushTune siap digunakan." + aiNote
                    : "Instalasi selesai! RushTune siap digunakan." + aiNote;
                SetStatus(doneMsg, 100);
                this.Invoke(new Action(() => {
                    isInstalling = false;
                    isCompleted = true;
                    chkLaunch.Visible = true;
                    btnAction.Text = "Selesai";
                    btnAction.Enabled = true;
                    btnAction.BackColor = Color.FromArgb(85, 242, 147);
                    btnAction.ForeColor = Color.FromArgb(13, 14, 21);
                }));
            }
            catch (Exception ex)
            {
                try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                this.Invoke(new Action(() => {
                    isInstalling = false;
                    lblStatus.Text = "Gagal: " + ex.Message;
                    lblStatus.ForeColor = Color.FromArgb(248, 113, 113);
                    btnAction.Text = "Tutup";
                    btnAction.Enabled = true;
                    btnAction.BackColor = Color.FromArgb(220, 38, 38);
                    btnAction.ForeColor = Color.White;
                    isCompleted = true;
                    chkLaunch.Checked = false;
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
                        key.SetValue("DisplayVersion", "0.4.3.1");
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
