const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { boardTitles, seedNotes, seedNoteThreads } = require("../dist/seed-notes.js");
const {
  readPrototypeFavorites, readPrototypeLayout, savePrototypeNote, savePrototypeNoteMoves, setPrototypeFavorite,
} = require("../dist/layout-store.js");
const { importNoteImage, readNoteImage } = require("../dist/note-images.js");
const {
  changeMarkdownThread, createMarkdown, emptyDeletionPile, listDeletionPile, loadMarkdownNotes,
  moveMarkdownToDeletionPile, purgeDeletedMarkdown, readMarkdown, readNoteThreads, restoreMarkdownFromDeletionPile, saveMarkdown,
} = require("../dist/note-store.js");
const { WorldStore } = require("../dist/world-store.js");
const sampleImage = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAZSURBVBhXY2BgYGBwa9ryH0SjgIKGCWBBAFKFBPuOwfq3AAAAAElFTkSuQmCC", "base64");

const scripts = ["note-markdown.js", "map-model.js", "map-notes.js", "map-colors.js", "map-board-layout.js", "map-clusters.js", "map-fixture.js", "link-routing.js", "map-snapping.js", "confirm-prompt.js", "deletion-pile.js", "ui-sounds.js", "world-navigator.js", "map.js"].map(file => {
  return readFileSync(join(__dirname, "..", "dist", file), "utf8");
});

// Open-ground boards take an automatic hue rotated from the cool region fill.
const automaticBoardFills = (() => {
  const context = {};
  runInNewContext(readFileSync(join(__dirname, "..", "dist", "map-colors.js"), "utf8"), context);
  const fills = new Set();
  for (let index = 0; fills.size < 8 && index < 1000; index++) {
    fills.add(runInNewContext(`automaticBoardColors("key-${index}", "#353c43").fill`, context));
  }
  return fills;
})();
const isBoardFill = color => automaticBoardFills.has(color);

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.style = {
      setProperty(name, value) { this[name] = value; },
      removeProperty(name) { delete this[name]; },
    };
    this.attributes = {};
    this.listeners = new Map();
    const classes = new Set();
    this.classList = {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
    };
  }
  append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  querySelector(tag) {
    for (const child of this.children) {
      const match = child.tag === tag ? child : child.querySelector(tag);
      if (match) return match;
    }
  }
  showModal() { this.open = true; }
  close() { this.open = false; }
  remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); }
  get firstElementChild() { return this.children[0]; }
  set offsetHeight(value) { this.measuredHeight = value; }
  get offsetHeight() {
    if (this.className !== "map-note map-passage-measure") return this.measuredHeight;
    const [image, heading, text] = this.children;
    const scale = Number(this.style["--note-text-scale"] ?? 1);
    const columns = Math.max(1, Math.floor((parseFloat(this.style.width) - 48) / (9 * scale)));
    const rows = text.textContent.split("\n").reduce((count, line) => count + Math.max(1, Math.ceil(line.length / columns)), 0);
    return 44 + (image.hidden ? 0 : parseFloat(image.style.height) + 8)
      + (heading.hidden ? 0 : 22 * scale + 8) + 26 * scale * rows;
  }
  addEventListener(name, listener) { this.listeners.set(name, listener); }
  contains(child) {
    for (let element = child; element; element = element.parent) {
      if (element === this) return true;
    }
    return false;
  }
  closest(selector) {
    if (selector.split(", ").includes(this.tag)) return this;
    if (selector.startsWith("#") || selector.startsWith(".")) {
      const selectors = selector.split(", ");
      for (let element = this; element; element = element.parent) {
        if (selectors.includes(`#${element.id}`) || selectors.includes(`.${element.className}`)) return element;
      }
    }
    const attr = selector === "[data-note]" ? "note" : undefined;
    for (let element = this; attr && element; element = element.parent) {
      if (element.dataset[attr] !== undefined) return element;
    }
    return null;
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this[name]; delete this.attributes[name]; }
  setPointerCapture(pointerId) { this.capturedPointer = pointerId; }
  hasPointerCapture(pointerId) { return this.capturedPointer === pointerId; }
  releasePointerCapture() { this.capturedPointer = undefined; }
  focus() {
    this.focused = true;
    this.listeners.get("focus")?.();
  }
  click(event = {}) { return this.listeners.get("click")({ detail: 0, ...event }); }
}

class TestPath {
  commands = [];
  moveTo(x, y) { this.commands.push(["start", x, y]); }
  lineTo(x, y) { this.commands.push(["end", x, y]); }
  quadraticCurveTo(cx, cy, x, y) { this.commands.push(["curve", cx, cy, x, y]); }
}

function openMap(reducedMotion = false, layout, noteStorage, worldStorage, preferences = new Map()) {
  const board = new Element();
  const labels = new Element();
  const canvas = new Element();
  const overview = new Element();
  const limboZoom = new Element();
  const zoomLevel = new Element();
  const actions = new Element();
  actions.id = "map-actions";
  actions.hidden = true;
  const captureInput = new Element();
  captureInput.value = "";
  const newNote = new Element();
  const newHeadline = new Element();
  const newImage = new Element();
  const mapImageInput = new Element();
  mapImageInput.click = () => { mapImageInput.pickerOpened = true; };
  const imageDropGhost = new Element();
  imageDropGhost.hidden = true;
  actions.append(captureInput);
  actions.append(newNote, newHeadline, newImage);
  const panel = new Element();
  panel.id = "open-note";
  panel.offsetWidth = 540;
  panel.offsetHeight = 392;
  const title = new Element();
  const body = new Element();
  const favoriteNote = new Element("button");
  panel.append(favoriteNote);
  const favoritesButton = new Element("button");
  const favoritesMenu = new Element();
  const favoritesList = new Element();
  const favoritesEmpty = new Element();
  favoritesMenu.append(favoritesEmpty, favoritesList);
  favoritesMenu.matches = selector => selector === ":popover-open" && Boolean(favoritesMenu.open);
  favoritesMenu.hidePopover = () => { favoritesMenu.open = false; };
  favoritesButton.addEventListener("click", () => { favoritesMenu.open = !favoritesMenu.open; });
  const noteActions = new Element();
  const noteTypography = new Element("details");
  const noteFont = new Element("select");
  const noteTextSize = new Element("input");
  noteTypography.append(noteFont, noteTextSize);
  panel.append(noteTypography);
  const connectNote = new Element();
  const noteThreads = new Element();
  const noteThreadList = new Element();
  noteThreads.append(noteThreadList);
  const threadControls = new Element();
  threadControls.id = "thread-controls";
  threadControls.hidden = true;
  const threadInstruction = new Element();
  const cancelThread = new Element();
  threadControls.append(threadInstruction, cancelThread);
  const threadActions = new Element();
  threadActions.id = "thread-actions";
  threadActions.hidden = true;
  threadActions.offsetWidth = 175;
  threadActions.offsetHeight = 58;
  const selectedThread = new Element();
  const disconnectThread = new Element("button");
  threadActions.append(selectedThread, disconnectThread);
  const deleteNote = new Element();
  const settings = new Element();
  const closeSettings = new Element();
  const createFromSettings = new Element();
  const exitButton = new Element();
  const openPile = new Element();
  const pile = new Element();
  const pileList = new Element();
  const pileStatus = new Element();
  const closePile = new Element();
  const emptyPile = new Element();
  settings.className = pile.className = "map-dialog";
  settings.append(closeSettings, createFromSettings, openPile, exitButton);
  const status = new Element();
  const snapToggle = new Element("input");
  const snapStatus = new Element();
  const boardElements = Object.fromEntries([
    "edit-board", "board-autolayout", "board-identity", "board-identity-form", "board-name", "board-color",
    "board-anchor", "board-save-status", "save-board", "cancel-board",
  ].map(id => [`#${id}`, new Element()]));
  boardElements["#board-identity"].className = "map-dialog";
  const worldElements = Object.fromEntries([
    "open-worlds", "world-switcher", "current-world", "managed-world-name", "world-list", "world-tools",
    "new-world", "rename-world", "delete-world",
    "world-name-form", "world-name", "cancel-world-name", "save-world-name", "world-status",
  ].map(id => [`#${id}`, new Element()]));
  worldElements["#world-switcher"].matches = selector => selector === ":popover-open";
  panel.hidden = true;
  const frames = [];
  let promptListener;
  const windowListeners = new Map();
  const bounds = { left: 37, top: 22 };
  const ratio = 1.5;
  let time = 0;
  let hitTarget = board;
  let drawingPath = [];
  let lineDash = [];
  let transform;
  const savedDrawing = [];
  const fills = [];
  const strokes = [];
  const clips = [];
  const context = {
    setTransform(...value) { transform = value; },
    save() { savedDrawing.push({ transform, lineDash, width: this.lineWidth, alpha: this.globalAlpha }); },
    resetTransform() { transform = [1, 0, 0, 1, 0, 0]; },
    restore() {
      const state = savedDrawing.pop();
      ({ transform, lineDash } = state);
      this.lineWidth = state.width;
      this.globalAlpha = state.alpha;
    },
    isPointInStroke(path, x, y) {
      if (path.commands.length === 0) return false;
      const samples = sampleLink(path.commands);
      return samples.slice(1).some(([endX, endY], index) => {
        const [startX, startY] = samples[index];
        const dx = endX - startX;
        const dy = endY - startY;
        const fraction = ((x - startX) * dx + (y - startY) * dy) / (dx * dx + dy * dy);
        const t = Math.max(0, Math.min(1, fraction || 0));
        return Math.hypot(x - startX - t * dx, y - startY - t * dy) <= this.lineWidth / 2;
      });
    },
    clearRect() {
      fills.length = 0;
      strokes.length = 0;
      clips.length = 0;
    },
    beginPath() { drawingPath = []; },
    roundRect(x, y, width, height) { drawingPath.push(["rect", x, y, width, height]); },
    rect(x, y, width, height) { drawingPath.push(["rect", x, y, width, height]); },
    clip(rule) { clips.push({ rule, path: drawingPath }); },
    arc(x, y, radius) { drawingPath.push(["circle", x, y, radius]); },
    fill() { fills.push({ color: this.fillStyle, path: drawingPath }); },
    setLineDash(value) { lineDash = value; },
    stroke() { strokes.push({ color: this.strokeStyle, width: this.lineWidth, path: drawingPath, dash: lineDash }); },
    moveTo(x, y) { drawingPath.push(["start", x, y]); },
    lineTo(x, y) { drawingPath.push(["end", x, y]); },
    closePath() { drawingPath.push(["close"]); },
    quadraticCurveTo(cx, cy, x, y) { drawingPath.push(["curve", cx, cy, x, y]); },
  };
  canvas.getContext = () => context;
  board.clientWidth = 960;
  board.clientHeight = 640;
  board.getBoundingClientRect = () => bounds;
  board.querySelector = selector => ({
    "#map-drawing": canvas,
    "#map-labels": labels,
    '[data-zoom="overview"]': overview,
    '[data-zoom="limbo"]': limboZoom,
    "#map-scale": zoomLevel,
    "#map-actions": actions,
    "#capture-input": captureInput,
    "#new-note": newNote,
    "#new-headline": newHeadline,
    "#new-image": newImage,
    "#map-image-input": mapImageInput,
    "#image-drop-ghost": imageDropGhost,
    "#open-note": panel,
    "#open-note-title": title,
    "#open-note-body": body,
    "#favorite-note": favoriteNote,
    "#open-favorites": favoritesButton,
    "#favorites-menu": favoritesMenu,
    "#favorites-list": favoritesList,
    "#favorites-empty": favoritesEmpty,
    "#more-note-actions": noteActions,
    "#note-typography": noteTypography,
    "#note-font": noteFont,
    "#note-text-size": noteTextSize,
    "#connect-note": connectNote,
    "#note-threads": noteThreads,
    "#note-thread-list": noteThreadList,
    "#thread-controls": threadControls,
    "#thread-instruction": threadInstruction,
    "#cancel-thread": cancelThread,
    "#thread-actions": threadActions,
    "#selected-thread": selectedThread,
    "#disconnect-thread": disconnectThread,
    "#delete-note": deleteNote,
    "#settings": settings,
    "#close-settings": closeSettings,
    "#settings-create-note": createFromSettings,
    "#exit-loci": exitButton,
    "#open-deletion-pile": openPile,
    "#deletion-pile": pile,
    "#deleted-notes": pileList,
    "#deletion-pile-status": pileStatus,
    "#close-deletion-pile": closePile,
    "#empty-deletion-pile": emptyPile,
    "#map-status": status,
    "#snap-toggle": snapToggle,
    "#snap-status": snapStatus,
    ...boardElements,
    ...worldElements,
  }[selector]);
  const colors = {
    "--region-cool": "#353c43",
    "--region-warm": "#403634",
    "--authored-link": "#94a8bc",
    "--map-ground": "#1c1b1a",
    "--selection": "#e3a389",
    "--secondary-text": "#beb8b1",
  };
  const editor = {
    current: undefined,
    capture: undefined,
    focus: undefined,
    imageDrops: [],
    flush: async () => true,
    finish: async () => true,
    async write(markdown = this.current.markdown) {
      if (!markdown.trim()) return;
      const placement = this.capture.placementFor(markdown);
      this.current = await noteStorage.create(placement, markdown);
      this.capture.onCreated(this.current, placement);
    },
  };
  const globals = {
    boardTitles,
    seedNotes,
    seedNoteThreads,
    document: {
      createElement: tag => new Element(tag),
      querySelector: selector => selector === "#map" ? board : undefined,
      elementFromPoint: () => hitTarget,
    },
    HTMLElement: Element,
    Node: Element,
    Path2D: TestPath,
    ResizeObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(element) { element.resizeObserver = this.callback; this.element = element; }
      disconnect() {
        if (this.element) delete this.element.resizeObserver;
        this.element = undefined;
      }
    },
    OffscreenCanvas: class {
      getContext() {
        return {
          measureText(text) {
            const em = parseFloat(/\d+(?:\.\d+)?px/.exec(this.font)[0]);
            const advances = Array.from(text, char => char === "W" ? 1 : 0.5);
            return {
              width: em * advances.reduce((sum, width) => sum + width, 0),
              actualBoundingBoxAscent: em * (this.font.includes("Georgia") ? 0.48 : 0.54),
            };
          },
        };
      }
    },
    Blob,
    File,
    URL,
    async createImageBitmap(file) {
      if (file.type !== "image/png") throw new Error("Could not decode the image.");
      return { width: 4, height: 2, close() {} };
    },
    queueMicrotask,
    window: {
      devicePixelRatio: ratio,
      localStorage: {
        getItem: key => preferences.get(key) ?? null,
        setItem: (key, value) => preferences.set(key, value),
      },
      setTimeout: () => 1,
      clearTimeout: () => {},
      lociLayout: {
        saveIsland: async () => {},
        saveNoteMoves: async () => {},
        ...layout,
        load: () => ({ boardTitles, notes: seedNotes, threads: seedNoteThreads, ...layout?.load() }),
      },
      lociNotes: noteStorage,
      lociWorlds: worldStorage,
      lociPrompts: { onConfirm: listener => { promptListener = listener; } },
      location: { reload: () => worldStorage?.reload() },
      mountLociNoteEditor: (_panel, _notes, onMarkdown) => {
        editor.update = onMarkdown;
        return {
          open: (note, capture, focus) => { editor.current = note; editor.capture = capture; editor.focus = focus; },
          addImages: async files => { editor.imageDrops.push({ id: editor.current.id, files }); },
          flush: () => editor.flush(),
          finish: () => editor.finish(),
          dismiss: () => { editor.current = undefined; editor.capture = undefined; editor.focus = undefined; },
        };
      },
      matchMedia: () => ({ matches: reducedMotion }),
      addEventListener: (event, listener) => windowListeners.set(event, listener),
    },
    getComputedStyle(element) {
      const heading = element?.className === "map-note-title";
      const passage = element?.parent?.dataset.passage !== undefined;
      const headline = element?.parent?.dataset.kind === "headline";
      const line = element?.parent?.dataset.kind === "line";
      const fontSize = heading ? headline ? 19 : passage ? 16 : 15 : passage || line ? 19 : 13;
      return {
        fontFamily: element?.parent?.dataset.textFont === "georgia" ? "Georgia, serif" : "Open Sans, sans-serif",
        fontSize: fontSize + "px",
        fontStyle: "normal",
        fontWeight: heading ? "600" : "400",
        getPropertyValue: name => colors[name],
      };
    },
    requestAnimationFrame: frame => frames.push(frame),
  };
  const model = runInNewContext(scripts.join("\n") + `
    const fixture = makeMapFixture(boardTitles, seedNotes);
    fixture.links = resolveNoteThreads(seedNoteThreads, fixture.notes);
    ({ fixture, routeLink, traceLink, mapNoteFace, boardAt });
  `, globals);

  function paint(elapsed = 0) {
    assert.equal(frames.length, 1, "Each input batch schedules one frame");
    time += elapsed;
    frames.shift()(time);
  }

  function finish() {
    paint();
    for (let frame = 0; frames.length && frame < 16; frame++) paint(30);
    assert.equal(frames.length, 0);
  }

  function send(name, x, y, extra = {}) {
    const event = {
      clientX: bounds.left + x,
      clientY: bounds.top + y,
      target: board,
      pointerId: 5,
      button: 0,
      shiftKey: false,
      timeStamp: time,
      preventDefault() { this.prevented = true; },
      stopPropagation() { this.propagationStopped = true; },
      ...extra,
    };
    hitTarget = extra.hitTarget ?? event.target;
    board.listeners.get(name)(event);
    return event;
  }

  paint();
  const authoredStrokes = () => strokes.filter(stroke => stroke.color === "#94a8bc");
  return {
    board, canvas, fills, strokes, clips, send, paint, finish, overview, limboZoom, zoomLevel, actions, captureInput,
    window: globals.window,
    askPrompt: prompt => promptListener(prompt),
    newHeadline, newImage, mapImageInput, imageDropGhost,
    newNote, panel, title, body, noteActions, noteTypography, noteFont, noteTextSize, connectNote, noteThreads, noteThreadList,
    favoriteNote, favoritesButton, favoritesMenu, favoritesList, favoritesEmpty,
    threadControls, threadInstruction, cancelThread, threadActions, selectedThread, disconnectThread,
    deleteNote, settings,
    closeSettings, createFromSettings, exitButton, status, snapToggle, snapStatus,
    openPile, closePile, pile, pileList, pileStatus, emptyPile, editor,
    worldList: worldElements["#world-list"],
    managedWorldName: worldElements["#managed-world-name"],
    get boardCaptions() { return labels.children.filter(label => label.className === "board-caption"); },
    get notes() { return labels.children.filter(card => card.className === "map-card").map(card => card.firstElementChild); },
    limbo: () => strokes.find(stroke => stroke.color === "#beb8b1").path[0],
    islandOrigin(index) { return fills[index].path[0].slice(1, 3); },
    islandPoint(index, x, y) { return shifted(this.islandOrigin(index), x, y); },
    islandLabels: labels.children.filter(label => label.className === "region-label"),
    model,
    authoredStrokes,
    links: () => splitLinks(authoredStrokes()[1]?.path ?? []).flatMap(path => [path[0], path.at(-1)]),
    project: (x, y) => [(transform[0] * x + transform[4]) / ratio, (transform[3] * y + transform[5]) / ratio],
    unproject: (x, y) => [(x * ratio - transform[4]) / transform[0], (y * ratio - transform[5]) / transform[3]],
    zoom: () => transform[0] / ratio,
    key(key, target = board, extra = {}) {
      const event = { key, target, shiftKey: false, ...extra, preventDefault() { this.defaultPrevented = true; } };
      windowListeners.get("keydown")(event);
      if (key === "Escape" && !event.defaultPrevented) {
        if (pile.open) pile.close();
        else if (settings.open) settings.close();
      }
      return event;
    },
    releaseKey(key) {
      windowListeners.get("keyup")({ key, shiftKey: false });
    },
  };
}

function center(note) {
  const { translate, width, height } = note.parent.style;
  const [left, top] = translate.split(" ").map(value => parseFloat(value));
  return [left + parseFloat(width) / 2, top + parseFloat(height) / 2];
}

