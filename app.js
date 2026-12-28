/**
 * سیستم حضور و غیاب صوتی هوشمند (Data-Over-Sound با ggwave + کد جلسه و QR)
 * نسخه کاملاً استاتیک، آفلاین‌فرندلی و بدون نیاز به بک‌اند
 */

const STORAGE_KEY = "acoustic_attendance_state_v1";
const TX_LOCK_KEY = "acoustic_attendance_tx_locks_v1";
const DEVICE_TAG_KEY = "acoustic_attendance_device_tag_v1";
const DEVICE_COOKIE_NAME = "acoustic_dev_tag";
const TX_COOKIE_PREFIX = "acoustic_tx_lock_";

const DEFAULT_STUDENTS = [
  { id: "401101", name: "مرتضی نوری", status: "absent", time: "", method: "" },
  { id: "401102", name: "سارا محمدی", status: "absent", time: "", method: "" },
  { id: "401103", name: "امیرحسین رضایی", status: "absent", time: "", method: "" },
  { id: "401104", name: "زهرا کریمی", status: "absent", time: "", method: "" },
  { id: "401105", name: "محمدمهدی حسینی", status: "absent", time: "", method: "" },
  { id: "401106", name: "فاطمه جعفری", status: "absent", time: "", method: "" },
  { id: "401107", name: "علی اکبری", status: "absent", time: "", method: "" },
  { id: "401108", name: "نرگس موسوی", status: "absent", time: "", method: "" },
  { id: "401109", name: "پارسا شریفی", status: "absent", time: "", method: "" },
  { id: "401110", name: "مهسا فرهادی", status: "absent", time: "", method: "" }
];

const PROTOCOL_MAP = {
  audible: {
    key: "GGWAVE_PROTOCOL_AUDIBLE_FAST",
    label: "قابل شنیدن (Audible Fast)"
  },
  ultrasound: {
    key: "GGWAVE_PROTOCOL_ULTRASOUND_FAST",
    label: "فراصوت (Ultrasonic Fast)"
  }
};

// -------------------- وضعیت اصلی برنامه --------------------
let state = loadState();
let activeFilter = "all";
let searchQuery = "";
let flashedStudentId = "";
let confirmCallback = null;

// وضعیت کتابخانه ggwave و Web Audio
let ggwaveModulePromise = null;
let rxAudioCtx = null;
let rxStream = null;
let rxSource = null;
let rxProcessor = null;
let rxZeroGain = null;
let rxAnalyser = null;
let rxGgInstance = null;
let rxGgModule = null;
let rxAnimFrame = null;
let isListening = false;
let lastPacketText = "";
let lastPacketAt = 0;

let txAudioCtx = null;
let txGgInstance = null;
let txGgSampleRate = 0;
let txGgModule = null;
let isTransmitting = false;
let studentProto = "audible";
let urlDemoFlag = false;

// -------------------- ارجاع عناصر DOM --------------------
const el = {
  tabProfessor: document.getElementById("tab-professor"),
  tabStudent: document.getElementById("tab-student"),
  panelProfessor: document.getElementById("panel-professor"),
  panelStudent: document.getElementById("panel-student"),
  themeToggle: document.getElementById("theme-toggle"),
  envBanner: document.getElementById("env-banner"),

  // میکروفون استاد
  toggleMicBtn: document.getElementById("toggle-mic-btn"),
  toggleMicLabel: document.getElementById("toggle-mic-label"),
  micStatusBadge: document.getElementById("mic-status-badge"),
  spectrumCanvas: document.getElementById("spectrum-canvas"),
  micLevelText: document.getElementById("mic-level-text"),
  protoBandHint: document.getElementById("proto-band-hint"),
  lastSignalBox: document.getElementById("last-signal-box"),
  lastSignalText: document.getElementById("last-signal-text"),

  // جلسه و QR
  sessionCodeDisplay: document.getElementById("session-code-display"),
  regenCodeBtn: document.getElementById("regen-code-btn"),
  qrContainer: document.getElementById("qr-container"),
  copyStudentLinkBtn: document.getElementById("copy-student-link-btn"),
  openStudentTabBtn: document.getElementById("open-student-tab-btn"),
  qrBaseUrlInput: document.getElementById("qr-base-url"),
  resetQrUrlBtn: document.getElementById("reset-qr-url-btn"),
  qrUrlHint: document.getElementById("qr-url-hint"),

  // آمار
  statTotal: document.getElementById("stat-total"),
  statPresent: document.getElementById("stat-present"),
  statAbsent: document.getElementById("stat-absent"),
  statPercent: document.getElementById("stat-percent"),
  statProgressBar: document.getElementById("stat-progress-bar"),

  // جدول و ابزارها
  searchInput: document.getElementById("search-input"),
  rosterTbody: document.getElementById("roster-tbody"),
  emptyRosterState: document.getElementById("empty-roster-state"),
  addStudentBtn: document.getElementById("add-student-btn"),
  importCsvBtn: document.getElementById("import-csv-btn"),
  csvFileInput: document.getElementById("csv-file-input"),
  exportCsvBtn: document.getElementById("export-csv-btn"),
  resetAttendanceBtn: document.getElementById("reset-attendance-btn"),

  // تنظیمات و لاگ
  settingDeviceLock: document.getElementById("setting-device-lock"),
  settingRequireCode: document.getElementById("setting-require-code"),
  eventLogList: document.getElementById("event-log-list"),
  clearLogBtn: document.getElementById("clear-log-btn"),

  // پنل دانشجو
  studentForm: document.getElementById("student-form"),
  studentIdInput: document.getElementById("student-id-input"),
  studentCodeInput: document.getElementById("student-code-input"),
  quickPickChips: document.getElementById("quick-pick-chips"),
  txVolume: document.getElementById("tx-volume"),
  txVolumeLabel: document.getElementById("tx-volume-label"),
  transmitBtn: document.getElementById("transmit-btn"),
  transmitBtnLabel: document.getElementById("transmit-btn-label"),
  studentStatusBox: document.getElementById("student-status-box"),
  studentLockBanner: document.getElementById("student-lock-banner"),
  studentLockText: document.getElementById("student-lock-text"),
  resetDeviceLockBtn: document.getElementById("reset-device-lock-btn"),

  // مودال دانشجو
  studentModal: document.getElementById("student-modal"),
  studentModalTitle: document.getElementById("student-modal-title"),
  rosterStudentForm: document.getElementById("roster-student-form"),
  editOriginalId: document.getElementById("edit-original-id"),
  modalStudentId: document.getElementById("modal-student-id"),
  modalStudentName: document.getElementById("modal-student-name"),
  closeStudentModal: document.getElementById("close-student-modal"),
  cancelStudentModal: document.getElementById("cancel-student-modal"),

  // مودال تایید
  confirmModal: document.getElementById("confirm-modal"),
  confirmModalTitle: document.getElementById("confirm-modal-title"),
  confirmModalMessage: document.getElementById("confirm-modal-message"),
  confirmCancelBtn: document.getElementById("confirm-cancel-btn"),
  confirmOkBtn: document.getElementById("confirm-ok-btn"),

  toastContainer: document.getElementById("toast-container")
};

