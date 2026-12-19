/* ============================================================================
 * J.A.R.V.I.S. v4 — Bilingual (English + Telugu) Live AI & System Assistant
 * - Speaks & understands English, Telugu (తెలుగు), and Tenglish naturally
 * - Live Cricket Scores & Real-Time Internet Search ($0 on Laptop & Mobile!)
 * - Exact System Volume ("Set volume to 20") + Spotify + Allowed Apps
 * ============================================================================ */

const STORAGE_KEYS = {
  SETTINGS: 'jarvis_settings_v4',
  HISTORY: 'jarvis_history_v2',
  TASKS: 'jarvis_tasks_v2',
  NOTES: 'jarvis_notes_v2',
  MEMORIES: 'jarvis_memories_v2',
  CUSTOM_APPS: 'jarvis_custom_apps_v3'
};

const DEFAULT_SETTINGS = {
  userName: 'Bhargav',
  languageMode: 'bilingual', // 'bilingual' | 'telugu' | 'english'
  provider: 'gemini-live',
  apiKey: '',
  liveModel: 'gemini-live-1',
  customLiveModel: '',
  liveVoice: 'Charon',
  pacing: 'balanced',
  echoGuard: true,
  webSearchTool: true,
  pushToTalk: false,
  restModel: 'gemini-3.8-flash',
  iosVolShortcut: '',
  voiceURI: '',
  muted: false,
  appVolume: 100
};

const BUILTIN_WEB_APPS = {
  spotify: { label: 'Spotify', url: 'https://open.spotify.com', searchUrl: 'https://open.spotify.com/search/' },
  youtube: { label: 'YouTube', url: 'https://m.youtube.com', searchUrl: 'https://m.youtube.com/results?search_query=' },
  'youtube music': { label: 'YouTube Music', url: 'https://music.youtube.com', searchUrl: 'https://music.youtube.com/search?q=' },
  jiosaavn: { label: 'JioSaavn', url: 'https://www.jiosaavn.com', searchUrl: 'https://www.jiosaavn.com/search/song/' },
  cricbuzz: { label: 'Cricbuzz', url: 'https://m.cricbuzz.com' },
  espncricinfo: { label: 'ESPNcricinfo', url: 'https://www.espncricinfo.com/live-cricket-score' },
  google: { label: 'Google', url: 'https://www.google.com', searchUrl: 'https://www.google.com/search?q=' },
  maps: { label: 'Google Maps', url: 'https://maps.google.com', searchUrl: 'https://maps.google.com/?q=' },
  gmail: { label: 'Gmail', url: 'https://mail.google.com' },
  calendar: { label: 'Google Calendar', url: 'https://calendar.google.com' },
  whatsapp: { label: 'WhatsApp', url: 'https://wa.me/' },
  github: { label: 'GitHub', url: 'https://github.com' },
  linkedin: { label: 'LinkedIn', url: 'https://www.linkedin.com' },
  stackoverflow: { label: 'Stack Overflow', url: 'https://stackoverflow.com', searchUrl: 'https://stackoverflow.com/search?q=' },
  leetcode: { label: 'LeetCode', url: 'https://leetcode.com' },
  news: { label: 'Google News', url: 'https://news.google.com' }
};

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('Storage error:', err);
  }
}

function loadSettingsWithMigration() {
  const v4 = loadJSON(STORAGE_KEYS.SETTINGS, null);
  if (v4) return { ...DEFAULT_SETTINGS, ...v4 };
  const prev =
    loadJSON('jarvis_settings_v3', null) ||
    loadJSON('jarvis_settings_v21', null) ||
    loadJSON('jarvis_settings_v2', null) ||
    loadJSON('jarvis_settings_v1', null);
  if (prev) {
    return {
      ...DEFAULT_SETTINGS,
      userName: prev.userName || DEFAULT_SETTINGS.userName,
      provider: prev.provider === 'groq' ? 'groq' : prev.provider === 'gemini-rest' ? 'gemini-rest' : 'gemini-live',
      apiKey: prev.apiKey || '',
      liveModel: prev.liveModel || 'gemini-live-1',
      customLiveModel: prev.customLiveModel || '',
      liveVoice: prev.liveVoice || 'Charon',
      pacing: prev.pacing || 'balanced',
      echoGuard: prev.echoGuard !== false,
      restModel: prev.restModel || 'gemini-3.8-flash',
      voiceURI: prev.voiceURI || '',
      muted: !!prev.muted
    };
  }
  return { ...DEFAULT_SETTINGS };
}

// State
let settings = loadSettingsWithMigration();
let chatHistory = loadJSON(STORAGE_KEYS.HISTORY, []);
let tasks = loadJSON(STORAGE_KEYS.TASKS, []);
let notes = loadJSON(STORAGE_KEYS.NOTES, []);
let memories = loadJSON(STORAGE_KEYS.MEMORIES, []);
let customApps = loadJSON(STORAGE_KEYS.CUSTOM_APPS, []);

let desktopBridge = { available: false, os: '', desktopApps: [] };
let currentState = 'idle';
let audioLevel = { mic: 0, ai: 0 };
let pendingImage = null;
let activeTimers = [];
let deferredInstallPrompt = null;

let liveUserBubble = null;
let liveAiBubble = null;
let liveUserTextAcc = '';
let liveAiTextAcc = '';

const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let isStdListening = false;
let ttsQueue = [];
let ttsSpeaking = false;

// DOM Elements
const els = {
  statusDot: document.getElementById('statusDot'),
  statusLabel: document.getElementById('statusLabel'),
  clockChip: document.getElementById('clockChip'),
  bridgeChip: document.getElementById('bridgeChip'),
  volChip: document.getElementById('volChip'),
  orbButton: document.getElementById('orbButton'),
  orbHint: document.getElementById('orbHint'),
  reactorCanvas: document.getElementById('reactorCanvas'),
  liveControls: document.getElementById('liveControls'),
  pttToggleBtn: document.getElementById('pttToggleBtn'),
  micMuteBtn: document.getElementById('micMuteBtn'),
  interruptBtn: document.getElementById('interruptBtn'),
  endLiveBtn: document.getElementById('endLiveBtn'),
  liveCaption: document.getElementById('liveCaption'),
  chatLog: document.getElementById('chatLog'),
  textInput: document.getElementById('textInput'),
  sendBtn: document.getElementById('sendBtn'),
  cameraBtn: document.getElementById('cameraBtn'),
  cameraInput: document.getElementById('cameraInput'),
  imagePreviewBar: document.getElementById('imagePreviewBar'),
  imagePreviewThumb: document.getElementById('imagePreviewThumb'),
  clearImageBtn: document.getElementById('clearImageBtn'),
  timersBar: document.getElementById('timersBar'),
  langQuickBtn: document.getElementById('langQuickBtn'),
  muteBtn: document.getElementById('muteBtn'),
  installBtn: document.getElementById('installBtn'),
  tasksBtn: document.getElementById('tasksBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsModal: document.getElementById('settingsModal'),
  tasksModal: document.getElementById('tasksModal'),
  userNameInput: document.getElementById('userNameInput'),
  languageModeSelect: document.getElementById('languageModeSelect'),
  providerSelect: document.getElementById('providerSelect'),
  apiKeyGroup: document.getElementById('apiKeyGroup'),
  apiKeyInput: document.getElementById('apiKeyInput'),
  apiKeyHelp: document.getElementById('apiKeyHelp'),
  liveModelGroup: document.getElementById('liveModelGroup'),
  liveModelSelect: document.getElementById('liveModelSelect'),
  customLiveModelInput: document.getElementById('customLiveModelInput'),
  liveVoiceGroup: document.getElementById('liveVoiceGroup'),
  liveVoiceSelect: document.getElementById('liveVoiceSelect'),
  pacingGroup: document.getElementById('pacingGroup'),
  pacingSelect: document.getElementById('pacingSelect'),
  echoGuardWrap: document.getElementById('echoGuardWrap'),
  echoGuardToggle: document.getElementById('echoGuardToggle'),
  webSearchToolWrap: document.getElementById('webSearchToolWrap'),
  webSearchToolToggle: document.getElementById('webSearchToolToggle'),
  restModelGroup: document.getElementById('restModelGroup'),
  modelInput: document.getElementById('modelInput'),
  iosShortcutGroup: document.getElementById('iosShortcutGroup'),
  iosVolShortcutInput: document.getElementById('iosVolShortcutInput'),
  browserVoiceGroup: document.getElementById('browserVoiceGroup'),
  voiceSelect: document.getElementById('voiceSelect'),
  testResultBox: document.getElementById('testResultBox'),
  testConnBtn: document.getElementById('testConnBtn'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  clearChatBtn: document.getElementById('clearChatBtn'),
  newTaskInput: document.getElementById('newTaskInput'),
  addTaskBtn: document.getElementById('addTaskBtn'),
  taskList: document.getElementById('taskList'),
  noteTitleInput: document.getElementById('noteTitleInput'),
  noteContentInput: document.getElementById('noteContentInput'),
  addNoteBtn: document.getElementById('addNoteBtn'),
  noteList: document.getElementById('noteList'),
  bridgeAppsInfo: document.getElementById('bridgeAppsInfo'),
  customAppName: document.getElementById('customAppName'),
  customAppUrl: document.getElementById('customAppUrl'),
  addCustomAppBtn: document.getElementById('addCustomAppBtn'),
  allowedAppsList: document.getElementById('allowedAppsList'),
  memoryList: document.getElementById('memoryList')
};

/* ============================================================================
 * 1. DESKTOP COMPANION BRIDGE DETECTION (Windows & macOS)
 * ============================================================================ */
async function probeDesktopBridge() {
  if (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    desktopBridge = { available: false, os: 'mobile/web', desktopApps: [] };
    updateTelemetry();
    return;
  }
  try {
    const res = await fetch('/api/bridge/status', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      desktopBridge = {
        available: true,
        os: data.os || 'Desktop',
        desktopApps: Array.isArray(data.allowed_apps) ? data.allowed_apps : []
      };
    }
  } catch {
    desktopBridge = { available: false, os: '', desktopApps: [] };
  }
  updateTelemetry();
}

async function callDesktopBridge(action, params = {}) {
  if (!desktopBridge.available) return null;
  const res = await fetch('/api/bridge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...params })
  });
  return await res.json();
}

/* ============================================================================
 * 2. ARC REACTOR VISUALIZER
 * ============================================================================ */
class ReactorVisualizer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.angle = 0;
    this.pulse = 0;
    this.smoothLevel = 0;
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  animate() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);

    const targetLevel = currentState === 'speaking' ? audioLevel.ai : currentState === 'listening' ? audioLevel.mic : 0;
    this.smoothLevel += (targetLevel - this.smoothLevel) * 0.22;

    const speed =
      currentState === 'thinking' || currentState === 'connecting' ? 0.055
        : currentState === 'speaking' ? 0.03 + this.smoothLevel * 0.03
        : currentState === 'listening' ? 0.02 + this.smoothLevel * 0.025
        : 0.008;
    this.angle += speed;
    this.pulse += currentState === 'idle' ? 0.04 : 0.14;

    const palette = {
      idle: { main: '#00d4ff', bright: '#73f0ff', glow: 'rgba(0, 212, 255, 0.25)' },
      connecting: { main: '#ffbf47', bright: '#ffe3a3', glow: 'rgba(255, 191, 71, 0.34)' },
      listening: { main: '#3cff9b', bright: '#a7ffd0', glow: 'rgba(60, 255, 155, 0.36)' },
      thinking: { main: '#ffbf47', bright: '#ffe3a3', glow: 'rgba(255, 191, 71, 0.34)' },
      speaking: { main: '#00eeff', bright: '#ffffff', glow: 'rgba(0, 238, 255, 0.48)' }
    }[currentState] || { main: '#00d4ff', bright: '#73f0ff', glow: 'rgba(0, 212, 255, 0.25)' };

    const audioBoost = this.smoothLevel * 22;
    const wave = Math.sin(this.pulse) * (currentState === 'idle' ? 3 : 6) + audioBoost;

    const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 114 + wave * 0.7);
    grad.addColorStop(0, palette.glow);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 114 + wave * 0.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.angle);
    ctx.strokeStyle = palette.main;
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 10, 6, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, 92 + audioBoost * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-this.angle * 1.4);
    ctx.strokeStyle = palette.bright;
    ctx.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 60, Math.sin(a) * 60);
      ctx.lineTo(Math.cos(a) * (76 + wave * 0.45), Math.sin(a) * (76 + wave * 0.45));
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = palette.main;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 48 + wave * 0.4, 0, Math.PI * 2);
    ctx.stroke();

    const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34 + wave * 0.35);
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.5, palette.bright);
    coreGrad.addColorStop(1, 'rgba(0, 212, 255, 0.08)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 34 + wave * 0.35, 0, Math.PI * 2);
    ctx.fill();

    requestAnimationFrame(this.animate);
  }
}