function near(actual, expected) {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(
    Math.abs(value - expected[index]) < 1e-8,
    `Expected ${value} to be near ${expected[index]}`,
  ));
}

function shifted(point, x, y) {
  return [point[0] + x, point[1] + y];
}

function splitLinks(commands) {
  const links = [];
  for (const command of commands) {
    if (command[0] === "start") links.push([]);
    links.at(-1).push(command);
  }
  return links;
}

function sampleLink(path) {
  let [, x, y] = path[0];
  const samples = [[x, y]];
  for (const [kind, ...coordinates] of path.slice(1)) {
    const [endX, endY] = coordinates.slice(-2);
    for (let step = 1; step <= 32; step++) {
      const t = step / 32;
      const from = 1 - t;
      samples.push(kind === "curve"
        ? [x * from * from + 2 * coordinates[0] * from * t + endX * t * t,
           y * from * from + 2 * coordinates[1] * from * t + endY * t * t]
        : [x * from + endX * t, y * from + endY * t]);
    }
    x = endX;
    y = endY;
  }
  return samples;
}

function inside([x, y], rect) {
  const epsilon = 1e-8;
  return x - rect.x > epsilon && rect.x + rect.width - x > epsilon
    && y - rect.y > epsilon && rect.y + rect.height - y > epsilon;
}

function onEdge([, x, y], rect) {
  const epsilon = 1e-8;
  const insideX = x >= rect.x - epsilon && x <= rect.x + rect.width + epsilon;
  const insideY = y >= rect.y - epsilon && y <= rect.y + rect.height + epsilon;
  return (insideY && (Math.abs(x - rect.x) < epsilon || Math.abs(x - rect.x - rect.width) < epsilon))
    || (insideX && (Math.abs(y - rect.y) < epsilon || Math.abs(y - rect.y - rect.height) < epsilon));
}

function frameControl(label, handle) {
  const frame = label.parent.children.find(control => control.className === "map-selection-frame");
  return frame.children.find(control => handle ? control.dataset.handle === handle : control.className === "map-frame-connect");
}

function confirmPrompt(map) {
  const dialog = map.board.children.find(child => child.id === "confirm-prompt");
  const [, message, detail, footer] = dialog.children;
  const [cancel, accept] = footer.children;
  return { dialog, message, detail, cancel, accept };
}

function selectionBox(map) {
  return map.board.children.find(child => child.id === "selection-box");
}

const grouped = map => map.notes.filter(note => note.parent.dataset.grouped !== undefined).map(note => note.title).sort();

function cardRect(map, note) {
  const [x, y] = center(note);
  const width = parseFloat(note.parent.style.width);
  const height = parseFloat(note.parent.style.height);
  const [left, top] = map.unproject(x - width / 2, y - height / 2);
  return { x: left, y: top, width: width / map.zoom(), height: height / map.zoom() };
}

test("seeds sparse islands with a few links, including three across islands", () => {
  const map = openMap();
  assert.equal(map.notes.length, 60);
  assert.equal(new Set(map.notes.map(note => note.title)).size, 60);
  assert.equal(map.fills.length, 12);
  assert.deepEqual(new Set(map.fills.map(fill => fill.color)), new Set(["#353c43", "#403634"]));
  assert.equal(map.links().length / 2, 7);
  assert.ok(new Set(map.links().map(([, x, y]) => `${x},${y}`)).size < map.notes.length / 2);
  const islandAt = ([, x, y]) => map.fills.findIndex(({ path: [[, left, top, width, height]] }) => (
    x >= left && x <= left + width && y >= top && y <= top + height
  ));
  assert.equal(map.links().filter((point, index, links) => (
    index % 2 === 0 && islandAt(point) !== islandAt(links[index + 1])
  )).length, 3);
  assert.equal(map.canvas.width, 1440);
  assert.equal(map.canvas.height, 960);
});

test("curves note links around cards and unrelated islands and uses heavier outside links for islands", () => {
  const map = openMap();
  const [boardStroke, noteStroke] = map.authoredStrokes();
  const boardPaths = splitLinks(boardStroke.path);
  const notePaths = splitLinks(noteStroke.path);
  const { fixture } = map.model;
  assert.equal(boardPaths.length, 3);
  assert.ok(boardStroke.width > noteStroke.width * 2);
  const radius = map.limbo()[3];
  assert.ok([...boardPaths, ...notePaths].every(path =>
    sampleLink(path).every(([x, y]) => Math.hypot(x, y) >= radius)));

  const boards = new Map(Array.from(fixture.regions, (region, index) => {
    const [x, y] = map.islandOrigin(index);
    return [region, { x, y, width: 520, height: 344 }];
  }));
  const scale = map.zoom();
  const width = parseFloat(map.notes[0].parent.style.width) / scale;
  const height = parseFloat(map.notes[0].parent.style.height) / scale;
  const cards = new Map(Array.from(fixture.notes, note => {
    const board = boards.get(note.region);
    return [note, {
      x: board.x + note.position.x - note.region.x - width / 2,
      y: board.y + note.position.y - note.region.y - height / 2,
      width,
      height,
    }];
  }));
  for (const [index, path] of boardPaths.entries()) {
    const { from, to } = fixture.islandLinks[index];
    assert.ok(path.some(segment => segment[0] === "curve"));
    assert.ok(onEdge(path[0], boards.get(from)));
    assert.ok(onEdge(path.at(-1), boards.get(to)));
    for (const point of sampleLink(path)) {
      assert.ok(![...boards.values(), ...cards.values()].some(rect => inside(point, rect)));
    }
  }
  for (const [index, path] of notePaths.entries()) {
    const { from, to } = fixture.links[index];
    const unrelated = [...boards.entries()].filter(([board]) => board !== from.region && board !== to.region);
    assert.ok(path.some(segment => segment[0] === "curve"));
    assert.ok(onEdge(path[0], cards.get(from)));
    assert.ok(onEdge(path.at(-1), cards.get(to)));
    for (const point of sampleLink(path)) {
      assert.ok(![...unrelated.map(([, box]) => box), ...cards.values()].some(rect => inside(point, rect)));
    }
  }

  const atBoardScale = map.authoredStrokes();
  map.overview.click();
  map.finish();
  assert.equal(map.board.dataset.showMapDetail, "false");
  assert.deepEqual(map.authoredStrokes(), atBoardScale);
  map.send("wheel", 480, 15, { deltaY: -680, deltaMode: 0 });
  map.finish();
  assert.equal(map.board.dataset.showMapDetail, "true");
  assert.deepEqual(map.authoredStrokes(), atBoardScale);
});

test("routes a detour around a blocker and omits a route with no exit", () => {
  const { routeLink, traceLink } = openMap().model;
  const from = { x: 0, y: 20, width: 30, height: 30 };
  const to = { x: 240, y: 20, width: 30, height: 30 };
  const middle = { x: 80, y: -55, width: 64, height: 165 };
  const points = routeLink(from, to, [middle], 12);
  assert.ok(points.length > 4);
  const commands = [];
  traceLink({
    moveTo: (...point) => commands.push(["start", ...point]),
    lineTo: (...point) => commands.push(["end", ...point]),
    quadraticCurveTo: (...point) => commands.push(["curve", ...point]),
  }, points, 8);
  assert.ok(commands.some(segment => segment[0] === "curve"));
  assert.ok(sampleLink(commands).every(point => ![from, middle, to].some(rect => inside(point, rect))));
  assert.equal(routeLink(from, to, [{ x: -40, y: -25, width: 100, height: 100 }], 12).length, 0);
});

test("pans from empty ground with middle drag while plain left drag only draws a selection box", () => {
  const map = openMap();
  const before = map.notes.slice(0, 2).map(center);
  const regionOrigin = map.project(0, 0);
  const [x, y] = regionOrigin;
  map.send("pointerdown", x, y);
  map.send("pointermove", x + 25, y + 42);
  map.paint();
  assert.equal(selectionBox(map).hidden, false);
  map.send("pointerup", x + 29, y + 47);
  map.paint();
  near(map.project(0, 0), regionOrigin);
  assert.equal(selectionBox(map).hidden, true);
  map.notes.slice(0, 2).forEach((note, index) => near(center(note), before[index]));

  map.send("pointerdown", x, y, { button: 1 });
  assert.equal(map.board.capturedPointer, 5);
  map.send("pointermove", 220, 400, { pointerId: 9 });
  map.send("pointermove", x + 25, y + 42);
  map.send("pointerup", x + 29, y + 47);
  map.paint();
  map.notes.slice(0, 2).forEach((note, index) => {
    near(center(note), shifted(before[index], 29, 47));
  });
  near(map.project(0, 0), shifted(regionOrigin, 29, 47));
  assert.equal(map.board.classList.contains("is-grabbing"), false);
});

test("Ctrl-left drag pans when started on a note or board", () => {
  const map = openMap();
  const [note, other] = map.notes;
  const [x, y] = center(note);
  const otherBefore = center(other);
  const before = map.fills[0].path[0].slice();
  const linksBefore = map.links();
  map.send("pointerdown", x, y, { target: note, ctrlKey: true });
  map.send("pointermove", x + 42, y + 25);
  map.send("pointerup", x + 42, y + 25);
  map.paint();
  near(center(note), [x + 42, y + 25]);
  near(center(other), shifted(otherBefore, 42, 25));
  assert.equal(map.panel.hidden, true);
  assert.deepEqual(map.fills[0].path[0], before);
  assert.deepEqual(map.links(), linksBefore);

  const [islandX, islandY] = map.project(...map.islandPoint(0, 178, 172));
  map.send("pointerdown", islandX, islandY, { ctrlKey: true });
  map.send("pointerup", islandX - 19, islandY - 36);
  map.paint();
  near(center(note), [x + 23, y - 11]);
  assert.deepEqual(map.fills[0].path[0], before);
  assert.deepEqual(map.links(), linksBefore);
});

test("left-dragging the body of a note moves only that note and clicking opens it", () => {
  const map = openMap();
  const [note, neighbor] = map.notes;
  const before = center(note);
  const unchanged = center(neighbor);
  const [x, y] = before;
  map.send("pointermove", x, y, { target: note });
  map.paint();
  assert.ok(!map.strokes.some(stroke => stroke.color === "#e3a389"));

  map.send("pointerdown", x, y, { target: note });
  map.send("pointermove", x + 18, y + 45, { shiftKey: true });
  map.paint();
  assert.equal(note.classList.contains("is-dragged"), true);
  map.send("pointerup", x + 18, y + 45, { shiftKey: true });
  map.paint();
  near(center(note), shifted(before, 18, 45));
  near(center(neighbor), unchanged);
  assert.equal(map.panel.hidden, true);

  map.send("pointerdown", ...center(note), { target: note });
  map.send("pointerup", ...center(note));
  map.finish();
  assert.equal(map.panel.hidden, false);
  assert.equal(map.title.textContent, note.title);
});

test("repeats a 12-unit gap and aligns a note while Shift bypasses the snap", async () => {
  const preferences = new Map();
  const notes = [
    { id: "ferry", markdown: "# Ferry" },
    { id: "timetable", markdown: "# Timetable" },
    { id: "ticket", markdown: "# Ticket" },
  ];
  const layout = { islands: {}, notes: {
    ferry: { x: -410, y: -253, regionId: null },
    timetable: { x: -254, y: -253, regionId: null },
    ticket: { x: 280, y: 310, regionId: null },
  } };
  const bridge = {
    load: () => ({ boardTitles: [], notes, threads: [], layout }),
    async saveNoteMoves(placements) { Object.assign(layout.notes, placements); },
  };
  const open = () => openMap(true, bridge, undefined, undefined, preferences);
  const map = open();
  const ticket = map.notes.find(note => note.parent.dataset.note === "ticket");
  const guides = () => map.strokes.find(stroke => stroke.color === "#e3a389" && Math.abs(stroke.width * map.zoom() - 1.25) < 1e-8);
  const raw = map.project(-95, -250);
  const snapped = map.project(-98, -253);
  map.send("pointerdown", ...center(ticket), { target: ticket });
  map.send("pointermove", ...raw);
  map.paint();
  near(center(ticket), snapped);
  const gapGuides = splitLinks(guides().path).filter(([[, start, across], [, end, other]]) =>
    end > start && across === other && Math.abs(across + 253) < 3);
  assert.deepEqual(gapGuides.map(([[, start], [, end]]) => [start, end]), [[-338, -326], [-182, -170]]);

  const pastEntry = shifted(snapped, 7, 0);
  map.send("pointermove", ...pastEntry);
  map.paint();
  near(center(ticket), snapped);
  map.send("pointermove", ...raw);
  map.key("Shift", ticket, { shiftKey: true });
  map.paint();
  near(center(ticket), raw);
  assert.equal(guides(), undefined);
  map.releaseKey("Shift");
  map.paint();
  near(center(ticket), snapped);
  map.send("pointerup", ...raw);
  map.paint();
  await new Promise(setImmediate);
  near([layout.notes.ticket.x, layout.notes.ticket.y], [-98, -253]);
  assert.equal(guides(), undefined);

  assert.equal(map.key("G", map.board, { ctrlKey: true, shiftKey: true }).defaultPrevented, true);
  assert.equal(map.snapStatus.textContent, "Snapping off");
  assert.equal(map.snapToggle.checked, false);
  const reopened = open();
  assert.equal(reopened.snapToggle.checked, false);
  const reopenedTicket = reopened.notes.find(note => note.parent.dataset.note === "ticket");
  reopened.send("pointerdown", ...center(reopenedTicket), { target: reopenedTicket });
  reopened.send("pointermove", ...reopened.project(280, 310));
  reopened.send("pointerup", ...raw);
  reopened.paint();
  near(center(reopenedTicket), raw);
  reopened.snapToggle.checked = true;
  reopened.snapToggle.listeners.get("change")();
  assert.equal(open().snapToggle.checked, true);
});

test("snaps a board to the grid with one offset for all its notes", async () => {
  const notes = [{ id: "gate", markdown: "# Gate" }, { id: "tickets", markdown: "# Tickets" }];
  const layout = { islands: {}, notes: {
    gate: { x: 310, y: -100, regionId: null },
    tickets: { x: 310, y: -40, regionId: null },
  } };
  const map = openMap(true, {
    load: () => ({ boardTitles: [], notes, threads: [], layout }),
    async saveNoteMoves(placements) { Object.assign(layout.notes, placements); },
  });
  map.send("pointerdown", ...map.project(310, -70));
  map.send("pointermove", ...map.project(330, -77));
  map.paint();
  near(center(map.notes[0]), map.project(328, -108));
  near(center(map.notes[1]), map.project(328, -48));
  map.send("pointerup", ...map.project(330, -77));
  map.paint();
  await new Promise(setImmediate);
  near([layout.notes.gate.x, layout.notes.gate.y], [328, -108]);
  near([layout.notes.tickets.x, layout.notes.tickets.y], [328, -48]);
});

test("resizes photos, notes and headlines proportionally and persists the map scale", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-resize-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const notebook = join(directory, "notebook");
  const layoutDirectory = join(directory, "layout");
  const bytes = Uint8Array.from(sampleImage).buffer;
  const name = importNoteImage(notebook, bytes, { width: 4, height: 2 });
  const image = `![Ferry](../images/${name})`;
  const sources = [image, "# Ticket market", "---\nloci-kind: headline\nloci-headline-scale: 125\n---\n# Ferry", "# Last crossing\n\n" + image];
  const positions = [[-350, -195], [350, -195], [330, 200], [-350, 200]];
  const items = sources.map((markdown, index) => {
    const [x, y] = positions[index];
    return createMarkdown(notebook, layoutDirectory, { x, y, regionId: null }, markdown);
  });
  let writes = 0;
  function open() {
    return openMap(true, {
      load() {
        const layout = readPrototypeLayout(layoutDirectory);
        return { boardTitles: [], notes: loadMarkdownNotes(notebook, layout, false), threads: [], layout };
      },
      async saveNoteMoves(placements, contacts) {
        writes++;
        savePrototypeNoteMoves(layoutDirectory, placements, contacts);
      },
    });
  }
  const label = (map, index) => map.notes.find(note => note.parent.dataset.note === items[index].id);
  const handle = item => frameControl(item, "se");
  function startResize(map, item, ratio) {
    item.focus();
    const bounds = cardRect(map, item);
    const start = map.project(bounds.x + bounds.width, bounds.y + bounds.height);
    const end = map.project(bounds.x + (1 + ratio) * bounds.width, bounds.y + (1 + ratio) * bounds.height);
    map.send("pointerdown", ...start, { target: handle(item) });
    map.send("pointermove", ...end);
    map.paint();
    return { bounds, end };
  }
  function checkBounds(map, item, original, ratio) {
    const bounds = cardRect(map, item);
    near([bounds.x, bounds.y, bounds.width, bounds.height],
      [original.x, original.y, original.width * ratio, original.height * ratio]);
    near([Number(item.style.scale)], [map.zoom() * ratio]);
  }
  const map = open();
  const photo = label(map, 0);
  assert.equal(map.board.dataset.showFrame, "false");
  photo.focus();
  map.paint();
  assert.equal(map.board.dataset.showFrame, "true");
  const preview = startResize(map, photo, 0.5);
  checkBounds(map, photo, preview.bounds, 1.5);
  assert.equal(handle(photo).attributes["aria-valuenow"], "150");
  assert.equal(writes, 0);
  assert.equal(map.key("Escape", handle(photo)).defaultPrevented, true);
  map.paint();
  checkBounds(map, photo, preview.bounds, 1);
  assert.equal(handle(photo).attributes["aria-valuenow"], "100");
  assert.equal(writes, 0);

  const headline = label(map, 2);
  const abandoned = startResize(map, headline, 1);
  map.send("lostpointercapture", ...abandoned.end);
  map.paint();
  checkBounds(map, headline, abandoned.bounds, 1);
  assert.equal(writes, 0);

  const results = [];
  for (const [index, delta, ratio] of [[0, 0.5, 1.5], [1, -0.8, 0.5], [2, 1, 2]]) {
    const item = label(map, index);
    const { bounds, end } = startResize(map, item, delta);
    checkBounds(map, item, bounds, ratio);
    map.send("pointerup", ...end);
    map.paint();
    await new Promise(setImmediate);
    results.push({ index, bounds, ratio });
  }
  const illustrated = label(map, 3);
  const bounds = cardRect(map, illustrated);
  handle(illustrated).listeners.get("keydown")({ key: "ArrowRight", preventDefault() {} });
  map.paint();
  checkBounds(map, illustrated, bounds, 1.1);
  await new Promise(setImmediate);
  results.push({ index: 3, bounds, ratio: 1.1 });
  assert.equal(writes, 4);
  assert.equal(map.panel.hidden, true);

  const reopened = open();
  const saved = readPrototypeLayout(layoutDirectory).notes;
  for (const { index, bounds, ratio } of results) {
    checkBounds(reopened, label(reopened, index), bounds, ratio);
    near([saved[items[index].id].mapScale], [ratio]);
    assert.equal(readMarkdown(notebook, items[index].id), sources[index]);
  }
  const reopenedPhoto = label(reopened, 0);
  const point = center(reopenedPhoto);
  reopened.send("pointerdown", ...point, { target: reopenedPhoto });
  reopened.send("pointerup", ...shifted(point, -24, -16), { shiftKey: true });
  reopened.paint();
  await new Promise(setImmediate);
  near([readPrototypeLayout(layoutDirectory).notes[items[0].id].mapScale], [1.5]);
});

