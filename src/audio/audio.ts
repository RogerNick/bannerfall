// Bannerfall audio: original procedural music and synthesized sound effects, all built
// with Tone.js at runtime. No audio files exist anywhere in the project.
//
// Tone creates its AudioContext as soon as the module is evaluated, so it is imported
// lazily on the first user gesture (see unlockAudio). Until then every call is a no-op,
// except that the requested music track is remembered and starts once audio unlocks.
import type * as ToneNS from 'tone';

type ToneT = typeof ToneNS;
export type Track = 'menu' | 'draft' | 'battle' | 'victory' | 'defeat';

// ---------- settings ----------
const SETTINGS_KEY = 'bannerfall_settings';
export const audioState = { muted: false, music: 0.7, sfx: 0.85 };
try {
  const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
  if (s) Object.assign(audioState, { muted: !!s.muted, music: num(s.music, 0.7), sfx: num(s.sfx, 0.85) });
} catch { /* storage unavailable */ }
function num(v: any, d: number) { return typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : d; }

export function setAudio(p: Partial<typeof audioState>) {
  Object.assign(audioState, p);
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(audioState)); } catch { /* ignore */ }
  applyVolumes();
}

// ---------- engine ----------
let T: ToneT | null = null;
let loading: Promise<void> | null = null;
let E: Engine | null = null;
let wanted: Track | null = null;

interface Engine {
  master: ToneNS.Gain; musicBus: ToneNS.Gain; sfxBus: ToneNS.Gain;
  sfx: SfxKit;
}

const lin2gain = (v: number) => v * v; // perceptual-ish curve for sliders

function applyVolumes() {
  if (!E || !T) return;
  const now = T.now();
  E.master.gain.cancelScheduledValues(now);
  E.master.gain.rampTo(audioState.muted ? 0 : 1, 0.15, now);
  E.musicBus.gain.rampTo(lin2gain(audioState.music) * 0.9, 0.15, now);
  E.sfxBus.gain.rampTo(lin2gain(audioState.sfx), 0.15, now);
}

/** Call from any user gesture. Safe to call repeatedly. */
export function unlockAudio() {
  if (T && T.getContext().state !== 'running') { T.start().catch(() => {}); return; }
  if (loading) return;
  loading = import('tone').then(async (mod) => {
    T = mod;
    try { await T.start(); } catch { /* resumed on a later gesture */ }
    T.getContext().lookAhead = 0.08;
    build();
    if (wanted) { const w = wanted; wanted = null; music(w); }
  }).catch((err) => { console.warn('Audio unavailable', err); });
}
export const audioReady = () => !!E;

function build() {
  const t = T!;
  const limiter = new t.Limiter(-1).toDestination();
  const master = new t.Gain(1).connect(limiter);
  const comp = new t.Compressor({ threshold: -18, ratio: 3, attack: 0.02, release: 0.25 }).connect(master);
  const hall = new t.Reverb({ decay: 3.4, preDelay: 0.03, wet: 0.3 }).connect(comp);
  const musicBus = new t.Gain(0.6).connect(hall);
  const room = new t.Reverb({ decay: 1.3, preDelay: 0.01, wet: 0.16 }).connect(master);
  const sfxBus = new t.Gain(0.8).connect(room);
  E = { master, musicBus, sfxBus, sfx: makeSfxKit(t, sfxBus) };
  applyVolumes();
}