// -------------------- ابزارهای کمکی --------------------
function normalizeDigits(str) {
  return String(str || "")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function generateSessionCode() {
  return String(Math.floor(100 + Math.random() * 900));
}

function formatNowTime() {
  return new Date().toLocaleTimeString("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function defaultBaseUrl() {
  if (window.location.protocol === "file:") {
    return "http://localhost:8000/index.html";
  }
  return `${window.location.origin}${window.location.pathname}`;
}

function loadState() {
  const fallback = {
    students: DEFAULT_STUDENTS.map((s) => ({ ...s })),
    sessionCode: generateSessionCode(),
    profProto: "audible",
    deviceLock: true,
    requireCode: true,
    usedDevices: {},
    theme: "light",
    qrBaseUrl: ""
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      ...fallback,
      ...parsed,
      students: Array.isArray(parsed.students) ? parsed.students : fallback.students,
      usedDevices: parsed.usedDevices && typeof parsed.usedDevices === "object" ? parsed.usedDevices : {}
    };
  } catch {
    return fallback;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // اگر localStorage در حالت خصوصی مرورگر غیرفعال بود، برنامه همچنان کار کند
  }
}

function readCookie(name) {
  const target = `${encodeURIComponent(name)}=`;
  const parts = (document.cookie || "").split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      return decodeURIComponent(trimmed.slice(target.length));
    }
  }
  return "";
}

function writeCookie(name, value, maxAgeSeconds) {
  try {
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; max-age=${maxAgeSeconds}; path=/; SameSite=Lax`;
  } catch {
    // نادیده گرفتن در صورت محدودیت کوکی
  }
}

function deleteCookie(name) {
  writeCookie(name, "", 0);
}

function getOrCreateDeviceTag() {
  let tag = "";
  try {
    tag = localStorage.getItem(DEVICE_TAG_KEY) || "";
  } catch {}
  if (!tag) {
    tag = readCookie(DEVICE_COOKIE_NAME);
  }
  tag = tag.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 4);
  if (tag.length < 3) {
    const num = Math.floor(Math.random() * 46656);
    tag = num.toString(36).padStart(3, "0");
  }
  try {
    localStorage.setItem(DEVICE_TAG_KEY, tag);
  } catch {}
  writeCookie(DEVICE_COOKIE_NAME, tag, 31536000);
  return tag;
}

function getTxLockKey(sessionCode) {
  const clean = normalizeDigits(sessionCode).trim();
  return clean || "global";
}

function getTxLock(sessionCode) {
  const key = getTxLockKey(sessionCode);
  try {
    const locks = JSON.parse(localStorage.getItem(TX_LOCK_KEY) || "{}");
    if (locks[key]) return locks[key];
  } catch {}
  const cookieVal = readCookie(`${TX_COOKIE_PREFIX}${key}`);
  if (cookieVal) {
    const [studentId, sentAt] = cookieVal.split("|");
    if (studentId) {
      return { studentId, sentAt: sentAt || "" };
    }
  }
  return null;
}

function setTxLock(sessionCode, studentId) {
  const key = getTxLockKey(sessionCode);
  const sentAt = formatNowTime();
  try {
    const locks = JSON.parse(localStorage.getItem(TX_LOCK_KEY) || "{}");
    locks[key] = { studentId, sentAt };
    localStorage.setItem(TX_LOCK_KEY, JSON.stringify(locks));
  } catch {
    // نادیده گرفتن خطای ذخیره‌سازی
  }
  writeCookie(`${TX_COOKIE_PREFIX}${key}`, `${studentId}|${sentAt}`, 86400);
}

function clearTxLock(sessionCode) {
  const key = getTxLockKey(sessionCode);
  try {
    const locks = JSON.parse(localStorage.getItem(TX_LOCK_KEY) || "{}");
    delete locks[key];
    localStorage.setItem(TX_LOCK_KEY, JSON.stringify(locks));
  } catch {
    // نادیده گرفتن خطای ذخیره‌سازی
  }
  deleteCookie(`${TX_COOKIE_PREFIX}${key}`);
}

function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  el.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3400);
}

function addLog(message, type = "info") {
  const li = document.createElement("li");
  li.className = `log-item log-${type}`;
  const timeSpan = document.createElement("span");
  timeSpan.className = "log-time";
  timeSpan.textContent = `[${formatNowTime()}]`;
  const textNode = document.createTextNode(message);
  li.appendChild(timeSpan);
  li.appendChild(textNode);
  el.eventLogList.prepend(li);

  while (el.eventLogList.children.length > 40) {
    el.eventLogList.lastElementChild.remove();
  }
}

function openConfirm(title, message, onConfirm) {
  el.confirmModalTitle.textContent = title;
  el.confirmModalMessage.textContent = message;
  confirmCallback = onConfirm;
  el.confirmModal.classList.remove("hidden");
}

function closeConfirm() {
  el.confirmModal.classList.add("hidden");
  confirmCallback = null;
}

// -------------------- بارگذاری ggwave --------------------
function ensureGgwaveModule() {
  if (!ggwaveModulePromise) {
    if (typeof window.ggwave_factory !== "function") {
      return Promise.reject(new Error("کتابخانه محلی lib/ggwave.js بارگذاری نشده است."));
    }
    ggwaveModulePromise = window.ggwave_factory();
  }
  return ggwaveModulePromise;
}

function detectEnvironmentNotice() {
  if (window.location.protocol === "file:") {
    el.envBanner.className = "banner banner-warning";
    el.envBanner.innerHTML =
      "<div><strong>توجه برای میکروفون استاد:</strong> فایل به‌صورت مستقیم (<code>file://</code>) باز شده است. مرورگرها معمولاً دسترسی میکروفون را فقط روی <code>http://localhost</code> یا <code>https://</code> مجاز می‌کنند.</div>";
    return;
  }
  el.envBanner.classList.add("hidden");
}

// -------------------- تم و تب‌ها --------------------
function applyTheme(theme) {
  state.theme = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", state.theme);
  saveState();
  drawIdleSpectrum();
}

function switchTab(tab) {
  const isProf = tab === "professor";
  el.tabProfessor.classList.toggle("active", isProf);
  el.tabProfessor.setAttribute("aria-selected", String(isProf));
  el.tabStudent.classList.toggle("active", !isProf);
  el.tabStudent.setAttribute("aria-selected", String(!isProf));
  el.panelProfessor.classList.toggle("active", isProf);
  el.panelStudent.classList.toggle("active", !isProf);

  if (!isProf) {
    renderQuickPickChips();
    updateStudentLockBanner();
  }
}

// -------------------- پروتکل صوتی --------------------
function setProfessorProto(proto) {
  state.profProto = proto === "ultrasound" ? "ultrasound" : "audible";
  document.querySelectorAll("[data-prof-proto]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.profProto === state.profProto);
  });
  el.protoBandHint.textContent = `محدوده فعال: ${PROTOCOL_MAP[state.profProto].label}`;
  saveState();
  renderQrCode();
}

function setStudentProto(proto) {
  studentProto = proto === "ultrasound" ? "ultrasound" : "audible";
  document.querySelectorAll("[data-stu-proto]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.stuProto === studentProto);
  });
}

// -------------------- کد جلسه و QR --------------------
function getEffectiveBaseUrl() {
  const custom = (state.qrBaseUrl || "").trim();
  return custom || defaultBaseUrl();
}

function buildStudentUrl() {
  const base = getEffectiveBaseUrl();
  const sep = base.includes("?") ? "&" : "?";
  const params = new URLSearchParams({
    mode: "student",
    code: state.sessionCode,
    proto: state.profProto
  });
  if (!state.deviceLock) {
    params.set("demo", "1");
  }
  return `${base}${sep}${params.toString()}`;
}

function renderQrCode() {
  el.sessionCodeDisplay.textContent = state.sessionCode;
  const studentUrl = buildStudentUrl();

  if (typeof window.qrcode !== "function") {
    el.qrContainer.innerHTML = `<span style="font-size:0.78rem;color:#64748b;text-align:center">QR آماده نیست</span>`;
    return;
  }

  try {
    const qr = window.qrcode(0, "M");
    qr.addData(studentUrl);
    qr.make();
    const dataUrl = qr.createDataURL(4, 2);
    el.qrContainer.innerHTML = `<img src="${dataUrl}" alt="کد QR پنل دانشجو" class="qr-img" style="width:100%;height:100%;max-width:100%;max-height:100%;display:block;object-fit:contain;image-rendering:pixelated;" />`;
  } catch (err) {
    el.qrContainer.textContent = `خطا در ساخت QR: ${err.message || err}`;
  }

  const host = window.location.hostname;
  if (window.location.protocol === "file:" || host === "localhost" || host === "127.0.0.1") {
    el.qrUrlHint.textContent =
      `لینک فعلی داخل QR: ${studentUrl} — نکته: چون آدرس localhost است، گوشی با اسکن آن صفحه سفید/خطا می‌دهد. برای تست با گوشی، آدرس http://IP-لپ‌تاپ:8000/index.html یا لینک GitHub Pages را بالا وارد کنید.`;
  } else {
    el.qrUrlHint.textContent = `لینک فعال QR: ${studentUrl}`;
  }
}