test("opens a full passage on the board, reflows its width, and keeps its thread and saved presentation", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-passage-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const notebook = join(directory, "notebook");
  const layoutDirectory = join(directory, "layout");
  const body = [
    "The baker counts the empty trays before the van gets in. A coat has been hanging by the door since Monday.",
    "At closing he folds the timetable in half and leaves it under the lamp. He can see the quay from there.",
    "He leaves the lamp on.\nNo one comes back for the coat.",
  ].join("\n\n");
  const markdown = "# Under the lamp\n\n" + body;
  const source = createMarkdown(notebook, layoutDirectory, { x: 175, y: -280, regionId: null }, markdown);
  const target = createMarkdown(notebook, layoutDirectory, { x: -275, y: -280, regionId: null }, "# The empty quay");
  let writes = 0;
  function open() {
    return openMap(true, {
      load() {
        const layout = readPrototypeLayout(layoutDirectory);
        return {
          boardTitles: [], notes: loadMarkdownNotes(notebook, layout, false), layout,
          threads: [{ fromId: source.id, toId: target.id }],
        };
      },
      async saveNoteMoves(placements, contacts) {
        writes++;
        savePrototypeNoteMoves(layoutDirectory, placements, contacts);
      },
    }, { disconnect: async () => [] });
  }
  const card = (map, note) => map.notes.find(label => label.parent.dataset.note === note.id);
  const toggle = label => label.parent.children.find(control => control.className === "map-passage-toggle");
  const grip = label => frameControl(label, "e");
  let map = open();
  let label = card(map, source);
  const excerpt = cardRect(map, label);
  assert.ok(!label.children[2].textContent.includes("No one comes back"));
  assert.equal(toggle(card(map, target)).hidden, true);
  toggle(label).click();
  map.paint();
  await new Promise(setImmediate);
  const full = cardRect(map, label);
  near([full.x, full.y, full.width], [excerpt.x, excerpt.y, 440]);
  assert.equal(label.children[2].textContent, body);
  assert.equal(toggle(label).attributes["aria-pressed"], "true");
  assert.equal(map.panel.hidden, true);
  assert.equal(writes, 1);

  const start = map.project(full.x + full.width, full.y + 36);
  const end = shifted(start, -130 * map.zoom(), 30);
  function resize() {
    label.focus();
    map.send("pointerdown", ...start, { target: grip(label) });
    map.send("pointermove", ...end, { shiftKey: true });
    map.paint();
    const preview = cardRect(map, label);
    near([preview.x, preview.y, preview.width], [full.x, full.y, 310]);
    assert.ok(preview.height > full.height);
    near([Number(label.style.scale)], [map.zoom()]);
    assert.equal(grip(label).attributes["aria-valuenow"], "310");
    const [thread] = splitLinks(map.authoredStrokes().at(-1).path);
    assert.ok(onEdge(thread[0], preview));
    return preview;
  }
  resize();
  map.key("Escape", grip(label));
  map.paint();
  near([cardRect(map, label).width, cardRect(map, label).height], [full.width, full.height]);
  assert.equal(writes, 1);
  const narrow = resize();
  map.send("pointerup", ...end, { shiftKey: true });
  map.paint();
  await new Promise(setImmediate);

  map = open();
  label = card(map, source);
  const restored = cardRect(map, label);
  near([restored.x, restored.y, restored.width, restored.height], [narrow.x, narrow.y, narrow.width, narrow.height]);
  assert.equal(label.children[2].textContent, body);
  toggle(label).click();
  map.paint();
  await new Promise(setImmediate);
  assert.deepEqual(readPrototypeLayout(layoutDirectory).notes[source.id].mapPassage, { width: 310, shown: false });
  map = open();
  label = card(map, source);
  assert.equal(toggle(label).attributes["aria-pressed"], "false");
  toggle(label).click();
  map.paint();
  near([cardRect(map, label).width], [310]);
  assert.equal(readMarkdown(notebook, source.id), markdown);

  const path = splitLinks(map.authoredStrokes().at(-1).path)[0];
  const samples = sampleLink(path);
  const midpoint = map.project(...samples[Math.floor(samples.length / 2)]);
  map.send("pointerdown", ...midpoint);
  map.send("pointerup", ...midpoint);
  map.paint();
  map.selectedThread.children[2].click();
  map.paint();
  const peer = card(map, target);
  near(center(peer), [map.board.clientWidth / 2, map.board.clientHeight / 2]);
  assert.equal(peer.focused, true);
  assert.equal(map.panel.hidden, true);
  assert.equal(map.threadActions.hidden, true);
  await new Promise(setImmediate);
});

test("edits an unfolded passage at its map bounds and keeps the draft open when finishing fails", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-inline-passage-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const notebook = join(directory, "notebook");
  const layoutDirectory = join(directory, "layout");
  const original = "# Market ledger\n\nThere is one unclaimed key.";
  const placement = { x: 365, y: -180, regionId: null, mapPassage: { width: 340, shown: true } };
  const note = createMarkdown(notebook, layoutDirectory, placement, original);
  const open = () => openMap(true, {
    load() {
      const layout = readPrototypeLayout(layoutDirectory);
      return { boardTitles: [], notes: loadMarkdownNotes(notebook, layout, false), layout, threads: [] };
    },
    async saveNoteMoves(placements, contacts) {
      savePrototypeNoteMoves(layoutDirectory, placements, contacts);
    },
  }, {});
  const map = open();
  const card = map.notes[0];
  const bounds = cardRect(map, card);
  const zoom = map.zoom();
  const departure = map.project(0, 0);
  const click = map.project(bounds.x + 42, bounds.y + 62);
  map.send("pointerdown", ...click, { target: card.children[2] });
  map.send("pointerup", ...click);
  map.paint();
  assert.equal(map.panel.hidden, true);
  assert.equal(card.parent.dataset.selected, "");
  const point = map.send("pointerdown", ...click, { target: card.children[2] });
  map.send("pointerup", ...click);
  map.paint();
  assert.equal(map.panel.hidden, false);
  assert.equal(map.panel.dataset.inline, "");
  assert.equal(map.editor.current.id, note.id);
  assert.deepEqual({ ...map.editor.focus.point }, { x: point.clientX, y: point.clientY });
  assert.equal(map.editor.focus.title, false);
  assert.equal(card.parent.dataset.editing, "");
  near(map.project(0, 0), departure);
  near([map.zoom(), parseFloat(map.panel.style.scale), parseFloat(map.panel.style.width)], [zoom, zoom, bounds.width]);
  const anchor = () => [parseFloat(map.panel.style.left), parseFloat(map.panel.style.top)];
  near(anchor(), map.project(bounds.x, bounds.y));

  map.panel.offsetHeight = bounds.height + 90;
  map.panel.resizeObserver();
  map.paint();
  near(Object.values(cardRect(map, card)), [bounds.x, bounds.y, bounds.width, bounds.height + 90]);
  map.send("wheel", ...click, { deltaY: -120, target: map.panel });
  map.paint();
  assert.ok(map.zoom() > zoom);
  near(anchor(), map.project(bounds.x, bounds.y));
  map.send("pointerdown", 120, 140, { button: 1 });
  map.send("pointerup", 155, 175, { button: 1 });
  map.paint();
  near(anchor(), map.project(bounds.x, bounds.y));
  const editedView = map.project(0, 0);

  map.editor.finish = async () => false;
  map.key("Escape", map.panel);
  await new Promise(setImmediate);
  assert.equal(map.panel.hidden, false);
  assert.equal(readMarkdown(notebook, note.id), original);

  const updated = original + "\n\nThe clerk leaves it under the lamp for the morning shift.";
  map.editor.finish = async () => {
    assert.equal(saveMarkdown(notebook, note.id, original, updated).kind, "saved");
    map.editor.update(note.id, updated);
    return true;
  };
  map.send("pointerdown", 100, 100);
  map.send("pointerup", 100, 100);
  await new Promise(setImmediate);
  map.paint();
  assert.equal(map.panel.hidden, true);
  assert.equal(card.parent.dataset.editing, undefined);
  assert.match(card.children[2].textContent, /morning shift/);
  near(map.project(0, 0), editedView);
  assert.equal(readMarkdown(notebook, note.id), updated);
  const reopened = open();
  const savedBounds = cardRect(reopened, reopened.notes[0]);
  near([savedBounds.x, savedBounds.y, savedBounds.width], [bounds.x, bounds.y, bounds.width]);

  const titlePoint = reopened.project(savedBounds.x + 45, savedBounds.y + 26);
  reopened.notes[0].focus();
  reopened.send("pointerdown", ...titlePoint, { target: reopened.notes[0].children[1] });
  reopened.send("pointerup", ...titlePoint);
  reopened.paint();
  assert.equal(reopened.editor.focus.title, true);
});

test("holds Autolayout in place during inline editing and repacks when editing ends", async () => {
  const notes = [
    { id: "passage", markdown: "# Key log\n\nOne key." },
    { id: "scene", markdown: "# Scene\n\n" + "The clerk looks out over the quay. ".repeat(8) },
    { id: "caption", markdown: "# Gate open" },
  ];
  const origin = { x: 200, y: -330 };
  const order = notes.map(note => note.id);
  const layout = {
    islands: {},
    notes: {
      passage: { x: 300, y: -290, regionId: null, mapPassage: { width: 290, shown: true } },
      scene: { x: 520, y: -290, regionId: null, mapScale: 1.6 },
      caption: { x: 300, y: -120, regionId: null },
    },
    boardLayouts: [{
      origin, autolayout: true, order, members: order.map(id => ({ id, x: 0, y: 0 })),
    }],
  };
  const map = openMap(true, {
    load: () => ({ boardTitles: [], notes, threads: [], layout }),
  }, {});
  const [passage, , caption] = map.notes;
  const original = cardRect(map, caption);
  passage.click();
  map.paint();
  const anchor = [map.panel.style.left, map.panel.style.top];
  map.editor.update("passage", notes[0].markdown + "\n\n" + "A passenger comes back for it after closing. ".repeat(24));
  map.paint();
  assert.deepEqual([map.panel.style.left, map.panel.style.top], anchor);
  near(Object.values(cardRect(map, caption)), Object.values(original));
  map.key("Escape", map.panel);
  await new Promise(setImmediate);
  map.paint();
  assert.equal(map.panel.hidden, true);
  assert.ok(cardRect(map, caption).x > original.x);
});

test("snaps a proportional resize to a nearby width or height and shares the snapping controls", async () => {
  const image = dimensions => `![Ferry](../images/00000000-0000-4000-8000-000000000000.${dimensions}.png)`;
  const notes = [
    { id: "photo", markdown: image("256x128") },
    { id: "wide", markdown: image("256x64") },
    { id: "square", markdown: image("184x184") },
    { id: "distant", markdown: image("256x64") },
  ];
  const layout = { islands: {}, notes: {
    photo: { x: -350, y: -210, regionId: null },
    wide: { x: -30, y: -220, regionId: null, mapScale: 1.125 },
    square: { x: -260, y: 10, regionId: null },
    distant: { x: 470, y: 260, regionId: null, mapScale: 285 / 256 },
  } };
  const map = openMap(true, {
    load: () => ({ boardTitles: [], notes, threads: [], layout }),
    async saveNoteMoves(placements) { Object.assign(layout.notes, placements); },
  });
  const photo = map.notes.find(note => note.parent.dataset.note === "photo");
  const handle = frameControl(photo, "se");
  photo.focus();
  map.paint();
  const original = cardRect(map, photo);
  const corner = width => map.project(original.x + width, original.y + width / 2);
  const guides = () => map.strokes.find(stroke => stroke.color === "#e3a389" && Math.abs(stroke.width * map.zoom() - 1.25) < 1e-8);
  const checkPhoto = width => {
    const { x, y, width: actualWidth, height } = cardRect(map, photo);
    near([x, y, actualWidth, height], [original.x, original.y, width, width / 2]);
  };
  const measured = axis => splitLinks(guides().path)
    .map(([[, x, y], [, endX, endY]]) => axis === "x" ? endX - x : endY - y)
    .filter(length => length > 12);

  map.send("pointerdown", ...corner(256), { target: handle });
  map.send("pointermove", ...corner(285));
  map.paint();
  checkPhoto(288);
  near(measured("x"), [288, 288]);
  const cornerPastEntry = travel => corner(288 + travel / (map.zoom() * Math.hypot(1, 0.5)));
  map.send("pointermove", ...cornerPastEntry(7));
  map.paint();
  checkPhoto(288);
  map.send("pointermove", ...cornerPastEntry(11));
  map.paint();
  assert.equal(guides(), undefined);

  map.send("pointermove", ...corner(285));
  map.key("Shift", handle, { shiftKey: true });
  map.paint();
  checkPhoto(285);
  assert.equal(guides(), undefined);
  map.releaseKey("Shift");
  map.paint();
  checkPhoto(288);

  map.key("G", handle, { ctrlKey: true, shiftKey: true });
  map.releaseKey("Shift");
  map.send("pointermove", ...corner(364));
  map.paint();
  checkPhoto(364);
  assert.equal(guides(), undefined);
  map.key("G", handle, { ctrlKey: true, shiftKey: true });
  map.releaseKey("Shift");
  map.paint();
  checkPhoto(368);
  near(measured("y"), [184, 184]);
  map.send("pointerup", ...corner(364));
  map.paint();
  await new Promise(setImmediate);
  checkPhoto(368);
  near([layout.notes.photo.mapScale], [368 / 256]);
  assert.equal(guides(), undefined);
});

test("a click selects an item at overview zoom, a second click opens it and Escape or the ground clears it", () => {
  const map = openMap(true);
  map.overview.click();
  map.paint();
  const [note, other] = map.notes;
  function click(label) {
    map.send("pointerdown", ...center(label), { target: label });
    map.send("pointerup", ...center(label), { target: label });
    map.paint();
  }
  click(note);
  assert.equal(map.panel.hidden, true);
  assert.equal(note.parent.dataset.selected, "");
  assert.equal(note.focused, true);
  assert.equal(map.board.dataset.showFrame, "true");
  click(other);
  assert.equal(note.parent.dataset.selected, undefined);
  assert.equal(other.parent.dataset.selected, "");
  map.key("Escape", other);
  map.paint();
  assert.equal(other.parent.dataset.selected, undefined);
  assert.ok(!map.settings.open);
  click(note);
  map.send("pointerdown", ...map.project(0, 0));
  map.send("pointerup", ...map.project(0, 0));
  map.paint();
  assert.equal(note.parent.dataset.selected, undefined);
  click(note);
  map.send("pointerdown", ...center(note), { target: note });
  map.send("pointerup", ...center(note), { target: note });
  map.finish();
  assert.equal(map.panel.hidden, false);
  assert.equal(map.title.textContent, note.title);
});

test("frame corners scale from the opposite corner and sides set a width that rewraps text and crops photos", async () => {
  const notes = [
    { id: "photo", markdown: "![Ferry](../images/00000000-0000-4000-8000-000000000000.256x128.png)" },
    { id: "line", markdown: "The baker keeps the order book beside the spare lantern" },
  ];
  const layout = { islands: {}, notes: {
    photo: { x: -350, y: -210, regionId: null },
    line: { x: 300, y: 200, regionId: null },
  } };
  const open = () => openMap(true, {
    load: () => ({ boardTitles: [], notes, threads: [], layout }),
    async saveNoteMoves(placements) { Object.assign(layout.notes, placements); },
  });
  const item = (map, id) => map.notes.find(label => label.parent.dataset.note === id);
  const edges = rect => [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height];
  function drag(map, label, handle, from, to) {
    label.focus();
    map.send("pointerdown", ...map.project(...from), { target: frameControl(label, handle) });
    map.send("pointermove", ...map.project(...to), { shiftKey: true });
    map.paint();
    return to;
  }
  async function release(map, to) {
    map.send("pointerup", ...map.project(...to), { shiftKey: true });
    map.paint();
    await new Promise(setImmediate);
  }

  let map = open();
  const photo = item(map, "photo");
  const original = cardRect(map, photo);
  const { x, y, width, height } = original;
  await release(map, drag(map, photo, "nw", [x, y], [x - width / 2, y - height / 2]));
  near(edges(cardRect(map, photo)), [x - width / 2, y - height / 2, x + width, y + height]);
  near([layout.notes.photo.mapScale], [1.5]);

  const scaled = cardRect(map, photo);
  const middle = scaled.y + scaled.height / 2;
  await release(map, drag(map, photo, "w", [scaled.x, middle], [scaled.x + 90, middle]));
  near(edges(cardRect(map, photo)), [scaled.x + 90, scaled.y, scaled.x + scaled.width, scaled.y + scaled.height]);
  assert.equal(photo.dataset.fixedWidth, "");
  near([layout.notes.photo.mapWidth], [196]);

  const line = item(map, "line");
  const wide = cardRect(map, line);
  const grip = [wide.x + wide.width, wide.y + wide.height / 2];
  const end = [wide.x + 140, grip[1]];
  drag(map, line, "e", grip, end);
  const narrow = cardRect(map, line);
  near([narrow.x, narrow.y, narrow.width], [wide.x, wide.y, 140]);
  assert.ok(narrow.height > wide.height);
  assert.equal(line.children[2].textContent, notes[1].markdown);
  assert.equal(frameControl(line, "e").attributes["aria-valuenow"], "140");
  map.key("Escape", frameControl(line, "e"));
  map.paint();
  near(edges(cardRect(map, line)), edges(wide));
  assert.equal(layout.notes.line.mapWidth, undefined);
  await release(map, drag(map, line, "e", grip, end));
  assert.equal(layout.notes.line.mapWidth, 140);

  map = open();
  near(edges(cardRect(map, item(map, "line"))), edges(narrow));
  near([cardRect(map, item(map, "photo")).width], [294]);
});

test("drags a thread from the frame's dot at overview zoom and abandons it over open ground", async () => {
  const notes = [{ id: "market", markdown: "# Ticket market" }, { id: "quay", markdown: "# The empty quay" }];
  const layout = { islands: {}, notes: {
    market: { x: -300, y: -200, regionId: null },
    quay: { x: 300, y: -200, regionId: null },
  } };
  const connected = [];
  const map = openMap(true, { load: () => ({ boardTitles: [], notes, threads: [], layout }) }, {
    connect: async (fromId, toId) => {
      connected.push([fromId, toId]);
      return [{ fromId, toId }];
    },
  });
  map.overview.click();
  map.paint();
  const [market, quay] = ["market", "quay"].map(id => map.notes.find(label => label.parent.dataset.note === id));
  market.focus();
  map.paint();
  const rect = cardRect(map, market);
  const dot = map.project(rect.x + rect.width / 2, rect.y + rect.height);
  const ground = map.project(0, 300);
  map.send("pointerdown", ...dot, { target: frameControl(market) });
  map.send("pointermove", ...ground);
  map.paint();
  assert.equal(map.threadControls.hidden, false);
  assert.ok(map.strokes.some(stroke => stroke.dash.length));
  map.send("pointerup", ...ground);
  map.paint();
  assert.equal(map.threadControls.hidden, true);
  assert.deepEqual(connected, []);

  map.send("pointerdown", ...dot, { target: frameControl(market) });
  map.send("pointermove", ...center(quay), { target: quay });
  map.paint();
  assert.equal(quay.classList.contains("is-thread-target"), true);
  map.send("pointerup", ...center(quay), { target: quay });
  await new Promise(setImmediate);
  map.finish();
  assert.deepEqual(connected, [["market", "quay"]]);
  assert.equal(map.threadControls.hidden, true);
  assert.equal(map.authoredStrokes().length > 0, true);
});

test("sets short untitled notes as lines and colors board labels from the board hue", () => {
  const headline = (title, scale) => `---
loci-kind: headline
loci-headline-scale: ${scale}
---
# ${title}`;
  const notes = [
    { id: "label", markdown: headline("Ferry markets", 200) },
    { id: "section", markdown: headline("Ticket booths", 100) },
    { id: "line", markdown: "The baker keeps the order book" },
    { id: "titled", markdown: "# Ferry\n\nThe baker keeps the order book" },
    { id: "long", markdown: "A long passage about the river. ".repeat(8) },
  ];
  const layout = { islands: {}, notes: {
    label: { x: 420, y: -320, regionId: null },
    section: { x: 420, y: -250, regionId: null },
    line: { x: 420, y: -190, regionId: null },
    titled: { x: -520, y: 360, regionId: null },
    long: { x: -520, y: 520, regionId: null },
  } };
  const map = openMap(true, { load: () => ({ boardTitles: [], notes, threads: [], layout }) });
  const label = id => map.notes.find(note => note.parent.dataset.note === id);
  assert.equal(label("line").dataset.kind, "line");
  assert.equal(label("titled").dataset.kind, "text");
  assert.equal(label("long").dataset.kind, "text");
  assert.equal(label("line").children[2].textContent, "The baker keeps the order book");
  const context = {};
  runInNewContext(readFileSync(join(__dirname, "..", "dist", "map-colors.js"), "utf8"), context);
  const expected = runInNewContext(`automaticBoardColors("label", "#353c43")`, context);
  assert.ok(map.fills.some(fill => fill.color === expected.fill));
  assert.equal(label("label").parent.dataset.labelRank, "board");
  assert.equal(label("section").parent.dataset.labelRank, "section");
  assert.equal(label("label").parent.style["--board-ink"], expected.ink);
  assert.equal(label("section").parent.style["--section-ink"], expected.sectionInk);
});

