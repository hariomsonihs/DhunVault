/* ===== INIT ===== */
AOS.init({ duration: 450, once: true, offset: 30 });

/* ===== ELEMENTS ===== */
const urlInput             = document.getElementById('urlInput');
const clearInputBtn        = document.getElementById('clearInputBtn');
const fetchBtn             = document.getElementById('fetchBtn');
const pasteBtn             = document.getElementById('pasteBtn');
const loader               = document.getElementById('loader');
const loaderText           = document.getElementById('loaderText');
const errorBox             = document.getElementById('errorBox');
const errorMsg             = document.getElementById('errorMsg');
const homeDiscover         = document.getElementById('homeDiscover');
const homeRecentWrap       = document.getElementById('homeRecentWrap');
const homeRecentList       = document.getElementById('homeRecentList');
const homeSeeHistoryBtn    = document.getElementById('homeSeeHistoryBtn');
const searchSection        = document.getElementById('searchSection');
const searchHeading        = document.getElementById('searchHeading');
const searchCountPill      = document.getElementById('searchCountPill');
const searchList           = document.getElementById('searchList');
const restoredSection      = document.getElementById('restoredSection');
const restoredList         = document.getElementById('restoredList');
const dismissRestoredBtn   = document.getElementById('dismissRestoredBtn');
const videoPreview         = document.getElementById('videoPreview');
const extrasSection        = document.getElementById('extrasSection');
const trimToggleBtn        = document.getElementById('trimToggleBtn');
const trimBody             = document.getElementById('trimBody');
const trimStatusBadge      = document.getElementById('trimStatusBadge');
const trimStartInput       = document.getElementById('trimStart');
const trimEndInput         = document.getElementById('trimEnd');
const subtitlesCard        = document.getElementById('subtitlesCard');
const subToggleBtn         = document.getElementById('subToggleBtn');
const subBody              = document.getElementById('subBody');
const subCountBadge        = document.getElementById('subCountBadge');
const subLangSelect        = document.getElementById('subLangSelect');
const downloadSrtBtn       = document.getElementById('downloadSrtBtn');
const embedSubCheck        = document.getElementById('embedSubCheck');
const formatsSection       = document.getElementById('formatsSection');
const audioGrid            = document.getElementById('audioGrid');
const videoGrid            = document.getElementById('videoGrid');
const playlistSection      = document.getElementById('playlistSection');
const playlistTitle        = document.getElementById('playlistTitle');
const playlistMeta         = document.getElementById('playlistMeta');
const singleVideoBtn       = document.getElementById('singleVideoBtn');
const queueQualities       = document.getElementById('queueQualities');
const selectAllCheck       = document.getElementById('selectAllCheck');
const selectedCountPill    = document.getElementById('selectedCountPill');
const startQueueBtn        = document.getElementById('startQueueBtn');
const startZipBtn          = document.getElementById('startZipBtn');
const zipProgressContainer = document.getElementById('zipProgressContainer');
const queueRunningControls = document.getElementById('queueRunningControls');
const queueOverallStatus   = document.getElementById('queueOverallStatus');
const pauseQueueBtn        = document.getElementById('pauseQueueBtn');
const cancelQueueBtn       = document.getElementById('cancelQueueBtn');
const playlistList         = document.getElementById('playlistList');
const loadMoreBtn          = document.getElementById('loadMoreBtn');
const hamburger            = document.getElementById('hamburger');
const sidebar              = document.getElementById('sidebar');
const overlay              = document.getElementById('overlay');
const closeBtn             = document.getElementById('closeBtn');
const themeBtn             = document.getElementById('themeBtn');
const themeSwitch          = document.getElementById('themeSwitch');
const themeIcon            = document.getElementById('themeIcon');
const themeLabel           = document.getElementById('themeLabel');
const clearHistory         = document.getElementById('clearHistory');
const historySearch        = document.getElementById('historySearch');
const serverUrlsList       = document.getElementById('serverUrlsList');
const cookiesStatusPill    = document.getElementById('cookiesStatusPill');
const cookiesTextarea      = document.getElementById('cookiesTextarea');
const cookiesFileInput     = document.getElementById('cookiesFileInput');
const saveCookiesBtn       = document.getElementById('saveCookiesBtn');
const clearCookiesBtn      = document.getElementById('clearCookiesBtn');
const notifBanner          = document.getElementById('notifBanner');
const enableNotifBtn       = document.getElementById('enableNotifBtn');
const offlineToast         = document.getElementById('offlineToast');
const miniDlBar            = document.getElementById('miniDlBar');
const miniDlTitle          = document.getElementById('miniDlTitle');
const miniDlSub            = document.getElementById('miniDlSub');
const miniDlToggle         = document.getElementById('miniDlToggle');

let currentVideoData = null;
let swRegistration = null;
let historyFilter = 'all';
const activeJobs = new Map();

const PLAYLIST_PRESETS = {
  audio: [
    { id: 'pl-mp3-320', label: 'MP3 320kbps', ext: 'mp3', bitrate: 320 },
    { id: 'pl-mp3-192', label: 'MP3 192kbps', ext: 'mp3', bitrate: 192 },
    { id: 'pl-mp3-128', label: 'MP3 128kbps', ext: 'mp3', bitrate: 128 },
    { id: 'pl-m4a',     label: 'M4A Original', ext: 'm4a' },
  ],
  video: [
    { id: 'pl-mp4-1080', label: '1080p Full HD', ext: 'mp4', maxHeight: 1080 },
    { id: 'pl-mp4-720',  label: '720p HD',       ext: 'mp4', maxHeight: 720 },
    { id: 'pl-mp4-480',  label: '480p SD',       ext: 'mp4', maxHeight: 480 },
    { id: 'pl-mp4-360',  label: '360p SD',       ext: 'mp4', maxHeight: 360 },
  ],
};

const playlistState = {
  url: '',
  title: 'YTGrab Playlist',
  items: [],
  hasMore: false,
  nextLimit: 100,
  qtype: 'audio',
  preset: PLAYLIST_PRESETS.audio[1],
  queueRunning: false,
  queuePaused: false,
  queueCancelled: false,
  activeItem: null,
};

/* ===== SIDEBAR ===== */
hamburger.addEventListener('click', () => {
  sidebar.classList.add('open');
  overlay.classList.add('active');
});
[overlay, closeBtn].forEach(el => el.addEventListener('click', closeSidebar));
function closeSidebar() {
  sidebar.classList.remove('open');
  overlay.classList.remove('active');
}

/* ===== NAVIGATION & SESSION STORAGE ===== */
const NAV_STATE_KEY = 'dhunvault_nav_v1';
const PLAYBACK_STATE_KEY = 'dhunvault_playback_v1';
let isRestoringAppSession = false;

function readStorageJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function saveNavState(patch) {
  if (isRestoringAppSession) return;
  try {
    const cur = readStorageJson(NAV_STATE_KEY) || {};
    localStorage.setItem(NAV_STATE_KEY, JSON.stringify({ ...cur, ...patch, ts: Date.now() }));
  } catch {}
}

function navigateTo(page) {
  if (!document.getElementById(`page-${page}`)) page = 'home';
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(`page-${page}`).classList.add('active');
  document.querySelectorAll('.nav-links li').forEach(li =>
    li.classList.toggle('active', li.dataset.page === page));
  document.querySelectorAll('.bnav-btn').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.page === page));
  if (page === 'history') renderHistory();
  if (page === 'about') loadSettings();
  saveNavState({ page });
  closeSidebar();
}
document.querySelectorAll('[data-page]').forEach(el =>
  el.addEventListener('click', () => navigateTo(el.dataset.page)));

/* ===== TABS ===== */
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

/* ===== THEME ===== */
applyTheme(localStorage.getItem('theme') || 'dark');
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const isDark = theme === 'dark';
  themeSwitch.checked = isDark;
  themeIcon.className = isDark ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
  themeLabel.textContent = isDark ? 'Dark Mode' : 'Light Mode';
  themeBtn.querySelector('i').className = isDark ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
  localStorage.setItem('theme', theme);
}
themeBtn.addEventListener('click', () => {
  applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
});
themeSwitch.addEventListener('change', () => applyTheme(themeSwitch.checked ? 'dark' : 'light'));

/* ===== NETWORK ONLINE/OFFLINE MONITOR (AUTO-RESUME) ===== */
function syncOfflineToast() {
  if (!offlineToast) return;
  offlineToast.classList.toggle('hidden', navigator.onLine);
}
syncOfflineToast();

window.addEventListener('offline', () => {
  syncOfflineToast();
  for (const jobCtrl of activeJobs.values()) jobCtrl.onNetworkOffline();
});

window.addEventListener('online', () => {
  syncOfflineToast();
  for (const jobCtrl of activeJobs.values()) jobCtrl.onNetworkOnline();
});

/* ===== NOTIFICATIONS ===== */
function updateNotifBanner() {
  if (!notifBanner) return;
  if ('Notification' in window && Notification.permission === 'default') {
    notifBanner.classList.remove('hidden');
  } else {
    notifBanner.classList.add('hidden');
  }
}
updateNotifBanner();

if (enableNotifBtn) {
  enableNotifBtn.addEventListener('click', async () => {
    if (!('Notification' in window)) return;
    try { await Notification.requestPermission(); } catch {}
    updateNotifBanner();
  });
}

async function ensureNotifPermission() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'default') {
    try {
      const perm = await Notification.requestPermission();
      updateNotifBanner();
      return perm === 'granted';
    } catch { return false; }
  }
  return false;
}

async function sendPhoneNotification(tag, title, body, silent = true) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = swRegistration || (navigator.serviceWorker ? await navigator.serviceWorker.ready : null);
    if (reg && reg.showNotification) {
      await reg.showNotification(title, {
        body, tag, icon: '/icons/icon-192.svg', badge: '/icons/icon-192.svg', silent, renotify: !silent,
      });
    } else {
      new Notification(title, { body, tag, icon: '/icons/icon-192.svg', silent });
    }
  } catch {}
}

/* ===== HOME DISCOVER DASHBOARD & QUICK ACTIONS ===== */
function syncClearBtn() {
  if (!clearInputBtn) return;
  clearInputBtn.classList.toggle('hidden', !urlInput.value.trim());
}
urlInput.addEventListener('input', syncClearBtn);

if (clearInputBtn) {
  clearInputBtn.addEventListener('click', () => {
    urlInput.value = '';
    syncClearBtn();
    showHomeDiscover();
    urlInput.focus();
  });
}

function showHomeDiscover() {
  hideAll();
  if (homeDiscover) homeDiscover.classList.remove('hidden');
  renderHomeRecent();
}

document.querySelectorAll('[data-back-home]').forEach(btn => {
  btn.addEventListener('click', () => showHomeDiscover());
});

document.querySelectorAll('.mood-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    const q = chip.dataset.query;
    if (!q) return;
    urlInput.value = q;
    syncClearBtn();
    handleInputSubmit();
  });
});

document.querySelectorAll('[data-cat-focus]').forEach(card => {
  card.addEventListener('click', () => {
    const type = card.dataset.catFocus;
    if (type === 'song') {
      urlInput.placeholder = 'Search any song name or paste YouTube music link...';
      urlInput.focus();
    } else if (type === 'video') {
      urlInput.placeholder = 'Paste YouTube video link or search 4K video...';
      urlInput.focus();
    } else if (type === 'playlist') {
      urlInput.placeholder = 'Paste YouTube playlist / Mix link (list=...)...';
      urlInput.focus();
    } else if (type === 'trim') {
      urlInput.placeholder = 'Search a song or paste link, then set Start–End trim...';
      urlInput.focus();
    }
    urlInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
});

if (homeSeeHistoryBtn) {
  homeSeeHistoryBtn.addEventListener('click', () => navigateTo('history'));
}

function renderHomeRecent() {
  if (!homeRecentWrap || !homeRecentList) return;
  const recent = getHistory().filter(item => item.url).slice(0, 4);
  if (!recent.length) {
    homeRecentWrap.classList.add('hidden');
    return;
  }
  homeRecentWrap.classList.remove('hidden');
  homeRecentList.innerHTML = '';
  for (const item of recent) {
    const card = document.createElement('div');
    card.className = 'recent-mini-card';
    card.innerHTML = `
      ${item.thumbnail
        ? `<img src="${escapeHtml(item.thumbnail)}" alt="" loading="lazy" />`
        : `<div style="width:56px;height:34px;border-radius:6px;background:var(--surface2);flex-shrink:0;"></div>`}
      <div class="recent-mini-info">
        <div class="recent-mini-title">${escapeHtml(item.title)}</div>
        <div class="recent-mini-meta">${escapeHtml(item.format)} • ${escapeHtml(item.date)}</div>
      </div>
      <span class="history-badge ${escapeHtml(item.ext)}">${escapeHtml(item.ext.toUpperCase())}</span>
    `;
    card.addEventListener('click', () => {
      urlInput.value = item.url;
      syncClearBtn();
      fetchVideo(item.url);
    });
    homeRecentList.appendChild(card);
  }
}

/* ===== PASTE & INPUT ===== */
pasteBtn.addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (text) {
      urlInput.value = text;
      syncClearBtn();
      if (isYouTubeInput(text)) handleInputSubmit();
    }
    urlInput.focus();
  } catch {
    urlInput.focus();
    showError('Clipboard access requires HTTPS or tap-and-paste into the input box.');
  }
});

urlInput.addEventListener('paste', () => {
  setTimeout(() => {
    syncClearBtn();
    if (isYouTubeInput(urlInput.value)) handleInputSubmit();
  }, 100);
});

fetchBtn.addEventListener('click', () => handleInputSubmit());
urlInput.addEventListener('keydown', e => { if (e.key === 'Enter') handleInputSubmit(); });

function isYouTubeInput(str) {
  const v = String(str || '').trim();
  return /^https?:\/\//i.test(v) && (v.includes('youtube.com') || v.includes('youtu.be'));
}