// ---------- note helpers ----------
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
function midi(n: string) {
  const m = /^([A-G][b#]?)(-?\d)$/.exec(n)!;
  const nm = FLAT[m[1]] || m[1];
  return NAMES.indexOf(nm) + (+m[2] + 1) * 12;
}
const note = (m: number) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
const up = (n: string, semis: number) => note(midi(n) + semis);
const hz = (n: string) => 440 * Math.pow(2, (midi(n) - 69) / 12);

/** Melody string → events. Tokens "A4:4." (note:duration) or "r:8"; "|" marks bars.
 *  Durations: 1 2 4 8 16, a trailing "." dots them, "t" makes an eighth-triplet. */
function melody(src: string, sixteenth: number, offset16 = 0) {
  const ev: { time: number; note: string; dur: number }[] = [];
  let pos = offset16;
  for (const tok of src.split(/\s+/)) {
    if (!tok || tok === '|') continue;
    const [n, d] = tok.split(':');
    let len = d.endsWith('t') ? 16 / (+d.slice(0, -1)) * (2 / 3) : 16 / parseInt(d, 10);
    if (d.endsWith('.')) len *= 1.5;
    if (n !== 'r') ev.push({ time: pos * sixteenth, note: n, dur: len * sixteenth * 0.92 });
    pos += len;
  }
  return { ev, end: pos };
}

// chord voicing helpers: root + intervals
const Q: Record<string, number[]> = { m: [0, 3, 7], M: [0, 4, 7], sus4: [0, 5, 7], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11], d7: [0, 4, 7, 10] };
const chord = (root: string, q: string) => Q[q].map((i) => up(root, i));

// ---------- music ----------
interface Built { parts: ToneNS.ToneEvent[] | any[]; nodes: { dispose(): any }[]; out: ToneNS.Gain; bpm: number; }
let current: { name: Track; b: Built } | null = null;
let switching = 0;

export function music(name: Track) {
  if (!E || !T) { wanted = name; return; }
  if (current && current.name === name) return;
  const t = T, tr = t.getTransport(), token = ++switching;
  const old = current; current = null;
  const fade = old ? 0.6 : 0;
  if (old) old.b.out.gain.rampTo(0, fade);
  setTimeout(() => {
    if (token !== switching) return; // a newer request superseded this one
    tr.stop(); tr.cancel(0); tr.position = 0;
    if (old) disposeBuilt(old.b);
    const b = TRACKS[name](t, E!.musicBus);
    current = { name, b };
    tr.bpm.value = b.bpm;
    b.out.gain.value = 0;
    b.out.gain.rampTo(1, name === 'victory' || name === 'defeat' ? 0.05 : 1.2);
    tr.start('+0.05');
  }, fade * 1000 + 30);
}
export function stopMusic() {
  if (!T || !current) return;
  const old = current; current = null; ++switching;
  old.b.out.gain.rampTo(0, 0.5);
  setTimeout(() => { if (!current) { T!.getTransport().stop(); T!.getTransport().cancel(0); } disposeBuilt(old.b); }, 600);
}
/** Lift the battle music for overtime. */
export function musicIntensity(level: number) {
  if (!T || !current || current.name !== 'battle') return;
  T.getTransport().bpm.rampTo(140 + level * 12, 2.5);
}
function disposeBuilt(b: Built) {
  for (const p of b.parts) { try { p.stop(); p.dispose(); } catch { /* */ } }
  for (const n of b.nodes) { try { n.dispose(); } catch { /* */ } }
  try { b.out.dispose(); } catch { /* */ }
}

// Instrument palette used by the tracks. Each returns [instrument, ...extra nodes].
function kit(t: ToneT, out: ToneNS.Gain, nodes: { dispose(): any }[]) {
  const keep = <X extends { dispose(): any }>(x: X) => { nodes.push(x); return x; };
  const lp = (f: number, q = 0.7) => keep(new t.Filter({ type: 'lowpass', frequency: f, Q: q })).connect(out);
  return {
    keep, lp,
    pad(vol = -20, cutoff = 1100) {
      const p = keep(new t.PolySynth(t.Synth, { oscillator: { type: 'fatsawtooth', count: 3, spread: 22 } as any, envelope: { attack: 1.1, decay: 0.6, sustain: 0.75, release: 2.4 } }));
      p.maxPolyphony = 24; p.volume.value = vol;
      const ch = keep(new t.Chorus({ frequency: 0.6, delayTime: 3.5, depth: 0.5, wet: 0.4 }).start());
      p.chain(ch, lp(cutoff)); return p;
    },
    choir(vol = -22) {
      const p = keep(new t.PolySynth(t.AMSynth, { harmonicity: 2.01, oscillator: { type: 'sine' }, modulation: { type: 'triangle' }, envelope: { attack: 1.4, decay: 0.4, sustain: 0.8, release: 2.6 }, modulationEnvelope: { attack: 1.2, decay: 0.2, sustain: 0.6, release: 2 } } as any));
      p.maxPolyphony = 18; p.volume.value = vol;
      const vib = keep(new t.Vibrato({ frequency: 4.6, depth: 0.08 }));
      p.chain(vib, lp(2400)); return p;
    },
    pluck(vol = -16) {
      const p = keep(new t.PolySynth(t.Synth, { oscillator: { type: 'triangle8' } as any, envelope: { attack: 0.004, decay: 0.42, sustain: 0.02, release: 0.5 } }));
      p.maxPolyphony = 20; p.volume.value = vol;
      const d = keep(new t.FeedbackDelay({ delayTime: '8n.', feedback: 0.28, wet: 0.22 }));
      p.chain(d, lp(3800)); return p;
    },
    bell(vol = -18) {
      const p = keep(new t.PolySynth(t.FMSynth, { harmonicity: 3.01, modulationIndex: 9, oscillator: { type: 'sine' }, envelope: { attack: 0.002, decay: 1.4, sustain: 0, release: 1.4 }, modulation: { type: 'sine' }, modulationEnvelope: { attack: 0.002, decay: 0.5, sustain: 0, release: 0.4 } } as any));
      p.maxPolyphony = 20; p.volume.value = vol; p.connect(out); return p;
    },
    lead(vol = -15, type = 'fatsquare') {
      const s = keep(new t.MonoSynth({ oscillator: { type, count: 2, spread: 12 } as any, portamento: 0.03, envelope: { attack: 0.03, decay: 0.2, sustain: 0.7, release: 0.35 }, filter: { Q: 1, type: 'lowpass' }, filterEnvelope: { attack: 0.04, decay: 0.3, sustain: 0.6, release: 0.4, baseFrequency: 700, octaves: 2.6 } } as any));
      s.volume.value = vol;
      const vib = keep(new t.Vibrato({ frequency: 5.2, depth: 0.12 }));
      const d = keep(new t.FeedbackDelay({ delayTime: '8n', feedback: 0.22, wet: 0.18 }));
      s.chain(vib, d, out); return s;
    },
    brass(vol = -15) {
      const p = keep(new t.PolySynth(t.Synth, { oscillator: { type: 'fatsawtooth', count: 3, spread: 14 } as any, envelope: { attack: 0.035, decay: 0.25, sustain: 0.65, release: 0.35 } }));
      p.maxPolyphony = 32; p.volume.value = vol;
      const f = keep(new t.Filter({ type: 'lowpass', frequency: 2000, Q: 1.2 }));
      const env = keep(new t.FrequencyEnvelope({ attack: 0.05, decay: 0.3, sustain: 0.5, release: 0.4, baseFrequency: 600, octaves: 2 }));
      void env; // filter colour comes from the static cutoff; env kept for clarity of design
      p.chain(f, out); return p;
    },
    bass(vol = -12, type = 'sawtooth', cutoff = 220) {
      const s = keep(new t.MonoSynth({ oscillator: { type } as any, envelope: { attack: 0.005, decay: 0.2, sustain: 0.5, release: 0.15 }, filter: { Q: 2, type: 'lowpass' }, filterEnvelope: { attack: 0.004, decay: 0.15, sustain: 0.3, release: 0.2, baseFrequency: cutoff, octaves: 2.4 } } as any));
      s.volume.value = vol; s.connect(out); return s;
    },
    kick(vol = -8) {
      const s = keep(new t.MembraneSynth({ pitchDecay: 0.045, octaves: 6, envelope: { attack: 0.001, decay: 0.32, sustain: 0, release: 0.1 } }));
      s.volume.value = vol; s.connect(out); return s;
    },
    timp(vol = -10) {
      const s = keep(new t.MembraneSynth({ pitchDecay: 0.09, octaves: 2.2, envelope: { attack: 0.002, decay: 1.1, sustain: 0, release: 0.6 } }));
      s.volume.value = vol; s.connect(out); return s;
    },
    snare(vol = -16) {
      const s = keep(new t.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.16, sustain: 0 } }));
      s.volume.value = vol;
      const f = keep(new t.Filter({ type: 'bandpass', frequency: 1800, Q: 0.6 }));
      s.chain(f, out); return s;
    },
    hat(vol = -30) {
      const s = keep(new t.MetalSynth({ harmonicity: 5.1, modulationIndex: 32, resonance: 5200, octaves: 1.2, envelope: { attack: 0.001, decay: 0.05, release: 0.02 } }));
      s.frequency.value = 260; s.volume.value = vol;
      const f = keep(new t.Filter({ type: 'highpass', frequency: 6000 }));
      s.chain(f, out); return s;
    },
    cymbal(vol = -26) {
      const s = keep(new t.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.002, decay: 1.6, sustain: 0 } }));
      s.volume.value = vol;
      const f = keep(new t.Filter({ type: 'highpass', frequency: 5200 }));
      s.chain(f, out); return s;
    },
  };
}

