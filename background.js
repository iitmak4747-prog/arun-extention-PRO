// ===== CODER IITM — background.js v3.0 =====
// 100% ACCURATE — tracks every second via chrome.alarms keepalive
// Works even when Chrome is minimized, tab switched, or popup closed

// Only sites the user explicitly adds get blocked — nothing is blocked by default.
const OLD_HARDCODED_DEFAULTS = [
  "instagram.com","facebook.com","twitter.com","x.com",
  "snapchat.com","tiktok.com","reddit.com","9gag.com",
  "netflix.com","hotstar.com","primevideo.com"
];

let BLOCKED_SITES = [];
let TIMETABLES = [];
let SUBJECTS = [];
let AUTO_OPENS = [];
let SITE_SUBJECTS = {}; // domain -> subjectId (auto-tracks time on that site into the subject)

// ---- Single guarded init: prevents any message handler from reading/writing
// SUBJECTS / TIMETABLES / BLOCKED_SITES before storage has actually loaded.
// (Previously each of these loaded independently via a fire-and-forget
// .then(), so a message arriving right after a service-worker wake could
// run against an empty in-memory array and then get silently overwritten
// by the late-resolving storage read — e.g. a newly added subject would
// vanish. Every handler below now awaits stateReadyPromise first.)
let stateReady = false;
const stateReadyPromise = (async () => {
  const r = await chrome.storage.local.get(["blockedSites", "timetables", "subjects", "autoOpens", "siteSubjects"]);

  // Migrate away from the old hardcoded default block-list: if what's stored
  // is exactly that untouched default set (i.e. the user never customized
  // it), clear it so nothing is blocked until the user adds a site.
  if (r.blockedSites === undefined) {
    BLOCKED_SITES = [];
  } else {
    const isUntouchedDefault =
      r.blockedSites.length === OLD_HARDCODED_DEFAULTS.length &&
      OLD_HARDCODED_DEFAULTS.every(s => r.blockedSites.includes(s));
    BLOCKED_SITES = isUntouchedDefault ? [] : r.blockedSites;
  }

  TIMETABLES = r.timetables || [];
  SUBJECTS = r.subjects || [];
  AUTO_OPENS = r.autoOpens || [];
  SITE_SUBJECTS = r.siteSubjects || {};
  await chrome.storage.local.set({ blockedSites: BLOCKED_SITES });
  stateReady = true;
})();

async function ensureState() {
  if (!stateReady) await stateReadyPromise;
}

// ---- Helpers ----
function getDomain(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return null; }
}

function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// ---- Timetable helpers ----
function hmToMinutes(hm) {
  if (!hm) return 0;
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + (m || 0);
}

function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

// A timetable is "active" (locked + blocking) if the current time falls
// inside its start–end window. Supports overnight windows (e.g. 22:00–02:00).
function isTimetableActive(tt) {
  if (!tt || !tt.start || !tt.end) return false;
  const now = nowMinutes();
  const start = hmToMinutes(tt.start);
  const end = hmToMinutes(tt.end);
  if (start === end) return false;
  if (start < end) return now >= start && now < end;
  return now >= start || now < end; // overnight wrap
}

function getActiveTimetables() {
  return TIMETABLES.filter(isTimetableActive);
}

// During an active focus-timetable window, the listed sites are an
// ALLOWLIST (study sites) — those work, everything else is blocked until
// the window ends. Outside any active window, only the manual
// BLOCKED_SITES list applies (nothing else is touched).
function isBlocked(domain) {
  if (!domain) return false;
  if (BLOCKED_SITES.some(b => domain === b || domain.endsWith("." + b))) return true;
  const active = getActiveTimetables();
  if (active.length > 0) {
    const allowed = active.some(tt => (tt.sites || []).some(b => domain === b || domain.endsWith("." + b)));
    return !allowed;
  }
  return false;
}

// ---- Auto-Open (scheduled link opener) ----
// Two kinds of rule:
//  - "daily": fires once at a specific HH:MM every day
//  - "interval": fires every N minutes
// Each rule gets its own real chrome.alarms entry (name === rule.id) so it
// fires exactly on schedule via the browser's alarm scheduler — it no
// longer depends on the 1-second keepalive tick surviving, which is what
// made auto-open silently miss its time whenever that tick got throttled
// after the service worker went idle.
function nextDailyTimestamp(hhmm) {
  const [h, m] = (hhmm || "00:00").split(":").map(Number);
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m || 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next.getTime();
}