function handleInputSubmit(mode = '') {
  const val = urlInput.value.trim();
  if (!val) { showError('Please paste a YouTube URL or enter a song/video name.'); return; }
  if (isYouTubeInput(val)) {
    fetchVideo(val, mode);
  } else {
    searchYouTube(val);
  }
}

async function searchYouTube(query) {
  setLoading(true, 'Searching YouTube…');
  hideAll();
  if (homeDiscover) homeDiscover.classList.add('hidden');
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&limit=12`);
    const data = await res.json();
    if (!res.ok) { showError(data.error || 'Search failed.'); return; }
    renderSearchResults(data.query, data.results || []);
  } catch {
    showError('Network error. Make sure the server is running.');
  } finally {
    setLoading(false);
  }
}

function renderSearchResults(query, results) {
  searchHeading.textContent = `Results: "${query}"`;
  searchCountPill.textContent = `${results.length} found`;
  if (!results.length) {
    searchList.innerHTML = `<div class="empty-state"><i class="fa-solid fa-magnifying-glass"></i><p>No results found</p></div>`;
    searchSection.classList.remove('hidden');
    return;
  }

  searchList.innerHTML = '';
  for (const r of results) {
    const card = document.createElement('div');
    card.className = 'search-card';
    card.innerHTML = `
      <div class="search-thumb">
        <img src="${escapeHtml(r.thumbnail)}" alt="" loading="lazy" />
        <span class="search-dur">${escapeHtml(r.duration)}</span>
      </div>
      <div class="search-info">
        <div class="search-title">${escapeHtml(r.title)}</div>
        <div class="search-sub">${escapeHtml(r.author)}${r.views ? ' • ' + escapeHtml(r.views) + ' views' : ''}</div>
      </div>
      <button class="pl-action-btn" title="Select video" aria-label="Select video">
        <i class="fa-solid fa-arrow-right"></i>
      </button>
    `;
    card.addEventListener('click', () => {
      urlInput.value = r.url;
      syncClearBtn();
      fetchVideo(r.url);
    });
    searchList.appendChild(card);
  }
  searchSection.classList.remove('hidden');
}

async function fetchVideo(urlOverride = '', mode = '') {
  const url = (urlOverride || urlInput.value).trim();
  if (!url) { showError('Please paste a YouTube URL.'); return; }
  setLoading(true, 'Fetching video info…');
  hideAll();
  if (homeDiscover) homeDiscover.classList.add('hidden');
  try {
    const modeParam = mode ? `&mode=${encodeURIComponent(mode)}` : '';
    const res = await fetch(`/api/info?url=${encodeURIComponent(url)}${modeParam}`);
    const data = await res.json();
    if (!res.ok) { showError(data.error || 'Failed to fetch video.'); return; }

    if (data.isPlaylist) {
      renderPlaylist(data, url);
    } else {
      currentVideoData = { ...data, url };
      renderPreview(data);
      renderExtras(data);
      renderFormats(data.formats, url, data.title, data.durationSeconds || 0);
    }
  } catch {
    showError('Network error. Make sure the server is running.');
  } finally {
    setLoading(false);
  }
}

function setLoading(on, text = 'Fetching video info…') {
  loaderText.textContent = text;
  loader.classList.toggle('hidden', !on);
  fetchBtn.disabled = on;
  fetchBtn.innerHTML = on
    ? '<i class="fa-solid fa-spinner fa-spin"></i> Loading…'
    : '<i class="fa-solid fa-magnifying-glass"></i> Search / Fetch';
}
function hideAll() {
  errorBox.classList.add('hidden');
  searchSection.classList.add('hidden');
  videoPreview.classList.add('hidden');
  extrasSection.classList.add('hidden');
  formatsSection.classList.add('hidden');
  playlistSection.classList.add('hidden');
}
function showError(msg) {
  errorMsg.textContent = msg;
  errorBox.classList.remove('hidden');
}

/* ===== TRIMMER & SUBTITLES ===== */
trimToggleBtn.addEventListener('click', () => trimBody.classList.toggle('hidden'));
subToggleBtn.addEventListener('click', () => subBody.classList.toggle('hidden'));

function updateTrimBadge() {
  const s = trimStartInput.value.trim();
  const e = trimEndInput.value.trim();
  if (!s && !e) {
    trimStatusBadge.textContent = 'Full';
  } else {
    trimStatusBadge.textContent = `${s || '0:00'} → ${e || 'End'}`;
  }
}
trimStartInput.addEventListener('input', updateTrimBadge);
trimEndInput.addEventListener('input', updateTrimBadge);

document.querySelectorAll('[data-trim]').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('[data-trim]').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    const mode = chip.dataset.trim;
    if (mode === 'full' || mode === 'clear') {
      trimStartInput.value = '';
      trimEndInput.value = '';
    } else if (mode === '30') {
      trimStartInput.value = '0:00';
      trimEndInput.value = '0:30';
    } else if (mode === '60') {
      trimStartInput.value = '0:00';
      trimEndInput.value = '1:00';
    }
    updateTrimBadge();
  });
});

downloadSrtBtn.addEventListener('click', async () => {
  if (!currentVideoData?.url) return;
  const lang = subLangSelect.value || 'en';
  const dlUrl = `/api/subtitle?url=${encodeURIComponent(currentVideoData.url)}&lang=${encodeURIComponent(lang)}&title=${encodeURIComponent(currentVideoData.title)}`;
  downloadSrtBtn.disabled = true;
  downloadSrtBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
  try {
    const res = await fetch(dlUrl);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Could not download subtitles');
    }
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    triggerNativeDownload(blobUrl, `${currentVideoData.title}.${lang}.srt`);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  } catch (err) {
    showError(err.message);
  } finally {
    downloadSrtBtn.disabled = false;
    downloadSrtBtn.innerHTML = '<i class="fa-solid fa-file-lines"></i> .SRT';
  }
});

function renderExtras(data) {
  trimStartInput.value = '';
  trimEndInput.value = '';
  trimBody.classList.add('hidden');
  updateTrimBadge();

  const subs = Array.isArray(data.subtitles) ? data.subtitles : [];
  if (subs.length > 0) {
    subLangSelect.innerHTML = subs.map(s =>
      `<option value="${escapeHtml(s.lang)}">${escapeHtml(s.name)} (${escapeHtml(s.lang)})</option>`
    ).join('');
    subCountBadge.textContent = `${subs.length} langs`;
    embedSubCheck.checked = subs.some(s => !s.auto);
    subtitlesCard.classList.remove('hidden');
  } else {
    subtitlesCard.classList.add('hidden');
    embedSubCheck.checked = false;
  }
  subBody.classList.add('hidden');
  extrasSection.classList.remove('hidden');
}

/* ===== SINGLE VIDEO RENDER ===== */
function renderPreview(data) {
  document.getElementById('thumbnail').src = data.thumbnail || '';
  document.getElementById('videoTitle').textContent = data.title;
  document.getElementById('videoAuthor').textContent = data.author;
  document.getElementById('videoDuration').textContent = data.duration;
  document.getElementById('videoViews').textContent = data.views + ' views';
  videoPreview.classList.remove('hidden');
}

function renderFormats(formats, url, title, durationSeconds) {
  audioGrid.innerHTML = '';
  videoGrid.innerHTML = '';

  formats.filter(f => f.type === 'audio').forEach(fmt =>
    audioGrid.appendChild(makeCard(fmt, url, title, durationSeconds)));
  formats.filter(f => f.type === 'video').forEach(fmt =>
    videoGrid.appendChild(makeCard(fmt, url, title, durationSeconds)));

  document.querySelectorAll('.tab-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === 'audio'));
  document.querySelectorAll('.tab-panel').forEach(p =>
    p.classList.toggle('active', p.id === 'tab-audio'));

  formatsSection.classList.remove('hidden');
  AOS.refresh();
}

function makeCard(fmt, url, title, durationSeconds) {
  const card = document.createElement('div');
  card.className = 'format-card';
  card.setAttribute('data-aos', 'zoom-in');
  const isAudio = fmt.type === 'audio';
  card.innerHTML = `
    <div class="format-card-top">
      <div class="format-icon ${isAudio ? 'audio' : 'video'}">
        <i class="fa-solid fa-${isAudio ? 'music' : 'film'}"></i>
      </div>
      <div class="format-meta">
        <div class="format-label">${escapeHtml(fmt.label)}</div>
        <div class="format-quality">${escapeHtml(fmt.quality)}</div>
        ${fmt.approxSize ? `<div class="format-size">${escapeHtml(fmt.approxSize)}</div>` : ''}
      </div>
      <button class="format-dl-btn" id="btn-${fmt.id}">
        <i class="fa-solid fa-download"></i> Download
      </button>
    </div>
    ${progressDrawerHtml(fmt.id)}
  `;
  card.querySelector(`#btn-${fmt.id}`).addEventListener('click', () =>
    startSingleCardDownload(fmt, url, title, durationSeconds));
  return card;
}

function progressDrawerHtml(domId) {
  return `
    <div class="progress-wrap hidden" id="prog-${domId}">
      <div class="progress-track">
        <div class="progress-bar" id="bar-${domId}"></div>
      </div>
      <div class="progress-stats" id="stats-${domId}">
        <span id="pct-${domId}">0%</span>
        <span id="spd-${domId}"></span>
      </div>
      <div class="progress-text" id="txt-${domId}">Connecting…</div>
      <div class="dl-actions-row hidden" id="actions-${domId}">
        <button class="ctrl-btn pause" id="pause-${domId}">
          <i class="fa-solid fa-pause"></i> Pause
        </button>
        <button class="ctrl-btn cancel" id="cancel-${domId}">
          <i class="fa-solid fa-xmark"></i> Cancel
        </button>
      </div>
      <a class="save-link-btn hidden" id="save-${domId}" download>
        <i class="fa-solid fa-file-arrow-down"></i> Save File
      </a>
    </div>
  `;
}

function startSingleCardDownload(fmt, url, title, durationSeconds) {
  const btn = document.getElementById(`btn-${fmt.id}`);
  const subtitleLang = (fmt.ext === 'mp4' && embedSubCheck.checked && !subtitlesCard.classList.contains('hidden'))
    ? subLangSelect.value
    : null;

  runJobWithControls({
    domId: fmt.id,
    label: fmt.label,
    url,
    title,
    thumbnail: currentVideoData?.thumbnail || '',
    endpoint: '/api/prepare',
    payload: {
      url,
      format: fmt.ext,
      formatId: fmt.formatId,
      audioFormatId: fmt.audioFormatId,
      bitrate: fmt.bitrate,
      muxed: fmt.muxed,
      title,
      author: currentVideoData?.author || 'YouTube',
      album: currentVideoData?.album || '',
      year: currentVideoData?.year || '',
      thumbnail: currentVideoData?.thumbnail || '',
      durationSeconds,
      startTime: trimStartInput.value.trim(),
      endTime: trimEndInput.value.trim(),
      subtitleLang,
    },
    onBtnState: (html, disabled) => {
      btn.innerHTML = html;
      btn.disabled = disabled;
    },
    onResetDone: () => {
      btn.innerHTML = '<i class="fa-solid fa-download"></i> Download';
      btn.disabled = false;
    },
  });
}

/* ===== PLAYLIST QUEUE & BATCH ZIP ===== */
document.querySelectorAll('.qtype-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (playlistState.queueRunning) return;
    document.querySelectorAll('.qtype-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    playlistState.qtype = btn.dataset.qtype;
    playlistState.preset = playlistState.qtype === 'audio'
      ? PLAYLIST_PRESETS.audio[1]
      : PLAYLIST_PRESETS.video[1];
    renderQueueQualities();
  });
});

function renderQueueQualities() {
  const list = PLAYLIST_PRESETS[playlistState.qtype];
  queueQualities.innerHTML = list.map(q => `
    <button class="qchip ${q.id === playlistState.preset.id ? 'active' : ''}" data-qid="${q.id}">
      ${escapeHtml(q.label)}
    </button>
  `).join('');
  queueQualities.querySelectorAll('.qchip').forEach(chip => {
    chip.addEventListener('click', () => {
      if (playlistState.queueRunning) return;
      playlistState.preset = list.find(x => x.id === chip.dataset.qid) || list[0];
      renderQueueQualities();
    });
  });
}

singleVideoBtn.addEventListener('click', () => fetchVideo('', 'single'));

selectAllCheck.addEventListener('change', () => {
  const checked = selectAllCheck.checked;
  playlistState.items.forEach(item => { item.selected = checked; });
  playlistList.querySelectorAll('.pl-check').forEach(cb => { cb.checked = checked; });
  playlistList.querySelectorAll('.playlist-item').forEach(el => el.classList.toggle('selected', checked));
  updateSelectedCount();
});

function updateSelectedCount() {
  const sel = playlistState.items.filter(i => i.selected).length;
  const total = playlistState.items.length;
  selectedCountPill.textContent = `${sel} selected`;
  selectAllCheck.checked = sel === total && total > 0;
  selectAllCheck.indeterminate = sel > 0 && sel < total;
  startQueueBtn.disabled = sel === 0 || playlistState.queueRunning;
  startZipBtn.disabled = sel === 0 || playlistState.queueRunning;
  startQueueBtn.innerHTML = `<i class="fa-solid fa-download"></i> Queue (${sel})`;
  startZipBtn.innerHTML = `<i class="fa-solid fa-file-zipper"></i> Single ZIP (${sel})`;
}