function part(t: ToneT, cb: (time: number, v: any) => void, ev: any[], loopEnd?: number, start = 0) {
  const p = new t.Part((time, v) => cb(time, v), ev.map((e) => [e.time, e]));
  if (loopEnd) { p.loop = true; p.loopEnd = loopEnd; }
  p.start(start);
  return p;
}

type TrackFn = (t: ToneT, bus: ToneNS.Gain) => Built;

// "Banners at Dusk": D minor, 84 BPM. Pads and a rippling arp, then a lyrical lead
// enters on the second half of the 16-bar loop. Timpani mark each phrase.
const menuTrack: TrackFn = (t, bus) => {
  const bpm = 84, s16 = 60 / bpm / 4, bar = s16 * 16;
  const out = new t.Gain(0).connect(bus), nodes: any[] = [];
  const k = kit(t, out, nodes);
  const pad = k.pad(-21, 1000), arp = k.pluck(-19), lead = k.lead(-17, 'fatsine'), bass = k.bass(-14, 'triangle', 160), timp = k.timp(-15), bell = k.bell(-26);
  lead.set({ envelope: { attack: 0.09, release: 0.8 } } as any);
  const prog: [string, string][] = [['D3', 'm'], ['A#2', 'M'], ['F3', 'M'], ['C3', 'M'], ['G2', 'm'], ['A#2', 'M'], ['A2', 'sus4'], ['A2', 'M']];
  const ev: any[] = [];
  for (let rep = 0; rep < 2; rep++) prog.forEach(([r, q], i) => {
    const b = (rep * 8 + i) * bar, c = chord(r, q);
    ev.push({ time: b, k: 'pad', notes: [c[0], c[1], c[2], up(c[1], 12)], dur: bar * 0.98 });
    ev.push({ time: b, k: 'bass', n: up(r, -12), dur: s16 * 6 });
    ev.push({ time: b + s16 * 10, k: 'bass', n: up(r, -12 + 7), dur: s16 * 4 });
    const a = [up(c[0], 12), up(c[2], 12), up(c[0], 24), up(c[1], 24), up(c[2], 24), up(c[1], 24), up(c[0], 24), up(c[2], 12)];
    a.forEach((n, j) => ev.push({ time: b + j * s16 * 2, k: 'arp', n, v: j % 4 === 0 ? 0.8 : 0.5 }));
    if (i === 0) ev.push({ time: b, k: 'timp', n: 'D2', v: 0.8 });
    if (i === 4) ev.push({ time: b, k: 'timp', n: 'A1', v: 0.6 });
    if (i === 7) for (let j = 0; j < 6; j++) ev.push({ time: b + s16 * (10 + j), k: 'timp', n: 'A1', v: 0.25 + j * 0.1 });
    if (rep === 0 && (i === 2 || i === 6)) ev.push({ time: b + s16 * 8, k: 'bell', n: up(c[2], 36), v: 0.5 });
  });
  const mel = melody(`A4:4. G4:8 F4:4 A4:4 | D5:2 C5:4 A#4:4 | A4:4. C5:8 F5:4 E5:8 D5:8 | E5:2. G4:4 |
    A#4:4. A4:8 G4:4 A#4:4 | D5:4 F5:4 D5:4 A#4:4 | E5:4. D5:8 D5:2 | C#5:2. r:4`, s16, 128);
  for (const m of mel.ev) ev.push({ time: m.time, k: 'lead', n: m.note, dur: m.dur });
  const p = part(t, (time, e) => {
    switch (e.k) {
      case 'pad': pad.triggerAttackRelease(e.notes, e.dur, time, 0.55); break;
      case 'bass': bass.triggerAttackRelease(e.n, e.dur, time, 0.8); break;
      case 'arp': arp.triggerAttackRelease(e.n, s16 * 1.6, time, e.v); break;
      case 'timp': timp.triggerAttackRelease(e.n, '2n', time, e.v); break;
      case 'bell': bell.triggerAttackRelease(e.n, '2n', time, e.v); break;
      case 'lead': lead.triggerAttackRelease(e.n, e.dur, time, 0.75); break;
    }
  }, ev, bar * 16);
  return { parts: [p], nodes, out, bpm };
};

// "War Room": A minor, 96 BPM. A ticking clock, a pulsing low synth and a
// questioning pluck motif. Built to sit under the draft without crowding it.
const draftTrack: TrackFn = (t, bus) => {
  const bpm = 96, s16 = 60 / bpm / 4, bar = s16 * 16;
  const out = new t.Gain(0).connect(bus), nodes: any[] = [];
  const k = kit(t, out, nodes);
  const pad = k.pad(-25, 700), pulse = k.bass(-17, 'sawtooth', 140), hat = k.hat(-34), pl = k.pluck(-18), kick = k.kick(-16), bell = k.bell(-27);
  const prog: [string, string][] = [['A2', 'm'], ['A2', 'm'], ['F2', 'M'], ['F2', 'M'], ['D3', 'm'], ['D3', 'm'], ['E2', 'M'], ['E2', 'sus4']];
  const ev: any[] = [];
  prog.forEach(([r, q], i) => {
    const b = i * bar, c = chord(r, q);
    if (i % 2 === 0) ev.push({ time: b, k: 'pad', notes: [up(c[0], 12), up(c[1], 12), up(c[2], 12)], dur: bar * 1.96 });
    for (let j = 0; j < 8; j++) ev.push({ time: b + j * s16 * 2, k: 'pulse', n: up(r, -12), v: j % 2 ? 0.45 : 0.75 });
    for (let j = 0; j < 16; j++) ev.push({ time: b + j * s16, k: 'hat', v: j % 4 === 0 ? 0.9 : 0.35 });
    ev.push({ time: b, k: 'kick', v: 0.7 }); ev.push({ time: b + s16 * 8, k: 'kick', v: 0.45 });
  });
  const mel = melody(`r:2 E5:8 C5:8 A4:4 | r:1 | r:2 F5:8 C5:8 A4:4 | G4:2. r:4 |
    r:2 F5:8 D5:8 A4:4 | r:2 E5:8 F5:8 E5:4 | B4:2 G#4:2 | r:1`, s16);
  for (const m of mel.ev) ev.push({ time: m.time, k: 'pl', n: m.note, dur: m.dur });
  ev.push({ time: bar * 7 + s16 * 12, k: 'bell', n: 'E6' });
  const p = part(t, (time, e) => {
    switch (e.k) {
      case 'pad': pad.triggerAttackRelease(e.notes, e.dur, time, 0.5); break;
      case 'pulse': pulse.triggerAttackRelease(e.n, s16 * 1.2, time, e.v); break;
      case 'hat': hat.triggerAttackRelease(s16 * 0.5, time, e.v); break;
      case 'kick': kick.triggerAttackRelease('A1', '8n', time, e.v); break;
      case 'pl': pl.triggerAttackRelease(e.n, e.dur, time, 0.7); break;
      case 'bell': bell.triggerAttackRelease(e.n, '2n', time, 0.4); break;
    }
  }, ev, bar * 8);
  return { parts: [p], nodes, out, bpm };
};

