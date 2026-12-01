const express = require('express');
const ytDlp = require('yt-dlp-exec');
const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const archiver = require('archiver');
const { ZipArchive } = archiver;
const selfsigned = require('selfsigned');
const { spawn } = require('child_process');

const ytDlpBin = require('yt-dlp-exec/src/constants').YOUTUBE_DL_PATH;
const ffmpegBin = ffmpegInstaller.path;

const TEMP_ROOT = path.join(os.tmpdir(), 'ytgrab-downloads');
const STREAM_CACHE_DIR = path.join(TEMP_ROOT, '_stream_cache');
const LIB_CACHE_PATH = path.join(__dirname, 'library-cache.json');
const IS_CLOUD_HOST = Boolean(
  process.env.RENDER ||
  process.env.RAILWAY_ENVIRONMENT ||
  process.env.KOYEB_PUBLIC_DOMAIN ||
  process.env.FLY_APP_NAME ||
  process.env.VERCEL ||
  process.env.NODE_ENV === 'production'
);
const COOKIES_PATH = IS_CLOUD_HOST
  ? path.join(TEMP_ROOT, 'cookies.txt')
  : path.join(__dirname, 'cookies.txt');
const ADMIN_SECRET = process.env.ADMIN_SECRET || '';
const CERT_DIR = path.join(__dirname, '.certs');
fs.mkdirSync(TEMP_ROOT, { recursive: true });
fs.mkdirSync(STREAM_CACHE_DIR, { recursive: true });

if (process.env.COOKIES_TXT && process.env.COOKIES_TXT.trim()) {
  try { fs.writeFileSync(COOKIES_PATH, process.env.COOKIES_TXT.trim() + '\n', 'utf8'); } catch {}
} else if (process.env.COOKIES_BASE64 && process.env.COOKIES_BASE64.trim()) {
  try {
    const decoded = Buffer.from(process.env.COOKIES_BASE64.trim(), 'base64').toString('utf8');
    if (decoded.trim()) fs.writeFileSync(COOKIES_PATH, decoded.trim() + '\n', 'utf8');
  } catch {}
}

const JOB_TTL_MS = 30 * 60 * 1000;
const LIB_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const STREAM_URL_TTL_MS = 25 * 60 * 1000;
const MAX_AUTO_RETRIES = 60;
const jobs = new Map();
const libCache = new Map();
const libInFlight = new Map();
const libContCache = new Map();
const streamUrlCache = new Map();
const streamUrlInFlight = new Map();
const videoUrlCache = new Map();
const videoUrlInFlight = new Map();
const videoStreamInFlight = new Map();

const INNERTUBE_AGENT = new https.Agent({ keepAlive: true, maxSockets: 16 });
const STREAM_PROXY_AGENT = new https.Agent({ keepAlive: true, maxSockets: 24 });
const ANDROID_STREAM_UA = 'com.google.android.youtube/19.29.37 (Linux; U; Android 14)';

const PORT = Number(process.env.PORT) || 4000;
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 4443;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

cleanupStaleTempDirs();
setInterval(cleanupStaleTempDirs, 2 * 60 * 1000).unref();

function isLocalAdminRequest(req) {
  const secret = String(req.headers['x-admin-secret'] || '');
  if (ADMIN_SECRET && secret === ADMIN_SECRET) return true;
  if (IS_CLOUD_HOST || req.headers['x-forwarded-for']) return false;
  const ip = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
  return ip === '127.0.0.1' || ip === '::1' || ip.startsWith('10.') || ip.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'DhunVault', uptime: Math.round(process.uptime()) });
});

// ── /api/settings (Cookies + Network/HTTPS Info) ───────────────────────────
app.get('/api/settings', (req, res) => {
  const hasCookies = fs.existsSync(COOKIES_PATH) && fs.statSync(COOKIES_PATH).size > 0;
  const cookiesLines = hasCookies
    ? fs.readFileSync(COOKIES_PATH, 'utf8').split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#')).length
    : 0;
  const localAllowed = isLocalAdminRequest(req);
  const lanIps = localAllowed && !IS_CLOUD_HOST ? getLanIPs() : [];
  res.json({
    hasCookies,
    cookiesLines,
    cookiesEditable: localAllowed,
    httpPort: PORT,
    httpsPort: HTTPS_PORT,
    lanUrls: lanIps.map(ip => `http://${ip}:${PORT}`),
    httpsLanUrls: lanIps.map(ip => `https://${ip}:${HTTPS_PORT}`),
  });
});

app.post('/api/settings/cookies', (req, res) => {
  if (!isLocalAdminRequest(req)) {
    return res.status(403).json({ error: 'Public host: configure COOKIES_TXT env variable or supply x-admin-secret.' });
  }
  const { content } = req.body || {};
  if (!content || typeof content !== 'string' || !content.trim()) {
    return res.status(400).json({ error: 'Please paste valid Netscape cookies.txt content.' });
  }
  fs.writeFileSync(COOKIES_PATH, content.trim() + '\n', 'utf8');
  const lines = content.split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#')).length;
  res.json({ ok: true, hasCookies: true, cookiesLines: lines });
});

app.delete('/api/settings/cookies', (req, res) => {
  if (!isLocalAdminRequest(req)) {
    return res.status(403).json({ error: 'Public host: cookie modification disabled without admin secret.' });
  }
  if (fs.existsSync(COOKIES_PATH)) fs.rmSync(COOKIES_PATH, { force: true });
  res.json({ ok: true, hasCookies: false, cookiesLines: 0 });
});

// ── Search & Library Ranking Helper ────────────────────────────────────────
const OFFICIAL_LABEL_RE = /(t-series|sony music|saregama|tips\b|zee music|wave music|yrf|speed records|eros now|vyrloriginals|desi music|white hill|geet mp3|- topic|vevo|official\s*(video|audio|music|song|lyric))/i;
const MIX_TITLE_RE = /(\bjukebox\b|\bmashup\b|\bnon[\s-]*stop\b|\bplaylist\b|\bcompilation\b|\bback\s*to\s*back\b|\bfull\s*album\b|\bmega\s*mix\b|\b1\s*hour\b|\b2\s*hours?\b|\btop\s*\d+\s*songs\b|\bbest\s*of\b.*\bsongs\b)/i;

function rankSearchEntries(entries, mode = 'all') {
  const seen = new Set();
  const mapped = [];
  for (const e of entries) {
    if (!e || !e.id || seen.has(e.id)) continue;
    if (e.title === '[Deleted video]' || e.title === '[Private video]') continue;
    seen.add(e.id);
    const dur = Number(e.duration) || 0;
    if (dur <= 0 || e.live_status === 'is_live') continue;
    const thumbs = Array.isArray(e.thumbnails) ? e.thumbnails : [];
    const thumb = thumbs.length
      ? (thumbs[thumbs.length - 1].url || thumbs[0].url)
      : `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`;
    const title = e.title || 'YouTube Video';
    const author = e.uploader || e.channel || 'YouTube';
    const isMix = dur > 720 || MIX_TITLE_RE.test(title);
    const isShort = dur < 45;
    const isOfficial = OFFICIAL_LABEL_RE.test(`${author} ${title}`);
    const isVideoLike = /(official\s*video|music\s*video|\b4k\b|\bfull\s*video\b)/i.test(title);

    let score = 0;
    if (dur >= 90 && dur <= 480) score += 50;
    else if (dur >= 45 && dur <= 720) score += 20;
    if (isOfficial) score += 35;
    if (isMix) score -= 70;
    if (isShort) score -= 60;
    if (mode === 'videos' && isVideoLike) score += 25;
    if (mode === 'mixes' && isMix) score += 120;

    mapped.push({
      id: e.id,
      url: `https://www.youtube.com/watch?v=${e.id}`,
      title,
      author,
      duration: formatDuration(dur),
      durationSeconds: dur,
      views: e.view_count ? Number(e.view_count).toLocaleString() : null,
      thumbnail: thumb,
      isMix,
      _score: score,
    });
  }

  let filtered = mapped;
  if (mode === 'songs' || mode === 'videos') {
    const singles = mapped.filter(item => !item.isMix && item.durationSeconds >= 45);
    if (singles.length >= 4) filtered = singles;
  } else if (mode === 'mixes') {
    const mixes = mapped.filter(item => item.isMix || item.durationSeconds > 540);
    if (mixes.length > 0) filtered = mixes;
  }

  filtered.sort((a, b) => b._score - a._score);
  return filtered.map(({ _score, ...item }) => item);
}

const PAGE_QUERY_MODIFIERS = [
  '',
  'official song video',
  'lyrical video',
  'full audio song',
  'superhit track',
  'best melody',
  'unplugged version',
  'new hit release',
  'evergreen classic',
  'top trending',
];

function getPagedQuery(baseQuery, page) {
  if (page <= 1) return baseQuery;
  const idx = (page - 1) % PAGE_QUERY_MODIFIERS.length;
  const cycle = Math.floor((page - 1) / PAGE_QUERY_MODIFIERS.length);
  const mod = PAGE_QUERY_MODIFIERS[idx] || 'hit song';
  const extra = cycle > 0 ? ` mix ${cycle + 1}` : '';
  return `${baseQuery} ${mod}${extra}`.trim();
}

// ── /api/search (Built-in YouTube Search with Pagination) ──────────────────
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Please enter a search query.' });

  const count = Math.min(28, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const mode = ['songs', 'videos', 'mixes', 'all'].includes(req.query.type) ? req.query.type : 'all';

  try {
    const queryForPage = getPagedQuery(q, page);
    const contBase = `s_${q.toLowerCase()}`;
    let results = await fetchLibrarySearch(
      `search_${mode}_${page}_${contBase}`,
      queryForPage,
      count,
      mode,
      { baseKey: contBase, page }
    );

    // If page 1 singles filtered too aggressively, top up silently using continuation p2 and point p2 cache forward
    if (page === 1 && results.length < 12 && (mode === 'songs' || mode === 'videos')) {
      const extra = await fetchLibrarySearch(
        `search_${mode}_1b_${contBase}`,
        getPagedQuery(q, 2),
        count,
        mode,
        { baseKey: contBase, page: 2 }
      );
      const seen = new Set(results.map(r => r.id));
      for (const item of extra) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          results.push(item);
        }
      }
      results = results.slice(0, count);
      libCache.set(`search_${mode}_1_${contBase}`, { ts: Date.now(), items: results });
      const p3Cont = libContCache.get(`${contBase}_p3`);
      if (p3Cont) libContCache.set(`${contBase}_p2`, p3Cont);
    }

    res.json({ query: q, type: mode, page, hasMore: results.length > 0, results });
  } catch (err) {
    console.error('[search error]', err.message);
    res.status(500).json({ error: 'Search failed. ' + cleanYtDlpError(err.message) });
  }
});

// ── Music & Video Library Catalog + Streaming ──────────────────────────────
const LIBRARY_CATEGORIES = [
  { id: 'bollywood', name: 'Bollywood Hits', subtitle: 'Chart-topping Hindi songs', icon: 'fa-solid fa-fire', gradient: 'linear-gradient(135deg, #ec4899, #8b5cf6)', query: 'Arijit Singh Shreya Ghoshal bollywood hit song official', mediaType: 'audio' },
  { id: 'bhojpuri', name: 'Bhojpuri Dhamaka', subtitle: 'Trending Bhojpuri songs & hits', icon: 'fa-solid fa-music', gradient: 'linear-gradient(135deg, #f59e0b, #ef4444)', query: 'new bhojpuri hit song official wave music', mediaType: 'audio' },
  { id: 'punjabi', name: 'Punjabi Beats', subtitle: 'High-energy Punjabi hits', icon: 'fa-solid fa-bolt', gradient: 'linear-gradient(135deg, #f97316, #ef4444)', query: 'Diljit Dosanjh Karan Aujla punjabi official song', mediaType: 'audio' },
  { id: 'romantic', name: 'Romantic Vibes', subtitle: 'Soulful love melodies', icon: 'fa-solid fa-heart', gradient: 'linear-gradient(135deg, #f43f5e, #be185d)', query: 'hindi romantic love song lyrical official', mediaType: 'audio' },
  { id: 'lofi', name: 'Lo-Fi & Chill', subtitle: 'Late-night relaxing beats', icon: 'fa-solid fa-moon', gradient: 'linear-gradient(135deg, #06b6d4, #4f46e5)', query: 'hindi lofi slowed reverb song', mediaType: 'audio' },
  { id: 'party', name: 'Party & DJ', subtitle: 'Club & dance floor anthems', icon: 'fa-solid fa-compact-disc', gradient: 'linear-gradient(135deg, #a855f7, #ec4899)', query: 'bollywood punjabi dance party song official', mediaType: 'audio' },
  { id: 'workout', name: 'Workout & Gym', subtitle: 'Power tracks & bass drops', icon: 'fa-solid fa-dumbbell', gradient: 'linear-gradient(135deg, #10b981, #059669)', query: 'punjabi workout motivation song official', mediaType: 'audio' },
  { id: 'devotional', name: 'Bhakti & Sufi', subtitle: 'Peaceful bhajans & sufi', icon: 'fa-solid fa-om', gradient: 'linear-gradient(135deg, #f59e0b, #d97706)', query: 'hindi bhajan sufi song official', mediaType: 'audio' },
  { id: 'english', name: 'Global Pop', subtitle: 'International chart hits', icon: 'fa-solid fa-globe', gradient: 'linear-gradient(135deg, #3b82f6, #6366f1)', query: 'top english pop hit song official', mediaType: 'audio' },
  { id: 'videos4k', name: 'Music Videos', subtitle: 'HD & 4K official videos', icon: 'fa-solid fa-film', gradient: 'linear-gradient(135deg, #7c3aed, #db2777)', query: 'official 4k music video bollywood', mediaType: 'video' },
];