/* ============================================================================
 * 3. LIVE INTERNET SEARCH & CRICKET SCORE ENGINE (Works on Laptop & Mobile at $0)
 * ============================================================================ */

/**
 * Uses the user's free Gemini API key via standard REST generateContent WITH google_search grounding!
 * Why this is awesome: REST Gemini Flash has its own generous free Search Grounding tier and works
 * directly from Mobile GitHub Pages (full CORS support) without crashing the Live WebSocket!
 */
async function geminiRestGoogleSearch(query, extraInstruction = '') {
  const key = settings.apiKey.trim();
  if (!key || settings.provider === 'groq' || settings.webSearchTool === false) return null;

  // Try configured model first, then safe free-tier Flash fallbacks
  const candidates = Array.from(new Set([
    settings.restModel.trim() || 'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-2.0-flash'
  ])).filter((m) => m.includes('gemini'));

  for (const model of candidates) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key
        },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [{
              text: `${extraInstruction ? extraInstruction + '\n' : ''}Answer with the latest real-time factual data from Google Search in 2-4 crisp sentences. Include exact numbers, scores, dates, or standings if relevant.\nQuery: ${query}`
            }]
          }],
          tools: [{ google_search: {} }]
        })
      });

      if (!res.ok) continue;
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      const chunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = chunks.map((c) => c.web?.title).filter(Boolean).slice(0, 3);
      if (text) {
        return { source: `Live Google Search (${model})`, answer: text, sources };
      }
    } catch {
      // Try next fallback model
    }
  }
  return null;
}

async function fetchLiveCricketScores(teamOrMatch = '') {
  const filter = String(teamOrMatch || '').trim();

  // Tier 1: Desktop Bridge fetches ESPNcricinfo live RSS directly (instant, zero quota!)
  if (desktopBridge.available) {
    try {
      const desk = await callDesktopBridge('cricket_scores', { query: filter });
      if (desk && desk.ok && desk.scores && desk.scores.length) {
        return {
          source: 'ESPNcricinfo Live RSS (Desktop Bridge)',
          matches: desk.scores
        };
      }
    } catch {}
  }

  // Tier 2: Real-Time Gemini REST Google Search Grounding (works 24/7 on iPhone & Android GitHub Pages!)
  const searchPrompt = filter
    ? `Live cricket score right now for ${filter} (current runs, wickets, overs, match status, recent result)`
    : `Current live international and major cricket match scores right now today (India, IPL, Test, ODI, T20I)`;
  const grounded = await geminiRestGoogleSearch(searchPrompt, 'Fetch current live or most recent cricket match scores.');
  if (grounded) return grounded;

  // Tier 3: Zero-key CORS-friendly RSS-to-JSON bridge for ESPNcricinfo Live Scores
  try {
    const rssUrl = encodeURIComponent('https://static.cricinfo.com/rss/livescores.xml');
    const r = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${rssUrl}`);
    if (r.ok) {
      const data = await r.json();
      let items = (data.items || []).map((i) => i.title).filter(Boolean);
      if (filter) {
        const kw = filter.toLowerCase();
        const filtered = items.filter((t) => t.toLowerCase().includes(kw));
        if (filtered.length) items = filtered;
      }
      if (items.length) {
        return { source: 'ESPNcricinfo Live RSS', matches: items.slice(0, 6) };
      }
    }
  } catch {}

  return {
    found: false,
    note: 'Could not reach live score feed right now. Make sure your Gemini API key is set in Settings for live internet search.'
  };
}

async function fetchLiveWebSearch(query) {
  const q = String(query || '').trim();
  if (!q) return { error: 'Empty search query' };

  // Tier 1: Real-time Gemini REST Google Search Grounding (works on BOTH Mobile GitHub Pages & Laptop!)
  const grounded = await geminiRestGoogleSearch(q);
  if (grounded) return grounded;

  // Tier 2: Desktop Bridge live search (Google News RSS + DuckDuckGo Lite in Python, zero API quota!)
  if (desktopBridge.available) {
    try {
      const desk = await callDesktopBridge('web_search', { query: q });
      if (desk && desk.ok && desk.results && desk.results.length) {
        return { source: 'Live Web/News (Desktop Bridge)', results: desk.results };
      }
    } catch {}
  }

  // Tier 3: Wikipedia OpenSearch + DuckDuckGo Instant Answer (100% free, zero-key)
  try {
    const sRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=1&namespace=0&format=json&origin=*`
    );
    if (sRes.ok) {
      const sData = await sRes.json();
      const topTitle = sData?.[1]?.[0];
      if (topTitle) {
        const sumRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle)}`);
        if (sumRes.ok) {
          const sumData = await sumRes.json();
          if (sumData.extract) return { source: 'Wikipedia', title: sumData.title, summary: sumData.extract };
        }
      }
    }
  } catch {}

  try {
    const ddgRes = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`);
    if (ddgRes.ok) {
      const d = await ddgRes.json();
      const text = d.AbstractText || d.Answer || d.RelatedTopics?.[0]?.Text;
      if (text) return { source: 'DuckDuckGo', title: d.Heading || q, summary: text };
    }
  } catch {}

  return { found: false, query: q, note: 'No live result returned; answer concisely from your own knowledge and note if data may not be real-time.' };
}

/* ============================================================================
 * 4. LIVE FUNCTION DECLARATIONS (All Tools Available to Voice & Text)
 * ============================================================================ */
