// ===== CODER IITM — popup.js v3.0 =====
// Classic Premium | 100% Accurate Live Tracking | Day-wise Line Graph

// ---- Tab Navigation ----
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(s => s.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
  });
});

// =============================================
// HELPERS
// =============================================

function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function getDateKey(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function fmtSec(s) {
  s = Math.max(0, Math.round(s));
  if (s < 60) return s + "s";
  if (s < 3600) {
    const m = Math.floor(s/60), r = s%60;
    return r > 0 ? `${m}m ${r}s` : `${m}m`;
  }
  const h = Math.floor(s/3600), m = Math.floor((s%3600)/60), r = s%60;
  return r > 0 ? `${h}h ${m}m ${r}s` : `${h}h ${m}m`;
}

function fmtShort(s) {
  s = Math.max(0, Math.round(s));
  if (s === 0) return "0s";
  if (s < 60) return s + "s";
  if (s < 3600) return Math.floor(s/60) + "m";
  return Math.floor(s/3600) + "h" + (Math.floor((s%3600)/60) > 0 ? Math.floor((s%3600)/60)+"m" : "");
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// Fixes blurry canvas rendering on HiDPI/Retina screens by scaling the
// backing pixel buffer to devicePixelRatio while keeping CSS size fixed.
function prepCanvasDPR(canvas, cssW, cssH) {
  const dpr = window.devicePixelRatio || 1;
  const needW = Math.round(cssW * dpr), needH = Math.round(cssH * dpr);
  if (canvas.width !== needW || canvas.height !== needH) {
    canvas.width = needW;
    canvas.height = needH;
  }
  canvas.style.width = cssW + "px";
  canvas.style.height = cssH + "px";
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// =============================================
// APPEARANCE SETTINGS (font, colors, background image + blur)
// =============================================

const DEFAULT_UI_SETTINGS = {
  fontFamily: "",      // "" = default (--font from theme)
  customFontDataUrl: "",
  customFontName: "",
  accentColor: "",     // "" = default (--gold from theme)
  textColor: "",
  bgColor: "",
  bgImageDataUrl: "",
  bgVideoDataUrl: "",
  bgMediaType: "image", // "image" (covers photo + GIF) | "video"
  bgBlur: 6,
  bgFit: "cover",       // cover | contain | stretch — how the image fills the popup
  panelBlur: 18,        // px — glassmorphism frosted-panel blur strength
  panelAlpha: 0.55,     // 0-1 — panel opacity (lower = background shows through more)
  borderStrength: 25    // 0-100 — how visible panel edges are against a busy image
};

function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
  if (!m) return null;
  return `${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)}`;
}

// Larger max dimension than note photos since this covers the whole popup —
// still compressed so it can't blow past storage limits.
// GIFs are the one exception: running them through <canvas> would flatten
// them to a single still JPEG frame and kill the animation, so a GIF is
// stored as-is (just with a size guard) instead of being re-encoded.
const MAX_BG_IMAGE_BYTES = 8 * 1024 * 1024;   // 8MB — generous now that unlimitedStorage is on
const MAX_BG_VIDEO_BYTES = 25 * 1024 * 1024;  // 25MB — keep clips short; this is a popup, not a media player

function fileToBgDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (file.type === "image/gif") {
      if (file.size > MAX_BG_IMAGE_BYTES) {
        reject(new Error(`GIF is too big (${(file.size / 1024 / 1024).toFixed(1)}MB). Keep it under ${MAX_BG_IMAGE_BYTES / 1024 / 1024}MB so it stays animated.`));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve(reader.result); // raw dataURL — keeps every frame
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("bad image"));
      img.onload = () => {
        const MAX = 1600;
        let { width, height } = img;
        if (width > MAX || height > MAX) {
          const scale = MAX / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width; canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Video backgrounds can't be safely re-encoded/resized in a popup script, so
// this just validates size/type and reads the file straight to a dataURL.
function fileToBgVideoDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("video/")) {
      reject(new Error("That doesn't look like a video file."));
      return;
    }
    if (file.size > MAX_BG_VIDEO_BYTES) {
      reject(new Error(`Video is too big (${(file.size / 1024 / 1024).toFixed(1)}MB). Keep clips under ${MAX_BG_VIDEO_BYTES / 1024 / 1024}MB — short, looping clips work best as a background.`));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

let customFontFace = null;

async function applyUISettings(s) {
  const root = document.documentElement;

  // Font
  if (s.customFontDataUrl && s.fontFamily === "__custom__") {
    try {
      if (!customFontFace) {
        customFontFace = new FontFace("ArunUserFont", `url(${s.customFontDataUrl})`);
        await customFontFace.load();
        document.fonts.add(customFontFace);
      }
      root.style.setProperty("--font", "ArunUserFont, sans-serif");
    } catch { root.style.removeProperty("--font"); }
  } else if (s.fontFamily) {
    root.style.setProperty("--font", s.fontFamily);
  } else {
    root.style.removeProperty("--font");
  }

  // Colors
  if (s.accentColor) root.style.setProperty("--gold", s.accentColor);
  else root.style.removeProperty("--gold");

  if (s.textColor) root.style.setProperty("--text", s.textColor);
  else root.style.removeProperty("--text");

  // Solid background color — kept translucent (not hard-opaque) so it still
  // respects the Panel Opacity slider, same as the default theme colors do.
  // The outer app shell (--bg) stays solid since nothing renders behind it,
  // but every card/panel color (--bg2..--bg5) follows panelAlpha exactly like
  // the default palette does, instead of overriding it with a flat hex.
  if (s.bgColor) {
    const rgb = hexToRgb(s.bgColor) || "24,28,38";
    const alpha = s.panelAlpha ?? 0.55;
    root.style.setProperty("--bg", s.bgColor);
    root.style.setProperty("--bg2-rgb", rgb);
    root.style.setProperty("--bg2", `rgba(${rgb}, ${alpha})`);
    root.style.setProperty("--bg3", `rgba(${rgb}, ${Math.max(0, alpha - 0.08)})`);
    root.style.setProperty("--bg4", `rgba(${rgb}, ${Math.max(0, alpha - 0.03)})`);
    root.style.setProperty("--bg5", `rgba(${rgb}, ${Math.min(1, alpha + 0.12)})`);
  } else {
    root.style.removeProperty("--bg");
    root.style.removeProperty("--bg2-rgb");
    root.style.removeProperty("--bg2");
    root.style.removeProperty("--bg3");
    root.style.removeProperty("--bg4");
    root.style.removeProperty("--bg5");
  }

  // Background media: photo, animated GIF, or video — mutually exclusive,
  // picked by bgMediaType. GIFs are stored/rendered like images (CSS
  // background-image keeps them animated); videos get their own <video> layer.
  const imgLayer = document.getElementById("bgImageLayer");
  const vidLayer = document.getElementById("bgVideoLayer");
  const mediaType = s.bgMediaType || "image";

  if (mediaType === "video" && s.bgVideoDataUrl) {
    imgLayer.style.backgroundImage = "";
    document.body.classList.remove("has-bg-image");

    if (vidLayer.dataset.src !== s.bgVideoDataUrl) {
      vidLayer.src = s.bgVideoDataUrl;
      vidLayer.dataset.src = s.bgVideoDataUrl;
    }
    document.body.classList.add("has-bg-video");
    root.style.setProperty("--bg-blur", (s.bgBlur ?? 6) + "px");
    const fit = s.bgFit || "cover";
    root.style.setProperty("--bg-video-fit", fit === "stretch" ? "fill" : fit);
    vidLayer.play().catch(() => {}); // autoplay can be blocked until a user gesture; harmless if so
  } else {
    vidLayer.removeAttribute("src");
    vidLayer.dataset.src = "";
    vidLayer.pause?.();
    document.body.classList.remove("has-bg-video");

    if (mediaType === "image" && s.bgImageDataUrl) {
      imgLayer.style.backgroundImage = `url(${s.bgImageDataUrl})`;
      document.body.classList.add("has-bg-image");
      root.style.setProperty("--bg-blur", (s.bgBlur ?? 6) + "px");
      const fit = s.bgFit || "cover";
      root.style.setProperty("--bg-image-size", fit === "stretch" ? "100% 100%" : fit);
      root.style.setProperty("--bg-image-scale", fit === "cover" ? "1.08" : "1");
    } else {
      imgLayer.style.backgroundImage = "";
      document.body.classList.remove("has-bg-image");
      root.style.removeProperty("--bg-blur");
      root.style.removeProperty("--bg-image-size");
      root.style.removeProperty("--bg-image-scale");
    }
  }

  // Glassmorphism panel tuning
  root.style.setProperty("--glass-blur", (s.panelBlur ?? 18) + "px");
  root.style.setProperty("--panel-alpha", String(s.panelAlpha ?? 0.55));
  root.style.setProperty("--border-strength", String((s.borderStrength ?? 25) / 100));
}

async function loadUISettings() {
  let s;
  try {
    const r = await chrome.storage.local.get("uiSettings");
    s = { ...DEFAULT_UI_SETTINGS, ...(r.uiSettings || {}) };
  } catch { s = { ...DEFAULT_UI_SETTINGS }; }
  return s;
}

async function saveUISettings(s) {
  try {
    await chrome.storage.local.set({ uiSettings: s });
  } catch (err) {
    // Never fail silently — a background/theme change that doesn't persist
    // is exactly the "looked saved but wasn't" bug this app has been bitten
    // by before. Still apply it live so the popup isn't stuck, but tell the
    // person clearly so they know to retry / shrink the file.
    await applyUISettings(s);
    alert("Couldn't save that change: " + (err?.message || "storage error") + "\nIt's showing now but won't survive closing the popup — try a smaller file or free up space.");
    throw err;
  }
  await applyUISettings(s);
}

async function initSettingsPanel() {
  // Single shared in-memory copy — every handler below mutates THIS object
  // and saves it, instead of each doing its own independent
  // load-from-storage → mutate → save. That old per-handler pattern could
  // lose a setting: if two controls were changed within the same ~10-50ms
  // storage round-trip, the later save would overwrite the earlier one with
  // stale data. Using one shared object removes that race entirely.
  let live = await loadUISettings();
  await applyUISettings(live);

  async function commit() {
    await saveUISettings(live);
  }

  const fontSelect   = document.getElementById("settingsFontSelect");
  const fontUpload   = document.getElementById("settingsFontUpload");
  const customFontOpt= document.getElementById("customFontOption");
  const customFontNm = document.getElementById("customFontName");
  const accentInput  = document.getElementById("settingsAccentColor");
  const textInput    = document.getElementById("settingsTextColor");
  const bgColorInput = document.getElementById("settingsBgColor");
  const bgImgUpload  = document.getElementById("settingsBgImageUpload");
  const bgImgName    = document.getElementById("bgImageName");
  const removeBgBtn  = document.getElementById("removeBgImageBtn");
  const blurRow      = document.getElementById("settingsBlurRow");
  const blurRange    = document.getElementById("settingsBlurRange");
  const blurVal      = document.getElementById("settingsBlurVal");
  const bgFitRow     = document.getElementById("settingsBgFitRow");
  const bgFitSelect  = document.getElementById("settingsBgFit");
  const panelBlurRange   = document.getElementById("settingsPanelBlurRange");
  const panelBlurVal     = document.getElementById("settingsPanelBlurVal");
  const panelAlphaRange  = document.getElementById("settingsPanelAlphaRange");
  const panelAlphaVal    = document.getElementById("settingsPanelAlphaVal");
  const borderStrengthRange = document.getElementById("settingsBorderStrengthRange");
  const borderStrengthVal   = document.getElementById("settingsBorderStrengthVal");

  function reflectFormFromSettings(cur) {
    fontSelect.value = cur.fontFamily || "";
    if (cur.customFontDataUrl) {
      customFontOpt.style.display = "block";
      customFontNm.textContent = "Using: " + (cur.customFontName || "uploaded font");
    }
    accentInput.value = cur.accentColor || getComputedColorHex("--gold");
    textInput.value   = cur.textColor   || getComputedColorHex("--text");
    bgColorInput.value= cur.bgColor     || getComputedColorHex("--bg2");
    const hasMedia = (cur.bgMediaType === "video" && !!cur.bgVideoDataUrl) ||
                     (cur.bgMediaType !== "video" && !!cur.bgImageDataUrl);
    if (cur.bgMediaType === "video" && cur.bgVideoDataUrl) {
      bgImgName.textContent = "Custom background video set";
    } else if (cur.bgImageDataUrl) {
      bgImgName.textContent = "Custom background image set";
    } else {
      bgImgName.textContent = "";
    }
    removeBgBtn.style.display = hasMedia ? "block" : "none";
    blurRow.style.display = hasMedia ? "block" : "none";
    bgFitRow.style.display = hasMedia ? "block" : "none";
    bgFitSelect.value = cur.bgFit || "cover";
    blurRange.value = cur.bgBlur ?? 6;
    blurVal.textContent = cur.bgBlur ?? 6;
    panelBlurRange.value = cur.panelBlur ?? 18;
    panelBlurVal.textContent = cur.panelBlur ?? 18;
    panelAlphaRange.value = Math.round((cur.panelAlpha ?? 0.55) * 100);
    panelAlphaVal.textContent = Math.round((cur.panelAlpha ?? 0.55) * 100);
    borderStrengthRange.value = cur.borderStrength ?? 25;
    borderStrengthVal.textContent = cur.borderStrength ?? 25;
  }
  reflectFormFromSettings(live);

  document.getElementById("settingsBtn").addEventListener("click", async () => {
    live = await loadUISettings(); // pick up anything changed elsewhere (e.g. Reset)
    reflectFormFromSettings(live);
    document.getElementById("settingsOverlay").style.display = "flex";
  });
  document.getElementById("closeSettingsBtn").addEventListener("click", () => {
    document.getElementById("settingsOverlay").style.display = "none";
  });
  document.getElementById("settingsOverlay").addEventListener("click", (e) => {
    if (e.target.id === "settingsOverlay") e.currentTarget.style.display = "none";
  });

  fontSelect.addEventListener("change", async () => {
    live.fontFamily = fontSelect.value;
    await commit();
  });

  fontUpload.addEventListener("change", async () => {
    const file = fontUpload.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      live.customFontDataUrl = reader.result;
      live.customFontName = file.name;
      live.fontFamily = "__custom__";
      customFontFace = null; // force reload with the new font
      customFontOpt.style.display = "block";
      fontSelect.value = "__custom__";
      customFontNm.textContent = "Using: " + file.name;
      await commit();
    };
    reader.readAsDataURL(file);
  });

  accentInput.addEventListener("input", async () => {
    live.accentColor = accentInput.value;
    await commit();
  });
  textInput.addEventListener("input", async () => {
    live.textColor = textInput.value;
    await commit();
  });
  bgColorInput.addEventListener("input", async () => {
    live.bgColor = bgColorInput.value;
    await commit();
  });

  bgImgUpload.addEventListener("change", async () => {
    const file = bgImgUpload.files[0];
    if (!file) return;
    const isVideo = file.type.startsWith("video/");
    try {
      if (isVideo) {
        const dataUrl = await fileToBgVideoDataUrl(file);
        live.bgVideoDataUrl = dataUrl;
        live.bgImageDataUrl = "";       // mutually exclusive — only one media layer renders at a time
        live.bgMediaType = "video";
        bgImgName.textContent = "Custom background video set";
      } else {
        const dataUrl = await fileToBgDataUrl(file);
        live.bgImageDataUrl = dataUrl;
        live.bgVideoDataUrl = "";
        live.bgMediaType = "image";
        bgImgName.textContent = file.type === "image/gif" ? "Custom background GIF set" : "Custom background image set";
      }
      if (!live.bgBlur) live.bgBlur = 6;
      await commit();
      removeBgBtn.style.display = "block";
      blurRow.style.display = "block";
      bgFitRow.style.display = "block";
      bgFitSelect.value = live.bgFit || "cover";
      blurRange.value = live.bgBlur;
      blurVal.textContent = live.bgBlur;
    } catch (err) {
      // Surface the real reason (too big / wrong type) instead of a silent
      // no-op, so a failed save is never mistaken for a successful one.
      alert(err?.message || "Couldn't load that file — try another one.");
    }
    bgImgUpload.value = "";
  });

  removeBgBtn.addEventListener("click", async () => {
    live.bgImageDataUrl = "";
    live.bgVideoDataUrl = "";
    live.bgMediaType = "image";
    await commit();
    bgImgName.textContent = "";
    removeBgBtn.style.display = "none";
    blurRow.style.display = "none";
    bgFitRow.style.display = "none";
  });

  bgFitSelect.addEventListener("change", async () => {
    live.bgFit = bgFitSelect.value;
    await commit();
  });

  blurRange.addEventListener("input", async () => {
    blurVal.textContent = blurRange.value;
    live.bgBlur = Number(blurRange.value);
    await commit();
  });

  panelBlurRange.addEventListener("input", async () => {
    panelBlurVal.textContent = panelBlurRange.value;
    live.panelBlur = Number(panelBlurRange.value);
    await commit();
  });

  panelAlphaRange.addEventListener("input", async () => {
    panelAlphaVal.textContent = panelAlphaRange.value;
    live.panelAlpha = Number(panelAlphaRange.value) / 100;
    await commit();
  });

  borderStrengthRange.addEventListener("input", async () => {
    borderStrengthVal.textContent = borderStrengthRange.value;
    live.borderStrength = Number(borderStrengthRange.value);
    await commit();
  });

  document.getElementById("resetSettingsBtn").addEventListener("click", async () => {
    if (!confirm("Reset font, colors and background image to default?")) return;
    customFontFace = null;
    live = { ...DEFAULT_UI_SETTINGS };
    await commit();
    reflectFormFromSettings(live);
    renderTrack(lastLive);
    renderActiveHabitGraphs();
  });
}

function getComputedColorHex(varName) {
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  if (!val) return "#000000";
  if (val.startsWith("#") && (val.length === 7 || val.length === 4)) return val;
  // rgb()/rgba() fallback → hex
  const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/.exec(val);
  if (!m) return "#000000";
  const toHex = n => Number(n).toString(16).padStart(2, "0");
  return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
}

initSettingsPanel();

// =============================================
// THEME (Light / Dark) — toggle only, nothing else changes
// =============================================

let currentTheme = "dark";

function updateThemeToggleIcon() {
  const btn = document.getElementById("themeToggle");
  if (btn) btn.textContent = currentTheme === "dark" ? "🌙" : "☀️";
}

async function initTheme() {
  try {
    const r = await chrome.storage.local.get("theme");
    currentTheme = r.theme === "light" ? "light" : "dark";
  } catch { currentTheme = "dark"; }
  document.documentElement.setAttribute("data-theme", currentTheme);
  updateThemeToggleIcon();
}

document.getElementById("themeToggle").addEventListener("click", async () => {
  currentTheme = currentTheme === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", currentTheme);
  updateThemeToggleIcon();
  await chrome.storage.local.set({ theme: currentTheme });
  // Redraw canvases so colors match the new theme immediately
  renderTrack(lastLive);
  renderActiveHabitGraphs();
});

// =============================================
// FEEDBACK
// =============================================
document.getElementById("feedbackBtn").addEventListener("click", () => {
  const url = "mailto:iitmak4747@gmail.com?subject=" + encodeURIComponent("ARUN Extension Feedback");
  // A plain <a href="mailto:..."> inside the popup navigates the popup's
  // own tiny window instead of handing off to the OS mail app — opening it
  // as a real tab via the extension API is what actually works.
  chrome.tabs.create({ url });
});

// =============================================
// TRACK TAB
// =============================================

let liveInterval = null;
let selectedDate = getTodayKey();
let lastLive = null;
let anyTimetableLocked = false; // true while a Focus Timetable window is active — freezes study/waste tags too

// ---- Build date picker (last 7 days) ----
function buildDatePicker() {
  const picker = document.getElementById("datePicker");
  picker.innerHTML = "";
  for (let i = 0; i < 7; i++) {
    const key = getDateKey(i);
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = i === 0 ? "Today" : i === 1 ? "Yesterday" : key;
    picker.appendChild(opt);
  }
  picker.addEventListener("change", () => {
    selectedDate = picker.value;
    renderTrack(lastLive);
  });
}

// ---- Today's Study/Waste totals (text) ----
function updateTodayStats(studySec, wasteSec) {
  const s = document.getElementById("todayStudyVal");
  const w = document.getElementById("todayWasteVal");
  if (s) s.textContent = fmtSec(studySec);
  if (w) w.textContent = fmtSec(wasteSec);
}

// ---- 7-Day Line Graph ----
async function drawDayGraph(liveData) {
  const canvas = document.getElementById("dayGraph");
  if (!canvas) return;
  const W = 362, H = 100;
  const ctx = prepCanvasDPR(canvas, W, H);
  ctx.clearRect(0, 0, W, H);

  const cBg2   = cssVar("--bg2")    || "#16161a";
  const cBord  = cssVar("--border2")|| "#2e2e3a";
  const cMuted = cssVar("--text3")  || "#5e5a52";
  const cGold  = cssVar("--gold")   || "#7c9cff";
  const cGreen = cssVar("--green")  || "#4caf82";

  ctx.fillStyle = cBg2;
  ctx.fillRect(0, 0, W, H);

  const r = await chrome.storage.local.get(["timeData", "siteCategories"]);
  const timeData = r.timeData || {};
  const cats = r.siteCategories || {};

  // Build 7 days of data (oldest → newest)
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const key = getDateKey(i);
    const dayData = { ...(timeData[key] || {}) };

    // Merge live for today
    if (i === 0 && liveData && liveData.domain) {
      dayData[liveData.domain] = (dayData[liveData.domain] || 0) + (liveData.elapsedSeconds || 0);
    }

    let total = 0, study = 0, waste = 0;
    Object.entries(dayData).forEach(([dom, secs]) => {
      total += secs;
      if ((cats[dom] || "waste") === "study") study += secs;
      else waste += secs;
    });
    days.push({ key, total, study, waste, label: i === 0 ? "Today" : key.slice(5) });
  }

  const leftM = 38, rightM = 12, topM = 12, bottomM = 18;
  const plotW = W - leftM - rightM;
  const plotH = H - topM - bottomM;
  const cRed = cssVar("--red") || "#c0564a";
  const maxVal = Math.max(...days.map(d => Math.max(d.study, d.waste)), 1) * 1.2;

  const xAt = i => leftM + (plotW / (days.length - 1)) * i;
  const yAt = v => topM + plotH - (v / maxVal) * plotH;

  // Grid
  ctx.strokeStyle = cBord;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 4]);
  [0, 0.5, 1].forEach(f => {
    const gy = topM + plotH * (1 - f);
    ctx.beginPath(); ctx.moveTo(leftM, gy); ctx.lineTo(W - rightM, gy); ctx.stroke();
  });
  ctx.setLineDash([]);

  // Draw total line (gold)
  function drawLine(dataKey, color, fill) {
    ctx.beginPath();
    days.forEach((d, i) => {
      const x = xAt(i), y = yAt(d[dataKey]);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.stroke();

    if (fill) {
      ctx.lineTo(xAt(days.length - 1), yAt(0));
      ctx.lineTo(xAt(0), yAt(0));
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, topM, 0, topM + plotH);
      grad.addColorStop(0, color + "30");
      grad.addColorStop(1, color + "00");
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Dots
    days.forEach((d, i) => {
      const x = xAt(i), y = yAt(d[dataKey]);
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    });
  }

  drawLine("study", cGreen, true);
  drawLine("waste", cRed, false);

  // X labels
  ctx.fillStyle = cMuted;
  ctx.font = `8px 'JetBrains Mono', monospace`;
  ctx.textAlign = "center";
  days.forEach((d, i) => {
    ctx.fillText(d.label.slice(-5), xAt(i), H - 4);
  });

  // Y axis label (top)
  ctx.fillStyle = cMuted;
  ctx.font = `8px 'JetBrains Mono', monospace`;
  ctx.textAlign = "left";
  ctx.fillText(fmtShort(maxVal), 2, topM + 8);
}

// ---- Site List ----
function renderSiteList(dayData, categories, liveData) {
  const list = document.getElementById("siteList");
  list.innerHTML = "";

  let display = { ...dayData };
  if (liveData && liveData.domain && selectedDate === getTodayKey()) {
    const d = liveData.domain;
    display[d] = (display[d] || 0) + (liveData.elapsedSeconds || 0);
  }

  const sorted = Object.entries(display).sort((a, b) => b[1] - a[1]);
  if (!sorted.length) {
    list.innerHTML = '<div class="empty-state">No data yet. Start browsing!</div>';
    return;
  }

  sorted.forEach(([domain, secs]) => {
    const cat = categories[domain] || "waste";
    const isStudy = cat === "study";

    const row = document.createElement("div");
    row.className = `site-row ${isStudy ? "is-study" : "is-waste"}`;

    const isLive = liveData && liveData.domain === domain && selectedDate === getTodayKey();
    const liveDot = isLive ? `<span class="live-dot" style="width:5px;height:5px;margin-right:3px;flex-shrink:0"></span>` : "";

    row.innerHTML = `
      ${liveDot}
      <span class="site-name" title="${domain}">${domain}</span>
      <span class="site-time">${fmtSec(secs)}</span>
      <button class="toggle-btn ${isStudy ? "study" : "waste"} ${anyTimetableLocked ? "toggle-locked" : ""}"
        data-domain="${domain}" data-current="${cat}"
        title="${anyTimetableLocked ? "Locked while a focus schedule is active" : ""}">
        ${anyTimetableLocked ? "🔒 " : ""}${isStudy ? "📗 Study" : "📕 Waste"}
      </button>`;

    row.querySelector(".toggle-btn").addEventListener("click", async (e) => {
      if (anyTimetableLocked) {
        alert("Study/Waste tags are locked while a focus schedule is active — try again after it ends.");
        return;
      }
      const d = e.currentTarget.dataset.domain;
      const cur = e.currentTarget.dataset.current;
      const next = cur === "study" ? "waste" : "study";
      const r = await chrome.storage.local.get("siteCategories");
      const cats = r.siteCategories || {};
      cats[d] = next;
      await chrome.storage.local.set({ siteCategories: cats });
      renderTrack(lastLive);
    });

    list.appendChild(row);
  });
}

// ---- Main Render ----
async function renderTrack(liveData) {
  const r = await chrome.storage.local.get(["timeData", "siteCategories"]);
  const timeData = r.timeData || {};
  const cats = r.siteCategories || {};
  const dayData = timeData[selectedDate] || {};

  let display = { ...dayData };
  if (liveData && liveData.domain && selectedDate === getTodayKey()) {
    const d = liveData.domain;
    display[d] = (display[d] || 0) + (liveData.elapsedSeconds || 0);
  }

  let studySec = 0, wasteSec = 0;
  Object.entries(display).forEach(([domain, secs]) => {
    if ((cats[domain] || "waste") === "study") studySec += secs;
    else wasteSec += secs;
  });
  const totalSec = studySec + wasteSec;

  document.getElementById("totalUsage").textContent = "⏱ " + fmtSec(totalSec);

  updateTodayStats(studySec, wasteSec);
  await drawDayGraph(liveData);
  renderSiteList(dayData, cats, liveData);
}

// ---- Live Updater (every 1 second) ----
function startLive() {
  if (liveInterval) return;
  liveInterval = setInterval(async () => {
    try {
      const resp = await chrome.runtime.sendMessage({ type: "GET_LIVE_STATUS" });
      lastLive = resp;
      document.getElementById("liveDomain").textContent = resp.domain || "—";
      document.getElementById("liveTime").textContent   = fmtSec(resp.elapsedSeconds);
      renderTrack(resp);
    } catch {}
  }, 1000);
}

initTheme().then(() => {
  buildDatePicker();
  renderTrack(null);
  startLive();
});

// =============================================
// BLOCK TAB
// =============================================

async function loadBlockList() {
  const list = document.getElementById("blockList");
  list.innerHTML = "";
  let resp;
  try { resp = await chrome.runtime.sendMessage({ type: "GET_BLOCKED_SITES" }); }
  catch { return; }
  const sites = resp.sites || [];
  if (!sites.length) {
    list.innerHTML = '<li style="padding:10px;color:var(--text3);font-size:11px;font-family:monospace">No sites blocked.</li>';
    return;
  }
  sites.forEach(site => {
    const li = document.createElement("li");
    li.className = "block-item";
    li.innerHTML = `<span>${site}</span><button class="rm-btn" data-site="${site}">Remove</button>`;
    li.querySelector(".rm-btn").addEventListener("click", async () => {
      const newSites = sites.filter(s => s !== site);
      await chrome.runtime.sendMessage({ type: "SET_BLOCKED_SITES", sites: newSites });
      loadBlockList();
    });
    list.appendChild(li);
  });
}

document.getElementById("addBlockBtn").addEventListener("click", async () => {
  const inp = document.getElementById("blockInput");
  const val = inp.value.trim().toLowerCase().replace(/^www\./, "").replace(/\/.*$/, "");
  if (!val || !val.includes(".")) return;
  const resp = await chrome.runtime.sendMessage({ type: "GET_BLOCKED_SITES" });
  const sites = resp.sites || [];
  if (!sites.includes(val)) {
    sites.push(val);
    await chrome.runtime.sendMessage({ type: "SET_BLOCKED_SITES", sites });
  }
  inp.value = "";
  loadBlockList();
});

document.getElementById("blockInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("addBlockBtn").click();
});

loadBlockList();

// =============================================
// BLOCK TAB — Auto-Open Scheduler
// =============================================

const aoModeSelect    = document.getElementById("aoModeSelect");
const aoDailyRow      = document.getElementById("aoDailyRow");
const aoIntervalRow   = document.getElementById("aoIntervalRow");

aoModeSelect.addEventListener("change", () => {
  const isDaily = aoModeSelect.value === "daily";
  aoDailyRow.style.display    = isDaily ? "flex" : "none";
  aoIntervalRow.style.display = isDaily ? "none" : "flex";
});

function normalizeUrl(raw) {
  let v = raw.trim();
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  return v;
}

function fmtIntervalLabel(mins) {
  if (mins % 60 === 0 && mins >= 60) return `every ${mins / 60}h`;
  return `every ${mins}m`;
}

async function loadAutoOpens() {
  let resp;
  try { resp = await chrome.runtime.sendMessage({ type: "GET_AUTO_OPENS" }); }
  catch { resp = { autoOpens: [] }; }
  renderAutoOpenList(resp.autoOpens || []);
}

function renderAutoOpenList(rules) {
  const listEl  = document.getElementById("autoOpenList");
  const emptyEl = document.getElementById("autoOpenEmpty");
  if (!listEl) return;

  if (!rules.length) {
    listEl.innerHTML = "";
    emptyEl.style.display = "block";
    return;
  }
  emptyEl.style.display = "none";

  listEl.innerHTML = rules.map(r => `
    <div class="timetable-item" data-id="${r.id}">
      <div class="timetable-item-top">
        <span class="timetable-item-time auto-open-item-time">
          ${r.mode === "daily" ? "🕐 " + r.time + " daily" : "🔁 " + fmtIntervalLabel(r.intervalMinutes)}
        </span>
        <button class="timetable-del-btn" data-id="${r.id}" title="Delete">✕</button>
      </div>
      <div class="timetable-item-sites" title="${r.url}">${r.url}</div>
    </div>`).join("");

  listEl.querySelectorAll(".timetable-del-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "DELETE_AUTO_OPEN", id: btn.dataset.id });
      await loadAutoOpens();
    });
  });
}