test("right-click writes lines onto the nearest board and names a new board from its first line", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-quick-lines-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const notebook = join(directory, "notebook");
  const first = createMarkdown(notebook, layoutDirectory, { x: 420, y: -300, regionId: null }, "Ferry timetable\n");
  const second = createMarkdown(notebook, layoutDirectory, { x: 420, y: -255, regionId: null }, "Market opens at six\n");
  const map = openMap(true, {
    load() {
      const layout = readPrototypeLayout(layoutDirectory);
      return { boardTitles: [], notes: loadMarkdownNotes(notebook, layout, false), layout, threads: [] };
    },
    async saveNoteMoves(placements, contacts) {
      savePrototypeNoteMoves(layoutDirectory, placements, contacts);
    },
  }, {
    create: async (placement, markdown) => createMarkdown(notebook, layoutDirectory, placement, markdown),
    save: async (id, base, markdown) => saveMarkdown(notebook, id, base, markdown),
  });
  const quick = map.board.children.find(child => child.id === "quick-line");
  const card = id => map.notes.find(label => label.parent.dataset.note === id);
  const type = (key, extra = {}) => quick.listeners.get("keydown")({
    key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, isComposing: false,
    preventDefault() {}, stopPropagation() {}, ...extra,
  });
  const settle = async () => {
    await new Promise(setImmediate);
    await new Promise(setImmediate);
    map.finish();
  };
  const newIds = () => loadMarkdownNotes(notebook, readPrototypeLayout(layoutDirectory), false)
    .map(note => note.id).filter(id => id !== first.id && id !== second.id);

  // A right-click a little below a line on the board lands directly under it, left-aligned.
  const above = cardRect(map, card(second.id));
  map.send("contextmenu", ...map.project(above.x + 40, above.y + above.height + 30));
  assert.equal(quick.hidden, false);
  quick.value = "Ticket booth paint is peeling";
  type("Enter");
  assert.equal(quick.hidden, false);
  assert.equal(quick.value, "");
  type("Escape");
  assert.equal(quick.hidden, true);
  await settle();
  const [added] = newIds();
  assert.equal(readMarkdown(notebook, added), "Ticket booth paint is peeling\n");
  const placed = cardRect(map, card(added));
  assert.equal(card(added).dataset.kind, "line");
  assert.ok(Math.abs(placed.x - above.x) < 1e-6, `Expected ${placed.x} to align with ${above.x}`);
  assert.ok(Math.abs(placed.y - (above.y + above.height + 10)) < 1e-6);
  assert.equal(readPrototypeLayout(layoutDirectory).notes[added].inLimbo, undefined);

  // On empty ground a short first line followed by more lines becomes the new board's label.
  map.send("contextmenu", ...map.project(-380, 300));
  quick.value = "Harbour office";
  type("Enter");
  quick.value = "Night shift rota";
  type("3", { ctrlKey: true });
  type("Escape");
  await settle();
  const [label, line] = newIds().filter(id => id !== added)
    .sort((a, b) => readPrototypeLayout(layoutDirectory).notes[a].y - readPrototypeLayout(layoutDirectory).notes[b].y);
  assert.equal(readMarkdown(notebook, label), "---\nloci-kind: headline\nloci-headline-scale: 175\n---\n# Harbour office\n");
  assert.equal(readMarkdown(notebook, line), "Night shift rota\n");
  assert.equal(card(label).dataset.kind, "headline");
  assert.equal(card(label).parent.dataset.labelRank, "board");
  const labelRect = cardRect(map, card(label));
  const lineRect = cardRect(map, card(line));
  assert.ok(Math.abs(lineRect.x - labelRect.x) < 1e-6);
  assert.ok(Math.abs(lineRect.y - (labelRect.y + labelRect.height + 10)) < 1e-6);

  // Right-clicking an existing line edits it in place; Ctrl+2 turns it into a section headline.
  map.send("contextmenu", ...center(card(line)), { target: card(line) });
  assert.equal(quick.value, "Night shift rota");
  type("2", { ctrlKey: true });
  type("Escape");
  await settle();
  assert.equal(readMarkdown(notebook, line), "---\nloci-kind: headline\n---\n# Night shift rota\n");
  assert.equal(card(line).dataset.kind, "headline");
});

test("Ctrl+Enter saves a line and starts the next one under it", async () => {
  const placements = [];
  const notes = { create: (placement, markdown) => {
    placements.push(placement);
    return { id: `line-${placements.length}`, markdown };
  } };
  const map = openMap(true, { load: () => ({}) }, notes);
  map.send("dblclick", ...map.project(...map.islandPoint(1, 172, 161)));
  map.newNote.click();
  await map.editor.write("Breakwater");
  map.finish();
  const first = map.notes.find(note => note.parent.dataset.note === "line-1");
  assert.equal(first.dataset.kind, "line");
  await map.panel.listeners.get("loci-next-line")();
  await new Promise(setImmediate);
  assert.equal(map.panel.hidden, false);
  assert.equal(map.editor.current.markdown, "");
  await map.editor.write("Second line");
  map.finish();
  const second = map.notes.find(note => note.parent.dataset.note === "line-2");
  assert.equal(placements[1].regionId, "1");
  const above = cardRect(map, first);
  const below = cardRect(map, second);
  assert.ok(Math.abs(below.x - above.x) < 1e-6, `Expected ${below.x} to align with ${above.x}`);
  assert.ok(Math.abs(below.y - (above.y + above.height + 10)) < 1e-6);
});

test("offers New note over a board and only publishes the note once it has text", async () => {
  const placements = [];
  const notes = { create: (placement, markdown) => {
    placements.push(placement);
    return { id: "new-note", markdown };
  } };
  const map = openMap(false, { load: () => ({}) }, notes);
  const workingScale = map.zoom();
  const point = map.project(...map.islandPoint(1, 172, 161));
  map.send("pointermove", ...point);
  map.paint();
  assert.equal(map.strokes.find(stroke => stroke.color === "#e3a389").path[0][1], map.islandOrigin(1)[0]);
  map.send("pointerleave", 0, 0);
  map.paint();
  assert.ok(!map.strokes.some(stroke => stroke.color === "#e3a389"));

  assert.equal(map.send("dblclick", ...point, { hitTarget: map.notes[5] }).prevented, undefined);
  assert.equal(map.send("dblclick", ...point).prevented, true);
  assert.equal(map.actions.hidden, false);
  assert.equal(map.captureInput.focused, true);
  assert.equal(map.panel.hidden, true);
  map.key("Escape");
  assert.equal(map.actions.hidden, true);
  map.send("dblclick", ...point);
  map.newNote.click();
  assert.equal(map.actions.hidden, true);
  assert.equal(map.editor.current.markdown, "");
  assert.equal(map.panel.hidden, false);
  assert.equal(placements.length, 0);
  await map.editor.write("# Breakwater");
  assert.equal(map.editor.current.id, "new-note");
  map.finish();
  assert.equal(placements.length, 1);
  assert.equal(placements[0].regionId, "1");
  near([placements[0].x, placements[0].y], [172, 161]);
  near(center(map.notes.at(-1)), point);
  assert.equal(map.zoom(), workingScale);

  let finishSave;
  map.editor.finish = () => new Promise(resolve => { finishSave = resolve; });
  map.send("pointerdown", 25, 25);
  map.send("pointerup", 25, 25);
  assert.equal(map.panel.hidden, false);
  finishSave(false);
  await Promise.resolve();
  assert.equal(map.editor.current.id, "new-note");
  map.key("Escape");
  finishSave(true);
  await Promise.resolve();
  map.finish();
  assert.equal(map.panel.hidden, true);
});

test("the radial menu places a title-only headline and image notes without changing ordinary notes", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-capture-kinds-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const notebook = join(directory, "notebook");
  const draft = createMarkdown(notebook, layoutDirectory, { x: 0, y: 0, regionId: null, inLimbo: true }, "# Ordinary title");
  const open = () => openMap(true, {
    load() {
      const layout = readPrototypeLayout(layoutDirectory);
      return { boardTitles: [], notes: loadMarkdownNotes(notebook, layout, false), layout, threads: [] };
    },
  }, {
    create: async (position, markdown) => createMarkdown(notebook, layoutDirectory, position, markdown),
    importImage: async (bytes, size) => importNoteImage(notebook, bytes, size),
    readImage: async name => readNoteImage(notebook, name),
  });
  const headingMarkdown = "---\nloci-kind: headline\n---\n# Last crossing";
  let map = open();
  assert.equal(map.notes.find(label => label.parent.dataset.note === draft.id).dataset.kind, "text");
  const titlePoint = map.project(280, -155);
  map.send("dblclick", ...titlePoint);
  map.newHeadline.click();
  assert.equal(map.editor.capture.kind, "headline");
  assert.equal(map.editor.current.markdown, "");
  await map.editor.write(headingMarkdown);
  map.finish();
  const id = map.editor.current.id;
  assert.equal(readMarkdown(notebook, id), headingMarkdown);
  assert.equal(map.notes.find(label => label.parent.dataset.note === id).dataset.kind, "headline");
  map.key("Escape");
  await Promise.resolve();
  map.finish();
  near(center(map.notes.find(label => label.parent.dataset.note === id)), titlePoint);

  const photoPoint = map.project(334, 78);
  map.send("dblclick", ...photoPoint);
  map.newImage.click();
  assert.equal(map.mapImageInput.pickerOpened, true);
  assert.equal(map.actions.hidden, true);
  assert.equal(map.panel.hidden, true);
  map.mapImageInput.files = [new File([sampleImage], "Gangway.png", { type: "image/png" })];
  map.mapImageInput.listeners.get("change")();
  await new Promise(setImmediate);
  map.finish();
  near(center(map.notes.find(label => label.dataset.kind === "photo")), photoPoint);

  map = open();
  const headline = map.notes.find(label => label.parent.dataset.note === id);
  const transfer = { types: ["Files"], files: [new File([sampleImage], "Quay.png", { type: "image/png" })] };
  map.send("dragover", ...center(headline), { target: headline, dataTransfer: transfer });
  assert.equal(transfer.dropEffect, "none");
  assert.equal(map.imageDropGhost.hidden, true);
  map.overview.click();
  map.finish();
  assert.equal(map.board.dataset.showMapDetail, "false");
  assert.equal(readMarkdown(notebook, id), headingMarkdown);
  const styled = headingMarkdown.replace("---\n# Last crossing",
    "loci-headline-scale: 250\nloci-headline-color: steel\nloci-headline-overview: false\n---\n# Last crossing");
  assert.equal(saveMarkdown(notebook, id, headingMarkdown, styled).kind, "saved");
  const reopenedStyle = open().notes.find(label => label.parent.dataset.note === id);
  assert.equal(reopenedStyle.dataset.headlineColor, "steel");
  assert.equal(reopenedStyle.style["--headline-scale"], "2.5");
  near([parseFloat(reopenedStyle.style.height)], [38 * 2.5]);
  near(center(reopenedStyle), titlePoint);
});

test("typing in the radial menu opens a note with the first committed text", async () => {
  const saves = [];
  const map = openMap(true, { load: () => ({}) }, {
    create(placement, markdown) {
      saves.push({ placement, markdown });
      return { id: `keyboard-note-${saves.length}`, markdown };
    },
  });
  const point = map.project(0, 0);
  map.send("dblclick", ...point);
  assert.equal(map.captureInput.focused, true);
  map.captureInput.value = "k";
  map.captureInput.listeners.get("input")({ isComposing: true });
  assert.equal(map.actions.hidden, false);
  assert.equal(map.panel.hidden, true);
  map.captureInput.value = "か";
  map.captureInput.listeners.get("compositionend")({});
  await Promise.resolve();
  assert.equal(map.actions.hidden, true);
  assert.equal(map.panel.hidden, false);
  assert.equal(map.editor.current.markdown, "か");
  await map.editor.write();
  map.finish();
  assert.equal(saves[0].markdown, "か");
  assert.equal(saves[0].placement.inLimbo, true);
  assert.equal(map.notes.at(-1).title, "か");

  map.key("Escape");
  await Promise.resolve();
  map.finish();
  map.send("dblclick", ...map.project(...map.islandPoint(1, 168, 160)));
  map.captureInput.value = "R";
  map.captureInput.listeners.get("input")({ isComposing: false });
  assert.equal(map.actions.hidden, true);
  assert.equal(map.editor.current.markdown, "R");
  await map.editor.write();
  map.finish();
  assert.equal(saves[1].markdown, "R");
  assert.equal(saves[1].placement.regionId, "1");
});

test("Limbo stays at the center and grows only when a capture has been saved", async () => {
  const placements = [];
  const notes = { create: (placement, markdown) => {
    placements.push(placement);
    return { id: String(placements.length), markdown };
  } };
  const map = openMap(false, { load: () => ({}) }, notes);
  near(map.project(0, 0), [480, 320]);
  const initial = map.limbo();
  const initialBoard = map.islandOrigin(0);
  const emptyGround = map.project(0, 0);
  map.send("dblclick", ...emptyGround);
  map.newNote.click();
  map.finish();
  map.send("pointerdown", 20, 20);
  map.send("pointerup", 20, 20);
  await Promise.resolve();
  map.finish();
  assert.equal(map.panel.hidden, true);
  assert.equal(map.notes.length, 60);
  assert.equal(placements.length, 0);
  assert.deepEqual(map.limbo(), initial);

  for (let index = 0; index < 4; index++) {
    map.send("dblclick", ...emptyGround);
    map.newNote.click();
    await map.editor.write(`Note ${index + 1}`);
    assert.equal(map.editor.current.id, String(index + 1));
    map.finish();
    map.key("Escape");
    await Promise.resolve();
    map.finish();
  }
  near([placements[0].x, placements[0].y], [0, 0]);
  assert.ok(placements.every(placement => placement.inLimbo && placement.regionId === null));
  assert.equal(new Set(placements.map(placement => `${placement.x},${placement.y}`)).size, placements.length);
  const [shape, x, y, radius] = map.limbo();
  assert.deepEqual([shape, x, y], ["circle", 0, 0]);
  assert.ok(radius > initial[3]);
  const board = map.islandOrigin(0);
  assert.ok(board[0] < initialBoard[0]);
  assert.ok(-board[0] - 520 >= radius);
  map.overview.click();
  map.finish();
  map.limboZoom.click();
  map.finish();
  near(map.project(0, 0), [480, 320]);
});

test("eases around the wheel anchor and reverses from the current frame", () => {
  const map = openMap();
  const [anchor, adjacent] = map.notes;
  const [x, y] = center(anchor);
  const before = center(adjacent);
  assert.equal(map.send("wheel", x, y, { deltaY: 120, deltaMode: 0 }).prevented, true);
  map.paint();
  near(center(adjacent), before);
  map.paint(64);
  const midway = center(adjacent);
  const midwayScale = map.zoom();
  near(center(anchor), [x, y]);
  assert.ok(midway[0] < before[0]);

  map.send("wheel", x, y, { deltaY: -1, deltaMode: 0 });
  map.paint();
  near(center(adjacent), midway);
  map.finish();
  near(center(anchor), [x, y]);
  near([map.zoom()], [midwayScale * Math.exp(0.0015)]);
  assert.ok(center(adjacent)[0] > midway[0] && center(adjacent)[0] < before[0]);
});

test("accumulates small wheel inputs in the same frame", () => {
  const map = openMap();
  const pointer = [30, 30];
  const world = map.unproject(...pointer);
  const before = map.zoom();
  map.send("wheel", ...pointer, { deltaY: 25, deltaMode: 0 });
  map.send("wheel", ...pointer, { deltaY: 2, deltaMode: 1 });
  map.send("wheel", ...pointer, { deltaY: 12, deltaMode: 0 });
  map.finish();
  near([map.zoom()], [before * Math.exp(-69 * 0.0015)]);
  near(map.project(...world), pointer);
});

test("shows the current zoom and highlights a matching preset", () => {
  const map = openMap(true);
  const assertScale = () => assert.equal(map.zoomLevel.textContent, `${Math.round(map.zoom() * 100)}%`);
  assertScale();
  assert.equal(map.limboZoom.attributes["aria-current"], "true");
  assert.equal(map.overview.attributes["aria-current"], "false");

  map.send("wheel", 480, 320, { deltaY: -120, deltaMode: 0 });
  map.paint();
  assertScale();
  assert.equal(map.limboZoom.attributes["aria-current"], "false");
  assert.equal(map.overview.attributes["aria-current"], "false");

  map.overview.click();
  map.paint();
  assertScale();
  assert.equal(map.overview.attributes["aria-current"], "true");
  assert.equal(map.limboZoom.attributes["aria-current"], "false");
});

test("zooms granularly through both landmarks over empty ground", () => {
  const map = openMap(true);
  const boardScale = map.zoom();
  map.overview.click();
  map.paint();
  assert.equal(map.board.dataset.showMapDetail, "false");
  const initial = map.zoom();
  const pointer = [480, 20];
  const world = map.unproject(...pointer);
  for (let step = 1; step <= 10; step++) {
    map.send("wheel", ...pointer, { deltaY: -120, deltaMode: 0 });
    map.paint();
    near([map.zoom()], [initial * Math.exp(step * 0.18)]);
    near(map.project(...world), pointer);
  }
  assert.ok(map.zoom() > 1.8 && map.zoom() > boardScale);
  assert.equal(map.panel.hidden, true);
});

test("keeps each readable map text visible across zoom and replaces smaller text with lines", () => {
  const note = "# Lamp register\n\nThe clerk keeps a list of who comes back for a key.";
  const headline = "---\nloci-kind: headline\n---\n# Night crossing";
  const largeHeadline = headline.replace("kind: headline\n", "kind: headline\nloci-headline-scale: 250\n");
  const fixtures = [
    ["excerpt", note, -350, -140, {}],
    ["large", note, -90, -180, { mapScale: 1.7 }],
    ["passage", note, 250, -155, { mapPassage: { width: 300, shown: true }, mapTextStyle: { font: "georgia", size: 19 } }],
    ["headline", headline, -215, 140, {}],
    ["large-headline", largeHeadline, 120, 110, {}],
    ["overview-off", largeHeadline.replace("\n---\n", "\nloci-headline-overview: false\n---\n"), 235, 250, {}],
  ];
  const map = openMap(true, {
    load: () => ({
      boardTitles: [],
      notes: fixtures.map(([id, markdown]) => ({ id, markdown })),
      threads: [],
      layout: {
        islands: {},
        notes: Object.fromEntries(fixtures.map(([id, , x, y, style]) => [id, { x, y, regionId: null, ...style }])),
      },
    }),
  });
  const card = id => map.notes.find(label => label.parent.dataset.note === id);
  const state = id => card(id).children.slice(1, 3).map(text =>
    text.hidden ? "empty" : text.dataset.skeleton === undefined ? "text" : "skeleton");
  const zoomTo = scale => {
    const deltaY = -Math.log(scale / map.zoom()) / 0.0015;
    map.send("wheel", 480, 320, { deltaY });
    map.paint();
    near([map.zoom()], [scale]);
  };

  zoomTo(0.68);
  assert.deepEqual(state("excerpt"), ["text", "skeleton"]);
  assert.deepEqual(state("passage"), ["text", "text"]);
  assert.deepEqual(state("overview-off"), ["text", "empty"]);
  const passageBounds = cardRect(map, card("passage"));

  zoomTo(0.52);
  assert.deepEqual(state("excerpt"), ["skeleton", "skeleton"]);
  assert.deepEqual(state("large"), ["text", "text"]);
  assert.deepEqual(state("passage"), ["skeleton", "skeleton"]);
  assert.deepEqual(state("headline"), ["text", "empty"]);
  assert.deepEqual(state("large-headline"), ["text", "empty"]);
  assert.deepEqual(state("overview-off"), ["skeleton", "empty"]);
  const zoomedBounds = cardRect(map, card("passage"));
  near(Object.values(zoomedBounds), Object.values(passageBounds));

  zoomTo(0.15);
  assert.deepEqual(state("large"), ["skeleton", "skeleton"]);
  assert.deepEqual(state("large-headline"), ["skeleton", "empty"]);
  zoomTo(0.75);
  assert.deepEqual(state("excerpt"), ["text", "text"]);
  assert.deepEqual(state("passage"), ["text", "text"]);
});