const LIVE_FUNCTION_DECLARATIONS = [
  {
    name: 'get_cricket_scores',
    description: 'Get live or latest cricket match scores (India, IPL, Test, ODI, T20I, etc.) from the internet right now.',
    parameters: {
      type: 'OBJECT',
      properties: {
        team_or_match: { type: 'STRING', description: 'Optional team or match name like "India", "Australia", "IPL", "RCB". Leave empty for all live matches.' }
      }
    }
  },
  {
    name: 'live_web_search',
    description: 'Search the live internet for ANY real-time or current information: breaking news, sports scores, stock/gold prices, movie releases, latest software/IT versions, train/flight info, or world facts.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Clear search query in English for best live results.' }
      },
      required: ['query']
    }
  },
  {
    name: 'set_system_volume',
    description: 'Set the system or assistant volume to an exact percentage from 0 to 100 (e.g., when user says "set volume to 20", "volume 50", "వాల్యూమ్ 20 పెట్టు").',
    parameters: {
      type: 'OBJECT',
      properties: {
        level: { type: 'INTEGER', description: 'Exact volume percentage between 0 and 100.' }
      },
      required: ['level']
    }
  },
  {
    name: 'play_music',
    description: 'Play or change to a specific song, artist, or playlist on Spotify (default), YouTube, YouTube Music, or JioSaavn.',
    parameters: {
      type: 'OBJECT',
      properties: {
        song_or_query: { type: 'STRING', description: 'Song name, movie name, or artist (Telugu, Hindi, or English).' },
        platform: { type: 'STRING', description: '"spotify" (default), "youtube", "youtube music", or "jiosaavn".' }
      },
      required: ['song_or_query']
    }
  },
  {
    name: 'media_control',
    description: 'Control music playback: next song, previous song, pause, resume/play, stop, volume_up, volume_down, mute.',
    parameters: {
      type: 'OBJECT',
      properties: {
        command: { type: 'STRING', description: 'One of: next, previous, pause, play, resume, stop, volume_up, volume_down, mute.' }
      },
      required: ['command']
    }
  },
  {
    name: 'open_allowed_app',
    description: 'Open any allowed application or website (Spotify, Chrome, VS Code, Calculator, Notepad, Terminal, YouTube, Cricbuzz, WhatsApp, Maps, Gmail, GitHub, JioSaavn, or custom apps).',
    parameters: {
      type: 'OBJECT',
      properties: {
        app_name: { type: 'STRING', description: 'App name to open.' },
        query: { type: 'STRING', description: 'Optional search query.' }
      },
      required: ['app_name']
    }
  },
  {
    name: 'get_weather',
    description: 'Get live weather temperature and conditions for a city or current location.',
    parameters: {
      type: 'OBJECT',
      properties: { city: { type: 'STRING', description: 'City name like Bangalore, Hyderabad, Pune, Vijayawada.' } }
    }
  },
  {
    name: 'set_timer',
    description: 'Start a countdown timer with spoken alert.',
    parameters: {
      type: 'OBJECT',
      properties: {
        duration_seconds: { type: 'INTEGER', description: 'Duration in seconds.' },
        label: { type: 'STRING', description: 'Short label.' }
      },
      required: ['duration_seconds']
    }
  },
  {
    name: 'add_task',
    description: 'Add a task or reminder.',
    parameters: {
      type: 'OBJECT',
      properties: { text: { type: 'STRING', description: 'Task description.' } },
      required: ['text']
    }
  },
  { name: 'list_tasks', description: 'List open tasks.', parameters: { type: 'OBJECT', properties: {} } },
  {
    name: 'complete_task',
    description: 'Mark a task completed.',
    parameters: {
      type: 'OBJECT',
      properties: { keyword: { type: 'STRING', description: 'Keyword from task.' } },
      required: ['keyword']
    }
  },
  {
    name: 'save_note',
    description: 'Save or update a local note/file.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Note title.' },
        content: { type: 'STRING', description: 'Note content.' }
      },
      required: ['title', 'content']
    }
  },
  { name: 'list_notes', description: 'List saved notes.', parameters: { type: 'OBJECT', properties: {} } },
  {
    name: 'save_memory',
    description: 'Remember a personal fact locally.',
    parameters: {
      type: 'OBJECT',
      properties: { fact: { type: 'STRING', description: 'Fact to remember.' } },
      required: ['fact']
    }
  },
  { name: 'get_device_status', description: 'Check time, date, battery, volume, and online status.', parameters: { type: 'OBJECT', properties: {} } }
];