document.getElementById("addAutoOpenBtn").addEventListener("click", async () => {
  const url = normalizeUrl(document.getElementById("aoUrlInput").value);
  if (!url) {
    alert("Enter a link first — e.g. https://example.com/page-to-open");
    document.getElementById("aoUrlInput").focus();
    return;
  }
  const mode = aoModeSelect.value;

  let resp;
  if (mode === "daily") {
    const time = document.getElementById("aoTimeInput").value;
    if (!time) {
      alert("Pick a time — the field still shows “--:--”. Tap it and choose a time, then hit Schedule again.");
      document.getElementById("aoTimeInput").focus();
      return;
    }
    resp = await sendMsgRetry({ type: "ADD_AUTO_OPEN", url, mode, time });
  } else {
    const num  = parseFloat(document.getElementById("aoIntervalInput").value) || 30;
    const unit = parseFloat(document.getElementById("aoIntervalUnit").value) || 1;
    const intervalMinutes = Math.max(1, Math.round(num * unit));
    resp = await sendMsgRetry({ type: "ADD_AUTO_OPEN", url, mode, intervalMinutes });
  }

  if (!resp || !resp.ok) {
    alert("Couldn't reach the extension's background service — try again, or reload the extension from chrome://extensions.");
    return;
  }

  document.getElementById("aoUrlInput").value = "";
  await loadAutoOpens();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.autoOpens) loadAutoOpens();
});

