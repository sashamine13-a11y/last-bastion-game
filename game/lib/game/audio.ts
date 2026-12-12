export interface AudioLevels {
  master: number;
  music: number;
  effects: number;
  muted: boolean;
}

type Sound = "click" | "dig" | "build" | "warning" | "confirm";

let context: AudioContext | null = null;
let master: GainNode | null = null;
let music: GainNode | null = null;
let effects: GainNode | null = null;
let ambience: OscillatorNode[] = [];

function resumeContext(ctx: AudioContext) {
  if (ctx.state === "suspended") {
    void ctx.resume().catch((error: unknown) => console.warn("Web Audio не удалось запустить.", error));
  }
}

function initAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (context) return context;
  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) return null;
  context = new AudioContextConstructor();
  master = context.createGain();
  music = context.createGain();
  effects = context.createGain();
  music.connect(master);
  effects.connect(master);
  master.connect(context.destination);
  return context;
}

export function updateAudioLevels(levels: AudioLevels) {
  const ctx = initAudio();
  if (!ctx || !master || !music || !effects) return;
  const now = ctx.currentTime;
  master.gain.setTargetAtTime(levels.muted ? 0 : levels.master, now, 0.04);
  music.gain.setTargetAtTime(levels.music, now, 0.04);
  effects.gain.setTargetAtTime(levels.effects, now, 0.04);
}

export function playSound(sound: Sound) {
  const ctx = initAudio();
  if (!ctx || !effects) return;
  resumeContext(ctx);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const now = ctx.currentTime;
  const settings: Record<Sound, [number, number, number]> = {
    click: [520, 360, 0.045],
    dig: [135, 85, 0.08],
    build: [260, 440, 0.11],
    warning: [190, 145, 0.3],
    confirm: [390, 610, 0.14],
  };
  const [from, to, duration] = settings[sound];
  osc.type = sound === "warning" ? "triangle" : "sine";
  osc.frequency.setValueAtTime(from, now);
  osc.frequency.exponentialRampToValueAtTime(to, now + duration);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.18, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(effects);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function setAmbience(enabled: boolean) {
  const ctx = initAudio();
  if (!ctx || !music) return;
  resumeContext(ctx);
  if (!enabled) {
    for (const oscillator of ambience) {
      oscillator.stop();
    }
    ambience = [];
    return;
  }
  if (ambience.length > 0) return;
  for (const [frequency, volume] of [[55, 0.12], [82.4, 0.045]] as const) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.value = volume;
    oscillator.connect(gain);
    gain.connect(music);
    oscillator.start();
    ambience.push(oscillator);
  }
}