test("can make a passage legible at the same zoom by saving its text style", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-passage-type-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const notebook = join(directory, "notebook");
  const layoutDirectory = join(directory, "layout");
  const markdown = "# Key log\n\nThere is one unclaimed key at the market.";
  const note = createMarkdown(notebook, layoutDirectory, {
    x: 365, y: -180, regionId: null, mapPassage: { width: 340, shown: true },
  }, markdown);
  const open = () => openMap(true, {
    load() {
      const layout = readPrototypeLayout(layoutDirectory);
      return { boardTitles: [], notes: loadMarkdownNotes(notebook, layout, false), layout, threads: [] };
    },
    async saveNoteMoves(placements, contacts) { savePrototypeNoteMoves(layoutDirectory, placements, contacts); },
  }, {});
  const map = open();
  map.send("wheel", 480, 320, { deltaY: -Math.log(0.43 / map.zoom()) / 0.0015 });
  map.paint();
  const card = map.notes[0];
  const before = cardRect(map, card);
  assert.equal(card.children[2].dataset.skeleton, "");
  card.click();
  map.paint();
  assert.equal(map.noteTypography.hidden, false);
  assert.equal(map.noteFont.value, "open-sans");
  assert.equal(map.noteTextSize.value, "19");
  map.noteFont.value = "georgia";
  map.noteTextSize.valueAsNumber = 28;
  map.noteTextSize.listeners.get("change")();
  map.paint();
  assert.equal(map.panel.dataset.textFont, "georgia");
  assert.equal(card.dataset.textFont, "georgia");
  assert.equal(card.children[2].dataset.skeleton, undefined);
  assert.equal(map.zoom().toFixed(2), "0.43");
  await new Promise(setImmediate);
  map.key("Escape", map.panel);
  await new Promise(setImmediate);
  map.paint();
  near([cardRect(map, card).x, cardRect(map, card).y, cardRect(map, card).width], [before.x, before.y, before.width]);
  assert.deepEqual(readPrototypeLayout(layoutDirectory).notes[note.id].mapTextStyle, { font: "georgia", size: 28 });
  assert.equal(open().notes[0].dataset.textFont, "georgia");
  assert.equal(readMarkdown(notebook, note.id), markdown);
});

test("claims the interior of a staggered board and leaves open ground between boards", () => {
  const { boardAt } = openMap(true).model;
  const note = (x, y = 0) => ({ position: { x, y }, face: { width: 160, height: 180 } });
  const a = note(500), b = note(900), c = note(1270), d = note(1670);
  const first = { notes: [a, b] };
  const second = { notes: [c, d] };
  const clusters = [first, second];
  assert.equal(boardAt(clusters, { x: 700, y: -116 }, 124), first);
  assert.equal(boardAt(clusters, { x: 700, y: 116 }, 124), first);
  assert.equal(boardAt(clusters, { x: 1085, y: 0 }, 124), undefined);
  assert.equal(boardAt(clusters, { x: 1470, y: 116 }, 124), second);

  const staggered = { notes: [note(500, -245), note(870, 150), note(500, 220)] };
  assert.equal(boardAt([staggered], { x: 650, y: 25 }, 124), staggered);
  assert.equal(boardAt([staggered], { x: 870, y: -245 }, 124), undefined);

  const left = { notes: [note(500)] };
  const right = { notes: [note(720)] };
  assert.equal(boardAt([left, right], { x: 500, y: -141 }, 124), left);
  assert.equal(boardAt([left, right], { x: 610, y: 0 }, 124), undefined);
  assert.equal(boardAt([left, right], { x: 650, y: 0 }, 124), right);
});

test("keeps island captions above the note silhouettes through overview zoom", () => {
  const map = openMap(true);
  const caption = map.islandLabels[0];
  const note = map.notes[0];
  const position = label => label.style.translate.split(" ").map(value => parseFloat(value));
  const boardOrigin = map.islandOrigin(0);
  const origin = map.project(...boardOrigin);
  near(position(caption), shifted(origin, 14, 9));
  assert.ok(Number(caption.style.zIndex) > Number(note.parent.style.zIndex));

  map.overview.click();
  map.paint();
  for (const travel of [218, 900]) {
    map.send("wheel", ...map.project(...boardOrigin), { deltaY: travel, deltaMode: 0 });
    map.paint();
    const topLeft = map.project(...boardOrigin);
    near(position(caption), shifted(topLeft, 0, -4));
    near([parseFloat(caption.style.maxWidth)], [520 * map.zoom()]);
    assert.ok(position(caption)[1] < position(note.parent)[1]);
    assert.ok(Number(caption.style.zIndex) > Number(note.parent.style.zIndex));
  }
});

test("centers an aimed-at island only near Board scale", () => {
  const map = openMap();
  const working = map.zoom();
  map.send("wheel", 480, 20, { deltaY: 168, deltaMode: 0 });
  map.finish();
  const islandPoint = map.islandPoint(1, 178, 172);
  const pointer = map.project(...islandPoint);
  map.send("wheel", ...pointer, { deltaY: -16, deltaMode: 0 });
  map.finish();
  near(map.project(...islandPoint), pointer);
  assert.ok(map.zoom() < working / 1.12);

  const islandCenter = map.islandPoint(1, 260, 172);
  const before = map.project(...islandCenter);
  map.send("wheel", ...pointer, { deltaY: -120, deltaMode: 0 });
  map.paint();
  near(map.project(...islandCenter), before);
  map.paint(110);
  assert.ok(map.project(...islandCenter)[0] > 480 && map.project(...islandCenter)[0] < before[0]);
  map.paint(110);
  near(map.project(...islandCenter), [480, 320]);
  near([map.zoom()], [working]);
});

test("continues past an island snap with deliberate wheel input", () => {
  const map = openMap(true);
  const working = map.zoom();
  map.send("wheel", 480, 20, { deltaY: 145, deltaMode: 0 });
  map.paint();
  map.send("wheel", ...map.project(...map.islandPoint(1, 190, 180)), { deltaY: -120, deltaMode: 0 });
  map.paint();
  near([map.zoom()], [working]);

  map.send("wheel", 480, 320, { deltaY: -30, deltaMode: 0 });
  near([map.zoom()], [working]);
  map.send("wheel", 480, 320, { deltaY: -65, deltaMode: 0 });
  map.paint();
  near([map.zoom()], [working * Math.exp(23 * 0.0015)]);
});

test("a fast zoom past Board scale stays pointer-centered over an island", () => {
  const map = openMap(true);
  map.send("wheel", 480, 20, { deltaY: 145, deltaMode: 0 });
  map.paint();
  const before = map.zoom();
  const world = map.islandPoint(1, 178, 172);
  const pointer = map.project(...world);
  map.send("wheel", ...pointer, { deltaY: -400, deltaMode: 0 });
  map.paint();
  near(map.project(...world), pointer);
  near([map.zoom()], [before * Math.exp(0.6)]);
});

test("opens an aimed-at note near its landmark and restores the previous granular view", () => {
  const map = openMap();
  const [note, neighbor] = map.notes;
  const [x, y] = center(note);
  map.send("wheel", x, y, { deltaY: -360, deltaMode: 0, target: note });
  map.finish();
  assert.equal(map.panel.hidden, true);
  near(center(note), [x, y]);
  const neighborBefore = center(neighbor);
  const zoomBefore = map.zoom();
  map.send("wheel", x, y, { deltaY: -120, deltaMode: 0, target: note });
  map.paint();
  assert.equal(map.panel.hidden, true);
  map.paint(220);
  near(center(note), [480, 320]);
  assert.equal(map.panel.hidden, false);
  assert.equal(map.title.textContent, "Last ferry");
  assert.ok(map.body.textContent.includes("second bell"));
  assert.equal(map.panel.focused, true);

  map.send("pointerdown", 600, 330, { target: map.panel });
  map.send("pointerup", 600, 330, { target: map.panel });
  assert.equal(map.panel.hidden, false);
  map.send("pointerdown", 20, 20);
  map.send("pointermove", 40, 40);
  map.send("pointerup", 40, 40);
  assert.equal(map.panel.hidden, false);
  map.send("pointerdown", 20, 20);
  map.send("pointerup", 20, 20);
  assert.equal(map.panel.hidden, true);
  map.finish();
  near([map.zoom()], [zoomBefore]);
  near(center(note), [x, y]);
  near(center(neighbor), neighborBefore);
  assert.equal(note.focused, true);
});

test("uses the actual cursor hit when a wheel event retains its original note target", () => {
  const map = openMap(true);
  const note = map.notes[0];
  map.send("wheel", ...center(note), { deltaY: -360, deltaMode: 0, target: note });
  map.paint();
  const pointer = [30, 20];
  const world = map.unproject(...pointer);
  const before = map.zoom();
  map.send("wheel", ...pointer, { deltaY: -120, deltaMode: 0, target: note, hitTarget: map.board });
  map.paint();
  assert.equal(map.panel.hidden, true);
  near(map.project(...world), pointer);
  near([map.zoom()], [before * Math.exp(0.18)]);
});

test("reversing while approaching a note leaves its panel closed", () => {
  const map = openMap();
  const note = map.notes[0];
  const before = center(note);
  map.send("wheel", ...before, { deltaY: -360, deltaMode: 0, target: note });
  map.finish();
  map.send("wheel", ...before, { deltaY: -120, deltaMode: 0, target: note });
  map.paint();
  map.paint(72);
  const midway = center(note);
  assert.notDeepEqual(midway, before);
  map.send("wheel", ...before, { deltaY: 1, deltaMode: 0 });
  map.paint();
  near(center(note), midway);
  map.paint(220);
  assert.equal(map.panel.hidden, true);
  near(center(note), before);
});

test("moves a whole island with one offset and keeps external link endpoints fixed", () => {
  const map = openMap();
  const members = map.notes.slice(0, 5);
  const before = members.map(center);
  const outside = center(map.notes[5]);
  const linkedOutside = cardRect(map, map.notes[5]);
  const [x, y] = map.project(...map.islandPoint(0, 178, 172));
  const boardOrigin = map.islandOrigin(0);
  const [linkX, linkY] = map.islandOrigin(2);
  map.send("pointerdown", x, y);
  map.send("pointermove", x - 28, y + 38, { shiftKey: true });
  map.paint();
  members.forEach((note, index) => near(center(note), shifted(before[index], -28, 38)));
  near(center(map.notes[5]), outside);
  assert.ok(onEdge(map.links()[9], linkedOutside));
  const preview = map.strokes.find(stroke => stroke.color === "#e3a389").path[0];
  assert.ok(preview[1] < boardOrigin[0] && preview[2] > boardOrigin[1]);
  const movingBoardLink = splitLinks(map.authoredStrokes()[0].path)[0];
  assert.ok(onEdge(movingBoardLink[0], { x: preview[1], y: preview[2], width: 520, height: 344 }));
  assert.ok(onEdge(movingBoardLink.at(-1), { x: linkX, y: linkY, width: 520, height: 344 }));

  map.send("pointerup", x - 34, y + 47, { shiftKey: true });
  map.paint();
  members.forEach((note, index) => near(center(note), shifted(before[index], -34, 47)));
  near(center(map.notes[5]), outside);
  assert.ok(onEdge(map.links()[9], linkedOutside));
  assert.ok(!map.strokes.some(stroke => stroke.color === "#e3a389" && stroke.width * map.zoom() > 1.5));

  map.send("pointerdown", x - 34, y + 47);
  map.send("pointermove", x - 72, y + 90);
  map.paint();
  map.send("lostpointercapture", x - 72, y + 90);
  map.paint();
  members.forEach((note, index) => near(center(note), shifted(before[index], -34, 47)));
});

test("a dropped note moves with the destination island on the next drag", () => {
  const map = openMap();
  const [note, neighbor] = map.notes;
  const [x, y] = center(note);
  const [destX, destY] = center(map.notes[5]);
  const neighborBefore = center(neighbor);
  const neighborCard = cardRect(map, neighbor);
  const originalLink = map.links().slice(0, 2);
  map.send("pointerdown", x + 8, y - 4, { target: note });
  map.send("pointermove", destX + 20, destY + 40, { shiftKey: true });
  map.paint();
  near(center(note), [destX + 12, destY + 44]);
  assert.equal(map.strokes.find(stroke => stroke.color === "#e3a389").path[0][1], map.islandOrigin(1)[0]);
  assert.notDeepEqual(map.links()[0], originalLink[0]);
  assert.ok(onEdge(map.links()[1], neighborCard));
  map.send("pointerup", destX + 23, destY + 40, { shiftKey: true });
  map.paint();
  const dropped = center(note);
  near(dropped, [destX + 15, destY + 44]);
  assert.equal(note.classList.contains("is-dragged"), false);

  const [islandX, islandY] = map.project(...map.islandPoint(1, 180, 178));
  map.send("pointerdown", islandX, islandY);
  map.send("pointerup", islandX + 38, islandY + 23, { shiftKey: true });
  map.paint();
  near(center(note), shifted(dropped, 38, 23));
  near(center(neighbor), neighborBefore);
  assert.ok(onEdge(map.links()[1], neighborCard));
});

test("cancels a note drag when pointer capture is lost", () => {
  const map = openMap();
  const note = map.notes[0];
  const before = center(note);
  const [destX, destY] = center(map.notes[5]);
  map.send("pointerdown", ...before, { target: note });
  map.send("pointermove", destX, destY);
  map.paint();
  near(center(note), [destX, destY]);
  map.send("lostpointercapture", destX, destY);
  map.paint();
  near(center(note), before);
  assert.equal(note.classList.contains("is-dragged"), false);
});

test("relaunch restores island moves and note placements relative to the destination island", () => {
  const layout = { islands: {}, notes: {} };
  const bridge = {
    load: () => ({ layout }),
    saveIsland(id, position) {
      layout.islands[id] = { ...position, placedAt: 1 };
      return Promise.resolve();
    },
    async saveNoteMoves(placements) {
      Object.assign(layout.notes, placements);
    },
  };
  const before = openMap(true, bridge);
  const [note, neighbor] = before.notes;
  const start = center(note);
  const [x, y] = before.project(...before.islandPoint(1, 190, 176));
  before.send("pointerdown", ...start, { target: note });
  before.send("pointerup", x, y, { shiftKey: true });
  before.paint();
  assert.equal(layout.notes["0-0"].regionId, "1");
  near([layout.notes["0-0"].x, layout.notes["0-0"].y], [190, 176]);

  const [grabX, grabY] = before.project(...before.islandPoint(1, 114, 190));
  before.send("pointerdown", grabX, grabY);
  before.send("pointerup", grabX - 55, grabY + 30, { shiftKey: true });
  before.paint();
  assert.equal(Object.keys(layout.islands).join(), "1");
  assert.equal(Object.keys(layout.notes).join(), "0-0");
  const movedIsland = before.fills.at(-1).path[0];

  const reopened = openMap(true, bridge);
  assert.deepEqual(reopened.fills.at(-1).path[0], movedIsland);
  near(center(reopened.notes[0]), center(note));
  near(center(reopened.notes[1]), center(neighbor));
  near(center(reopened.notes[5]), center(before.notes[5]));
});

test("Escape opens Settings and Create a note starts a Limbo capture", async () => {
  let closeRequests = 0;
  const map = openMap(true, undefined, {
    create: (_placement, markdown) => ({ id: "settings-draft", markdown }),
    listDeletionPile: () => [],
    requestWindowClose: () => { ++closeRequests; },
  });
  map.key("Escape");
  assert.equal(map.settings.open, true);
  await map.openPile.click();
  assert.equal(map.pile.open, true);
  map.key("Escape");
  assert.equal(map.pile.open, false);
  assert.equal(map.settings.open, true);
  map.key("Escape");
  assert.equal(map.settings.open, false);
  map.key("Escape");
  map.createFromSettings.click();
  assert.equal(map.settings.open, false);
  assert.equal(map.panel.hidden, false);
  assert.equal(map.editor.capture.placementFor("").inLimbo, true);
  assert.equal(map.editor.capture.placementFor("").regionId, null);
  await map.editor.write("# New note from Settings");
  map.finish();
  assert.equal(map.notes.at(-1).title, "New note from Settings");
  map.key("Escape");
  await Promise.resolve();
  assert.equal(map.panel.hidden, true);
  map.key("Escape");
  map.exitButton.click();
  assert.equal(closeRequests, 1);
});

test("switching Worlds waits for the open draft and keeps it open if the save fails", async () => {
  const worlds = { activeId: "a", worlds: [{ id: "a", name: "First" }, { id: "b", name: "Second" }] };
  const actions = [];
  const map = openMap(true, { load: () => ({ worlds, boardTitles: [], notes: [], threads: [] }) }, {}, {
    select: async id => { actions.push(id); },
    reload: () => { actions.push("reload"); },
  });
  assert.equal(map.islandLabels.length, 0);
  assert.equal(map.notes.length, 0);
  map.key("Escape");
  assert.equal(map.managedWorldName.textContent, "First");
  map.createFromSettings.click();
  assert.equal(map.panel.hidden, false);

  const select = map.worldList.children[1].firstElementChild;
  let finish;
  map.editor.finish = () => new Promise(resolve => { finish = resolve; });
  const failed = select.click();
  assert.equal(map.board.inert, true);
  assert.deepEqual(actions, []);
  finish(false);
  await failed;
  assert.equal(map.board.inert, false);
  assert.equal(map.panel.hidden, false);
  assert.equal(map.status.textContent, "The open note could not be saved.");
  assert.deepEqual(actions, []);

  const switching = select.click();
  finish(true);
  await switching;
  assert.deepEqual(actions, ["b", "reload"]);
});

test("a draft from a removed prototype board opens in Limbo", () => {
  const map = openMap(true, { load: () => ({
    boardTitles: [],
    notes: [{ id: "old-draft", markdown: "# Old draft" }],
    threads: [],
    layout: { islands: {}, notes: { "old-draft": { x: 330, y: 215, regionId: "0" } } },
  }) });
  assert.equal(map.islandLabels.length, 0);
  assert.equal(map.notes[0].title, "Old draft");
  near(center(map.notes[0]), map.project(0, 0));
});

