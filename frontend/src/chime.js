// WebAudio Synthesizer — 100% Client-Side, Zero External MP3 Dependencies (Pharmigo Style)
let ctx = null;
let soundEnabled = true;

function ac() {
  if (!soundEnabled) return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function toggleSound(enabled) {
  soundEnabled = enabled !== undefined ? enabled : !soundEnabled;
  try {
    localStorage.setItem('shopigo_sound_enabled', String(soundEnabled));
  } catch {}
  return soundEnabled;
}

export function isSoundEnabled() {
  try {
    const saved = localStorage.getItem('shopigo_sound_enabled');
    if (saved !== null) soundEnabled = saved === 'true';
  } catch {}
  return soundEnabled;
}

// 1. Classic Barcode Scanner High Beep (1760Hz, 80ms)
export function playScanBeep() {
  try {
    const c = ac();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1760, c.currentTime);
    gain.gain.setValueAtTime(0.2, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, c.currentTime + 0.08);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + 0.08);
  } catch {}
}

// 2. Checkout / Fee Payment Success Cash Chime (C5, E5, G5, C6)
export function playSuccessChime() {
  try {
    const c = ac();
    if (!c) return;
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((freq, idx) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, c.currentTime + idx * 0.07);
      gain.gain.setValueAtTime(0.18, c.currentTime + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + idx * 0.07 + 0.35);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(c.currentTime + idx * 0.07);
      osc.stop(c.currentTime + idx * 0.07 + 0.35);
    });
  } catch {}
}

// 3. Error Buzz Alert (Sawtooth 160Hz)
export function playErrorAlert() {
  try {
    const c = ac();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, c.currentTime);
    gain.gain.setValueAtTime(0.22, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, c.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + 0.25);
  } catch {}
}

// 4. Real-time Live Sync Notification Double Bell (E5 -> A5)
export function playNotificationChime() {
  try {
    const c = ac();
    if (!c) return;
    [659.25, 880].forEach((freq, idx) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, c.currentTime + idx * 0.12);
      gain.gain.setValueAtTime(0.15, c.currentTime + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + idx * 0.12 + 0.4);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(c.currentTime + idx * 0.12);
      osc.stop(c.currentTime + idx * 0.12 + 0.4);
    });
  } catch {}
}

// 5. Soft Beep
export function playSoftBeep() {
  try {
    const c = ac();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, c.currentTime);
    gain.gain.setValueAtTime(0.12, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, c.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + 0.1);
  } catch {}
}

// Legacy aliases
export const chimeNew = playNotificationChime;
export const chimeReady = playSuccessChime;
export const playBeep = playScanBeep;