// "Steel and Crown": E minor, 140 BPM. Galloping bass ostinato, driving drums,
// brass stabs, a choir bed, and a heroic lead on the second half of the loop.
const battleTrack: TrackFn = (t, bus) => {
  const bpm = 140, s16 = 60 / bpm / 4, bar = s16 * 16;
  const out = new t.Gain(0).connect(bus), nodes: any[] = [];
  const k = kit(t, out, nodes);
  const bass = k.bass(-11, 'sawtooth', 200), kick = k.kick(-7), snare = k.snare(-15), hat = k.hat(-31), brass = k.brass(-19), choir = k.choir(-24), lead = k.lead(-15), cym = k.cymbal(-24), tom = k.timp(-12);
  const snareBody = k.keep(new t.MembraneSynth({ pitchDecay: 0.02, octaves: 2, envelope: { attack: 0.001, decay: 0.12, sustain: 0 } })).connect(out);
  snareBody.volume.value = -18;
  const prog: [string, string][] = [['E2', 'm'], ['E2', 'm'], ['C2', 'M'], ['D2', 'M'], ['E2', 'm'], ['E2', 'm'], ['C2', 'M'], ['B1', 'M']];
  const ev: any[] = [];
  for (let rep = 0; rep < 2; rep++) prog.forEach(([r, q], i) => {
    const b = (rep * 8 + i) * bar, c = chord(r, q);
    // gallop: 8th + two 16ths, root with octave pops
    for (let beat = 0; beat < 4; beat++) {
      const bt = b + beat * s16 * 4, n = beat === 3 && i % 2 ? up(r, 12) : r;
      ev.push({ time: bt, k: 'bass', n, v: 0.9 }); ev.push({ time: bt + s16 * 2, k: 'bass', n, v: 0.55 }); ev.push({ time: bt + s16 * 3, k: 'bass', n: up(r, 12), v: 0.6 });
    }
    [0, 6, 8].forEach((x) => ev.push({ time: b + x * s16, k: 'kick', v: x ? 0.75 : 1 }));
    if (i % 2) ev.push({ time: b + 11 * s16, k: 'kick', v: 0.6 });
    [4, 12].forEach((x) => ev.push({ time: b + x * s16, k: 'snare', v: 0.9 }));
    for (let j = 0; j < 8; j++) ev.push({ time: b + j * s16 * 2, k: 'hat', v: j % 2 ? 0.8 : 0.4 });
    const v = [up(c[0], 12), up(c[1], 12), up(c[2], 12), up(c[0], 24)];
    if (rep === 0) { [0, 3, 6, 10, 12].forEach((x, j) => ev.push({ time: b + x * s16, k: 'brass', notes: v, dur: s16 * (j === 4 ? 3 : 1.4), v: j === 0 ? 0.85 : 0.6 })); }
    else { ev.push({ time: b, k: 'brass', notes: v, dur: s16 * 1.6, v: 0.6 }); ev.push({ time: b + 10 * s16, k: 'brass', notes: v, dur: s16 * 1.4, v: 0.45 }); }
    if (i % 2 === 0) ev.push({ time: b, k: 'choir', notes: [up(c[0], 24), up(c[1], 24), up(c[2], 24)], dur: bar * 1.95 });
    if (i === 0) ev.push({ time: b, k: 'cym', v: 0.9 });
    if (i === 7) [8, 10, 12, 13, 14, 15].forEach((x, j) => ev.push({ time: b + x * s16, k: 'tom', n: ['A2', 'G2', 'E2', 'E2', 'D2', 'B1'][j], v: 0.5 + j * 0.08 }));
  });
  const mel = melody(`E5:4 B4:8 E5:8 G5:4 F#5:8 E5:8 | F#5:4. G5:8 F#5:4 D5:4 | E5:2 C5:4 E5:4 | D5:4. E5:8 F#5:2 |
    G5:4 F#5:8 E5:8 B5:4 A5:8 G5:8 | A5:4. G5:8 F#5:4 E5:4 | G5:4 E5:4 C5:4 E5:4 | D#5:2. B4:4`, s16, 128);
  for (const m of mel.ev) ev.push({ time: m.time, k: 'lead', n: m.note, dur: m.dur });
  const p = part(t, (time, e) => {
    switch (e.k) {
      case 'bass': bass.triggerAttackRelease(e.n, s16 * 0.9, time, e.v); break;
      case 'kick': kick.triggerAttackRelease('E1', '8n', time, e.v); break;
      case 'snare': snare.triggerAttackRelease(0.15, time, e.v); snareBody.triggerAttackRelease('D3', '16n', time, 0.6); break;
      case 'hat': hat.triggerAttackRelease(s16 * 0.5, time, e.v); break;
      case 'brass': brass.triggerAttackRelease(e.notes, e.dur, time, e.v); break;
      case 'choir': choir.triggerAttackRelease(e.notes, e.dur, time, 0.45); break;
      case 'lead': lead.triggerAttackRelease(e.n, e.dur, time, 0.8); break;
      case 'cym': cym.triggerAttackRelease(1.4, time, e.v); break;
      case 'tom': tom.triggerAttackRelease(e.n, '8n', time, e.v); break;
    }
  }, ev, bar * 16);
  return { parts: [p], nodes, out, bpm };
};