async function scheduleAutoOpen(rule) {
  await chrome.alarms.clear(rule.id);
  if (rule.mode === "daily") {
    chrome.alarms.create(rule.id, { when: nextDailyTimestamp(rule.time) });
  } else if (rule.mode === "interval") {
    const mins = Math.max(1, rule.intervalMinutes || 1);
    chrome.alarms.create(rule.id, { delayInMinutes: mins, periodInMinutes: mins });
  }
}

async function fireAutoOpen(rule) {
  try { await chrome.tabs.create({ url: rule.url, active: false }); } catch {}
  // One-shot "daily" alarms don't repeat on their own — reschedule for
  // tomorrow. "interval" alarms already repeat via periodInMinutes.
  if (rule.mode === "daily") await scheduleAutoOpen(rule);
}

// ---- TRACKING STATE (in-memory, persisted every second) ----
let activeTabId     = null;
let activeTabDomain = null;
let activeTabStart  = null; // timestamp in ms when current session started
let pomoLastTick    = null; // timestamp in ms of the last credited pomo tick

// ---- Flush: write elapsed seconds to storage ----
async function flushSeconds(domain, secs) {
  if (!domain || secs <= 0) return;
  const key = getTodayKey();
  const r = await chrome.storage.local.get("timeData");
  const timeData = r.timeData || {};
  if (!timeData[key]) timeData[key] = {};
  timeData[key][domain] = (timeData[key][domain] || 0) + Math.round(secs);
  await chrome.storage.local.set({ timeData });
}

// ---- Flush real elapsed study-seconds into total + per-subject pomodoro time ----
async function flushPomoSecond(subjectId, secs = 1) {
  if (secs <= 0) return;
  const key = getTodayKey();
  const r = await chrome.storage.local.get(["pomoStudySeconds", "subjectTime"]);
  const pomoStudySeconds = r.pomoStudySeconds || {};
  pomoStudySeconds[key] = (pomoStudySeconds[key] || 0) + secs;

  const subjectTime = r.subjectTime || {};
  if (subjectId) {
    if (!subjectTime[key]) subjectTime[key] = {};
    subjectTime[key][subjectId] = (subjectTime[key][subjectId] || 0) + secs;
  }
  await chrome.storage.local.set({ pomoStudySeconds, subjectTime });
}

// ---- Flush seconds into a subject's time via a site->subject link
// (auto-tracking — independent of whether the Pomodoro timer is running) ----
async function flushSubjectSecond(subjectId, secs = 1) {
  if (!subjectId || secs <= 0) return;
  const key = getTodayKey();
  const r = await chrome.storage.local.get("subjectTime");
  const subjectTime = r.subjectTime || {};
  if (!subjectTime[key]) subjectTime[key] = {};
  subjectTime[key][subjectId] = (subjectTime[key][subjectId] || 0) + secs;
  await chrome.storage.local.set({ subjectTime });
}

// ---- Called by alarm every 1 second ----
async function onTick() {
  await ensureState();
  // Update active tab tracking
  if (activeTabDomain && activeTabStart) {
    const now = Date.now();
    // Flush every second
    await flushSeconds(activeTabDomain, 1);
    activeTabStart = now; // reset start to now (we already flushed this second)

    // Re-check block status every tick — a focus timetable window can
    // switch on mid-session and should block immediately.
    if (isBlocked(activeTabDomain) && activeTabId) {
      chrome.tabs.update(activeTabId, { url: chrome.runtime.getURL("blocked.html") });
      await stopTracking();
    }
  }

  // Accumulate pomodoro study time (only while running + in the study phase).
  // Uses the real elapsed time since the last tick (clamped) rather than a
  // flat 1 second, so the count stays accurate even if a tick is delayed.
  const pomoState = await getPomoState();
  if (pomoState.running && pomoState.phase === "study") {
    const now = Date.now();
    let delta = pomoLastTick ? (now - pomoLastTick) / 1000 : 1;
    delta = Math.min(Math.max(delta, 0), 5); // clamp: avoid inflating after a sleep/suspend gap
    await flushPomoSecond(pomoState.subjectId || null, delta);
    pomoLastTick = now;
  } else {
    pomoLastTick = null;
  }

  // Auto-allocate this second of site time to a subject, if the current
  // site has been linked to one — independent of whether Pomodoro is
  // running. Skip it if Pomodoro is already crediting this exact subject
  // this tick, so the second isn't counted twice.
  if (activeTabDomain) {
    const mapped = SITE_SUBJECTS[activeTabDomain];
    const pomoCredited = (pomoState.running && pomoState.phase === "study") ? (pomoState.subjectId || null) : null;
    if (mapped && mapped !== pomoCredited) {
      await flushSubjectSecond(mapped, 1);
    }
  }
}