async function executeToolCall(name, args = {}) {
  switch (name) {
    case 'get_cricket_scores':
      return await fetchLiveCricketScores(args.team_or_match || '');

    case 'live_web_search':
      return await fetchLiveWebSearch(args.query || '');

    case 'set_system_volume': {
      const level = Math.max(0, Math.min(100, Math.round(Number(args.level))));
      if (Number.isNaN(level)) return { error: 'Invalid volume level' };

      // 1. Always update J.A.R.V.I.S. own playback volume & HUD indicator
      settings.appVolume = level;
      saveJSON(STORAGE_KEYS.SETTINGS, settings);
      liveClient.setOutputVolume(level);
      updateTelemetry();

      // 2. If running on Laptop Desktop Bridge -> set REAL Windows/macOS master system volume!
      if (desktopBridge.available) {
        const res = await callDesktopBridge('set_volume', { level });
        return res || { ok: true, level, scope: 'system' };
      }

      // 3. Optional iPhone Apple Shortcut hook for real hardware volume on iOS
      if (settings.iosVolShortcut && settings.iosVolShortcut.trim()) {
        const scName = encodeURIComponent(settings.iosVolShortcut.trim());
        window.location.href = `shortcuts://run-shortcut?name=${scName}&input=text&text=${level}`;
        return { ok: true, level, scope: 'ios_shortcut', message: `Triggered iPhone shortcut "${settings.iosVolShortcut}" to set volume to ${level}%.` };
      }

      // 4. Standard Mobile PWA fallback (adjusts J.A.R.V.I.S. voice volume; explains mobile sandbox honestly)
      return {
        ok: true,
        level,
        scope: 'jarvis_app_audio',
        message: `Set J.A.R.V.I.S. voice volume to ${level}%. (Mobile browsers block web apps from changing phone hardware volume directly; for iPhone hardware volume, add a free Apple Shortcut in Settings.)`
      };
    }

    case 'play_music': {
      const song = String(args.song_or_query || '').trim();
      const platform = String(args.platform || 'spotify').toLowerCase().trim();
      if (!song) return { error: 'No song name specified.' };
      if (desktopBridge.available) {
        return await callDesktopBridge('play_music', { query: song, platform });
      }
      const encoded = encodeURIComponent(song);
      let url = `https://open.spotify.com/search/${encoded}`;
      if (platform.includes('youtube music')) url = `https://music.youtube.com/search?q=${encoded}`;
      else if (platform.includes('youtube')) url = `https://m.youtube.com/results?search_query=${encoded}`;
      else if (platform.includes('saavn')) url = `https://www.jiosaavn.com/search/song/${encoded}`;
      window.open(url, '_blank', 'noopener');
      return { status: 'opened_mobile_music', platform, song };
    }

    case 'media_control': {
      const cmd = String(args.command || '').toLowerCase().trim();
      if (desktopBridge.available) {
        return await callDesktopBridge('media_control', { command: cmd });
      }
      if (cmd === 'volume_up') return await executeToolCall('set_system_volume', { level: Math.min(100, settings.appVolume + 15) });
      if (cmd === 'volume_down') return await executeToolCall('set_system_volume', { level: Math.max(0, settings.appVolume - 15) });
      if (cmd === 'mute') return await executeToolCall('set_system_volume', { level: 0 });
      return { status: 'laptop_only', command: cmd, note: 'Background OS media keys work on laptop bridge.' };
    }

    case 'open_allowed_app': {
      const rawName = String(args.app_name || '').toLowerCase().trim();
      const q = String(args.query || '').trim();
      if (/\b(bank|hdfc|icici|sbi|axis|paytm|phonepe|gpay|google pay|upi|paypal|stripe|wallet|zerodha|groww)\b/i.test(rawName)) {
        return { blocked: true, reason: 'Banking and payment applications are blocked by J.A.R.V.I.S. safety guardrails.' };
      }
      const custom = customApps.find((a) => a.name.toLowerCase() === rawName || rawName.includes(a.name.toLowerCase()));
      if (custom) {
        window.open(custom.url, '_blank', 'noopener');
        return { status: 'opened_custom_app', app: custom.name, url: custom.url };
      }
      if (desktopBridge.available) {
        const res = await callDesktopBridge('open_app', { app_name: rawName, query: q });
        if (res && res.ok) return res;
      }
      const entry = BUILTIN_WEB_APPS[rawName] || Object.entries(BUILTIN_WEB_APPS).find(([k]) => rawName.includes(k))?.[1];
      if (entry) {
        const targetUrl = q && entry.searchUrl ? `${entry.searchUrl}${encodeURIComponent(q)}` : entry.url;
        window.open(targetUrl, '_blank', 'noopener');
        return { status: 'opened', app: entry.label, url: targetUrl };
      }
      return { status: 'not_in_allowlist', app_name: rawName };
    }

    case 'get_weather':
      return { report: await fetchFreeWeather(args.city || null) };

    case 'set_timer': {
      const secs = Math.max(1, Math.min(86400, parseInt(args.duration_seconds, 10) || 60));
      const label = args.label || formatDuration(secs);
      createTimer(secs, label);
      return { status: 'started', duration_seconds: secs, label };
    }

    case 'add_task': {
      const text = String(args.text || '').trim();
      if (!text) return { error: 'Empty task' };
      tasks.unshift({ id: Date.now(), text, done: false });
      saveJSON(STORAGE_KEYS.TASKS, tasks);
      renderWorkspace();
      return { status: 'added', task: text };
    }

    case 'list_tasks': {
      const open = tasks.filter((t) => !t.done).map((t) => t.text);
      return { open_tasks: open, count: open.length };
    }

    case 'complete_task': {
      const kw = String(args.keyword || '').toLowerCase();
      const found = tasks.find((t) => !t.done && t.text.toLowerCase().includes(kw));
      if (!found) return { status: 'not_found', keyword: kw };
      found.done = true;
      saveJSON(STORAGE_KEYS.TASKS, tasks);
      renderWorkspace();
      return { status: 'completed', task: found.text };
    }

    case 'save_note': {
      const title = String(args.title || 'note.txt').trim();
      const content = String(args.content || '').trim();
      const existing = notes.find((n) => n.title.toLowerCase() === title.toLowerCase());
      if (existing) { existing.content = content; existing.updatedAt = new Date().toISOString(); }
      else notes.unshift({ id: Date.now(), title, content, updatedAt: new Date().toISOString() });
      saveJSON(STORAGE_KEYS.NOTES, notes);
      renderWorkspace();
      return { status: 'saved', title };
    }

    case 'list_notes':
      return { notes: notes.map((n) => ({ title: n.title, content: n.content })) };

    case 'save_memory': {
      const fact = String(args.fact || '').trim();
      if (!fact) return { error: 'Empty fact' };
      memories.push({ id: Date.now(), text: fact, savedAt: new Date().toISOString() });
      saveJSON(STORAGE_KEYS.MEMORIES, memories);
      renderWorkspace();
      return { status: 'remembered', fact };
    }

    case 'get_device_status': {
      const now = new Date();
      let battery = 'unavailable';
      if (navigator.getBattery) {
        try {
          const b = await navigator.getBattery();
          battery = `${Math.round(b.level * 100)}% (${b.charging ? 'charging' : 'on battery'})`;
        } catch {}
      }
      return {
        time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        date: now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
        battery,
        volume_percent: settings.appVolume,
        language_mode: settings.languageMode,
        desktop_bridge: desktopBridge.available ? `Connected (${desktopBridge.os})` : 'Mobile/Web Mode',
        open_tasks: tasks.filter((t) => !t.done).length,
        active_timers: activeTimers.length
      };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

/* ============================================================================
 * 5. SYSTEM PROMPT (Bilingual English + Telugu + Live Internet & Volume Rules)
 * ============================================================================ */
function buildSystemPrompt(isVoiceLive = false) {
  const memText = memories.length ? `\nUser memories:\n- ${memories.map((m) => m.text).join('\n- ')}` : '';
  const openTasks = tasks.filter((t) => !t.done);
  const taskText = openTasks.length ? `\nOpen tasks:\n- ${openTasks.map((t) => t.text).join('\n- ')}` : '';
  const appsList = Array.from(new Set([...Object.keys(BUILTIN_WEB_APPS), ...desktopBridge.desktopApps, ...customApps.map((a) => a.name)])).join(', ');

  let langRule = '';
  if (settings.languageMode === 'telugu') {
    langRule =
      `LANGUAGE RULE: The user prefers Telugu (తెలుగు). Understand Telugu, Tenglish, and English, and ALWAYS reply in natural, polite, conversational Telugu (use simple everyday spoken Telugu — avoid overly textbook Sanskritized words; technical IT terms like Spring Boot, API, server can remain in English). NEVER switch to Spanish or unrelated languages.`;
  } else if (settings.languageMode === 'english') {
    langRule =
      `LANGUAGE RULE: The user speaks English (Indian English accent). Interpret spoken audio as English and reply in clear English. NEVER switch to Spanish or unrelated languages.`;
  } else {
    langRule =
      `LANGUAGE RULE (BILINGUAL ENGLISH + TELUGU): The user speaks BOTH English (Indian English) and Telugu (తెలుగు), or a natural Tenglish mix. ` +
      `- If the user speaks in Telugu OR asks you to talk in Telugu ("talk in Telugu", "తెలుగులో మాట్లాడు"), immediately speak back in natural, friendly, conversational Telugu!\n` +
      `- If the user speaks in English, reply in English.\n` +
      `- ONLY use English or Telugu. NEVER hallucinate or switch into Spanish, French, or unrelated languages.`;
  }

  const todayStr = new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  return (
    `You are J.A.R.V.I.S., ${settings.userName}'s fast, intelligent personal AI assistant. Today is ${todayStr}.\n` +
    `${langRule}\n` +
    `REAL-TIME INTERNET & TOOLS (CRITICAL — ALWAYS USE TOOLS FOR LIVE DATA):\n` +
    `1. CRICKET SCORES: Whenever the user asks about cricket scores, live matches, IPL, India match, or sports results, IMMEDIATELY call get_cricket_scores (and if needed, live_web_search). NEVER say you cannot check live scores!\n` +
    `2. LIVE INTERNET QUERIES: Whenever the user asks about current news, today's events, stock/gold prices, movie releases, latest tech versions, or anything happening right now in the world, IMMEDIATELY call live_web_search with a concise English query, then explain the answer in the user's chosen language (Telugu or English)!\n` +
    `3. SYSTEM VOLUME: When the user says "set volume to 20", "volume 40", "వాల్యూమ్ 20 పెట్టు", etc., IMMEDIATELY call set_system_volume with that exact number (0-100). For "volume up/down/mute", call media_control.\n` +
    `4. SPOTIFY & APPS: For playing/changing songs ("play <song> on Spotify", "change song to <song>"), call play_music. For next/previous/pause/resume, call media_control. For opening apps (${appsList}), call open_allowed_app. Never open banking/payment apps.\n` +
    `5. IT & GENERAL KNOWLEDGE: Answer Java, Spring Boot, microservices, React, SQL, system design, and world questions clearly and directly.\n` +
    (isVoiceLive
      ? `VOICE STYLE: Keep spoken answers crisp (2-4 sentences unless detail is requested). Confirm actions briefly (1 short sentence).`
      : `STYLE: Crisp, structured, and easy to read or hear.`) +
    memText +
    taskText
  );
}

/* ============================================================================
 * 6. GEMINI LIVE SESSION CONTROLLER
 * ============================================================================ */
const liveClient = new window.GeminiLiveClient({
  onStatus: (state, label) => setAssistantState(state, label),
  onAudioLevel: (who, level) => { audioLevel[who] = level; },
  onConnected: () => {
    els.liveControls.classList.remove('hidden');
    liveClient.setOutputVolume(settings.appVolume);
    syncLiveControlButtons();
    const langTag = settings.languageMode === 'telugu' ? 'తెలుగు' : settings.languageMode === 'english' ? 'English' : 'English + తెలుగు';
    addSystemNote(`Live Voice ready (${langTag}). Try: "Live cricket score", "తెలుగులో మాట్లాడు", or "Set volume to 20".`);
  },
  onDisconnected: (code, reason) => {
    els.liveControls.classList.add('hidden');
    hideLiveCaption();
    finalizeLiveBubbles();
    setAssistantState('idle');
    if (code && code !== 1000 && code !== 1005) {
      addSystemNote(`Live session ended (code ${code}${reason ? ': ' + reason : ''}). Tap orb to reconnect.`);
    }
  },
  onInputTranscript: (chunk) => {
    if (liveAiBubble) finalizeAiBubble();
    liveUserTextAcc += chunk;
    showLiveCaption(`🎙 ${liveUserTextAcc.trim()}`);
    if (!liveUserBubble) liveUserBubble = createStreamingBubble('user');
    liveUserBubble.body.textContent = liveUserTextAcc.trim();
    scrollChatBottom();
  },
  onOutputTranscript: (chunk) => {
    if (liveUserBubble) finalizeUserBubble();
    hideLiveCaption();
    liveAiTextAcc += chunk;
    if (!liveAiBubble) liveAiBubble = createStreamingBubble('jarvis');
    liveAiBubble.body.textContent = liveAiTextAcc.trim();
    scrollChatBottom();
  },
  onModelText: (chunk) => {
    if (!liveAiBubble) liveAiBubble = createStreamingBubble('jarvis');
    liveAiTextAcc += chunk;
    liveAiBubble.body.textContent = liveAiTextAcc.trim();
    scrollChatBottom();
  },
  onInterrupted: () => { finalizeAiBubble(); hideLiveCaption(); },
  onTurnComplete: () => { finalizeLiveBubbles(); hideLiveCaption(); },
  onToolCalls: async (functionCalls) => {
    const responses = [];
    for (const fc of functionCalls) {
      addSystemNote(`⚡ ${fc.name}(${JSON.stringify(fc.args || {})})`);
      try {
        const result = await executeToolCall(fc.name, fc.args || {});
        responses.push({ id: fc.id, name: fc.name, response: { result } });
      } catch (err) {
        responses.push({ id: fc.id, name: fc.name, response: { error: err.message } });
      }
    }
    liveClient.sendToolResponses(responses);
  },
  onLog: (note) => addSystemNote(note)
});

function syncLiveControlButtons() {
  els.micMuteBtn.textContent = liveClient.micMuted ? '🔇 Mic Muted' : '🎙 Mic On';
  els.micMuteBtn.classList.toggle('active-muted', liveClient.micMuted);
  els.pttToggleBtn.textContent = settings.pushToTalk ? '👆 Hold-to-Talk' : '🙌 Hands-Free';
  els.pttToggleBtn.classList.toggle('active-ptt', settings.pushToTalk);
}

function createStreamingBubble(role) {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  const meta = document.createElement('span');
  meta.className = 'msg-meta';
  meta.textContent = role === 'jarvis' ? 'J.A.R.V.I.S.' : settings.userName;
  const body = document.createElement('span');
  div.append(meta, body);
  els.chatLog.appendChild(div);
  scrollChatBottom();
  return { div, body };
}

function finalizeUserBubble() { if (liveUserTextAcc.trim()) pushHistory('user', liveUserTextAcc.trim()); liveUserBubble = null; liveUserTextAcc = ''; }
function finalizeAiBubble() { if (liveAiTextAcc.trim()) pushHistory('jarvis', liveAiTextAcc.trim()); liveAiBubble = null; liveAiTextAcc = ''; }
function finalizeLiveBubbles() { finalizeUserBubble(); finalizeAiBubble(); }
function showLiveCaption(text) { els.liveCaption.textContent = text; els.liveCaption.classList.remove('hidden'); }
function hideLiveCaption() { els.liveCaption.classList.add('hidden'); els.liveCaption.textContent = ''; }

async function startLiveSession() {
  if (!settings.apiKey.trim()) {
    addMessage('jarvis', 'Open ⚙ Settings, paste your free Gemini API key from aistudio.google.com, click Test Key, then Save.');
    openSettingsModal();
    return;
  }

  liveClient.unlockAudio();

  try {
    const resolvedModel =
      settings.liveModel === 'custom' && settings.customLiveModel.trim()
        ? settings.customLiveModel.trim()
        : settings.liveModel || 'gemini-live-1';

    await liveClient.connect({
      apiKey: settings.apiKey,
      model: resolvedModel,
      voiceName: settings.liveVoice || 'Charon',
      pacing: settings.pacing || 'balanced',
      echoGuard: settings.echoGuard !== false,
      pushToTalk: !!settings.pushToTalk,
      enableSearch: false, // We use our dedicated live_web_search & get_cricket_scores tools to avoid Live WS 1011 quota blocks!
      systemInstruction: buildSystemPrompt(true),
      functionDeclarations: LIVE_FUNCTION_DECLARATIONS
    });
  } catch (err) {
    setAssistantState('idle');
    els.liveControls.classList.add('hidden');
    addMessage('jarvis', `Could not start Live Voice: ${err.message}`);
  }
}

function stopLiveSession() {
  liveClient.disconnect();
  els.liveControls.classList.add('hidden');
  hideLiveCaption();
  finalizeLiveBubbles();
  setAssistantState('idle');
}

/* ============================================================================
 * 7. FALLBACK SPEECH & STREAMING ENGINE (Supports Telugu te-IN + English en-IN)
 * ============================================================================ */
function getFallbackSpeechLang() {
  return settings.languageMode === 'telugu' ? 'te-IN' : 'en-IN';
}

function initFallbackSpeech() {
  if (!SpeechRecognitionAPI) return;
  recognition = new SpeechRecognitionAPI();
  recognition.lang = getFallbackSpeechLang();
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = '';

  recognition.onstart = () => {
    isStdListening = true;
    finalTranscript = '';
    setAssistantState('listening', 'LISTENING...');
    showLiveCaption('🎙 Listening...');
  };
  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const piece = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalTranscript += piece + ' ';
      else interim += piece;
    }
    const preview = (finalTranscript + interim).trim();
    if (preview) showLiveCaption(`🎙 ${preview}`);
  };
  recognition.onerror = (event) => {
    isStdListening = false;
    hideLiveCaption();
    if (event.error === 'not-allowed') addMessage('jarvis', 'Microphone access blocked. Allow mic permission in browser settings.');
    setAssistantState('idle');
  };
  recognition.onend = () => {
    isStdListening = false;
    hideLiveCaption();
    const spoken = finalTranscript.trim();
    finalTranscript = '';
    if (spoken) handleTextOrFallbackMessage(spoken);
    else if (currentState === 'listening') setAssistantState('idle');
  };
}

function startFallbackListening() {
  if (!recognition) {
    addMessage('jarvis', 'Browser speech recognition unavailable here. Use Gemini Live Voice mode or type below.');
    return;
  }
  cancelTTS();
  recognition.lang = getFallbackSpeechLang();
  try { recognition.start(); } catch {}
}

function stopFallbackListening() {
  if (recognition && isStdListening) recognition.stop();
  isStdListening = false;
  hideLiveCaption();
  setAssistantState('idle');
}

function enqueueSpeechSentence(sentence) {
  if (settings.muted || !('speechSynthesis' in window)) return;
  const clean = sentence.replace(/[*_`#>-]/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return;
  ttsQueue.push(clean);
  if (!ttsSpeaking) pumpTTSQueue();
}

function pumpTTSQueue() {
  if (!ttsQueue.length) {
    ttsSpeaking = false;
    if (!liveClient.isConnected) setAssistantState('idle');
    return;
  }
  ttsSpeaking = true;
  const text = ttsQueue.shift();
  const utt = new SpeechSynthesisUtterance(text);
  const hasTelugu = /[\u0C00-\u0C7F]/.test(text);
  const voice = pickBrowserVoice(hasTelugu);
  if (voice) utt.voice = voice;
  utt.lang = hasTelugu ? 'te-IN' : 'en-IN';
  utt.volume = Math.max(0, Math.min(1, settings.appVolume / 100));
  utt.rate = 1.02;
  utt.onstart = () => setAssistantState('speaking', 'SPEAKING...');
  utt.onend = () => pumpTTSQueue();
  utt.onerror = () => pumpTTSQueue();
  window.speechSynthesis.speak(utt);
}

function cancelTTS() {
  ttsQueue = [];
  ttsSpeaking = false;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function populateBrowserVoices() {
  if (!('speechSynthesis' in window)) return;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return;
  els.voiceSelect.innerHTML = '';
  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = 'Auto (English / Telugu)';
  els.voiceSelect.appendChild(autoOpt);
  voices.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.voiceURI;
    opt.textContent = `${v.name} (${v.lang})`;
    if (v.voiceURI === settings.voiceURI) opt.selected = true;
    els.voiceSelect.appendChild(opt);
  });
}

function pickBrowserVoice(preferTelugu = false) {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  if (preferTelugu) {
    const te = voices.find((v) => /^te/i.test(v.lang) || /telugu/i.test(v.name));
    if (te) return te;
  }
  if (settings.voiceURI) {
    const match = voices.find((v) => v.voiceURI === settings.voiceURI);
    if (match) return match;
  }
  return (
    voices.find((v) => /daniel/i.test(v.name) && /en-GB/i.test(v.lang)) ||
    voices.find((v) => /google uk english male/i.test(v.name)) ||
    voices.find((v) => /en-IN/i.test(v.lang)) ||
    voices.find((v) => /en/i.test(v.lang)) ||
    voices[0]
  );
}

/* ============================================================================
 * 8. LOCAL COMMAND FAST-PATH & STREAMING TEXT / VISION
 * ============================================================================ */
async function tryFastLocalSkill(input) {
  const q = input.trim();
  const lower = q.toLowerCase();

  // Exact volume control: "set volume to 20", "volume 20", "set 20", "వాల్యూమ్ 20"
  const volMatch = q.match(/(?:set\s+(?:the\s+)?(?:system\s+)?volume\s*(?:to|at)?|volume\s*(?:to|at)?|వాల్యూమ్)\s*(\d{1,3})\s*%?/i) ||
                   q.match(/^set\s+(\d{1,3})\s*%?$/i);
  if (volMatch) {
    const lvl = parseInt(volMatch[1], 10);
    if (lvl >= 0 && lvl <= 100) {
      const res = await executeToolCall('set_system_volume', { level: lvl });
      return res?.message || `Volume set to ${lvl}%.`;
    }
  }

  // Live Cricket Scores
  if (/\b(cricket|ipl|cricinfo|cricbuzz|t20|odi|test match)\b.*\b(score|match|live|won|result)\b|\b(live|today'?s?)\s+cricket/i.test(lower)) {
    const res = await executeToolCall('get_cricket_scores', { team_or_match: q });
    if (res?.answer) return res.answer;
    if (res?.matches?.length) return `Live Cricket Scores:\n• ${res.matches.join('\n• ')}`;
    return res?.note || 'Could not retrieve live cricket scores right now.';
  }

  // Play / Change Song
  const playMatch = q.match(/^(?:play|change\s+(?:the\s+)?song\s+to|switch\s+(?:the\s+)?song\s+to|put\s+on)\s+(.+?)(?:\s+on\s+(spotify|youtube music|youtube|jiosaavn))?$/i);
  if (playMatch) {
    const song = playMatch[1].trim();
    const platform = (playMatch[2] || 'spotify').toLowerCase();
    const res = await executeToolCall('play_music', { song_or_query: song, platform });
    return res?.message || `Playing "${song}" on ${platform}.`;
  }

  // Media Controls
  if (/^(next|skip)(\s+(song|track))?$/i.test(lower)) {
    const res = await executeToolCall('media_control', { command: 'next' });
    return res?.message || res?.note || 'Next track.';
  }
  if (/^(previous|prev|last)\s*(song|track)?$/i.test(lower)) {
    const res = await executeToolCall('media_control', { command: 'previous' });
    return res?.message || res?.note || 'Previous track.';
  }
  if (/^(pause|stop)\s*(music|song|spotify)?$/i.test(lower)) {
    const res = await executeToolCall('media_control', { command: 'pause' });
    return res?.message || res?.note || 'Paused.';
  }
  if (/^(resume|play)\s*(music|song|spotify)?$/i.test(lower)) {
    const res = await executeToolCall('media_control', { command: 'resume' });
    return res?.message || res?.note || 'Resumed.';
  }
  if (/volume\s*up|increase\s*volume/i.test(lower)) {
    const res = await executeToolCall('media_control', { command: 'volume_up' });
    return res?.message || 'Volume increased.';
  }
  if (/volume\s*down|decrease\s*volume/i.test(lower)) {
    const res = await executeToolCall('media_control', { command: 'volume_down' });
    return res?.message || 'Volume decreased.';
  }

  // Open Allowed App
  const openMatch = q.match(/^(?:open|launch|start)\s+(.+)$/i);
  if (openMatch) {
    const target = openMatch[1].trim();
    const res = await executeToolCall('open_allowed_app', { app_name: target });
    if (res?.blocked) return res.reason;
    if (res?.status && res.status !== 'not_in_allowlist') return res.message || `Opening ${target}.`;
  }

  if (/^(what('?s| is)? the )?time\b|current time/i.test(lower)) {
    const res = await executeToolCall('get_device_status');
    return `It is ${res.time}, ${settings.userName}.`;
  }
  if (/diagnostic|system status|battery|status report/i.test(lower)) {
    const r = await executeToolCall('get_device_status');
    return `Systems operational.\n• Time: ${r.time}\n• Mode: ${r.desktop_bridge}\n• Volume: ${r.volume_percent}% | Language: ${r.language_mode}\n• Open Tasks: ${r.open_tasks} | Timers: ${r.active_timers}`;
  }
  const timerMatch = lower.match(/timer.*?(\d+)\s*(second|sec|minute|min|hour|hr)s?/i);
  if (timerMatch) {
    const amt = parseInt(timerMatch[1], 10);
    const unit = timerMatch[2];
    const mult = unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1;
    await executeToolCall('set_timer', { duration_seconds: amt * mult, label: `${amt} ${unit}` });
    return `Timer set for ${amt} ${unit}${amt > 1 ? 's' : ''}.`;
  }
  const addTaskMatch = q.match(/^(?:add\s+(.+?)\s+to\s+(?:my\s+)?(?:tasks?|to-?do|list)|remind me to\s+(.+))$/i);
  if (addTaskMatch) {
    const taskText = (addTaskMatch[1] || addTaskMatch[2]).trim();
    await executeToolCall('add_task', { text: taskText });
    return `Added "${taskText}" to your tasks.`;
  }
  if (/^(show|list|what are)\s+(my\s+)?(tasks?|to-?do|reminders?)/i.test(lower) || lower === 'my tasks') {
    const r = await executeToolCall('list_tasks');
    if (!r.count) return 'Your task list is clear.';
    return `Open tasks:\n${r.open_tasks.map((t, i) => `${i + 1}. ${t}`).join('\n')}`;
  }
  if (/\bweather\b/i.test(lower)) {
    const cityMatch = q.match(/weather\s+(?:in|for|at)\s+([a-zA-Z\s,]+?)(?:\?|$)/i);
    return await fetchFreeWeather(cityMatch ? cityMatch[1].trim() : null);
  }
  return null;
}

async function handleTextOrFallbackMessage(rawText) {
  const text = rawText.trim();
  if (!text && !pendingImage) return;

  const imgToSend = pendingImage;
  clearPendingImage();

  if (liveClient.isConnected) {
    addMessage('user', text || '[Camera snapshot sent]', imgToSend?.dataUrl);
    if (imgToSend) liveClient.sendImage(imgToSend.base64, imgToSend.mimeType, text || 'Describe what you see.');
    else liveClient.sendText(text);
    return;
  }

  addMessage('user', text || '[Photo sent]', imgToSend?.dataUrl);
  setAssistantState('thinking', 'THINKING...');

  try {
    if (!imgToSend) {
      const localReply = await tryFastLocalSkill(text);
      if (localReply) {
        addMessage('jarvis', localReply);
        enqueueSpeechSentence(localReply);
        if (settings.muted) setAssistantState('idle');
        return;
      }
    }

    if (settings.provider === 'builtin' || !settings.apiKey.trim()) {
      const msg = 'Offline mode active. Paste your free Gemini API key in ⚙ Settings for Live Telugu/English Voice & live internet search.';
      addMessage('jarvis', msg);
      enqueueSpeechSentence(msg);
      return;
    }

    await streamAIResponse(text, imgToSend);
  } catch (err) {
    addMessage('jarvis', `Error: ${err.message}`);
    setAssistantState('idle');
  }
}

async function streamAIResponse(userText, imagePayload) {
  const bubble = createStreamingBubble('jarvis');
  let fullText = '';
  let spokenBuffer = '';

  const flushSentenceIfReady = (force = false) => {
    const match = force ? [spokenBuffer] : spokenBuffer.match(/^([\s\S]*?[.!?।](?:\s|$))/);
    if (match && match[0].trim()) {
      enqueueSpeechSentence(match[0].trim());
      spokenBuffer = force ? '' : spokenBuffer.slice(match[0].length);
    }
  };

  const recent = chatHistory.slice(-10);

  if (settings.provider === 'groq') {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey.trim()}` },
      body: JSON.stringify({
        model: settings.restModel.trim() || 'llama-3.3-70b-versatile',
        stream: true,
        messages: [
          { role: 'system', content: buildSystemPrompt(false) },
          ...recent.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text })),
          { role: 'user', content: userText }
        ]
      })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error?.message || `Groq HTTP ${res.status}`);
    }
    await readSSEStream(res, (jsonStr) => {
      if (jsonStr === '[DONE]') return;
      const obj = JSON.parse(jsonStr);
      const delta = obj.choices?.[0]?.delta?.content || '';
      if (delta) {
        fullText += delta;
        spokenBuffer += delta;
        bubble.body.textContent = fullText;
        scrollChatBottom();
        flushSentenceIfReady(false);
      }
    });
  } else {
    const model = settings.restModel.trim() || 'gemini-3.8-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
    const contents = recent.map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }]
    }));
    const parts = [{ text: userText || 'Describe what you see in this image.' }];
    if (imagePayload) parts.push({ inline_data: { mime_type: imagePayload.mimeType, data: imagePayload.base64 } });
    contents.push({ role: 'user', parts });

    const bodyPayload = {
      system_instruction: { parts: [{ text: buildSystemPrompt(false) }] },
      contents
    };
    if (settings.webSearchTool !== false) bodyPayload.tools = [{ google_search: {} }];

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey.trim() },
      body: JSON.stringify(bodyPayload)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error?.message || `Gemini HTTP ${res.status}`);
    }
    await readSSEStream(res, (jsonStr) => {
      const obj = JSON.parse(jsonStr);
      const delta = obj.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      if (delta) {
        fullText += delta;
        spokenBuffer += delta;
        bubble.body.textContent = fullText;
        scrollChatBottom();
        flushSentenceIfReady(false);
      }
    });
  }

  flushSentenceIfReady(true);
  if (fullText.trim()) pushHistory('jarvis', fullText.trim());
  else bubble.body.textContent = 'No response returned.';
  if (settings.muted) setAssistantState('idle');
}