loadAutoOpens();

// =============================================
// SPEED TAB
// =============================================

const slider   = document.getElementById("speedSlider");
const speedVal = document.getElementById("speedVal");

function updateSpeedDisplay(val) {
  const n = parseFloat(val);
  speedVal.textContent = Number.isInteger(n) ? n.toFixed(1) : n.toFixed(2).replace(/0+$/, "");
}

slider.addEventListener("input", () => updateSpeedDisplay(slider.value));

document.querySelectorAll(".preset-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const spd = parseFloat(btn.dataset.speed);
    slider.value = spd;
    updateSpeedDisplay(spd);
    document.querySelectorAll(".preset-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
  });
});

document.getElementById("applySpeed").addEventListener("click", async () => {
  const spd = parseFloat(slider.value);
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (rate) => { document.querySelectorAll("video, audio").forEach(el => el.playbackRate = rate); },
      args: [spd]
    });
  } catch(e) { console.warn("Speed inject failed:", e.message); }
});

// ---- Ad Blocker toggle ----
const adBlockToggle = document.getElementById("adBlockToggle");
const adBlockStatus = document.getElementById("adBlockStatus");

function updateAdBlockStatusUI(enabled) {
  adBlockToggle.checked = enabled;
  adBlockStatus.textContent = enabled
    ? "Active — ads are being blocked"
    : "Off — ads will show normally";
  adBlockStatus.classList.toggle("off", !enabled);
}