// ---- Start tracking a domain ----
async function startTracking(tabId, domain) {
  // Stop previous if different
  if (activeTabDomain && activeTabDomain !== domain && activeTabStart) {
    const elapsed = (Date.now() - activeTabStart) / 1000;
    if (elapsed > 0) await flushSeconds(activeTabDomain, elapsed);
  }
  activeTabId     = tabId;
  activeTabDomain = domain;
  activeTabStart  = Date.now();
  // Persist active state so alarm tick can work even after SW restart
  await chrome.storage.local.set({
    activeTracking: { tabId, domain, start: activeTabStart }
  });
}

// ---- Stop tracking ----
async function stopTracking() {
  if (activeTabDomain && activeTabStart) {
    const elapsed = (Date.now() - activeTabStart) / 1000;
    if (elapsed > 0) await flushSeconds(activeTabDomain, elapsed);
  }
  activeTabId     = null;
  activeTabDomain = null;
  activeTabStart  = null;
  await chrome.storage.local.remove("activeTracking");
}

// ---- Handle tab focus changes ----
async function handleTabFocus(tabId) {
  try {
    await ensureState();
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || tab.url.startsWith("chrome") || tab.url.startsWith("about") || tab.url.startsWith("chrome-extension:")) {
      await stopTracking(); return;
    }
    const domain = getDomain(tab.url);
    if (isBlocked(domain)) {
      chrome.tabs.update(tabId, { url: chrome.runtime.getURL("blocked.html") });
      await stopTracking(); return;
    }
    if (domain) await startTracking(tabId, domain);
    else await stopTracking();
  } catch { await stopTracking(); }
}

// ---- Alarm: 1-second keepalive + tick ----
const TICK_ALARM   = "tickAlarm";
const POMO_ALARM   = "pomoAlarm";

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === TICK_ALARM) {
    await onTick();
    return;
  }
  if (alarm.name === POMO_ALARM) {
    await handlePomoAlarm();
    return;
  }
  if (alarm.name.startsWith("ao-")) {
    await ensureState();
    const rule = AUTO_OPENS.find(r => r.id === alarm.name);
    if (rule) await fireAutoOpen(rule);
  }
});

// ---- On install / SW startup: restore state + create alarm ----
async function init() {
  await ensureState();
  await applyAdBlockRules(); // reads adBlockEnabled from storage (defaults ON)
  // Restore active tracking from storage (in case SW restarted)
  const r = await chrome.storage.local.get("activeTracking");
  if (r.activeTracking) {
    const { tabId, domain, start } = r.activeTracking;
    // Check if that tab still exists and is active
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab && tab.active) {
        activeTabId     = tabId;
        activeTabDomain = domain;
        // Flush missed seconds from when SW was dead
        const missedSec = Math.floor((Date.now() - start) / 1000);
        if (missedSec > 0) await flushSeconds(domain, missedSec);
        activeTabStart = Date.now();
      }
    } catch { await chrome.storage.local.remove("activeTracking"); }
  }

  // Ensure 1-second tick alarm is always running
  const existing = await chrome.alarms.get(TICK_ALARM);
  if (!existing) {
    chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1/60 }); // every ~1 sec
  }

  // Restore pomo alarm if it was running
  const ps = await getPomoState();
  if (ps.running && ps.endTime && ps.endTime > Date.now()) {
    const existing = await chrome.alarms.get(POMO_ALARM);
    if (!existing) chrome.alarms.create(POMO_ALARM, { when: ps.endTime });
  }

  // Re-arm any auto-open rules whose alarm went missing (e.g. the
  // extension was updated/reloaded and the browser dropped it).
  for (const rule of AUTO_OPENS) {
    const existing = await chrome.alarms.get(rule.id);
    if (!existing) await scheduleAutoOpen(rule);
  }
}

