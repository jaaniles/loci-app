const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");

const source = readFileSync(join(__dirname, "..", "dist", "ui-sounds.js"), "utf8");

function soundContext(stored) {
  const played = [];
  const voices = [];
  const storage = new Map(stored ? [["loci-sound", stored]] : []);
  class Audio {
    constructor(src) {
      this.src = src;
      this.paused = true;
      this.ended = false;
      this.currentTime = 0;
      this.listeners = {};
      voices.push(this);
    }
    addEventListener(type, listener) {
      this.listeners[type] = listener;
    }
    play() {
      played.push(this.src);
      return Promise.resolve();
    }
  }
  const context = {
    Audio,
    window: { localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) } },
  };
  runInNewContext(`${source}\nthis.uiSounds = uiSounds;`, context);
  return { sounds: context.uiSounds, played, storage, voices };
}

test("goes quiet and reports it when a clip is missing", () => {
  const { sounds, played, voices } = soundContext();
  const hidden = [];
  sounds.onUnavailable(() => hidden.push("early"));
  assert.equal(sounds.available, true);
  voices[0].listeners.error();
  assert.equal(sounds.available, false);
  sounds.onUnavailable(() => hidden.push("late"));
  assert.deepEqual(hidden, ["early", "late"]);
  sounds.play("drop");
  assert.deepEqual(played, []);
});

test("plays a cue once per spacing window", () => {
  const { sounds, played } = soundContext();
  sounds.play("hover");
  sounds.play("hover");
  sounds.play("drop");
  assert.deepEqual(played, ["./sounds/hover.mp3", "./sounds/drop.mp3"]);
});

test("keeps sound off when the writer turned it off", () => {
  const { sounds, played, storage } = soundContext("off");
  assert.equal(sounds.enabled, false);
  sounds.play("create");
  assert.deepEqual(played, []);
  sounds.setEnabled(true);
  sounds.play("create");
  assert.deepEqual(played, ["./sounds/create.mp3"]);
  assert.equal(storage.get("loci-sound"), "on");
});

test("ticks only on real keystrokes and honors the typing setting", () => {
  const { sounds, played } = soundContext();
  sounds.typed({});
  sounds.typed({ inputType: "insertText" });
  sounds.typed({ inputType: "deleteContentBackward" });
  assert.deepEqual(played, ["./sounds/type.mp3", "./sounds/erase.mp3"]);
  sounds.setTypingEnabled(false);
  sounds.keystroke(false);
  sounds.play("drop");
  assert.deepEqual(played.slice(2), ["./sounds/drop.mp3"]);
});

test("scales cues by the saved volume and silences them at zero", () => {
  const { sounds, played, storage } = soundContext();
  assert.equal(sounds.volume, 100);
  sounds.setVolume(40);
  assert.equal(storage.get("loci-sound-volume"), "40");
  sounds.setVolume(0);
  sounds.play("drop");
  assert.deepEqual(played, []);
});

// The clips are not distributed, so a clone without them skips this check.
const soundFolder = join(__dirname, "..", "renderer", "sounds");
test("every cue has a clip when the sound folder is present", { skip: !existsSync(soundFolder) }, () => {
  const { sounds } = soundContext();
  const cues = runInNewContext(`${source}\nObject.keys(uiSoundCues)`, { window: {} });
  assert.ok(sounds.enabled);
  for (const cue of cues) assert.ok(readFileSync(join(soundFolder, `${cue}.mp3`)).length > 0, cue);
});