function renderPlaylist(data, url) {
  playlistState.url = url;
  playlistState.title = data.title || 'YouTube Playlist';
  playlistState.hasMore = Boolean(data.hasMore);
  playlistState.nextLimit = data.nextLimit || 100;
  playlistState.queueRunning = false;
  playlistState.queuePaused = false;
  playlistState.queueCancelled = false;
  playlistState.activeItem = null;
  playlistState.items = (data.items || []).map(item => ({
    ...item,
    selected: true,
    state: 'idle',
    controller: null,
  }));

  playlistTitle.textContent = playlistState.title;
  const skippedNote = data.skippedCount ? ` (${data.skippedCount} private/deleted skipped)` : '';
  playlistMeta.textContent = `${playlistState.items.length} videos${skippedNote} • ${data.author || 'YouTube'}`;
  singleVideoBtn.classList.toggle('hidden', !data.hasVideoId);
  loadMoreBtn.classList.toggle('hidden', !playlistState.hasMore);
  loadMoreBtn.disabled = false;
  loadMoreBtn.innerHTML = '<i class="fa-solid fa-plus"></i> Load More Videos';
  queueRunningControls.classList.add('hidden');
  startQueueBtn.classList.remove('hidden');
  zipProgressContainer.innerHTML = progressDrawerHtml('plzip');

  renderQueueQualities();
  renderPlaylistItems();
  updateSelectedCount();

  playlistSection.classList.remove('hidden');
  AOS.refresh();
}

loadMoreBtn.addEventListener('click', async () => {
  if (!playlistState.url || !playlistState.hasMore) return;
  loadMoreBtn.disabled = true;
  loadMoreBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Loading more…';
  try {
    const res = await fetch(`/api/info?url=${encodeURIComponent(playlistState.url)}&limit=${playlistState.nextLimit}`);
    const data = await res.json();
    if (!res.ok || !data.isPlaylist) throw new Error(data.error || 'Could not load more');

    const existingIds = new Set(playlistState.items.map(i => i.id));
    const newItems = (data.items || [])
      .filter(i => !existingIds.has(i.id))
      .map(i => ({ ...i, selected: true, state: 'idle', controller: null }));

    playlistState.items.push(...newItems);
    playlistState.hasMore = Boolean(data.hasMore);
    playlistState.nextLimit = data.nextLimit || (playlistState.nextLimit + 50);

    const skippedNote = data.skippedCount ? ` (${data.skippedCount} private/deleted skipped)` : '';
    playlistMeta.textContent = `${playlistState.items.length} videos${skippedNote} • ${data.author || 'YouTube'}`;

    for (const item of newItems) {
      playlistList.appendChild(createPlaylistRow(item));
    }
    updateSelectedCount();
    loadMoreBtn.classList.toggle('hidden', !playlistState.hasMore);
  } catch {
    loadMoreBtn.innerHTML = '<i class="fa-solid fa-rotate-right"></i> Retry Load More';
  } finally {
    loadMoreBtn.disabled = false;
    if (playlistState.hasMore && !loadMoreBtn.innerHTML.includes('Retry')) {
      loadMoreBtn.innerHTML = '<i class="fa-solid fa-plus"></i> Load More Videos';
    }
  }
});

function createPlaylistRow(item) {
  const domId = `pl-${item.index}-${item.id}`;
  item.domId = domId;

  const row = document.createElement('div');
  row.className = `playlist-item ${item.selected ? 'selected' : ''}`;
  row.id = `row-${domId}`;
  row.innerHTML = `
    <div class="playlist-item-top">
      <input type="checkbox" class="pl-check" id="chk-${domId}" ${item.selected ? 'checked' : ''} />
      <div class="pl-thumb-wrap">
        <img src="${escapeHtml(item.thumbnail)}" alt="" loading="lazy" />
        <span class="pl-idx">${item.index}</span>
      </div>
      <div class="pl-info">
        <div class="pl-title">${escapeHtml(item.title)}</div>
        <div class="pl-sub">${escapeHtml(item.author)} • ${escapeHtml(item.duration)}</div>
      </div>
      <button class="pl-action-btn" id="btn-${domId}" title="Download this item" aria-label="Download item">
        <i class="fa-solid fa-download"></i>
      </button>
    </div>
    ${progressDrawerHtml(domId)}
  `;

  const chk = row.querySelector(`#chk-${domId}`);
  chk.addEventListener('change', () => {
    item.selected = chk.checked;
    row.classList.toggle('selected', item.selected);
    updateSelectedCount();
  });

  row.querySelector(`#btn-${domId}`).addEventListener('click', () => {
    downloadSinglePlaylistItem(item);
  });

  return row;
}

function renderPlaylistItems() {
  playlistList.innerHTML = '';
  for (const item of playlistState.items) {
    playlistList.appendChild(createPlaylistRow(item));
  }
}

function buildPlaylistPayload(item) {
  const p = playlistState.preset;
  return {
    url: item.url,
    format: p.ext,
    maxHeight: p.maxHeight || null,
    bitrate: p.bitrate || null,
    muxed: false,
    title: item.title,
    author: item.author,
    thumbnail: item.thumbnail,
    durationSeconds: item.durationSeconds || 0,
  };
}

function downloadSinglePlaylistItem(item, fromQueue = false) {
  if (item.state === 'active' || (!fromQueue && item.state === 'queued')) return;
  const btn = document.getElementById(`btn-${item.domId}`);
  const p = playlistState.preset;

  return runJobWithControls({
    domId: item.domId,
    label: p.label,
    url: item.url,
    title: item.title,
    thumbnail: item.thumbnail,
    endpoint: '/api/prepare',
    payload: buildPlaylistPayload(item),
    onControllerCreated: ctrl => {
      item.controller = ctrl;
      item.state = 'active';
    },
    onBtnState: (html, disabled) => {
      btn.innerHTML = html;
      btn.disabled = disabled;
    },
    onStatusChange: status => {
      item.state = status;
      btn.classList.toggle('done', status === 'ready');
      btn.classList.toggle('queued', false);
    },
    onResetDone: () => {
      btn.innerHTML = '<i class="fa-solid fa-check"></i>';
      btn.disabled = false;
      btn.classList.add('done');
    },
  });
}

startZipBtn.addEventListener('click', async () => {
  if (playlistState.queueRunning) return;
  const targets = playlistState.items.filter(i => i.selected);
  if (!targets.length) return;

  const p = playlistState.preset;
  startZipBtn.disabled = true;
  startQueueBtn.disabled = true;

  await runJobWithControls({
    domId: 'plzip',
    label: `ZIP (${targets.length} ${p.ext.toUpperCase()})`,
    url: playlistState.url,
    title: playlistState.title,
    thumbnail: targets[0]?.thumbnail || '',
    endpoint: '/api/playlist-zip',
    payload: {
      playlistTitle: playlistState.title,
      format: p.ext,
      bitrate: p.bitrate || null,
      maxHeight: p.maxHeight || null,
      items: targets.map(i => ({
        url: i.url,
        title: i.title,
        author: i.author,
        thumbnail: i.thumbnail,
        durationSeconds: i.durationSeconds || 0,
      })),
    },
    onBtnState: (html, disabled) => {
      startZipBtn.innerHTML = html + (disabled ? ' Building ZIP…' : ` Single ZIP (${targets.length})`);
      startZipBtn.disabled = disabled;
    },
    onResetDone: () => {
      updateSelectedCount();
    },
  });
  updateSelectedCount();
});

startQueueBtn.addEventListener('click', runPlaylistQueue);

async function runPlaylistQueue() {
  if (playlistState.queueRunning) return;
  const targets = playlistState.items.filter(i => i.selected && i.state !== 'ready');
  if (!targets.length) return;

  ensureNotifPermission();
  playlistState.queueRunning = true;
  playlistState.queuePaused = false;
  playlistState.queueCancelled = false;

  startQueueBtn.disabled = true;
  startZipBtn.disabled = true;
  queueRunningControls.classList.remove('hidden');
  pauseQueueBtn.className = 'ctrl-btn pause';
  pauseQueueBtn.innerHTML = '<i class="fa-solid fa-pause"></i> Pause Queue';
  pauseQueueBtn.disabled = false;

  for (const item of targets) {
    item.state = 'queued';
    const btn = document.getElementById(`btn-${item.domId}`);
    if (btn) {
      btn.classList.add('queued');
      btn.innerHTML = '<i class="fa-solid fa-clock"></i>';
      btn.disabled = true;
    }
  }

  let completed = 0;
  for (let i = 0; i < targets.length; i++) {
    if (playlistState.queueCancelled) break;

    while (playlistState.queuePaused && !playlistState.queueCancelled) {
      await sleep(300);
    }
    if (playlistState.queueCancelled) break;

    const item = targets[i];
    if (item.state === 'cancelled') continue;

    playlistState.activeItem = item;
    queueOverallStatus.textContent = `Queue: ${i + 1} of ${targets.length} • ${item.title}`;

    const finalStatus = await downloadSinglePlaylistItem(item, true);
    if (finalStatus === 'ready') completed += 1;

    playlistState.activeItem = null;
    if (!playlistState.queueCancelled) await sleep(350);
  }

  playlistState.queueRunning = false;
  playlistState.activeItem = null;
  queueRunningControls.classList.add('hidden');
  updateSelectedCount();

  for (const item of targets) {
    if (item.state === 'queued') {
      item.state = 'idle';
      const btn = document.getElementById(`btn-${item.domId}`);
      if (btn) {
        btn.classList.remove('queued');
        btn.innerHTML = '<i class="fa-solid fa-download"></i>';
        btn.disabled = false;
      }
    }
  }

  if (!playlistState.queueCancelled && completed > 0) {
    sendPhoneNotification('ytgrab-queue', '✓ Playlist Queue Complete', `${completed} of ${targets.length} files downloaded`, false);
  }
}

pauseQueueBtn.addEventListener('click', async () => {
  if (!playlistState.queueRunning) return;
  pauseQueueBtn.disabled = true;
  playlistState.queuePaused = !playlistState.queuePaused;

  const activeCtrl = playlistState.activeItem?.controller;
  if (playlistState.queuePaused) {
    pauseQueueBtn.className = 'ctrl-btn resume';
    pauseQueueBtn.innerHTML = '<i class="fa-solid fa-play"></i> Resume Queue';
    queueOverallStatus.textContent = 'Queue paused — tap Resume to continue';
    if (activeCtrl && !activeCtrl.isPaused) await activeCtrl.togglePause();
  } else {
    pauseQueueBtn.className = 'ctrl-btn pause';
    pauseQueueBtn.innerHTML = '<i class="fa-solid fa-pause"></i> Pause Queue';
    if (activeCtrl && activeCtrl.isPaused) await activeCtrl.togglePause();
  }
  pauseQueueBtn.disabled = false;
});

cancelQueueBtn.addEventListener('click', async () => {
  playlistState.queueCancelled = true;
  playlistState.queuePaused = false;
  const activeCtrl = playlistState.activeItem?.controller;
  if (activeCtrl) await activeCtrl.cancel();
});

/* ===== PERSISTENT JOB IDS FOR PAGE REFRESH RECOVERY ===== */
function trackJobStorage(jobId) {
  const saved = getSavedJobIds();
  if (!saved.includes(jobId)) {
    saved.unshift(jobId);
    localStorage.setItem('ytgrab_active_jobs', JSON.stringify(saved.slice(0, 10)));
  }
}
function untrackJobStorage(jobId) {
  const saved = getSavedJobIds().filter(id => id !== jobId);
  localStorage.setItem('ytgrab_active_jobs', JSON.stringify(saved));
}
function getSavedJobIds() {
  try { return JSON.parse(localStorage.getItem('ytgrab_active_jobs') || '[]'); }
  catch { return []; }
}

async function restorePendingJobs() {
  try {
    const r = await fetch('/api/jobs');
    if (!r.ok) return;
    const { jobs: serverJobs } = await r.json();
    const savedIds = new Set(getSavedJobIds());
    const relevant = (serverJobs || []).filter(j =>
      savedIds.has(j.jobId) || j.status === 'active' || j.status === 'paused' || j.status === 'waiting_network'
    );
    if (!relevant.length) return;

    restoredList.innerHTML = '';
    restoredSection.classList.remove('hidden');

    for (const j of relevant) {
      const domId = `restored-${j.jobId}`;
      const card = document.createElement('div');
      card.className = 'restored-card';
      card.innerHTML = `
        <div class="restored-title">${escapeHtml(j.label || j.ext.toUpperCase())}: ${escapeHtml(j.title || j.filename)}</div>
        ${progressDrawerHtml(domId)}
      `;
      restoredList.appendChild(card);

      runJobWithControls({
        domId,
        existingJobId: j.jobId,
        initialJobState: j,
        label: j.label || j.ext.toUpperCase(),
        url: j.url || '',
        title: j.title || j.filename,
        thumbnail: '',
        payload: { format: j.ext },
        onBtnState: () => {},
      });
    }
  } catch {}
}

dismissRestoredBtn.addEventListener('click', () => {
  restoredSection.classList.add('hidden');
});

/* ===== MINI BAR SYNC ===== */
function updateMiniBar() {
  const entries = Array.from(activeJobs.values());
  const current = entries.find(j => !j.finished);
  if (!current) {
    miniDlBar.classList.add('hidden');
    miniDlToggle.onclick = null;
    return;
  }
  miniDlBar.classList.remove('hidden');
  miniDlTitle.textContent = `${current.label}: ${current.title}`;
  miniDlSub.textContent = current.summaryText || 'Connecting…';
  miniDlToggle.innerHTML = current.isPaused
    ? '<i class="fa-solid fa-play"></i>'
    : '<i class="fa-solid fa-pause"></i>';
  miniDlToggle.disabled = current.isFinalizing;
  miniDlToggle.onclick = () => current.togglePause();
}