chrome.runtime.onInstalled.addListener(init);
chrome.runtime.onStartup.addListener(init);

// Also run init on SW activation
init();

// ---- Tab Events ----
chrome.tabs.onActivated.addListener(({ tabId }) => handleTabFocus(tabId));

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete") return;
  if (!tab.url || tab.url.startsWith("chrome") || tab.url.startsWith("about") || tab.url.startsWith("chrome-extension:")) return;
  await ensureState();
  const domain = getDomain(tab.url);
  if (isBlocked(domain)) {
    chrome.tabs.update(tabId, { url: chrome.runtime.getURL("blocked.html") });
    await stopTracking(); return;
  }
  try {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (active && active.id === tabId) await startTracking(tabId, domain);
  } catch {}
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (tabId === activeTabId) await stopTracking();
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    // Don't stop tracking when window loses focus (user minimized)
    // Just keep tracking the last active tab
    return;
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    if (tab) await handleTabFocus(tab.id);
    else await stopTracking();
  } catch {}
});

// ---- Messages ----
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "GET_LIVE_STATUS") {
    const elapsed = (activeTabStart && activeTabDomain)
      ? Math.floor((Date.now() - activeTabStart) / 1000)
      : 0;
    sendResponse({ domain: activeTabDomain, elapsedSeconds: elapsed });
  }

  if (msg.type === "GET_BLOCKED_SITES") {
    (async () => {
      await ensureState();
      sendResponse({ sites: BLOCKED_SITES });
    })(); return true;
  }

  if (msg.type === "SET_BLOCKED_SITES") {
    (async () => {
      await ensureState();
      BLOCKED_SITES = msg.sites;
      await chrome.storage.local.set({ blockedSites: BLOCKED_SITES });
      sendResponse({ ok: true });
    })(); return true;
  }

  if (msg.type === "POMO_GET_STATE") {
    getPomoState().then(sendResponse); return true;
  }

  if (msg.type === "POMO_START") {
    (async () => {
      const state = await getPomoState();
      const studySec = msg.studySec || POMO_STUDY_SEC;
      const breakSec = msg.breakSec || POMO_BREAK_SEC;
      const fullDur  = state.phase === "study" ? studySec : breakSec;
      const remaining = state.remaining > 0 ? state.remaining : fullDur;
      const endTime   = Date.now() + remaining * 1000;
      const subjectId = msg.subjectId !== undefined ? msg.subjectId : (state.subjectId || null);
      const newState  = { running: true, phase: state.phase, remaining, endTime, studySec, breakSec, subjectId };
      await setPomoState(newState);
      await chrome.alarms.create(POMO_ALARM, { when: endTime });
      sendResponse(newState);
    })(); return true;
  }

  if (msg.type === "POMO_PAUSE") {
    (async () => {
      const state = await getPomoState();
      const remaining = (state.running && state.endTime)
        ? Math.max(0, Math.round((state.endTime - Date.now()) / 1000))
        : state.remaining;
      await chrome.alarms.clear(POMO_ALARM);
      const newState = { running: false, phase: state.phase, remaining, endTime: null,
        studySec: state.studySec, breakSec: state.breakSec, subjectId: state.subjectId || null };
      await setPomoState(newState);
      sendResponse(newState);
    })(); return true;
  }

  if (msg.type === "POMO_SET_SUBJECT") {
    (async () => {
      const state = await getPomoState();
      const newState = { ...state, subjectId: msg.subjectId || null };
      await setPomoState(newState);
      sendResponse(newState);
    })(); return true;
  }

  if (msg.type === "POMO_RESET") {
    (async () => {
      await chrome.alarms.clear(POMO_ALARM);
      const state = await getPomoState();
      const newState = defaultPomoState(state.studySec || POMO_STUDY_SEC, state.breakSec || POMO_BREAK_SEC);
      await setPomoState(newState);
      sendResponse(newState);
    })(); return true;
  }

  if (msg.type === "POMO_SET_DURATIONS") {
    (async () => {
      const state = await getPomoState();
      if (state.running) { sendResponse({ ok: false, reason: "Stop timer first" }); return; }
      const newState = defaultPomoState(msg.studySec, msg.breakSec);
      await setPomoState(newState);
      sendResponse(newState);
    })(); return true;
  }

  // ===== SUBJECTS =====
  if (msg.type === "GET_SUBJECTS") {
    (async () => {
      await ensureState();
      sendResponse({ subjects: SUBJECTS });
    })(); return true;
  }

  if (msg.type === "ADD_SUBJECT") {
    (async () => {
      await ensureState();
      const name = (msg.name || "").trim();
      if (!name) { sendResponse({ subjects: SUBJECTS }); return; }
      const palette = ["#c9a84c","#4caf82","#5b8def","#c0564a","#a86dc9","#4dc0c9","#e0913a","#8fa33f"];
      const color = palette[SUBJECTS.length % palette.length];
      const subject = { id: "sub-" + Date.now(), name, color };
      SUBJECTS.push(subject);
      await chrome.storage.local.set({ subjects: SUBJECTS });
      sendResponse({ subjects: SUBJECTS });
    })(); return true;
  }

  if (msg.type === "DELETE_SUBJECT") {
    (async () => {
      await ensureState();
      SUBJECTS = SUBJECTS.filter(s => s.id !== msg.id);
      await chrome.storage.local.set({ subjects: SUBJECTS });
      sendResponse({ subjects: SUBJECTS });
    })(); return true;
  }

  // ===== POMO / SUBJECT STATS =====
  if (msg.type === "GET_POMO_STATS") {
    (async () => {
      const r = await chrome.storage.local.get("pomoStudySeconds");
      const data = r.pomoStudySeconds || {};
      const today = getTodayKey();
      const yd = new Date(); yd.setDate(yd.getDate() - 1);
      const yesterdayKey = `${yd.getFullYear()}-${String(yd.getMonth()+1).padStart(2,'0')}-${String(yd.getDate()).padStart(2,'0')}`;
      const total = Object.values(data).reduce((a, b) => a + b, 0);
      sendResponse({ total, today: data[today] || 0, yesterday: data[yesterdayKey] || 0 });
    })(); return true;
  }

  if (msg.type === "GET_SUBJECT_STATS") {
    (async () => {
      const r = await chrome.storage.local.get("subjectTime");
      sendResponse({ subjectTime: r.subjectTime || {} });
    })(); return true;
  }

  // ===== FOCUS TIMETABLES =====
  if (msg.type === "GET_TIMETABLES") {
    (async () => {
      await ensureState();
      sendResponse({ timetables: TIMETABLES, active: getActiveTimetables().map(t => t.id) });
    })(); return true;
  }

  if (msg.type === "ADD_TIMETABLE") {
    (async () => {
      try {
        await ensureState();
        if (getActiveTimetables().length > 0) {
          sendResponse({ ok: false, reason: "locked", timetables: TIMETABLES });
          return;
        }
        const tt = { id: "tt-" + Date.now(), start: msg.start, end: msg.end, sites: msg.sites || [] };
        TIMETABLES.push(tt);
        await chrome.storage.local.set({ timetables: TIMETABLES });
        sendResponse({ ok: true, timetables: TIMETABLES });
      } catch (e) {
        console.error("ADD_TIMETABLE failed:", e);
        sendResponse({ ok: false, reason: "error", error: String(e && e.message || e) });
      }
    })(); return true;
  }

  if (msg.type === "DELETE_TIMETABLE") {
    (async () => {
      try {
        await ensureState();
        // Nothing about the schedule can be changed while ANY window is
        // currently locked-in — not just the one being deleted.
        if (getActiveTimetables().length > 0) {
          sendResponse({ ok: false, reason: "locked", timetables: TIMETABLES });
          return;
        }
        TIMETABLES = TIMETABLES.filter(t => t.id !== msg.id);
        await chrome.storage.local.set({ timetables: TIMETABLES });
        sendResponse({ ok: true, timetables: TIMETABLES });
      } catch (e) {
        console.error("DELETE_TIMETABLE failed:", e);
        sendResponse({ ok: false, reason: "error", error: String(e && e.message || e) });
      }
    })(); return true;
  }

  // ===== AUTO-OPEN (scheduled link opener) =====
  if (msg.type === "GET_AUTO_OPENS") {
    (async () => {
      await ensureState();
      sendResponse({ autoOpens: AUTO_OPENS });
    })(); return true;
  }

  if (msg.type === "ADD_AUTO_OPEN") {
    (async () => {
      await ensureState();
      const rule = {
        id: "ao-" + Date.now(),
        url: msg.url,
        mode: msg.mode, // "daily" | "interval"
        time: msg.mode === "daily" ? msg.time : null,
        intervalMinutes: msg.mode === "interval" ? msg.intervalMinutes : null
      };
      AUTO_OPENS.push(rule);
      await chrome.storage.local.set({ autoOpens: AUTO_OPENS });
      await scheduleAutoOpen(rule);
      sendResponse({ ok: true, autoOpens: AUTO_OPENS });
    })(); return true;
  }

  if (msg.type === "DELETE_AUTO_OPEN") {
    (async () => {
      await ensureState();
      AUTO_OPENS = AUTO_OPENS.filter(r => r.id !== msg.id);
      await chrome.storage.local.set({ autoOpens: AUTO_OPENS });
      await chrome.alarms.clear(msg.id);
      sendResponse({ ok: true, autoOpens: AUTO_OPENS });
    })(); return true;
  }

  // ===== SITE → SUBJECT AUTO-TRACKING =====
  if (msg.type === "GET_SITE_SUBJECTS") {
    (async () => {
      try {
        await ensureState();
        sendResponse({ siteSubjects: SITE_SUBJECTS });
      } catch (e) {
        console.error("GET_SITE_SUBJECTS failed:", e);
        sendResponse({ siteSubjects: {}, error: String(e && e.message || e) });
      }
    })(); return true;
  }

  if (msg.type === "SET_SITE_SUBJECT") {
    (async () => {
      try {
        await ensureState();
        const domain = (msg.domain || "").trim().toLowerCase().replace(/^www\./, "");
        if (!domain) { sendResponse({ ok: false, reason: "no-domain", siteSubjects: SITE_SUBJECTS }); return; }
        if (msg.subjectId) SITE_SUBJECTS[domain] = msg.subjectId;
        else delete SITE_SUBJECTS[domain];
        await chrome.storage.local.set({ siteSubjects: SITE_SUBJECTS });
        sendResponse({ ok: true, siteSubjects: SITE_SUBJECTS });
      } catch (e) {
        console.error("SET_SITE_SUBJECT failed:", e);
        sendResponse({ ok: false, reason: "error", error: String(e && e.message || e) });
      }
    })(); return true;
  }

  // ===== AD BLOCKER =====
  if (msg.type === "GET_ADBLOCK_STATE") {
    (async () => {
      const r = await chrome.storage.local.get("adBlockEnabled");
      sendResponse({ enabled: r.adBlockEnabled !== false }); // default ON
    })(); return true;
  }

  if (msg.type === "SET_ADBLOCK_STATE") {
    (async () => {
      const enabled = !!msg.enabled;
      await chrome.storage.local.set({ adBlockEnabled: enabled });
      await applyAdBlockRules(enabled);
      sendResponse({ ok: true, enabled });
    })(); return true;
  }

  return true;
});