// "Banner Raised": D major fanfare (brass + timpani + cymbal), then a warm,
// bell-led triumphal loop while the results are on screen.
const victoryTrack: TrackFn = (t, bus) => {
  const bpm = 108, s16 = 60 / bpm / 4, bar = s16 * 16;
  const out = new t.Gain(0).connect(bus), nodes: any[] = [];
  const k = kit(t, out, nodes);
  const brass = k.brass(-13), timp = k.timp(-9), cym = k.cymbal(-20), pad = k.pad(-22, 1400), bell = k.bell(-19), bass = k.bass(-15, 'triangle', 180), choir = k.choir(-22);
  const intro: any[] = [];
  const fan = melody(`A4:8t A4:8t A4:8t D5:2 F#5:8 A5:8 | G5:4. F#5:8 E5:4 D5:8 E5:8 | F#5:2. r:4 | D5:2 r:2`, s16);
  for (const m of fan.ev) intro.push({ time: m.time, k: 'lead', n: m.note, dur: m.dur });
  const hits: [number, string[]][] = [[2, chord('D4', 'M')], [16, chord('G3', 'M')], [24, chord('A3', 'M')], [32, chord('D4', 'M')], [48, [...chord('D4', 'M'), 'D5']]];
  for (const [x, notes] of hits) intro.push({ time: x * s16, k: 'chord', notes, dur: x === 48 ? bar * 0.9 : s16 * 6 });
  [0, 1.33, 2.66].forEach((x) => intro.push({ time: x * s16, k: 'timp', n: 'A1', v: 0.5 }));
  [2, 16, 24, 32, 48].forEach((x) => intro.push({ time: x * s16, k: 'timp', n: x === 24 ? 'A1' : 'D2', v: 0.95 }));
  for (let j = 0; j < 8; j++) intro.push({ time: (40 + j) * s16, k: 'timp', n: 'A1', v: 0.3 + j * 0.08 });
  intro.push({ time: 2 * s16, k: 'cym', v: 1 }); intro.push({ time: 48 * s16, k: 'cym', v: 1 });
  const play = (time: number, e: any) => {
    switch (e.k) {
      case 'lead': brass.triggerAttackRelease(e.n, e.dur, time, 0.9); break;
      case 'chord': brass.triggerAttackRelease(e.notes, e.dur, time, 0.6); break;
      case 'timp': timp.triggerAttackRelease(e.n, '4n', time, e.v); break;
      case 'cym': cym.triggerAttackRelease(1.6, time, e.v); break;
      case 'pad': pad.triggerAttackRelease(e.notes, e.dur, time, 0.5); break;
      case 'choir': choir.triggerAttackRelease(e.notes, e.dur, time, 0.4); break;
      case 'bell': bell.triggerAttackRelease(e.n, '4n', time, e.v); break;
      case 'bass': bass.triggerAttackRelease(e.n, e.dur, time, 0.75); break;
    }
  };
  const p1 = new t.Part(play, intro.map((e) => [e.time, e])); p1.start(0);
  const loopEv: any[] = [];
  const prog: [string, string][] = [['D3', 'M'], ['G2', 'M'], ['B2', 'm'], ['A2', 'M']];
  prog.forEach(([r, q], i) => {
    const b = i * bar, c = chord(r, q);
    loopEv.push({ time: b, k: 'pad', notes: [up(c[0], 12), up(c[1], 12), up(c[2], 12)], dur: bar * 0.98 });
    if (i % 2 === 0) loopEv.push({ time: b, k: 'choir', notes: [up(c[0], 24), up(c[1], 24), up(c[2], 24)], dur: bar * 1.9 });
    loopEv.push({ time: b, k: 'bass', n: up(r, -12), dur: bar * 0.5 });
    loopEv.push({ time: b + bar / 2, k: 'bass', n: up(r, -5), dur: bar * 0.45 });
    [0, 2, 1, 2, 0, 1, 2, 1].forEach((ci, j) => loopEv.push({ time: b + j * s16 * 2, k: 'bell', n: up(c[ci], 24 + (j > 3 ? 12 : 0)), v: j === 0 ? 0.6 : 0.35 }));
  });
  const p2 = part(t, play, loopEv, bar * 4, bar * 4 + s16 * 2);
  return { parts: [p1, p2], nodes, out, bpm };
};

// "Lowered Colours": a falling brass sting into a slow, hushed D minor loop.
const defeatTrack: TrackFn = (t, bus) => {
  const bpm = 66, s16 = 60 / bpm / 4, bar = s16 * 16;
  const out = new t.Gain(0).connect(bus), nodes: any[] = [];
  const k = kit(t, out, nodes);
  const brass = k.brass(-16), timp = k.timp(-12), pad = k.pad(-23, 800), pl = k.pluck(-20), bass = k.bass(-16, 'triangle', 120);
  const intro: any[] = [
    { time: 0, k: 'b', notes: ['A3', 'C#4', 'E4'], dur: s16 * 3 },
    { time: s16 * 4, k: 'b', notes: ['G#3', 'B3', 'E4'], dur: s16 * 3 },
    { time: s16 * 8, k: 'b', notes: ['D3', 'F3', 'A3', 'D4'], dur: bar * 0.9 },
    { time: s16 * 8, k: 't', n: 'D2', v: 0.9 },
  ];
  for (let j = 0; j < 6; j++) intro.push({ time: s16 * (10 + j), k: 't', n: 'D2', v: 0.35 - j * 0.04 });
  const play = (time: number, e: any) => {
    switch (e.k) {
      case 'b': brass.triggerAttackRelease(e.notes, e.dur, time, 0.6); break;
      case 't': timp.triggerAttackRelease(e.n, '4n', time, e.v); break;
      case 'pad': pad.triggerAttackRelease(e.notes, e.dur, time, 0.45); break;
      case 'pl': pl.triggerAttackRelease(e.n, e.dur, time, 0.55); break;
      case 'bass': bass.triggerAttackRelease(e.n, e.dur, time, 0.6); break;
    }
  };
  const p1 = new t.Part(play, intro.map((e) => [e.time, e])); p1.start(0);
  const ev: any[] = [];
  const prog: [string, string][] = [['D3', 'm'], ['A#2', 'M'], ['G2', 'm'], ['A2', 'M']];
  prog.forEach(([r, q], i) => {
    const b = i * bar, c = chord(r, q);
    ev.push({ time: b, k: 'pad', notes: [up(c[0], 12), up(c[1], 12), up(c[2], 12)], dur: bar * 0.98 });
    ev.push({ time: b, k: 'bass', n: up(r, -12), dur: bar * 0.9 });
  });
  const mel = melody(`F5:4. E5:8 D5:2 | D5:4. C5:8 A#4:2 | A#4:4 A4:4 G4:2 | E4:2. r:4`, s16);
  for (const m of mel.ev) ev.push({ time: m.time, k: 'pl', n: m.note, dur: m.dur });
  const p2 = part(t, play, ev, bar * 4, bar * 1.5);
  return { parts: [p1, p2], nodes, out, bpm };
};

const TRACKS: Record<Track, TrackFn> = { menu: menuTrack, draft: draftTrack, battle: battleTrack, victory: victoryTrack, defeat: defeatTrack };