const LIBRARY_ARTISTS = [
  { id: 'arijit', name: 'Arijit Singh', genre: 'Romantic • Bollywood', query: 'Arijit Singh hit song official', color: '#8b5cf6' },
  { id: 'shreya', name: 'Shreya Ghoshal', genre: 'Melodic • Playback', query: 'Shreya Ghoshal hit song official', color: '#ec4899' },
  { id: 'pawan', name: 'Pawan Singh', genre: 'Bhojpuri • Superstar', query: 'Pawan Singh bhojpuri song official', color: '#f59e0b' },
  { id: 'khesari', name: 'Khesari Lal Yadav', genre: 'Bhojpuri • Trending', query: 'Khesari Lal Yadav bhojpuri song official', color: '#ef4444' },
  { id: 'diljit', name: 'Diljit Dosanjh', genre: 'Punjabi • Pop', query: 'Diljit Dosanjh hit song official', color: '#f97316' },
  { id: 'apdhillon', name: 'AP Dhillon', genre: 'Punjabi • Urban', query: 'AP Dhillon hit song official', color: '#06b6d4' },
  { id: 'atif', name: 'Atif Aslam', genre: 'Soul • Classics', query: 'Atif Aslam hit song official', color: '#10b981' },
  { id: 'jubin', name: 'Jubin Nautiyal', genre: 'Romantic • Sufi', query: 'Jubin Nautiyal hit song official', color: '#f43f5e' },
  { id: 'alan', name: 'Alan Walker', genre: 'EDM • Electronic', query: 'Alan Walker official song', color: '#3b82f6' },
  { id: 'weeknd', name: 'The Weeknd', genre: 'Pop • R&B', query: 'The Weeknd official music video', color: '#a855f7' },
];

const LIBRARY_ALBUMS = [
  { id: 'arijit-love', title: 'Arijit Love Anthems', subtitle: 'Best Romantic Collection • MP3 / Video', query: 'Arijit Singh romantic love song official', gradient: 'linear-gradient(135deg, #7c3aed, #ec4899)' },
  { id: 'bhojpuri-hits', title: 'Bhojpuri Chartbusters', subtitle: 'Top Bhojpuri Party & Love Hits', query: 'superhit bhojpuri song official video', gradient: 'linear-gradient(135deg, #f59e0b, #ef4444)' },
  { id: 'evergreen-90s', title: '90s Evergreen Classics', subtitle: 'Timeless Bollywood Gold', query: '90s bollywood evergreen hit song official', gradient: 'linear-gradient(135deg, #d97706, #dc2626)' },
  { id: 'midnight-lofi', title: 'Midnight Lo-Fi Sessions', subtitle: 'Slowed + Reverb & Chill', query: 'hindi slowed reverb lofi song', gradient: 'linear-gradient(135deg, #0f766e, #2563eb)' },
  { id: 'party-bangers', title: 'Party & Club Bangers', subtitle: 'Dance Floor & DJ Hits', query: 'bollywood punjabi party dance song official', gradient: 'linear-gradient(135deg, #db2777, #9333ea)' },
  { id: 'punjabi-highway', title: 'Punjabi Highway Mix', subtitle: 'Bass Boosted Drive Hits', query: 'new punjabi car drive song official', gradient: 'linear-gradient(135deg, #ea580c, #eab308)' },
  { id: 'visual-4k', title: '4K Visual Showcase', subtitle: 'Ultra HD Music Videos', query: '4k music video official bollywood', gradient: 'linear-gradient(135deg, #4f46e5, #06b6d4)' },
];

loadLibraryCacheFromDisk();

app.get('/api/library', async (req, res) => {
  try {
    const [trendingRaw, trendingVideos, artistThumbs] = await Promise.all([
      fetchLibrarySearch('trending_songs', 'Arijit Singh Shreya Ghoshal bollywood official song', 16, 'songs'),
      fetchLibrarySearch('trending_videos', 'official 4k music video hindi punjabi', 12, 'videos'),
      Promise.all(LIBRARY_ARTISTS.map(a =>
        fetchLibrarySearch(`artist_${a.id}`, a.query, 8, 'songs')
          .then(list => ({ ...a, image: list[0]?.thumbnail || '' }))
          .catch(() => ({ ...a, image: '' }))
      )),
    ]);

    const albumsWithArt = await Promise.all(LIBRARY_ALBUMS.map(alb =>
      fetchLibrarySearch(`album_${alb.id}`, alb.query, 8, 'songs')
        .then(list => ({ ...alb, image: list[0]?.thumbnail || '', trackCount: list.length }))
        .catch(() => ({ ...alb, image: '', trackCount: 0 }))
    ));

    // Guarantee crisp single tracks in trendingSongs using cached artist/album pools if needed
    const seenIds = new Set(trendingRaw.map(t => t.id));
    const trendingSongs = [...trendingRaw];
    if (trendingSongs.length < 16) {
      const pools = ['album_party-bangers', 'album_arijit-love', 'artist_arijit', 'artist_diljit'];
      for (const key of pools) {
        for (const item of (libCache.get(key)?.items || [])) {
          if (!seenIds.has(item.id) && !item.isMix) {
            seenIds.add(item.id);
            trendingSongs.push(item);
            if (trendingSongs.length >= 16) break;
          }
        }
        if (trendingSongs.length >= 16) break;
      }
    }

    res.json({
      brand: 'DhunVault',
      featured: albumsWithArt[0] || null,
      categories: LIBRARY_CATEGORIES,
      artists: artistThumbs,
      albums: albumsWithArt,
      trendingSongs,
      trendingVideos,
    });
  } catch (err) {
    console.error('[library error]', err.message);
    res.status(500).json({ error: 'Could not load music library.' });
  }
});

app.get('/api/library/trending', async (req, res) => {
  const kind = req.query.kind === 'videos' ? 'videos' : 'songs';
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const baseQuery = kind === 'videos'
    ? 'official 4k music video hindi punjabi'
    : 'Arijit Singh Shreya Ghoshal bollywood official song';
  try {
    const q = getPagedQuery(baseQuery, page);
    const tracks = await fetchLibrarySearch(`trending_${kind}_p${page}`, q, 16, kind, { baseKey: `trending_${kind}`, page });
    res.json({ kind, page, hasMore: tracks.length > 0, tracks });
  } catch (err) {
    res.status(500).json({ error: 'Could not load more tracks. ' + cleanYtDlpError(err.message) });
  }
});

app.get('/api/library/collection', async (req, res) => {
  const { type, id } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  let meta = null;
  if (type === 'category') meta = LIBRARY_CATEGORIES.find(c => c.id === id);
  else if (type === 'artist') meta = LIBRARY_ARTISTS.find(a => a.id === id);
  else if (type === 'album') meta = LIBRARY_ALBUMS.find(a => a.id === id);

  if (!meta) return res.status(404).json({ error: 'Collection not found.' });

  try {
    const mode = meta.mediaType === 'video' ? 'videos' : 'songs';
    const qForPage = getPagedQuery(meta.query, page);
    const contBase = `col_${type}_${id}`;
    const cacheKey = page === 1 ? `${type}_${id}` : `${type}_${id}_p${page}`;
    let tracks = await fetchLibrarySearch(cacheKey, qForPage, 20, mode, { baseKey: contBase, page });

    if (page === 1 && tracks.length < 14) {
      const extra = await fetchLibrarySearch(`${type}_${id}_1b`, getPagedQuery(meta.query, 2), 20, mode, { baseKey: contBase, page: 2 });
      const seen = new Set(tracks.map(t => t.id));
      for (const item of extra) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          tracks.push(item);
        }
      }
      tracks = tracks.slice(0, 20);
      libCache.set(cacheKey, { ts: Date.now(), items: tracks });
      const p3Cont = libContCache.get(`${contBase}_p3`);
      if (p3Cont) libContCache.set(`${contBase}_p2`, p3Cont);
    }

    res.json({
      type,
      id,
      page,
      hasMore: tracks.length > 0,
      title: meta.name || meta.title,
      subtitle: meta.subtitle || meta.genre || 'Curated Mix',
      gradient: meta.gradient || `linear-gradient(135deg, ${meta.color || '#7c3aed'}, #4f46e5)`,
      image: tracks[0]?.thumbnail || '',
      mediaType: meta.mediaType || 'audio',
      tracks,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load collection. ' + cleanYtDlpError(err.message) });
  }
});

// ── /api/stream & /api/stream/prefetch (Instant Range Proxy + Multi-Quality Video) ─
app.post('/api/stream/prefetch', (req, res) => {
  const { ids, mode } = req.body || {};
  const list = Array.isArray(ids)
    ? ids.map(id => String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20)).filter(Boolean).slice(0, 3)
    : [];
  const kind = mode === 'video' ? 'video' : 'audio';
  res.json({ queued: list.length });
  if (!list.length) return;

  // Resolve gently in background without delaying HTTP response
  (async () => {
    for (const id of list) {
      const ytUrl = `https://www.youtube.com/watch?v=${id}`;
      try {
        if (kind === 'video') await resolveVideoStreamUrl(id, ytUrl, false);
        else await resolveAudioStreamUrl(id, ytUrl, false);
      } catch {}
    }
  })();
});