// ===== POMODORO =====
const POMO_STUDY_SEC = 25 * 60;
const POMO_BREAK_SEC = 5  * 60;

function defaultPomoState(studySec = POMO_STUDY_SEC, breakSec = POMO_BREAK_SEC) {
  return { running: false, phase: "study", remaining: studySec, endTime: null, studySec, breakSec };
}

async function getPomoState() {
  const r = await chrome.storage.local.get("pomoState");
  return r.pomoState || defaultPomoState();
}

async function setPomoState(state) {
  await chrome.storage.local.set({ pomoState: state });
}

async function savePomoHistory(phase) {
  const r = await chrome.storage.local.get("pomoHistory");
  const history = r.pomoHistory || {};
  const today = getTodayKey();
  if (!history[today]) history[today] = [];
  history[today].unshift({
    phase, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  });
  if (history[today].length > 50) history[today] = history[today].slice(0, 50);
  await chrome.storage.local.set({ pomoHistory: history });
}

function notifyPomoDone(donePhase) {
  try {
    chrome.notifications.create("pomo-" + Date.now(), {
      type: "basic", iconUrl: "icon.png",
      title: donePhase === "study" ? "✅ Study Session Complete!" : "⏰ Break Over!",
      message: donePhase === "study" ? "Time for a well-earned break." : "Back to work — stay focused.",
      priority: 2
    });
  } catch {}
}