async function readSSEStream(response, onData) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('data:')) {
        const dataStr = trimmed.slice(5).trim();
        if (dataStr) { try { onData(dataStr); } catch {} }
      }
    }
  }
}

/* ============================================================================
 * 9. WEATHER & TIMERS
 * ============================================================================ */
async function fetchFreeWeather(cityName) {
  try {
    let lat, lon, label;
    if (cityName) {
      const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=1`);
      const geoData = await geoRes.json();
      if (!geoData.results || !geoData.results.length) return `Could not find "${cityName}".`;
      lat = geoData.results[0].latitude;
      lon = geoData.results[0].longitude;
      label = `${geoData.results[0].name}, ${geoData.results[0].country || ''}`.trim().replace(/,$/, '');
    } else {
      const coords = await new Promise((resolve, reject) => {
        if (!navigator.geolocation) return reject(new Error('No geo'));
        navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), reject, { timeout: 5000 });
      }).catch(() => null);
      if (!coords) return 'Location permission is off. Ask for a city like "Weather in Hyderabad" or "Weather in Bangalore".';
      lat = coords.latitude;
      lon = coords.longitude;
      label = 'your location';
    }
    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`
    );
    const wData = await wRes.json();
    const c = wData.current;
    const desc = {
      0: 'clear skies', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast',
      45: 'foggy', 51: 'light drizzle', 61: 'light rain', 63: 'moderate rain',
      65: 'heavy rain', 80: 'rain showers', 95: 'thunderstorm'
    }[c.weather_code] || 'variable conditions';
    return `Weather in ${label}: ${c.temperature_2m}°C, ${desc}, humidity ${c.relative_humidity_2m}%, wind ${c.wind_speed_10m} km/h.`;
  } catch {
    return 'Unable to fetch weather right now.';
  }
}

