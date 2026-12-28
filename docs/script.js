(function () {
  "use strict";
  var REPO = "Ruselmi/rushtune";
  var RELEASES_LATEST = "https://github.com/" + REPO + "/releases/latest";

  /* ---------- Navigasi seluler ---------- */
  var menuToggle = document.getElementById("menuToggle");
  var mobileNav = document.getElementById("mobileNav");
  if (menuToggle && mobileNav) {
    menuToggle.addEventListener("click", function () {
      var open = mobileNav.hidden;
      mobileNav.hidden = !open;
      menuToggle.setAttribute("aria-expanded", String(open));
      menuToggle.setAttribute("aria-label", open ? "Tutup navigasi" : "Buka navigasi");
    });
    mobileNav.addEventListener("click", function (e) {
      if (e.target.closest("a")) {
        mobileNav.hidden = true;
        menuToggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* ---------- Tab showcase Beranda / Pustaka / Pemutar ---------- */
  var tabs = document.querySelectorAll("[data-view-tab]");
  var views = document.querySelectorAll("[data-view]");
  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      var target = tab.getAttribute("data-view-tab");
      tabs.forEach(function (t) {
        t.setAttribute("aria-pressed", String(t === tab));
      });
      views.forEach(function (v) {
        v.classList.toggle("is-active", v.getAttribute("data-view") === target);
      });
    });
  });

  /* ---------- Data unduhan per platform ---------- */
  function fallbackAsset(name, label) {
    return { name: name, label: label, url: RELEASES_LATEST + "/download/" + encodeURIComponent(name) };
  }
  var FALLBACK_ASSETS = [
    fallbackAsset("RushTune-Android-64bit-arm64-v8a.apk", "Android 64-bit (arm64-v8a)"),
    fallbackAsset("RushTune-Android-32bit-armeabi-v7a.apk", "Android 32-bit (armeabi-v7a)"),
    fallbackAsset("RushTune-Setup-x64.exe", "Windows Setup (x64)"),
    fallbackAsset("RushTune-Windows-x64.exe", "Windows executable (x64)"),
    fallbackAsset("RushTune-Windows-Desktop.zip", "Windows Desktop (ZIP)")
  ];
  var releaseAssets = FALLBACK_ASSETS.slice();

  var PLATFORMS = {
    android: {
      icon: "▯",
      title: "Android",
      subtitle: "Android 7 atau lebih baru · APK",
      steps: [
        "Unduh berkas APK yang sesuai dengan arsitektur perangkat Anda (64-bit untuk sebagian besar ponsel terkini).",
        "Jika Android meminta izin, izinkan pemasangan dari browser atau pengelola berkas Anda.",
        "Ketuk berkas APK lalu ikuti langkah pada layar untuk memasangnya."
      ]
    },
    windows: {
      icon: "▭",
      title: "Windows",
      subtitle: "Windows 10 atau lebih baru · Installer / ZIP",
      steps: [
        "Unduh RushTune-Setup-x64.exe untuk pemasangan biasa, atau paket ZIP untuk penggunaan portabel.",
        "Jalankan berkas yang diunduh dan ikuti langkah pemasangan pada layar.",
        "Buka RushTune dari menu Mulai — engine lokal akan dimulai secara otomatis."
      ]
    },
    linux: {
      icon: "🐧",
      title: "Linux",
      subtitle: "Segera hadir · dukungan desktop Tauri v2",
      steps: [
        "Dukungan desktop Linux (.deb dan .AppImage) telah ditambahkan pada pengembangan terkini.",
        "Berkas unduhan resmi tersedia pada rilis berikutnya; pantau halaman rilis untuk pengumumannya.",
        "Sementara itu, kode sumber dan petunjuk pembangunan tersedia di GitHub."
      ]
    },
    macos: {
      icon: "",
      title: "macOS",
      subtitle: "Segera hadir · dukungan desktop Tauri v2",
      steps: [
        "Dukungan desktop macOS (.dmg) telah ditambahkan pada pengembangan terkini.",
        "Berkas unduhan resmi tersedia pada rilis berikutnya; pantau halaman rilis untuk pengumumannya.",
        "Sementara itu, kode sumber dan petunjuk pembangunan tersedia di GitHub."
      ]
    }
  };

  function assetLabel(a) {
    var size = a.size ? " · " + Math.max(1, Math.round(a.size / 1048576)) + " MB" : "";
    return a.label + size;
  }
  function assetsFor(platform) {
    if (platform === "android") {
      return releaseAssets.filter(function (a) { return /android/i.test(a.name); });
    }
    if (platform === "windows") {
      return releaseAssets.filter(function (a) { return /(setup|windows)/i.test(a.name); });
    }
    return [];
  }

  var dialog = document.getElementById("downloadDialog");
  var dialogIcon = document.getElementById("dialogIcon");
  var dialogTitle = document.getElementById("dialogTitle");
  var dialogSubtitle = document.getElementById("dialogSubtitle");
  var dialogSteps = document.getElementById("dialogSteps");
  var dialogStatus = document.getElementById("dialogStatus");
  var dialogActions = document.getElementById("dialogActions");
  var currentPlatform = "android";

  function renderPlatform(platform) {
    currentPlatform = platform;
    var data = PLATFORMS[platform];
    if (!data || !dialog) return;
    document.querySelectorAll("[data-dialog-platform]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-dialog-platform") === platform));
    });
    dialog.querySelector('[aria-labelledby="downloadDialogTitle"]');
    document.getElementById("downloadDialogTitle").textContent = "Unduh RushTune";
    dialogIcon.textContent = data.icon;
    dialogTitle.textContent = data.title;
    dialogSubtitle.textContent = data.subtitle;
    dialogSteps.innerHTML = "";
    data.steps.forEach(function (s) {
      var li = document.createElement("li");
      li.textContent = s;
      dialogSteps.appendChild(li);
    });
    dialogActions.innerHTML = "";
    var assets = assetsFor(platform);
    if (assets.length) {
      dialogStatus.textContent = "Berkas dari rilis terkini:";
      assets.forEach(function (a) {
        var link = document.createElement("a");
        link.className = "btn btn-filled";
        link.href = a.url;
        link.textContent = "⬇ " + assetLabel(a);
        dialogActions.appendChild(link);
      });
    } else {
      dialogStatus.textContent = "Berkas unduhan untuk platform ini belum tersedia pada rilis terkini.";
      var gh = document.createElement("a");
      gh.className = "btn btn-filled";
      gh.href = RELEASES_LATEST;
      gh.target = "_blank";
      gh.rel = "noopener";
      gh.textContent = "↗ Lihat semua berkas rilis di GitHub";
      dialogActions.appendChild(gh);
    }
  }

  function openDownload(platform) {
    renderPlatform(platform || "android");
    if (dialog) {
      dialog.hidden = false;
      document.body.style.overflow = "hidden";
      var closeBtn = dialog.querySelector("[data-close-download]");
      if (closeBtn) closeBtn.focus();
    }
  }
  function closeDownload() {
    if (dialog) dialog.hidden = true;
    document.body.style.overflow = "";
  }
  if (dialog) {
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog) closeDownload();
    });
    document.querySelectorAll("[data-close-download]").forEach(function (btn) {
      btn.addEventListener("click", closeDownload);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !dialog.hidden) closeDownload();
    });
  }
  document.querySelectorAll("[data-open-download]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      openDownload(btn.getAttribute("data-open-download"));
    });
  });
  document.querySelectorAll("[data-dialog-platform]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      renderPlatform(btn.getAttribute("data-dialog-platform"));
    });
  });

  /* ---------- Versi & berkas terkini dari GitHub ---------- */
  function setLatestVersion(tag) {
    if (!tag) return;
    document.querySelectorAll("[data-latest-version]").forEach(function (el) {
      el.textContent = tag;
    });
  }
  fetch("https://api.github.com/repos/" + REPO + "/releases/latest", {
    headers: { Accept: "application/vnd.github+json" }
  })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (release) {
      if (!release || !Array.isArray(release.assets)) return;
      setLatestVersion(release.tag_name);
      var mapped = release.assets.map(function (a) {
        var label = a.name;
        if (/64bit|arm64/i.test(a.name)) label = "Android 64-bit (arm64-v8a)";
        else if (/32bit|armeabi/i.test(a.name)) label = "Android 32-bit (armeabi-v7a)";
        else if (/setup/i.test(a.name)) label = "Windows Setup (x64)";
        else if (/windows.*x64.*\.exe$/i.test(a.name)) label = "Windows executable (x64)";
        else if (/desktop.*\.zip$/i.test(a.name)) label = "Windows Desktop (ZIP)";
        return { name: a.name, label: label, url: a.browser_download_url, size: a.size };
      });
      if (mapped.length) {
        releaseAssets = mapped;
        renderPlatform(currentPlatform);
      }
    })
    .catch(function () { /* tetap memakai tautan cadangan */ });

  renderPlatform(currentPlatform);
})();
