/** Original music and sound effects, synthesised in the browser. No recordings, nothing to license. */
type Track = "musicbox" | "piano" | "night" | "waltz";
type Voice = { wave: OscillatorType; partials: [number, number][]; attack: number; decay: number; gain: number };

const VOICES: Record<Track, Voice> = {
  musicbox: { wave: "sine", partials: [[1, 1], [3.01, 0.22], [5.4, 0.08]], attack: 0.002, decay: 1.7, gain: 0.16 },
  piano: { wave: "triangle", partials: [[1, 1], [2, 0.3], [3, 0.1]], attack: 0.006, decay: 2.6, gain: 0.15 },
  night: { wave: "sine", partials: [[1, 1], [2.002, 0.25], [0.5, 0.35]], attack: 0.5, decay: 4.5, gain: 0.1 },
  waltz: { wave: "sine", partials: [[1, 1], [2, 0.18], [4.02, 0.14]], attack: 0.003, decay: 1.4, gain: 0.15 },
};
// Semitones above the root; null is a rest. Melodies written for this project.
const _ = null;
const SCORES: Record<Track, { beat: number; root: number; chords: number[][]; bar: number; tune: (number | null)[] }> = {
  musicbox: { beat: 0.34, root: 60, bar: 8, chords: [[0, 7, 16], [9, 16, 24], [5, 12, 21], [7, 14, 23]],
    tune: [16, _, 19, 24, _, 23, 19, _, 21, _, 16, 12, _, 14, 16, _, 17, _, 21, 24, _, 21, 17, _, 19, _, 23, 26, _, 19, _, _, 16, _, 19, 24, _, 28, 26, _, 24, _, 21, 16, _, 21, 24, _, 21, _, 17, 14, _, 17, 21, _, 19, 17, 16, 14, 12, _, _, _] },
  piano: { beat: 0.5, root: 57, bar: 8, chords: [[0, 7, 15], [-4, 3, 12], [3, 10, 19], [-2, 5, 14]],
    tune: [12, _, _, 15, 19, _, 17, _, 15, _, _, 12, 10, _, _, _, 14, _, _, 15, 22, _, 19, _, 17, _, 14, _, 10, _, _, _, 12, _, 15, 19, 24, _, 22, _, 20, _, 19, _, 15, _, _, _, 14, _, 15, _, 19, _, 17, 14, 12, _, _, _, _, _, _, _] },
  night: { beat: 0.8, root: 52, bar: 8, chords: [[0, 7, 14, 16], [-3, 4, 12, 16], [5, 9, 12, 19], [2, 9, 14, 17]],
    tune: [_, _, 19, _, _, _, 23, _, _, _, 21, _, _, _, _, _, _, _, 16, _, _, 19, _, _, _, _, 26, _, _, _, 24, _] },
  waltz: { beat: 0.36, root: 62, bar: 6, chords: [[0, 7, 16], [5, 12, 21], [7, 14, 23], [0, 7, 16]],
    tune: [16, _, 19, _, 24, _, 21, _, 17, _, 12, _, 23, _, 19, _, 14, _, 16, _, _, _, 19, _, 24, _, 23, _, 21, _, 17, _, 21, _, 24, _, 26, _, 23, _, 19, _, 24, _, _, _, _, _] },
};

class Engine {
  private ctx?: AudioContext;
  private out?: GainNode;
  private music?: GainNode;
  private timer?: ReturnType<typeof setInterval>;
  private track?: Track;
  private listeners = new Set<() => void>();
  on = false;

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  isOn = () => this.on;

  private start() {
    if (this.ctx) return this.ctx;
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createGain(); this.out.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(), wet = ctx.createConvolver(), wetGain = ctx.createGain();
    const len = ctx.sampleRate * 2.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
    wet.buffer = ir; wetGain.gain.value = 0.3;
    this.out.connect(comp); this.out.connect(wet).connect(wetGain).connect(comp); comp.connect(ctx.destination);
    document.addEventListener("visibilitychange", () => { if (document.hidden) void ctx.suspend(); else if (this.on) void ctx.resume(); });
    return ctx;
  }