app.get('/api/stream', async (req, res) => {
  const videoId = String(req.query.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
  const type = req.query.type === 'video' ? 'video' : 'audio';
  const quality = [360, 480, 720, 1080].includes(parseInt(req.query.q, 10)) ? parseInt(req.query.q, 10) : 480;
  if (!videoId) return res.status(400).json({ error: 'Missing video id.' });

  const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;

  if (type === 'video') {
    const cachedFile = path.join(STREAM_CACHE_DIR, `${videoId}-${quality}.mp4`);
    if (fs.existsSync(cachedFile) && fs.statSync(cachedFile).size > 10000) {
      try { fs.utimesSync(cachedFile, new Date(), new Date()); } catch {}
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      return res.sendFile(cachedFile);
    }

    // Fast instant progressive MP4 Range Proxy for 360p/480p (no 30s wait!)
    if (quality <= 480) {
      try {
        const directUrl = await resolveVideoStreamUrl(videoId, ytUrl, false);
        return proxyUpstreamRange(
          req,
          res,
          directUrl,
          'video/mp4',
          ANDROID_STREAM_UA,
          () => resolveVideoStreamUrl(videoId, ytUrl, true)
        );
      } catch {}
    }

    try {
      const mp4Path = await ensureCachedVideoStream(videoId, ytUrl, quality);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      return res.sendFile(mp4Path);
    } catch (err) {
      console.error('[stream video error]', err.message);
      if (!res.headersSent) return res.status(500).json({ error: 'Could not stream video.' });
    }
    return;
  }

  // Audio Range Proxy (instant playback + full scrubbing)
  try {
    const mediaUrl = await resolveAudioStreamUrl(videoId, ytUrl, false);
    proxyUpstreamRange(
      req,
      res,
      mediaUrl,
      'audio/mp4',
      USER_AGENT,
      () => resolveAudioStreamUrl(videoId, ytUrl, true)
    );
  } catch (err) {
    console.error('[stream audio error]', err.message);
    if (!res.headersSent) res.status(500).json({ error: 'Could not stream audio.' });
  }
});

// ── /api/info (Single Video + Playlist) ────────────────────────────────────
app.get('/api/info', async (req, res) => {
  const { url, mode, limit } = req.query;
  if (!url || !isYouTubeURL(url)) {
    return res.status(400).json({ error: 'Invalid YouTube URL. Please enter a valid youtube.com or youtu.be link.' });
  }

  try {
    const parsedUrl = new URL(url);
    const hasListParam = parsedUrl.searchParams.has('list');
    const isPlaylistPath = parsedUrl.pathname.toLowerCase().includes('/playlist');
    const wantPlaylist = (isPlaylistPath || hasListParam) && mode !== 'single';

    if (wantPlaylist) {
      const listId = parsedUrl.searchParams.get('list') || '';
      const isMixList = listId.startsWith('RD');
      const defaultLimit = isMixList ? 50 : 500;
      const maxItems = Math.min(1000, Math.max(1, parseInt(limit, 10) || defaultLimit));
      const plInfo = await ytDlp(url, {
        flatPlaylist: true,
        dumpSingleJson: true,
        noWarnings: true,
        playlistEnd: maxItems,
        ...getCookiesObj(),
        addHeader: [`User-Agent:${USER_AGENT}`],
      });

      const rawEntries = Array.isArray(plInfo.entries) ? plInfo.entries : [];
      if (plInfo._type === 'playlist' || rawEntries.length > 0) {
        const playable = rawEntries.filter(
          e => e && e.id && e.title !== '[Deleted video]' && e.title !== '[Private video]'
        );
        const skippedCount = rawEntries.length - playable.length;
        const items = playable.map((e, idx) => {
          const thumbs = Array.isArray(e.thumbnails) ? e.thumbnails : [];
          const thumb = thumbs.length
            ? (thumbs[thumbs.length - 1].url || thumbs[0].url)
            : `https://i.ytimg.com/vi/${e.id}/mqdefault.jpg`;
          const dur = Number(e.duration) || 0;
          return {
            index: idx + 1,
            id: e.id,
            url: `https://www.youtube.com/watch?v=${e.id}`,
            title: e.title || `Video ${idx + 1}`,
            author: e.uploader || e.channel || plInfo.uploader || plInfo.channel || 'YouTube',
            duration: dur > 0 ? formatDuration(dur) : '--:--',
            durationSeconds: dur,
            thumbnail: thumb,
          };
        });

        if (items.length === 0) {
          return res.status(404).json({ error: 'No playable videos found in this playlist.' });
        }

        return res.json({
          isPlaylist: true,
          title: plInfo.title || 'YouTube Playlist',
          author: plInfo.uploader || plInfo.channel || 'YouTube',
          count: items.length,
          skippedCount,
          hasMore: rawEntries.length >= maxItems && maxItems < 1000,
          nextLimit: Math.min(1000, maxItems + 50),
          hasVideoId: parsedUrl.searchParams.has('v'),
          items,
        });
      }
    }

    const info = await ytDlp(url, {
      dumpSingleJson: true,
      noWarnings: true,
      noPlaylist: true,
      ...getCookiesObj(),
      addHeader: [`User-Agent:${USER_AGENT}`],
    });

    const allFmts = info.formats || [];
    const duration = info.duration || 0;
    const formats = [];

    const audioFmts = allFmts.filter(
      f => f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none') && !isHlsProtocol(f.protocol)
    );
    const bestM4a = audioFmts
      .filter(f => f.ext === 'm4a' || (f.acodec && f.acodec.startsWith('mp4a')))
      .sort((a, b) => (b.abr || 0) - (a.abr || 0))[0];
    const bestAnyAudio = audioFmts
      .sort((a, b) => (b.filesize || b.filesize_approx || 0) - (a.filesize || a.filesize_approx || 0))[0];

    const primaryAudio = bestM4a || bestAnyAudio;
    const bestAudioSize = primaryAudio ? (primaryAudio.filesize || primaryAudio.filesize_approx || 0) : 0;

    const mp3Qualities = [
      { id: 'mp3-320', label: 'MP3 320kbps', quality: 'Studio Quality', bitrate: 320 },
      { id: 'mp3-256', label: 'MP3 256kbps', quality: 'High Quality', bitrate: 256 },
      { id: 'mp3-192', label: 'MP3 192kbps', quality: 'Standard HD', bitrate: 192 },
      { id: 'mp3-128', label: 'MP3 128kbps', quality: 'Compact Size', bitrate: 128 },
    ];
    for (const aq of mp3Qualities) {
      const estBytes = duration ? Math.round((aq.bitrate * 1000 / 8) * duration) : 0;
      formats.push({
        ...aq,
        type: 'audio',
        ext: 'mp3',
        audioFormatId: primaryAudio?.format_id || null,
        estimatedBytes: estBytes || null,
        approxSize: estBytes ? formatMB(estBytes) : null,
      });
    }

    if (bestM4a) {
      const m4aSize = bestM4a.filesize || bestM4a.filesize_approx || 0;
      formats.push({
        id: 'm4a-orig',
        label: 'M4A Original',
        quality: `${Math.round(bestM4a.abr || 128)}kbps AAC • Instant`,
        type: 'audio',
        ext: 'm4a',
        audioFormatId: bestM4a.format_id,
        estimatedBytes: m4aSize || null,
        approxSize: m4aSize ? formatMB(m4aSize) : null,
      });
    }

    const byHeight = new Map();
    for (const f of allFmts) {
      if (!f.vcodec || f.vcodec === 'none' || !f.height) continue;
      const existing = byHeight.get(f.height);
      if (!existing || scoreVideoFormat(f) > scoreVideoFormat(existing)) {
        byHeight.set(f.height, f);
      }
    }

    const sortedHeights = Array.from(byHeight.keys()).sort((a, b) => b - a);
    for (const height of sortedHeights) {
      const f = byHeight.get(height);
      const label = `${height}p`;
      const isMuxed = Boolean(f.acodec && f.acodec !== 'none');
      const videoSize = f.filesize || f.filesize_approx || 0;
      const totalSize = isMuxed
        ? videoSize
        : (videoSize > 0 ? videoSize + bestAudioSize : 0);

      formats.push({
        id: `mp4-${label}`,
        label: `MP4 ${label}`,
        type: 'video',
        quality: videoQualityTag(height, f.fps),
        ext: 'mp4',
        formatId: f.format_id,
        audioFormatId: primaryAudio?.format_id || null,
        muxed: isMuxed,
        estimatedBytes: totalSize || null,
        approxSize: totalSize ? formatMB(totalSize) : null,
      });
    }

    const subtitles = extractSubtitleOptions(info);
    const artist = info.artist || info.uploader || info.channel || 'YouTube';
    const album = info.album || `${info.uploader || info.channel || 'YouTube'} (YouTube)`;
    const year = info.release_year ? String(info.release_year) : (info.upload_date ? String(info.upload_date).slice(0, 4) : '');

    res.json({
      id: info.id || extractVideoId(url),
      title: info.track || info.title || 'YouTube Video',
      thumbnail: info.thumbnail || '',
      duration: formatDuration(duration),
      durationSeconds: duration,
      author: artist,
      album,
      year,
      views: (info.view_count || 0).toLocaleString(),
      subtitles,
      formats,
    });
  } catch (err) {
    console.error('[info error]', err.message);
    res.status(500).json({ error: 'Could not fetch video. ' + cleanYtDlpError(err.message) });
  }
});

// ── /api/subtitle (Direct .srt Download) ───────────────────────────────────
app.get('/api/subtitle', async (req, res) => {
  const { url, lang, title } = req.query;
  if (!url || !isYouTubeURL(url)) {
    return res.status(400).json({ error: 'Invalid YouTube URL' });
  }
  const safeLang = String(lang || 'en').replace(/[^a-zA-Z0-9\-_]/g, '').slice(0, 16) || 'en';
  const subDir = path.join(TEMP_ROOT, 'sub-' + crypto.randomBytes(6).toString('hex'));
  fs.mkdirSync(subDir, { recursive: true });

  try {
    const srtPath = await downloadSubtitleSrt(url, safeLang, subDir);
    if (!srtPath) {
      fs.rmSync(subDir, { recursive: true, force: true });
      return res.status(404).json({ error: `Subtitles not available for language "${safeLang}".` });
    }
    const baseName = sanitizeFilename(title || 'subtitles');
    const dlName = `${baseName}.${safeLang}.srt`;
    const asciiName = dlName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
    res.setHeader('Content-Type', 'application/x-subrip; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(dlName)}`);
    res.sendFile(srtPath, () => {
      fs.rmSync(subDir, { recursive: true, force: true });
    });
  } catch (err) {
    fs.rmSync(subDir, { recursive: true, force: true });
    res.status(500).json({ error: 'Failed to download subtitles. ' + cleanYtDlpError(err.message) });
  }
});

// ── /api/prepare (Single Track / Video Download Job) ───────────────────────
app.post('/api/prepare', (req, res) => {
  const {
    url, format, formatId, maxHeight, audioFormatId, bitrate, muxed,
    title, author, album, year, thumbnail, durationSeconds, startTime, endTime, subtitleLang,
  } = req.body || {};

  if (!url || !isYouTubeURL(url)) {
    return res.status(400).json({ error: 'Invalid YouTube URL' });
  }

  const ext = ['mp3', 'm4a', 'mp4'].includes(format) ? format : 'mp4';
  const trim = normalizeTrim(startTime, endTime);
  if (trim.error) return res.status(400).json({ error: trim.error });

  const jobId = crypto.randomBytes(8).toString('hex');
  const jobDir = path.join(TEMP_ROOT, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const safeBase = sanitizeFilename(title);
  const trimSuffix = trim.enabled ? ` (${formatDuration(trim.start)}-${formatDuration(trim.end)})`.replace(/:/g, '-') : '';
  const filename = `${safeBase}${trimSuffix}.${ext}`;
  const mimeMap = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4' };

  const job = {
    id: jobId,
    kind: 'single',
    label: ext === 'mp3' ? `MP3 ${parseInt(bitrate, 10) || 192}kbps` : ext.toUpperCase(),
    url,
    ext,
    formatId: formatId || null,
    maxHeight: parseInt(maxHeight, 10) || null,
    audioFormatId: audioFormatId || null,
    bitrate: parseInt(bitrate, 10) || 192,
    muxed: Boolean(muxed),
    title: title || 'YouTube Video',
    author: author || 'YouTube',
    album: album || `${author || 'YouTube'} (YouTube)`,
    year: year ? String(year).slice(0, 4) : '',
    thumbnail: thumbnail || '',
    durationSeconds: Number(durationSeconds) || 0,
    trim,
    subtitleLang: subtitleLang ? String(subtitleLang).replace(/[^a-zA-Z0-9\-_]/g, '').slice(0, 16) : null,
    filename,
    mimeType: mimeMap[ext],
    jobDir,
    outputPath: path.join(jobDir, `output.${ext}`),
    status: 'active',
    stage: 'connecting',
    message: 'Connecting to YouTube…',
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    speedBps: 0,
    etaSeconds: null,
    fileSize: 0,
    error: null,
    paused: false,
    cancelled: false,
    running: false,
    retryCount: 0,
    retryTimer: null,
    pausingPromise: null,
    streamTotals: { video: 0, audio: 0, muxed: 0 },
    createdAt: Date.now(),
    expiresAt: Date.now() + JOB_TTL_MS,
    clients: new Set(),
    procs: new Set(),
  };

  jobs.set(jobId, job);
  res.json({ jobId, filename });
  startJobExecution(job);
});

// ── /api/playlist-zip (Bundle Selected Playlist Tracks into Single ZIP) ────
app.post('/api/playlist-zip', (req, res) => {
  const { items, format, bitrate, maxHeight, playlistTitle } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'No playlist items selected.' });
  }

  const ext = ['mp3', 'm4a', 'mp4'].includes(format) ? format : 'mp3';
  const jobId = crypto.randomBytes(8).toString('hex');
  const jobDir = path.join(TEMP_ROOT, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const safeBase = sanitizeFilename(playlistTitle || 'YTGrab-Playlist');
  const filename = `${safeBase}.zip`;

  const cleanItems = items
    .filter(i => i && i.url && isYouTubeURL(i.url))
    .slice(0, 200)
    .map((i, idx) => ({
      index: idx + 1,
      url: i.url,
      title: i.title || `Track ${idx + 1}`,
      author: i.author || 'YouTube',
      thumbnail: i.thumbnail || '',
      durationSeconds: Number(i.durationSeconds) || 0,
      done: false,
      filePath: null,
      entryName: null,
    }));

  if (!cleanItems.length) {
    return res.status(400).json({ error: 'No valid YouTube URLs in selection.' });
  }

  const job = {
    id: jobId,
    kind: 'zip',
    label: `ZIP (${cleanItems.length} ${ext.toUpperCase()})`,
    ext: 'zip',
    targetExt: ext,
    bitrate: parseInt(bitrate, 10) || 192,
    maxHeight: parseInt(maxHeight, 10) || null,
    title: playlistTitle || 'YTGrab Playlist',
    filename,
    mimeType: 'application/zip',
    jobDir,
    outputPath: path.join(jobDir, 'output.zip'),
    items: cleanItems,
    currentIndex: 0,
    completedCount: 0,
    failedCount: 0,
    status: 'active',
    stage: 'downloading',
    message: `Preparing ${cleanItems.length} tracks for ZIP…`,
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    speedBps: 0,
    etaSeconds: null,
    fileSize: 0,
    error: null,
    paused: false,
    cancelled: false,
    running: false,
    retryCount: 0,
    retryTimer: null,
    pausingPromise: null,
    createdAt: Date.now(),
    expiresAt: Date.now() + JOB_TTL_MS,
    clients: new Set(),
    procs: new Set(),
  };

  jobs.set(jobId, job);
  res.json({ jobId, filename });
  startJobExecution(job);
});

// ── /api/jobs (Active & Recoverable Jobs for Page Reload Recovery) ─────────
app.get('/api/jobs', (req, res) => {
  const now = Date.now();
  const list = [];
  for (const job of jobs.values()) {
    if (job.status === 'cancelled') continue;
    if (!job.running && now > job.expiresAt) continue;
    list.push(serializeJob(job));
  }
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  res.json({ jobs: list.slice(0, 15) });
});

// ── /api/progress/:jobId (SSE) ─────────────────────────────────────────────
app.get('/api/progress/:jobId', (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  job.clients.add(res);
  res.write(`data: ${JSON.stringify(serializeJob(job))}\n\n`);

  if (isTerminalStatus(job.status)) {
    res.end();
    job.clients.delete(res);
    return;
  }

  req.on('close', () => {
    job.clients.delete(res);
  });
});

// ── /api/job/:jobId ────────────────────────────────────────────────────────
app.get('/api/job/:jobId', (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(serializeJob(job));
});

// ── /api/pause/:jobId ──────────────────────────────────────────────────────
app.post('/api/pause/:jobId', async (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });

  if (isTerminalStatus(job.status)) return res.json(serializeJob(job));
  if (job.kind === 'single' && job.stage === 'converting') {
    return res.status(409).json({ error: 'Cannot pause while finalizing file.' });
  }

  job.paused = true;
  clearRetryTimer(job);
  job.expiresAt = Date.now() + JOB_TTL_MS;

  job.pausingPromise = killJobProcesses(job).finally(() => {
    job.pausingPromise = null;
  });
  await job.pausingPromise;

  emitJob(job, {
    status: 'paused',
    stage: 'paused',
    message: job.totalBytes > 0
      ? `Paused at ${formatMBPlain(job.downloadedBytes)} / ${formatMBPlain(job.totalBytes)} MB`
      : 'Paused',
    speedBps: 0,
    etaSeconds: null,
  });

  res.json(serializeJob(job));
});