chrome.runtime.sendMessage({ type: "GET_ADBLOCK_STATE" }).then(r => {
  updateAdBlockStatusUI(r.enabled !== false);
}).catch(() => {});

adBlockToggle.addEventListener("change", async () => {
  const enabled = adBlockToggle.checked;
  updateAdBlockStatusUI(enabled);
  try { await chrome.runtime.sendMessage({ type: "SET_ADBLOCK_STATE", enabled }); } catch {}
});

// =============================================
// POMO TAB
// =============================================

const RING_CIRCUM = 339.3;
let pomoUI = { running: false, phase: "study", remaining: 25*60, endTime: null, studySec: 25*60, breakSec: 5*60 };
let pomoTickInterval = null;

function playAlarm(type) {
  try {
    const ctx2 = new (window.AudioContext || window.webkitAudioContext)();
    const freqs = type === "study" ? [880, 660, 440] : [440, 660, 880];
    freqs.forEach((f, i) => {
      const osc = ctx2.createOscillator(), gain = ctx2.createGain();
      osc.connect(gain); gain.connect(ctx2.destination);
      osc.type = "sine"; osc.frequency.value = f;
      const t = ctx2.currentTime + i * 0.25;
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.start(t); osc.stop(t + 0.4);
    });
  } catch {}
}

async function loadPomoHistory() {
  const histEl = document.getElementById("pomoHistory");
  const r = await chrome.storage.local.get("pomoHistory");
  const history = r.pomoHistory || {};
  const items = history[getTodayKey()] || [];
  if (!items.length) {
    histEl.innerHTML = '<div class="empty-state">No sessions yet today.</div>';
    return;
  }
  histEl.innerHTML = items.map(item => `
    <div class="pomo-hist-item">
      <span class="ph-type ${item.phase}">${item.phase === "study" ? "📗 Study" : "☕ Break"}</span>
      <span>completed</span>
      <span class="ph-time">${item.time}</span>
    </div>`).join("");
}

function updatePomoUI() {
  const min = String(Math.floor(pomoUI.remaining / 60)).padStart(2, "0");
  const sec = String(pomoUI.remaining % 60).padStart(2, "0");
  document.getElementById("pomoTime").textContent  = `${min}:${sec}`;
  document.getElementById("pomoLabel").textContent = pomoUI.phase === "study" ? "STUDY" : "BREAK";

  const total  = pomoUI.phase === "study" ? (pomoUI.studySec || 25*60) : (pomoUI.breakSec || 5*60);
  const offset = RING_CIRCUM * (pomoUI.remaining / total);
  const ring   = document.getElementById("ringProgress");
  ring.style.strokeDashoffset = RING_CIRCUM - offset;
  ring.style.stroke = pomoUI.phase === "study"
    ? (cssVar("--gold")  || "#7c9cff")
    : (cssVar("--green") || "#4caf82");

  const total2 = pomoUI.phase === "study" ? (pomoUI.studySec || 25*60) : (pomoUI.breakSec || 5*60);
  document.getElementById("pomoStart").textContent = pomoUI.running
    ? "⏸ Pause"
    : (pomoUI.remaining < total2 ? "▶ Resume" : "▶ Start");

  // Sync inputs
  if (!pomoUI.running) {
    document.getElementById("studyMinInput").value = Math.round((pomoUI.studySec || 25*60) / 60);
    document.getElementById("breakMinInput").value = Math.round((pomoUI.breakSec || 5*60) / 60);
  }
}

function startTick() {
  stopTick();
  pomoTickInterval = setInterval(() => {
    if (!pomoUI.running || !pomoUI.endTime) return;
    pomoUI.remaining = Math.max(0, Math.round((pomoUI.endTime - Date.now()) / 1000));
    updatePomoUI();
  }, 1000);
}
function stopTick() {
  if (pomoTickInterval) { clearInterval(pomoTickInterval); pomoTickInterval = null; }
}

function applyPomoState(state) {
  const prevPhase  = pomoUI.phase;
  const wasRunning = pomoUI.running;
  pomoUI = { ...state };
  if (pomoUI.subjectId !== undefined) {
    activeSubjectId = pomoUI.subjectId || null;
    renderSubjectChips();
  }
  if (pomoUI.running && pomoUI.endTime) {
    pomoUI.remaining = Math.max(0, Math.round((pomoUI.endTime - Date.now()) / 1000));
    startTick();
  } else {
    stopTick();
  }
  updatePomoUI();
  if (wasRunning && !pomoUI.running) {
    document.getElementById("pomoStatus").textContent =
      prevPhase === "study" ? "✅ Study complete! Take a break." : "⏰ Break over! Back to work.";
    playAlarm(prevPhase);
    loadPomoHistory();
  }
}

async function syncPomoState() {
  try {
    const state = await chrome.runtime.sendMessage({ type: "POMO_GET_STATE" });
    applyPomoState(state);
  } catch {}
}