/* ===== SHARED JOB RUNNER ===== */
function runJobWithControls({ domId, existingJobId = null, initialJobState = null, label, url, title, thumbnail, endpoint = '/api/prepare', payload, onControllerCreated, onBtnState, onStatusChange, onResetDone }) {
  return new Promise(async resolve => {
    const progWrap   = document.getElementById(`prog-${domId}`);
    const bar        = document.getElementById(`bar-${domId}`);
    const pctEl      = document.getElementById(`pct-${domId}`);
    const spdEl      = document.getElementById(`spd-${domId}`);
    const txt        = document.getElementById(`txt-${domId}`);
    const actionsRow = document.getElementById(`actions-${domId}`);
    const pauseBtn   = document.getElementById(`pause-${domId}`);
    const cancelBtn  = document.getElementById(`cancel-${domId}`);
    const saveLink   = document.getElementById(`save-${domId}`);

    if (!existingJobId) ensureNotifPermission();

    onBtnState('<i class="fa-solid fa-spinner fa-spin"></i>', true);
    progWrap.classList.remove('hidden');
    actionsRow.classList.remove('hidden');
    saveLink.classList.add('hidden');
    bar.classList.remove('paused', 'waiting');
    bar.style.width = '0%';
    pctEl.textContent = '0%';
    spdEl.textContent = '';
    txt.textContent = 'Connecting to YouTube…';

    let jobId = existingJobId;
    let es = null;
    let reconnectTimer = null;
    let lastNotifAt = 0;
    let lastSnapshot = null;
    let resolved = false;

    const finishResolve = status => {
      if (resolved) return;
      resolved = true;
      resolve(status);
    };

    const jobCtrl = {
      label,
      title,
      isPaused: false,
      isFinalizing: false,
      finished: false,
      summaryText: 'Connecting…',
      togglePause: null,
      cancel: null,
      onNetworkOffline: () => {
        if (jobCtrl.finished || jobCtrl.isPaused) return;
        bar.classList.add('waiting');
        bar.classList.remove('paused');
        spdEl.textContent = 'Offline';
        const dlInfo = lastSnapshot?.totalBytes
          ? `${toMB(lastSnapshot.downloadedBytes)} / ${toMB(lastSnapshot.totalBytes)} MB`
          : `${lastSnapshot?.percent || 0}%`;
        txt.textContent = `Network lost at ${dlInfo} — auto-resuming when online…`;
        jobCtrl.summaryText = `Offline (${dlInfo}) — waiting for network`;
        updateMiniBar();
      },
      onNetworkOnline: async () => {
        if (jobCtrl.finished || !jobId) return;
        if (!jobCtrl.isPaused) {
          txt.textContent = 'Network back — resuming from exact position…';
          jobCtrl.summaryText = 'Reconnecting…';
          updateMiniBar();
          try { await fetch(`/api/resume/${jobId}`, { method: 'POST' }); } catch {}
        }
        connectSse();
      },
    };

    if (onControllerCreated) onControllerCreated(jobCtrl);

    function cleanupHandlers() {
      clearTimeout(reconnectTimer);
      if (es) { es.close(); es = null; }
      actionsRow.classList.add('hidden');
      pauseBtn.onclick = null;
      cancelBtn.onclick = null;
      jobCtrl.finished = true;
      if (jobId) {
        activeJobs.delete(jobId);
        untrackJobStorage(jobId);
      }
      updateMiniBar();
    }

    function setPauseUi(paused) {
      jobCtrl.isPaused = paused;
      if (paused) {
        pauseBtn.className = 'ctrl-btn resume';
        pauseBtn.innerHTML = '<i class="fa-solid fa-play"></i> Resume';
        onBtnState('<i class="fa-solid fa-pause"></i>', true);
        bar.classList.add('paused');
        bar.classList.remove('waiting');
      } else {
        pauseBtn.className = 'ctrl-btn pause';
        pauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i> Pause';
        bar.classList.remove('paused');
      }
      updateMiniBar();
    }

    function handleJobUpdate(data) {
      lastSnapshot = data;
      const pct = Math.max(0, Math.min(100, data.percent || 0));
      bar.style.width = pct + '%';
      pctEl.textContent = pct + '%';

      const speedText = data.speedBps > 0 ? formatSpeed(data.speedBps) : '';
      const etaText = data.etaSeconds !== null && data.etaSeconds > 0 ? `ETA ${formatEta(data.etaSeconds)}` : '';
      spdEl.textContent = [speedText, etaText].filter(Boolean).join(' • ');

      if (data.status === 'active') {
        setPauseUi(false);
        bar.classList.remove('waiting');
        jobCtrl.isFinalizing = data.kind === 'single' && data.stage === 'converting';
        pauseBtn.disabled = jobCtrl.isFinalizing;
        onBtnState('<i class="fa-solid fa-spinner fa-spin"></i>', true);

        if (data.stage === 'downloading' && data.totalBytes > 0) {
          const remaining = Math.max(0, data.totalBytes - data.downloadedBytes);
          const prefix = data.kind === 'zip' && data.message ? `${data.message} • ` : '';
          txt.textContent = `${prefix}${toMB(data.downloadedBytes)} / ${toMB(data.totalBytes)} MB (${toMB(remaining)} MB left)`;
          jobCtrl.summaryText = `${pct}% • ${toMB(data.downloadedBytes)}/${toMB(data.totalBytes)} MB${speedText ? ' • ' + speedText : ''}`;
        } else if (data.stage === 'downloading' && data.downloadedBytes > 0) {
          txt.textContent = `${toMB(data.downloadedBytes)} MB downloaded…`;
          jobCtrl.summaryText = `${toMB(data.downloadedBytes)} MB downloaded`;
        } else {
          txt.textContent = data.message || 'Processing…';
          jobCtrl.summaryText = `${pct}% • ${data.message || 'Processing…'}`;
        }
        updateMiniBar();

        const now = Date.now();
        if (now - lastNotifAt > 1500) {
          lastNotifAt = now;
          const notifBody = data.totalBytes > 0
            ? `${pct}% • ${toMB(data.downloadedBytes)} / ${toMB(data.totalBytes)} MB (${toMB(Math.max(0, data.totalBytes - data.downloadedBytes))} MB left)${speedText ? ' • ' + speedText : ''}${etaText ? ' • ' + etaText : ''}`
            : `${data.message || 'Downloading…'}`;
          sendPhoneNotification(`ytgrab-${jobId}`, `Downloading ${label}: ${title}`, notifBody, true);
        }
      } else if (data.status === 'paused') {
        setPauseUi(true);
        pauseBtn.disabled = false;
        spdEl.textContent = 'Paused';
        txt.textContent = data.message || 'Paused — tap Resume to continue';
        jobCtrl.summaryText = `Paused at ${pct}%`;
        updateMiniBar();
      } else if (data.status === 'waiting_network') {
        jobCtrl.isPaused = false;
        bar.classList.add('waiting');
        bar.classList.remove('paused');
        spdEl.textContent = 'Reconnecting…';
        onBtnState('<i class="fa-solid fa-wifi"></i>', true);
        txt.textContent = data.message || 'Network interrupted — auto-resuming…';
        jobCtrl.summaryText = `Waiting for network (${pct}%)`;
        updateMiniBar();
      } else if (data.status === 'ready') {
        cleanupHandlers();
        const sizeStr = `${toMB(data.fileSize)} MB`;
        bar.classList.remove('paused', 'waiting');
        bar.style.width = '100%';
        pctEl.textContent = '100%';
        spdEl.textContent = sizeStr;
        txt.textContent = existingJobId
          ? `✓ Ready (${sizeStr}) — Tap Save File below`
          : `✓ Ready (${sizeStr}) — Saving to device…`;
        if (onStatusChange) onStatusChange('ready');
        onBtnState('<i class="fa-solid fa-check"></i>', false);

        saveLink.href = data.downloadUrl;
        saveLink.setAttribute('download', data.filename || `${title}.${payload.format}`);
        saveLink.innerHTML = `<i class="fa-solid fa-file-arrow-down"></i> Save File (${sizeStr})`;
        saveLink.classList.remove('hidden');

        if (!existingJobId) {
          triggerNativeDownload(data.downloadUrl, data.filename);
          sendPhoneNotification(`ytgrab-${jobId}`, `✓ Download Ready (${sizeStr})`, `${title} (${label})`, false);
          if (url) saveHistory(title, { label, ext: data.ext || payload.format }, url, thumbnail);
        }

        setTimeout(() => {
          if (onResetDone) onResetDone();
        }, 3500);
        finishResolve('ready');
      } else if (data.status === 'error') {
        cleanupHandlers();
        bar.classList.remove('paused', 'waiting');
        txt.textContent = 'Error: ' + (data.error || 'Download failed');
        spdEl.textContent = '';
        if (onStatusChange) onStatusChange('error');
        onBtnState('<i class="fa-solid fa-rotate-right"></i>', false);
        sendPhoneNotification(`ytgrab-${jobId}`, 'Download Failed', data.error || 'Could not download file', false);
        finishResolve('error');
      } else if (data.status === 'cancelled') {
        cleanupHandlers();
        if (onStatusChange) onStatusChange('cancelled');
        onBtnState('<i class="fa-solid fa-download"></i>', false);
        txt.textContent = 'Cancelled';
        spdEl.textContent = '';
        setTimeout(() => progWrap.classList.add('hidden'), 1500);
        finishResolve('cancelled');
      }
    }

    function connectSse() {
      if (jobCtrl.finished || !jobId) return;
      if (es) { es.close(); es = null; }
      clearTimeout(reconnectTimer);

      es = new EventSource(`/api/progress/${jobId}`);
      es.onmessage = event => {
        handleJobUpdate(JSON.parse(event.data));
      };
      es.onerror = () => {
        if (es) { es.close(); es = null; }
        if (jobCtrl.finished) return;
        if (!navigator.onLine) {
          jobCtrl.onNetworkOffline();
          return;
        }
        reconnectTimer = setTimeout(async () => {
          try {
            const r = await fetch(`/api/job/${jobId}`);
            if (r.ok) {
              const state = await r.json();
              handleJobUpdate(state);
              if (!jobCtrl.finished) connectSse();
              return;
            }
          } catch {}
          if (!jobCtrl.finished && navigator.onLine) connectSse();
        }, 2500);
      };
    }

    try {
      if (!jobId) {
        const prepRes = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const prepData = await prepRes.json();
        if (!prepRes.ok) throw new Error(prepData.error || 'Could not start download');
        jobId = prepData.jobId;
        trackJobStorage(jobId);
      }

      activeJobs.set(jobId, jobCtrl);
      updateMiniBar();

      jobCtrl.togglePause = async () => {
        if (jobCtrl.isFinalizing || jobCtrl.finished) return;
        pauseBtn.disabled = true;
        try {
          if (jobCtrl.isPaused) {
            pauseBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Resuming…';
            const r = await fetch(`/api/resume/${jobId}`, { method: 'POST' });
            if (r.ok) handleJobUpdate(await r.json());
          } else {
            pauseBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Pausing…';
            const r = await fetch(`/api/pause/${jobId}`, { method: 'POST' });
            if (r.ok) handleJobUpdate(await r.json());
          }
        } catch {
          pauseBtn.disabled = false;
        }
      };

      jobCtrl.cancel = async () => {
        cancelBtn.disabled = true;
        cancelBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        try { await fetch(`/api/cancel/${jobId}`, { method: 'POST' }); } catch {}
        cleanupHandlers();
        if (onStatusChange) onStatusChange('cancelled');
        onBtnState('<i class="fa-solid fa-download"></i>', false);
        txt.textContent = 'Cancelled';
        spdEl.textContent = '';
        setTimeout(() => progWrap.classList.add('hidden'), 1500);
        finishResolve('cancelled');
      };

      pauseBtn.onclick = () => jobCtrl.togglePause();
      cancelBtn.onclick = () => jobCtrl.cancel();

      if (initialJobState) {
        handleJobUpdate(initialJobState);
      }
      if (!jobCtrl.finished) {
        connectSse();
      }
    } catch (err) {
      cleanupHandlers();
      txt.textContent = 'Error: ' + err.message;
      spdEl.textContent = '';
      if (onStatusChange) onStatusChange('error');
      onBtnState('<i class="fa-solid fa-rotate-right"></i>', false);
      finishResolve('error');
    }
  });
}

function triggerNativeDownload(downloadUrl, filename) {
  const a = document.createElement('a');
  a.href = downloadUrl;
  if (filename) a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function toMB(bytes) { return ((bytes || 0) / 1048576).toFixed(1); }
function formatSpeed(bps) {
  if (bps >= 1048576) return `${(bps / 1048576).toFixed(2)} MB/s`;
  if (bps >= 1024) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${Math.round(bps)} B/s`;
}
function formatEta(secs) {
  if (secs < 60) return `${secs}s`;
  return `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

/* ===== SMART HISTORY ===== */
function saveHistory(title, fmt, url, thumb) {
  const history = getHistory();
  history.unshift({
    id: Date.now(),
    title,
    format: fmt.label,
    ext: fmt.ext,
    url,
    thumbnail: thumb || currentVideoData?.thumbnail || '',
    date: new Date().toLocaleDateString(),
  });
  localStorage.setItem('ytgrab_history', JSON.stringify(history.slice(0, 60)));
  renderHomeRecent();
}
function getHistory() {
  try { return JSON.parse(localStorage.getItem('ytgrab_history') || '[]'); }
  catch { return []; }
}

if (historySearch) {
  historySearch.addEventListener('input', renderHistory);
}
document.querySelectorAll('[data-hfilter]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-hfilter]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    historyFilter = btn.dataset.hfilter;
    renderHistory();
  });
});