// ── /api/resume/:jobId ─────────────────────────────────────────────────────
app.post('/api/resume/:jobId', async (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });

  if (isTerminalStatus(job.status)) return res.json(serializeJob(job));
  if (job.pausingPromise) await job.pausingPromise;

  if (job.status === 'paused' || job.status === 'waiting_network') {
    clearRetryTimer(job);
    job.paused = false;
    job.retryCount = 0;
    job.expiresAt = Date.now() + JOB_TTL_MS;
    emitJob(job, {
      status: 'active',
      stage: 'downloading',
      message: 'Resuming from exact position…',
    });
    startJobExecution(job);
  }

  res.json(serializeJob(job));
});

// ── /api/cancel/:jobId ─────────────────────────────────────────────────────
app.post('/api/cancel/:jobId', async (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.json({ ok: true });

  job.cancelled = true;
  job.paused = false;
  clearRetryTimer(job);
  await killJobProcesses(job);

  emitJob(job, {
    status: 'cancelled',
    stage: 'cancelled',
    message: 'Download cancelled',
    speedBps: 0,
    etaSeconds: null,
  });
  cleanupJobFiles(job);
  res.json({ ok: true });
});

// ── /api/file/:jobId ───────────────────────────────────────────────────────
app.get('/api/file/:jobId', (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job || job.status !== 'ready' || !fs.existsSync(job.outputPath)) {
    return res.status(404).json({ error: 'File expired or not ready.' });
  }

  job.expiresAt = Date.now() + JOB_TTL_MS;
  const asciiName = job.filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || `download.${job.ext}`;
  const encodedName = encodeURIComponent(job.filename);

  res.setHeader('Content-Type', job.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`);
  res.setHeader('Cache-Control', 'no-store');

  res.sendFile(job.outputPath, err => {
    if (err && !res.headersSent) res.status(500).end();
  });
});

// ── Job Execution Dispatcher ───────────────────────────────────────────────
function startJobExecution(job) {
  if (job.running || job.paused || job.cancelled || isTerminalStatus(job.status)) return;
  job.running = true;

  const runner = job.kind === 'zip' ? runZipJob(job) : runSingleJob(job);

  runner
    .catch(err => {
      if (job.paused || job.cancelled) return;

      const msg = cleanYtDlpError(err.message);
      const isCodeErr = err instanceof TypeError || err instanceof ReferenceError || err instanceof SyntaxError;
      if (isCodeErr || isPermanentError(err.message) || job.retryCount >= MAX_AUTO_RETRIES) {
        console.error(`[job ${job.id} error]`, err.message);
        emitJob(job, {
          status: 'error',
          stage: 'error',
          message: msg || 'Download failed',
          error: msg || 'Download failed',
          speedBps: 0,
          etaSeconds: null,
        });
        cleanupJobFiles(job);
        return;
      }

      job.retryCount += 1;
      const delayMs = Math.min(10000, 2500 + job.retryCount * 1000);
      console.warn(`[job ${job.id} network retry #${job.retryCount}] ${msg}`);
      emitJob(job, {
        status: 'waiting_network',
        stage: 'waiting_network',
        message: `Network interrupted — auto-resuming from ${formatMBPlain(job.downloadedBytes)} MB…`,
        speedBps: 0,
        etaSeconds: null,
      });

      clearRetryTimer(job);
      job.retryTimer = setTimeout(() => {
        job.retryTimer = null;
        if (!job.paused && !job.cancelled && job.status === 'waiting_network') {
          emitJob(job, {
            status: 'active',
            stage: 'downloading',
            message: 'Reconnecting & resuming download…',
          });
          startJobExecution(job);
        }
      }, delayMs);
    })
    .finally(() => {
      job.running = false;
    });
}

function buildSpeedFlags() {
  return [
    '--continue',
    '--concurrent-fragments', '16',
    '--no-playlist',
    '--no-warnings',
    '--retries', '5',
    '--fragment-retries', '5',
    '--socket-timeout', '15',
    '--newline',
    '--progress-template',
    'download:PROG:%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s',
    ...getCookiesFlags(),
    '--add-header', `User-Agent:${USER_AGENT}`,
  ];
}