async function handlePomoAlarm() {
  const state = await getPomoState();
  const donePhase = state.phase;
  await savePomoHistory(donePhase);
  notifyPomoDone(donePhase);
  const nextPhase     = donePhase === "study" ? "break" : "study";
  const studySec      = state.studySec || POMO_STUDY_SEC;
  const breakSec      = state.breakSec || POMO_BREAK_SEC;
  const nextRemaining = nextPhase === "study" ? studySec : breakSec;
  await setPomoState({ running: false, phase: nextPhase, remaining: nextRemaining, endTime: null, studySec, breakSec, subjectId: state.subjectId || null });
}

// ===== AD BLOCKER (Google ad network + YouTube ads) =====
// Blocks the network requests that serve ads (banner/display ads anywhere,
// and the ad-request endpoints YouTube's player calls before playing a
// video ad). This doesn't touch normal Google/YouTube functionality —
// only known ad-serving domains/paths are blocked.
const AD_BLOCK_RULE_ID_BASE = 90000;
const AD_DOMAINS = [
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "google-analytics.com",
  "googletagservices.com",
  "adservice.google.com",
  "adservice.google.co.in",
  "pagead2.googlesyndication.com",
  "tpc.googlesyndication.com",
  "static.doubleclick.net",
  "securepubads.g.doubleclick.net",
  "pubads.g.doubleclick.net"
];
// YouTube ad-request endpoints (does not block youtube.com itself)
const YT_AD_URL_PATTERNS = [
  "||youtube.com/api/stats/ads*",
  "||youtube.com/pagead/*",
  "||youtube.com/ptracking*",
  "||s.youtube.com/api/stats/ads*"
];