test("forms and moves a board on open ground and preserves its membership across zoom and Worlds", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-boards-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  let worlds = new WorldStore(directory);
  const notebookId = worlds.state.activeId;
  const { layout, notebook } = worlds.directories(notebookId);
  worlds.create(notebookId, "Other ideas");
  const otherId = worlds.state.activeId;
  worlds.select(otherId, notebookId);
  const notes = [-24, 24].map((y, index) => createMarkdown(notebook, layout, {
    x: 0, y, regionId: null, inLimbo: true,
  }, ["# Ferry timetable", "# Last crossing"][index]));
  let failNextSave = false;
  const contacts = () => readPrototypeLayout(layout).contacts;
  const openWorld = () => {
    const source = worlds.state.activeId;
    const paths = worlds.directories(source);
    return openMap(true, {
      load() {
        const layout = readPrototypeLayout(paths.layout);
        return { worlds: worlds.state, boardTitles: [], layout, notes: loadMarkdownNotes(paths.notebook, layout, false), threads: [] };
      },
      async saveNoteMoves(placements, contacts) {
        if (failNextSave) {
          failNextSave = false;
          throw new Error("Simulated failed replacement");
        }
        savePrototypeNoteMoves(paths.layout, placements, contacts);
      },
    }, undefined, {
      select: async target => worlds.select(source, target),
    });
  };
  const card = (map, index) => map.notes.find(label => label.parent.dataset.note === notes[index].id);
  const boards = map => map.fills.filter(fill => isBoardFill(fill.color)).length;
  function drag(map, label, end, release = "pointerup", preview) {
    map.send("pointerdown", ...center(label), { target: label });
    const position = map.project(...end);
    map.send("pointermove", ...position);
    map.paint();
    if (preview !== undefined) assert.equal(boards(map), preview);
    map.send(release, ...position);
    map.finish();
  }

  let map = openWorld();
  assert.equal(boards(map), 0);
  drag(map, card(map, 0), [260, -245]);
  assert.equal(boards(map), 0);
  drag(map, card(map, 1), [260, -55], "pointerup", 1);
  assert.equal(boards(map), 1);
  const outline = map.fills.find(fill => isBoardFill(fill.color)).path;
  assert.equal(outline.filter(([command]) => command === "start").length, 1);
  assert.ok(outline.every(([command]) => ["start", "end", "close"].includes(command)));
  await new Promise(setImmediate);
  assert.deepEqual(contacts().map(pair => pair.sort()), [notes.map(note => note.id).sort()]);
  drag(map, card(map, 1), [260, -27]);
  await new Promise(setImmediate);
  assert.equal(boards(map), 1, "An existing contact stays through the wider leave gap");
  map.overview.click();
  map.finish();
  assert.equal(boards(map), 1);
  map.limboZoom.click();
  map.finish();

  const grab = map.project(170, -245);
  map.send("pointermove", ...grab);
  map.paint();
  assert.equal(map.board.dataset.overBoard, "true");
  failNextSave = true;
  map.send("pointerdown", ...grab);
  map.send("pointerup", ...map.project(215, -260));
  map.finish();
  const expected = [[305, -260], [305, -42]];
  expected.forEach((point, index) => near(center(card(map, index)), map.project(...point)));
  await new Promise(setImmediate);
  assert.equal(map.status.textContent, "A move could not be saved.");
  near([readPrototypeLayout(layout).notes[notes[0].id].x], [260]);

  await map.worldList.children[1].firstElementChild.click();
  map = openWorld();
  assert.equal(map.notes.length, 0);
  assert.equal(boards(map), 0);
  await map.worldList.children[0].firstElementChild.click();
  worlds = new WorldStore(directory);
  map = openWorld();
  assert.equal(boards(map), 1);
  expected.forEach((point, index) => near(center(card(map, index)), map.project(...point)));

  drag(map, card(map, 1), [305, 45], "pointercancel", 0);
  assert.equal(boards(map), 1);
  near(center(card(map, 1)), map.project(...expected[1]));
  drag(map, card(map, 1), [305, 45]);
  assert.equal(boards(map), 0);
  await new Promise(setImmediate);
  assert.deepEqual(contacts(), []);
  assert.equal(boards(openWorld()), 0);
});

test("keeps board names, fills and separate move targets through contact, splits and reopening", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-board-identity-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const worlds = new WorldStore(directory);
  const firstWorld = worlds.state.activeId;
  const { layout, notebook } = worlds.directories(firstWorld);
  const create = (x, y, title) => createMarkdown(notebook, layout, { x, y, regionId: null }, "# " + title);
  const a = create(360, -110, "Timetable");
  const b = create(360, 55, "Tickets");
  const c = create(-360, -110, "Boatyard");
  const d = create(-360, 55, "Crane");
  let failNextSave = false;
  function open() {
    const source = worlds.state.activeId;
    const paths = worlds.directories(source);
    return openMap(true, {
      load() {
        const saved = readPrototypeLayout(paths.layout);
        return { worlds: worlds.state, boardTitles: [], layout: saved, notes: loadMarkdownNotes(paths.notebook, saved, false), threads: [] };
      },
      async saveNoteMoves(placements, contacts, boards) {
        if (failNextSave) {
          failNextSave = false;
          throw new Error("Simulated replacement failure");
        }
        savePrototypeNoteMoves(paths.layout, placements, contacts, boards);
      },
    }, {}, { select: async target => worlds.select(source, target) });
  }
  let map = open();
  const element = id => map.board.querySelector("#" + id);
  const captions = () => map.boardCaptions.map(label => label.textContent).sort();
  function edit(x, y, name, color) {
    map.send("pointerdown", ...map.project(x, y));
    map.send("pointerup", ...map.project(x, y));
    map.send("dblclick", ...map.project(x, y));
    assert.equal(element("edit-board").hidden, false);
    element("edit-board").click();
    assert.equal(element("board-identity").open, true);
    element("board-name").value = name;
    element("board-color").value = color;
  }
  const submit = () => element("board-identity-form").listeners.get("submit")({ preventDefault() {} });
  async function move(from, to, note) {
    const target = note && map.notes.find(label => label.parent.dataset.note === note.id);
    map.send("pointerdown", ...map.project(...from), target ? { target } : {});
    map.send("pointerup", ...map.project(...to), { shiftKey: true });
    map.finish();
    await new Promise(setImmediate);
  }
  edit(360, -68, "Ferry", "#403634");
  assert.equal(element("board-anchor").value, a.id);
  assert.deepEqual(element("board-anchor").children.map(option => option.value).sort(), [a.id, b.id].sort());
  failNextSave = true;
  await submit();
  assert.equal(element("board-identity").open, true);
  assert.equal(readPrototypeLayout(layout).boards, undefined);
  await submit();
  map.finish();
  assert.deepEqual(captions(), ["Ferry"]);
  const marked = () => map.notes.filter(label => label.parent.dataset.anchor !== undefined).map(label => label.parent.dataset.note).sort();
  assert.deepEqual(marked(), [a.id]);
  edit(-360, -68, "Yard", "#303b3d");
  await submit();
  map.finish();
  edit(-360, -68, "Discard", "#111111");
  element("cancel-board").click();
  assert.deepEqual(readPrototypeLayout(layout).boards[c.id], { name: "Yard", color: "#303b3d" });

  // Go around Limbo and overlap the boards. The retained contacts protect the original pairs.
  await move([-360, -68], [-360, -478]);
  await move([-360, -478], [390, -478]);
  await move([390, -478], [390, -85]);
  map = open();
  assert.deepEqual(captions(), ["Ferry", "Yard"]);
  assert.equal(map.fills.filter(fill => fill.color === "#403634" || fill.color === "#303b3d").length, 2);
  const saved = readPrototypeLayout(layout);
  assert.deepEqual(saved.contacts.map(pair => [...pair].sort()).sort(), [[a.id, b.id].sort(), [c.id, d.id].sort()].sort());
  await move([470, -127], [640, -127]);
  const moved = readPrototypeLayout(layout);
  assert.equal(moved.notes[a.id].x, 360);
  assert.equal(moved.notes[b.id].x, 360);
  near([moved.notes[c.id].x, moved.notes[d.id].x], [560, 560]);

  edit(360, -68, "Ferry", "#403634");
  element("board-anchor").value = b.id;
  element("cancel-board").click();
  assert.deepEqual(marked(), [a.id, c.id].sort());
  edit(360, -68, "Ferry", "#403634");
  element("board-anchor").value = b.id;
  failNextSave = true;
  await submit();
  assert.deepEqual(marked(), [a.id, c.id].sort());
  assert.equal(readPrototypeLayout(layout).boards[b.id], undefined);
  await submit();
  map.finish();
  assert.deepEqual(marked(), [b.id, c.id].sort());
  await move([360, 55], [360, 420], b);
  map = open();
  assert.deepEqual(captions(), ["Ferry", "Yard"]);
  assert.deepEqual(marked(), [b.id, c.id].sort());
  edit(360, 462, "Crossing", "#3d3941");
  assert.equal(element("board-anchor").value, b.id);
  await submit();
  worlds.create(firstWorld, "Other World");
  map = open();
  assert.deepEqual(captions(), []);
  await map.worldList.children[0].firstElementChild.click();
  map = open();
  assert.deepEqual(captions(), ["Crossing", "Yard"]);
  assert.equal(readPrototypeLayout(layout).boards[a.id], undefined);
  assert.deepEqual(readPrototypeLayout(layout).boards[b.id], { name: "Crossing", color: "#3d3941" });
});

test("round-trips Board Autolayout while keeping explicit membership and manual positions", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-autolayout-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layout = join(directory, "layout");
  const notebook = join(directory, "notebook");
  const create = (x, y, markdown) => createMarkdown(notebook, layout, { x, y, regionId: null }, markdown);
  const scene = create(400, 0, "# Ferry scene\n\nThe last ferry leaves at dawn.");
  const image = importNoteImage(notebook, Uint8Array.from(sampleImage).buffer, { width: 4, height: 2 });
  const photo = create(400, 175, `![Ferry](images/${image})`);
  const key = create(560, -60, "# Spare key");
  const neighbor = create(810, 160, "# Loose neighbor");
  const incoming = create(1080, -500, "# Departure");
  changeMarkdownThread(notebook, scene.id, key.id, "connect", false);
  const saved = () => readPrototypeLayout(layout);
  const settle = () => new Promise(setImmediate);
  let failNextSave = false;
  const open = () => openMap(true, {
    load() {
      const data = saved();
      return { layout: data, boardTitles: [], notes: loadMarkdownNotes(notebook, data, false), threads: readNoteThreads(notebook) };
    },
    async saveNoteMoves(placements, contacts, boards, boardLayouts) {
      if (failNextSave) {
        failNextSave = false;
        throw new Error("Simulated replacement failure");
      }
      savePrototypeNoteMoves(layout, placements, contacts, boards, boardLayouts);
    },
  }, {
    create: async (position, markdown) => createMarkdown(notebook, layout, position, markdown),
    importImage: async (bytes, size) => importNoteImage(notebook, bytes, size),
    readImage: async name => readNoteImage(notebook, name),
  });
  function openOverview() {
    const map = open();
    map.overview.click();
    map.finish();
    return map;
  }
  let map = openOverview();
  const label = note => map.notes.find(card => card.parent.dataset.note === note.id);
  const position = note => map.unproject(...center(label(note)));
  const size = note => ["width", "height"].map(dimension => parseFloat(label(note).parent.style[dimension]) / map.zoom());
  const boardState = () => saved().boardLayouts[0];
  const toggle = () => map.board.querySelector("#board-autolayout");
  const membership = () => boardState().members.map(member => member.id).sort();
  const bare = (...notes) => {
    const bounds = notes.map(note => {
      const [x, y] = position(note);
      const [width, height] = size(note);
      return [x - width / 2, y - height / 2];
    });
    return [Math.min(...bounds.map(([x]) => x)) + 12, Math.min(...bounds.map(([, y]) => y)) - 12];
  };
  function menu(point) {
    const screen = map.project(...point);
    map.send("pointerdown", ...screen);
    map.send("pointerup", ...screen);
    map.send("dblclick", ...screen);
    assert.equal(map.actions.hidden, false);
  }
  function drag(from, end, note, release = "pointerup") {
    map.send("pointerdown", ...map.project(...from), note ? { target: label(note) } : {});
    map.send(release, ...map.project(...end), { shiftKey: true });
    map.finish();
  }

  const dimensions = size(photo);
  const offBoard = [970, 420];
  menu([400, 67]);
  assert.equal(toggle().hidden, false);
  assert.equal(toggle().attributes["aria-pressed"], "false");
  failNextSave = true;
  toggle().click();
  map.finish();
  await settle();
  assert.equal(saved().boardLayouts, undefined);
  assert.equal(map.status.textContent, "A move could not be saved.");
  near(size(photo), dimensions);
  near(position(neighbor), [810, 160]);

  const originalSceneSlot = position(scene);
  const originalPhotoSlot = position(photo);
  map.send("pointerdown", ...center(label(photo)), { target: label(photo) });
  map.send("pointermove", ...map.project(...originalSceneSlot));
  map.paint();
  assert.notDeepEqual(position(scene), originalSceneSlot, "Peers make room during the reorder");
  map.send("pointercancel", ...map.project(...originalSceneSlot));
  map.finish();
  near(position(scene), originalSceneSlot);
  near(position(photo), originalPhotoSlot);
  drag(position(photo), position(scene), photo);
  await settle();
  assert.deepEqual(boardState().order, [key.id, photo.id, scene.id]);
  assert.deepEqual(membership(), [scene.id, photo.id, key.id].sort());
  near([saved().notes[photo.id].x, saved().notes[photo.id].y], [400, 175]);
  const threadBeforeRemoval = map.authoredStrokes().at(-1).path;
  drag(position(key), offBoard, key);
  await settle();
  assert.deepEqual(membership(), [photo.id, scene.id].sort());
  near(position(key), offBoard);
  assert.notDeepEqual(map.authoredStrokes().at(-1).path, threadBeforeRemoval);

  const packedScene = position(scene);
  const grip = bare(photo, scene);
  drag(grip, shifted(grip, 180, 110));
  await settle();
  near(position(scene), shifted(packedScene, 180, 110));
  near(position(key), offBoard);
  const occupied = [580, 110];
  drag(position(incoming), occupied, incoming);
  await settle();
  assert.equal(boardState().members.find(member => member.id === incoming.id).added, true);
  near([saved().notes[incoming.id].x, saved().notes[incoming.id].y], occupied);

  const free = [726, 101];
  menu(free);
  map.newNote.click();
  await map.editor.write("# Canal");
  const captured = map.editor.current;
  map.key("Escape");
  await settle();
  map.finish();
  const beforeReload = position(photo);
  map = openOverview();
  near(position(photo), beforeReload);
  near(position(key), offBoard);
  near(position(neighbor), [810, 160]);
  assert.deepEqual(membership(), [scene.id, photo.id, incoming.id, captured.id].sort());
  menu(bare(photo, scene, incoming, captured));
  assert.equal(toggle().attributes["aria-pressed"], "true");
  toggle().click();
  map.finish();
  await settle();
  assert.equal(boardState().autolayout, false);
  near(position(scene), occupied);
  near(position(photo), [580, 285]);
  near(position(captured), free);
  near(position(key), offBoard);
  near(position(neighbor), [810, 160]);
  const [x, y] = position(incoming);
  const clearance = (size(scene)[1] + size(incoming)[1]) / 2;
  near([x, Math.abs(y - occupied[1])], [occupied[0], clearance]);
  near(size(photo), dimensions);
  assert.deepEqual(readNoteThreads(notebook), [{ fromId: scene.id, toId: key.id }]);
  map = openOverview();
  near(position(incoming), [x, y]);
  near(position(captured), free);
  assert.deepEqual(membership(), [scene.id, photo.id, incoming.id, captured.id].sort());

  drag(position(captured), [1030, -220], captured);
  await settle();
  assert.deepEqual(membership(), [scene.id, photo.id, incoming.id].sort());
  drag(position(captured), [580, 205], captured);
  await settle();
  near(position(captured), [580, 205]);
  assert.deepEqual(membership(), [scene.id, photo.id, incoming.id, captured.id].sort());

  menu(bare(scene));
  assert.equal(toggle().attributes["aria-pressed"], "false");
  toggle().click();
  map.finish();
  await settle();
  assert.ok(boardState().order.indexOf(photo.id) < boardState().order.indexOf(scene.id));
  const dropPoint = bare(photo, scene, incoming, captured);
  const file = new File([sampleImage], "Gangway.png", { type: "image/png" });
  map.send("drop", ...map.project(...dropPoint), { dataTransfer: { types: ["Files"], files: [file] } });
  await settle();
  map.finish();
  const addedPhoto = loadMarkdownNotes(notebook, saved(), false).find(note => note.markdown.startsWith("![Gangway]"));
  assert.ok(addedPhoto);
  assert.ok(membership().includes(addedPhoto.id));
  near([saved().notes[addedPhoto.id].x, saved().notes[addedPhoto.id].y], dropPoint);
});

test("protects Limbo notes and board hit surfaces with a buffer", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-limbo-buffer-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const notebook = join(directory, "notebook");
  const place = (x, y, markdown, inLimbo = false) =>
    createMarkdown(notebook, layoutDirectory, { x, y, regionId: null, ...(inLimbo && { inLimbo: true }) }, markdown);
  const waiting = place(0, 0, "# Spare key", true);
  place(318, -74, "# Ferry gate");
  place(327, 80, "# Night crossing");
  const map = openMap(true, {
    load() {
      const layout = readPrototypeLayout(layoutDirectory);
      return { boardTitles: [], notes: loadMarkdownNotes(notebook, layout, false), layout, threads: [] };
    },
    async saveNoteMoves(placements, contacts) {
      savePrototypeNoteMoves(layoutDirectory, placements, contacts);
    },
  });
  const label = map.notes.find(note => note.parent.dataset.note === waiting.id);
  const safeRadius = map.limbo()[3] + 32;
  assert.ok(map.clips.some(clip => clip.rule === "evenodd"
    && clip.path.some(shape => shape[0] === "circle" && shape[3] === safeRadius)));

  const stableOutline = map.fills.find(fill => isBoardFill(fill.color)).path;
  const tooClose = map.project(190, 0);
  map.send("pointerdown", ...center(label), { target: label });
  map.send("pointermove", ...tooClose);
  map.paint();
  assert.ok(map.strokes.some(stroke => stroke.dash.length && stroke.path.some(shape => shape[3] === safeRadius)));
  const boardFill = map.fills.find(fill => isBoardFill(fill.color));
  assert.deepEqual(boardFill.path, stableOutline);
  map.send("pointerup", ...tooClose);
  map.finish();
  near(center(label), map.project(0, 0));
  assert.equal(readPrototypeLayout(layoutDirectory).notes[waiting.id].inLimbo, true);

  const beyondBuffer = map.project(260, 0);
  map.send("pointerdown", ...center(label), { target: label });
  map.send("pointerup", ...beyondBuffer, { shiftKey: true });
  map.finish();
  await new Promise(setImmediate);
  near(center(label), beyondBuffer);
  const saved = readPrototypeLayout(layoutDirectory);
  assert.equal(saved.notes[waiting.id].inLimbo, undefined);
  assert.ok(saved.contacts.some(pair => pair.includes(waiting.id)));

  const grab = map.project(310, -108);
  assert.equal(map.send("pointerdown", ...grab).prevented, true);
  map.send("pointerup", ...map.project(190, -108));
  map.finish();
  near(center(label), beyondBuffer);
});

test("renders headlines, illustrated notes and photos from their saved content and footprints", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-image-notes-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const worlds = new WorldStore(directory);
  const active = worlds.state.activeId;
  const { layout, notebook } = worlds.directories(active);
  const name = importNoteImage(notebook, Uint8Array.from(sampleImage).buffer, { width: 4, height: 2 });
  const reference = `![Floodlight](../images/${name})`;
  const headline = createMarkdown(notebook, layout, { x: 305, y: -220, regionId: null },
    "---\nloci-kind: headline\n---\n# Last crossing");
  const photo = createMarkdown(notebook, layout, { x: 305, y: 20, regionId: null }, reference);
  const mixed = createMarkdown(notebook, layout, { x: -310, y: -90, regionId: null },
    `# Ferry gate\n\nThe floodlight shines across the queue.\n\n${reference}`);
  const text = createMarkdown(notebook, layout, { x: -310, y: 155, regionId: null }, "# Gate key");
  worlds.create(active, "Separate World");
  assert.equal(readNoteImage(worlds.directories(worlds.state.activeId).notebook, name), null);
  assert.throws(() => readNoteImage(notebook, "../" + name));
  assert.deepEqual(Buffer.from(readNoteImage(notebook, name)), sampleImage);

  const open = () => openMap(true, {
    load() {
      const positions = readPrototypeLayout(layout);
      return { boardTitles: [], notes: loadMarkdownNotes(notebook, positions, false), layout: positions, threads: [] };
    },
  }, {
    readImage: async name => readNoteImage(notebook, name),
  });
  for (let visit = 0; visit < 2; visit++) {
    const map = open();
    const find = note => map.notes.find(label => label.parent.dataset.note === note.id);
    const [titleCard, photoCard, mixedCard] = [headline, photo, mixed].map(find);
    assert.deepEqual([titleCard, photoCard, mixedCard].map(label => label.dataset.kind), ["headline", "photo", "mixed"]);
    assert.equal(titleCard.children[0].hidden, true);
    assert.equal(photoCard.children[1].hidden, true);
    assert.equal(photoCard.children[2].hidden, true);
    assert.equal(mixedCard.children[2].textContent, "The floodlight shines across the queue.");
    assert.equal(photoCard.children[0].alt, "Floodlight");
    await new Promise(setImmediate);
    assert.match(photoCard.children[0].src, /^blob:/);
    assert.match(mixedCard.children[0].src, /^blob:/);
    const photoRect = cardRect(map, photoCard);
    near([photoRect.width, photoRect.height], [256, 128]);
    assert.equal(map.fills.filter(fill => isBoardFill(fill.color)).length, 2);
    assert.ok(Math.abs(cardRect(map, titleCard).height - photoRect.height) > 70);
    function anchorChoices(x, y) {
      map.send("dblclick", ...map.project(x, y));
      map.board.querySelector("#edit-board").click();
      const choices = map.board.querySelector("#board-anchor").children;
      map.board.querySelector("#cancel-board").click();
      return new Map(choices.map(option => [option.value, option.textContent]));
    }
    const east = anchorChoices(305, -115);
    assert.equal(east.get(headline.id), "Headline · Last crossing");
    assert.equal(east.get(photo.id), "Image · Floodlight");
    const west = anchorChoices(-310, 65);
    assert.equal(west.get(mixed.id), "Note with image · Ferry gate");
    assert.equal(west.get(text.id), "Note · Gate key");
    URL.revokeObjectURL(photoCard.children[0].src);
    URL.revokeObjectURL(mixedCard.children[0].src);
  }
});