// ---------- sound effects ----------
interface SfxKit {
  t: ToneT;
  sweeps: { s: ToneNS.Synth; pan: ToneNS.Panner }[]; si: number;
  noises: { s: ToneNS.NoiseSynth; f: ToneNS.Filter; pan: ToneNS.Panner }[]; ni: number;
  metals: { s: ToneNS.MetalSynth; pan: ToneNS.Panner }[]; mi: number;
  thumps: { s: ToneNS.MembraneSynth; pan: ToneNS.Panner }[]; ti: number;
  bell: ToneNS.PolySynth; blip: ToneNS.PolySynth; brass: ToneNS.PolySynth;
  last: Record<string, number>; recent: number[]; lastT: Map<object, number>;
}

function makeSfxKit(t: ToneT, bus: ToneNS.Gain): SfxKit {
  const pan = () => new t.Panner(0).connect(bus);
  const sweeps = Array.from({ length: 6 }, () => { const p = pan(); const s = new t.Synth({ oscillator: { type: 'sawtooth' }, envelope: { attack: 0.003, decay: 0.1, sustain: 0.6, release: 0.08 } }).connect(p); s.volume.value = -12; return { s, pan: p }; });
  const noises = Array.from({ length: 6 }, () => { const p = pan(); const f = new t.Filter({ type: 'bandpass', frequency: 1200, Q: 1 }).connect(p); const s = new t.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.002, decay: 0.1, sustain: 0 } }).connect(f); s.volume.value = -8; return { s, f, pan: p }; });
  const metals = Array.from({ length: 3 }, () => { const p = pan(); const s = new t.MetalSynth({ harmonicity: 3.1, modulationIndex: 16, resonance: 3200, octaves: 1.1, envelope: { attack: 0.001, decay: 0.18, release: 0.05 } }).connect(p); s.volume.value = -24; return { s, pan: p }; });
  const thumps = Array.from({ length: 4 }, () => { const p = pan(); const s = new t.MembraneSynth({ pitchDecay: 0.04, octaves: 4, envelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.05 } }).connect(p); s.volume.value = -6; return { s, pan: p }; });
  const bell = new t.PolySynth(t.FMSynth, { harmonicity: 3.5, modulationIndex: 6, envelope: { attack: 0.001, decay: 0.7, sustain: 0, release: 0.6 }, modulationEnvelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.2 } } as any).connect(bus);
  bell.maxPolyphony = 32; bell.volume.value = -14;
  const blip = new t.PolySynth(t.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.04 } }).connect(bus);
  blip.maxPolyphony = 8; blip.volume.value = -14;
  const bf = new t.Filter({ type: 'lowpass', frequency: 2400, Q: 1 }).connect(bus);
  const brass = new t.PolySynth(t.Synth, { oscillator: { type: 'fatsawtooth', count: 3, spread: 18 } as any, envelope: { attack: 0.04, decay: 0.2, sustain: 0.7, release: 0.4 } }).connect(bf);
  brass.maxPolyphony = 24; brass.volume.value = -16;
  return { t, sweeps, si: 0, noises, ni: 0, metals, mi: 0, thumps, ti: 0, bell, blip, brass, last: {}, recent: [], lastT: new Map() };
}

// Monophonic Tone voices reject start times that are not strictly increasing.
function at(K: SfxKit, voice: object, t: number) {
  const prev = K.lastT.get(voice) ?? 0;
  const tt = Math.max(t, prev + 0.006);
  K.lastT.set(voice, tt);
  return tt;
}
function sweep(K: SfxKit, type: string, f0: number, f1: number, dur: number, vel: number, p = 0, t = K.t.now(), attack = 0.004) {
  const v = K.sweeps[K.si++ % K.sweeps.length]; t = at(K, v.s, t);
  v.pan.pan.setValueAtTime(p, t);
  (v.s.oscillator as any).type = type;
  v.s.envelope.attack = attack; v.s.envelope.release = Math.min(0.2, dur * 0.4);
  v.s.triggerAttack(f0, t, vel);
  v.s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  v.s.triggerRelease(t + dur);
}
function noise(K: SfxKit, color: 'white' | 'pink' | 'brown', ftype: BiquadFilterType, f0: number, f1: number, dur: number, vel: number, p = 0, t = K.t.now(), attack = 0.002, q = 1) {
  const v = K.noises[K.ni++ % K.noises.length]; t = at(K, v.s, t);
  v.pan.pan.setValueAtTime(p, t);
  v.s.noise.type = color;
  v.f.type = ftype; v.f.Q.setValueAtTime(q, t);
  v.f.frequency.cancelScheduledValues(t);
  v.f.frequency.setValueAtTime(f0, t);
  v.f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  v.s.envelope.attack = attack; v.s.envelope.decay = dur;
  v.s.triggerAttackRelease(dur, t, vel);
}
function metal(K: SfxKit, freq: number, decay: number, vel: number, p = 0, t = K.t.now()) {
  const v = K.metals[K.mi++ % K.metals.length]; t = at(K, v.s, t);
  v.pan.pan.setValueAtTime(p, t);
  v.s.frequency.setValueAtTime(freq, t);
  v.s.envelope.decay = decay;
  v.s.triggerAttackRelease(decay, t, vel);
}
function thump(K: SfxKit, n: string | number, decay: number, vel: number, p = 0, t = K.t.now(), octaves = 4) {
  const v = K.thumps[K.ti++ % K.thumps.length]; t = at(K, v.s, t);
  v.pan.pan.setValueAtTime(p, t);
  v.s.envelope.decay = decay; v.s.octaves = octaves;
  v.s.triggerAttackRelease(n, decay, t, vel);
}
const bells = (K: SfxKit, notes: string[], step: number, vel: number, dur = 0.4, t = K.t.now()) => notes.forEach((n, i) => K.bell.triggerAttackRelease(n, dur, t + i * step, vel));
const horn = (K: SfxKit, notes: string[], dur: number, vel: number, t = K.t.now()) => K.brass.triggerAttackRelease(notes, dur, t, vel);

/** Returns false if the key fired too recently or the mixer is crowded. */
function gate(K: SfxKit, key: string, minGap: number, prio = 1) {
  const now = K.t.now();
  if (K.last[key] !== undefined && now - K.last[key] < minGap) return false;
  K.recent = K.recent.filter((x) => now - x < 0.12);
  if (prio < 2 && K.recent.length > (prio ? 9 : 5)) return false;
  K.last[key] = now; K.recent.push(now);
  return true;
}

const PENTA = ['C6', 'D6', 'E6', 'G6', 'A6', 'C7', 'D7'];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pickOne = <X>(a: X[]) => a[(Math.random() * a.length) | 0];

