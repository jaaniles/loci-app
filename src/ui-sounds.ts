// Recorded cues, one per map action. The clips are not distributed with Loci. Put them in renderer/sounds/ to hear
// them. Without them Loci stays silent and hides its sound settings.
type UiSound =
  | "hover" | "select" | "lift" | "snap" | "drop" | "open" | "close" | "create" | "delete" | "restore"
  | "cancel" | "thread-start" | "connect" | "disconnect" | "zoom" | "toggle" | "travel" | "type" | "erase";

interface UiSoundCue {
  gain: number;
  // Repeats closer than this are dropped, so hover sweeps and wheel bursts stay distinct.
  spacing: number;
}

const uiSoundCues: Record<UiSound, UiSoundCue> = {
  hover: { gain: 0.8, spacing: 70 },
  select: { gain: 0.8, spacing: 40 },
  lift: { gain: 0.55, spacing: 40 },
  snap: { gain: 0.55, spacing: 60 },
  drop: { gain: 0.9, spacing: 40 },
  open: { gain: 0.65, spacing: 120 },
  close: { gain: 0.55, spacing: 120 },
  create: { gain: 0.4, spacing: 120 },
  delete: { gain: 0.9, spacing: 120 },
  restore: { gain: 0.65, spacing: 120 },
  cancel: { gain: 0.9, spacing: 80 },
  "thread-start": { gain: 0.45, spacing: 80 },
  connect: { gain: 0.45, spacing: 80 },
  disconnect: { gain: 0.75, spacing: 80 },
  zoom: { gain: 1, spacing: 28 },
  toggle: { gain: 0.65, spacing: 60 },
  travel: { gain: 0.45, spacing: 200 },
  // Key repeat runs near 30 per second, so held keys tick at about that rate and no faster.
  type: { gain: 0.35, spacing: 30 },
  erase: { gain: 0.6, spacing: 30 },
};

const uiTypingSounds: ReadonlySet<UiSound> = new Set(["type", "erase"]);
const uiSoundSettingKey = "loci-sound";
const uiTypingSoundSettingKey = "loci-typing-sound";
const uiSoundVolumeSettingKey = "loci-sound-volume";
// Full volume on the Settings slider.
const uiSoundVolume = 0.25;
const uiSoundVoices = 3;

function createUiSounds() {
  const voices = new Map<UiSound, HTMLAudioElement[]>();
  const lastPlayed = new Map<UiSound, number>();
  const unavailableListeners: (() => void)[] = [];
  let available = true;
  let enabled = true;
  let typingEnabled = true;
  // A percentage of full volume, from 0 to 100.
  let volume = 100;
  try {
    enabled = window.localStorage.getItem(uiSoundSettingKey) !== "off";
    typingEnabled = window.localStorage.getItem(uiTypingSoundSettingKey) !== "off";
    const stored = Number(window.localStorage.getItem(uiSoundVolumeSettingKey) ?? 100);
    if (Number.isFinite(stored)) volume = Math.min(100, Math.max(0, Math.round(stored)));
  } catch {
    // Keep sound on for this window if local storage is unavailable.
  }

  // One missing clip means the folder is absent, so every cue goes quiet.
  function markMissing(): void {
    if (!available) return;
    available = false;
    for (const listener of unavailableListeners.splice(0)) listener();
  }

  function onUnavailable(listener: () => void): void {
    if (available) unavailableListeners.push(listener);
    else listener();
  }

  function voiceFor(sound: UiSound): HTMLAudioElement | undefined {
    if (typeof Audio === "undefined") return;
    let pool = voices.get(sound);
    if (!pool) voices.set(sound, pool = []);
    const idle = pool.find(voice => voice.paused || voice.ended);
    if (idle) return idle;
    if (pool.length < uiSoundVoices) {
      const voice = new Audio(`./sounds/${sound}.mp3`);
      voice.preload = "auto";
      voice.preservesPitch = false;
      voice.addEventListener("error", markMissing, { once: true });
      pool.push(voice);
      return voice;
    }
    return pool.reduce((oldest, voice) => voice.currentTime > oldest.currentTime ? voice : oldest);
  }

  function play(sound: UiSound): void {
    if (!available || !enabled || volume === 0 || (!typingEnabled && uiTypingSounds.has(sound))) return;
    const now = Date.now();
    const cue = uiSoundCues[sound];
    if (now - (lastPlayed.get(sound) ?? -Infinity) < cue.spacing) return;
    lastPlayed.set(sound, now);
    const voice = voiceFor(sound);
    if (!voice) return;
    voice.currentTime = 0;
    voice.volume = uiSoundVolume * (volume / 100) * cue.gain;
    // A slight pitch drift keeps repeated cues from sounding mechanical.
    voice.playbackRate = 0.96 + Math.random() * 0.08;
    voice.play().catch(() => undefined);
  }

  function save(key: string, next: boolean): void {
    try {
      window.localStorage.setItem(key, next ? "on" : "off");
    } catch {
      // Keep the preference for this window if local storage is unavailable.
    }
  }

  function setEnabled(next: boolean): void {
    enabled = next;
    save(uiSoundSettingKey, next);
  }

  function setVolume(percent: number): void {
    volume = Math.min(100, Math.max(0, Math.round(percent)));
    try {
      window.localStorage.setItem(uiSoundVolumeSettingKey, String(volume));
    } catch {
      // Keep the preference for this window if local storage is unavailable.
    }
  }

  function setTypingEnabled(next: boolean): void {
    typingEnabled = next;
    save(uiTypingSoundSettingKey, next);
  }

  // Each keystroke ticks. Erasing has a softer, lower cue.
  function keystroke(erasing: boolean): void {
    play(erasing ? "erase" : "type");
  }

  // Programmatic value changes fire no input event, so this hears only the writer's keys.
  function typed(event: Event): void {
    const kind = (event as Partial<InputEvent>).inputType;
    if (typeof kind === "string") keystroke(kind.startsWith("delete"));
  }

  // Load the first voice of every cue so the first hover or drop is not late.
  if (typeof Audio !== "undefined") for (const sound of Object.keys(uiSoundCues) as UiSound[]) voiceFor(sound);

  return {
    play, keystroke, typed, setEnabled, setTypingEnabled, setVolume, onUnavailable,
    get available() { return available; },
    get enabled() { return enabled; },
    get volume() { return volume; },
    get typingEnabled() { return typingEnabled; },
  };
}

const uiSounds = createUiSounds();