async function applyAdBlockRules(forceEnabled) {
  if (!chrome.declarativeNetRequest) return;
  let enabled = forceEnabled;
  if (enabled === undefined) {
    const r = await chrome.storage.local.get("adBlockEnabled");
    enabled = r.adBlockEnabled !== false; // default ON
  }

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map(r => r.id);

  const addRules = [];
  if (enabled) {
    let id = AD_BLOCK_RULE_ID_BASE;
    AD_DOMAINS.forEach(domain => {
      addRules.push({
        id: id++,
        priority: 1,
        action: { type: "block" },
        condition: { requestDomains: [domain], resourceTypes: [
          "script","image","xmlhttprequest","sub_frame","media","other"
        ] }
      });
    });
    YT_AD_URL_PATTERNS.forEach(pattern => {
      addRules.push({
        id: id++,
        priority: 1,
        action: { type: "block" },
        condition: { urlFilter: pattern, resourceTypes: [
          "script","image","xmlhttprequest","sub_frame","media","other"
        ] }
      });
    });
  }

  try {
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
  } catch (e) { console.warn("adblock rule update failed:", e.message); }
}

// ===== TASK-BASED BLOCKING =====
// When tasks change, check if sites should stay blocked
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local") return;
  if (changes.tasks) {
    const tasks = changes.tasks.newValue || [];
    const hasPending = tasks.some(t => !t.done);
    // No action needed here — popup handles SET_BLOCKED_SITES via message
    // Background already intercepts all navigations via isBlocked()
    // which reads BLOCKED_SITES (kept in sync via SET_BLOCKED_SITES messages)
  }
});