document.getElementById("pomoStart").addEventListener("click", async () => {
  if (pomoUI.running) {
    const state = await chrome.runtime.sendMessage({ type: "POMO_PAUSE" });
    applyPomoState(state);
    document.getElementById("pomoStatus").textContent = "Paused.";
  } else {
    const state = await chrome.runtime.sendMessage({ type: "POMO_START", subjectId: activeSubjectId });
    applyPomoState(state);
    document.getElementById("pomoStatus").textContent = "";
  }
});

document.getElementById("pomoReset").addEventListener("click", async () => {
  const state = await chrome.runtime.sendMessage({ type: "POMO_RESET" });
  applyPomoState(state);
  document.getElementById("pomoStatus").textContent = "";
});

// Pomodoro duration editor
document.getElementById("applyDurBtn").addEventListener("click", async () => {
  if (pomoUI.running) {
    document.getElementById("pomoStatus").textContent = "⚠ Stop timer before changing duration.";
    return;
  }
  const studyMin = parseInt(document.getElementById("studyMinInput").value) || 25;
  const breakMin = parseInt(document.getElementById("breakMinInput").value) || 5;
  const studySec = Math.max(1, studyMin) * 60;
  const breakSec = Math.max(1, breakMin) * 60;
  const state = await chrome.runtime.sendMessage({ type: "POMO_SET_DURATIONS", studySec, breakSec });
  applyPomoState(state);
  document.getElementById("pomoStatus").textContent = `✓ Set: ${studyMin}m study / ${breakMin}m break`;
  setTimeout(() => { document.getElementById("pomoStatus").textContent = ""; }, 2500);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.pomoState)   applyPomoState(changes.pomoState.newValue);
  if (changes.pomoHistory) loadPomoHistory();
  if (changes.pomoStudySeconds) loadPomoStats();
  if (changes.subjectTime) {
    renderSubjectList();
    const canvas = document.getElementById("subjectGraph");
    if (canvas && canvas.style.display !== "none") drawSubjectGraph();
  }
  if (changes.timetables) loadTimetables();
});

syncPomoState();
loadPomoHistory();

// =============================================
// POMO: TIME STATS (Total / Yesterday / Today)
// =============================================

async function loadPomoStats() {
  try {
    const stats = await chrome.runtime.sendMessage({ type: "GET_POMO_STATS" });
    document.getElementById("pomoStatTotal").textContent     = fmtSec(stats.total || 0);
    document.getElementById("pomoStatYesterday").textContent = fmtSec(stats.yesterday || 0);
    document.getElementById("pomoStatToday").textContent     = fmtSec(stats.today || 0);
  } catch {}
}

setInterval(() => { if (pomoUI.running) loadPomoStats(); }, 1000);
loadPomoStats();

// =============================================
// POMO: SUBJECTS
// =============================================

let activeSubjectId = null;
let lastSubjects = [];

async function loadSubjects() {
  try {
    const resp = await chrome.runtime.sendMessage({ type: "GET_SUBJECTS" });
    lastSubjects = resp.subjects || [];
  } catch { lastSubjects = []; }
  renderSubjectChips();
  await renderSubjectList();
  populateSiteSubjectSelect();
  await loadSiteSubjects();
}

function renderSubjectChips() {
  const wrap = document.getElementById("subjectChips");
  if (!wrap) return;
  if (!lastSubjects.length) {
    wrap.innerHTML = '<span class="empty-state" style="padding:0">No subjects yet — add one below.</span>';
    return;
  }
  const noneChip = `<button class="subject-chip ${!activeSubjectId ? "active" : ""}" data-id="">— None —</button>`;
  wrap.innerHTML = noneChip + lastSubjects.map(s => `
    <button class="subject-chip ${activeSubjectId === s.id ? "active" : ""}" data-id="${s.id}">
      <span class="subject-dot" style="background:${s.color}"></span>${escapeHtml(s.name)}
    </button>`).join("");

  wrap.querySelectorAll(".subject-chip").forEach(chip => {
    chip.addEventListener("click", async () => {
      activeSubjectId = chip.dataset.id || null;
      renderSubjectChips();
      try { await chrome.runtime.sendMessage({ type: "POMO_SET_SUBJECT", subjectId: activeSubjectId }); } catch {}
    });
  });
  renderSubjectCycleBtn();
}

function renderSubjectCycleBtn() {
  const btn = document.getElementById("subjectCycleBtn");
  if (!btn) return;
  const cur = lastSubjects.find(s => s.id === activeSubjectId);
  btn.textContent = cur ? `📚 ${cur.name}` : "📚 None";
}

document.getElementById("subjectCycleBtn").addEventListener("click", async () => {
  const ids = [null, ...lastSubjects.map(s => s.id)];
  const curIdx = ids.indexOf(activeSubjectId);
  const nextIdx = (curIdx + 1) % ids.length;
  activeSubjectId = ids[nextIdx];
  renderSubjectChips();
  renderSubjectCycleBtn();
  try { await chrome.runtime.sendMessage({ type: "POMO_SET_SUBJECT", subjectId: activeSubjectId }); } catch {}
});

document.getElementById("addSubjectBtn").addEventListener("click", async () => {
  const inp = document.getElementById("subjectInput");
  const name = inp.value.trim();
  if (!name) return;
  await chrome.runtime.sendMessage({ type: "ADD_SUBJECT", name });
  inp.value = "";
  await loadSubjects();
});

document.getElementById("subjectInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("addSubjectBtn").click();
});

async function renderSubjectList() {
  const listEl = document.getElementById("subjectList");
  if (!listEl) return;
  if (!lastSubjects.length) { listEl.innerHTML = ""; return; }

  let subjectTime = {};
  try {
    const resp = await chrome.runtime.sendMessage({ type: "GET_SUBJECT_STATS" });
    subjectTime = resp.subjectTime || {};
  } catch {}
  const today = getTodayKey();
  const todayData = subjectTime[today] || {};

  listEl.innerHTML = lastSubjects.map(s => `
    <div class="subject-item" data-id="${s.id}">
      <div class="subject-item-left">
        <span class="subject-dot" style="background:${s.color}"></span>
        <span class="subject-item-name">${escapeHtml(s.name)}</span>
      </div>
      <div class="subject-item-time">
        ${fmtShort(todayData[s.id] || 0)} today
        <button class="timetable-del-btn subject-del-btn" data-id="${s.id}" title="Delete subject">✕</button>
      </div>
    </div>`).join("");

  listEl.querySelectorAll(".subject-del-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "DELETE_SUBJECT", id: btn.dataset.id });
      if (activeSubjectId === btn.dataset.id) activeSubjectId = null;
      await loadSubjects();
    });
  });
}

// ---- Subject line graph (7-day, one colored line per subject) ----
async function drawSubjectGraph() {
  const canvas = document.getElementById("subjectGraph");
  if (!canvas) return;
  const W = 362, H = 110;
  const ctx = prepCanvasDPR(canvas, W, H);
  ctx.clearRect(0, 0, W, H);

  const cBg2  = cssVar("--bg2")     || "#16161a";
  const cBord = cssVar("--border2") || "#2e2e3a";
  const cMuted= cssVar("--text3")   || "#5e5a52";

  ctx.fillStyle = cBg2;
  ctx.fillRect(0, 0, W, H);

  let subjectTime = {};
  try {
    const resp = await chrome.runtime.sendMessage({ type: "GET_SUBJECT_STATS" });
    subjectTime = resp.subjectTime || {};
  } catch {}

  const dayKeys = [];
  for (let i = 6; i >= 0; i--) dayKeys.push(getDateKey(i));

  const leftM = 30, rightM = 10, topM = 12, bottomM = 18;
  const plotW = W - leftM - rightM;
  const plotH = H - topM - bottomM;

  let maxVal = 1;
  lastSubjects.forEach(s => {
    dayKeys.forEach(k => { maxVal = Math.max(maxVal, (subjectTime[k] && subjectTime[k][s.id]) || 0); });
  });
  maxVal *= 1.2;

  const xAt = i => leftM + (plotW / (dayKeys.length - 1)) * i;
  const yAt = v => topM + plotH - (v / maxVal) * plotH;

  ctx.strokeStyle = cBord;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 4]);
  [0, 0.5, 1].forEach(f => {
    const gy = topM + plotH * (1 - f);
    ctx.beginPath(); ctx.moveTo(leftM, gy); ctx.lineTo(W - rightM, gy); ctx.stroke();
  });
  ctx.setLineDash([]);

  if (!lastSubjects.length) {
    ctx.fillStyle = cMuted;
    ctx.font = `10px 'JetBrains Mono', monospace`;
    ctx.textAlign = "center";
    ctx.fillText("Add a subject to see its graph", W / 2, H / 2);
  }

  lastSubjects.forEach(s => {
    const values = dayKeys.map(k => (subjectTime[k] && subjectTime[k][s.id]) || 0);
    ctx.beginPath();
    values.forEach((v, i) => {
      const x = xAt(i), y = yAt(v);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.stroke();
    values.forEach((v, i) => {
      const x = xAt(i), y = yAt(v);
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
    });
  });

  ctx.fillStyle = cMuted;
  ctx.font = `8px 'JetBrains Mono', monospace`;
  ctx.textAlign = "center";
  dayKeys.forEach((k, i) => ctx.fillText(k.slice(5), xAt(i), H - 4));

  const legend = document.getElementById("subjectGraphLegend");
  if (legend) {
    legend.innerHTML = lastSubjects.map(s => `
      <span><span class="legend-dot" style="background:${s.color}"></span>${escapeHtml(s.name)}</span>`).join("");
  }
}

document.getElementById("subjectGraphToggle").addEventListener("click", async () => {
  const canvas = document.getElementById("subjectGraph");
  const showing = canvas.style.display !== "none";
  if (showing) {
    canvas.style.display = "none";
    document.getElementById("subjectGraphLegend").innerHTML = "";
  } else {
    canvas.style.display = "block";
    await drawSubjectGraph();
  }
});

loadSubjects();

// =============================================
// POMO: FOCUS TIMETABLE (scheduled auto-block, locks during its window)
// =============================================

async function loadTimetables() {
  let resp;
  try { resp = await chrome.runtime.sendMessage({ type: "GET_TIMETABLES" }); }
  catch { resp = { timetables: [], active: [] }; }
  renderTimetableList(resp.timetables || [], resp.active || []);
  applyTimetableLockUI((resp.active || []).length > 0);
}

function applyTimetableLockUI(locked) {
  const ids = ["ttStart", "ttEnd", "ttSitesInput", "addTimetableBtn"];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = locked;
  });
  const msg = document.getElementById("ttLockedMsg");
  if (msg) msg.style.display = locked ? "block" : "none";

  if (anyTimetableLocked !== locked) {
    anyTimetableLocked = locked;
    renderTrack(lastLive); // refresh study/waste toggle lock state
  }
}