function renderHistory() {
  const list = document.getElementById('historyList');
  const q = (historySearch?.value || '').trim().toLowerCase();
  const history = getHistory().filter(item => {
    if (historyFilter === 'audio' && item.ext !== 'mp3' && item.ext !== 'm4a') return false;
    if (historyFilter === 'video' && item.ext !== 'mp4' && item.ext !== 'zip') return false;
    if (q && !String(item.title || '').toLowerCase().includes(q)) return false;
    return true;
  });

  if (!history.length) {
    list.innerHTML = `<div class="empty-state"><i class="fa-solid fa-clock-rotate-left"></i><p>No matching downloads</p></div>`;
    return;
  }

  list.innerHTML = '';
  for (const item of history) {
    const row = document.createElement('div');
    row.className = 'history-item';
    row.innerHTML = `
      ${item.thumbnail
        ? `<img class="history-thumb" src="${escapeHtml(item.thumbnail)}" alt="" loading="lazy" />`
        : `<div class="history-thumb" style="background:var(--surface2);border-radius:8px;"></div>`}
      <div class="history-info">
        <div class="history-title">${escapeHtml(item.title)}</div>
        <div class="history-meta">${escapeHtml(item.date)} • <span class="history-badge ${escapeHtml(item.ext)}">${escapeHtml(item.format)}</span></div>
      </div>
      <div class="history-actions">
        ${item.url ? `
          <button class="hist-icon-btn" data-act="copy" title="Copy URL"><i class="fa-solid fa-copy"></i></button>
          <button class="hist-icon-btn" data-act="redl" title="Fetch again"><i class="fa-solid fa-rotate-right"></i></button>
        ` : ''}
      </div>
    `;
    if (item.url) {
      const copyBtn = row.querySelector('[data-act="copy"]');
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(item.url);
          copyBtn.innerHTML = '<i class="fa-solid fa-check"></i>';
          setTimeout(() => { copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i>'; }, 1500);
        } catch {}
      });
      row.querySelector('[data-act="redl"]').addEventListener('click', () => {
        navigateTo('downloader');
        urlInput.value = item.url;
        syncClearBtn();
        fetchVideo(item.url);
      });
    }
    list.appendChild(row);
  }
}

clearHistory.addEventListener('click', () => {
  localStorage.removeItem('ytgrab_history');
  renderHistory();
  renderHomeRecent();
});

/* ===== SETTINGS (HTTPS URLS & COOKIES) ===== */
async function loadSettings() {
  try {
    const res = await fetch('/api/settings');
    if (!res.ok) return;
    const data = await res.json();

    const isPublic = data.cookiesEditable === false;
    const urls = isPublic
      ? [{ label: 'Live Public URL (HTTPS)', url: window.location.origin }]
      : [
          ...(data.httpsLanUrls || []).map(u => ({ label: 'Phone HTTPS (PWA)', url: u })),
          ...(data.lanUrls || []).map(u => ({ label: 'Phone HTTP', url: u })),
          { label: 'Local HTTP', url: `http://localhost:${data.httpPort}` },
          { label: 'Local HTTPS', url: `https://localhost:${data.httpsPort}` },
        ];
    serverUrlsList.innerHTML = '';
    for (const u of urls) {
      const div = document.createElement('div');
      div.className = 'url-chip';
      div.innerHTML = `<span><strong>${escapeHtml(u.label)}:</strong> ${escapeHtml(u.url)}</span>`;
      const copyBtn = document.createElement('button');
      copyBtn.className = 'qchip';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(u.url);
          copyBtn.textContent = 'Copied!';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1500);
        } catch {}
      });
      div.appendChild(copyBtn);
      serverUrlsList.appendChild(div);
    }

    cookiesStatusPill.textContent = data.hasCookies ? `Active (${data.cookiesLines} entries)` : 'Not Set';
    const cookiesCard = cookiesStatusPill.closest('.settings-card');
    if (cookiesCard) cookiesCard.classList.toggle('hidden', isPublic);
  } catch {}
}

if (cookiesFileInput) {
  cookiesFileInput.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    cookiesTextarea.value = await file.text();
  });
}

if (saveCookiesBtn) {
  saveCookiesBtn.addEventListener('click', async () => {
    const content = cookiesTextarea.value.trim();
    if (!content) return;
    saveCookiesBtn.disabled = true;
    try {
      const res = await fetch('/api/settings/cookies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      if (res.ok) {
        cookiesTextarea.value = '';
        await loadSettings();
      }
    } finally {
      saveCookiesBtn.disabled = false;
    }
  });
}

if (clearCookiesBtn) {
  clearCookiesBtn.addEventListener('click', async () => {
    await fetch('/api/settings/cookies', { method: 'DELETE' });
    cookiesTextarea.value = '';
    await loadSettings();
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ===== PWA & RECOVERY INIT ===== */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js')
    .then(reg => { swRegistration = reg; })
    .catch(() => {});
}
restorePendingJobs();
renderHomeRecent();
syncClearBtn();

/* ==================== DHUNVAULT MUSIC & VIDEO LIBRARY + STREAM PLAYER ==================== */
const mainContent           = document.getElementById('mainContent');
const libSearchInput        = document.getElementById('libSearchInput');
const libClearBtn           = document.getElementById('libClearBtn');
const libSearchBtn          = document.getElementById('libSearchBtn');
const libGenreStrip         = document.getElementById('libGenreStrip');
const libLoader             = document.getElementById('libLoader');
const libLoaderText         = document.getElementById('libLoaderText');
const libErrorBox           = document.getElementById('libErrorBox');
const libErrorMsg           = document.getElementById('libErrorMsg');
const libDiscoverContent    = document.getElementById('libDiscoverContent');
const libSearchResultsWrap  = document.getElementById('libSearchResultsWrap');
const libSearchTitle        = document.getElementById('libSearchTitle');
const libSearchList         = document.getElementById('libSearchList');
const libBackFromSearch     = document.getElementById('libBackFromSearch');
const libSearchFilterBar    = document.getElementById('libSearchFilterBar');
const libOpenSearchInDlBtn  = document.getElementById('libOpenSearchInDlBtn');
const libCollectionView     = document.getElementById('libCollectionView');
const libBackFromCollection = document.getElementById('libBackFromCollection');
const collectionArt         = document.getElementById('collectionArt');
const collectionTypeBadge   = document.getElementById('collectionTypeBadge');
const collectionTitle       = document.getElementById('collectionTitle');
const collectionSubtitle    = document.getElementById('collectionSubtitle');
const collectionPlayAllBtn  = document.getElementById('collectionPlayAllBtn');
const collectionDlMixBtn    = document.getElementById('collectionDownloadMixBtn');
const collectionTrackList   = document.getElementById('collectionTrackList');
const featuredTitle         = document.getElementById('featuredTitle');
const featuredSub           = document.getElementById('featuredSub');
const featuredImg           = document.getElementById('featuredImg');
const featuredPlayBtn       = document.getElementById('featuredPlayBtn');
const libCategoriesGrid     = document.getElementById('libCategoriesGrid');
const libArtistsGrid        = document.getElementById('libArtistsGrid');
const libAlbumsGrid         = document.getElementById('libAlbumsGrid');
const libSongsList          = document.getElementById('libSongsList');
const libVideosGrid         = document.getElementById('libVideosGrid');
const playAllTrendingBtn    = document.getElementById('playAllTrendingBtn');

const playerBar             = document.getElementById('playerBar');
const audioPlayerEl         = document.getElementById('audioPlayerEl');
const playerSeek            = document.getElementById('playerSeek');
const playerTrackOpen       = document.getElementById('playerTrackOpen');
const playerThumb           = document.getElementById('playerThumb');
const playerTitle           = document.getElementById('playerTitle');
const playerArtist          = document.getElementById('playerArtist');
const playerTimeCur         = document.getElementById('playerTimeCur');
const playerTimeDur         = document.getElementById('playerTimeDur');
const playerShuffleBtn      = document.getElementById('playerShuffleBtn');
const playerPrevBtn         = document.getElementById('playerPrevBtn');
const playerPlayBtn         = document.getElementById('playerPlayBtn');
const playerNextBtn         = document.getElementById('playerNextBtn');
const playerWatchBtn        = document.getElementById('playerWatchBtn');
const playerDlBtn           = document.getElementById('playerDlBtn');
const playerExpandBtn       = document.getElementById('playerExpandBtn');

const nowPlayingModal       = document.getElementById('nowPlayingModal');
const npBackdrop            = document.getElementById('npBackdrop');
const npCloseBtn            = document.getElementById('npCloseBtn');
const npDlQuickBtn          = document.getElementById('npDlQuickBtn');
const npArt                 = document.getElementById('npArt');
const npTitle               = document.getElementById('npTitle');
const npArtist              = document.getElementById('npArtist');
const npWatchBtn            = document.getElementById('npWatchBtn');
const npSeek                = document.getElementById('npSeek');
const npCur                 = document.getElementById('npCur');
const npDur                 = document.getElementById('npDur');
const npShuffleBtn          = document.getElementById('npShuffleBtn');
const npPrevBtn             = document.getElementById('npPrevBtn');
const npPlayBtn             = document.getElementById('npPlayBtn');
const npNextBtn             = document.getElementById('npNextBtn');
const npRepeatBtn           = document.getElementById('npRepeatBtn');
const npDlMp3Btn            = document.getElementById('npDlMp3Btn');
const npDlMp4Btn            = document.getElementById('npDlMp4Btn');
const npQueueCount          = document.getElementById('npQueueCount');
const npQueueList           = document.getElementById('npQueueList');

const libSearchLoadMore     = document.getElementById('libSearchLoadMore');
const collectionLoadMore    = document.getElementById('collectionLoadMore');
const libSongsLoadMore      = document.getElementById('libSongsLoadMore');
const libVideosLoadMore     = document.getElementById('libVideosLoadMore');
const studioGreeting        = document.getElementById('studioGreeting');

const videoModal            = document.getElementById('videoModal');
const vModalTitle           = document.getElementById('vModalTitle');
const vModalArtist          = document.getElementById('vModalArtist');
const vModalClose           = document.getElementById('vModalClose');
const vModalLoader          = document.getElementById('vModalLoader');
const vModalLoaderText      = document.getElementById('vModalLoaderText');
const modalVideoEl          = document.getElementById('modalVideoEl');
const vModalPrev            = document.getElementById('vModalPrev');
const vModalNext            = document.getElementById('vModalNext');
const vModalQualityBar      = document.getElementById('vModalQualityBar');
const vModalToAudio         = document.getElementById('vModalToAudio');
const vModalDlMp4           = document.getElementById('vModalDlMp4');
const vModalDlMp3           = document.getElementById('vModalDlMp3');
const vModalOpenDownloader  = document.getElementById('vModalOpenDownloader');
const vModalUpNextList      = document.getElementById('vModalUpNextList');

const quickDlModal          = document.getElementById('quickDlModal');
const qDlTitle              = document.getElementById('qDlTitle');
const qDlArtist             = document.getElementById('qDlArtist');
const qDlClose              = document.getElementById('qDlClose');
const qDlMp3High            = document.getElementById('qDlMp3High');
const qDlMp4Hd              = document.getElementById('qDlMp4Hd');
const qDlOpenStudio         = document.getElementById('qDlOpenStudio');

const libraryState = {
  data: null,
  playerQueue: [],
  playerIndex: -1,
  currentTrack: null,
  currentModalTrack: null,
  videoQueue: [],
  videoIndex: -1,
  videoQuality: 480,
  currentQuickTrack: null,
  currentCollection: null,
  searchType: 'songs',
  lastSearchQuery: '',
  searchPage: 1,
  searchTracks: [],
  collectionMeta: null,
  trendingSongsPage: 1,
  trendingSongs: [],
  trendingVideosPage: 1,
  trendingVideos: [],
  shuffle: false,
  repeat: 'off', // 'off' | 'all' | 'one'
};

(function setGreeting() {
  if (!studioGreeting) return;
  const h = new Date().getHours();
  const part = h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening';
  studioGreeting.textContent = `${part} • DhunVault Studio`;
})();

function formatPlayerTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function setLibLoading(on, text = 'Loading DhunVault Music Library…') {
  if (!libLoader) return;
  libLoaderText.textContent = text;
  libLoader.classList.toggle('hidden', !on);
}

function showLibView(view) {
  libErrorBox.classList.add('hidden');
  libDiscoverContent.classList.toggle('hidden', view !== 'discover');
  libSearchResultsWrap.classList.toggle('hidden', view !== 'search');
  libCollectionView.classList.toggle('hidden', view !== 'collection');
  saveNavState({ page: 'home', libView: view });
}

const prefetchedStreamKeys = new Set();
function prefetchStreams(tracks, mode = 'audio') {
  if (!Array.isArray(tracks) || !tracks.length) return;
  const ids = [];
  for (const t of tracks) {
    if (!t || !t.id) continue;
    const key = `${mode}:${t.id}`;
    if (prefetchedStreamKeys.has(key)) continue;
    prefetchedStreamKeys.add(key);
    ids.push(t.id);
    if (ids.length >= 2) break;
  }
  if (!ids.length) return;
  fetch('/api/stream/prefetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, mode }),
  }).catch(() => {});
}

function attachInfiniteScroll(sentinelEl, handler) {
  if (!sentinelEl) return;
  sentinelEl.addEventListener('click', () => handler());
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && !sentinelEl.classList.contains('hidden')) {
          handler();
        }
      }
    }, { rootMargin: '360px 0px' });
    io.observe(sentinelEl);
  }
}

async function initLibrary() {
  if (!libCategoriesGrid) return;
  setLibLoading(true, 'Loading Music, Artists & Videos…');
  try {
    const res = await fetch('/api/library');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not load library');
    libraryState.data = data;
    renderLibraryHome(data);
  } catch (err) {
    libErrorMsg.textContent = err.message || 'Could not load music library.';
    libErrorBox.classList.remove('hidden');
  } finally {
    setLibLoading(false);
  }
}