test("reserves both headline lines when wide glyphs wrap at the map width limit", () => {
  const { mapNoteFace } = openMap().model;
  for (const scale of [50, 100, 250, 300]) {
    const metadata = `---\nloci-kind: headline\nloci-headline-scale: ${scale}\n---\n# `;
    const narrow = mapNoteFace(metadata + "i".repeat(18));
    const wide = mapNoteFace(metadata + "W".repeat(18));
    assert.ok(narrow.width < wide.width);
    near([narrow.height, wide.height], [38 * scale / 100, 64 * scale / 100]);
  }
});

test("drops local images onto the map, a closed note and the open editor", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-image-drop-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const notebook = join(directory, "notebook");
  const initial = "# Ferry clerk\r\n\r\nAsk about the spare key.\r\n";
  const original = createMarkdown(notebook, layoutDirectory, { x: 315, y: -155, regionId: null }, initial);
  const map = openMap(true, {
    load() {
      const layout = readPrototypeLayout(layoutDirectory);
      return { boardTitles: [], notes: loadMarkdownNotes(notebook, layout, false), layout, threads: [] };
    },
  }, {
    create: async (position, markdown) => createMarkdown(notebook, layoutDirectory, position, markdown),
    save: async (id, base, markdown) => saveMarkdown(notebook, id, base, markdown),
    importImage: async (bytes, size) => importNoteImage(notebook, bytes, size),
    readImage: async name => readNoteImage(notebook, name),
  });
  const file = name => new File([sampleImage], name + ".png", { type: "image/png" });
  const openSurface = map.project(390, 80);
  const photoDrop = { types: ["Files"], files: [file("Breakwater"), file("Lantern")] };
  assert.equal(map.send("dragover", ...openSurface, { dataTransfer: photoDrop }).prevented, true);
  assert.equal(photoDrop.dropEffect, "copy");
  assert.equal(map.imageDropGhost.hidden, false);
  assert.equal(map.imageDropGhost.dataset.mode, "placement");
  near([parseFloat(map.imageDropGhost.style.left), parseFloat(map.imageDropGhost.style.top)], openSurface);
  map.send("dragleave", ...openSurface);
  assert.equal(map.imageDropGhost.hidden, true);
  map.send("dragover", ...openSurface, { dataTransfer: photoDrop });
  assert.equal(map.send("drop", ...openSurface, { dataTransfer: photoDrop }).propagationStopped, true);
  assert.equal(map.imageDropGhost.hidden, true);
  await new Promise(setImmediate);
  map.finish();

  const layout = readPrototypeLayout(layoutDirectory);
  const [breakwater, lantern] = loadMarkdownNotes(notebook, layout, false)
    .filter(note => note.id !== original.id).sort((a, b) => a.markdown.localeCompare(b.markdown));
  assert.match(breakwater.markdown, /^!\[Breakwater\]/);
  assert.match(lantern.markdown, /^!\[Lantern\]/);
  near([layout.notes[breakwater.id].x, layout.notes[breakwater.id].y], [390, 80]);
  near([layout.notes[lantern.id].x, layout.notes[lantern.id].y], [670, 80]);
  assert.equal(map.notes.filter(note => note.dataset.kind === "photo").length, 2);
  assert.equal(map.panel.hidden, true);

  const label = map.notes.find(note => note.parent.dataset.note === original.id);
  const before = center(label);
  const onNote = { types: ["Files"], files: [file("Clerk's key")] };
  map.send("dragover", ...before, { target: label, dataTransfer: onNote });
  assert.equal(label.classList.contains("is-image-drop-target"), true);
  assert.equal(map.imageDropGhost.dataset.mode, "attachment");
  map.send("drop", ...before, { target: label, dataTransfer: onNote });
  assert.equal(label.classList.contains("is-image-drop-target"), false);
  assert.equal(map.imageDropGhost.hidden, true);
  await new Promise(setImmediate);
  map.finish();
  assert.match(readMarkdown(notebook, original.id), /^# Ferry clerk\r\n\r\nAsk about the spare key\.\r\n\r\n!\[Clerk's key\]/);
  assert.equal(label.dataset.kind, "mixed");
  near(center(label), before);
  assert.equal(map.panel.hidden, true);
  assert.equal(map.notes.length, 3);

  label.click();
  map.finish();
  const onEditor = { types: ["Files"], files: [file("Inside the market")] };
  map.send("dragover", 480, 320, { target: map.panel, dataTransfer: onEditor });
  assert.equal(map.panel.classList.contains("is-image-drop-target"), true);
  const drop = map.send("drop", 480, 320, { target: map.panel, dataTransfer: onEditor });
  await new Promise(setImmediate);
  assert.equal(drop.prevented, true);
  assert.equal(drop.propagationStopped, true);
  assert.equal(map.editor.imageDrops[0].id, original.id);
  assert.equal(map.editor.imageDrops[0].files[0], onEditor.files[0]);
  assert.equal(map.send("drop", 480, 320, { target: map.panel, dataTransfer: { types: ["text/plain"], files: [] } }).prevented, undefined);
});

test("dragging a board from a thread still moves the board", () => {
  const map = openMap(true, undefined, { disconnect: async () => assert.fail("A drag must not disconnect a thread.") });
  const path = splitLinks(map.authoredStrokes()[1].path)[0];
  const samples = sampleLink(path);
  const start = map.project(...samples[Math.floor(samples.length / 2)]);
  const end = shifted(start, -28, 12);
  const before = center(map.notes[0]);
  map.send("pointermove", ...start);
  map.paint();
  assert.equal(map.board.dataset.overThread, "true");
  map.send("pointerdown", ...start);
  map.send("pointermove", ...end, { shiftKey: true });
  map.send("pointerup", ...end, { shiftKey: true });
  map.finish();
  near(center(map.notes[0]), shifted(before, -28, 12));
  assert.equal(map.threadActions.hidden, true);
});

test("previews, cancels, saves and severs a thread that survives moves and restoration", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-map-threads-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const source = createMarkdown(directory, layoutDirectory, { x: 160, y: 155, regionId: "0" }, "# Spare lantern");
  const target = createMarkdown(directory, layoutDirectory, { x: 175, y: 195, regionId: "1" }, "# Night crossing");
  const thread = { fromId: source.id, toId: target.id };
  const bridge = {
    load() {
      const layout = readPrototypeLayout(layoutDirectory);
      return { layout, notes: loadMarkdownNotes(directory, layout), threads: readNoteThreads(directory) };
    },
    async saveNoteMoves(placements, contacts) {
      savePrototypeNoteMoves(layoutDirectory, placements, contacts);
    },
  };
  const notes = {
    connect: async (fromId, toId) => changeMarkdownThread(directory, fromId, toId, "connect"),
    disconnect: async (fromId, toId) => changeMarkdownThread(directory, fromId, toId, "disconnect"),
    delete(id) {
      moveMarkdownToDeletionPile(directory, id);
      return true;
    },
    listDeletionPile: () => listDeletionPile(directory),
    restoreDeleted: (id, point) => restoreMarkdownFromDeletionPile(directory, layoutDirectory, id, point),
  };
  const card = (map, note) => map.notes.find(label => label.parent.dataset.note === note.id);
  function threadPath(map) {
    const links = splitLinks(map.authoredStrokes()[1].path);
    assert.equal(links.length, seedNoteThreads.length + 1);
    const path = links.at(-1);
    assert.ok(onEdge(path[0], cardRect(map, card(map, source))));
    assert.ok(onEdge(path.at(-1), cardRect(map, card(map, target))));
    return path;
  }
  function assertSamePath(map, expected) {
    const actual = threadPath(map);
    assert.equal(actual.length, expected.length);
    actual.forEach(([command, ...points], index) => {
      assert.equal(command, expected[index][0]);
      near(points, expected[index].slice(1));
    });
  }

  let map = openMap(true, bridge, notes);
  const from = card(map, source);
  const to = card(map, target);
  from.click();
  assert.equal(map.connectNote.hidden, false);
  assert.equal(map.noteThreads.hidden, true);
  await map.connectNote.click();
  map.finish();
  assert.equal(map.panel.hidden, true);
  assert.equal(from.classList.contains("is-thread-source"), true);
  assert.match(map.threadInstruction.textContent, /Spare lantern/);
  const ground = map.project(0, 0);
  map.send("pointermove", ...ground);
  map.paint();
  const ghost = () => map.strokes.find(stroke => stroke.dash.length)?.path;
  assert.ok(onEdge(ghost()[0], cardRect(map, from)));
  near(ghost().at(-1).slice(1), [0, 0]);
  map.send("pointermove", ...map.project(30, -20));
  map.paint();
  near(ghost().at(-1).slice(1), [30, -20]);
  await from.click();
  assert.deepEqual(readNoteThreads(directory), seedNoteThreads);
  map.key("Escape");
  map.paint();
  assert.equal(from.classList.contains("is-thread-source"), false);
  assert.equal(map.threadControls.hidden, true);
  assert.equal(ghost(), undefined);

  const connection = frameControl(from);
  assert.equal(connection.attributes["aria-label"], "Connect Spare lantern");
  map.overview.click();
  map.paint();
  map.send("pointerdown", ...map.project(0, 0));
  map.send("pointerup", ...map.project(0, 0));
  map.paint();
  assert.equal(map.board.dataset.showFrame, "false");
  map.send("pointerdown", ...map.project(0, 0), { target: connection });
  assert.equal(map.threadControls.hidden, true);
  from.focus();
  map.paint();
  assert.equal(map.board.dataset.showFrame, "true");

  const { x, y, width, height } = cardRect(map, from);
  const dot = [x + width / 2, y + height];
  const point = map.project(...dot);
  const view = map.project(0, 0);
  assert.equal(map.send("pointerdown", ...point, { target: connection }).prevented, true);
  map.send("pointerup", ...point, { target: connection });
  const bounds = map.board.getBoundingClientRect();
  connection.click({ detail: 1, clientX: bounds.left + point[0], clientY: bounds.top + point[1] });
  map.paint();
  assert.equal(map.panel.hidden, true);
  assert.equal(map.editor.current, undefined);
  assert.equal(map.threadControls.hidden, false);
  assert.equal(map.board.dataset.showFrame, "false");
  near(map.project(0, 0), view);
  map.send("pointermove", ...view);
  map.paint();
  near(ghost()[0].slice(1), dot);
  near(ghost().at(-1).slice(1), [0, 0]);
  const destination = center(to);
  to.focus();
  map.paint();
  assert.ok(onEdge(ghost().at(-1), cardRect(map, to)));
  map.send("pointermove", ...destination, { target: to });
  map.paint();
  const preview = ghost();
  assert.ok(onEdge(preview.at(-1), cardRect(map, to)));
  assert.equal(to.classList.contains("is-thread-target"), true);
  assert.deepEqual(readNoteThreads(directory), seedNoteThreads);
  map.send("pointerdown", ...destination, { target: to });
  map.send("pointerup", ...destination, { target: to });
  await new Promise(setImmediate);
  map.finish();
  assert.equal(map.panel.hidden, true);
  assert.equal(from.classList.contains("is-thread-source"), false);
  assert.equal(to.classList.contains("is-thread-target"), false);
  assert.equal(ghost(), undefined);
  assert.deepEqual(readNoteThreads(directory), [...seedNoteThreads, thread]);
  let path = threadPath(map);
  assert.deepEqual(path, preview);

  for (const [note, end] of [[from, [310, 184]], [to, [110, 237]]]) {
    const start = center(note);
    const position = map.project(...map.islandPoint(note === from ? 0 : 1, ...end));
    map.send("pointerdown", ...start, { target: note });
    map.send("pointermove", ...position, { target: note, shiftKey: true });
    map.send("pointerup", ...position, { target: note, shiftKey: true });
    map.finish();
    near(center(note), position);
    const moved = threadPath(map);
    assert.notDeepEqual(moved, path);
    path = moved;
  }
  assert.deepEqual(readNoteThreads(directory), [...seedNoteThreads, thread]);
  await new Promise(setImmediate);
  map = openMap(true, bridge, notes);
  assertSamePath(map, path);

  card(map, target).click();
  await map.connectNote.click();
  map.finish();
  await card(map, source).click();
  assert.match(map.threadInstruction.textContent, /already have a thread/);
  map.key("Escape");

  for (const endpoint of [target, source]) {
    card(map, endpoint).click();
    await map.deleteNote.click();
    map.finish();
    assert.equal(card(map, endpoint), undefined);
    assert.equal(map.links().length, seedNoteThreads.length * 2);
    assert.deepEqual(readNoteThreads(directory), [...seedNoteThreads, thread]);

    map = openMap(true, bridge, notes);
    assert.equal(card(map, endpoint), undefined);
    assert.equal(map.links().length, seedNoteThreads.length * 2);
    map.key("Escape");
    await map.openPile.click();
    await map.pileList.children[0].querySelector("button").click();
    map.closePile.click();
    map.closeSettings.click();
    map.finish();
    assertSamePath(map, path);
  }
  assertSamePath(openMap(true, bridge, notes), path);

  const samples = sampleLink(threadPath(map));
  const nearThread = shifted(map.project(...samples[Math.floor(samples.length / 2)]), 0, 5);
  const viewOrigin = map.project(0, 0);
  map.send("pointermove", ...nearThread);
  map.paint();
  assert.equal(map.board.dataset.overThread, "true");
  const selectThread = () => {
    map.send("pointerdown", ...nearThread);
    map.send("pointerup", ...nearThread);
    map.paint();
    assert.equal(map.threadActions.hidden, false);
    assert.equal(map.panel.hidden, true);
    assert.deepEqual(map.selectedThread.children.map(element => element.textContent), ["Spare lantern", "↔", "Night crossing"]);
    assert.equal(map.selectedThread.firstElementChild.focused, true);
    assert.deepEqual(map.strokes.find(stroke => stroke.color === "#e3a389" && stroke.path[0][0] === "start").path,
      threadPath(map));
    near(map.project(0, 0), viewOrigin);
  };
  selectThread();
  assert.ok(map.key("Delete", map.disconnectThread).defaultPrevented);
  await new Promise(setImmediate);
  const prompt = confirmPrompt(map);
  assert.equal(prompt.dialog.open, true);
  assert.match(prompt.message.textContent, /Spare lantern.*Night crossing/);
  assert.equal(prompt.accept.textContent, "Disconnect");
  assert.equal(prompt.cancel.focused, true);
  assert.ok(!map.key("Escape", prompt.cancel).defaultPrevented);
  assert.notEqual(map.settings.open, true);
  prompt.cancel.click();
  await new Promise(setImmediate);
  assert.equal(prompt.dialog.open, false);
  assertSamePath(map, path);
  map.key("Escape");
  map.paint();
  assert.equal(map.threadActions.hidden, true);
  assertSamePath(map, path);

  map.send("pointermove", ...shifted(nearThread, 0, 22));
  map.paint();
  assert.equal(map.board.dataset.overThread, "false");
  selectThread();
  map.key("Delete", map.disconnectThread);
  await new Promise(setImmediate);
  prompt.accept.click();
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  map.finish();
  assert.equal(map.threadActions.hidden, true);
  assert.equal(map.notes.length, 62);
  assert.equal(map.links().length, seedNoteThreads.length * 2);
  near(map.project(0, 0), viewOrigin);
  assert.deepEqual(readNoteThreads(directory), seedNoteThreads);
  map = openMap(true, bridge, notes);
  assert.equal(map.links().length, seedNoteThreads.length * 2);
  assert.ok(card(map, source));
  assert.ok(card(map, target));

  changeMarkdownThread(directory, source.id, target.id, "connect");
  map = openMap(true, bridge, notes);
  card(map, source).click();
  map.finish();
  assert.equal(map.noteThreads.hidden, false);
  const peer = map.noteThreadList.querySelector("button");
  assert.equal(peer.textContent, "Night crossing");
  map.noteThreads.open = true;
  await peer.click();
  map.finish();
  assert.equal(map.panel.hidden, false);
  assert.equal(map.editor.current.id, source.id);
  assert.equal(map.noteThreads.hidden, true);
  assert.deepEqual(readNoteThreads(directory), seedNoteThreads);
});