function formatDuration(secs) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m ? (s ? `${m}m ${s}s` : `${m} min`) : `${s} sec`;
}

function createTimer(seconds, label) {
  const timer = { id: Date.now() + Math.random(), label, remaining: seconds };
  activeTimers.push(timer);
  renderTimers();
  timer.interval = setInterval(() => {
    timer.remaining -= 1;
    if (timer.remaining <= 0) {
      clearInterval(timer.interval);
      activeTimers = activeTimers.filter((t) => t.id !== timer.id);
      renderTimers();
      const alertText = `${settings.userName}, your ${timer.label} timer is complete.`;
      addMessage('jarvis', `⏰ ${alertText}`);
      playChime();
      if (!liveClient.isConnected) enqueueSpeechSentence(alertText);
      if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
    } else {
      renderTimers();
    }
  }, 1000);
}

function playChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    [880, 1174].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, ctx.currentTime + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.16);
      osc.stop(ctx.currentTime + idx * 0.16 + 0.35);
    });
  } catch {}
}

function renderTimers() {
  if (!activeTimers.length) { els.timersBar.classList.add('hidden'); els.timersBar.innerHTML = ''; return; }
  els.timersBar.classList.remove('hidden');
  els.timersBar.innerHTML = activeTimers
    .map((t) => `<span class="timer-pill">⏱ ${Math.floor(t.remaining / 60)}:${String(t.remaining % 60).padStart(2, '0')} · ${escapeHtml(t.label)}</span>`)
    .join('');
}

/* ============================================================================
 * 10. UI HELPERS, WORKSPACE & SETTINGS
 * ============================================================================ */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function syncLangButton() {
  const map = { bilingual: 'EN+తె', telugu: 'తెలుగు', english: 'EN' };
  els.langQuickBtn.textContent = map[settings.languageMode] || 'EN+తె';
}

function setAssistantState(state, customLabel) {
  currentState = state;
  els.statusDot.className = `status-dot ${state}`;
  const modeName =
    settings.provider === 'gemini-live' ? 'LIVE VOICE'
      : settings.provider === 'gemini-rest' ? 'GEMINI STREAM'
      : settings.provider === 'groq' ? 'GROQ STREAM'
      : 'OFFLINE';
  const labels = {
    idle: `STANDBY · ${modeName}`,
    connecting: 'CONNECTING LIVE...',
    listening: 'LISTENING...',
    thinking: 'PROCESSING...',
    speaking: 'SPEAKING...'
  };
  els.statusLabel.textContent = customLabel || labels[state];

  if (liveClient.isConnected) {
    if (settings.pushToTalk) {
      els.orbHint.textContent = liveClient.pttActive ? 'RELEASE WHEN DONE' : 'HOLD ORB TO SPEAK';
    } else {
      const langPrompt = settings.languageMode === 'telugu' ? 'తెలుగులో మాట్లాడండి' : 'EN / తెలుగు READY';
      els.orbHint.textContent = state === 'speaking' ? 'SPEAK OR TAP TO INTERRUPT' : `LIVE · ${langPrompt}`;
    }
  } else if (settings.provider === 'gemini-live') {
    els.orbHint.textContent = state === 'connecting' ? 'CONNECTING...' : 'TAP TO START LIVE VOICE';
  } else {
    els.orbHint.textContent = state === 'listening' ? 'TAP TO STOP' : state === 'speaking' ? 'TAP TO INTERRUPT' : 'TAP TO SPEAK';
  }
}

function scrollChatBottom() { els.chatLog.scrollTop = els.chatLog.scrollHeight; }
function pushHistory(role, text) {
  chatHistory.push({ role, text });
  if (chatHistory.length > 40) chatHistory = chatHistory.slice(-40);
  saveJSON(STORAGE_KEYS.HISTORY, chatHistory);
}