function renderLibraryHome(data) {
  if (data.featured) {
    featuredTitle.textContent = data.featured.title;
    featuredSub.textContent = data.featured.subtitle;
    featuredImg.src = data.featured.image || '';
    featuredPlayBtn.onclick = () => openCollection('album', data.featured.id, true);
  }

  // Categories
  libCategoriesGrid.innerHTML = '';
  for (const cat of (data.categories || [])) {
    const tile = document.createElement('div');
    tile.className = 'lib-cat-tile';
    tile.style.background = cat.gradient;
    tile.innerHTML = `
      <i class="${escapeHtml(cat.icon)}"></i>
      <div class="lib-cat-name">${escapeHtml(cat.name)}</div>
      <div class="lib-cat-sub">${escapeHtml(cat.subtitle)}</div>
    `;
    tile.addEventListener('click', () => {
      syncGenrePill(cat.id);
      openCollection('category', cat.id);
    });
    libCategoriesGrid.appendChild(tile);
  }

  // Artists
  libArtistsGrid.innerHTML = '';
  for (const art of (data.artists || [])) {
    const card = document.createElement('div');
    card.className = 'artist-card';
    card.innerHTML = `
      <div class="artist-avatar" style="border-color:${escapeHtml(art.color || '#7c3aed')}">
        ${art.image ? `<img src="${escapeHtml(art.image)}" alt="${escapeHtml(art.name)}" loading="lazy" />` : ''}
      </div>
      <div class="artist-name">${escapeHtml(art.name)}</div>
      <div class="artist-genre">${escapeHtml(art.genre)}</div>
    `;
    card.addEventListener('click', () => openCollection('artist', art.id));
    libArtistsGrid.appendChild(card);
  }

  // Albums
  libAlbumsGrid.innerHTML = '';
  for (const alb of (data.albums || [])) {
    const card = document.createElement('div');
    card.className = 'album-card';
    card.innerHTML = `
      <div class="album-art" style="background:${alb.gradient}">
        ${alb.image ? `<img src="${escapeHtml(alb.image)}" alt="${escapeHtml(alb.title)}" loading="lazy" />` : ''}
        <span class="album-play-badge"><i class="fa-solid fa-play"></i></span>
      </div>
      <div class="album-title">${escapeHtml(alb.title)}</div>
      <div class="album-sub">${escapeHtml(alb.subtitle)}</div>
    `;
    card.addEventListener('click', () => openCollection('album', alb.id));
    libAlbumsGrid.appendChild(card);
  }

  // Trending Songs
  libraryState.trendingSongs = [...(data.trendingSongs || [])];
  libraryState.trendingSongsPage = 1;
  renderTrackList(libSongsList, libraryState.trendingSongs);
  if (libSongsLoadMore) {
    libSongsLoadMore.classList.toggle('hidden', !libraryState.trendingSongs.length);
    libSongsLoadMore.onclick = () => loadMoreTrending('songs');
  }
  playAllTrendingBtn.onclick = () => {
    if (libraryState.trendingSongs.length) playAudioTrack(libraryState.trendingSongs[0], libraryState.trendingSongs);
  };

  // Trending Music Videos
  libraryState.trendingVideos = [...(data.trendingVideos || [])];
  libraryState.trendingVideosPage = 1;
  renderVideoCards(libVideosGrid, libraryState.trendingVideos, libraryState.trendingVideos, false);
  if (libVideosLoadMore) {
    libVideosLoadMore.classList.toggle('hidden', !libraryState.trendingVideos.length);
    libVideosLoadMore.onclick = () => loadMoreTrending('videos');
  }
  prefetchStreams(libraryState.trendingSongs.slice(0, 2), 'audio');
  prefetchStreams(libraryState.trendingVideos.slice(0, 1), 'video');
}

function renderVideoCards(container, newVideos, fullQueue, append = false) {
  if (!append) container.innerHTML = '';
  for (const vid of newVideos) {
    const card = document.createElement('div');
    card.className = 'video-lib-card';
    card.innerHTML = `
      <div class="video-lib-thumb">
        <img src="${escapeHtml(vid.thumbnail)}" alt="" loading="lazy" />
        <div class="video-lib-play"><span><i class="fa-solid fa-play"></i></span></div>
        <span class="search-dur">${escapeHtml(vid.duration)}</span>
      </div>
      <div class="video-lib-body">
        <div class="video-lib-meta">
          <div class="video-lib-title">${escapeHtml(vid.title)}</div>
          <div class="video-lib-sub">${escapeHtml(vid.author)}${vid.views ? ' • ' + escapeHtml(vid.views) + ' views' : ''}</div>
        </div>
        <button class="t-icon-btn dl" title="Download Video"><i class="fa-solid fa-download"></i></button>
      </div>
    `;
    card.querySelector('.video-lib-thumb').addEventListener('click', () => watchVideoTrack(vid, fullQueue));
    card.querySelector('.t-icon-btn.dl').addEventListener('click', e => {
      e.stopPropagation();
      openQuickDownload(vid);
    });
    container.appendChild(card);
  }
}