test("stars items in one World and jumps to them through the saved editor flow", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-map-favorites-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const worlds = new WorldStore(directory);
  const first = worlds.state.activeId;
  const paths = worlds.directories(first);
  const headline = createMarkdown(paths.notebook, paths.layout, { x: -420, y: 180, regionId: null },
    "---\nloci-kind: headline\n---\n# Ferry crossing");
  const note = createMarkdown(paths.notebook, paths.layout, { x: 560, y: -240, regionId: null }, "# Lantern signal");
  worlds.create(first, "Other World");
  const second = worlds.state.activeId;
  let failWrite = false;

  function open(id = first) {
    const { layout, notebook } = worlds.directories(id);
    return openMap(true, {
      load() {
        const placements = readPrototypeLayout(layout);
        return { boardTitles: [], layout: placements, notes: loadMarkdownNotes(notebook, placements, false),
          threads: [], favorites: readPrototypeFavorites(layout) };
      },
      async setNoteFavorite(noteId, favorite) {
        if (failWrite) throw new Error("Favorites file unavailable");
        setPrototypeFavorite(layout, noteId, favorite);
      },
    }, {
      async delete(noteId) { moveMarkdownToDeletionPile(notebook, noteId); return true; },
      listDeletionPile: () => listDeletionPile(notebook),
      restoreDeleted: (noteId, point) => restoreMarkdownFromDeletionPile(notebook, layout, noteId, point, false),
    });
  }

  const card = (map, id) => map.notes.find(label => label.parent.dataset.note === id);
  const titles = map => map.favoritesList.children.map(row => row.children[0].textContent);
  let map = open();
  assert.equal(map.favoritesButton.hidden, false);
  assert.equal(map.favoritesEmpty.hidden, false);
  card(map, headline.id).click();
  assert.equal(map.favoriteNote.attributes["aria-pressed"], "false");
  await map.favoriteNote.click();
  assert.equal(map.favoriteNote.attributes["aria-pressed"], "true");
  assert.deepEqual(titles(map), ["Ferry crossing"]);
  map.key("Escape", map.panel);
  await new Promise(setImmediate);
  map.finish();
  card(map, note.id).click();
  failWrite = true;
  await map.favoriteNote.click();
  assert.equal(map.favoriteNote.attributes["aria-pressed"], "false");
  assert.match(map.status.textContent, /favorite could not be saved/i);
  failWrite = false;
  await map.favoriteNote.click();
  assert.deepEqual(titles(map), ["Ferry crossing", "Lantern signal"]);
  assert.deepEqual(titles(open(second)), []);
  const moved = savePrototypeNote(paths.layout, headline.id, { x: -740, y: 365, regionId: null });
  setPrototypeFavorite(paths.layout, headline.id, true);
  assert.deepEqual(readPrototypeFavorites(paths.layout), [headline.id, note.id]);

  map = open();
  const departure = map.unproject(480, 320);
  const departureZoom = map.zoom();
  assert.deepEqual(titles(map), ["Ferry crossing", "Lantern signal"]);
  map.favoritesButton.click();
  await map.favoritesList.children[0].children[0].click();
  map.finish();
  assert.equal(map.editor.current.id, headline.id);
  assert.equal(map.favoritesMenu.open, false);
  assert.ok(map.zoom() > departureZoom);
  near(center(card(map, headline.id)), [480, 320]);
  near(map.unproject(480, 320), [moved.x, moved.y]);

  const renamed = "---\nloci-kind: headline\n---\n# Night crossing";
  saveMarkdown(paths.notebook, headline.id, headline.markdown, renamed);
  map.editor.update(headline.id, renamed);
  assert.deepEqual(titles(map), ["Night crossing", "Lantern signal"]);
  map.favoritesButton.click();
  map.editor.finish = async () => false;
  await map.favoritesList.children[1].children[0].click();
  assert.equal(map.editor.current.id, headline.id);
  assert.equal(map.favoritesMenu.open, true);
  map.editor.finish = async () => true;
  await map.favoritesList.children[1].children[0].click();
  map.finish();
  assert.equal(map.editor.current.id, note.id);
  await map.favoriteNote.click();
  assert.deepEqual(titles(map), ["Night crossing"]);
  map.key("Escape", map.panel);
  await new Promise(setImmediate);
  map.finish();
  near(map.unproject(480, 320), departure);
  assert.equal(map.zoom(), departureZoom);

  card(map, headline.id).click();
  await map.deleteNote.click();
  map.finish();
  assert.deepEqual(titles(map), []);
  map.key("Escape");
  await map.openPile.click();
  await map.pileList.children[0].children[1].children[0].click();
  assert.deepEqual(titles(map), ["Night crossing"]);
  map.closePile.click();
  map.closeSettings.click();
  map.favoritesButton.click();
  await map.favoritesList.children[0].children[1].click();
  assert.deepEqual(readPrototypeFavorites(paths.layout), []);
  assert.equal(map.favoritesEmpty.hidden, false);
});

test("Delete prompts for the focused map item and leaves text editing to the editor", async () => {
  const prompts = [];
  let confirmed = false;
  const map = openMap(true, undefined, { delete: async id => { prompts.push(id); return confirmed; } });
  const card = map.notes[0];
  const id = card.parent.dataset.note;
  assert.ok(!map.key("Delete").defaultPrevented);
  assert.ok(!map.key("Delete", card, { repeat: true }).defaultPrevented);
  assert.ok(map.key("Delete", card).defaultPrevented);
  await new Promise(setImmediate);
  assert.deepEqual(prompts, [id]);
  assert.equal(map.panel.hidden, true);
  assert.ok(map.notes.includes(card));
  card.click();
  const title = new Element("input");
  const body = new Element("div");
  body.isContentEditable = true;
  map.panel.append(title, body);
  for (const field of [title, body]) assert.ok(!map.key("Delete", field).defaultPrevented);
  assert.ok(!map.key("Delete", map.panel, { isComposing: true }).defaultPrevented);
  assert.deepEqual(prompts, [id]);
  confirmed = true;
  map.key("Delete", map.panel);
  await new Promise(setImmediate);
  assert.deepEqual(prompts, [id, id]);
  assert.equal(map.panel.hidden, true);
  assert.ok(!map.notes.includes(card));
  const other = map.notes[0];
  map.editor.flush = () => assert.fail("A focused card has no open editor to flush.");
  assert.ok(map.key("Delete", other).defaultPrevented);
  await new Promise(setImmediate);
  assert.deepEqual(prompts, [id, id, other.parent.dataset.note]);
  assert.ok(!map.notes.includes(other));
});

test("confirms deletion, restores saved placement and threads, and requires confirmation for permanent removals", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-map-notes-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const placement = { x: 190, y: 176, regionId: "1" };
  const [seed] = seedNotes;
  savePrototypeNote(layoutDirectory, seed.id, placement);
  const authored = createMarkdown(directory, layoutDirectory, { x: 0, y: 30, regionId: null, inLimbo: true }, "# New draft");
  const bridge = {
    load() {
      const layout = readPrototypeLayout(layoutDirectory);
      return { layout, notes: loadMarkdownNotes(directory, layout), threads: readNoteThreads(directory) };
    },
  };
  let confirmed = false;
  let purgeConfirmed = false;
  let emptyConfirmed = false;
  let prompts = 0;
  const notes = {
    delete(id) {
      ++prompts;
      if (confirmed) moveMarkdownToDeletionPile(directory, id);
      return confirmed;
    },
    listDeletionPile: () => listDeletionPile(directory),
    restoreDeleted: (id, point) => restoreMarkdownFromDeletionPile(directory, layoutDirectory, id, point),
    purgeDeleted: id => purgeDeletedMarkdown(directory, id, () => purgeConfirmed),
    emptyDeletionPile: () => emptyDeletionPile(directory, () => emptyConfirmed),
  };
  const map = openMap(true, bridge, notes);
  const card = map.notes.find(note => note.parent.dataset.note === seed.id);
  assert.equal(map.notes.length, 61);
  assert.equal(map.links().length / 2, 7);
  map.key("Escape");
  assert.equal(map.openPile.disabled, false);
  await map.openPile.click();
  assert.equal(map.pile.open, true);
  assert.equal(map.emptyPile.disabled, true);
  map.closePile.click();
  map.closeSettings.click();
  near(center(card), map.project(...map.islandPoint(1, placement.x, placement.y)));

  card.click();
  assert.equal(map.editor.current.id, seed.id);
  assert.equal(map.editor.current.markdown, seed.markdown);
  assert.equal(map.noteActions.hidden, false);
  assert.equal(map.noteActions.open, false);
  map.noteActions.open = true;
  map.editor.flush = async () => false;
  await map.deleteNote.click();
  assert.equal(map.panel.hidden, false);
  assert.ok(map.notes.includes(card));
  assert.equal(prompts, 0);
  assert.equal(listDeletionPile(directory).length, 0);

  map.editor.flush = async () => true;
  await map.deleteNote.click();
  assert.equal(prompts, 1);
  assert.equal(map.panel.hidden, false);
  assert.ok(map.notes.includes(card));
  assert.equal(listDeletionPile(directory).length, 0);

  const edited = "# Revised landing\n\nThe gangway is open.\n";
  confirmed = true;
  map.editor.flush = async () => saveMarkdown(directory, seed.id, seed.markdown, edited).kind === "saved";
  await map.deleteNote.click();
  map.finish();
  assert.equal(map.panel.hidden, true);
  assert.equal(map.notes.includes(card), false);
  assert.equal(map.links().length / 2, 6);
  assert.equal(map.openPile.disabled, false);
  assert.equal(readFileSync(join(directory, "deletion-pile", `${seed.id}.md`), "utf8"), edited);

  const reopened = openMap(true, bridge, notes);
  assert.equal(reopened.notes.some(note => note.parent.dataset.note === seed.id), false);
  reopened.key("Escape");
  await reopened.openPile.click();
  assert.equal(reopened.pileList.children[0].children[0].textContent, "Revised landing");
  assert.equal(reopened.emptyPile.disabled, false);
  await reopened.pileList.children[0].querySelector("button").click();
  reopened.closePile.click();
  reopened.closeSettings.click();
  reopened.finish();
  const restored = reopened.notes.find(note => note.parent.dataset.note === seed.id);
  assert.equal(restored.title, "Revised landing");
  near(center(restored), reopened.project(...reopened.islandPoint(1, placement.x, placement.y)));
  assert.equal(reopened.links().length / 2, 7);

  const secondDraft = createMarkdown(directory, layoutDirectory, placement, "# Other draft");
  moveMarkdownToDeletionPile(directory, authored.id);
  moveMarkdownToDeletionPile(directory, secondDraft.id);
  const beforePurge = openMap(true, bridge, notes);
  beforePurge.key("Escape");
  await beforePurge.openPile.click();
  assert.equal(beforePurge.pileList.children[0].children[0].textContent, "New draft");
  const deleteFromPile = beforePurge.pileList.children[0].children[1].children[1];
  await deleteFromPile.click();
  assert.equal(beforePurge.pileList.children.length, 2);
  assert.equal(listDeletionPile(directory).length, 2);
  purgeConfirmed = true;
  await deleteFromPile.click();
  assert.equal(beforePurge.pileList.children.length, 1);
  assert.deepEqual(listDeletionPile(directory), [secondDraft]);
  await beforePurge.emptyPile.click();
  assert.deepEqual(listDeletionPile(directory), [secondDraft]);
  emptyConfirmed = true;
  await beforePurge.emptyPile.click();
  assert.equal(beforePurge.emptyPile.disabled, true);
  assert.equal(beforePurge.pileStatus.textContent, "The deletion pile is empty.");
  const final = openMap(true, bridge, notes);
  assert.equal(final.notes.some(note => note.parent.dataset.note === seed.id), true);
  assert.equal(final.notes.some(note => note.parent.dataset.note === authored.id), false);
  assert.equal(final.notes.some(note => note.parent.dataset.note === secondDraft.id), false);
  assert.equal(final.links().length / 2, 7);
});

function openNotebookMap(t, prefix, placements, storage = {}) {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const notebook = join(directory, "notebook");
  const ids = placements.map(([x, y, markdown]) => createMarkdown(notebook, layoutDirectory, { x, y, regionId: null }, markdown).id);
  const map = openMap(true, {
    load() {
      const layout = readPrototypeLayout(layoutDirectory);
      return { boardTitles: [], notes: loadMarkdownNotes(notebook, layout, false), layout, threads: [] };
    },
  }, {
    create: async (placement, markdown) => createMarkdown(notebook, layoutDirectory, placement, markdown),
    importImage: async (bytes, size) => importNoteImage(notebook, bytes, size),
    readImage: async name => readNoteImage(notebook, name),
    ...storage,
  });
  const card = id => map.notes.find(note => note.parent.dataset.note === id);
  return { map, ids, card, layoutDirectory, notebook };
}

// File writes finish on their own schedule, so wait for the result and then let the map release its paste lock.
async function waitFor(check) {
  for (let turn = 0; turn < 1000 && !check(); turn++) await new Promise(setImmediate);
  assert.ok(check(), "The awaited map change did not happen.");
  for (let turn = 0; turn < 3; turn++) await new Promise(setImmediate);
}

test("a selection box, Ctrl+click and Ctrl+A choose several items that move and delete together", async t => {
  const deleted = [];
  const { map, ids, card } = openNotebookMap(t, "loci-selection-", [
    [220, -280, "# Harbor\n\nTide tables."], [480, -280, "# Market\n\nOpening hours."], [380, 260, "# Ferry\n\nTimetable."],
  ], { deleteMany: async list => { deleted.push([...list].sort()); return list.filter(id => id !== ids[2]); } });
  const [harbor, market, ferry] = ids.map(card);

  map.send("pointerdown", ...map.project(120, -380));
  map.send("pointermove", ...map.project(580, -200));
  map.paint();
  const box = selectionBox(map);
  assert.equal(box.hidden, false);
  near([parseFloat(box.style.left), parseFloat(box.style.top)], map.project(120, -380));
  assert.deepEqual(grouped(map), ["Harbor", "Market"]);
  map.send("pointerup", ...map.project(580, -200));
  map.paint();
  assert.equal(box.hidden, true);
  assert.deepEqual(grouped(map), ["Harbor", "Market"]);

  const before = [harbor, market, ferry].map(center);
  map.send("pointerdown", ...before[0], { target: harbor });
  map.send("pointermove", before[0][0] + 30, before[0][1] + 40);
  map.send("pointerup", before[0][0] + 30, before[0][1] + 40);
  map.paint();
  near(center(harbor), shifted(before[0], 30, 40));
  near(center(market), shifted(before[1], 30, 40));
  near(center(ferry), before[2]);
  assert.deepEqual(grouped(map), ["Harbor", "Market"]);

  map.send("pointerdown", ...center(ferry), { target: ferry, ctrlKey: true });
  map.send("pointerup", ...center(ferry), { ctrlKey: true });
  assert.deepEqual(grouped(map), ["Ferry", "Harbor", "Market"]);
  map.send("pointerdown", ...center(harbor), { target: harbor, ctrlKey: true });
  map.send("pointerup", ...center(harbor), { ctrlKey: true });
  assert.deepEqual(grouped(map), ["Ferry", "Market"]);
  map.paint();

  map.send("pointerdown", ...center(market), { target: market });
  map.send("pointerup", ...center(market));
  map.paint();
  assert.deepEqual(grouped(map), []);
  assert.equal(market.parent.dataset.selected, "");
  assert.equal(map.panel.hidden, true);

  assert.ok(map.key("a", map.board, { ctrlKey: true }).defaultPrevented);
  assert.deepEqual(grouped(map), ["Ferry", "Harbor", "Market"]);
  assert.ok(map.key("Escape").defaultPrevented);
  assert.deepEqual(grouped(map), []);
  map.key("a", map.board, { ctrlKey: true });
  assert.ok(map.key("Delete").defaultPrevented);
  await waitFor(() => map.notes.length === 1);
  assert.deepEqual(deleted, [[...ids].sort()]);
  assert.deepEqual(map.notes.map(note => note.title), ["Ferry"]);
  assert.match(map.status.textContent, /Some notes/);
});

test("Alt starts a selection box over a board and Shift adds to the selection", async t => {
  const { map, ids, card } = openNotebookMap(t, "loci-selection-board-", [
    [240, -250, "# Harbor\n\nTide tables."], [400, -250, "# Market\n\nOpening hours."], [450, 250, "# Ferry\n\nTimetable."],
  ]);
  const [harbor, market, ferry] = ids.map(card);
  const boardBefore = [harbor, market].map(center);
  const gap = (cardRect(map, harbor).x + cardRect(map, harbor).width + cardRect(map, market).x) / 2;
  const start = map.project(gap, -250);
  map.send("pointerdown", ...start, { altKey: true });
  map.send("pointermove", start[0] + 20, start[1] + 20, { altKey: true });
  map.send("pointerup", start[0] + 20, start[1] + 20, { altKey: true });
  map.paint();
  [harbor, market].forEach((note, index) => near(center(note), boardBefore[index]));
  assert.equal(market.parent.dataset.selected, "");

  map.send("pointerdown", ...map.project(380, 180), { shiftKey: true });
  map.send("pointermove", ...map.project(560, 330), { shiftKey: true });
  map.send("pointerup", ...map.project(560, 330), { shiftKey: true });
  map.paint();
  assert.deepEqual(grouped(map), ["Ferry", "Market"]);
});

test("copies the selection and pastes notes, outside text and images at the pointer", async t => {
  const copies = [];
  const pastes = [];
  const { map, ids, card, layoutDirectory, notebook } = openNotebookMap(t, "loci-clipboard-", [
    [220, -280, "# Harbor\n\nTide tables."], [520, -280, "# Market\n\nOpening hours."],
  ], {
    copyToClipboard: async content => { copies.push(content); },
    pasteFromClipboard: async () => pastes.shift() ?? null,
  });
  const [harbor] = ids.map(card);
  assert.ok(!map.key("c", map.board, { ctrlKey: true }).defaultPrevented);

  map.send("pointerdown", ...center(harbor), { target: harbor });
  map.send("pointerup", ...center(harbor));
  assert.ok(map.key("c", harbor, { ctrlKey: true }).defaultPrevented);
  await waitFor(() => copies.length === 1);
  assert.deepEqual(JSON.parse(JSON.stringify(copies[0])), {
    text: "# Harbor\n\nTide tables.", notes: [{ markdown: "# Harbor\n\nTide tables.", x: 0, y: 0 }],
  });
  assert.equal(map.snapStatus.textContent, "Copied");

  map.key("a", map.board, { ctrlKey: true });
  map.key("c", map.board, { ctrlKey: true });
  await waitFor(() => copies.length === 2);
  const pair = copies[1];
  assert.equal(pair.notes.length, 2);
  const copied = title => pair.notes.find(note => note.markdown.startsWith(title));
  near([copied("# Market").x - copied("# Harbor").x, copied("# Market").y - copied("# Harbor").y], [300, 0]);
  assert.deepEqual(pair.text.split("\n\n# ").length, 2);

  const created = () => {
    const layout = readPrototypeLayout(layoutDirectory);
    return loadMarkdownNotes(notebook, layout, false).filter(note => !ids.includes(note.id))
      .map(note => ({ ...note, placement: layout.notes[note.id] }));
  };
  pastes.push({ kind: "notes", notes: pair.notes });
  map.send("pointermove", ...map.project(-350, 300));
  assert.ok(map.key("v", map.board, { ctrlKey: true }).defaultPrevented);
  await waitFor(() => grouped(map).length === 2);
  let pasted = created();
  assert.equal(pasted.length, 2);
  const pastedHarbor = pasted.find(note => note.markdown.startsWith("# Harbor")).placement;
  const pastedMarket = pasted.find(note => note.markdown.startsWith("# Market")).placement;
  near([pastedMarket.x - pastedHarbor.x, pastedMarket.y - pastedHarbor.y], [300, 0]);
  near([(pastedMarket.x + pastedHarbor.x) / 2, pastedHarbor.y], [-350, 300]);
  assert.equal(grouped(map).length, 2);

  pastes.push({ kind: "text", text: "Buy rope" });
  map.send("pointermove", ...map.project(-450, -300));
  map.key("v", map.board, { ctrlKey: true });
  await waitFor(() => created().some(note => note.markdown === "Buy rope"));
  pasted = created();
  const rope = pasted.find(note => note.markdown === "Buy rope");
  near([rope.placement.x, rope.placement.y], [-450, -300]);
  assert.equal(card(rope.id).parent.dataset.selected, "");

  pastes.push({ kind: "images", images: [{ bytes: Uint8Array.from(sampleImage).buffer, type: "image/png", name: "Pasted image" }] });
  map.key("v", map.board, { ctrlKey: true });
  await waitFor(() => created().some(note => /^!\[Pasted image\]\(\.\.\/images\//.test(note.markdown)));

  map.key("v", map.board, { ctrlKey: true });
  await waitFor(() => map.snapStatus.textContent === "Nothing to paste");
  assert.equal(map.snapStatus.textContent, "Nothing to paste");
  const field = new Element("input");
  assert.ok(!map.key("v", field, { ctrlKey: true }).defaultPrevented);
});

test("shows desktop confirmations in Loci's own prompt, one at a time, with Cancel focused", async () => {
  const map = openMap(true);
  const prompt = confirmPrompt(map);
  assert.equal(prompt.dialog.className, "map-dialog");
  const first = map.askPrompt({
    title: "Delete note", message: "Move this note to the deletion pile?",
    detail: "You can restore it from the deletion pile.", confirm: "Delete",
  });
  const second = map.askPrompt({ title: "Empty deletion pile", message: "Permanently delete all 3 notes?", confirm: "Empty" });
  await new Promise(setImmediate);
  assert.equal(prompt.dialog.open, true);
  assert.equal(prompt.message.textContent, "Move this note to the deletion pile?");
  assert.equal(prompt.detail.hidden, false);
  assert.equal(prompt.accept.textContent, "Delete");
  assert.equal(prompt.cancel.focused, true);
  assert.ok(!map.key("Delete").defaultPrevented);

  prompt.accept.click();
  assert.equal(await first, true);
  await new Promise(setImmediate);
  assert.equal(prompt.dialog.open, true);
  assert.equal(prompt.message.textContent, "Permanently delete all 3 notes?");
  assert.equal(prompt.detail.hidden, true);
  prompt.dialog.listeners.get("cancel")({ preventDefault() {} });
  assert.equal(await second, false);
  assert.equal(prompt.dialog.open, false);
});