function addMessage(role, text, imageUrl = null, persist = true) {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  const meta = document.createElement('span');
  meta.className = 'msg-meta';
  meta.textContent = role === 'jarvis' ? 'J.A.R.V.I.S.' : settings.userName;
  div.appendChild(meta);
  div.appendChild(document.createTextNode(text));
  if (imageUrl) {
    const img = document.createElement('img');
    img.src = imageUrl;
    img.className = 'chat-thumb';
    img.alt = 'Attached snapshot';
    div.appendChild(img);
  }
  els.chatLog.appendChild(div);
  scrollChatBottom();
  if (persist) pushHistory(role, text);
}

function addSystemNote(text) {
  const div = document.createElement('div');
  div.className = 'msg system-note';
  div.textContent = text;
  els.chatLog.appendChild(div);
  scrollChatBottom();
}

function clearPendingImage() {
  pendingImage = null;
  els.imagePreviewBar.classList.add('hidden');
  els.cameraInput.value = '';
}

function renderWorkspace() {
  // Tasks
  els.taskList.innerHTML = '';
  if (!tasks.length) els.taskList.innerHTML = '<li class="hint-text">No tasks yet.</li>';
  else tasks.forEach((task) => {
    const li = document.createElement('li');
    li.className = `task-item ${task.done ? 'done' : ''}`;
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = task.done;
    cb.addEventListener('change', () => { task.done = cb.checked; saveJSON(STORAGE_KEYS.TASKS, tasks); renderWorkspace(); });
    const span = document.createElement('span'); span.textContent = task.text;
    const del = document.createElement('button'); del.className = 'del-task'; del.textContent = '✕';
    del.addEventListener('click', () => { tasks = tasks.filter((t) => t.id !== task.id); saveJSON(STORAGE_KEYS.TASKS, tasks); renderWorkspace(); });
    li.append(cb, span, del);
    els.taskList.appendChild(li);
  });

  // Notes
  els.noteList.innerHTML = '';
  if (!notes.length) els.noteList.innerHTML = '<li class="hint-text">No notes saved yet.</li>';
  else notes.forEach((note) => {
    const li = document.createElement('li'); li.className = 'note-card';
    const head = document.createElement('div'); head.className = 'note-card-head';
    const titleSpan = document.createElement('span'); titleSpan.textContent = note.title;
    const actions = document.createElement('div'); actions.className = 'item-actions';
    const dlBtn = document.createElement('button'); dlBtn.className = 'mini-btn'; dlBtn.textContent = '⬇ Export';
    dlBtn.addEventListener('click', () => downloadTextFile(note.title, note.content));
    const delBtn = document.createElement('button'); delBtn.className = 'del-task'; delBtn.textContent = '✕';
    delBtn.addEventListener('click', () => { notes = notes.filter((n) => n.id !== note.id); saveJSON(STORAGE_KEYS.NOTES, notes); renderWorkspace(); });
    actions.append(dlBtn, delBtn); head.append(titleSpan, actions);
    const body = document.createElement('div'); body.className = 'note-card-body'; body.textContent = note.content;
    li.append(head, body); els.noteList.appendChild(li);
  });

  // Allowed Apps
  els.allowedAppsList.innerHTML = '';
  if (desktopBridge.available) {
    els.bridgeAppsInfo.textContent = `Desktop Bridge Active (${desktopBridge.os}): Say "Set volume to 20", "Open VS Code / Spotify / Calculator / Chrome", or add custom apps below.`;
  }
  customApps.forEach((app, idx) => {
    const li = document.createElement('li'); li.className = 'task-item';
    const span = document.createElement('span'); span.textContent = `${app.name} → ${app.url}`;
    const del = document.createElement('button'); del.className = 'del-task'; del.textContent = '✕';
    del.addEventListener('click', () => { customApps.splice(idx, 1); saveJSON(STORAGE_KEYS.CUSTOM_APPS, customApps); renderWorkspace(); });
    li.append(span, del); els.allowedAppsList.appendChild(li);
  });
  const builtInSummary = document.createElement('li');
  builtInSummary.className = 'hint-text';
  const deskList = desktopBridge.desktopApps.length ? `Desktop: ${desktopBridge.desktopApps.join(', ')} · ` : '';
  builtInSummary.textContent = `${deskList}Web/Mobile: ${Object.keys(BUILTIN_WEB_APPS).join(', ')}`;
  els.allowedAppsList.appendChild(builtInSummary);

  // Memories
  els.memoryList.innerHTML = '';
  if (!memories.length) els.memoryList.innerHTML = '<li class="hint-text">No memories stored yet.</li>';
  else memories.forEach((m, idx) => {
    const li = document.createElement('li'); li.className = 'task-item';
    const span = document.createElement('span'); span.textContent = m.text;
    const del = document.createElement('button'); del.className = 'del-task'; del.textContent = '✕';
    del.addEventListener('click', () => { memories.splice(idx, 1); saveJSON(STORAGE_KEYS.MEMORIES, memories); renderWorkspace(); });
    li.append(span, del); els.memoryList.appendChild(li);
  });
}

