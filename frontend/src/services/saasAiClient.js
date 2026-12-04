const DEFAULT_API_BASE = 'https://api.mbasofthub.com';

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function getSaasAiApiBase() {
  try {
    const custom = localStorage.getItem('mba_cloud_api_base');
    if (custom && /^https?:\/\//i.test(custom)) return custom.replace(/\/+$/, '');
  } catch {}
  return DEFAULT_API_BASE;
}

export function resolvePortalTenant(product = 'shopigo') {
  try {
    if (typeof window !== 'undefined') {
      const h = (window.location.hostname || '').toLowerCase();
      if (h.endsWith('.mbasofthub.com') && h !== 'api.mbasofthub.com') return h;
      const saved = localStorage.getItem('saas_tenant_domain') || localStorage.getItem('mba_tenant_domain');
      if (saved && saved.trim()) return saved.trim().toLowerCase();
    }
  } catch {}
  return `${product}.mbasofthub.com`;
}

export async function fetchSaasAiSettings(product = 'shopigo') {
  const tenant = resolvePortalTenant(product);
  const url = `${getSaasAiApiBase()}/api/ai/settings?product=${encodeURIComponent(product)}&tenant=${encodeURIComponent(tenant)}`;
  try {
    const res = await fetch(url);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function saveSaasAiSettings(product = 'shopigo', body = {}) {
  const tenant = resolvePortalTenant(product);
  const url = `${getSaasAiApiBase()}/api/ai/settings`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, product, tenant }),
    });
    const data = await res.json();
    return res.ok ? { ok: true, settings: data.settings } : { ok: false, error: data.error || 'Failed to save' };
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error' };
  }
}

export async function testSaasAiKey(product = 'shopigo', provider, apiKey, model) {
  const tenant = resolvePortalTenant(product);
  const url = `${getSaasAiApiBase()}/api/ai/test-key`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product, tenant, provider, apiKey, model }),
    });
    const data = await res.json();
    return res.ok && data.ok ? data : { ok: false, error: data.error || 'Test failed' };
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error' };
  }
}

export function isNewsOrResearchPrompt(prompt = '') {
  const low = String(prompt || '').toLowerCase();
  return (
    /(news|khabar|khabrain|headline|headlines|aaj\s+k[ai]|aj\s+k[ai]|taza|gold rate|dollar rate|petrol price|weather|mausam|psx|cricket|research|why |how can i |suggest |strategy|marketing plan)/.test(low) ||
    /(خبریں|تازہ|سونا|ڈالر|موسم|مشورہ)/.test(prompt || '')
  );
}

export async function askSaasCloudCopilot({
  product = 'shopigo',
  prompt,
  history = [],
  liveContext = {},
  userRole = 'admin',
  agentPersona,
  languageMode,
  voiceEmotion,
  voiceProfile,
}) {
  const tenant = resolvePortalTenant(product);
  const url = `${getSaasAiApiBase()}/api/ai/copilot`;
  const now = new Date();
  const enrichedContext = {
    ...(liveContext || {}),
    clientTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }),
    clientDate: now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' }),
    clientTimezone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'PKT'; } })(),
  };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product,
        tenant,
        prompt,
        history: (history || []).slice(-6),
        liveContext: enrichedContext,
        userRole,
        agentPersona: agentPersona || getSavedAgentPersona(product),
        languageMode: languageMode || getSavedLanguageMode(product),
        voiceEmotion: voiceEmotion || getSavedVoiceEmotion(product),
        voiceProfile: voiceProfile || getSavedVoiceProfile(product),
      }),
    });
    return await res.json();
  } catch (err) {
    return {
      ok: false,
      mode: 'offline',
      mood: 'careful',
      reply: `⚠️ Cloud AI unavailable (${err?.message || 'offline'}).`,
    };
  }
}

let activeNeuralAudio = null;
let activeNeuralObjectUrl = null;
let sharedAudioCtx = null;
let activeBufferSource = null;
let neuralSpeakSeq = 0;

function getSharedAudioElement() {
  if (typeof window === 'undefined') return null;
  if (!activeNeuralAudio) {
    activeNeuralAudio = new Audio();
  }
  return activeNeuralAudio;
}

function getSharedAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    try { sharedAudioCtx = new Ctx(); } catch { return null; }
  }
  return sharedAudioCtx;
}

export function unlockSaasAudio() {
  if (typeof window === 'undefined') return;
  const seqSnap = neuralSpeakSeq;
  try {
    const ctx = getSharedAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const audio = getSharedAudioElement();
    if (!audio || activeNeuralObjectUrl) return;
    audio.onerror = null;
    audio.onended = null;
    audio.muted = true;
    audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (seqSnap === neuralSpeakSeq && !activeNeuralObjectUrl) {
          try { audio.pause(); } catch {}
        }
        audio.muted = false;
      }).catch(() => { audio.muted = false; });
    } else {
      audio.muted = false;
    }
  } catch {}
}