// -------------------- رندر آمار و جدول --------------------
function updateStats() {
  const total = state.students.length;
  const present = state.students.filter((s) => s.status === "present").length;
  const absent = total - present;
  const pct = total > 0 ? Math.round((present / total) * 100) : 0;

  el.statTotal.textContent = String(total);
  el.statPresent.textContent = String(present);
  el.statAbsent.textContent = String(absent);
  el.statPercent.textContent = `${pct}%`;
  el.statProgressBar.style.width = `${pct}%`;
}

function renderRoster() {
  const q = normalizeDigits(searchQuery).trim().toLowerCase();
  const filtered = state.students.filter((s) => {
    if (activeFilter === "present" && s.status !== "present") return false;
    if (activeFilter === "absent" && s.status !== "absent") return false;
    if (q) {
      return (
        s.id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (filtered.length === 0) {
    el.rosterTbody.innerHTML = "";
    el.emptyRosterState.classList.remove("hidden");
  } else {
    el.emptyRosterState.classList.add("hidden");
    el.rosterTbody.innerHTML = filtered
      .map((s, idx) => {
        const isPresent = s.status === "present";
        const rowClass = [
          isPresent ? "row-present" : "",
          flashedStudentId === s.id ? "row-flash" : ""
        ]
          .filter(Boolean)
          .join(" ");

        const methodLabel = s.method === "audio" ? "صوتی (ggwave)" : s.method === "manual" ? "دستی" : "—";
        const methodClass = s.method === "audio" ? "audio" : s.method === "manual" ? "manual" : "";

        return `
          <tr class="${rowClass}" data-student-id="${escapeHtml(s.id)}">
            <td>${idx + 1}</td>
            <td class="mono-cell">${escapeHtml(s.id)}</td>
            <td><strong>${escapeHtml(s.name)}</strong></td>
            <td>
              <button
                type="button"
                class="attendance-toggle ${isPresent ? "present" : "absent"}"
                data-action="toggle"
                data-id="${escapeHtml(s.id)}"
                title="کلیک برای تغییر وضعیت دستی"
              >
                ${isPresent ? "حاضر ✓" : "غایب"}
              </button>
            </td>
            <td class="mono-cell">${s.time ? escapeHtml(s.time) : "—"}</td>
            <td><span class="method-badge ${methodClass}">${methodLabel}</span></td>
            <td>
              <div class="row-actions">
                <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(s.id)}">ویرایش</button>
                <button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger)" data-action="delete" data-id="${escapeHtml(s.id)}">حذف</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  if (flashedStudentId) {
    setTimeout(() => {
      flashedStudentId = "";
    }, 1500);
  }

  updateStats();
  renderQuickPickChips();
}

function markStudentPresent(studentId, method = "audio") {
  const cleanId = normalizeDigits(studentId).trim();
  const student = state.students.find((s) => s.id === cleanId);
  if (!student) {
    return { ok: false, reason: "not_found" };
  }
  if (student.status === "present") {
    return { ok: false, reason: "duplicate", student };
  }

  student.status = "present";
  student.time = formatNowTime();
  student.method = method;
  flashedStudentId = student.id;
  saveState();
  renderRoster();
  return { ok: true, student };
}

function toggleStudentManual(studentId) {
  const student = state.students.find((s) => s.id === studentId);
  if (!student) return;
  if (student.status === "present") {
    student.status = "absent";
    student.time = "";
    student.method = "";
    addLog(`وضعیت «${student.name}» به غایب تغییر کرد.`, "info");
  } else {
    student.status = "present";
    student.time = formatNowTime();
    student.method = "manual";
    flashedStudentId = student.id;
    addLog(`حضور «${student.name}» (${student.id}) به‌صورت دستی ثبت شد.`, "warning");
  }
  saveState();
  renderRoster();
}

// -------------------- پردازش پیام صوتی دریافت‌شده --------------------
function setLastSignal(text, type = "empty") {
  el.lastSignalBox.className = `last-signal ${type}`;
  el.lastSignalText.textContent = text;
}

function handleDecodedPacket(rawText) {
  const cleaned = normalizeDigits(rawText).trim();
  if (!cleaned) return;

  // جلوگیری از ثبت دوباره اکوی همان موج در کمتر از ۲.۵ ثانیه
  const now = Date.now();
  if (cleaned === lastPacketText && now - lastPacketAt < 2500) {
    return;
  }
  lastPacketText = cleaned;
  lastPacketAt = now;

  // فرمت جدید: STUDENT_ID:SESSION_CODE:DEVICE_TAG (همچنان سازگار با STUDENT_ID:SESSION_CODE)
  const parts = cleaned.split(":");
  const studentId = (parts[0] || "").trim();
  const receivedCode = (parts[1] || "").trim();
  const deviceTag = (parts[2] || "").trim().toLowerCase();

  if (!studentId) {
    setLastSignal(`پیام نامعتبر دریافت شد: ${cleaned}`, "error");
    addLog(`داده صوتی نامعتبر: «${cleaned}»`, "error");
    return;
  }

  if (state.requireCode) {
    if (!receivedCode || receivedCode !== state.sessionCode) {
      setLastSignal(
        `رد شد (کد جلسه نامعتبر): دریافت «${cleaned}» — کد فعال: ${state.sessionCode}`,
        "error"
      );
      addLog(`رد پیام «${cleaned}»: کد جلسه با «${state.sessionCode}» مطابقت ندارد.`, "error");
      showToast(`کد جلسه نامعتبر دریافت شد (${cleaned})`, "error");
      return;
    }
  }

  // بررسی ضد تقلب سمت استاد: جلوگیری از ثبت چند شماره دانشجویی با یک گوشی در همان جلسه
  if (state.deviceLock && deviceTag) {
    if (!state.usedDevices || typeof state.usedDevices !== "object") {
      state.usedDevices = {};
    }
    const boundStudentId = state.usedDevices[deviceTag];
    if (boundStudentId && boundStudentId !== studentId) {
      const prevStudent = state.students.find((s) => s.id === boundStudentId);
      const prevLabel = prevStudent ? `${prevStudent.name} (${boundStudentId})` : boundStudentId;
      setLastSignal(
        `رد شد (تکرار دستگاه): این گوشی قبلاً حضور «${prevLabel}» را در این جلسه ثبت کرده است.`,
        "error"
      );
      addLog(`رد تقلب/تکرار دستگاه [${deviceTag}]: تلاش برای ثبت «${studentId}» پس از «${prevLabel}».`, "error");
      showToast(`این گوشی قبلاً برای ${prevLabel} ثبت شده است`, "error");
      return;
    }
  }

  const result = markStudentPresent(studentId, "audio");
  if (result.ok) {
    if (deviceTag) {
      if (!state.usedDevices || typeof state.usedDevices !== "object") {
        state.usedDevices = {};
      }
      state.usedDevices[deviceTag] = result.student.id;
      saveState();
    }
    const msg = `${studentId}:${receivedCode || state.sessionCode} — ${result.student.name} حاضر شد ✓`;
    setLastSignal(msg, "success");
    addLog(`ثبت صوتی موفق: ${result.student.name} (${result.student.id})${deviceTag ? ` • دستگاه ${deviceTag}` : ""}`, "success");
    showToast(`${result.student.name} حاضر شد ✓`, "success");
  } else if (result.reason === "duplicate") {
    const msg = `${studentId} — ${result.student.name} قبلاً ثبت شده است.`;
    setLastSignal(msg, "warning");
    addLog(`درخواست تکراری نادیده گرفته شد: ${result.student.name} (${result.student.id})`, "warning");
    showToast(`${result.student.name} قبلاً حاضر شده است`, "warning");
  } else {
    setLastSignal(`${studentId} — شماره دانشجویی در لیست کلاس نیست.`, "error");
    addLog(`شماره ناشناخته دریافت شد: ${studentId}`, "error");
    showToast(`شماره ${studentId} در لیست کلاس وجود ندارد`, "error");
  }
}

// -------------------- میکروفون و رمزگشایی (Professor RX) --------------------
function drawIdleSpectrum() {
  const canvas = el.spectrumCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const isDark = state.theme === "dark";
  ctx.fillStyle = isDark ? "#111b2e" : "#eef3f9";
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = isDark ? "rgba(148,163,184,0.22)" : "rgba(100,116,139,0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, h / 2);
  ctx.lineTo(w - 16, h / 2);
  ctx.stroke();

  ctx.fillStyle = isDark ? "#93a4bd" : "#64748b";
  ctx.font = "13px Tahoma, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("برای مشاهده طیف زنده و دریافت حضور، میکروفون کلاس را روشن کنید", w / 2, h / 2 - 12);
}

function renderSpectrumFrame() {
  if (!isListening || !rxAnalyser) return;
  const canvas = el.spectrumCanvas;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;

  const bufferLength = rxAnalyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  rxAnalyser.getByteFrequencyData(dataArray);

  const isDark = state.theme === "dark";
  ctx.fillStyle = isDark ? "#0f1829" : "#eef3f9";
  ctx.fillRect(0, 0, w, h);

  const bars = 64;
  const step = Math.max(1, Math.floor(bufferLength / bars));
  const barWidth = (w - 24) / bars;
  let sum = 0;

  for (let i = 0; i < bars; i++) {
    const val = dataArray[i * step] || 0;
    sum += val;
    const barH = Math.max(4, (val / 255) * (h - 20));
    const x = 12 + i * barWidth;
    const y = h - 10 - barH;

    // هایلایت فرکانس بالا هنگام انتخاب حالت فراصوت
    const isHighBand = i >= Math.floor(bars * 0.65);
    if (state.profProto === "ultrasound" && isHighBand) {
      ctx.fillStyle = val > 90 ? "#10b981" : "#8b5cf6";
    } else {
      ctx.fillStyle = val > 140 ? "#0f9d58" : "#2563eb";
    }
    ctx.fillRect(x, y, Math.max(2, barWidth - 3), barH);
  }

  const avgPct = Math.min(100, Math.round((sum / bars / 255) * 180));
  el.micLevelText.textContent = `سطح ورودی: ${avgPct}%`;

  rxAnimFrame = requestAnimationFrame(renderSpectrumFrame);
}

function setMicUiState(mode, labelText) {
  el.micStatusBadge.className = `status-pill status-${mode}`;
  el.micStatusBadge.textContent = labelText;
  el.toggleMicBtn.classList.toggle("listening", mode === "listening");
  el.toggleMicLabel.textContent =
    mode === "listening" ? "توقف میکروفون کلاس" : "روشن کردن میکروفون کلاس";
}

async function startListening() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setMicUiState("error", "پشتیبانی نمی‌شود");
    showToast("مرورگر در این آدرس اجازه دسترسی به میکروفون را نمی‌دهد.", "error");
    addLog("عدم پشتیبانی getUserMedia (نیاز به localhost یا HTTPS).", "error");
    return;
  }

  try {
    setMicUiState("idle", "در حال راه‌اندازی...");
    el.toggleMicBtn.disabled = true;

    const ggwave = await ensureGgwaveModule();
    rxGgModule = ggwave;

    // غیرفعال‌سازی فیلترهای صوتی مرورگر برای حفظ دقت فرکانس‌های ggwave و فراصوت
    rxStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        autoGainControl: false,
        noiseSuppression: false
      }
    });

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    rxAudioCtx = new AudioCtx({ sampleRate: 48000 });
    if (rxAudioCtx.state === "suspended") {
      await rxAudioCtx.resume();
    }

    const params = ggwave.getDefaultParameters();
    params.sampleRateInp = rxAudioCtx.sampleRate;
    params.sampleRateOut = rxAudioCtx.sampleRate;
    params.sampleFormatInp = ggwave.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
    params.sampleFormatOut = ggwave.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
    rxGgInstance = ggwave.init(params);

    rxSource = rxAudioCtx.createMediaStreamSource(rxStream);
    rxAnalyser = rxAudioCtx.createAnalyser();
    rxAnalyser.fftSize = 256;

    // استفاده از ScriptProcessorNode برای سازگاری ساده با تمام مرورگرها در دمو استاتیک
    rxProcessor = rxAudioCtx.createScriptProcessor(1024, 1, 1);
    rxZeroGain = rxAudioCtx.createGain();
    rxZeroGain.gain.value = 0;

    const decoder = new TextDecoder("utf-8");
    rxProcessor.onaudioprocess = (e) => {
      if (!isListening || rxGgInstance === null) return;
      const input = e.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input);
      const bytes = new Int8Array(copy.buffer);
      const decoded = rxGgModule.decode(rxGgInstance, bytes);
      if (decoded && decoded.length > 0) {
        const text = decoder.decode(decoded);
        handleDecodedPacket(text);
      }
    };

    rxSource.connect(rxAnalyser);
    rxSource.connect(rxProcessor);
    rxProcessor.connect(rxZeroGain);
    rxZeroGain.connect(rxAudioCtx.destination);

    isListening = true;
    setMicUiState("listening", "در حال شنیدن...");
    addLog(`میکروفون کلاس روشن شد (${rxAudioCtx.sampleRate} Hz).`, "info");
    renderSpectrumFrame();
  } catch (err) {
    stopListening(false);
    setMicUiState("error", "خطای میکروفون");
    const msg = err && err.name === "NotAllowedError"
      ? "دسترسی به میکروفون رد شد. لطفاً در تنظیمات مرورگر اجازه دهید."
      : `خطا در روشن کردن میکروفون: ${err.message || err}`;
    showToast(msg, "error");
    addLog(msg, "error");
  } finally {
    el.toggleMicBtn.disabled = false;
  }
}

function stopListening(logStop = true) {
  isListening = false;
  if (rxAnimFrame) {
    cancelAnimationFrame(rxAnimFrame);
    rxAnimFrame = null;
  }
  if (rxProcessor) {
    rxProcessor.onaudioprocess = null;
    try { rxProcessor.disconnect(); } catch {}
    rxProcessor = null;
  }
  if (rxZeroGain) {
    try { rxZeroGain.disconnect(); } catch {}
    rxZeroGain = null;
  }
  if (rxAnalyser) {
    try { rxAnalyser.disconnect(); } catch {}
    rxAnalyser = null;
  }
  if (rxSource) {
    try { rxSource.disconnect(); } catch {}
    rxSource = null;
  }
  if (rxStream) {
    rxStream.getTracks().forEach((t) => t.stop());
    rxStream = null;
  }
  if (rxGgInstance !== null && rxGgModule) {
    try { rxGgModule.free(rxGgInstance); } catch {}
    rxGgInstance = null;
  }
  if (rxAudioCtx) {
    rxAudioCtx.close().catch(() => {});
    rxAudioCtx = null;
  }
  el.micLevelText.textContent = "سطح ورودی: خاموش";
  setMicUiState("idle", "خاموش");
  drawIdleSpectrum();
  if (logStop) {
    addLog("میکروفون کلاس متوقف شد.", "info");
  }
}

// -------------------- فرستنده صوتی دانشجو (Student TX) --------------------
function renderQuickPickChips() {
  if (!el.quickPickChips) return;
  const sample = state.students.slice(0, 5);
  el.quickPickChips.innerHTML = sample
    .map(
      (s) =>
        `<button type="button" class="chip-btn" data-quick-id="${escapeHtml(s.id)}">${escapeHtml(s.id)} • ${escapeHtml(s.name)}</button>`
    )
    .join("");
}

function setStudentStatus(text, type = "info") {
  el.studentStatusBox.className = `student-status ${type}`;
  el.studentStatusBox.textContent = text;
}

function isDeviceLockActive() {
  return state.deviceLock && !urlDemoFlag;
}

function updateStudentLockBanner() {
  const code = normalizeDigits(el.studentCodeInput.value).trim();
  const lockActive = isDeviceLockActive();
  const lock = lockActive ? getTxLock(code) : null;

  // دکمه بازنشانی قفل فقط در حالت تست صریح (?demo=1) نمایش داده می‌شود
  if (el.resetDeviceLockBtn) {
    el.resetDeviceLockBtn.classList.toggle("hidden", !urlDemoFlag);
  }

  if (lock) {
    const label = code ? `جلسه ${code}` : "این جلسه";
    el.studentLockText.textContent = `شماره ${lock.studentId} برای ${label} در ساعت ${lock.sentAt || "ثبت‌شده"} با این گوشی ارسال شده است و امکان ارسال شماره جدید وجود ندارد.`;
    el.studentLockBanner.classList.remove("hidden");

    // قفل کردن کامل فرم و دکمه ارسال در این جلسه
    el.studentIdInput.disabled = true;
    el.studentCodeInput.disabled = true;
    el.transmitBtn.disabled = true;
    el.transmitBtnLabel.textContent = "حضور این گوشی قبلاً ثبت شده است";
    if (el.quickPickChips && el.quickPickChips.parentElement) {
      el.quickPickChips.parentElement.classList.add("hidden");
    }
  } else {
    el.studentLockBanner.classList.add("hidden");
    el.studentIdInput.disabled = false;
    el.studentCodeInput.disabled = false;
    if (!isTransmitting) {
      el.transmitBtn.disabled = false;
      el.transmitBtnLabel.textContent = "پخش موج صوتی و ثبت حضور";
    }
    if (el.quickPickChips && el.quickPickChips.parentElement) {
      el.quickPickChips.parentElement.classList.remove("hidden");
    }
  }
}

async function ensureTxAudioAndGgwave() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!txAudioCtx || txAudioCtx.state === "closed") {
    txAudioCtx = new AudioCtx({ sampleRate: 48000 });
  }
  if (txAudioCtx.state === "suspended") {
    await txAudioCtx.resume();
  }

  const ggwave = await ensureGgwaveModule();
  txGgModule = ggwave;

  if (txGgInstance === null || txGgSampleRate !== txAudioCtx.sampleRate) {
    if (txGgInstance !== null) {
      try { ggwave.free(txGgInstance); } catch {}
    }
    const params = ggwave.getDefaultParameters();
    params.sampleRateInp = txAudioCtx.sampleRate;
    params.sampleRateOut = txAudioCtx.sampleRate;
    params.sampleFormatInp = ggwave.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
    params.sampleFormatOut = ggwave.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
    txGgInstance = ggwave.init(params);
    txGgSampleRate = txAudioCtx.sampleRate;
  }
}

async function transmitAttendance(e) {
  e.preventDefault();
  if (isTransmitting) return;

  const studentId = normalizeDigits(el.studentIdInput.value).trim();
  const sessionCode = normalizeDigits(el.studentCodeInput.value).trim();

  if (!studentId) {
    setStudentStatus("لطفاً شماره دانشجویی را وارد کنید.", "error");
    el.studentIdInput.focus();
    return;
  }
  if (studentId.includes(":") || studentId.length > 16) {
    setStudentStatus("شماره دانشجویی نامعتبر است.", "error");
    return;
  }

  if (isDeviceLockActive()) {
    const existingLock = getTxLock(sessionCode);
    if (existingLock) {
      setStudentStatus(
        `هر گوشی در هر جلسه فقط یک بار می‌تواند حضور بزند. این گوشی قبلاً شماره ${existingLock.studentId} را ثبت کرده است.`,
        "error"
      );
      updateStudentLockBanner();
      return;
    }
  }

  const deviceTag = getOrCreateDeviceTag();
  const payload = `${studentId}:${sessionCode}:${deviceTag}`;
  const displayPayload = sessionCode ? `${studentId}:${sessionCode}` : studentId;
  const protoMeta = PROTOCOL_MAP[studentProto];
  const volumeGain = Math.max(0.15, Math.min(1, Number(el.txVolume.value) / 100));

  try {
    isTransmitting = true;
    el.transmitBtn.disabled = true;
    el.transmitBtn.classList.add("transmitting");
    el.transmitBtnLabel.textContent = "در حال پخش موج صوتی...";
    setStudentStatus(`در حال ارسال صوتی «${displayPayload}» با حالت ${protoMeta.label}...`, "info");

    await ensureTxAudioAndGgwave();
    const protoId = txGgModule.ProtocolId[protoMeta.key];
    const waveformBytes = txGgModule.encode(txGgInstance, payload, protoId, 10);

    // ggwave خروجی را به‌صورت Int8Array از بایت‌های Float32 برمی‌گرداند
    const floatSamples = new Float32Array(
      waveformBytes.buffer,
      waveformBytes.byteOffset,
      Math.floor(waveformBytes.byteLength / 4)
    );

    const buffer = txAudioCtx.createBuffer(1, floatSamples.length, txAudioCtx.sampleRate);
    buffer.getChannelData(0).set(floatSamples);

    const source = txAudioCtx.createBufferSource();
    source.buffer = buffer;

    const gainNode = txAudioCtx.createGain();
    gainNode.gain.value = volumeGain;

    source.connect(gainNode);
    gainNode.connect(txAudioCtx.destination);

    await new Promise((resolve) => {
      source.onended = resolve;
      source.start(0);
    });

    if (isDeviceLockActive()) {
      setTxLock(sessionCode, studentId);
    }

    setStudentStatus(
      `موج صوتی «${displayPayload}» با موفقیت پخش شد! اگر لپ‌تاپ استاد صدای شما را شنیده باشد، نامتان سبز شده است.`,
      "success"
    );
    showToast(`پخش صوتی ${displayPayload} انجام شد`, "success");
  } catch (err) {
    setStudentStatus(`خطا در پخش موج صوتی: ${err.message || err}`, "error");
    showToast("خطا در پخش صدا", "error");
  } finally {
    isTransmitting = false;
    el.transmitBtn.classList.remove("transmitting");
    updateStudentLockBanner();
  }
}

// -------------------- مدیریت لیست دانشجویان و CSV --------------------
function openStudentModal(student = null) {
  if (student) {
    el.studentModalTitle.textContent = "ویرایش دانشجو";
    el.editOriginalId.value = student.id;
    el.modalStudentId.value = student.id;
    el.modalStudentName.value = student.name;
  } else {
    el.studentModalTitle.textContent = "افزودن دانشجو جدید";
    el.editOriginalId.value = "";
    el.modalStudentId.value = "";
    el.modalStudentName.value = "";
  }
  el.studentModal.classList.remove("hidden");
  setTimeout(() => el.modalStudentId.focus(), 40);
}

function closeStudentModal() {
  el.studentModal.classList.add("hidden");
}

function handleSaveStudentForm(e) {
  e.preventDefault();
  const originalId = el.editOriginalId.value.trim();
  const newId = normalizeDigits(el.modalStudentId.value).trim();
  const newName = el.modalStudentName.value.trim();

  if (!newId || !newName) {
    showToast("شماره دانشجویی و نام الزامی است.", "error");
    return;
  }
  if (newId.includes(":")) {
    showToast("شماره دانشجویی نباید شامل علامت دو نقطه (:) باشد.", "error");
    return;
  }

  const duplicate = state.students.find((s) => s.id === newId && s.id !== originalId);
  if (duplicate) {
    showToast("این شماره دانشجویی قبلاً در لیست ثبت شده است.", "error");
    return;
  }

  if (originalId) {
    const target = state.students.find((s) => s.id === originalId);
    if (target) {
      target.id = newId;
      target.name = newName;
      addLog(`اطلاعات دانشجو «${newName}» (${newId}) ویرایش شد.`, "info");
      showToast("اطلاعات دانشجو به‌روزرسانی شد", "success");
    }
  } else {
    state.students.push({ id: newId, name: newName, status: "absent", time: "", method: "" });
    addLog(`دانشجو «${newName}» (${newId}) به لیست اضافه شد.`, "success");
    showToast("دانشجو به لیست اضافه شد", "success");
  }

  saveState();
  renderRoster();
  closeStudentModal();
}

function exportCsv() {
  const header = ["ردیف", "شماره دانشجویی", "نام و نام خانوادگی", "وضعیت", "زمان ثبت", "روش ثبت", "کد جلسه"];
  const rows = state.students.map((s, idx) => [
    idx + 1,
    s.id,
    s.name,
    s.status === "present" ? "حاضر" : "غایب",
    s.time || "",
    s.method === "audio" ? "صوتی (ggwave)" : s.method === "manual" ? "دستی" : "",
    state.sessionCode
  ]);

  const escapeCsvCell = (val) => {
    const str = String(val ?? "");
    if (str.includes(",") || str.includes("\"") || str.includes("\n")) {
      return `"${str.replace(/"/g, "\"\"")}"`;
    }
    return str;
  };

  // افزودن UTF-8 BOM برای نمایش صحیح حروف فارسی در Microsoft Excel
  const csvContent = "\uFEFF" + [header, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `attendance_session_${state.sessionCode}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  addLog(`گزارش اکسل (CSV) جلسه ${state.sessionCode} دانلود شد.`, "info");
  showToast("فایل CSV سازگار با اکسل دانلود شد", "success");
}

function parseCsvLine(line, delimiter) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\"") {
      if (inQuotes && line[i + 1] === "\"") {
        current += "\"";
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function handleCsvImport(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const raw = String(reader.result || "").replace(/^\uFEFF/, "");
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      showToast("فایل CSV خالی است.", "error");
      return;
    }

    const delimiter = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
    let added = 0;
    let updated = 0;

    lines.forEach((line, index) => {
      const cols = parseCsvLine(line, delimiter);
      if (cols.length < 2) return;

      // اگر ستون اول «ردیف» باشد و ۳ ستون یا بیشتر داشته باشیم، شماره دانشجویی در ستون دوم است
      let idIdx = 0;
      let nameIdx = 1;
      if (cols.length >= 3 && (cols[0].includes("ردیف") || (/^\d{1,3}$/.test(normalizeDigits(cols[0])) && normalizeDigits(cols[1]).length >= 4))) {
        idIdx = 1;
        nameIdx = 2;
      }

      const id = normalizeDigits(cols[idIdx]).trim();
      const name = cols[nameIdx].trim();

      // رد کردن سطر هدر
      if (index === 0 && (id.toLowerCase() === "id" || id.includes("شماره") || name.includes("نام"))) {
        return;
      }
      if (!id || !name || id.includes(":")) return;

      const existing = state.students.find((s) => s.id === id);
      if (existing) {
        existing.name = name;
        updated++;
      } else {
        state.students.push({ id, name, status: "absent", time: "", method: "" });
        added++;
      }
    });

    if (added === 0 && updated === 0) {
      showToast("هیچ ردیف معتبری (شماره دانشجویی, نام) در فایل پیدا نشد.", "warning");
      return;
    }

    saveState();
    renderRoster();
    const summary = `درون‌ریزی CSV انجام شد: ${added} دانشجوی جدید، ${updated} به‌روزرسانی.`;
    addLog(summary, "success");
    showToast(summary, "success");
  };
  reader.readAsText(file, "UTF-8");
}

// -------------------- اتصال رویدادها --------------------
function bindEvents() {
  el.tabProfessor.addEventListener("click", () => switchTab("professor"));
  el.tabStudent.addEventListener("click", () => switchTab("student"));
  el.themeToggle.addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  });

  // میکروفون استاد
  el.toggleMicBtn.addEventListener("click", () => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  });

  document.querySelectorAll("[data-prof-proto]").forEach((btn) => {
    btn.addEventListener("click", () => setProfessorProto(btn.dataset.profProto));
  });

  document.querySelectorAll("[data-stu-proto]").forEach((btn) => {
    btn.addEventListener("click", () => setStudentProto(btn.dataset.stuProto));
  });

  // جلسه و QR
  el.regenCodeBtn.addEventListener("click", () => {
    state.sessionCode = generateSessionCode();
    state.usedDevices = {};
    saveState();
    renderQrCode();
    el.studentCodeInput.value = state.sessionCode;
    updateStudentLockBanner();
    addLog(`کد جلسه جدید تولید شد و قفل دستگاه‌های جلسه قبل پاک شد: ${state.sessionCode}`, "info");
    showToast(`کد جلسه جدید: ${state.sessionCode}`, "info");
  });

  el.copyStudentLinkBtn.addEventListener("click", async () => {
    const link = buildStudentUrl();
    try {
      await navigator.clipboard.writeText(link);
      showToast("لینک پنل دانشجو کپی شد", "success");
    } catch {
      showToast(`لینک: ${link}`, "info");
    }
  });

  el.openStudentTabBtn.addEventListener("click", () => {
    el.studentCodeInput.value = state.sessionCode;
    setStudentProto(state.profProto);
    switchTab("student");
  });

  el.qrBaseUrlInput.addEventListener("input", () => {
    state.qrBaseUrl = el.qrBaseUrlInput.value.trim();
    saveState();
    renderQrCode();
  });

  el.resetQrUrlBtn.addEventListener("click", () => {
    state.qrBaseUrl = "";
    el.qrBaseUrlInput.value = "";
    saveState();
    renderQrCode();
    showToast("آدرس QR به مقدار پیش‌فرض برگشت", "info");
  });

  // جستجو و فیلتر جدول
  el.searchInput.addEventListener("input", () => {
    searchQuery = el.searchInput.value;
    renderRoster();
  });

  document.querySelectorAll(".filter-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      activeFilter = pill.dataset.filter;
      document.querySelectorAll(".filter-pill").forEach((p) => p.classList.toggle("active", p === pill));
      renderRoster();
    });
  });

  // عملیات جدول
  el.rosterTbody.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const student = state.students.find((s) => s.id === id);
    if (!student) return;

    if (action === "toggle") {
      toggleStudentManual(id);
    } else if (action === "edit") {
      openStudentModal(student);
    } else if (action === "delete") {
      openConfirm("حذف دانشجو", `آیا از حذف «${student.name}» (${student.id}) مطمئن هستید؟`, () => {
        state.students = state.students.filter((s) => s.id !== id);
        saveState();
        renderRoster();
        addLog(`دانشجو «${student.name}» حذف شد.`, "warning");
        showToast("دانشجو حذف شد", "info");
      });
    }
  });

  // دکمه‌های مدیریت لیست
  el.addStudentBtn.addEventListener("click", () => openStudentModal(null));
  el.closeStudentModal.addEventListener("click", closeStudentModal);
  el.cancelStudentModal.addEventListener("click", closeStudentModal);
  el.studentModal.addEventListener("click", (e) => {
    if (e.target === el.studentModal) closeStudentModal();
  });
  el.rosterStudentForm.addEventListener("submit", handleSaveStudentForm);

  el.importCsvBtn.addEventListener("click", () => el.csvFileInput.click());
  el.csvFileInput.addEventListener("change", () => {
    const file = el.csvFileInput.files[0];
    handleCsvImport(file);
    el.csvFileInput.value = "";
  });

  el.exportCsvBtn.addEventListener("click", exportCsv);

  el.resetAttendanceBtn.addEventListener("click", () => {
    openConfirm(
      "ریست وضعیت حضور و غیاب",
      "وضعیت همه دانشجویان به «غایب» تغییر می‌کند و زمان ثبت‌ها پاک می‌شود. ادامه می‌دهید؟",
      () => {
        state.students.forEach((s) => {
          s.status = "absent";
          s.time = "";
          s.method = "";
        });
        state.usedDevices = {};
        saveState();
        renderRoster();
        setLastSignal("هنوز پیامی دریافت نشده است.", "empty");
        addLog("وضعیت حضور همه دانشجویان و لیست دستگاه‌های ثبت‌شده ریست شد.", "warning");
        showToast("وضعیت حضور همه دانشجویان ریست شد", "info");
      }
    );
  });

  // مودال تایید
  el.confirmCancelBtn.addEventListener("click", closeConfirm);
  el.confirmModal.addEventListener("click", (e) => {
    if (e.target === el.confirmModal) closeConfirm();
  });
  el.confirmOkBtn.addEventListener("click", () => {
    const cb = confirmCallback;
    closeConfirm();
    if (typeof cb === "function") cb();
  });

  // تنظیمات
  el.settingDeviceLock.addEventListener("change", () => {
    state.deviceLock = el.settingDeviceLock.checked;
    saveState();
    renderQrCode();
    updateStudentLockBanner();
    addLog(
      state.deviceLock ? "قفل دستگاه دانشجو فعال شد." : "قفل دستگاه غیرفعال شد (حالت تست).",
      "info"
    );
  });

  el.settingRequireCode.addEventListener("change", () => {
    state.requireCode = el.settingRequireCode.checked;
    saveState();
    addLog(
      state.requireCode ? "الزام تطابق کد جلسه فعال شد." : "الزام تطابق کد جلسه موقتاً غیرفعال شد.",
      "info"
    );
  });

  el.clearLogBtn.addEventListener("click", () => {
    el.eventLogList.innerHTML = "";
    addLog("گزارش رویدادها پاک شد.", "info");
  });

  // پنل دانشجو
  el.txVolume.addEventListener("input", () => {
    el.txVolumeLabel.textContent = `${el.txVolume.value}%`;
  });

  el.studentCodeInput.addEventListener("input", updateStudentLockBanner);

  el.quickPickChips.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quick-id]");
    if (!btn) return;
    el.studentIdInput.value = btn.dataset.quickId;
    if (!el.studentCodeInput.value.trim()) {
      el.studentCodeInput.value = state.sessionCode;
    }
    updateStudentLockBanner();
  });

  el.resetDeviceLockBtn.addEventListener("click", () => {
    const code = normalizeDigits(el.studentCodeInput.value).trim();
    if (code) clearTxLock(code);
    updateStudentLockBanner();
    setStudentStatus("قفل دستگاه برای این جلسه بازنشانی شد.", "info");
    showToast("قفل تست بازنشانی شد", "info");
  });

  el.studentForm.addEventListener("submit", transmitAttendance);

  // پاکسازی منابع هنگام بستن صفحه
  window.addEventListener("beforeunload", () => {
    stopListening(false);
    if (txGgInstance !== null && txGgModule) {
      try { txGgModule.free(txGgInstance); } catch {}
    }
  });
}

// -------------------- شروع برنامه --------------------
function init() {
  applyTheme(state.theme);
  detectEnvironmentNotice();

  el.settingDeviceLock.checked = Boolean(state.deviceLock);
  el.settingRequireCode.checked = Boolean(state.requireCode);
  el.qrBaseUrlInput.value = state.qrBaseUrl || "";
  el.studentCodeInput.value = state.sessionCode;

  setProfessorProto(state.profProto);
  renderRoster();
  renderQrCode();
  drawIdleSpectrum();
  bindEvents();

  // بررسی پارامترهای لینک QR برای باز کردن خودکار پنل دانشجو
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get("mode");
  const codeParam = params.get("code");
  const protoParam = params.get("proto");
  urlDemoFlag = params.get("demo") === "1";

  if (codeParam) {
    el.studentCodeInput.value = normalizeDigits(codeParam).trim();
  }
  if (protoParam === "ultrasound" || protoParam === "audible") {
    setStudentProto(protoParam);
  }
  if (modeParam === "student") {
    switchTab("student");
  }
  updateStudentLockBanner();
}

init();