function renderTimetableList(timetables, activeIds) {
  const listEl = document.getElementById("timetableList");
  if (!listEl) return;
  if (!timetables.length) {
    listEl.innerHTML = '<div class="empty-state">No focus schedules yet.</div>';
    return;
  }
  listEl.innerHTML = timetables.map(tt => {
    const locked = activeIds.includes(tt.id);
    return `
      <div class="timetable-item ${locked ? "locked" : ""}" data-id="${tt.id}">
        <div class="timetable-item-top">
          <span class="timetable-item-time">${tt.start} – ${tt.end}</span>
          ${locked
            ? '<span class="timetable-lock-badge">🔒 Locked now</span>'
            : `<button class="timetable-del-btn" data-id="${tt.id}" title="Delete">✕</button>`}
        </div>
        <div class="timetable-item-sites">${(tt.sites || []).join(", ") || "—"}</div>
      </div>`;
  }).join("");

  listEl.querySelectorAll(".timetable-del-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const resp = await chrome.runtime.sendMessage({ type: "DELETE_TIMETABLE", id: btn.dataset.id });
      if (resp && resp.ok === false && resp.reason === "locked") {
        alert("A schedule is currently active and locked — it can only be changed after its time window ends.");
      }
      await loadTimetables();
    });
  });
}

// Service worker can be briefly asleep right when a button is clicked; a
// message sent at that exact moment can fail with "Could not establish
// connection" even though the SW wakes up a moment later. Retry once after
// a short delay instead of letting the click handler throw silently (which
// was leaving Add buttons looking like they did nothing).
async function sendMsgRetry(msg, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try { return await chrome.runtime.sendMessage(msg); }
    catch (e) {
      if (i === tries - 1) { console.warn("sendMessage failed:", msg.type, e); return null; }
      await new Promise(r => setTimeout(r, 200));
    }
  }
}

document.getElementById("addTimetableBtn").addEventListener("click", async () => {
  const start = document.getElementById("ttStart").value;
  const end   = document.getElementById("ttEnd").value;
  const sitesRaw = document.getElementById("ttSitesInput").value;
  const sites = sitesRaw.split(",").map(s => s.trim().toLowerCase().replace(/^www\./, "")).filter(Boolean);
  if (!start || !end || !sites.length) {
    alert("Pick a start time, end time, and at least one site to block.");
    return;
  }
  const resp = await sendMsgRetry({ type: "ADD_TIMETABLE", start, end, sites });
  if (!resp) {
    alert("Couldn't reach the extension's background service — try reopening the popup, or reload the extension from chrome://extensions.");
    return;
  }
  if (resp.ok === false && resp.reason === "locked") {
    alert("A schedule is currently active and locked — you can add a new one after it ends.");
    return;
  }
  if (resp.ok === false) {
    alert("Something went wrong saving this schedule: " + (resp.error || "unknown error"));
    return;
  }
  document.getElementById("ttStart").value = "";
  document.getElementById("ttEnd").value = "";
  document.getElementById("ttSitesInput").value = "";
  await loadTimetables();
});

loadTimetables();
setInterval(loadTimetables, 15000); // refresh lock state as time windows turn on/off

// =============================================
// SITE → SUBJECT AUTO-TRACKING
// =============================================

function populateSiteSubjectSelect() {
  const sel = document.getElementById("siteSubjectSelect");
  if (!sel) return;
  if (!lastSubjects.length) {
    sel.innerHTML = '<option value="">Add a subject first</option>';
    return;
  }
  sel.innerHTML = lastSubjects.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
}

async function loadSiteSubjects() {
  let resp;
  try { resp = await chrome.runtime.sendMessage({ type: "GET_SITE_SUBJECTS" }); }
  catch { resp = { siteSubjects: {} }; }
  renderSiteSubjectList(resp.siteSubjects || {});
}

function renderSiteSubjectList(map) {
  const listEl = document.getElementById("siteSubjectList");
  if (!listEl) return;
  const domains = Object.keys(map);
  if (!domains.length) {
    listEl.innerHTML = '<div class="empty-state">No sites linked yet.</div>';
    return;
  }
  listEl.innerHTML = domains.map(domain => {
    const subj = lastSubjects.find(s => s.id === map[domain]);
    return `
      <div class="site-subject-item" data-domain="${domain}">
        <div class="site-subject-item-left">
          <span class="subject-dot" style="background:${subj ? subj.color : "#888"}"></span>
          <span class="site-subject-domain">${escapeHtml(domain)}</span>
          <span class="text3">→ ${subj ? escapeHtml(subj.name) : "(deleted subject)"}</span>
        </div>
        <button class="timetable-del-btn site-subject-del-btn" data-domain="${domain}" title="Unlink">✕</button>
      </div>`;
  }).join("");

  listEl.querySelectorAll(".site-subject-del-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "SET_SITE_SUBJECT", domain: btn.dataset.domain, subjectId: null });
      await loadSiteSubjects();
    });
  });
}

document.getElementById("addSiteSubjectBtn").addEventListener("click", async () => {
  const domainInput = document.getElementById("siteSubjectDomainInput");
  const domain = domainInput.value.trim().toLowerCase().replace(/^www\./, "").replace(/\/.*$/, "");
  const subjectId = document.getElementById("siteSubjectSelect").value;
  if (!domain || !domain.includes(".")) {
    alert("Enter a valid site, e.g. khanacademy.org");
    return;
  }
  if (!subjectId) {
    alert("Add a subject first, then link a site to it.");
    return;
  }
  const resp = await sendMsgRetry({ type: "SET_SITE_SUBJECT", domain, subjectId });
  if (!resp) {
    alert("Couldn't reach the extension's background service — try reopening the popup, or reload the extension from chrome://extensions.");
    return;
  }
  if (resp.ok === false) {
    alert("Something went wrong linking this site: " + (resp.error || resp.reason || "unknown error"));
    return;
  }
  domainInput.value = "";
  await loadSiteSubjects();
});

loadSiteSubjects();

// =============================================
// NOTES TAB
// =============================================

const notesArea  = document.getElementById("notesArea");
const savedBadge = document.getElementById("notesSaved");
let saveTimeout  = null;
let pendingImages = []; // dataURLs attached to the note currently being drafted/edited