// ── Single Track / Video Job ───────────────────────────────────────────────
async function runSingleJob(job) {
  const speedFlags = buildSpeedFlags();
  const trimArgs = buildTrimArgs(job.trim);
  const effectiveDur = job.trim?.enabled
    ? Math.max(1, job.trim.end - job.trim.start)
    : job.durationSeconds;

  if (job.ext === 'm4a') {
    const audioFmt = job.audioFormatId || 'bestaudio[ext=m4a]/bestaudio';
    emitJob(job, { status: 'active', stage: 'downloading', message: 'Downloading original M4A audio…' });

    const outTemplate = path.join(job.jobDir, 'audio.%(ext)s');
    const [downloadedFile, coverFile] = await Promise.all([
      downloadStreamWithResume(job, job.jobDir, 'audio', job.url, audioFmt, outTemplate, speedFlags, p => {
        job.retryCount = 0;
        emitJob(job, {
          status: 'active',
          stage: 'downloading',
          message: 'Downloading original M4A audio…',
          downloadedBytes: p.downloaded,
          totalBytes: p.total,
          speedBps: p.speed,
          etaSeconds: p.eta,
          percent: p.total > 0 ? Math.min(95, Math.round((p.downloaded / p.total) * 95)) : job.percent,
        });
      }),
      fetchCoverArt(job.url, job.thumbnail, path.join(job.jobDir, 'cover.jpg')),
    ]);

    if (job.paused || job.cancelled) return;
    const isM4a = path.extname(downloadedFile).toLowerCase() === '.m4a';
    emitJob(job, { stage: 'converting', message: job.trim?.enabled ? 'Trimming & tagging M4A…' : 'Embedding Cover Art & Tags…', percent: 97, speedBps: 0 });
    const codecArgs = isM4a ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k'];
    const m4aArgs = [...trimArgs, '-i', downloadedFile];
    if (coverFile) {
      m4aArgs.push('-i', coverFile, '-map', '0:a', '-map', '1:v', '-c:v', 'copy', '-disposition:v:0', 'attached_pic');
    } else {
      m4aArgs.push('-vn');
    }
    m4aArgs.push(...codecArgs, ...buildOutputTrimArgs(job.trim), ...buildMetadataArgs(job), '-movflags', '+faststart', '-y', job.outputPath);
    await runFfmpeg(job, m4aArgs, effectiveDur);
    fs.rmSync(downloadedFile, { force: true });
    if (coverFile) fs.rmSync(coverFile, { force: true });
  } else if (job.ext === 'mp3') {
    const audioFmt = job.audioFormatId || 'bestaudio[ext=m4a]/bestaudio';
    emitJob(job, { status: 'active', stage: 'downloading', message: 'Downloading audio stream…' });

    const outTemplate = path.join(job.jobDir, 'audio.%(ext)s');
    const [audioFile, coverFile] = await Promise.all([
      downloadStreamWithResume(job, job.jobDir, 'audio', job.url, audioFmt, outTemplate, speedFlags, p => {
        job.retryCount = 0;
        const dlPct = p.total > 0 ? Math.round((p.downloaded / p.total) * 85) : job.percent;
        emitJob(job, {
          status: 'active',
          stage: 'downloading',
          message: 'Downloading audio stream…',
          downloadedBytes: p.downloaded,
          totalBytes: p.total,
          speedBps: p.speed,
          etaSeconds: p.eta,
          percent: Math.min(85, Math.max(job.percent, dlPct)),
        });
      }),
      fetchCoverArt(job.url, job.thumbnail, path.join(job.jobDir, 'cover.jpg')),
    ]);

    if (job.paused || job.cancelled) return;
    emitJob(job, {
      status: 'active',
      stage: 'converting',
      message: `Converting to MP3 (${job.bitrate}kbps) with Album Art…`,
      percent: 85,
      speedBps: 0,
      etaSeconds: null,
    });

    await convertToMp3WithTags({
      job,
      audioFile,
      coverFile,
      outputPath: job.outputPath,
      bitrate: job.bitrate,
      title: job.title,
      artist: job.author,
      album: job.album,
      year: job.year,
      trimArgs,
      effectiveDur,
      onProgressPct: convPct => {
        emitJob(job, {
          stage: 'converting',
          message: `Converting to MP3 (${job.bitrate}kbps)…`,
          percent: Math.min(99, 85 + Math.round(convPct * 0.14)),
        });
      },
    });

    fs.rmSync(audioFile, { force: true });
    if (coverFile) fs.rmSync(coverFile, { force: true });
  } else {
    const h = job.maxHeight;
    const videoFmt = job.formatId || (
      h
        ? `bestvideo[height<=${h}][ext=mp4][vcodec^=avc1]/bestvideo[height<=${h}][ext=mp4]/bestvideo[height<=${h}]/bestvideo[ext=mp4]/bestvideo`
        : 'bestvideo[ext=mp4][vcodec^=avc1]/bestvideo[ext=mp4]/bestvideo'
    );
    const audioFmt = job.audioFormatId || 'bestaudio[ext=m4a]/bestaudio';
    const subPromise = job.subtitleLang
      ? downloadSubtitleSrt(job.url, job.subtitleLang, job.jobDir).catch(() => null)
      : Promise.resolve(null);
    const coverPromise = fetchCoverArt(job.url, job.thumbnail, path.join(job.jobDir, 'cover.jpg'));

    if (job.muxed) {
      emitJob(job, { status: 'active', stage: 'downloading', message: 'Downloading MP4 video with sound…' });
      const [rawFile, srtFile, coverFile] = await Promise.all([
        downloadStreamWithResume(job, job.jobDir, 'muxed', job.url, videoFmt, path.join(job.jobDir, 'muxed.%(ext)s'), speedFlags, p => {
          job.retryCount = 0;
          emitJob(job, {
            status: 'active',
            stage: 'downloading',
            message: 'Downloading MP4 video with sound…',
            downloadedBytes: p.downloaded,
            totalBytes: p.total,
            speedBps: p.speed,
            etaSeconds: p.eta,
            percent: p.total > 0 ? Math.min(95, Math.round((p.downloaded / p.total) * 95)) : job.percent,
          });
        }),
        subPromise,
        coverPromise,
      ]);

      if (job.paused || job.cancelled) return;
      emitJob(job, { stage: 'converting', message: 'Finalizing MP4 with Poster & Tags…', percent: 96, speedBps: 0 });
      const ffArgs = [...trimArgs, '-i', rawFile];
      const mapArgs = ['-map', '0:v:0', '-map', '0:a:0'];
      const codecArgs = ['-c:v:0', 'copy', '-c:a', 'copy'];
      let nextIdx = 1;
      if (coverFile) {
        ffArgs.push('-i', coverFile);
        mapArgs.push('-map', `${nextIdx}:v:0`);
        codecArgs.push('-c:v:1', 'copy', '-disposition:v:1', 'attached_pic');
        nextIdx += 1;
      }
      if (srtFile) {
        ffArgs.push(...trimArgs, '-i', srtFile);
        mapArgs.push('-map', `${nextIdx}:s:0`);
        codecArgs.push('-c:s', 'mov_text', '-metadata:s:s:0', `language=${toIso639_2(job.subtitleLang)}`);
      }
      ffArgs.push(...mapArgs, ...codecArgs, ...buildOutputTrimArgs(job.trim), ...buildMetadataArgs(job), '-movflags', '+faststart', '-y', job.outputPath);
      await runFfmpeg(job, ffArgs, effectiveDur);
      fs.rmSync(rawFile, { force: true });
      if (srtFile) fs.rmSync(srtFile, { force: true });
      if (coverFile) fs.rmSync(coverFile, { force: true });
    } else {
      emitJob(job, { status: 'active', stage: 'downloading', message: 'Downloading HD video & audio…' });

      const vState = { downloaded: getPartialSize(job.jobDir, 'video'), total: job.streamTotals.video || 0, speed: 0 };
      const aState = { downloaded: getPartialSize(job.jobDir, 'audio'), total: job.streamTotals.audio || 0, speed: 0 };

      const updateCombined = () => {
        if (job.paused || job.cancelled) return;
        job.retryCount = 0;
        if (vState.total > 0) job.streamTotals.video = vState.total;
        if (aState.total > 0) job.streamTotals.audio = aState.total;
        const downloadedBytes = vState.downloaded + aState.downloaded;
        const totalBytes = vState.total + aState.total;
        const speedBps = vState.speed + aState.speed;
        const remaining = Math.max(0, totalBytes - downloadedBytes);
        const etaSeconds = speedBps > 0 && totalBytes > 0 ? Math.ceil(remaining / speedBps) : null;
        const bothKnown = vState.total > 0 && aState.total > 0;
        const percent = bothKnown ? Math.min(94, Math.round((downloadedBytes / totalBytes) * 94)) : job.percent;

        emitJob(job, {
          status: 'active',
          stage: 'downloading',
          message: 'Downloading HD video & audio…',
          downloadedBytes,
          totalBytes: bothKnown ? totalBytes : job.totalBytes,
          speedBps,
          etaSeconds,
          percent: Math.max(job.percent, percent),
        });
      };

      const [videoFile, audioFile, srtFile, coverFile] = await Promise.all([
        downloadStreamWithResume(job, job.jobDir, 'video', job.url, videoFmt, path.join(job.jobDir, 'video.%(ext)s'), speedFlags, p => {
          vState.downloaded = p.downloaded;
          vState.total = p.total;
          vState.speed = p.speed;
          updateCombined();
        }),
        downloadStreamWithResume(job, job.jobDir, 'audio', job.url, audioFmt, path.join(job.jobDir, 'audio.%(ext)s'), speedFlags, p => {
          aState.downloaded = p.downloaded;
          aState.total = p.total;
          aState.speed = p.speed;
          updateCombined();
        }),
        subPromise,
        coverPromise,
      ]);

      if (job.paused || job.cancelled) return;
      emitJob(job, {
        status: 'active',
        stage: 'converting',
        message: srtFile ? 'Merging video, sound, poster & subtitles…' : 'Merging video, sound & poster…',
        percent: 95,
        speedBps: 0,
        etaSeconds: null,
      });

      const isM4aAudio = path.extname(audioFile).toLowerCase() === '.m4a';
      const audioCodecArgs = isM4aAudio ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k'];

      const ffArgs = [
        ...trimArgs, '-i', videoFile,
        ...trimArgs, '-i', audioFile,
      ];
      const mapArgs = ['-map', '0:v:0', '-map', '1:a:0'];
      const codecArgs = ['-c:v:0', 'copy', ...audioCodecArgs];
      let nextIdx = 2;
      if (coverFile) {
        ffArgs.push('-i', coverFile);
        mapArgs.push('-map', `${nextIdx}:v:0`);
        codecArgs.push('-c:v:1', 'copy', '-disposition:v:1', 'attached_pic');
        nextIdx += 1;
      }
      if (srtFile) {
        ffArgs.push(...trimArgs, '-i', srtFile);
        mapArgs.push('-map', `${nextIdx}:s:0`);
        codecArgs.push('-c:s', 'mov_text', '-metadata:s:s:0', `language=${toIso639_2(job.subtitleLang)}`);
      }
      ffArgs.push(...mapArgs, ...codecArgs, ...buildOutputTrimArgs(job.trim), ...buildMetadataArgs(job), '-movflags', '+faststart', '-progress', 'pipe:1', '-y', job.outputPath);

      await runFfmpeg(job, ffArgs, effectiveDur, convPct => {
        emitJob(job, {
          stage: 'converting',
          message: 'Merging video & sound…',
          percent: Math.min(99, 95 + Math.round(convPct * 0.04)),
        });
      });

      fs.rmSync(videoFile, { force: true });
      fs.rmSync(audioFile, { force: true });
      if (srtFile) fs.rmSync(srtFile, { force: true });
      if (coverFile) fs.rmSync(coverFile, { force: true });
    }
  }

  if (job.paused || job.cancelled) return;
  if (!fs.existsSync(job.outputPath)) throw new Error('Output file was not created.');

  const fileSize = fs.statSync(job.outputPath).size;
  if (fileSize === 0) throw new Error('Downloaded file was empty.');

  job.expiresAt = Date.now() + JOB_TTL_MS;
  emitJob(job, {
    status: 'ready',
    stage: 'ready',
    message: 'Ready! Starting download…',
    percent: 100,
    downloadedBytes: fileSize,
    totalBytes: fileSize,
    fileSize,
    speedBps: 0,
    etaSeconds: 0,
    downloadUrl: `/api/file/${job.id}`,
  });
}