/** UI and meta sound effects. */
export function sfx(name: string, _data?: any) {
  if (!E || !T || audioState.muted) return;
  const K = E.sfx, t = T.now() + 0.01;
  switch (name) {
    case 'hover': if (gate(K, name, 0.07, 0)) K.blip.triggerAttackRelease('E6', 0.02, t, 0.12); break;
    case 'click': if (gate(K, name, 0.03, 2)) { K.blip.triggerAttackRelease('A5', 0.03, t, 0.5); noise(K, 'white', 'highpass', 5000, 3000, 0.02, 0.2, 0, t); } break;
    case 'tick': if (gate(K, name, 0.03, 2)) K.blip.triggerAttackRelease('E6', 0.025, t, 0.35); break;
    case 'select': if (gate(K, name, 0.04, 2)) bells(K, ['E6', 'B6'], 0.05, 0.35, 0.25, t); break;
    case 'ban':
      thump(K, 'C2', 0.3, 0.8, 0, t, 3);
      sweep(K, 'square', 330, 140, 0.28, 0.25, 0, t);
      metal(K, 160, 0.3, 0.5, 0, t);
      break;
    case 'pick':
      sweep(K, 'sine', 400, 1200, 0.16, 0.3, 0, t);
      bells(K, ['D6', 'A6', 'D7'], 0.05, 0.4, 0.4, t + 0.05);
      horn(K, ['D4', 'A4', 'D5'], 0.25, 0.35, t + 0.04);
      break;
    case 'lineup': bells(K, ['C5', 'E5', 'G5', 'C6'], 0.09, 0.45, 0.5, t); break;
    case 'fight':
      horn(K, ['A3', 'E4', 'A4'], 0.22, 0.6, t);
      horn(K, ['D4', 'A4', 'D5', 'F#5'], 0.9, 0.7, t + 0.26);
      thump(K, 'D2', 0.8, 1, 0, t + 0.26, 2);
      noise(K, 'white', 'highpass', 7000, 4000, 1.2, 0.35, 0, t + 0.26);
      break;
    case 'coins': if (gate(K, name, 0.3, 2)) for (let i = 0; i < 6; i++) { metal(K, rnd(900, 1500), 0.22, 0.35, rnd(-0.3, 0.3), t + i * 0.06 + rnd(0, 0.02)); K.bell.triggerAttackRelease(pickOne(['C7', 'E7', 'G7']), 0.15, t + i * 0.06, 0.18); } break;
    case 'notice': bells(K, ['G5', 'D5'], 0.12, 0.35, 0.6, t); break;
    case 'serieswin': horn(K, ['D4', 'F#4', 'A4'], 0.18, 0.5, t); horn(K, ['F#4', 'A4', 'D5'], 0.18, 0.5, t + 0.2); horn(K, ['A4', 'D5', 'F#5', 'A5'], 1.1, 0.6, t + 0.4); thump(K, 'D2', 0.9, 0.9, 0, t + 0.4, 2); break;
    case 'serieslose': horn(K, ['A3', 'C4', 'E4'], 0.3, 0.45, t); horn(K, ['F3', 'A3', 'C4'], 0.3, 0.45, t + 0.34); horn(K, ['D3', 'F3', 'A3'], 1.2, 0.45, t + 0.68); break;
    case 'sign':
      noise(K, 'white', 'bandpass', 3000, 5000, 0.12, 0.25, 0, t, 0.01, 3);
      noise(K, 'white', 'bandpass', 4000, 2500, 0.1, 0.25, 0, t + 0.14, 0.01, 3);
      bells(K, ['G5', 'D6', 'G6'], 0.07, 0.45, 0.6, t + 0.28);
      break;
    case 'release': noise(K, 'pink', 'lowpass', 3000, 300, 0.35, 0.4, 0, t, 0.03); sweep(K, 'triangle', 440, 220, 0.35, 0.3, 0, t); break;
    case 'fanfare':
      horn(K, ['D4', 'A4'], 0.16, 0.5, t); horn(K, ['D4', 'A4'], 0.16, 0.5, t + 0.18);
      horn(K, ['D4', 'F#4', 'A4', 'D5'], 0.4, 0.6, t + 0.36); horn(K, ['E4', 'G4', 'B4', 'E5'], 0.2, 0.55, t + 0.8);
      horn(K, ['F#4', 'A4', 'D5', 'F#5'], 1.3, 0.65, t + 1.02);
      thump(K, 'D2', 1, 1, 0, t + 1.02, 2); noise(K, 'white', 'highpass', 7000, 4000, 1.5, 0.35, 0, t + 1.02);
      break;
    case 'upgrade': bells(K, ['C6', 'E6', 'G6', 'C7', 'E7'], 0.055, 0.4, 0.5, t); sweep(K, 'sine', 300, 1600, 0.3, 0.2, 0, t); break;
    case 'error': if (gate(K, name, 0.2, 2)) { sweep(K, 'square', 150, 140, 0.09, 0.3, 0, t); sweep(K, 'square', 150, 120, 0.12, 0.3, 0, t + 0.12); } break;
    case 'whoosh': noise(K, 'pink', 'bandpass', 500, 2400, 0.25, 0.4, 0, t, 0.05, 1.5); break;
  }
}