  private note(midi: number, when: number, v: Voice, to: AudioNode, level = 1) {
    const ctx = this.ctx!, f = 440 * 2 ** ((midi - 69) / 12), g = ctx.createGain();
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(v.gain * level, when + v.attack); g.gain.exponentialRampToValueAtTime(0.0001, when + v.attack + v.decay);
    g.connect(to);
    for (const [m, a] of v.partials) {
      const o = ctx.createOscillator(), og = ctx.createGain(); o.type = v.wave; o.frequency.value = f * m; og.gain.value = a;
      o.connect(og).connect(g); o.start(when); o.stop(when + v.attack + v.decay + 0.05);
    }
  }

  async toggle(track: string) {
    this.on = !this.on;
    if (this.on) { const c = this.start(); await c.resume(); this.play(track); } else this.stop();
    this.listeners.forEach((f) => f());
  }
  setTrack(track: string) { if (this.on && track !== this.track) this.play(track); }

  private stop() {
    clearInterval(this.timer); this.track = undefined;
    const m = this.music, c = this.ctx; if (m && c) { m.gain.setTargetAtTime(0, c.currentTime, 0.35); setTimeout(() => m.disconnect(), 2000); }
    this.music = undefined;
  }
  private play(track: string) {
    this.stop();
    if (!(track in SCORES)) return;
    const t = (this.track = track as Track), ctx = this.ctx!, s = SCORES[t], v = VOICES[t], bus = (this.music = ctx.createGain());
    bus.gain.setValueAtTime(0, ctx.currentTime); bus.gain.linearRampToValueAtTime(0.75, ctx.currentTime + 2); bus.connect(this.out!);
    let i = 0, next = ctx.currentTime + 0.15;
    this.timer = setInterval(() => {
      if (ctx.state !== "running") return;
      if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
      while (next < ctx.currentTime + 0.4) {
        const n = s.tune[i % s.tune.length], chord = s.chords[Math.floor(i / s.bar) % s.chords.length], step = i % s.bar;
        const swing = (Math.random() - 0.5) * 0.012;
        if (n !== null && !(i >= s.tune.length && Math.random() < 0.12)) this.note(s.root + 12 + n, next + swing + 0.012, v, bus, 0.85 + Math.random() * 0.3);
        const arp = t === "waltz" ? [0, _, 1, _, 2, _][step] : t === "night" ? (step === 0 ? -1 : _) : [0, _, 1, _, 2, _, 1, _][step];
        if (arp === -1) chord.forEach((c) => this.note(s.root + c, next, v, bus, 0.6));
        else if (arp !== null && arp !== undefined) this.note(s.root + chord[arp], next, v, bus, 0.42);
        i++; next += s.beat;
      }
    }, 120);
  }

  /** Effects play only while sound is on. */
  fx(kind: "tick" | "ribbon" | "lid" | "chime" | "land" | "finale") {
    if (!this.on || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, bell = VOICES.musicbox, out = this.out!;
    const noise = (dur: number, from: number, to: number, level: number, q = 1.2) => {
      const b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = "bandpass"; f.Q.value = q;
      f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + dur * 0.25); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f).connect(g).connect(out); s.start();
    };
    if (kind === "tick") this.note(88, t, { ...bell, decay: 0.25 }, out, 0.25);
    if (kind === "ribbon") noise(1.1, 900, 5200, 0.12, 0.8);
    if (kind === "lid") { noise(0.5, 260, 900, 0.2); [72, 76, 79, 84, 88, 91].forEach((n, i) => this.note(n, t + 0.25 + i * 0.09, bell, out, 0.9)); }
    if (kind === "chime") [84, 91, 96].forEach((n, i) => this.note(n, t + i * 0.1, bell, out, 0.8));
    if (kind === "land") { this.note(41, t, { wave: "sine", partials: [[1, 1]], attack: 0.004, decay: 0.32, gain: 0.5 }, out); [79, 84, 88, 95].forEach((n, i) => this.note(n, t + 0.12 + i * 0.08, bell, out, 0.8)); }
    if (kind === "finale") [60, 67, 72, 76, 79, 84, 88, 91, 96, 100].forEach((n, i) => this.note(n, t + i * 0.13, { ...bell, decay: 3.2 }, out, 0.9));
  }
}
export const sound = new Engine();