// Downscale + compress before storing so pasted photos don't blow up
// chrome.storage.local's quota (which is what risks losing saved data).
function fileToCompressedDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("bad image"));
      img.onload = () => {
        const MAX = 1000;
        let { width, height } = img;
        if (width > MAX || height > MAX) {
          const scale = MAX / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width; canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function renderPendingImages() {
  const wrap = document.getElementById("notePendingImages");
  if (!wrap) return;
  wrap.innerHTML = pendingImages.map((src, i) => `
    <div class="note-preview-thumb-wrap" data-i="${i}">
      <img src="${src}" />
      <button class="note-thumb-remove" data-i="${i}" title="Remove">✕</button>
    </div>`).join("");
  wrap.querySelectorAll(".note-thumb-remove").forEach(btn => {
    btn.addEventListener("click", () => {
      pendingImages.splice(Number(btn.dataset.i), 1);
      renderPendingImages();
    });
  });
}

async function addImageFiles(fileList) {
  for (const file of fileList) {
    if (!file.type || !file.type.startsWith("image/")) continue;
    try {
      pendingImages.push(await fileToCompressedDataUrl(file));
    } catch {}
  }
  renderPendingImages();
}

document.getElementById("addPhotoBtn").addEventListener("click", () => {
  document.getElementById("notePhotoInput").click();
});
document.getElementById("notePhotoInput").addEventListener("change", async (e) => {
  await addImageFiles(e.target.files);
  e.target.value = "";
});
notesArea.addEventListener("paste", async (e) => {
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  const imageFiles = [];
  for (const item of items) {
    if (item.type && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) imageFiles.push(file);
    }
  }
  if (imageFiles.length) {
    e.preventDefault();
    await addImageFiles(imageFiles);
  }
});

chrome.storage.local.get("quickNotes").then(r => {
  notesArea.value = r.quickNotes || "";
  savedBadge.style.opacity = "0.6";
});

notesArea.addEventListener("input", () => {
  savedBadge.style.opacity = "0";
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(async () => {
    await chrome.storage.local.set({ quickNotes: notesArea.value });
    savedBadge.style.opacity = "0.8";
  }, 400);
});

// ---- Notes History: view (expand), edit (load back + update in place),
// and delete are all supported. Saving fresh text (not editing) always
// adds a brand-new entry on top — it never overwrites older notes unless
// you explicitly hit ✏️ Edit on that note. ----
let editingNoteId = null;
const cancelEditBtn = document.getElementById("cancelEditBtn");

async function loadNotesHistory() {
  const r = await chrome.storage.local.get("notesHistory");
  return r.notesHistory || [];
}

function exitEditMode() {
  editingNoteId = null;
  notesArea.value = "";
  chrome.storage.local.set({ quickNotes: "" });
  document.getElementById("saveNoteBtn").textContent = "💾 Save Note to History";
  cancelEditBtn.style.display = "none";
  pendingImages = [];
  renderPendingImages();
}

async function renderNotesHistory() {
  const history = await loadNotesHistory();
  const listEl  = document.getElementById("notesHistoryList");
  const emptyEl = document.getElementById("notesHistoryEmpty");
  if (!listEl) return;

  if (!history.length) {
    listEl.innerHTML = "";
    emptyEl.style.display = "block";
    return;
  }
  emptyEl.style.display = "none";

  listEl.innerHTML = history.map(n => `
    <div class="notes-history-item ${editingNoteId === n.id ? "editing" : ""}" data-id="${n.id}">
      <div class="notes-history-top">
        <span class="notes-history-time">${new Date(n.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}${n.editedAt ? " (edited)" : ""}</span>
        <span class="notes-history-actions">
          <button class="nh-view-btn" data-id="${n.id}" title="View / collapse full note">👁</button>
          <button class="nh-copy-btn" data-id="${n.id}" title="Copy note text">📋</button>
          <button class="nh-edit-btn" data-id="${n.id}" title="Edit this note">✏️</button>
          <button class="nh-del-btn" data-id="${n.id}" title="Delete this note">🗑</button>
        </span>
      </div>
      <div class="notes-history-text" data-id="${n.id}">${escapeHtml(n.text)}</div>
      ${(n.images && n.images.length) ? `<div class="notes-history-images">${n.images.map(src => `<img src="${src}" class="note-thumb" />`).join("")}</div>` : ""}
    </div>`).join("");

  // View/open — click the text (or the eye icon) to expand/collapse full note
  function toggleExpand(id) {
    const el = listEl.querySelector(`.notes-history-text[data-id="${id}"]`);
    if (el) el.classList.toggle("expanded");
  }
  listEl.querySelectorAll(".notes-history-text").forEach(el => {
    el.addEventListener("click", () => toggleExpand(el.dataset.id));
  });
  listEl.querySelectorAll(".nh-view-btn").forEach(btn => {
    btn.addEventListener("click", () => toggleExpand(btn.dataset.id));
  });

  // Copy — copies the note's text to the clipboard
  listEl.querySelectorAll(".nh-copy-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const list = await loadNotesHistory();
      const note = list.find(n => n.id === id);
      if (!note) return;
      try {
        await navigator.clipboard.writeText(note.text);
        btn.textContent = "✓";
        btn.classList.add("copied");
        setTimeout(() => { btn.textContent = "📋"; btn.classList.remove("copied"); }, 1200);
      } catch {}
    });
  });

  // Edit — load the note back into the textarea; saving updates it in place
  listEl.querySelectorAll(".nh-edit-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const list = await loadNotesHistory();
      const note = list.find(n => n.id === id);
      if (!note) return;
      editingNoteId = id;
      notesArea.value = note.text;
      pendingImages = (note.images || []).slice();
      renderPendingImages();
      await chrome.storage.local.set({ quickNotes: note.text });
      document.getElementById("saveNoteBtn").textContent = "💾 Update Note";
      cancelEditBtn.style.display = "inline-block";
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(s => s.classList.remove("active"));
      document.querySelector('.tab-btn[data-tab="notes"]').classList.add("active");
      document.getElementById("tab-notes").classList.add("active");
      notesArea.focus();
      renderNotesHistory();
    });
  });

  // Delete
  listEl.querySelectorAll(".nh-del-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      if (!confirm("Delete this saved note? This cannot be undone.")) return;
      const list = await loadNotesHistory();
      const next = list.filter(n => n.id !== id);
      await chrome.storage.local.set({ notesHistory: next });
      if (editingNoteId === id) exitEditMode();
      await renderNotesHistory();
    });
  });
}

document.getElementById("saveNoteBtn").addEventListener("click", async () => {
  const text = notesArea.value.trim();
  if (!text && !pendingImages.length) return;
  const history = await loadNotesHistory();
  const images = pendingImages.slice();

  if (editingNoteId !== null) {
    const idx = history.findIndex(n => n.id === editingNoteId);
    if (idx !== -1) {
      history[idx] = { ...history[idx], text, images, editedAt: Date.now() };
    }
  } else {
    history.unshift({ id: Date.now(), text, images, savedAt: Date.now() }); // newest first
  }
  await chrome.storage.local.set({ notesHistory: history });

  exitEditMode();
  savedBadge.style.opacity = "0.8";
  await renderNotesHistory();
});

cancelEditBtn.addEventListener("click", () => {
  exitEditMode();
  renderNotesHistory();
});

renderNotesHistory();

// =============================================
// TASKS TAB — Block sites until tasks are done
// =============================================

async function loadTasks() {
  const r = await chrome.storage.local.get("tasks");
  return r.tasks || [];
}

async function saveTasks(tasks) {
  await chrome.storage.local.set({ tasks });
}

// Tasks tab is a plain to-do list — it only reports pending-task status for
// the UI badge below and never touches the Block tab's site list. Adding,
// completing, or deleting a task can never block or unblock a site.
async function syncTaskBlocking() {
  const tasks = await loadTasks();
  const hasPending = tasks.some(t => !t.done);
  updateTasksBlockUI(hasPending, tasks);
}

function updateTasksBlockUI(hasPending, tasks) {
  const statusEl = document.getElementById("tasksBlockStatus");
  const hintEl   = document.getElementById("taskHint");
  const emptyEl  = document.getElementById("taskEmpty");
  const listEl   = document.getElementById("taskList");

  if (!statusEl) return;

  const allDone = tasks.length > 0 && !hasPending;
  const noTasks = tasks.length === 0;

  if (noTasks) {
    statusEl.textContent = "🟢 No Tasks";
    statusEl.className = "tasks-block-status tasks-free";
    hintEl.style.display = "none";
    emptyEl.style.display = "block";
    listEl.style.display = "none";
  } else if (allDone) {
    statusEl.textContent = "🟢 All Done";
    statusEl.className = "tasks-block-status tasks-free";
    hintEl.textContent = "Great work! All tasks complete.";
    hintEl.style.display = "block";
    emptyEl.style.display = "none";
    listEl.style.display = "block";
  } else {
    const pending = tasks.filter(t => !t.done).length;
    statusEl.textContent = `📝 ${pending} Pending`;
    statusEl.className = "tasks-block-status tasks-blocked";
    hintEl.textContent = `${pending} task${pending > 1 ? "s" : ""} remaining.`;
    hintEl.style.display = "block";
    emptyEl.style.display = "none";
    listEl.style.display = "block";
  }
}

async function renderTaskList() {
  const tasks = await loadTasks();
  const listEl = document.getElementById("taskList");
  if (!listEl) return;

  listEl.innerHTML = tasks.map((t, i) => `
    <li class="task-item ${t.done ? "task-done" : ""}">
      <button class="task-check-btn" data-idx="${i}" title="${t.done ? "Mark undone" : "Mark done"}">
        ${t.done ? "✅" : "⬜"}
      </button>
      <span class="task-text">${escapeHtml(t.text)}</span>
      <button class="task-copy-btn" data-idx="${i}" title="Copy task">📋</button>
      <button class="task-del-btn" data-idx="${i}" title="Delete">✕</button>
    </li>
  `).join("");

  // Attach events
  listEl.querySelectorAll(".task-check-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const idx = parseInt(btn.dataset.idx);
      const tasks = await loadTasks();
      tasks[idx].done = !tasks[idx].done;
      await saveTasks(tasks);
      await renderTaskList();
      await syncTaskBlocking();
    });
  });

  listEl.querySelectorAll(".task-copy-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const idx = parseInt(btn.dataset.idx);
      const tasks = await loadTasks();
      const text = tasks[idx] ? tasks[idx].text : "";
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "✓";
        btn.classList.add("copied");
        setTimeout(() => { btn.textContent = "📋"; btn.classList.remove("copied"); }, 1200);
      } catch {}
    });
  });

  listEl.querySelectorAll(".task-del-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const idx = parseInt(btn.dataset.idx);
      const tasks = await loadTasks();
      tasks.splice(idx, 1);
      await saveTasks(tasks);
      await renderTaskList();
      await syncTaskBlocking();
    });
  });

  await syncTaskBlocking();
}

function escapeHtml(str) {
  return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

// Add task button
document.getElementById("addTaskBtn").addEventListener("click", async () => {
  const inp = document.getElementById("taskInput");
  const text = inp.value.trim();
  if (!text) return;
  const tasks = await loadTasks();
  tasks.push({ text, done: false, id: Date.now() });
  await saveTasks(tasks);
  inp.value = "";
  await renderTaskList();
  await syncTaskBlocking();
});

document.getElementById("taskInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("addTaskBtn").click();
});

// Initial render
renderTaskList();

// =============================================
// HABITS TAB — streaks, numeric habits, graphs, history
// =============================================

// Shifts a YYYY-MM-DD key by `delta` days (can be negative)
function addDaysToKey(key, delta) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

async function loadHabits() {
  const r = await chrome.storage.local.get(["habits", "habitHistory"]);
  return { habits: r.habits || [], history: r.habitHistory || [] };
}
async function saveHabits(habits) { await chrome.storage.local.set({ habits }); }
async function saveHabitHistory(history) { await chrome.storage.local.set({ habitHistory: history }); }

// Latest date (YYYY-MM-DD) that has any logged entry for this habit
function habitLastEntryDate(habit) {
  const keys = Object.keys(habit.entries || {});
  if (!keys.length) return null;
  return keys.sort().pop();
}

// Consecutive-day streak counted backward from the habit's last logged day
function habitStreak(habit) {
  const last = habitLastEntryDate(habit);
  if (!last) return 0;
  let streak = 0;
  let cursor = last;
  while (habit.entries[cursor] !== undefined) {
    streak++;
    cursor = addDaysToKey(cursor, -1);
  }
  return streak;
}