// ── Playlist ZIP Job ───────────────────────────────────────────────────────
async function runZipJob(job) {
  const speedFlags = buildSpeedFlags();
  const totalCount = job.items.length;
  const usedNames = new Set();

  for (let i = 0; i < totalCount; i++) {
    if (job.paused || job.cancelled) return;
    const item = job.items[i];
    if (item.done && item.filePath && fs.existsSync(item.filePath)) continue;

    job.currentIndex = i + 1;
    const itemDir = path.join(job.jobDir, `item-${item.index}`);
    fs.mkdirSync(itemDir, { recursive: true });

    let baseTitle = sanitizeFilename(item.title);
    let entryName = `${String(item.index).padStart(2, '0')} - ${baseTitle}.${job.targetExt}`;
    while (usedNames.has(entryName.toLowerCase())) {
      entryName = `${String(item.index).padStart(2, '0')} - ${baseTitle} (${item.index}).${job.targetExt}`;
    }
    usedNames.add(entryName.toLowerCase());
    const itemOutput = path.join(itemDir, `final.${job.targetExt}`);

    const emitItemProgress = (subPct, itemDownloaded, itemTotal, speed) => {
      const basePct = (i / totalCount) * 92;
      const slicePct = (subPct / 100) * (92 / totalCount);
      const pct = Math.min(92, Math.round(basePct + slicePct));
      emitJob(job, {
        status: 'active',
        stage: 'downloading',
        message: `Track ${i + 1}/${totalCount}: ${item.title}`,
        percent: Math.max(job.percent, pct),
        downloadedBytes: itemDownloaded,
        totalBytes: itemTotal,
        speedBps: speed,
        etaSeconds: null,
      });
    };

    try {
      if (job.targetExt === 'm4a') {
        const [raw, coverFile] = await Promise.all([
          downloadStreamWithResume(job, itemDir, 'audio', item.url, 'bestaudio[ext=m4a]/bestaudio', path.join(itemDir, 'audio.%(ext)s'), speedFlags, p => {
            emitItemProgress(p.total > 0 ? (p.downloaded / p.total) * 100 : 0, p.downloaded, p.total, p.speed);
          }),
          fetchCoverArt(item.url, item.thumbnail, path.join(itemDir, 'cover.jpg')),
        ]);
        if (job.paused || job.cancelled) return;
        const isM4a = path.extname(raw).toLowerCase() === '.m4a';
        const codecArgs = isM4a ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k'];
        const m4aArgs = ['-i', raw];
        if (coverFile) {
          m4aArgs.push('-i', coverFile, '-map', '0:a', '-map', '1:v', '-c:v', 'copy', '-disposition:v:0', 'attached_pic');
        } else {
          m4aArgs.push('-vn');
        }
        m4aArgs.push(...codecArgs, ...buildMetadataArgs({ title: item.title, artist: item.author, album: job.title }), '-movflags', '+faststart', '-y', itemOutput);
        await runFfmpeg(job, m4aArgs, item.durationSeconds);
        fs.rmSync(raw, { force: true });
        if (coverFile) fs.rmSync(coverFile, { force: true });
      } else if (job.targetExt === 'mp3') {
        const [audioFile, coverFile] = await Promise.all([
          downloadStreamWithResume(job, itemDir, 'audio', item.url, 'bestaudio[ext=m4a]/bestaudio', path.join(itemDir, 'audio.%(ext)s'), speedFlags, p => {
            emitItemProgress(p.total > 0 ? (p.downloaded / p.total) * 85 : 0, p.downloaded, p.total, p.speed);
          }),
          fetchCoverArt(item.url, item.thumbnail, path.join(itemDir, 'cover.jpg')),
        ]);
        if (job.paused || job.cancelled) return;
        emitItemProgress(90, 0, 0, 0);
        await convertToMp3WithTags({
          job,
          audioFile,
          coverFile,
          outputPath: itemOutput,
          bitrate: job.bitrate,
          title: item.title,
          artist: item.author,
          album: job.title,
          trimArgs: [],
          effectiveDur: item.durationSeconds,
        });
        fs.rmSync(audioFile, { force: true });
        if (coverFile) fs.rmSync(coverFile, { force: true });
      } else {
        const h = job.maxHeight || 720;
        const vFmt = `bestvideo[height<=${h}][ext=mp4][vcodec^=avc1]/bestvideo[height<=${h}][ext=mp4]/bestvideo[height<=${h}]/bestvideo[ext=mp4]/bestvideo`;
        const vState = { d: 0, t: 0, s: 0 };
        const aState = { d: 0, t: 0, s: 0 };
        const [vFile, aFile, coverFile] = await Promise.all([
          downloadStreamWithResume(job, itemDir, 'video', item.url, vFmt, path.join(itemDir, 'video.%(ext)s'), speedFlags, p => {
            vState.d = p.downloaded; vState.t = p.total; vState.s = p.speed;
            const tot = vState.t + aState.t;
            emitItemProgress(tot > 0 ? ((vState.d + aState.d) / tot) * 90 : 0, vState.d + aState.d, tot, vState.s + aState.s);
          }),
          downloadStreamWithResume(job, itemDir, 'audio', item.url, 'bestaudio[ext=m4a]/bestaudio', path.join(itemDir, 'audio.%(ext)s'), speedFlags, p => {
            aState.d = p.downloaded; aState.t = p.total; aState.s = p.speed;
            const tot = vState.t + aState.t;
            emitItemProgress(tot > 0 ? ((vState.d + aState.d) / tot) * 90 : 0, vState.d + aState.d, tot, vState.s + aState.s);
          }),
          fetchCoverArt(item.url, item.thumbnail, path.join(itemDir, 'cover.jpg')),
        ]);
        if (job.paused || job.cancelled) return;
        const isM4aAudio = path.extname(aFile).toLowerCase() === '.m4a';
        const audioCodecArgs = isM4aAudio ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k'];
        const ffArgs = ['-i', vFile, '-i', aFile];
        const mapArgs = ['-map', '0:v:0', '-map', '1:a:0'];
        const codecArgs = ['-c:v:0', 'copy', ...audioCodecArgs];
        if (coverFile) {
          ffArgs.push('-i', coverFile);
          mapArgs.push('-map', '2:v:0');
          codecArgs.push('-c:v:1', 'copy', '-disposition:v:1', 'attached_pic');
        }
        ffArgs.push(...mapArgs, ...codecArgs, ...buildMetadataArgs({ title: item.title, artist: item.author, album: job.title }), '-movflags', '+faststart', '-y', itemOutput);
        await runFfmpeg(job, ffArgs, item.durationSeconds);
        fs.rmSync(vFile, { force: true });
        fs.rmSync(aFile, { force: true });
        if (coverFile) fs.rmSync(coverFile, { force: true });
      }

      item.done = true;
      item.filePath = itemOutput;
      item.entryName = entryName;
      job.completedCount += 1;
    } catch (err) {
      if (job.paused || job.cancelled) return;
      if (!isPermanentError(err.message)) {
        throw err; // trigger outer auto-retry on network loss
      }
      console.warn(`[zip skip track ${item.index}] ${err.message}`);
      job.failedCount += 1;
      item.done = true;
    }
  }

  if (job.paused || job.cancelled) return;
  const readyItems = job.items.filter(i => i.filePath && fs.existsSync(i.filePath));
  if (!readyItems.length) {
    throw new Error('None of the selected tracks could be downloaded.');
  }

  emitJob(job, {
    status: 'active',
    stage: 'converting',
    message: `Creating ZIP archive (${readyItems.length} files)…`,
    percent: 95,
    speedBps: 0,
  });

  await buildZipArchive(readyItems, job.outputPath);
  for (const item of readyItems) {
    try { fs.rmSync(path.dirname(item.filePath), { recursive: true, force: true }); } catch {}
  }

  const fileSize = fs.statSync(job.outputPath).size;
  job.expiresAt = Date.now() + JOB_TTL_MS;
  emitJob(job, {
    status: 'ready',
    stage: 'ready',
    message: `ZIP Ready (${readyItems.length} files)! Starting download…`,
    percent: 100,
    downloadedBytes: fileSize,
    totalBytes: fileSize,
    fileSize,
    speedBps: 0,
    etaSeconds: 0,
    downloadUrl: `/api/file/${job.id}`,
  });
}

function buildZipArchive(items, outputPath) {
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(outputPath);
    const archive = new ZipArchive({ zlib: { level: 0 } });
    out.on('close', resolve);
    out.on('error', reject);
    archive.on('error', reject);
    archive.pipe(out);
    for (const item of items) {
      archive.file(item.filePath, { name: item.entryName });
    }
    archive.finalize();
  });
}

// ── Cover Art + Metadata Helpers ───────────────────────────────────────────
function buildMetadataArgs({ title, author, artist, album, year }) {
  const art = artist || author || 'YouTube';
  const alb = album || `${art} (YouTube)`;
  const args = [
    '-metadata', `title=${title || 'YouTube Media'}`,
    '-metadata', `artist=${art}`,
    '-metadata', `album_artist=${art}`,
    '-metadata', `album=${alb}`,
  ];
  if (year) args.push('-metadata', `date=${year}`);
  return args;
}

async function convertToMp3WithTags({ job, audioFile, coverFile, outputPath, bitrate, title, artist, album, year, trimArgs, effectiveDur, onProgressPct }) {
  const args = [...trimArgs, '-i', audioFile];
  if (coverFile) {
    args.push('-i', coverFile, '-map', '0:a', '-map', '1:v', '-c:v', 'copy', '-disposition:v:0', 'attached_pic', '-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)');
  } else {
    args.push('-vn');
  }
  args.push(
    '-c:a', 'libmp3lame',
    '-b:a', `${bitrate}k`,
    '-id3v2_version', '3',
    ...buildMetadataArgs({ title, artist, album, year }),
    '-progress', 'pipe:1',
    '-y', outputPath
  );
  await runFfmpeg(job, args, effectiveDur, onProgressPct);
}

async function fetchCoverArt(videoUrl, thumbUrl, destPath) {
  const vid = extractVideoId(videoUrl);
  const candidates = [];
  if (vid) candidates.push(`https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`);
  if (thumbUrl && /\.(jpg|jpeg)(\?|$)/i.test(thumbUrl)) candidates.push(thumbUrl);
  if (vid) {
    candidates.push(`https://i.ytimg.com/vi/${vid}/sddefault.jpg`);
    candidates.push(`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`);
    candidates.push(`https://i.ytimg.com/vi/${vid}/mqdefault.jpg`);
  }

  for (const url of candidates) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(url, { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 1000 && buf[0] === 0xff && buf[1] === 0xd8) {
        fs.writeFileSync(destPath, buf);
        return destPath;
      }
    } catch {}
  }
  return null;
}

// ── Subtitles Helpers ──────────────────────────────────────────────────────
function extractSubtitleOptions(info) {
  const seen = new Map();
  const addMap = (obj, isAuto) => {
    if (!obj || typeof obj !== 'object') return;
    for (const [lang, tracks] of Object.entries(obj)) {
      if (lang === 'live_chat') continue;
      if (seen.has(lang)) continue;
      const first = Array.isArray(tracks) && tracks[0] ? tracks[0] : {};
      seen.set(lang, {
        lang,
        name: first.name || lang.toUpperCase(),
        auto: isAuto,
      });
    }
  };
  addMap(info.subtitles, false);
  const preferred = ['en', 'en-US', 'en-GB', 'hi', 'es', 'fr', 'de', 'ar', 'ja', 'ko', 'pt', 'ru'];
  if (info.automatic_captions) {
    for (const lang of preferred) {
      if (info.automatic_captions[lang] && !seen.has(lang)) {
        const first = Array.isArray(info.automatic_captions[lang]) ? info.automatic_captions[lang][0] : {};
        seen.set(lang, {
          lang,
          name: (first?.name || lang.toUpperCase()) + ' (Auto)',
          auto: true,
        });
      }
    }
  }
  return Array.from(seen.values()).slice(0, 20);
}

function downloadSubtitleSrt(url, lang, destDir) {
  return new Promise((resolve, reject) => {
    const outTpl = path.join(destDir, 'subs.%(ext)s');
    const args = [
      '--write-subs',
      '--write-auto-subs',
      '--sub-lang', lang,
      '--sub-format', 'vtt/srt/best',
      '--convert-subs', 'srt',
      '--ffmpeg-location', ffmpegBin,
      '--skip-download',
      '--no-playlist',
      '--no-warnings',
      ...getCookiesFlags(),
      '--add-header', `User-Agent:${USER_AGENT}`,
      '-o', outTpl,
      url,
    ];
    const proc = spawn(ytDlpBin, args);
    let errBuf = '';
    proc.stderr.on('data', d => { errBuf += d.toString(); });
    proc.on('error', reject);
    proc.on('close', code => {
      const files = fs.readdirSync(destDir).filter(f => f.startsWith('subs.') && f.endsWith('.srt'));
      if (files.length) return resolve(path.join(destDir, files[0]));
      if (code !== 0) return reject(new Error(errBuf || 'Subtitle download failed'));
      resolve(null);
    });
  });
}

function toIso639_2(lang) {
  const base = String(lang || 'en').split('-')[0].toLowerCase();
  const map = { en: 'eng', hi: 'hin', es: 'spa', fr: 'fra', de: 'deu', ar: 'ara', ja: 'jpn', ko: 'kor', pt: 'por', ru: 'rus' };
  return map[base] || 'und';
}

// ── Stream & FFmpeg Runners ────────────────────────────────────────────────
function findCompletedStreamFile(dir, prefix) {
  try {
    const match = fs.readdirSync(dir).find(
      f => f.startsWith(`${prefix}.`) && !f.endsWith('.part') && !f.endsWith('.ytdl')
    );
    return match ? path.join(dir, match) : null;
  } catch {
    return null;
  }
}

function getPartialSize(dir, prefix) {
  try {
    const done = findCompletedStreamFile(dir, prefix);
    if (done) return fs.statSync(done).size;
    const part = fs.readdirSync(dir).find(f => f.startsWith(`${prefix}.`) && f.endsWith('.part'));
    return part ? fs.statSync(path.join(dir, part)).size : 0;
  } catch {
    return 0;
  }
}

async function downloadStreamWithResume(job, dir, prefix, url, formatSpec, outTemplate, baseFlags, onProgress) {
  const existing = findCompletedStreamFile(dir, prefix);
  if (existing) {
    const size = fs.statSync(existing).size;
    if (size > 0) {
      onProgress({ downloaded: size, total: size, speed: 0, eta: 0 });
      return existing;
    }
  }
  return downloadWithYtDlp(job, dir, prefix, url, formatSpec, outTemplate, baseFlags, onProgress);
}

function downloadWithYtDlp(job, dir, prefix, url, formatSpec, outTemplate, baseFlags, onProgress) {
  return new Promise((resolve, reject) => {
    if (job.paused || job.cancelled) return reject(new Error('Paused or cancelled'));

    const args = ['-f', formatSpec, '-o', outTemplate, ...baseFlags, url];
    const proc = spawn(ytDlpBin, args);
    job.procs.add(proc);

    let stderrBuf = '';
    let lineBuf = '';

    const handleLine = line => {
      if (line.startsWith('PROG:')) {
        const [dlStr, totStr, estStr, spdStr, etaStr] = line.slice(5).trim().split('|');
        const downloaded = parseNum(dlStr) || 0;
        const total = parseNum(totStr) || parseNum(estStr) || 0;
        const speed = parseNum(spdStr) || 0;
        const eta = parseNum(etaStr);
        onProgress({ downloaded, total, speed, eta: eta !== null ? Math.round(eta) : null });
      }
    };

    proc.stdout.on('data', chunk => {
      lineBuf += chunk.toString();
      const lines = lineBuf.split(/\r?\n/);
      lineBuf = lines.pop();
      for (const line of lines) handleLine(line);
    });

    proc.stderr.on('data', chunk => {
      const text = chunk.toString();
      stderrBuf += text;
      if (stderrBuf.length > 4000) stderrBuf = stderrBuf.slice(-4000);
    });

    proc.on('error', err => {
      job.procs.delete(proc);
      reject(err);
    });

    proc.on('close', code => {
      job.procs.delete(proc);
      if (lineBuf) handleLine(lineBuf);
      if (job.paused || job.cancelled) return reject(new Error('Paused or cancelled'));
      if (code !== 0) {
        return reject(new Error(stderrBuf || `yt-dlp exited with code ${code}`));
      }

      const completed = findCompletedStreamFile(dir, prefix);
      if (!completed) {
        return reject(new Error('Downloaded stream file not found.'));
      }
      resolve(completed);
    });
  });
}