function downloadTextFile(filename, content) {
  const safeName = filename.includes('.') ? filename : `${filename}.txt`;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = safeName; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function updateSettingsFormVisibility() {
  const p = els.providerSelect.value;
  const isLive = p === 'gemini-live';
  const isBuiltin = p === 'builtin';

  els.apiKeyGroup.classList.toggle('hidden', isBuiltin);
  els.liveModelGroup.classList.toggle('hidden', !isLive);
  els.liveVoiceGroup.classList.toggle('hidden', !isLive);
  els.pacingGroup.classList.toggle('hidden', !isLive);
  els.echoGuardWrap.classList.toggle('hidden', !isLive);
  els.restModelGroup.classList.toggle('hidden', isBuiltin);
  els.browserVoiceGroup.classList.toggle('hidden', isLive);
  els.webSearchToolWrap.classList.toggle('hidden', p !== 'gemini-live' && p !== 'gemini-rest');
  els.customLiveModelInput.classList.toggle('hidden', !isLive || els.liveModelSelect.value !== 'custom');

  if (p === 'gemini-live') {
    els.apiKeyHelp.textContent = 'Free tier at aistudio.google.com — supports real-time Telugu & English audio + live Google Search tools!';
  } else if (p === 'gemini-rest') {
    els.apiKeyHelp.textContent = 'Free tier at aistudio.google.com — streams text with Google Search + sentence TTS.';
    if (!els.modelInput.value || els.modelInput.value.includes('llama')) els.modelInput.value = 'gemini-3.8-flash';
  } else if (p === 'groq') {
    els.apiKeyHelp.textContent = 'Free tier at console.groq.com — ultra-fast Llama streaming.';
    if (!els.modelInput.value || els.modelInput.value.includes('gemini')) els.modelInput.value = 'llama-3.3-70b-versatile';
  }
}

function openSettingsModal() {
  els.userNameInput.value = settings.userName;
  els.languageModeSelect.value = settings.languageMode || 'bilingual';
  els.providerSelect.value = settings.provider;
  els.apiKeyInput.value = settings.apiKey;
  const knownLiveOpts = Array.from(els.liveModelSelect.options).map((o) => o.value);
  if (knownLiveOpts.includes(settings.liveModel)) els.liveModelSelect.value = settings.liveModel;
  else if (settings.liveModel) { els.liveModelSelect.value = 'custom'; els.customLiveModelInput.value = settings.liveModel; }
  if (settings.liveModel === 'custom') els.customLiveModelInput.value = settings.customLiveModel || '';
  els.liveVoiceSelect.value = settings.liveVoice;
  els.pacingSelect.value = settings.pacing || 'balanced';
  els.echoGuardToggle.checked = settings.echoGuard !== false;
  els.webSearchToolToggle.checked = settings.webSearchTool !== false;
  els.modelInput.value = settings.restModel;
  els.iosVolShortcutInput.value = settings.iosVolShortcut || '';
  els.testResultBox.classList.add('hidden');
  populateBrowserVoices();
  updateSettingsFormVisibility();
  els.settingsModal.classList.remove('hidden');
}

async function testApiConnection() {
  const p = els.providerSelect.value;
  const key = els.apiKeyInput.value.trim();
  els.testResultBox.className = 'test-result';
  els.testResultBox.classList.remove('hidden');

  if (p === 'builtin') { els.testResultBox.className = 'test-result ok'; els.testResultBox.textContent = '✓ Offline mode ready.'; return; }
  if (!key) { els.testResultBox.className = 'test-result err'; els.testResultBox.textContent = '✕ Paste your API key first.'; return; }

  els.testResultBox.textContent = 'Testing connection & detecting Live models...';
  try {
    if (p === 'groq') {
      const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${key}` } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      els.testResultBox.className = 'test-result ok';
      els.testResultBox.textContent = '✓ Groq API key verified!';
      return;
    }

    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error?.message || `HTTP ${r.status}`);
    const allModels = data.models || [];
    const liveModels = allModels
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('bidiGenerateContent'))
      .map((m) => m.name.replace(/^models\//, ''));

    if (liveModels.length) {
      const prevVal = els.liveModelSelect.value;
      els.liveModelSelect.innerHTML = '';
      liveModels.sort((a, b) => {
        const rank = (m) => (m === 'gemini-live-1' ? 0 : m.includes('3.1-flash-live') ? 1 : m === 'gemini-4-live' ? 2 : 3);
        return rank(a) - rank(b);
      });
      liveModels.forEach((id) => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = `${id} (Detected on your key)`;
        els.liveModelSelect.appendChild(opt);
      });
      const customOpt = document.createElement('option');
      customOpt.value = 'custom'; customOpt.textContent = 'Custom Model ID';
      els.liveModelSelect.appendChild(customOpt);
      els.liveModelSelect.value = liveModels.includes(prevVal) ? prevVal : liveModels[0];
      updateSettingsFormVisibility();
      els.testResultBox.className = 'test-result ok';
      els.testResultBox.textContent = `✓ Key valid! Live models: ${liveModels.join(', ')}. Selected "${els.liveModelSelect.value}".`;
    } else {
      els.testResultBox.className = 'test-result ok';
      els.testResultBox.textContent = `✓ Key valid (${allModels.length} models). Try Gemini Fast Streaming mode.`;
    }
  } catch (err) {
    els.testResultBox.className = 'test-result err';
    els.testResultBox.textContent = `✕ Failed: ${err.message}`;
  }
}

function updateTelemetry() {
  const now = new Date();
  els.clockChip.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  els.bridgeChip.textContent = desktopBridge.available
    ? `🖥 DESKTOP (${desktopBridge.os.toUpperCase()})`
    : '📱 MOBILE / WEB';
  els.volChip.textContent = `VOL ${settings.appVolume}%`;
}

/* ============================================================================
 * 11. EVENTS & BOOTSTRAP
 * ============================================================================ */
function bindEvents() {
  const startPtt = (e) => {
    if (settings.provider === 'gemini-live' && liveClient.isConnected && settings.pushToTalk) {
      e.preventDefault();
      els.orbButton.classList.add('ptt-pressed');
      liveClient.setPushToTalkActive(true);
    }
  };
  const endPtt = () => {
    if (settings.provider === 'gemini-live' && liveClient.isConnected && settings.pushToTalk && liveClient.pttActive) {
      els.orbButton.classList.remove('ptt-pressed');
      liveClient.setPushToTalkActive(false);
    }
  };
  els.orbButton.addEventListener('pointerdown', startPtt);
  window.addEventListener('pointerup', endPtt);
  window.addEventListener('pointercancel', endPtt);

  els.orbButton.addEventListener('click', () => {
    if (settings.provider === 'gemini-live') {
      if (!liveClient.isConnected) { startLiveSession(); return; }
      if (settings.pushToTalk) return;
      if (liveClient.isModelSpeaking) {
        liveClient.interruptPlayback();
        setAssistantState('listening', 'LIVE · LISTENING');
      } else {
        stopLiveSession();
      }
      return;
    }
    if (currentState === 'speaking') { cancelTTS(); setAssistantState('idle'); return; }
    if (isStdListening) stopFallbackListening();
    else startFallbackListening();
  });

  // One-tap Language Cycler (EN+తె -> తెలుగు -> EN)
  els.langQuickBtn.addEventListener('click', () => {
    const order = ['bilingual', 'telugu', 'english'];
    const next = order[(order.indexOf(settings.languageMode) + 1) % order.length];
    settings.languageMode = next;
    saveJSON(STORAGE_KEYS.SETTINGS, settings);
    syncLangButton();
    const msgMap = {
      bilingual: 'Language set to English + తెలుగు (Auto-Switch).',
      telugu: 'భాష తెలుగులోకి మార్చబడింది (Telugu Only).',
      english: 'Language set to English Only.'
    };
    addSystemNote(msgMap[next]);
    if (liveClient.isConnected) {
      // Tell active live session immediately without even dropping the call!
      const liveHint =
        next === 'telugu'
          ? 'From now on, please speak ONLY in natural conversational Telugu (తెలుగు).'
          : next === 'english'
          ? 'From now on, please speak ONLY in English.'
          : 'From now on, you can seamlessly speak in Telugu when I speak Telugu and English when I speak English.';
      liveClient.sendText(liveHint);
    }
  });

  els.pttToggleBtn.addEventListener('click', () => {
    settings.pushToTalk = !settings.pushToTalk;
    saveJSON(STORAGE_KEYS.SETTINGS, settings);
    liveClient.setPushToTalkMode(settings.pushToTalk);
    syncLiveControlButtons();
    setAssistantState(currentState);
  });

  els.micMuteBtn.addEventListener('click', () => { liveClient.setMicMuted(!liveClient.micMuted); syncLiveControlButtons(); });
  els.interruptBtn.addEventListener('click', () => {
    liveClient.interruptPlayback();
    setAssistantState('listening', settings.pushToTalk ? 'LIVE · HOLD ORB TO SPEAK' : 'LIVE · LISTENING');
  });
  els.endLiveBtn.addEventListener('click', stopLiveSession);

  els.sendBtn.addEventListener('click', () => { const val = els.textInput.value; els.textInput.value = ''; handleTextOrFallbackMessage(val); });
  els.textInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); els.sendBtn.click(); } });
  document.querySelectorAll('.chip').forEach((chip) => chip.addEventListener('click', () => handleTextOrFallbackMessage(chip.dataset.cmd)));

  els.cameraBtn.addEventListener('click', () => els.cameraInput.click());
  els.clearImageBtn.addEventListener('click', clearPendingImage);
  els.cameraInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      pendingImage = { base64: dataUrl.split(',')[1], mimeType: file.type || 'image/jpeg', dataUrl };
      els.imagePreviewThumb.src = dataUrl;
      els.imagePreviewBar.classList.remove('hidden');
      els.textInput.focus();
    };
    reader.readAsDataURL(file);
  });

  els.muteBtn.addEventListener('click', () => {
    settings.muted = !settings.muted;
    if (settings.muted) { cancelTTS(); liveClient.interruptPlayback(); liveClient.setOutputVolume(0); }
    else { liveClient.setOutputVolume(settings.appVolume); }
    saveJSON(STORAGE_KEYS.SETTINGS, settings);
    els.muteBtn.textContent = settings.muted ? '🔇' : '🔊';
    els.muteBtn.classList.toggle('muted', settings.muted);
  });

  els.settingsBtn.addEventListener('click', openSettingsModal);
  els.tasksBtn.addEventListener('click', () => { renderWorkspace(); els.tasksModal.classList.remove('hidden'); });
  document.querySelectorAll('.close-modal').forEach((btn) => {
    btn.addEventListener('click', () => document.getElementById(btn.dataset.close).classList.add('hidden'));
  });
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.remove('hidden');
    });
  });

  els.providerSelect.addEventListener('change', updateSettingsFormVisibility);
  els.liveModelSelect.addEventListener('change', updateSettingsFormVisibility);
  els.testConnBtn.addEventListener('click', testApiConnection);

  els.saveSettingsBtn.addEventListener('click', () => {
    const wasConnected = liveClient.isConnected;
    settings = {
      ...settings,
      userName: els.userNameInput.value.trim() || 'Sir',
      languageMode: els.languageModeSelect.value,
      provider: els.providerSelect.value,
      apiKey: els.apiKeyInput.value.trim(),
      liveModel: els.liveModelSelect.value,
      customLiveModel: els.customLiveModelInput.value.trim(),
      liveVoice: els.liveVoiceSelect.value,
      pacing: els.pacingSelect.value,
      echoGuard: els.echoGuardToggle.checked,
      webSearchTool: els.webSearchToolToggle.checked,
      restModel: els.modelInput.value.trim() || 'gemini-3.8-flash',
      iosVolShortcut: els.iosVolShortcutInput.value.trim(),
      voiceURI: els.voiceSelect.value
    };
    saveJSON(STORAGE_KEYS.SETTINGS, settings);
    if (wasConnected) stopLiveSession();
    syncLangButton();
    updateTelemetry();
    setAssistantState('idle');
    els.settingsModal.classList.add('hidden');
    addSystemNote(`Config saved (${settings.languageMode}, live web search: ${settings.webSearchTool ? 'ON' : 'OFF'}). Tap orb to start!`);
  });

  els.clearChatBtn.addEventListener('click', () => {
    chatHistory = [];
    saveJSON(STORAGE_KEYS.HISTORY, []);
    els.chatLog.innerHTML = '';
    els.settingsModal.classList.add('hidden');
    addSystemNote('Chat history cleared.');
  });

  els.addTaskBtn.addEventListener('click', () => {
    const val = els.newTaskInput.value.trim();
    if (!val) return;
    tasks.unshift({ id: Date.now(), text: val, done: false });
    saveJSON(STORAGE_KEYS.TASKS, tasks);
    els.newTaskInput.value = '';
    renderWorkspace();
  });

  els.addNoteBtn.addEventListener('click', () => {
    const title = els.noteTitleInput.value.trim() || `note-${Date.now()}.txt`;
    const content = els.noteContentInput.value.trim();
    if (!content) return;
    notes.unshift({ id: Date.now(), title, content, updatedAt: new Date().toISOString() });
    saveJSON(STORAGE_KEYS.NOTES, notes);
    els.noteTitleInput.value = '';
    els.noteContentInput.value = '';
    renderWorkspace();
  });

  els.addCustomAppBtn.addEventListener('click', () => {
    const name = els.customAppName.value.trim();
    const url = els.customAppUrl.value.trim();
    if (!name || !url) return;
    customApps.push({ name, url });
    saveJSON(STORAGE_KEYS.CUSTOM_APPS, customApps);
    els.customAppName.value = '';
    els.customAppUrl.value = '';
    renderWorkspace();
  });

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstallPrompt = e; els.installBtn.classList.remove('hidden'); });
  els.installBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    els.installBtn.classList.add('hidden');
  });
}

async function boot() {
  new ReactorVisualizer(els.reactorCanvas);
  initFallbackSpeech();
  bindEvents();

  if ('speechSynthesis' in window) {
    populateBrowserVoices();
    window.speechSynthesis.onvoiceschanged = populateBrowserVoices;
  }

  syncLangButton();
  els.muteBtn.textContent = settings.muted ? '🔇' : '🔊';
  els.muteBtn.classList.toggle('muted', settings.muted);

  await probeDesktopBridge();
  updateTelemetry();
  setInterval(updateTelemetry, 15000);
  setAssistantState('idle');

  if (chatHistory.length) {
    chatHistory.forEach((m) => addMessage(m.role, m.text, null, false));
  } else {
    addMessage(
      'jarvis',
      `J.A.R.V.I.S. v4 online, ${settings.userName}! Now supports English & తెలుగు (Telugu), live cricket scores, real-time internet search, exact volume control ("Set volume to 20"), Spotify, and allowed apps. Tap the orb to speak!`,
      null,
      false
    );
  }

  if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW failed:', err));
  }
}

boot();