// Moves any habit that missed a full day (not logged today or yesterday)
// out of the active list and into history, preserving its record.
async function checkAndArchiveHabits() {
  const { habits, history } = await loadHabits();
  const today = getTodayKey();
  const yesterday = getDateKey(1);
  const stillActive = [];
  const newHistory = history.slice();
  let changed = false;

  habits.forEach(habit => {
    const last = habitLastEntryDate(habit);
    if (last === null) {
      if (habit.startDate < today) {
        newHistory.push({ ...habit, endDate: habit.startDate, finalStreak: 0 });
        changed = true;
      } else {
        stillActive.push(habit);
      }
    } else if (last === today || last === yesterday) {
      stillActive.push(habit);
    } else {
      newHistory.push({ ...habit, endDate: last, finalStreak: habitStreak(habit) });
      changed = true;
    }
  });

  if (changed) {
    await saveHabits(stillActive);
    await saveHabitHistory(newHistory);
  }
  return stillActive;
}

const openHabitGraphs = new Set();
let lastRenderedHabits = [];

async function renderHabits() {
  const habits = await checkAndArchiveHabits();
  lastRenderedHabits = habits;
  const listEl  = document.getElementById("habitList");
  const emptyEl = document.getElementById("habitEmpty");
  if (!listEl) return;

  if (!habits.length) {
    listEl.innerHTML = "";
    emptyEl.style.display = "block";
    return;
  }
  emptyEl.style.display = "none";

  const today = getTodayKey();

  listEl.innerHTML = habits.map(h => {
    const streak = habitStreak(h);
    const todayVal = h.entries[today];
    const ticked = h.type === "check" && todayVal !== undefined;
    const controlHtml = h.type === "check"
      ? `<button class="habit-tick-btn ${ticked ? "ticked" : ""}" data-id="${h.id}" title="${ticked ? "Mark undone" : "Mark done today"}">${ticked ? "✅" : "⬜"}</button>`
      : `<input type="number" step="any" class="habit-num-input" data-id="${h.id}" placeholder="0" value="${todayVal !== undefined ? todayVal : ""}" />
         <button class="habit-num-save" data-id="${h.id}" title="Save today's value">✓</button>`;

    return `
      <div class="habit-item" data-id="${h.id}">
        <div class="habit-item-top">
          <div class="habit-name-wrap">
            <span class="habit-name" title="${escapeHtml(h.name)}">${escapeHtml(h.name)}</span>
            <span class="habit-streak">${streak > 0 ? "🔥 " + streak + (streak === 1 ? " day" : " days") : "Not started"}</span>
          </div>
          <div class="habit-actions">
            ${controlHtml}
            <button class="habit-del-btn" data-id="${h.id}" title="Archive habit">✕</button>
          </div>
        </div>
        <div class="habit-meta">Since ${h.startDate}${h.type === "numeric" && h.unit ? " · " + escapeHtml(h.unit) : ""}</div>
        <canvas class="habit-graph-canvas" id="habitGraph-${h.id}"></canvas>
      </div>`;
  }).join("");

  attachHabitEvents();
  habits.forEach(h => drawSingleHabitGraph(String(h.id), habits));
}

function attachHabitEvents() {
  document.querySelectorAll(".habit-tick-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const { habits } = await loadHabits();
      const h = habits.find(x => String(x.id) === id);
      if (!h) return;
      const today = getTodayKey();
      if (h.entries[today] !== undefined) delete h.entries[today];
      else h.entries[today] = true;
      await saveHabits(habits);
      await renderHabits();
    });
  });

  document.querySelectorAll(".habit-num-save").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const input = document.querySelector(`.habit-num-input[data-id="${id}"]`);
      const val = parseFloat(input.value);
      if (isNaN(val)) return;
      const { habits } = await loadHabits();
      const h = habits.find(x => String(x.id) === id);
      if (!h) return;
      h.entries[getTodayKey()] = val;
      await saveHabits(habits);
      await renderHabits();
    });
  });

  document.querySelectorAll(".habit-num-input").forEach(inp => {
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const saveBtn = document.querySelector(`.habit-num-save[data-id="${inp.dataset.id}"]`);
        if (saveBtn) saveBtn.click();
      }
    });
  });

  document.querySelectorAll(".habit-del-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const { habits, history } = await loadHabits();
      const idx = habits.findIndex(x => String(x.id) === id);
      if (idx === -1) return;
      const h = habits[idx];
      habits.splice(idx, 1);
      const last = habitLastEntryDate(h);
      history.push({ ...h, endDate: last || h.startDate, finalStreak: habitStreak(h) });
      await saveHabits(habits);
      await saveHabitHistory(history);
      await renderHabits();
      await renderHabitHistory();
    });
  });
}

async function drawSingleHabitGraph(id, habitsArg) {
  const canvas = document.getElementById(`habitGraph-${id}`);
  if (!canvas) return;
  const list = habitsArg || (await loadHabits()).habits;
  const h = list.find(x => String(x.id) === String(id));
  if (!h) return;
  drawHabitGraph(canvas, h);
}

async function renderActiveHabitGraphs() {
  const { habits } = await loadHabits();
  habits.forEach(h => drawSingleHabitGraph(String(h.id), habits));
}

// Per-habit line graph — works for both check-off (1/0) and numeric habits
function drawHabitGraph(canvas, habit) {
  const W = 330, H = 90;
  const ctx = prepCanvasDPR(canvas, W, H);
  ctx.clearRect(0, 0, W, H);

  const cBg3   = cssVar("--bg3")     || "#1e1e24";
  const cBord  = cssVar("--border2") || "#2e2e3a";
  const cMuted = cssVar("--text3")   || "#5e5a52";
  const cGold  = cssVar("--gold")    || "#7c9cff";
  const cGreen = cssVar("--green")   || "#4caf82";

  ctx.fillStyle = cBg3;
  ctx.fillRect(0, 0, W, H);

  const dates = Object.keys(habit.entries || {}).sort();
  if (!dates.length) {
    ctx.fillStyle = cMuted;
    ctx.font = `10px 'JetBrains Mono', monospace`;
    ctx.textAlign = "center";
    ctx.fillText("No data yet", W / 2, H / 2);
    return;
  }

  const values = dates.map(d => habit.type === "numeric" ? (Number(habit.entries[d]) || 0) : 1);
  const leftM = 26, rightM = 10, topM = 12, bottomM = 16;
  const plotW = W - leftM - rightM;
  const plotH = H - topM - bottomM;
  const maxVal = Math.max(...values, 1) * 1.15;

  const xAt = i => dates.length === 1 ? leftM + plotW / 2 : leftM + (plotW / (dates.length - 1)) * i;
  const yAt = v => topM + plotH - (v / maxVal) * plotH;

  ctx.strokeStyle = cBord;
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 4]);
  [0, 0.5, 1].forEach(f => {
    const gy = topM + plotH * (1 - f);
    ctx.beginPath(); ctx.moveTo(leftM, gy); ctx.lineTo(W - rightM, gy); ctx.stroke();
  });
  ctx.setLineDash([]);

  const color = habit.type === "numeric" ? cGold : cGreen;

  ctx.beginPath();
  values.forEach((v, i) => {
    const x = xAt(i), y = yAt(v);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.stroke();

  values.forEach((v, i) => {
    const x = xAt(i), y = yAt(v);
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  });

  ctx.fillStyle = cMuted;
  ctx.font = `8px 'JetBrains Mono', monospace`;
  ctx.textAlign = "center";
  const labelIdxs = dates.length <= 3
    ? dates.map((_, i) => i)
    : [0, Math.floor((dates.length - 1) / 2), dates.length - 1];
  labelIdxs.forEach(i => ctx.fillText(dates[i].slice(5), xAt(i), H - 4));

  if (habit.type === "numeric") {
    ctx.textAlign = "left";
    ctx.fillText(String(Math.round(maxVal)), 2, topM + 6);
  }
}

async function renderHabitHistory() {
  const { history } = await loadHabits();
  const listEl  = document.getElementById("habitHistoryList");
  const emptyEl = document.getElementById("habitHistoryEmpty");
  if (!listEl) return;

  if (!history.length) {
    listEl.innerHTML = "";
    emptyEl.style.display = "block";
    return;
  }
  emptyEl.style.display = "none";

  listEl.innerHTML = history.slice().reverse().map(h => `
    <div class="habit-history-item" data-id="${h.id}">
      <div class="habit-name">${escapeHtml(h.name)}</div>
      <div class="habit-meta">
        <span>${h.startDate} → ${h.endDate}</span>
        <span>🔥 ${h.finalStreak || 0}${(h.finalStreak || 0) === 1 ? " day" : " days"}</span>
      </div>
      <canvas class="habit-graph-canvas" id="habitHistGraph-${h.id}"></canvas>
    </div>
  `).join("");

  history.forEach(h => {
    const canvas = document.getElementById(`habitHistGraph-${h.id}`);
    if (canvas) drawHabitGraph(canvas, h);
  });
}

document.getElementById("habitHistoryToggle").addEventListener("click", async () => {
  const section = document.getElementById("habitHistorySection");
  const showing = section.style.display !== "none";
  section.style.display = showing ? "none" : "block";
  if (!showing) await renderHabitHistory();
});

document.getElementById("habitTypeInput").addEventListener("change", (e) => {
  document.getElementById("habitUnitInput").style.display = e.target.value === "numeric" ? "block" : "none";
});

document.getElementById("addHabitBtn").addEventListener("click", async () => {
  const nameInp = document.getElementById("habitNameInput");
  const name = nameInp.value.trim();
  if (!name) return;
  const type = document.getElementById("habitTypeInput").value;
  const unitInp = document.getElementById("habitUnitInput");
  const unit = unitInp.value.trim();

  const { habits } = await loadHabits();
  habits.push({
    id: Date.now(),
    name,
    type,
    unit: type === "numeric" ? unit : "",
    startDate: getTodayKey(),
    entries: {}
  });
  await saveHabits(habits);
  nameInp.value = "";
  unitInp.value = "";
  await renderHabits();
});

document.getElementById("habitNameInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("addHabitBtn").click();
});

// Initial render
renderHabits();