/** Battle event sounds. k is the event key from ArenaView, e the raw engine event. */
export function battleSound(k: string, e: any = {}, B?: any) {
  if (!E || !T || audioState.muted) return;
  const K = E.sfx, t = T.now() + 0.005;
  const p = typeof e.x === 'number' ? Math.max(-0.75, Math.min(0.75, (e.x / 1000) * 1.5 - 0.75)) : 0;
  const fast = B && B.speed > 2; // at 4x, thin out the small stuff
  switch (k) {
    case 'hit': {
      if (!gate(K, 'hit', fast ? 0.09 : 0.045, 0)) return;
      const crit = e.big || e.crit;
      noise(K, 'white', 'bandpass', rnd(2600, 3400), 700, 0.07, crit ? 0.55 : 0.35, p, t, 0.002, 1.4);
      thump(K, rnd(95, 130), 0.09, crit ? 0.7 : 0.45, p, t, 3);
      if (Math.random() < 0.35) metal(K, rnd(280, 420), 0.07, 0.25, p, t);
      break;
    }
    case 'dash': if (gate(K, k, 0.08)) noise(K, 'pink', 'highpass', 500, 4500, 0.22, 0.45, p, t, 0.02); break;
    case 'ring': if (gate(K, k, 0.1)) { thump(K, 70, 0.35, 0.7, p, t, 3); noise(K, 'brown', 'lowpass', 1400, 180, 0.4, 0.6, p, t); } break;
    case 'spin': if (gate(K, k, 0.12)) { noise(K, 'white', 'bandpass', 600, 2600, 0.14, 0.4, p, t, 0.01, 2); noise(K, 'white', 'bandpass', 2600, 700, 0.16, 0.35, p, t + 0.13, 0.01, 2); } break;
    case 'burst': if (gate(K, k, 0.1)) { const n = [pickOne(PENTA), pickOne(PENTA), pickOne(PENTA)]; bells(K, n, 0.035, 0.22, 0.3, t); noise(K, 'white', 'highpass', 6000, 3000, 0.2, 0.18, p, t); } break;
    case 'boom':
      if (!gate(K, k, 0.08, 1)) return;
      thump(K, 55, 0.5, 1, p, t, 3);
      noise(K, 'brown', 'lowpass', 1200, 80, 0.65, 0.9, p, t);
      sweep(K, 'sawtooth', 170, 40, 0.4, 0.3, p, t);
      break;
    case 'meteor':
      thump(K, 42, 0.9, 1, p, t, 2.5);
      noise(K, 'brown', 'lowpass', 2000, 60, 1.4, 1, p, t);
      noise(K, 'white', 'highpass', 3000, 9000, 0.5, 0.4, p, t + 0.02);
      sweep(K, 'sawtooth', 220, 30, 0.8, 0.4, p, t);
      break;
    case 'meteorfall': sweep(K, 'sine', 2400, 280, 0.9, 0.22, p, t, 0.1); noise(K, 'pink', 'bandpass', 4000, 600, 0.9, 0.25, p, t, 0.2, 3); break;
    case 'zap': if (gate(K, k, 0.06, 0)) { sweep(K, 'sawtooth', rnd(1600, 2000), 280, 0.13, 0.28, p, t); noise(K, 'white', 'highpass', 4000, 8000, 0.08, 0.3, p, t); } break;
    case 'thunder':
      if (!gate(K, k, 0.12, 1)) return;
      noise(K, 'white', 'highpass', 2000, 6000, 0.06, 0.8, p, t);
      noise(K, 'brown', 'lowpass', 5000, 150, 1.1, 1, p, t + 0.03);
      thump(K, 45, 0.8, 0.9, p, t + 0.03, 2);
      break;
    case 'heal': if (gate(K, k, 0.12, 0)) { bells(K, ['C6', 'E6', 'G6'], 0.04, 0.22, 0.5, t); sweep(K, 'sine', 500, 950, 0.25, 0.18, p, t, 0.02); } break;
    case 'kill': {
      const mine = e.team === 1; // an enemy unit fell → bright confirm for the player
      thump(K, 90, 0.4, 1, p, t, 4);
      sweep(K, 'sawtooth', 700, 110, 0.38, 0.35, p, t);
      metal(K, 220, 0.4, 0.6, p, t);
      if (mine) bells(K, ['E6', 'B6'], 0.09, 0.4, 0.4, t + 0.06); else bells(K, ['D#5', 'A4'], 0.1, 0.3, 0.5, t + 0.06);
      break;
    }
    case 'spawn': if (gate(K, k, 0.1)) { sweep(K, 'sine', 200, 820, 0.32, 0.25, p, t, 0.03); noise(K, 'white', 'highpass', 3000, 8000, 0.3, 0.12, p, t, 0.05); } break;
    case 'ult': {
      const team = e.u ? e.u.team : 0;
      const root = team === 0 ? 'D4' : 'C4';
      noise(K, 'white', 'bandpass', 300, 5000, 0.5, 0.5, p, t, 0.05, 1.2);
      thump(K, 50, 0.6, 0.9, p, t + 0.45, 2);
      horn(K, chord(root, team === 0 ? 'M' : 'm').concat(up(root, 12)), 0.6, 0.55, t + 0.45);
      break;
    }
    case 'skill': if (gate(K, k, 0.08, 0)) { sweep(K, 'sine', 600, 1250, 0.12, 0.2, p, t); K.bell.triggerAttackRelease(pickOne(PENTA), 0.2, t + 0.02, 0.15); } break;
    case 'smoke': noise(K, 'pink', 'lowpass', 1800, 260, 0.7, 0.55, p, t, 0.06); break;
    case 'reap':
      sweep(K, 'sawtooth', 320, 55, 0.55, 0.45, p, t);
      metal(K, 110, 0.5, 0.7, p, t);
      noise(K, 'white', 'bandpass', 1200, 300, 0.4, 0.4, p, t, 0.01, 2);
      break;
    case 'flurry': for (let i = 0; i < 4; i++) noise(K, 'white', 'bandpass', rnd(2400, 3600), 900, 0.06, 0.32, p, t + i * 0.055, 0.002, 1.6); thump(K, 120, 0.1, 0.5, p, t + 0.17, 3); break;
    case 'shieldhit': if (gate(K, k, 0.07, 0)) metal(K, rnd(600, 750), 0.12, 0.5, p, t); break;
    case 'crownspawn':
      horn(K, ['D3', 'A3', 'D4'], 0.45, 0.6, t); horn(K, ['A3', 'E4', 'A4'], 0.9, 0.6, t + 0.5);
      bells(K, ['A6', 'D7', 'E7', 'A7'], 0.08, 0.25, 0.6, t + 0.5);
      break;
    case 'crowntaken': {
      const us = e.team === 0;
      const ch = us ? ['D4', 'F#4', 'A4', 'D5'] : ['D4', 'F4', 'A4', 'D5'];
      horn(K, ch.slice(0, 3), 0.18, 0.6, t); horn(K, ch, 1.1, 0.7, t + 0.2);
      thump(K, 'D2', 0.9, 1, 0, t + 0.2, 2);
      noise(K, 'white', 'highpass', 7000, 4000, 1.3, 0.4, 0, t + 0.2);
      if (us) bells(K, ['D6', 'F#6', 'A6', 'D7'], 0.06, 0.35, 0.6, t + 0.2);
      break;
    }
    case 'overtime':
      for (let i = 0; i < 10; i++) thump(K, 'A1', 0.2, 0.3 + i * 0.06, 0, t + i * 0.06, 2);
      horn(K, ['A2', 'E3', 'A3'], 1.2, 0.7, t + 0.6);
      musicIntensity(1);
      break;
    case 'end': horn(K, ['D3', 'A3', 'D4', 'F#4'], 1.4, 0.6, t); thump(K, 'D2', 1, 0.9, 0, t, 2); break;
  }
}

export { hz as noteHz };
