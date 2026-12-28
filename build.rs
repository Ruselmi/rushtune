use std::env;
use std::fs;
use std::path::Path;
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-changed=web-ui/favicon.ico");
    println!("cargo:rerun-if-changed=app.rc");

    #[cfg(windows)]
    {
        // Resource (.res) hanya bisa dilink oleh linker MSVC (link.exe).
        // Pada target windows-gnu (gcc/ld), argumen .res membuat proses link gagal,
        // jadi lewati; ikon tetap tersedia lewat web-ui/favicon.ico saat runtime.
        let target_env = env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();
        if target_env != "msvc" {
            println!(
                "cargo:warning=Melewati kompilasi resource ikon (target {} tidak memakai link.exe)",
                target_env
            );
            return;
        }

        let out_dir = env::var("OUT_DIR").unwrap();
        let res_path = format!("{}\\app.res", out_dir);
        let manifest_dir = env::var("CARGO_MANIFEST_DIR").unwrap();
        let rc_path = format!("{}\\app.rc", manifest_dir);

        let rc_content = "1 ICON \"web-ui\\\\favicon.ico\"\r\n\r\n1 VERSIONINFO\r\nFILEVERSION 2,0,0,0\r\nPRODUCTVERSION 2,0,0,0\r\nFILEOS 0x40004\r\nFILETYPE 0x1\r\nBEGIN\r\n  BLOCK \"StringFileInfo\"\r\n  BEGIN\r\n    BLOCK \"040904B0\"\r\n    BEGIN\r\n      VALUE \"FileDescription\", \"RushTune - Pemutar Musik\"\r\n      VALUE \"ProductName\", \"RushTune\"\r\n      VALUE \"OriginalFilename\", \"rushtune.exe\"\r\n      VALUE \"InternalName\", \"rushtune\"\r\n      VALUE \"CompanyName\", \"RushTune Team\"\r\n      VALUE \"FileVersion\", \"2.0.0\"\r\n      VALUE \"ProductVersion\", \"2.0.0\"\r\n    END\r\n  END\r\n  BLOCK \"VarFileInfo\"\r\n  BEGIN\r\n    VALUE \"Translation\", 0x409, 1200\r\n  END\r\nEND\r\n";
        let _ = fs::write(&rc_path, rc_content);

        let candidate_rc = [
            r"C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\rc.exe",
            r"C:\Program Files (x86)\Windows Kits\10\bin\10.0.22621.0\x64\rc.exe",
            r"C:\Program Files (x86)\Windows Kits\10\bin\10.0.19041.0\x64\rc.exe",
        ];

        let mut compiled = false;
        for rc_exe in candidate_rc {
            if Path::new(rc_exe).exists() {
                let status = Command::new(rc_exe)
                    .args(["/fo", &res_path, &rc_path])
                    .status();
                if let Ok(s) = status {
                    if s.success() {
                        compiled = true;
                        println!("cargo:rustc-link-arg={}", res_path);
                        break;
                    }
                }
            }
        }

        if !compiled {
            let local_res = format!("{}\\app.res", manifest_dir);
            if Path::new(&local_res).exists() {
                println!("cargo:rustc-link-arg={}", local_res);
            }
        }
    }
}