function runFfmpeg(job, args, durationForProgress, onProgressPercent) {
  return new Promise((resolve, reject) => {
    if (job.cancelled) return reject(new Error('Cancelled'));

    const proc = spawn(ffmpegBin, args);
    job.procs.add(proc);

    let stderrBuf = '';
    let lineBuf = '';

    proc.stdout.on('data', chunk => {
      if (!onProgressPercent || !durationForProgress) return;
      lineBuf += chunk.toString();
      const lines = lineBuf.split(/\r?\n/);
      lineBuf = lines.pop();
      for (const line of lines) {
        if (line.startsWith('out_time_us=')) {
          const us = parseInt(line.slice(12), 10);
          if (Number.isFinite(us) && us >= 0) {
            const pct = Math.min(100, Math.round((us / 1e6 / durationForProgress) * 100));
            onProgressPercent(pct);
          }
        }
      }
    });

    proc.stderr.on('data', chunk => {
      stderrBuf += chunk.toString();
      if (stderrBuf.length > 4000) stderrBuf = stderrBuf.slice(-4000);
    });

    proc.on('error', err => {
      job.procs.delete(proc);
      reject(err);
    });

    proc.on('close', code => {
      job.procs.delete(proc);
      if (job.cancelled) return reject(new Error('Cancelled'));
      if (code !== 0) {
        return reject(new Error(stderrBuf || `ffmpeg exited with code ${code}`));
      }
      resolve();
    });
  });
}

// ── Cookies & Trim Helpers ─────────────────────────────────────────────────
function getCookiesFlags() {
  return fs.existsSync(COOKIES_PATH) && fs.statSync(COOKIES_PATH).size > 0
    ? ['--cookies', COOKIES_PATH]
    : [];
}

function getCookiesObj() {
  return fs.existsSync(COOKIES_PATH) && fs.statSync(COOKIES_PATH).size > 0
    ? { cookies: COOKIES_PATH }
    : {};
}

function normalizeTrim(startTime, endTime) {
  const hasStart = startTime !== undefined && startTime !== null && String(startTime).trim() !== '';
  const hasEnd = endTime !== undefined && endTime !== null && String(endTime).trim() !== '';
  if (!hasStart && !hasEnd) return { enabled: false, start: 0, end: 0 };

  const start = hasStart ? parseTimeSeconds(startTime) : 0;
  const end = hasEnd ? parseTimeSeconds(endTime) : null;

  if (start === null || start < 0) return { error: 'Invalid start time format (use seconds or MM:SS).' };
  if (hasEnd && (end === null || end <= start)) return { error: 'End time must be greater than start time.' };

  return { enabled: true, start, end };
}

function buildTrimArgs(trim) {
  if (!trim || !trim.enabled) return [];
  const args = ['-ss', String(trim.start)];
  if (trim.end !== null && trim.end > trim.start) {
    args.push('-t', String(trim.end - trim.start));
  }
  return args;
}

function buildOutputTrimArgs(trim) {
  if (!trim || !trim.enabled || trim.end === null || trim.end <= trim.start) return [];
  return ['-t', String(trim.end - trim.start)];
}