function base64ToUint8Array(b64) {
  const byteChars = atob(b64);
  const byteArray = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteArray[i] = byteChars.charCodeAt(i);
  }
  return byteArray;
}

function base64ToBlobUrl(b64, mime = 'audio/mp3') {
  const byteArray = base64ToUint8Array(b64);
  const blob = new Blob([byteArray], { type: mime });
  return URL.createObjectURL(blob);
}

async function playViaWebAudioFallback(b64, rate, seq) {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') await ctx.resume();
    if (seq !== neuralSpeakSeq) return false;
    const bytes = base64ToUint8Array(b64);
    const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
    if (seq !== neuralSpeakSeq) return false;
    const src = ctx.createBufferSource();
    src.buffer = decoded;
    src.playbackRate.value = rate;
    src.connect(ctx.destination);
    activeBufferSource = src;
    src.onended = () => { if (activeBufferSource === src) activeBufferSource = null; };
    src.start(0);
    return true;
  } catch {
    return false;
  }
}

export function formatTextForSpeech(text = '') {
  let clean = String(text || '')
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, ' ')
    .replace(/<action>[\s\S]*?(?:<\/action>|$)/gi, ' ')
    .replace(/<\/?(?:speech|speak|action|think)\b[^>]*>/gi, ' ')
    .replace(/\[[^\]]{1,60}\]\s*/g, ' ')
    .replace(/<[a-z\- ]{2,20}>\s*/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[^)]*\)/gi, ' ')
    .replace(/\((?:Verified Sources?|Live [^)]*|GMT|UTC[^)]*)\)/gi, ' ')
    .replace(/(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?(?:\s*(?:GMT|UTC|PKT|[+-]\d{4}))?/gi, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?Z?)?\b/g, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(?:^|\s)_([^_]+)_(?=\s|$|[.,!])/g, ' $1 ')
    .replace(/(?:^|\n)\s*\d+[.)]\s+/g, '\n')
    .replace(/(?:^|\n)\s*[-•*+]+\s+/g, '\n')
    .replace(/(?:^|\n)\s*(?:ماخذ|Source|Sources|Makhaz)\s*:\s*/gi, ' ')
    .replace(/\b(?:ADM|ID|SKU|INV|PO|GRN|KOT)-[A-Z0-9-]+\b/gi, ' ')
    .replace(/\bRs\.?\s*/gi, 'rupees ')
    .replace(/\bPKR\s*/gi, 'rupees ')
    .replace(/[*#_~`>•◆✓▶|]+/g, ' ')
    .replace(/\s*[—–]+\s*/g, ', ')
    .replace(/[:;]+/g, ', ')
    .replace(/\u061f/g, '?')
    .replace(/؟/g, '?')
    .replace(/\u06d4/g, '.')
    .replace(/۔/g, '.')
    .replace(/\n+/g, '. ')
    .replace(/([.,!?])\s*(?:[.,!?\-–—]+\s*)+/g, '$1 ')
    .replace(/\s+([.,!?])/g, '$1')
    .replace(/^\s*[.,!?;:\-–—]+\s*/g, '')
    .replace(/[,;:\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length > 800) {
    const sub = clean.slice(0, 800);
    const cut = Math.max(sub.lastIndexOf('. '), sub.lastIndexOf('? '), sub.lastIndexOf('! '));
    clean = cut > 160 ? sub.slice(0, cut + 1).trim() : sub.replace(/\s+\S*$/, '').trim();
  }
  return clean;
}

export function getSavedAgentPersona(product = 'shopigo') {
  try {
    const v = localStorage.getItem(`mba_agent_persona_${product}`) || localStorage.getItem('mba_agent_persona') || 'female';
    return v === 'male' ? 'male' : 'female';
  } catch {
    return 'female';
  }
}

export function saveAgentPersonaLocal(product = 'shopigo', persona = 'female') {
  try {
    localStorage.setItem(`mba_agent_persona_${product}`, persona);
    localStorage.setItem('mba_agent_persona', persona);
  } catch {}
}

export function getSavedLanguageMode(product = 'shopigo') {
  try {
    const v = localStorage.getItem(`mba_lang_mode_${product}`) || localStorage.getItem('mba_lang_mode') || 'auto';
    if (v === 'roman_urdu' || v === 'en' || v === 'urdu') return v;
    return 'auto';
  } catch {
    return 'auto';
  }
}

export function saveLanguageModeLocal(product = 'shopigo', mode = 'auto') {
  try {
    localStorage.setItem(`mba_lang_mode_${product}`, mode);
    localStorage.setItem('mba_lang_mode', mode);
  } catch {}
}

export function getSavedVoiceEmotion(product = 'shopigo') {
  try {
    const v = localStorage.getItem(`mba_voice_emotion_${product}`) || localStorage.getItem('mba_voice_emotion') || 'warm';
    if (v === 'romantic' || v === 'delighted' || v === 'soft' || v === 'clear' || v === 'excited') return v;
    return 'warm';
  } catch {
    return 'warm';
  }
}

export function saveVoiceEmotionLocal(product = 'shopigo', emotion = 'warm') {
  try {
    localStorage.setItem(`mba_voice_emotion_${product}`, emotion);
    localStorage.setItem('mba_voice_emotion', emotion);
  } catch {}
}

export function getSavedVoiceProfile(product = 'shopigo') {
  try {
    return localStorage.getItem(`mba_voice_profile_${product}`) || localStorage.getItem('mba_voice_profile') || '';
  } catch {
    return '';
  }
}

export function saveVoiceProfileLocal(product = 'shopigo', profile = '') {
  try {
    localStorage.setItem(`mba_voice_profile_${product}`, profile);
    localStorage.setItem('mba_voice_profile', profile);
  } catch {}
}

export function stopSaasNeuralVoice() {
  neuralSpeakSeq++;
  if (activeBufferSource) {
    try { activeBufferSource.onended = null; activeBufferSource.stop(); } catch {}
    activeBufferSource = null;
  }
  if (activeNeuralAudio) {
    try {
      activeNeuralAudio.onended = null;
      activeNeuralAudio.onerror = null;
      activeNeuralAudio.pause();
      activeNeuralAudio.currentTime = 0;
    } catch {}
  }
  if (activeNeuralObjectUrl) {
    try { URL.revokeObjectURL(activeNeuralObjectUrl); } catch {}
    activeNeuralObjectUrl = null;
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
}

export async function speakSaasNeuralVoice({ product = 'shopigo', text, persona, emotion, voiceProfile, languageMode, rate = 1.0, fallbackFn } = {}) {
  const cleanSpeech = formatTextForSpeech(text || '');
  if (!cleanSpeech) return false;
  stopSaasNeuralVoice();
  const seq = neuralSpeakSeq;
  const tenant = resolvePortalTenant(product);
  const resolvedPersona = persona || getSavedAgentPersona(product);
  const resolvedEmotion = emotion || getSavedVoiceEmotion(product) || 'warm';
  const resolvedProfile = voiceProfile ?? getSavedVoiceProfile(product);
  const resolvedLang = languageMode || getSavedLanguageMode(product);
  const safeRate = rate >= 0.7 && rate <= 1.6 ? rate : 1.0;

  const requestNeural = async (preferEngine = '', timeoutMs = 26000) => {
    const res = await fetchWithTimeout(`${getSaasAiApiBase()}/api/ai/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product,
        tenant,
        text: cleanSpeech,
        persona: resolvedPersona,
        emotion: resolvedEmotion,
        voiceProfile: resolvedProfile,
        languageMode: resolvedLang,
        ...(preferEngine ? { preferEngine } : {}),
      }),
    }, timeoutMs);
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok && data.audio ? data : null;
  };

  try {
    let data = await requestNeural('', 26000).catch(() => null);
    if (seq !== neuralSpeakSeq) return false;
    if (!data) {
      data = await requestNeural('edge', 12000).catch(() => null);
    }
    if (seq !== neuralSpeakSeq) return false;
    if (data && data.audio) {
      const mime = data.format || 'audio/mp3';
      const blobUrl = base64ToBlobUrl(data.audio, mime);
      const audio = getSharedAudioElement() || new Audio();
      audio.onended = null;
      audio.onerror = null;
      activeNeuralObjectUrl = blobUrl;
      activeNeuralAudio = audio;
      audio.muted = false;
      audio.src = blobUrl;
      audio.playbackRate = safeRate;
      audio.onended = () => {
        if (activeNeuralObjectUrl === blobUrl) {
          try { URL.revokeObjectURL(blobUrl); } catch {}
          activeNeuralObjectUrl = null;
        }
      };
      audio.onerror = () => {
        if (activeNeuralObjectUrl === blobUrl) {
          try { URL.revokeObjectURL(blobUrl); } catch {}
          activeNeuralObjectUrl = null;
        }
      };
      try {
        await audio.play();
        return true;
      } catch {
        if (seq !== neuralSpeakSeq) return false;
        const okWeb = await playViaWebAudioFallback(data.audio, safeRate, seq);
        if (okWeb) return true;
      }
    }
  } catch {}
  if (seq === neuralSpeakSeq && (typeof navigator === 'undefined' || !navigator.onLine)) fallbackFn?.();
  return false;
}