async function loadMoreTrending(kind) {
  const btn = kind === 'videos' ? libVideosLoadMore : libSongsLoadMore;
  if (!btn || btn.dataset.loading === '1') return;
  btn.dataset.loading = '1';
  const nextPage = (kind === 'videos' ? libraryState.trendingVideosPage : libraryState.trendingSongsPage) + 1;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Loading more…</span>';
  try {
    const res = await fetch(`/api/library/trending?kind=${kind}&page=${nextPage}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Load failed');
    const list = kind === 'videos' ? libraryState.trendingVideos : libraryState.trendingSongs;
    const seen = new Set(list.map(x => x.id));
    const added = (data.tracks || []).filter(t => !seen.has(t.id));
    list.push(...added);
    if (kind === 'videos') {
      libraryState.trendingVideosPage = nextPage;
      renderVideoCards(libVideosGrid, added, libraryState.trendingVideos, true);
    } else {
      libraryState.trendingSongsPage = nextPage;
      renderTrackList(libSongsList, added, list.length - added.length, true, list);
    }
    if (!data.hasMore) btn.classList.add('hidden');
  } catch {}
  delete btn.dataset.loading;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> <span>Scroll for more ${kind === 'videos' ? 'videos' : 'songs'}…</span>`;
}

function renderTrackList(container, tracks, startNum = 0, append = false, fullQueue = null) {
  if (!append) container.innerHTML = '';
  if (!append && !tracks.length) {
    container.innerHTML = `<div class="empty-state"><i class="fa-solid fa-music"></i><p>No tracks found for this filter</p></div>`;
    return;
  }
  const queueRef = fullQueue || tracks;
  const activeId = libraryState.currentTrack?.id;
  tracks.forEach((t, idx) => {
    const row = document.createElement('div');
    row.className = `track-row ${activeId === t.id ? 'playing' : ''}`;
    row.dataset.trackId = t.id;
    row.innerHTML = `
      <div class="track-num">
        <span class="track-num-text">${String(startNum + idx + 1).padStart(2, '0')}</span>
        <div class="eq-bars"><span></span><span></span><span></span></div>
      </div>
      <button class="track-art-btn" aria-label="Play ${escapeHtml(t.title)}">
        <img src="${escapeHtml(t.thumbnail)}" alt="" loading="lazy" />
        <span class="track-play-ov"><i class="fa-solid fa-${activeId === t.id && !audioPlayerEl.paused ? 'pause' : 'play'}"></i></span>
      </button>
      <div class="track-info">
        <div class="track-title">${escapeHtml(t.title)}</div>
        <div class="track-sub">${escapeHtml(t.author)} • ${escapeHtml(t.duration)}${t.isMix ? ' • Mix' : ''}</div>
      </div>
      <div class="track-actions">
        <button class="t-icon-btn" data-act="watch" title="Watch Video"><i class="fa-solid fa-video"></i></button>
        <button class="t-icon-btn dl" data-act="dl" title="Download MP3/MP4"><i class="fa-solid fa-download"></i></button>
      </div>
    `;
    const playFn = () => {
      if (libraryState.currentTrack?.id === t.id && !audioPlayerEl.paused) {
        audioPlayerEl.pause();
      } else {
        playAudioTrack(t, queueRef);
      }
    };
    row.querySelector('.track-art-btn').addEventListener('click', playFn);
    row.querySelector('.track-info').addEventListener('click', playFn);
    row.querySelector('[data-act="watch"]').addEventListener('click', () => watchVideoTrack(t, queueRef));
    row.querySelector('[data-act="dl"]').addEventListener('click', () => openQuickDownload(t));
    container.appendChild(row);
  });
}

function refreshPlayingTrackHighlights() {
  const activeId = libraryState.currentTrack?.id;
  const isPlaying = !audioPlayerEl.paused;
  playerBar.classList.toggle('is-playing', isPlaying);
  if (nowPlayingModal) nowPlayingModal.classList.toggle('is-playing', isPlaying);
  document.querySelectorAll('.track-row').forEach(row => {
    const match = row.dataset.trackId === activeId;
    row.classList.toggle('playing', match);
    const icon = row.querySelector('.track-play-ov i');
    if (icon) icon.className = `fa-solid fa-${match && isPlaying ? 'pause' : 'play'}`;
  });
  document.querySelectorAll('.np-q-item').forEach(el => {
    el.classList.toggle('active', el.dataset.trackId === activeId);
  });
}

/* Genre Strip & Collection View */
function syncGenrePill(genre) {
  document.querySelectorAll('.genre-pill').forEach(p =>
    p.classList.toggle('active', p.dataset.genre === genre));
}

document.querySelectorAll('.genre-pill').forEach(pill => {
  pill.addEventListener('click', () => {
    const g = pill.dataset.genre;
    syncGenrePill(g);
    if (g === 'all') {
      showLibView('discover');
    } else {
      openCollection('category', g);
    }
  });
});

async function openCollection(type, id, autoPlay = false) {
  showLibView('collection');
  saveNavState({ page: 'home', libView: 'collection', colType: type, colId: id });
  collectionTrackList.innerHTML = '';
  if (collectionLoadMore) collectionLoadMore.classList.add('hidden');
  setLibLoading(true, 'Loading collection…');
  try {
    const res = await fetch(`/api/library/collection?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}&page=1`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not open collection');

    const tracks = [...(data.tracks || [])];
    libraryState.currentCollection = data;
    libraryState.collectionMeta = { type, id, page: 1, tracks };
    collectionTypeBadge.textContent = type.toUpperCase();
    collectionTitle.textContent = data.title;
    collectionSubtitle.textContent = `${data.subtitle} • ${tracks.length}+ tracks`;
    collectionArt.src = data.image || '';
    document.getElementById('collectionHero').style.background = data.gradient || 'var(--surface)';

    renderTrackList(collectionTrackList, tracks, 0, false, tracks);
    if (collectionLoadMore) {
      collectionLoadMore.classList.toggle('hidden', !data.hasMore || !tracks.length);
      collectionLoadMore.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Loading more songs…</span>';
    }
    collectionPlayAllBtn.onclick = () => {
      if (tracks.length) playAudioTrack(tracks[0], tracks);
    };
    collectionDlMixBtn.onclick = () => {
      if (!tracks.length) return;
      navigateTo('downloader');
      hideAll();
      if (homeDiscover) homeDiscover.classList.add('hidden');
      renderPlaylist({
        isPlaylist: true,
        title: data.title,
        author: data.subtitle,
        items: tracks.map((t, idx) => ({ ...t, index: idx + 1 })),
        hasMore: false,
        hasVideoId: false,
      }, tracks[0].url);
    };

    if (autoPlay && tracks.length) {
      playAudioTrack(tracks[0], tracks);
    } else {
      prefetchStreams(tracks.slice(0, 2), data.mediaType === 'video' ? 'video' : 'audio');
    }
  } catch (err) {
    libErrorMsg.textContent = err.message;
    libErrorBox.classList.remove('hidden');
  } finally {
    setLibLoading(false);
  }
}

async function loadMoreCollection() {
  const meta = libraryState.collectionMeta;
  if (!meta || !collectionLoadMore || collectionLoadMore.dataset.loading === '1') return;
  collectionLoadMore.dataset.loading = '1';
  const nextPage = meta.page + 1;
  collectionLoadMore.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Loading more songs…</span>';
  try {
    const res = await fetch(`/api/library/collection?type=${encodeURIComponent(meta.type)}&id=${encodeURIComponent(meta.id)}&page=${nextPage}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed');
    meta.page = nextPage;
    const seen = new Set(meta.tracks.map(t => t.id));
    const added = (data.tracks || []).filter(t => !seen.has(t.id));
    const startIdx = meta.tracks.length;
    meta.tracks.push(...added);
    renderTrackList(collectionTrackList, added, startIdx, true, meta.tracks);
    collectionSubtitle.textContent = `${libraryState.currentCollection.subtitle} • ${meta.tracks.length} tracks`;
    if (!data.hasMore) collectionLoadMore.classList.add('hidden');
  } catch {}
  delete collectionLoadMore.dataset.loading;
  collectionLoadMore.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Scroll for more songs…</span>';
}

libBackFromCollection.addEventListener('click', () => {
  syncGenrePill('all');
  showLibView('discover');
});

/* Library Search */
function syncLibClear() {
  libClearBtn.classList.toggle('hidden', !libSearchInput.value.trim());
}
libSearchInput.addEventListener('input', syncLibClear);
libClearBtn.addEventListener('click', () => {
  libSearchInput.value = '';
  syncLibClear();
  showLibView('discover');
});
libBackFromSearch.addEventListener('click', () => showLibView('discover'));

if (libSearchFilterBar) {
  libSearchFilterBar.querySelectorAll('[data-stype]').forEach(btn => {
    btn.addEventListener('click', () => {
      libraryState.searchType = btn.dataset.stype;
      libSearchFilterBar.querySelectorAll('[data-stype]').forEach(b =>
        b.classList.toggle('active', b === btn));
      if (libraryState.lastSearchQuery) {
        runLibrarySearch(libraryState.lastSearchQuery);
      }
    });
  });
}

if (libOpenSearchInDlBtn) {
  libOpenSearchInDlBtn.addEventListener('click', () => {
    const q = libSearchInput.value.trim() || libraryState.lastSearchQuery;
    navigateTo('downloader');
    if (q) {
      urlInput.value = q;
      syncClearBtn();
      fetchVideo(q);
    }
  });
}

async function runLibrarySearch(overrideQuery = null) {
  const q = (typeof overrideQuery === 'string' ? overrideQuery : libSearchInput.value).trim();
  if (!q) return;
  if (isYouTubeInput(q)) {
    openTrackInDownloader({ url: q });
    return;
  }
  libraryState.lastSearchQuery = q;
  libraryState.searchPage = 1;
  libraryState.searchTracks = [];
  showLibView('search');
  saveNavState({ page: 'home', libView: 'search', searchQuery: q, searchType: libraryState.searchType || 'songs' });
  libSearchList.innerHTML = '';
  if (libSearchLoadMore) libSearchLoadMore.classList.add('hidden');
  setLibLoading(true, `Searching "${q}"…`);
  try {
    const type = libraryState.searchType || 'songs';
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&limit=20&page=1&type=${encodeURIComponent(type)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Search failed');
    libraryState.searchTracks = [...(data.results || [])];
    libSearchTitle.textContent = `Results: "${data.query}" (${libraryState.searchTracks.length})`;
    renderTrackList(libSearchList, libraryState.searchTracks, 0, false, libraryState.searchTracks);
    if (libSearchLoadMore) {
      libSearchLoadMore.classList.toggle('hidden', !data.hasMore || !libraryState.searchTracks.length);
      libSearchLoadMore.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Scroll for more results…</span>';
    }
    prefetchStreams(libraryState.searchTracks.slice(0, 2), 'audio');
  } catch (err) {
    libErrorMsg.textContent = err.message;
    libErrorBox.classList.remove('hidden');
  } finally {
    setLibLoading(false);
  }
}

async function loadMoreSearch() {
  const q = libraryState.lastSearchQuery;
  if (!q || !libSearchLoadMore || libSearchLoadMore.dataset.loading === '1') return;
  libSearchLoadMore.dataset.loading = '1';
  const nextPage = libraryState.searchPage + 1;
  libSearchLoadMore.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Loading more results…</span>';
  try {
    const type = libraryState.searchType || 'songs';
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&limit=20&page=${nextPage}&type=${encodeURIComponent(type)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed');
    libraryState.searchPage = nextPage;
    const seen = new Set(libraryState.searchTracks.map(t => t.id));
    const added = (data.results || []).filter(t => !seen.has(t.id));
    const startIdx = libraryState.searchTracks.length;
    libraryState.searchTracks.push(...added);
    libSearchTitle.textContent = `Results: "${q}" (${libraryState.searchTracks.length})`;
    renderTrackList(libSearchList, added, startIdx, true, libraryState.searchTracks);
    if (!data.hasMore) libSearchLoadMore.classList.add('hidden');
  } catch {}
  delete libSearchLoadMore.dataset.loading;
  libSearchLoadMore.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Scroll for more results…</span>';
}
libSearchBtn.addEventListener('click', () => runLibrarySearch());
libSearchInput.addEventListener('keydown', e => { if (e.key === 'Enter') runLibrarySearch(); });

/* Global Persistent Audio Player & Now Playing Modal */
function syncRepeatShuffleUI() {
  if (playerShuffleBtn) playerShuffleBtn.classList.toggle('active-mode', libraryState.shuffle);
  if (npShuffleBtn) npShuffleBtn.classList.toggle('active-mode', libraryState.shuffle);
  if (npRepeatBtn) {
    npRepeatBtn.classList.toggle('active-mode', libraryState.repeat !== 'off');
    npRepeatBtn.innerHTML = libraryState.repeat === 'one'
      ? '<i class="fa-solid fa-repeat"></i><span style="font-size:0.55rem;font-weight:700;margin-left:1px;">1</span>'
      : '<i class="fa-solid fa-repeat"></i>';
    npRepeatBtn.title = `Repeat: ${libraryState.repeat}`;
  }
}

function renderNowPlayingQueue() {
  if (!npQueueList) return;
  const q = libraryState.playerQueue || [];
  if (npQueueCount) npQueueCount.textContent = `${q.length} track${q.length === 1 ? '' : 's'}`;
  npQueueList.innerHTML = '';
  const activeId = libraryState.currentTrack?.id;
  q.forEach((t, idx) => {
    const item = document.createElement('div');
    item.className = `np-q-item ${t.id === activeId ? 'active' : ''}`;
    item.dataset.trackId = t.id;
    item.innerHTML = `
      <img src="${escapeHtml(t.thumbnail)}" alt="" loading="lazy" />
      <div class="np-q-meta">
        <div class="np-q-title">${escapeHtml(t.title)}</div>
        <div class="np-q-sub">${escapeHtml(t.author)} • ${escapeHtml(t.duration || '--:--')}</div>
      </div>
    `;
    item.addEventListener('click', () => {
      libraryState.playerIndex = idx;
      playAudioTrack(t);
    });
    npQueueList.appendChild(item);
  });
}

let lastPlaybackSaveTs = 0;
let pendingAudioSeekTime = 0;
let pendingVideoSeekTime = 0;

function attachGestureAutoResume(mediaEl) {
  const resume = () => {
    mediaEl.play().catch(() => {});
    document.removeEventListener('pointerdown', resume);
    document.removeEventListener('keydown', resume);
  };
  document.addEventListener('pointerdown', resume, { once: true });
  document.addEventListener('keydown', resume, { once: true });
}

function savePlaybackState(force = false) {
  if (isRestoringAppSession) return;
  const now = Date.now();
  if (!force && now - lastPlaybackSaveTs < 1200) return;
  lastPlaybackSaveTs = now;

  try {
    const videoOpen = !!(videoModal && !videoModal.classList.contains('hidden') && libraryState.currentModalTrack);
    const hasAudio = !!libraryState.currentTrack;
    let mode = 'none';
    let track = null;
    let time = 0;
    let paused = true;

    if (videoOpen) {
      mode = 'video';
      track = libraryState.currentModalTrack;
      time = (modalVideoEl.currentTime > 0.5 ? modalVideoEl.currentTime : pendingVideoSeekTime) || 0;
      paused = modalVideoEl.paused;
    } else if (hasAudio) {
      mode = 'audio';
      track = libraryState.currentTrack;
      time = (audioPlayerEl.currentTime > 0.5 ? audioPlayerEl.currentTime : pendingAudioSeekTime) || 0;
      paused = audioPlayerEl.paused;
    }

    localStorage.setItem(PLAYBACK_STATE_KEY, JSON.stringify({
      mode,
      track,
      queue: (libraryState.playerQueue || []).slice(0, 35),
      videoQueue: (libraryState.videoQueue || []).slice(0, 35),
      time,
      paused,
      videoQuality: libraryState.videoQuality,
      nowPlayingOpen: !!(nowPlayingModal && !nowPlayingModal.classList.contains('hidden')),
      videoModalOpen: videoOpen,
      shuffle: libraryState.shuffle,
      repeat: libraryState.repeat,
      ts: now,
    }));
  } catch {}
}

function openNowPlayingModal() {
  if (!libraryState.currentTrack || !nowPlayingModal) return;
  nowPlayingModal.classList.remove('hidden');
  renderNowPlayingQueue();
  savePlaybackState(true);
}
function closeNowPlayingModal() {
  if (nowPlayingModal) nowPlayingModal.classList.add('hidden');
  savePlaybackState(true);
}

function playAudioTrack(track, queueList = null, startSeconds = 0, autoPlay = true) {
  if (!track || !track.id) return;
  if (Array.isArray(queueList) && queueList.length) {
    libraryState.playerQueue = queueList;
    libraryState.playerIndex = queueList.findIndex(x => x.id === track.id);
    if (libraryState.playerIndex < 0) libraryState.playerIndex = 0;
  } else if (libraryState.playerQueue.length === 0) {
    libraryState.playerQueue = [track];
    libraryState.playerIndex = 0;
  } else {
    const existingIdx = libraryState.playerQueue.findIndex(x => x.id === track.id);
    if (existingIdx >= 0) libraryState.playerIndex = existingIdx;
  }

  libraryState.currentTrack = track;
  playerBar.classList.remove('hidden');
  document.body.classList.add('has-player');
  mainContent.classList.add('has-player');

  const thumb = track.thumbnail || '';
  playerThumb.src = thumb;
  playerTitle.textContent = track.title || 'Playing…';
  playerArtist.textContent = track.author || 'YouTube';
  playerSeek.value = 0;
  if (playerTimeCur) playerTimeCur.textContent = startSeconds > 0 ? formatPlayerTime(startSeconds) : '0:00';
  if (playerTimeDur) playerTimeDur.textContent = track.duration || '0:00';

  if (npBackdrop) npBackdrop.style.backgroundImage = thumb ? `url("${thumb}")` : 'none';
  if (npArt) npArt.src = thumb;
  if (npTitle) npTitle.textContent = track.title || 'Playing…';
  if (npArtist) npArtist.textContent = track.author || 'YouTube';
  if (npSeek) npSeek.value = 0;
  if (npCur) npCur.textContent = startSeconds > 0 ? formatPlayerTime(startSeconds) : '0:00';
  if (npDur) npDur.textContent = track.duration || '0:00';

  playerPlayBtn.innerHTML = autoPlay ? '<i class="fa-solid fa-spinner fa-spin"></i>' : '<i class="fa-solid fa-play"></i>';
  if (npPlayBtn) npPlayBtn.innerHTML = autoPlay ? '<i class="fa-solid fa-spinner fa-spin"></i>' : '<i class="fa-solid fa-play"></i>';

  pendingAudioSeekTime = startSeconds > 0.5 ? startSeconds : 0;
  audioPlayerEl.src = `/api/stream?id=${encodeURIComponent(track.id)}&type=audio`;
  if (pendingAudioSeekTime > 0) {
    audioPlayerEl.addEventListener('loadedmetadata', () => {
      try { audioPlayerEl.currentTime = pendingAudioSeekTime; } catch {}
      pendingAudioSeekTime = 0;
    }, { once: true });
  }
  if (autoPlay) {
    audioPlayerEl.play().catch(() => {
      playerPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
      if (npPlayBtn) npPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
      attachGestureAutoResume(audioPlayerEl);
    });
  }
  renderNowPlayingQueue();
  refreshPlayingTrackHighlights();
  savePlaybackState(true);

  const q = libraryState.playerQueue || [];
  if (q.length > 1) {
    const idx = libraryState.playerIndex >= 0 ? libraryState.playerIndex : 0;
    const upcoming = [q[(idx + 1) % q.length], q[(idx + 2) % q.length]].filter(x => x && x.id !== track.id);
    prefetchStreams(upcoming, 'audio');
  }
}

audioPlayerEl.addEventListener('play', () => {
  playerPlayBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
  if (npPlayBtn) npPlayBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
  refreshPlayingTrackHighlights();
  savePlaybackState(true);
});
audioPlayerEl.addEventListener('pause', () => {
  playerPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
  if (npPlayBtn) npPlayBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
  refreshPlayingTrackHighlights();
  savePlaybackState(true);
});
audioPlayerEl.addEventListener('timeupdate', () => {
  if (!audioPlayerEl.duration || !Number.isFinite(audioPlayerEl.duration)) return;
  const pct = Math.round((audioPlayerEl.currentTime / audioPlayerEl.duration) * 100);
  playerSeek.value = pct;
  if (npSeek) npSeek.value = pct;
  const curStr = formatPlayerTime(audioPlayerEl.currentTime);
  const durStr = formatPlayerTime(audioPlayerEl.duration);
  if (playerTimeCur) playerTimeCur.textContent = curStr;
  if (playerTimeDur) playerTimeDur.textContent = durStr;
  if (npCur) npCur.textContent = curStr;
  if (npDur) npDur.textContent = durStr;
  savePlaybackState(false);
});
audioPlayerEl.addEventListener('ended', () => {
  if (libraryState.repeat === 'one') {
    audioPlayerEl.currentTime = 0;
    audioPlayerEl.play().catch(() => {});
    return;
  }
  playNextTrack(false);
});

function handleSeekInput(val) {
  if (audioPlayerEl.duration && Number.isFinite(audioPlayerEl.duration)) {
    audioPlayerEl.currentTime = (val / 100) * audioPlayerEl.duration;
  }
}
playerSeek.addEventListener('input', () => handleSeekInput(playerSeek.value));
if (npSeek) npSeek.addEventListener('input', () => handleSeekInput(npSeek.value));

function togglePlayPause() {
  if (!libraryState.currentTrack) return;
  if (audioPlayerEl.paused) audioPlayerEl.play().catch(() => {});
  else audioPlayerEl.pause();
}
playerPlayBtn.addEventListener('click', togglePlayPause);
if (npPlayBtn) npPlayBtn.addEventListener('click', togglePlayPause);

function playNextTrack(manual = true) {
  const q = libraryState.playerQueue;
  if (!q.length) return;
  if (libraryState.shuffle && q.length > 1) {
    let rnd = libraryState.playerIndex;
    while (rnd === libraryState.playerIndex) rnd = Math.floor(Math.random() * q.length);
    libraryState.playerIndex = rnd;
    playAudioTrack(q[rnd]);
    return;
  }
  const atEnd = libraryState.playerIndex >= q.length - 1;
  if (atEnd && !manual && libraryState.repeat === 'off') return;
  const nextIdx = (libraryState.playerIndex + 1) % q.length;
  libraryState.playerIndex = nextIdx;
  playAudioTrack(q[nextIdx]);
}

function playPrevTrack() {
  const q = libraryState.playerQueue;
  if (!q.length) return;
  if (audioPlayerEl.currentTime > 4) {
    audioPlayerEl.currentTime = 0;
    return;
  }
  const prevIdx = (libraryState.playerIndex - 1 + q.length) % q.length;
  libraryState.playerIndex = prevIdx;
  playAudioTrack(q[prevIdx]);
}

playerNextBtn.addEventListener('click', () => playNextTrack(true));
playerPrevBtn.addEventListener('click', playPrevTrack);
if (npNextBtn) npNextBtn.addEventListener('click', () => playNextTrack(true));
if (npPrevBtn) npPrevBtn.addEventListener('click', playPrevTrack);

function toggleShuffle() {
  libraryState.shuffle = !libraryState.shuffle;
  syncRepeatShuffleUI();
}
if (playerShuffleBtn) playerShuffleBtn.addEventListener('click', toggleShuffle);
if (npShuffleBtn) npShuffleBtn.addEventListener('click', toggleShuffle);

if (npRepeatBtn) {
  npRepeatBtn.addEventListener('click', () => {
    const order = ['off', 'all', 'one'];
    libraryState.repeat = order[(order.indexOf(libraryState.repeat) + 1) % order.length];
    syncRepeatShuffleUI();
  });
}

if (playerTrackOpen) playerTrackOpen.addEventListener('click', openNowPlayingModal);
if (playerExpandBtn) playerExpandBtn.addEventListener('click', openNowPlayingModal);
if (npCloseBtn) npCloseBtn.addEventListener('click', closeNowPlayingModal);
if (npDlQuickBtn) npDlQuickBtn.addEventListener('click', () => {
  if (libraryState.currentTrack) openQuickDownload(libraryState.currentTrack);
});
if (npDlMp3Btn) npDlMp3Btn.addEventListener('click', () => {
  const t = libraryState.currentTrack;
  closeNowPlayingModal();
  if (t) triggerQuickLibraryDownload(t, 'mp3');
});
if (npDlMp4Btn) npDlMp4Btn.addEventListener('click', () => {
  const t = libraryState.currentTrack;
  closeNowPlayingModal();
  if (t) triggerQuickLibraryDownload(t, 'mp4');
});
if (npWatchBtn) npWatchBtn.addEventListener('click', () => {
  if (!libraryState.currentTrack) return;
  const resumeAt = audioPlayerEl.currentTime || 0;
  closeNowPlayingModal();
  watchVideoTrack(libraryState.currentTrack, libraryState.playerQueue, resumeAt);
});

playerWatchBtn.addEventListener('click', () => {
  if (!libraryState.currentTrack) return;
  watchVideoTrack(libraryState.currentTrack, libraryState.playerQueue, audioPlayerEl.currentTime || 0);
});
playerDlBtn.addEventListener('click', () => {
  if (libraryState.currentTrack) openQuickDownload(libraryState.currentTrack);
});

/* Cinema Video Theater Modal */
function syncVideoQualityUI() {
  if (!vModalQualityBar) return;
  vModalQualityBar.querySelectorAll('[data-vq]').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.vq) === libraryState.videoQuality);
  });
}

function renderVideoUpNext(activeTrack, list) {
  if (!vModalUpNextList) return;
  const srcList = (Array.isArray(list) && list.length)
    ? list
    : (libraryState.trendingVideos?.length ? libraryState.trendingVideos : libraryState.playerQueue || []);
  libraryState.videoQueue = srcList;
  libraryState.videoIndex = srcList.findIndex(v => v.id === activeTrack.id);
  vModalUpNextList.innerHTML = '';
  for (const v of srcList) {
    const row = document.createElement('div');
    row.className = `upnext-item ${v.id === activeTrack.id ? 'active' : ''}`;
    row.innerHTML = `
      <img src="${escapeHtml(v.thumbnail)}" alt="" loading="lazy" />
      <div class="upnext-meta">
        <div class="upnext-title">${escapeHtml(v.title)}</div>
        <div class="upnext-sub">${escapeHtml(v.author)} • ${escapeHtml(v.duration || '--:--')}</div>
      </div>
    `;
    row.addEventListener('click', () => watchVideoTrack(v, srcList));
    vModalUpNextList.appendChild(row);
  }
  if (vModalPrev) vModalPrev.disabled = srcList.length <= 1;
  if (vModalNext) vModalNext.disabled = srcList.length <= 1;
}

function watchVideoTrack(track, videoQueue = null, startSeconds = 0, autoPlay = true) {
  if (!track || !track.id) return;
  if (!audioPlayerEl.paused) audioPlayerEl.pause();

  libraryState.currentModalTrack = track;
  vModalTitle.textContent = track.title || 'Music Video';
  vModalArtist.textContent = `${track.author || 'YouTube'} • ${track.duration || ''} • ${libraryState.videoQuality}p`;
  if (vModalLoaderText) vModalLoaderText.textContent = `Buffering ${libraryState.videoQuality}p stream…`;
  vModalLoader.classList.remove('hidden');
  videoModal.classList.remove('hidden');
  syncVideoQualityUI();
  renderVideoUpNext(track, videoQueue || libraryState.videoQueue);

  pendingVideoSeekTime = startSeconds > 0.5 ? startSeconds : 0;
  modalVideoEl.src = `/api/stream?id=${encodeURIComponent(track.id)}&type=video&q=${libraryState.videoQuality}`;
  if (pendingVideoSeekTime > 0) {
    modalVideoEl.addEventListener('loadedmetadata', () => {
      try { modalVideoEl.currentTime = pendingVideoSeekTime; } catch {}
      pendingVideoSeekTime = 0;
    }, { once: true });
  }
  if (autoPlay) {
    modalVideoEl.play().catch(() => {
      attachGestureAutoResume(modalVideoEl);
    });
  }
  savePlaybackState(true);

  if (libraryState.videoQuality <= 480 && (libraryState.videoQueue || []).length > 1) {
    const vq = libraryState.videoQueue;
    const vIdx = libraryState.videoIndex >= 0 ? libraryState.videoIndex : 0;
    const upcomingVids = [vq[(vIdx + 1) % vq.length], vq[(vIdx + 2) % vq.length]].filter(x => x && x.id !== track.id);
    prefetchStreams(upcomingVids, 'video');
  }
}

modalVideoEl.addEventListener('play', () => savePlaybackState(true));
modalVideoEl.addEventListener('pause', () => savePlaybackState(true));
modalVideoEl.addEventListener('timeupdate', () => savePlaybackState(false));

function playAdjacentVideo(step) {
  const q = libraryState.videoQueue || [];
  if (!q.length) return;
  const idx = libraryState.videoIndex >= 0 ? libraryState.videoIndex : 0;
  const nextIdx = (idx + step + q.length) % q.length;
  watchVideoTrack(q[nextIdx], q);
}

if (vModalPrev) vModalPrev.addEventListener('click', () => playAdjacentVideo(-1));
if (vModalNext) vModalNext.addEventListener('click', () => playAdjacentVideo(1));
modalVideoEl.addEventListener('ended', () => {
  if ((libraryState.videoQueue || []).length > 1) playAdjacentVideo(1);
});

if (vModalQualityBar) {
  vModalQualityBar.querySelectorAll('[data-vq]').forEach(btn => {
    btn.addEventListener('click', () => {
      const q = parseInt(btn.dataset.vq, 10) || 480;
      if (q === libraryState.videoQuality) return;
      libraryState.videoQuality = q;
      syncVideoQualityUI();
      if (libraryState.currentModalTrack) {
        const resumeAt = modalVideoEl.currentTime || 0;
        watchVideoTrack(libraryState.currentModalTrack, libraryState.videoQueue, resumeAt);
      }
    });
  });
}

if (vModalToAudio) {
  vModalToAudio.addEventListener('click', () => {
    const t = libraryState.currentModalTrack;
    const resumeAt = modalVideoEl.currentTime || 0;
    closeVideoModal();
    if (t) playAudioTrack(t, null, resumeAt);
  });
}

modalVideoEl.addEventListener('canplay', () => {
  vModalLoader.classList.add('hidden');
});

function closeVideoModal() {
  modalVideoEl.pause();
  modalVideoEl.removeAttribute('src');
  modalVideoEl.load();
  videoModal.classList.add('hidden');
  savePlaybackState(true);
}
vModalClose.addEventListener('click', closeVideoModal);
videoModal.addEventListener('click', e => {
  if (e.target === videoModal) closeVideoModal();
});

vModalDlMp4.addEventListener('click', () => {
  const t = libraryState.currentModalTrack;
  closeVideoModal();
  if (t) triggerQuickLibraryDownload(t, 'mp4');
});
vModalDlMp3.addEventListener('click', () => {
  const t = libraryState.currentModalTrack;
  closeVideoModal();
  if (t) triggerQuickLibraryDownload(t, 'mp3');
});
vModalOpenDownloader.addEventListener('click', () => {
  const t = libraryState.currentModalTrack;
  closeVideoModal();
  if (t) openTrackInDownloader(t);
});

/* Quick Library Download Modal & Downloader Bridge */
function openQuickDownload(track) {
  libraryState.currentQuickTrack = track;
  qDlTitle.textContent = track.title || 'Download Track';
  qDlArtist.textContent = `${track.author || 'YouTube'} • ${track.duration || ''}`;
  quickDlModal.classList.remove('hidden');
}
function closeQuickDownload() {
  quickDlModal.classList.add('hidden');
}
qDlClose.addEventListener('click', closeQuickDownload);
quickDlModal.addEventListener('click', e => {
  if (e.target === quickDlModal) closeQuickDownload();
});

qDlMp3High.addEventListener('click', () => {
  const t = libraryState.currentQuickTrack;
  closeQuickDownload();
  if (t) triggerQuickLibraryDownload(t, 'mp3');
});
qDlMp4Hd.addEventListener('click', () => {
  const t = libraryState.currentQuickTrack;
  closeQuickDownload();
  if (t) triggerQuickLibraryDownload(t, 'mp4');
});
qDlOpenStudio.addEventListener('click', () => {
  const t = libraryState.currentQuickTrack;
  closeQuickDownload();
  if (t) openTrackInDownloader(t);
});

function openTrackInDownloader(track) {
  navigateTo('downloader');
  urlInput.value = track.url;
  syncClearBtn();
  fetchVideo(track.url);
}

function triggerQuickLibraryDownload(track, format) {
  navigateTo('downloader');
  restoredSection.classList.remove('hidden');
  const domId = `quick-${Date.now()}-${track.id}`;
  const card = document.createElement('div');
  card.className = 'restored-card';
  const label = format === 'mp3' ? 'MP3 320kbps' : 'MP4 720p HD';
  card.innerHTML = `
    <div class="restored-title">${escapeHtml(label)}: ${escapeHtml(track.title)}</div>
    ${progressDrawerHtml(domId)}
  `;
  restoredList.prepend(card);

  runJobWithControls({
    domId,
    label,
    url: track.url,
    title: track.title,
    thumbnail: track.thumbnail,
    endpoint: '/api/prepare',
    payload: {
      url: track.url,
      format,
      bitrate: format === 'mp3' ? 320 : null,
      maxHeight: format === 'mp4' ? 720 : null,
      muxed: false,
      title: track.title,
      author: track.author || 'YouTube',
      thumbnail: track.thumbnail || '',
      durationSeconds: track.durationSeconds || 0,
    },
    onBtnState: () => {},
  });
}

/* Infinite Scroll Sentinels & Full Session Restore Across Refresh */
attachInfiniteScroll(collectionLoadMore, loadMoreCollection);
attachInfiniteScroll(libSearchLoadMore, loadMoreSearch);
attachInfiniteScroll(libSongsLoadMore, () => loadMoreTrending('songs'));
attachInfiniteScroll(libVideosLoadMore, () => loadMoreTrending('videos'));

let scrollSaveTimer = null;
window.addEventListener('scroll', () => {
  if (isRestoringAppSession) return;
  clearTimeout(scrollSaveTimer);
  scrollSaveTimer = setTimeout(() => saveNavState({ scrollY: window.scrollY }), 250);
}, { passive: true });

window.addEventListener('beforeunload', () => {
  saveNavState({ scrollY: window.scrollY });
  savePlaybackState(true);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    saveNavState({ scrollY: window.scrollY });
    savePlaybackState(true);
  }
});

async function restoreAppSession() {
  isRestoringAppSession = true;
  const nav = readStorageJson(NAV_STATE_KEY);
  const pb = readStorageJson(PLAYBACK_STATE_KEY);
  try {
    if (nav && nav.page && nav.page !== 'home') {
      navigateTo(nav.page);
    } else if (nav && nav.page === 'home') {
      if (nav.libView === 'collection' && nav.colType && nav.colId) {
        if (nav.colType === 'category') syncGenrePill(nav.colId);
        await openCollection(nav.colType, nav.colId, false);
      } else if (nav.libView === 'search' && nav.searchQuery) {
        libSearchInput.value = nav.searchQuery;
        syncLibClear();
        libraryState.searchType = nav.searchType || 'songs';
        if (libSearchFilterBar) {
          libSearchFilterBar.querySelectorAll('[data-stype]').forEach(b =>
            b.classList.toggle('active', b.dataset.stype === libraryState.searchType));
        }
        await runLibrarySearch(nav.searchQuery);
      }
    }

    if (pb && pb.track && pb.track.id) {
      libraryState.shuffle = !!pb.shuffle;
      libraryState.repeat = ['off', 'all', 'one'].includes(pb.repeat) ? pb.repeat : 'off';
      if ([360, 480, 720, 1080].includes(Number(pb.videoQuality))) {
        libraryState.videoQuality = Number(pb.videoQuality);
      }
      syncRepeatShuffleUI();

      if (pb.mode === 'video' && pb.videoModalOpen) {
        watchVideoTrack(pb.track, pb.videoQueue, pb.time || 0, !pb.paused);
      } else if (pb.mode === 'audio') {
        playAudioTrack(pb.track, pb.queue, pb.time || 0, !pb.paused);
        if (pb.nowPlayingOpen) openNowPlayingModal();
      }
    }

    if (nav && nav.scrollY > 40) {
      setTimeout(() => window.scrollTo({ top: nav.scrollY, behavior: 'auto' }), 120);
    }
  } finally {
    isRestoringAppSession = false;
  }
}

initLibrary();
restoreAppSession();