function parseTimeSeconds(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const str = String(val).trim();
  if (/^\d+(\.\d+)?$/.test(str)) return Number(str);
  const parts = str.split(':').map(Number);
  if (parts.some(n => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

// ── Process & Error Helpers ────────────────────────────────────────────────
function killProcessTree(proc) {
  return new Promise(resolve => {
    if (!proc || proc.exitCode !== null) return resolve();
    if (process.platform === 'win32' && proc.pid) {
      const killer = spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F']);
      killer.on('close', () => resolve());
      killer.on('error', () => {
        try { proc.kill('SIGKILL'); } catch {}
        resolve();
      });
    } else {
      try { proc.kill('SIGTERM'); } catch {}
      resolve();
    }
  });
}

async function killJobProcesses(job) {
  const list = Array.from(job.procs);
  await Promise.all(list.map(killProcessTree));
  job.procs.clear();
}

function clearRetryTimer(job) {
  if (job.retryTimer) {
    clearTimeout(job.retryTimer);
    job.retryTimer = null;
  }
}

function isTerminalStatus(status) {
  return status === 'ready' || status === 'error' || status === 'cancelled';
}

function isPermanentError(msg) {
  if (!msg) return false;
  const lower = msg.toLowerCase();
  return (
    lower.includes('this video is unavailable') ||
    lower.includes('private video') ||
    lower.includes('video has been removed') ||
    lower.includes('copyright') ||
    lower.includes('sign in to confirm') ||
    lower.includes('members-only') ||
    lower.includes('unsupported url') ||
    lower.includes('requested format is not available')
  );
}

// ── Formatting & Cleanup Helpers ───────────────────────────────────────────
function scoreVideoFormat(f) {
  let score = 0;
  if (!isHlsProtocol(f.protocol)) score += 10000;
  if (f.filesize || f.filesize_approx) score += 2000;
  if (f.vcodec && f.vcodec.startsWith('avc1')) score += 500;
  else if (f.ext === 'mp4') score += 250;
  if (f.fps) score += Math.min(f.fps, 120);
  return score;
}

function isHlsProtocol(protocol) {
  return protocol === 'm3u8' || protocol === 'm3u8_native';
}

function videoQualityTag(height, fps) {
  const fpsSuffix = fps && fps > 30 ? ` ${Math.round(fps)}fps` : '';
  if (height >= 2160) return `4K Ultra HD${fpsSuffix} • With Sound`;
  if (height >= 1440) return `2K Quad HD${fpsSuffix} • With Sound`;
  if (height >= 1080) return `Full HD${fpsSuffix} • With Sound`;
  if (height >= 720) return `HD${fpsSuffix} • With Sound`;
  return `SD • With Sound`;
}

function emitJob(job, patch) {
  Object.assign(job, patch);
  const payload = `data: ${JSON.stringify(serializeJob(job))}\n\n`;
  for (const client of job.clients) {
    try {
      client.write(payload);
      if (isTerminalStatus(job.status)) client.end();
    } catch {
      job.clients.delete(client);
    }
  }
  if (isTerminalStatus(job.status)) job.clients.clear();
}

function serializeJob(job) {
  return {
    jobId: job.id,
    kind: job.kind,
    label: job.label,
    title: job.title,
    url: job.url || '',
    ext: job.ext,
    status: job.status,
    stage: job.stage,
    message: job.message,
    percent: job.percent,
    downloadedBytes: job.downloadedBytes,
    totalBytes: job.totalBytes,
    speedBps: job.speedBps,
    etaSeconds: job.etaSeconds,
    fileSize: job.fileSize,
    filename: job.filename,
    downloadUrl: job.status === 'ready' ? `/api/file/${job.id}` : null,
    error: job.error,
    createdAt: job.createdAt,
  };
}

function cleanupJobFiles(job) {
  try { fs.rmSync(job.jobDir, { recursive: true, force: true }); } catch {}
}

function cleanupStaleTempDirs() {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (!job.running && now > job.expiresAt) {
      clearRetryTimer(job);
      cleanupJobFiles(job);
      jobs.delete(id);
    }
  }
  try {
    for (const entry of fs.readdirSync(TEMP_ROOT)) {
      const fullPath = path.join(TEMP_ROOT, entry);
      if (!jobs.has(entry)) {
        const stat = fs.statSync(fullPath);
        if (now - stat.mtimeMs > JOB_TTL_MS) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        }
      }
    }
    const streamCacheCutoff = now - 60 * 60 * 1000;
    for (const f of fs.readdirSync(STREAM_CACHE_DIR)) {
      const fp = path.join(STREAM_CACHE_DIR, f);
      const st = fs.statSync(fp);
      if (now - st.mtimeMs > streamCacheCutoff) fs.rmSync(fp, { force: true });
    }
  } catch {}
}

// ── Library Cache & Stream Helpers ─────────────────────────────────────────
const LIB_CACHE_VERSION = 3;

function loadLibraryCacheFromDisk() {
  try {
    if (!fs.existsSync(LIB_CACHE_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(LIB_CACHE_PATH, 'utf8'));
    if (!raw || raw._version !== LIB_CACHE_VERSION) return;
    const now = Date.now();
    for (const [k, v] of Object.entries(raw.entries || {})) {
      if (v && Array.isArray(v.items) && now - (v.ts || 0) < LIB_CACHE_TTL_MS) {
        libCache.set(k, v);
      }
    }
  } catch {}
}

function saveLibraryCacheToDisk() {
  try {
    const entries = {};
    for (const [k, v] of libCache.entries()) entries[k] = v;
    fs.writeFileSync(LIB_CACHE_PATH, JSON.stringify({ _version: LIB_CACHE_VERSION, entries }));
  } catch {}
}

function parseDurationText(str) {
  if (!str || typeof str !== 'string') return 0;
  const parts = str.trim().split(':').map(Number);
  if (parts.some(n => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function parseViewCountText(str) {
  if (!str || typeof str !== 'string') return null;
  const m = str.replace(/,/g, '').match(/([\d.]+)\s*([KMB])?/i);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (!Number.isFinite(num)) return null;
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] || '').toUpperCase()] || 1;
  return Math.round(num * mult);
}

function innertubeSearchEntries(query, continuationToken = null) {
  return new Promise((resolve, reject) => {
    const bodyObj = {
      context: { client: { clientName: 'WEB', clientVersion: '2.20240726.00.00', hl: 'en', gl: 'IN' } },
    };
    if (continuationToken) bodyObj.continuation = continuationToken;
    else bodyObj.query = query;

    const body = JSON.stringify(bodyObj);
    const req = https.request({
      hostname: 'www.youtube.com',
      path: '/youtubei/v1/search?prettyPrint=false',
      method: 'POST',
      agent: INNERTUBE_AGENT,
      timeout: 12000,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'User-Agent': USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
      },
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode !== 200) {
          return reject(new Error(`Innertube HTTP ${res.statusCode}`));
        }
        try {
          const json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          const entries = [];
          let nextToken = null;
          const walk = obj => {
            if (!obj || typeof obj !== 'object') return;
            if (Array.isArray(obj)) {
              for (const item of obj) walk(item);
              return;
            }
            if (obj.videoRenderer && obj.videoRenderer.videoId) {
              const vr = obj.videoRenderer;
              const title = (vr.title?.runs || []).map(r => r.text || '').join('') || vr.title?.simpleText || '';
              const author = (vr.ownerText?.runs || []).map(r => r.text || '').join('') || 'YouTube';
              const durText = vr.lengthText?.simpleText || '';
              const durSec = parseDurationText(durText);
              const thumbs = Array.isArray(vr.thumbnail?.thumbnails) ? vr.thumbnail.thumbnails : [];
              const viewText = vr.viewCountText?.simpleText || vr.shortViewCountText?.simpleText || '';
              if (durSec > 0 && title) {
                entries.push({
                  id: vr.videoId,
                  title,
                  uploader: author,
                  duration: durSec,
                  view_count: parseViewCountText(viewText),
                  thumbnails: thumbs,
                });
              }
            }
            if (!nextToken && obj.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token) {
              nextToken = obj.continuationItemRenderer.continuationEndpoint.continuationCommand.token;
            }
            for (const val of Object.values(obj)) {
              if (val && typeof val === 'object') walk(val);
            }
          };
          walk(json);
          resolve({ entries, nextToken });
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => { req.destroy(new Error('Innertube timeout')); });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function fetchLibrarySearch(cacheKey, query, limit = 10, mode = 'songs', contMeta = null) {
  const existing = libCache.get(cacheKey);
  if (existing && Date.now() - existing.ts < LIB_CACHE_TTL_MS && existing.items.length > 0) {
    return existing.items.slice(0, limit);
  }
  if (libInFlight.has(cacheKey)) {
    const items = await libInFlight.get(cacheKey);
    return items.slice(0, limit);
  }

  const p = (async () => {
    let entries = [];
    // 1. Fast Node Innertube JSON search (~0.4-1.2s vs 6s yt-dlp subprocess)
    try {
      const page = contMeta?.page || 1;
      const baseKey = contMeta?.baseKey || '';
      const contEntry = (baseKey && page > 1) ? libContCache.get(`${baseKey}_p${page}`) : null;
      const useToken = (contEntry && Date.now() - contEntry.ts < LIB_CACHE_TTL_MS) ? contEntry.token : null;

      const res = await innertubeSearchEntries(useToken ? null : query, useToken);
      entries = res.entries || [];
      if (baseKey && res.nextToken) {
        libContCache.set(`${baseKey}_p${page + 1}`, { token: res.nextToken, ts: Date.now() });
      }
    } catch {}

    // 2. Reliable yt-dlp fallback only if Innertube returned nothing
    if (!entries.length) {
      const fetchCount = Math.min(28, Math.max(limit * 2, 24));
      const info = await ytDlp(`ytsearch${fetchCount}:${query}`, {
        flatPlaylist: true,
        dumpSingleJson: true,
        noWarnings: true,
        ...getCookiesObj(),
        addHeader: [`User-Agent:${USER_AGENT}`],
      });
      entries = Array.isArray(info.entries) ? info.entries : [];
    }

    const items = rankSearchEntries(entries, mode);
    if (items.length > 0) {
      libCache.set(cacheKey, { ts: Date.now(), items });
      saveLibraryCacheToDisk();
    }
    return items;
  })().finally(() => {
    libInFlight.delete(cacheKey);
  });

  libInFlight.set(cacheKey, p);
  const items = await p;
  return items.slice(0, limit);
}

function proxyUpstreamRange(req, res, initialUrl, defaultContentType, upstreamUa, refreshFn) {
  const proxyOnce = (targetUrl, allowRetry) => {
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === 'https:' ? https : http;
    const headers = { 'User-Agent': upstreamUa || USER_AGENT };
    if (req.headers.range) headers.Range = req.headers.range;

    const opts = { headers };
    if (parsed.protocol === 'https:') opts.agent = STREAM_PROXY_AGENT;

    const upReq = client.get(targetUrl, opts, async upRes => {
      if ((upRes.statusCode === 403 || upRes.statusCode === 410) && allowRetry && refreshFn) {
        upRes.resume();
        try {
          const fresh = await refreshFn();
          return proxyOnce(fresh, false);
        } catch {
          if (!res.headersSent) res.status(502).end();
          return;
        }
      }

      const outHeaders = {
        'Content-Type': upRes.headers['content-type'] || defaultContentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      };
      if (upRes.headers['content-length']) outHeaders['Content-Length'] = upRes.headers['content-length'];
      if (upRes.headers['content-range']) outHeaders['Content-Range'] = upRes.headers['content-range'];

      res.writeHead(upRes.statusCode || 200, outHeaders);
      upRes.pipe(res);
    });

    upReq.on('error', () => {
      if (!res.headersSent) res.status(502).end();
    });

    req.on('close', () => {
      upReq.destroy();
    });
  };

  proxyOnce(initialUrl, true);
}

async function resolveAudioStreamUrl(videoId, ytUrl, forceRefresh) {
  if (!forceRefresh) {
    const cached = streamUrlCache.get(videoId);
    if (cached && Date.now() - cached.ts < STREAM_URL_TTL_MS) return cached.url;
  }
  if (streamUrlInFlight.has(videoId)) return streamUrlInFlight.get(videoId);

  const p = (async () => {
    const out = await ytDlp(ytUrl, {
      format: 'bestaudio[ext=m4a]/bestaudio',
      getUrl: true,
      noWarnings: true,
      noPlaylist: true,
      ...getCookiesObj(),
      addHeader: [`User-Agent:${USER_AGENT}`],
    });
    const url = String(out || '').trim().split(/\r?\n/)[0];
    if (!url || !url.startsWith('http')) throw new Error('No audio stream URL found');
    streamUrlCache.set(videoId, { ts: Date.now(), url });
    return url;
  })().finally(() => {
    streamUrlInFlight.delete(videoId);
  });

  streamUrlInFlight.set(videoId, p);
  return p;
}

async function resolveVideoStreamUrl(videoId, ytUrl, forceRefresh) {
  if (!forceRefresh) {
    const cached = videoUrlCache.get(videoId);
    if (cached && Date.now() - cached.ts < STREAM_URL_TTL_MS) return cached.url;
  }
  if (videoUrlInFlight.has(videoId)) return videoUrlInFlight.get(videoId);

  const p = (async () => {
    const out = await ytDlp(ytUrl, {
      extractorArgs: 'youtube:player_client=android',
      format: 'best[ext=mp4][acodec!=none][vcodec!=none]/18',
      getUrl: true,
      noWarnings: true,
      noPlaylist: true,
      ...getCookiesObj(),
    });
    const url = String(out || '').trim().split(/\r?\n/)[0];
    if (!url || !url.startsWith('http')) throw new Error('No progressive video stream URL found');
    videoUrlCache.set(videoId, { ts: Date.now(), url });
    return url;
  })().finally(() => {
    videoUrlInFlight.delete(videoId);
  });

  videoUrlInFlight.set(videoId, p);
  return p;
}

function ensureCachedVideoStream(videoId, ytUrl, maxHeight = 480) {
  const q = [360, 480, 720, 1080].includes(Number(maxHeight)) ? Number(maxHeight) : 480;
  const cacheKey = `${videoId}-${q}`;
  const outPath = path.join(STREAM_CACHE_DIR, `${cacheKey}.mp4`);
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 10000) {
    try { fs.utimesSync(outPath, new Date(), new Date()); } catch {}
    return Promise.resolve(outPath);
  }
  if (videoStreamInFlight.has(cacheKey)) return videoStreamInFlight.get(cacheKey);

  const p = (async () => {
    const tmpDir = path.join(STREAM_CACHE_DIR, `tmp-${cacheKey}-${Date.now()}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      const dummyJob = { paused: false, cancelled: false, procs: new Set() };
      const flags = [
        '--concurrent-fragments', '16',
        '--no-playlist',
        '--no-warnings',
        '--no-part',
        ...getCookiesFlags(),
        '--add-header', `User-Agent:${USER_AGENT}`,
      ];
      const vFmt = `bestvideo[height<=${q}][ext=mp4][vcodec^=avc1]/bestvideo[height<=${q}][ext=mp4]/bestvideo[height<=${q}]/bestvideo`;
      const [vFile, aFile] = await Promise.all([
        downloadWithYtDlp(dummyJob, tmpDir, 'v', ytUrl, vFmt, path.join(tmpDir, 'v.%(ext)s'), flags, () => {}),
        downloadWithYtDlp(dummyJob, tmpDir, 'a', ytUrl, 'bestaudio[ext=m4a]/bestaudio', path.join(tmpDir, 'a.%(ext)s'), flags, () => {}),
      ]);
      const isM4a = path.extname(aFile).toLowerCase() === '.m4a';
      const aCodec = isM4a ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '128k'];
      const isH264 = path.extname(vFile).toLowerCase() === '.mp4';
      const vCodec = isH264 ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24'];
      const tmpOut = path.join(tmpDir, 'out.mp4');
      await runFfmpeg(dummyJob, ['-i', vFile, '-i', aFile, '-map', '0:v:0', '-map', '1:a:0', ...vCodec, ...aCodec, '-movflags', '+faststart', '-y', tmpOut]);
      fs.renameSync(tmpOut, outPath);
      return outPath;
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  })().finally(() => {
    videoStreamInFlight.delete(cacheKey);
  });

  videoStreamInFlight.set(cacheKey, p);
  return p;
}

function warmUpLibraryCache() {
  // Warm up key feeds + top stream URLs gently on boot so first clicks feel instant
  setTimeout(async () => {
    try {
      const [songs, videos] = await Promise.all([
        fetchLibrarySearch('trending_songs', 'Arijit Singh Shreya Ghoshal bollywood official song', 16, 'songs'),
        fetchLibrarySearch('trending_videos', 'official 4k music video hindi punjabi', 12, 'videos'),
        ...LIBRARY_ARTISTS.slice(0, 4).map(a => fetchLibrarySearch(`artist_${a.id}`, a.query, 6)),
        ...LIBRARY_ALBUMS.slice(0, 3).map(alb => fetchLibrarySearch(`album_${alb.id}`, alb.query, 6)),
      ]);
      for (const s of (songs || []).slice(0, 3)) {
        resolveAudioStreamUrl(s.id, s.url, false).catch(() => {});
      }
      for (const v of (videos || []).slice(0, 2)) {
        resolveVideoStreamUrl(v.id, v.url, false).catch(() => {});
      }
    } catch {}
  }, 800).unref();
}

function parseNum(val) {
  if (!val || val === 'NA' || val === 'None') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function sanitizeFilename(title) {
  const cleaned = (title || 'YTGrab-Download')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || 'YTGrab-Download';
}

function cleanYtDlpError(msg) {
  if (!msg) return 'Unknown error';
  const lines = msg.split(/\r?\n/).filter(l => l.includes('ERROR:'));
  if (lines.length) {
    return lines[lines.length - 1].replace(/^.*ERROR:\s*(\[[^\]]+\]\s*[^:]+:\s*)?/, '').trim();
  }
  return msg.split(/\r?\n/)[0].trim();
}

function formatMB(bytes) {
  return `~${(bytes / 1048576).toFixed(1)} MB`;
}

function formatMBPlain(bytes) {
  return ((bytes || 0) / 1048576).toFixed(1);
}

function extractVideoId(url) {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) return u.pathname.replace('/', '').split('/')[0] || null;
    if (u.searchParams.has('v')) return u.searchParams.get('v');
    const m = u.pathname.match(/\/shorts\/([^/?]+)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function isYouTubeURL(url) {
  try {
    const h = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(h);
  } catch {
    return false;
  }
}

function formatDuration(secs) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function getLanIPs() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

// ── HTTPS Self-Signed Cert & Dual HTTP/HTTPS Server Startup ────────────────
async function getOrCreateCert(lanIps) {
  fs.mkdirSync(CERT_DIR, { recursive: true });
  const keyPath = path.join(CERT_DIR, 'key.pem');
  const certPath = path.join(CERT_DIR, 'cert.pem');
  const metaPath = path.join(CERT_DIR, 'ips.json');
  const ipKey = JSON.stringify(lanIps);

  if (fs.existsSync(keyPath) && fs.existsSync(certPath) && fs.existsSync(metaPath)) {
    if (fs.readFileSync(metaPath, 'utf8') === ipKey) {
      return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
    }
  }

  const altNames = [
    { type: 2, value: 'localhost' },
    { type: 7, ip: '127.0.0.1' },
    ...lanIps.map(ip => ({ type: 7, ip })),
  ];
  const pems = await Promise.resolve(selfsigned.generate(
    [{ name: 'commonName', value: 'DhunVault Local' }],
    { days: 825, keySize: 2048, algorithm: 'sha256', extensions: [{ name: 'subjectAltName', altNames }] }
  ));

  fs.writeFileSync(keyPath, pems.private);
  fs.writeFileSync(certPath, pems.cert);
  fs.writeFileSync(metaPath, ipKey);
  return { key: pems.private, cert: pems.cert };
}

module.exports = app;

if (!process.env.VERCEL) {
  (async () => {
    const lanIps = getLanIPs();

    http.createServer(app).listen(PORT, '0.0.0.0', () => {
      console.log(`✅  DhunVault HTTP  → http://localhost:${PORT}`);
      for (const ip of lanIps) {
        console.log(`📱  Phone HTTP      → http://${ip}:${PORT}`);
      }
      warmUpLibraryCache();
    });

    if (!IS_CLOUD_HOST && process.env.DISABLE_LOCAL_HTTPS !== '1') {
      try {
        const creds = await getOrCreateCert(lanIps);
        https.createServer(creds, app).listen(HTTPS_PORT, '0.0.0.0', () => {
          console.log(`🔒  DhunVault HTTPS → https://localhost:${HTTPS_PORT}`);
          for (const ip of lanIps) {
            console.log(`🔒  Phone HTTPS     → https://${ip}:${HTTPS_PORT}`);
          }
        });
      } catch (err) {
        console.warn('⚠️  Could not start HTTPS server:', err.message);
      }
    }
  })();
}
