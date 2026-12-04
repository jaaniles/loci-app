interface GestureBase {
  pointerId: number;
  start: Point;
  last: Point;
  moved: boolean;
}

interface PanGesture extends GestureBase {
  kind: "pan";
  // A Ctrl press on a note that does not move toggles that note in the selection.
  toggle?: MapNote;
}

interface MarqueeGesture extends GestureBase {
  kind: "marquee";
  // The box keeps its world anchor if the camera zooms during the drag.
  origin: Point;
  base: MapNote[];
}

interface GroupGesture extends GestureBase {
  kind: "group";
  note: MapNote;
  members: Set<MapNote>;
  grabbedAt: Point;
  delta: Point;
}

interface PlacementGesture extends GestureBase {
  skipSnapping: boolean;
  snaps: PlacementSnaps;
}

interface NoteGesture extends PlacementGesture {
  kind: "note";
  offset: Point;
  note: MapNote;
  position: Point;
  editTitle: boolean;
  // The checkbox of a list item pressed at the start of the gesture.
  toggleItem?: number;
  wasSelected: boolean;
  region: MapRegion | undefined;
  targetBoard?: MapCluster;
  order?: string[];
}

interface ResizeGesture extends GestureBase {
  kind: "resize";
  handle: FrameHandle;
  note: MapNote;
  bounds: LinkRect;
  startPoint: Point;
  scale: number;
  passageSize?: NoteImageSize;
  // The face before a side drag, restored when the drag is canceled.
  face: MapNoteFace;
  // A shape resizes its own width and height instead of its scale.
  shapeSize?: NoteImageSize;
  width?: number;
  position: Point;
  targets: LinkRect[];
  skipSnapping: boolean;
  snap?: ResizeGuide;
}

interface IslandGesture extends PlacementGesture {
  kind: "island";
  offset: Point;
  region: MapRegion;
  position: Point;
  thread?: MapLink;
}

interface BoardGesture extends PlacementGesture {
  kind: "board";
  cluster: MapCluster;
  grabbedAt: Point;
  position: Point;
  thread?: MapLink;
}

interface ThreadGesture extends GestureBase {
  kind: "thread";
  thread: MapLink;
}

interface GuidedZoom {
  kind: "guided";
  from: Camera;
  to: Camera;
  started: number | undefined;
}

interface WheelZoom {
  kind: "wheel";
  to: Camera;
  direction: number;
  lastFrame: number | undefined;
}

interface BoardSnap {
  time: number;
  travel: number;
}

type ZoomTransition = GuidedZoom | WheelZoom;

interface CaptureMenu {
  region: MapRegion | undefined;
  offset: Point;
  cluster?: MapCluster;
}

interface ThreadSelection {
  source: MapNote;
  fromPoint: boolean;
  peers: Set<MapNote>;
  saving: boolean;
  pointer?: Point;
  focused?: MapNote;
  highlighted?: MapNote;
  preview?: { target: MapNote; routes: MapLinkRoutes; path: Point[] };
  // Set while the writer drags the thread out of the frame's connection dot.
  drag?: { pointerId: number; start: Point; moved: boolean };
}

interface NoteCard {
  element: HTMLElement;
  label: HTMLButtonElement;
  handles: Map<FrameHandle, HTMLElement>;
  connection: HTMLButtonElement;
  resizeHandle: HTMLElement;
  widthHandle: HTMLElement;
  passageToggle: HTMLButtonElement;
  heading: HTMLElement;
  excerpt: HTMLElement;
  image: HTMLImageElement;
  detail: HTMLElement;
}

type ImageDropTarget = MapNote | "editor" | "map";

interface NewMapNote {
  markdown: string;
  offset?: Point;
  style?: Omit<ClipboardNote, "markdown" | "x" | "y">;
}
const imageGhostSize: NoteImageSize = { width: 240, height: 150 };

function mapElements(board: HTMLElement) {
  const canvas = board.querySelector<HTMLCanvasElement>("#map-drawing");
  const labels = board.querySelector<HTMLElement>("#map-labels");
  const overviewButton = board.querySelector<HTMLButtonElement>('[data-zoom="overview"]');
  const limboButton = board.querySelector<HTMLButtonElement>('[data-zoom="limbo"]');
  const zoomLevel = board.querySelector<HTMLOutputElement>("#map-scale");
  const actions = board.querySelector<HTMLElement>("#map-actions");
  const captureInput = board.querySelector<HTMLTextAreaElement>("#capture-input");
  const newNoteButton = board.querySelector<HTMLButtonElement>("#new-note");
  const newHeadlineButton = board.querySelector<HTMLButtonElement>("#new-headline");
  const newImageButton = board.querySelector<HTMLButtonElement>("#new-image");
  const mapImageInput = board.querySelector<HTMLInputElement>("#map-image-input");
  const imageDropGhost = board.querySelector<HTMLElement>("#image-drop-ghost");
  const notePanel = board.querySelector<HTMLElement>("#open-note");
  const noteTitle = board.querySelector<HTMLElement>("#open-note-title");
  const noteBody = board.querySelector<HTMLElement>("#open-note-body");
  const favoriteButton = board.querySelector<HTMLButtonElement>("#favorite-note");
  const favoritesButton = board.querySelector<HTMLButtonElement>("#open-favorites");
  const favoritesMenu = board.querySelector<HTMLElement>("#favorites-menu");
  const favoritesList = board.querySelector<HTMLUListElement>("#favorites-list");
  const favoritesEmpty = board.querySelector<HTMLElement>("#favorites-empty");
  const noteActions = board.querySelector<HTMLDetailsElement>("#more-note-actions");
  const connectButton = board.querySelector<HTMLButtonElement>("#connect-note");
  const noteThreads = board.querySelector<HTMLDetailsElement>("#note-threads");
  const noteThreadList = board.querySelector<HTMLElement>("#note-thread-list");
  const threadControls = board.querySelector<HTMLElement>("#thread-controls");
  const threadInstruction = board.querySelector<HTMLElement>("#thread-instruction");
  const cancelThreadButton = board.querySelector<HTMLButtonElement>("#cancel-thread");
  const threadActions = board.querySelector<HTMLElement>("#thread-actions");
  const selectedThreadLabel = board.querySelector<HTMLElement>("#selected-thread");
  const disconnectButton = board.querySelector<HTMLButtonElement>("#disconnect-thread");
  const deleteButton = board.querySelector<HTMLButtonElement>("#delete-note");
  const settingsDialog = board.querySelector<HTMLDialogElement>("#settings");
  const closeSettings = board.querySelector<HTMLButtonElement>("#close-settings");
  const createFromSettings = board.querySelector<HTMLButtonElement>("#settings-create-note");
  const exitButton = board.querySelector<HTMLButtonElement>("#exit-loci");
  const pileButton = board.querySelector<HTMLButtonElement>("#open-deletion-pile");
  const pileDialog = board.querySelector<HTMLDialogElement>("#deletion-pile");
  const status = board.querySelector<HTMLElement>("#map-status");
  if (!canvas || !labels || !overviewButton || !limboButton || !zoomLevel || !actions || !captureInput || !newNoteButton
    || !newHeadlineButton || !newImageButton || !mapImageInput || !imageDropGhost
    || !notePanel || !noteTitle || !noteBody || !noteActions || !connectButton || !noteThreads || !noteThreadList
    || !favoriteButton || !favoritesButton || !favoritesMenu || !favoritesList || !favoritesEmpty
    || !threadControls || !threadInstruction || !cancelThreadButton || !threadActions || !selectedThreadLabel
    || !disconnectButton || !deleteButton
    || !settingsDialog || !closeSettings || !createFromSettings || !exitButton || !pileButton || !pileDialog || !status) {
    throw new Error("The Loci map is missing its rendering elements.");
  }
  return {
    canvas, labels, overviewButton, limboButton, zoomLevel, actions, captureInput, newNoteButton,
    newHeadlineButton, newImageButton, mapImageInput, imageDropGhost,
    notePanel, noteTitle, noteBody, noteActions, connectButton, noteThreads, noteThreadList,
    favoriteButton, favoritesButton, favoritesMenu, favoritesList, favoritesEmpty,
    threadControls, threadInstruction, cancelThreadButton, threadActions, selectedThreadLabel, disconnectButton,
    deleteButton, settingsDialog,
    closeSettings, createFromSettings, exitButton, pileButton, pileDialog, status,
  };
}

function mountMap(board: HTMLElement, bridge: PrototypeLayoutBridge | undefined, loaded: LayoutLoadResult): void {
  const {
    canvas, labels, overviewButton, limboButton, zoomLevel, actions, captureInput, newNoteButton,
    newHeadlineButton, newImageButton, mapImageInput, imageDropGhost,
    notePanel, noteTitle, noteBody, noteActions, connectButton, noteThreads, noteThreadList,
    favoriteButton, favoritesButton, favoritesMenu, favoritesList, favoritesEmpty,
    threadControls, threadInstruction, cancelThreadButton, threadActions, selectedThreadLabel, disconnectButton,
    deleteButton, settingsDialog,
    closeSettings, createFromSettings, exitButton, pileButton, pileDialog, status,
  } = mapElements(board);
  const noteTypography = board.querySelector<HTMLDetailsElement>("#note-typography")!;
  const fontSelect = board.querySelector<HTMLSelectElement>("#note-font")!;
  const textSizeInput = board.querySelector<HTMLInputElement>("#note-text-size")!;
  textSizeInput.min = String(minMapTextSize);
  textSizeInput.max = String(maxMapTextSize);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The Loci map requires a Canvas 2D context.");
  const drawing = context;
  const materialCanvas = board.querySelector<HTMLCanvasElement>("#map-material");
  let materials: ReturnType<typeof createMapMaterialRenderer>;
  const editBoard = board.querySelector<HTMLButtonElement>("#edit-board")!;
  const autolayoutButton = board.querySelector<HTMLButtonElement>("#board-autolayout")!;
  const boardDialog = board.querySelector<HTMLDialogElement>("#board-identity")!;
  const boardForm = board.querySelector<HTMLFormElement>("#board-identity-form")!;
  const boardName = board.querySelector<HTMLInputElement>("#board-name")!;
  const boardColor = board.querySelector<HTMLInputElement>("#board-color")!;
  const saveBoard = board.querySelector<HTMLButtonElement>("#save-board")!;
  const cancelBoard = board.querySelector<HTMLButtonElement>("#cancel-board")!;
  const boardAnchor = board.querySelector<HTMLSelectElement>("#board-anchor")!;
  const boardStatus = board.querySelector<HTMLElement>("#board-save-status")!;
  const snapToggle = board.querySelector<HTMLInputElement>("#snap-toggle")!;
  const snapStatus = board.querySelector<HTMLElement>("#snap-status")!;
  let snapping = true;
  let snapStatusTimer: number | undefined;
  try {
    snapping = window.localStorage.getItem(snapSettingKey) !== "off";
  } catch {
    // Keep the preference for this window if local storage is unavailable.
  }
  snapToggle.checked = snapping;
  const passageMeasure = document.createElement("div");
  const measureImage = document.createElement("span");
  const measureHeading = document.createElement("span");
  const measureText = document.createElement("span");
  passageMeasure.className = "map-note map-passage-measure";
  passageMeasure.dataset.kind = "text";
  passageMeasure.setAttribute("aria-hidden", "true");
  measureImage.className = "map-note-image";
  measureHeading.className = "map-note-title";
  measureText.className = "map-note-excerpt";
  passageMeasure.append(measureImage, measureHeading, measureText);
  board.append(passageMeasure);
  passageMeasure.dataset.kind = "headline";
  const headlineTitleScale = minimumReadableScale(measureHeading);
  passageMeasure.dataset.kind = "text";
  const textThresholds = new Map((["open-sans", "georgia"] as const).map(font => {
    applyMapTextStyle(passageMeasure, { ...defaultMapTextStyle, font });
    delete passageMeasure.dataset.passage;
    const excerpt = { title: minimumReadableScale(measureHeading), body: minimumReadableScale(measureText) };
    passageMeasure.dataset.passage = "";
    const passage = { title: minimumReadableScale(measureHeading), body: minimumReadableScale(measureText) };
    delete passageMeasure.dataset.passage;
    passageMeasure.dataset.kind = "line";
    const line = minimumReadableScale(measureText);
    passageMeasure.dataset.kind = "text";
    // measurePassage relies on the passage state the measure element is left in.
    passageMeasure.dataset.passage = "";
    return [font, { excerpt, passage, line }] as const;
  }));

  function measurePassage(note: MapNote, width: number): NoteImageSize {
    const face = note.face;
    applyMapTextStyle(passageMeasure, note.mapTextStyle);
    passageMeasure.dataset.kind = face.kind;
    passageMeasure.style.width = width + "px";
    measureImage.hidden = !face.image;
    measureImage.style.height = passageImageHeight(face.image, width) + "px";
    measureHeading.textContent = face.heading;
    measureHeading.hidden = !face.heading;
    measureText.textContent = face.passage ?? "";
    return { width, height: passageMeasure.offsetHeight };
  }
  const storedNotes = loaded.notes ?? [];
  const fixture = makeMapFixture(loaded.boardTitles ?? [], storedNotes);
  const seededIds = new Set(fixture.notes.map(note => note.id));
  for (const note of storedNotes) {
    const placement = loaded.layout?.notes[note.id];
    if (!placement || seededIds.has(note.id)) continue;
    fixture.notes.push({
      id: note.id, title: markdownTitle(note.markdown), body: note.markdown, position: placement,
      face: mapNoteFace(note.markdown), region: undefined,
    });
  }
  if (loaded.layout) restoreMapLayout(fixture, loaded.layout, measurePassage);
  const storage = loaded.error ? undefined : bridge;
  const notes = loaded.error ? undefined : window.lociNotes;
  const favoriteStorage = loaded.favorites ? storage : undefined;
  const favoriteIds = new Set(loaded.favorites);
  let savingFavorite: Promise<void> | undefined;
  if (loaded.error) showLayoutStatus(loaded.error);
  else if (loaded.worlds?.cleanupPending) showLayoutStatus("Loci will retry deleting a World’s files when it next opens.");
  else if (storage?.setNoteFavorite && !favoriteStorage) showLayoutStatus("This World’s favorites could not be loaded.");
  const style = getComputedStyle(board);
  const regionColors = {
    cool: style.getPropertyValue("--region-cool").trim(),
    warm: style.getPropertyValue("--region-warm").trim(),
  };
  const linkColor = style.getPropertyValue("--authored-link").trim();
  const selectionColor = style.getPropertyValue("--selection").trim();
  const limboColor = style.getPropertyValue("--secondary-text").trim();
  const groundColor = style.getPropertyValue("--map-ground").trim();
  const regionOutlines = new Map<MapRegion, { x: number; y: number; outline: Point[] }>();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let viewport: Point = { x: 0, y: 0 };
  let camera: Camera = { x: 0, y: 0, scale: 1 };
  let transition: ZoomTransition | undefined;
  let openedNote: MapNote | undefined;
  let inlineEdit: { width: number; height: number } | undefined;
  let returnCamera: Camera | undefined;
  let noteToRefocus: MapNote | undefined;
  let initialized = false;
  let framePending = false;
  let gesture: PanGesture | NoteGesture | ResizeGesture | IslandGesture | BoardGesture | ThreadGesture
    | MarqueeGesture | GroupGesture | undefined;
  let boardSnap: BoardSnap | undefined;
  let hoverPoint: Point | undefined;
  let hoveredNote: MapNote | undefined;
  let cachedRoutes: MapLinkRoutes | undefined;
  let threadHitPaths: { routes: MapLinkRoutes; paths: Path2D[] } | undefined;
  let threads = loaded.threads ?? [];
  let threadSelection: ThreadSelection | undefined;
  let selectedThread: MapLink | undefined;
  let selectedNote: MapNote | undefined;
  // Two or more items chosen with the selection box or Ctrl+click. A single item uses selectedNote.
  const groupSelection = new Set<MapNote>();
  let lastPointer: Point | undefined;
  let disconnecting = false;
  let closingNote = false;
  let imageDrop: Promise<void> | undefined;
  let highlightedImageDrop: ImageDropTarget | undefined;
  let limboImageGhost: Point | undefined;
  let imagePickerPoint: Point | undefined;
  let movedOnLastRelease = false;
  let captureMenu: CaptureMenu | undefined;
  let outsidePress: { note: MapNote; pointerId: number; point: Point } | undefined;
  const islandHomes = new Map(fixture.regions.map(region => [region, { x: region.x, y: region.y }]));
  let radius = limboRadius(fixture.notes);
  let captureRadius = radius;
  let priorContacts = loaded.layout?.contacts ?? [];
  let identities = loaded.layout?.boards ?? {};
  let boardLayouts = loaded.layout?.boardLayouts ?? [];
  let savedBoardLayouts = boardLayouts;
  let editingAnchor: MapNote | undefined;
  let savingIdentity: Promise<boolean> | undefined;
  const captions = new Map<string, HTMLElement>();
  let clusters: ClusterLayout;
  let previewClusters: MapCluster[] | undefined;
  let previewMasonry: Map<MapNote, Point> | undefined;
  const unsavedMoves = new Map<string, NotePlacement>();
  let savingMoves: Promise<boolean> | undefined;
  let limboMotion: {
    from: number;
    to: number;
    starts: Map<MapRegion, Point>;
    targets: Map<MapRegion, Point>;
    started?: number;
  } | undefined;
  for (const [region, target] of limboBoardPositions(islandHomes, radius)) moveIsland(region, target);
  syncClusters();

  const regionLabels = new Map<MapRegion, HTMLElement>();
  for (const region of fixture.regions) {
    const label = document.createElement("div");
    label.className = "region-label";
    label.textContent = region.title;
    labels.append(label);
    regionLabels.set(region, label);
  }
  const limboLabel = document.createElement("div");
  limboLabel.className = "limbo-label";
  limboLabel.textContent = "Limbo";
  labels.append(limboLabel);
  const selectionBox = document.createElement("div");
  selectionBox.id = "selection-box";
  selectionBox.hidden = true;
  selectionBox.setAttribute("aria-hidden", "true");
  board.append(selectionBox);
  const confirmPrompt = mountConfirmPrompt(board);
  window.lociPrompts?.onConfirm(prompt => confirmPrompt.ask(prompt));
  const noteCards = new Map(fixture.notes.map(note => [note, makeNoteCard(note)]));
  const editor = notes && window.mountLociNoteEditor?.(notePanel, notes, updateMarkdown, showLayoutStatus,
    () => [...new Set(fixture.notes.flatMap(note => note.face.color ? [note.face.color] : []))]);
  const inlineObserver = new ResizeObserver(() => {
    if (!inlineEdit || inlineEdit.height === notePanel.offsetHeight) return;
    inlineEdit.height = notePanel.offsetHeight;
    cachedRoutes = undefined;
    redraw();
  });
  notes?.onWindowClose?.(async () => {
    if (imageDrop) await imageDrop;
    if (savingFavorite) await savingFavorite;
    const saved = (!savingIdentity || await savingIdentity) && (!editor || await editor.finish()) && await saveMoves();
    notes.finishWindowClose(saved);
  });
  favoritesButton.hidden = !favoriteStorage;
  renderFavorites();
  syncThreads();
  pileButton.disabled = !notes;
  createFromSettings.disabled = !editor;
  exitButton.disabled = !window.lociNotes;
  if (notes) {
    mountDeletionPile(board, pileDialog, pileButton, notes,
      note => firstLimboPosition(fixture.notes, mapNoteFace(note.markdown)), restored => {
        uiSounds.play("restore");
        placeStoredNote(restored);
      });
  }
  if (loaded.worlds && window.lociWorlds) {
    mountWorldNavigator(board, window.lociWorlds, loaded.worlds, async deleting => {
      if (gesture || closingNote || threadSelection?.saving || disconnecting) return "A map action is still in progress. Try again.";
      if (imageDrop) await imageDrop;
      if (savingFavorite) await savingFavorite;
      if (editor && !await (deleting ? editor.flush() : editor.finish())) return "The open note could not be saved.";
      if (!deleting && !await saveMoves()) return "The map moves could not be saved.";
    }, showLayoutStatus);
  }

  function makeNoteCard(note: MapNote): NoteCard {
    const element = document.createElement("div");
    element.className = "map-card";
    element.dataset.note = note.id;
    const label = document.createElement("button");
    label.type = "button";
    label.className = "map-note";
    label.title = note.title;
    label.setAttribute("aria-label", note.title);
    const heading = document.createElement("span");
    heading.className = "map-note-title";
    const excerpt = document.createElement("span");
    excerpt.className = "map-note-excerpt";
    const image = document.createElement("img");
    image.hidden = true;
    image.draggable = false;
    image.className = "map-note-image";
    const detail = document.createElement("span");
    detail.className = "map-note-detail";
    detail.hidden = true;
    label.append(image, heading, excerpt, detail);
    label.addEventListener("click", event => {
      if (event.detail === 0) return activateNote(note);
    });
    label.addEventListener("focus", () => {
      if (!threadSelection) {
        // A press that keeps or edits a group focuses the card without collapsing the group.
        if (gesture?.kind === "pan" || gesture?.kind === "group" || groupSelection.has(note)) return;
        return selectNote(note);
      }
      if (note === threadSelection.source) return;
      threadSelection.focused = note;
      threadSelection.pointer = undefined;
      redraw();
    });
    label.addEventListener("blur", () => {
      if (threadSelection?.focused !== note) return;
      threadSelection.focused = undefined;
      redraw();
    });
    // The selection frame lives inside the card so it follows the card and keeps the tab order.
    const frame = document.createElement("div");
    frame.className = "map-selection-frame";
    const handles = new Map<FrameHandle, HTMLElement>();
    for (const handle of frameHandles) {
      const element = document.createElement("div");
      element.className = "map-frame-handle";
      element.dataset.handle = handle;
      handles.set(handle, element);
    }
    const resizeHandle = handles.get("se")!;
    const widthHandle = handles.get("e")!;
    for (const [slider, adjusts] of [[resizeHandle, "scale"], [widthHandle, "width"]] as const) {
      slider.tabIndex = 0;
      slider.setAttribute("role", "slider");
      slider.addEventListener("keydown", event => adjustWithKeys(note, adjusts, event));
    }
    const connection = document.createElement("button");
    connection.type = "button";
    connection.className = "map-frame-connect";
    connection.title = "Drag to connect";
    connection.setAttribute("aria-label", `Connect ${note.title}`);
    connection.addEventListener("click", event => {
      // A pointer press is handled as a drag on pointerdown. Keyboard activation starts pick mode.
      if (event.detail === 0) beginThread(note, event, true);
    });
    frame.append(...handles.values(), connection);
    const passageToggle = document.createElement("button");
    passageToggle.type = "button";
    passageToggle.className = "map-passage-toggle";
    passageToggle.addEventListener("click", () => {
      if (gesture || openedNote || threadSelection || imageDrop || !note.face.passage) return;
      const width = note.mapPassage?.width ?? clampPassageWidth(Math.max(defaultPassageWidth, note.face.width));
      commitPassage(note, { width, shown: !note.passageSize });
    });
    element.append(label, frame, passageToggle);
    labels.append(element);
    const card = {
      element, label, handles, connection, resizeHandle, widthHandle, passageToggle, heading, excerpt, image, detail,
    };
    syncNoteFace(note, card);
    return card;
  }

  function adjustWithKeys(note: MapNote, adjusts: "scale" | "width", event: KeyboardEvent): void {
    if (gesture || openedNote || threadSelection || imageDrop || event.isComposing
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const passage = note.passageSize?.width;
    const width = adjusts === "width" ? passage ?? note.face.width : undefined;
    const [min, max] = width === undefined ? [minMapNoteScale, maxMapNoteScale]
      : passage === undefined ? [minMapWidth, maxMapWidth] : [minPassageWidth, maxPassageWidth];
    const current = width ?? note.mapScale ?? 1;
    const step = width === undefined ? 0.1 : 24;
    let value: number;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp": value = current + step; break;
      case "ArrowLeft":
      case "ArrowDown": value = current - step; break;
      case "Home": value = min; break;
      case "End": value = max; break;
      default: return;
    }
    event.preventDefault();
    if (width === undefined) {
      const scale = clampMapNoteScale(value);
      commitNoteScale(note, scale, resizedNotePosition(mapNoteBounds(note), mapNoteSize(note, scale)));
    } else if (passage !== undefined) {
      value = clampPassageWidth(value);
      if (value !== passage) commitPassage(note, { width: value, shown: true });
    } else {
      commitNoteWidth(note, clampMapWidth(value));
    }
  }

  function frameShown(): boolean {
    return Boolean(selectedNote) && !openedNote && !threadSelection && !captureMenu && !imageDrop
      && (!gesture || gesture.kind === "resize" || gesture.kind === "note");
  }

  function selectNote(note: MapNote | undefined): void {
    const grouped = clearGroup();
    if (note === selectedNote) {
      if (grouped) redraw();
      return;
    }
    if (selectedNote) delete noteCards.get(selectedNote)?.element.dataset.selected;
    selectedNote = note;
    if (note) noteCards.get(note)!.element.dataset.selected = "";
    redraw();
  }

  function clearGroup(): boolean {
    if (!groupSelection.size) return false;
    for (const member of groupSelection) delete noteCards.get(member)?.element.dataset.grouped;
    groupSelection.clear();
    return true;
  }

  function selectGroup(members: Iterable<MapNote>): void {
    const chosen = [...new Set(members)].filter(note => noteCards.has(note));
    if (chosen.length < 2) return selectNote(chosen[0]);
    if (chosen.length === groupSelection.size && chosen.every(note => groupSelection.has(note))) return;
    selectNote(undefined);
    for (const note of chosen) {
      groupSelection.add(note);
      noteCards.get(note)!.element.dataset.grouped = "";
    }
    redraw();
  }

  function selectedItems(): MapNote[] {
    return groupSelection.size ? [...groupSelection] : selectedNote ? [selectedNote] : [];
  }

  function toggleSelected(note: MapNote): void {
    const items = selectedItems();
    selectGroup(items.includes(note) ? items.filter(item => item !== note) : [...items, note]);
    uiSounds.play("select");
  }

  function notesInBox(from: Point, to: Point): MapNote[] {
    const left = Math.min(from.x, to.x);
    const right = Math.max(from.x, to.x);
    const top = Math.min(from.y, to.y);
    const bottom = Math.max(from.y, to.y);
    return fixture.notes.filter(note => {
      const bounds = displayedNoteBounds(note);
      return bounds.x < right && bounds.x + bounds.width > left && bounds.y < bottom && bounds.y + bounds.height > top;
    });
  }

  function syncNoteFace(note: MapNote, card: NoteCard): void {
    const { kind, heading, excerpt, excerptRows, passage, image, imageHeight, headlineStyle } = note.face;
    card.label.dataset.kind = kind;
    card.element.dataset.kind = kind;
    if (note.mapWidth === undefined && !(gesture?.kind === "resize" && gesture.note === note && gesture.width)) {
      delete card.label.dataset.fixedWidth;
    } else {
      card.label.dataset.fixedWidth = "";
    }
    applyMapTextStyle(card.label, headlineStyle ? undefined : note.mapTextStyle);
    const width = note.passageSize?.width;
    const shown = width !== undefined;
    for (const element of [card.element, card.label]) {
      if (shown) element.dataset.passage = "";
      else delete element.dataset.passage;
    }
    card.passageToggle.hidden = !passage || !storage;
    card.passageToggle.title = shown ? "Show excerpt" : "Show full note";
    card.passageToggle.setAttribute("aria-label", `Show full note: ${note.title}`);
    card.passageToggle.setAttribute("aria-pressed", String(shown));
    for (const [corner, handle] of card.handles) {
      handle.title = corner === "w" || corner === "e" ? "Drag to change the width" : "Drag to scale";
    }
    card.resizeHandle.setAttribute("aria-label", `Scale ${note.title} on the map`);
    card.resizeHandle.setAttribute("aria-valuemin", String(minMapNoteScale * 100));
    card.resizeHandle.setAttribute("aria-valuemax", String(maxMapNoteScale * 100));
    card.widthHandle.setAttribute("aria-label", `Width of ${note.title} on the map`);
    card.widthHandle.setAttribute("aria-valuemin", String(shown ? minPassageWidth : minMapWidth));
    card.widthHandle.setAttribute("aria-valuemax", String(shown ? maxPassageWidth : maxMapWidth));
    showFrameValues(card, note.mapScale ?? 1, width ?? note.face.width);
    if (headlineStyle) {
      card.label.dataset.headlineColor = headlineStyle.color;
      card.label.style.setProperty("--headline-scale", String(headlineStyle.scale / 100));
    } else {
      delete card.label.dataset.headlineColor;
      card.label.style.removeProperty("--headline-scale");
    }
    card.heading.textContent = heading;
    card.heading.hidden = !heading;
    card.heading.style.setProperty("--map-skeleton-width", `${Math.min(80, heading.length)}ch`);
    card.excerpt.textContent = (shown ? passage : excerpt) ?? "";
    card.excerpt.hidden = !card.excerpt.textContent;
    card.excerpt.style.setProperty("--map-skeleton-width", `${Math.min(100, card.excerpt.textContent.length)}ch`);
    card.excerpt.style.webkitLineClamp = shown ? "" : String(excerptRows);
    // A headline narrowed by its side handle wraps onto as many rows as its face reserves.
    card.heading.style.webkitLineClamp = kind === "headline" && excerptRows > 2 ? String(excerptRows) : "";
    card.image.style.height = (shown ? passageImageHeight(image, width) : imageHeight) + "px";
    if (!image) showLocalNoteImage(card.image, undefined, notes);
    syncBlockFace(note.face, card);
  }

  // Colors, lists, shapes and tags draw from their own settings instead of an excerpt.
  function syncBlockFace(face: MapNoteFace, card: NoteCard): void {
    const { label, detail, heading } = card;
    for (const property of ["--item-fill", "--item-ink", "--item-stroke", "--item-stroke-width"]) label.style.removeProperty(property);
    detail.replaceChildren();
    detail.hidden = true;
    detail.style.height = "";
    const fill = face.color ?? face.shapeStyle?.fill ?? face.tagStyle?.color;
    if (fill) {
      label.style.setProperty("--item-fill", fill);
      label.style.setProperty("--item-ink", inkOnColor(fill));
    }
    if (face.kind === "color") {
      detail.hidden = false;
      detail.style.height = face.imageHeight + "px";
    } else if (face.kind === "shape" && face.shapeStyle) {
      label.style.setProperty("--item-stroke", face.shapeStyle.stroke);
      label.style.setProperty("--item-stroke-width", face.shapeStyle.strokeWidth + "px");
      label.dataset.shape = face.shapeStyle.shape;
      heading.style.webkitLineClamp = String(Math.max(1, Math.floor((face.height - 8) / 22)));
    } else if (face.kind === "list" && face.list) {
      heading.style.webkitLineClamp = String(Math.max(1, face.excerptRows));
      detail.hidden = false;
      const counters: number[] = [];
      face.list.items.forEach((item, index) => {
        const row = document.createElement("span");
        row.className = "map-list-row";
        row.style.setProperty("--depth", String(item.depth));
        const marker = document.createElement("span");
        marker.className = "map-list-marker";
        counters.length = item.depth + 1;
        counters[item.depth] = (counters[item.depth] ?? 0) + 1;
        if (face.list!.style === "checks") {
          marker.classList.add("map-list-check");
          marker.dataset.index = String(index);
          marker.setAttribute("aria-hidden", "true");
          if (item.checked) row.dataset.checked = "";
        } else {
          marker.textContent = face.list!.style === "numbers" ? `${counters[item.depth]}.` : ["•", "◦", "▪", "–"][item.depth];
        }
        const text = document.createElement("span");
        text.className = "map-list-text";
        text.textContent = item.text;
        row.append(marker, text);
        detail.append(row);
      });
    }
    if (face.kind !== "shape") delete label.dataset.shape;
  }

  // A click on a checklist box on the map checks or unchecks that item.
  async function toggleListItem(note: MapNote, index: number): Promise<void> {
    const list = note.face.list;
    if (!notes || !note.id || !list?.items[index]) return;
    const parts = splitNoteMarkdown(note.body);
    const items = list.items.map((item, position) => position === index ? { ...item, checked: !item.checked } : item);
    const markdown = writeListMarkdown(parts, parts.title, { ...list, items });
    if (!markdown) return;
    const base = note.body;
    updateMarkdown(note.id, markdown);
    uiSounds.play("toggle");
    try {
      const result = await notes.save(note.id, base, markdown);
      if (result.kind === "conflict") {
        if (result.markdown !== null) updateMarkdown(note.id, result.markdown);
        showLayoutStatus(`The note changed on disk. Your edits were saved to ${result.recoveryPath}`);
      }
    } catch {
      updateMarkdown(note.id, base);
      showLayoutStatus("The list could not be saved.");
    }
  }

  function labelFor(note: MapNote): HTMLButtonElement {
    return noteCards.get(note)!.label;
  }

  function supportsNoteTypography(note: MapNote): boolean {
    return note.face.kind === "text" || note.face.kind === "line" || note.face.kind === "mixed";
  }

  function syncNoteTypography(note: MapNote): void {
    const supported = supportsNoteTypography(note);
    const style = supported ? note.mapTextStyle ?? defaultMapTextStyle : defaultMapTextStyle;
    noteTypography.hidden = !editor || !storage || !note.id || !supported;
    if (noteTypography.hidden) noteTypography.open = false;
    fontSelect.value = style.font;
    textSizeInput.value = String(style.size);
    applyMapTextStyle(notePanel, style);
  }

  function changeNoteTypography(): void {
    const note = openedNote;
    if (!note || noteTypography.hidden || closingNote) return;
    const size = textSizeInput.valueAsNumber;
    const font = fontSelect.value;
    if ((font !== "open-sans" && font !== "georgia") || !Number.isInteger(size) || size < minMapTextSize || size > maxMapTextSize) {
      syncNoteTypography(note);
      return;
    }
    const style = note.mapTextStyle ?? defaultMapTextStyle;
    if (style.font === font && style.size === size) return;
    const previous = mapNoteBounds(note);
    note.mapTextStyle = { font, size };
    refreshMapNoteFace(note);
    if (note.passageSize) note.passageSize = measurePassage(note, note.passageSize.width);
    syncNoteFace(note, noteCards.get(note)!);
    syncNoteTypography(note);
    commitNoteDimensions(note, resizedNotePosition(previous, mapNoteSize(note)));
  }

  function syncFavoriteButton(): void {
    const favorite = Boolean(openedNote && favoriteIds.has(openedNote.id));
    favoriteButton.hidden = !favoriteStorage || !openedNote?.id;
    favoriteButton.textContent = favorite ? "★" : "☆";
    favoriteButton.title = favorite ? "Remove from Favorites" : "Add to Favorites";
    favoriteButton.setAttribute("aria-pressed", String(favorite));
  }

  function renderFavorites(): void {
    const focusedRow = document.activeElement?.closest("li");
    const focusIndex = focusedRow && favoritesMenu.matches(":popover-open")
      ? Array.from(favoritesList.children).indexOf(focusedRow) : -1;
    const notesById = new Map<string, MapNote>();
    for (const note of fixture.notes) {
      if (favoriteIds.has(note.id)) notesById.set(note.id, note);
    }
    const rows: HTMLLIElement[] = [];
    for (const id of favoriteIds) {
      const note = notesById.get(id);
      if (!note) continue;
      const row = document.createElement("li");
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = note.title;
      open.title = note.title;
      open.addEventListener("click", () => openFavorite(note));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-favorite";
      remove.textContent = "★";
      remove.title = "Remove from Favorites";
      remove.setAttribute("aria-label", `Remove ${note.title} from Favorites`);
      remove.addEventListener("click", () => setFavorite(id, false));
      row.append(open, remove);
      rows.push(row);
    }
    favoritesList.replaceChildren(...rows);
    favoritesList.hidden = rows.length === 0;
    favoritesEmpty.hidden = rows.length > 0;
    if (focusIndex >= 0) {
      const row = rows[Math.min(focusIndex, rows.length - 1)];
      (row?.querySelector("button") ?? favoritesButton).focus();
    }
  }

  function setFavorite(id: string, favorite: boolean): Promise<void> | undefined {
    if (!favoriteStorage || savingFavorite) return;
    savingFavorite = favoriteStorage.setNoteFavorite(id, favorite).then(() => {
      uiSounds.play("toggle");
      if (favorite) favoriteIds.add(id);
      else favoriteIds.delete(id);
      syncFavoriteButton();
      renderFavorites();
    }, () => showLayoutStatus("The favorite could not be saved.")).finally(() => { savingFavorite = undefined; });
    return savingFavorite;
  }

  async function openFavorite(note: MapNote): Promise<void> {
    if (gesture || closingNote || imageDrop || threadSelection?.saving || disconnecting) return;
    if (openedNote === note) {
      favoritesMenu.hidePopover();
      notePanel.focus({ preventScroll: true });
      return;
    }
    const departure = inlineEdit ? { ...camera } : returnCamera ?? camera;
    if (openedNote && !await closeNote()) return;
    if (!noteCards.has(note)) return;
    clearThreadSelection();
    favoritesMenu.hidePopover();
    openNote(note, false, departure);
  }

  function updateMarkdown(id: string, markdown: string): void {
    const note = fixture.notes.find(item => item.id === id);
    if (!note) return;
    const previous = mapNoteBounds(note);
    const wasPassage = Boolean(note.passageSize);
    const previousKind = note.face.kind;
    note.body = markdown;
    refreshMapNoteFace(note);
    note.passageSize = note.mapPassage?.shown && note.face.passage
      ? measurePassage(note, note.mapPassage.width) : undefined;
    note.title = markdownTitle(markdown);
    const card = noteCards.get(note)!;
    const { label, connection } = card;
    label.title = note.title;
    label.setAttribute("aria-label", note.title);
    connection.setAttribute("aria-label", `Connect ${note.title}`);
    syncNoteFace(note, card);
    if (openedNote === note) {
      noteTitle.textContent = note.title;
      if (previousKind !== note.face.kind) syncNoteTypography(note);
    }
    if (favoriteIds.has(id)) renderFavorites();
    const size = mapNoteSize(note);
    const anchored = wasPassage || note.passageSize || previousKind === "line" || note.face.kind === "line";
    if (anchored && (size.width !== previous.width || size.height !== previous.height)) {
      commitNoteDimensions(note, resizedNotePosition(previous, size));
      return;
    }
    if (note.inLimbo) reflowLimbo();
    syncClusters();
    cachedRoutes = undefined;
    redraw();
  }

  function removeNote(note: MapNote): void {
    if (selectedNote === note) selectedNote = undefined;
    if (groupSelection.delete(note) && groupSelection.size === 1) selectGroup(groupSelection);
    fixture.notes.splice(fixture.notes.indexOf(note), 1);
    syncThreads();
    const card = noteCards.get(note)!;
    showLocalNoteImage(card.image, undefined, notes);
    card.element.remove();
    noteCards.delete(note);
    if (favoriteIds.has(note.id)) renderFavorites();
    if (note.inLimbo) reflowLimbo();
    syncClusters();
    redraw();
  }

  function placeStoredNote(restored: RestoredNote): MapNote {
    const placement = restored.placement ?? fixtureNotePlacement(restored.id);
    const region = fixture.regions.find(item => item.id === placement.regionId);
    const note: MapNote = {
      id: restored.id, title: markdownTitle(restored.markdown), body: restored.markdown,
      face: mapNoteFace(restored.markdown, /^\d{1,4}-\d{1,3}$/.test(restored.id), placement.mapTextStyle, placement.mapWidth),
      position: { x: placement.x + (region?.x ?? 0), y: placement.y + (region?.y ?? 0) },
      region, inLimbo: placement.inLimbo, mapScale: placement.mapScale, mapPassage: placement.mapPassage,
      mapTextStyle: placement.mapTextStyle, mapWidth: placement.mapWidth,
    };
    if (note.mapPassage?.shown && note.face.passage) note.passageSize = measurePassage(note, note.mapPassage.width);
    fixture.notes.push(note);
    noteCards.set(note, makeNoteCard(note));
    if (favoriteIds.has(note.id)) renderFavorites();
    syncThreads();
    if (note.inLimbo) reflowLimbo();
    syncClusters();
    redraw();
    return note;
  }

  function showLayoutStatus(message: string): void {
    status.textContent = message;
    status.hidden = false;
  }

  function saveFailed(): void {
    showLayoutStatus("A move could not be saved.");
  }

  function syncClusters(): void {
    captureRadius = limboRadius(fixture.notes);
    const byId = new Map(fixture.notes.filter(onOpenGround).map(note => [note.id, note]));
    for (const layout of boardLayouts) {
      if (layout.autolayout) {
        if (inlineEdit && openedNote && layout.order.includes(openedNote.id)) continue;
        const members = layout.order.flatMap(id => byId.get(id) ?? []);
        for (const [note, position] of masonryPositions(members, masonryOrigin(layout), captureRadius)) note.position = position;
      } else {
        for (const member of layout.members) {
          const note = byId.get(member.id);
          if (note) note.position = manualBoardPosition(layout, member);
        }
      }
    }
    clusters = mapClusters(fixture.notes, priorContacts, captureRadius, identities, undefined, onOpenGround, boardLayouts);
    cachedRoutes = undefined;
  }

  function onOpenGround(note: MapNote): boolean {
    return !note.region && !note.inLimbo;
  }

  function noteBoardLayout(note: MapNote): BoardLayout | undefined {
    return boardLayouts.find(layout => layout.order.includes(note.id));
  }

  function replaceBoardLayout(previous: BoardLayout | undefined, next: BoardLayout | undefined): void {
    boardLayouts = boardLayouts.flatMap(layout => layout === previous ? next ?? [] : layout);
    if (!previous && next) boardLayouts.push(next);
  }

  function leaveBoard(layout: BoardLayout, note: MapNote): void {
    const order = layout.order.filter(id => id !== note.id);
    const members = layout.members.filter(member => member.id !== note.id);
    replaceBoardLayout(layout, order.length ? { ...layout, order, members } : undefined);
  }

  function putOnBoard(target: MapCluster, note: MapNote, order?: string[]): BoardLayout {
    const layout = target.layout!;
    const existing = layout.members.find(member => member.id === note.id);
    const member = existing && layout.autolayout ? existing : boardMember(note, layout.origin, layout.autolayout);
    const liveOrder = order ?? (layout.autolayout ? masonryInsertion(target.notes, note, note.position) : undefined);
    let nextOrder = existing ? layout.order : [...layout.order, note.id];
    if (liveOrder) {
      const live = new Set(liveOrder);
      let index = 0;
      // Keep an absent card's slot available if it is restored from the deletion pile.
      nextOrder = nextOrder.map(id => live.has(id) ? liveOrder[index++] : id);
    }
    const next = {
      ...layout,
      members: existing ? layout.members.map(entry => entry === existing ? member : entry) : [...layout.members, member],
      order: nextOrder,
    };
    replaceBoardLayout(layout, next);
    return next;
  }

  function clusterBoardAt(point: Point): MapCluster | undefined {
    return boardAt(clusters.clusters, point, Math.max(radius, captureRadius));
  }

  function saveMoves(): Promise<boolean> {
    if (savingMoves) return savingMoves;
    if (!storage || (!unsavedMoves.size && boardLayouts === savedBoardLayouts)) return Promise.resolve(true);
    const batch = new Map(unsavedMoves);
    const layouts = boardLayouts;
    savingMoves = storage.saveNoteMoves(Object.fromEntries(batch), priorContacts, undefined,
      layouts === savedBoardLayouts ? undefined : layouts).then(() => {
      savedBoardLayouts = layouts;
      for (const [id, placement] of batch) {
        if (unsavedMoves.get(id) === placement) unsavedMoves.delete(id);
      }
      savingMoves = undefined;
      return saveMoves();
    }, () => {
      savingMoves = undefined;
      saveFailed();
      return false;
    });
    return savingMoves;
  }

  function commitNoteMoves(moved: MapNote[]): void {
    syncClusters();
    priorContacts = clusters.contacts;
    if (!storage) return;
    for (const note of moved) {
      const placement = savedNotePlacement(note);
      const layout = noteBoardLayout(note);
      const member = layout?.members.find(entry => entry.id === note.id);
      unsavedMoves.set(note.id, layout && member ? { ...placement, ...manualBoardPosition(layout, member) } : placement);
    }
    void saveMoves();
  }

  function syncThreads(): void {
    fixture.links = resolveNoteThreads(threads, fixture.notes);
    cachedRoutes = undefined;
  }

  function showThreadActions(note?: MapNote): void {
    connectButton.hidden = !note;
    const buttons: HTMLButtonElement[] = [];
    for (const link of fixture.links) {
      const other = link.from === note ? link.to : link.to === note ? link.from : undefined;
      if (!other) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = other.title;
      button.setAttribute("aria-label", `Disconnect from ${other.title}`);
      button.addEventListener("click", () => disconnectThread(link));
      buttons.push(button);
    }
    noteThreadList.replaceChildren(...buttons);
    noteThreads.hidden = buttons.length === 0;
    if (noteThreads.hidden) noteThreads.open = false;
  }

  async function startThreadFromEditor(event: MouseEvent): Promise<void> {
    const source = openedNote;
    if (source?.id && notes && await closeNote()) beginThread(source, event);
  }

  function beginThread(source: MapNote, event: MouseEvent, fromPoint = false): void {
    if (!notes?.connect || !source.id || !noteCards.has(source) || openedNote || gesture || threadSelection
      || settingsDialog.open || pileDialog.open || boardDialog.open || confirmPrompt.isOpen()) return;
    dismissCaptureMenu();
    hideSelectedThread();
    const peers = new Set<MapNote>();
    for (const { from, to } of fixture.links) {
      if (from === source) peers.add(to);
      else if (to === source) peers.add(from);
    }
    threadSelection = { source, fromPoint, peers, saving: false, pointer: event.detail ? pointerPosition(event) : undefined };
    uiSounds.play("thread-start");
    labelFor(source).classList.add("is-thread-source");
    if (fromPoint) labelFor(source).focus({ preventScroll: true });
    threadControls.hidden = false;
    threadInstruction.textContent = `Choose a note to connect to “${source.title}”.`;
    redraw();
  }

  function startThreadDrag(source: MapNote, event: PointerEvent, point: Point): void {
    beginThread(source, event, true);
    if (threadSelection?.source !== source) return;
    threadSelection.drag = { pointerId: event.pointerId, start: point, moved: false };
    threadSelection.pointer = point;
    board.setPointerCapture(event.pointerId);
    event.preventDefault();
    redraw();
  }

  // A drag from the dot connects on release. A press without travel leaves pick mode open.
  function finishThreadDrag(pointerId: number, event?: PointerEvent): boolean {
    const selection = threadSelection;
    const drag = selection?.drag;
    if (!selection || drag?.pointerId !== pointerId) return false;
    selection.drag = undefined;
    if (board.hasPointerCapture(pointerId)) board.releasePointerCapture(pointerId);
    if (!drag.moved) return true;
    const hit = event && document.elementFromPoint(event.clientX, event.clientY);
    const target = hit && isMapSurface(hit) ? noteAtTarget(hit) : undefined;
    if (target && target !== selection.source) void connectThread(selection, target);
    else cancelThreadSelection();
    return true;
  }

  function clearThreadSelection(): void {
    if (!threadSelection) return;
    const { source, highlighted } = threadSelection;
    labelFor(source).classList.remove("is-thread-source");
    if (highlighted) labelFor(highlighted).classList.remove("is-thread-target");
    threadSelection = undefined;
    threadControls.hidden = true;
    redraw();
  }

  function cancelThreadSelection(): void {
    if (!threadSelection || threadSelection.saving) return;
    const { element, label } = noteCards.get(threadSelection.source)!;
    clearThreadSelection();
    uiSounds.play("cancel");
    (element.hidden ? board : label).focus({ preventScroll: true });
  }

  function activateNote(note: MapNote, focus: NoteEditorFocus = {}): void | Promise<void> {
    if (threadSelection) return connectThread(threadSelection, note);
    openNote(note, false, camera, undefined, focus);
  }

  function canChooseThreadTarget(selection: ThreadSelection, note: MapNote): boolean {
    return note !== selection.source && !selection.peers.has(note);
  }

  async function connectThread(selection: ThreadSelection, target: MapNote): Promise<void> {
    const { source } = selection;
    if (selection.saving || disconnecting || source === target || !notes) return;
    if (!canChooseThreadTarget(selection, target)) {
      threadInstruction.textContent = "These notes already have a thread. Choose another note.";
      return;
    }
    selection.saving = true;
    cancelThreadButton.disabled = true;
    try {
      threads = await notes.connect(source.id, target.id);
      uiSounds.play("connect");
      clearThreadSelection();
      syncThreads();
    } catch {
      threadInstruction.textContent = "The thread could not be saved. Choose a note to retry.";
    } finally {
      selection.saving = false;
      cancelThreadButton.disabled = false;
    }
  }

  function showSelectedThread(link: MapLink, point: Point): void {
    selectedThread = link;
    const separator = document.createElement("span");
    separator.textContent = "↔";
    separator.setAttribute("aria-hidden", "true");
    selectedThreadLabel.replaceChildren(threadEndpoint(link.from), separator, threadEndpoint(link.to));
    threadActions.hidden = false;
    threadActions.style.left = `${Math.max(8, Math.min(point.x + 10, viewport.x - threadActions.offsetWidth - 8))}px`;
    threadActions.style.top = `${Math.max(8, Math.min(point.y + 10, viewport.y - threadActions.offsetHeight - 8))}px`;
    selectedThreadLabel.querySelector("button")?.focus({ preventScroll: true });
    redraw();
  }

  function threadEndpoint(note: MapNote): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = note.title;
    button.title = `Go to ${note.title} on the map`;
    button.addEventListener("click", () => {
      hideSelectedThread();
      const scale = Math.max(camera.scale, boardScale(viewport.x));
      const { x, y, width, height } = mapNoteBounds(note);
      const target = {
        x: x + Math.min(width / 2, Math.max(1, viewport.x - 48) / (2 * scale)),
        y: y + Math.min(height / 2, Math.max(1, viewport.y - 104) / (2 * scale)),
      };
      noteToRefocus = note;
      guideCamera(cameraAt(target, center(), scale));
    });
    return button;
  }

  function hideSelectedThread(refocus = false): void {
    if (!selectedThread) return;
    selectedThread = undefined;
    threadActions.hidden = true;
    if (refocus) board.focus({ preventScroll: true });
    redraw();
  }

  async function disconnectThread(link: MapLink): Promise<void> {
    if (!notes || disconnecting) return;
    disconnecting = true;
    disconnectButton.disabled = true;
    noteThreadList.inert = true;
    let nextFocus: HTMLElement | undefined;
    try {
      threads = await notes.disconnect(link.from.id, link.to.id);
      uiSounds.play("disconnect");
      hideSelectedThread(selectedThread === link);
      syncThreads();
      if (openedNote?.id) {
        const refocus = noteThreads.open;
        showThreadActions(openedNote);
        if (refocus) nextFocus = noteThreadList.querySelector("button") ?? connectButton;
      }
      redraw();
    } catch {
      showLayoutStatus("The thread could not be disconnected.");
      if (selectedThread === link) nextFocus = disconnectButton;
    } finally {
      disconnecting = false;
      disconnectButton.disabled = false;
      noteThreadList.inert = false;
      nextFocus?.focus({ preventScroll: true });
    }
  }

  function redraw(): void {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(draw);
  }

  function center(): Point {
    return { x: viewport.x / 2, y: viewport.y / 2 };
  }

  function shiftCamera(x: number, y: number): void {
    const origin = transition?.kind === "guided" ? transition.from : undefined;
    for (const position of [camera, origin, transition?.to, returnCamera]) {
      if (!position) continue;
      position.x += x;
      position.y += y;
    }
  }

  function resize(): void {
    hideSelectedThread();
    dismissCaptureMenu();
    const previous = viewport;
    viewport = { x: board.clientWidth, y: board.clientHeight };
    if (!initialized && viewport.x > 0 && viewport.y > 0) {
      camera = limboCamera(viewport, radius);
      initialized = true;
    } else {
      shiftCamera((viewport.x - previous.x) / 2, (viewport.y - previous.y) / 2);
    }
    positionDrag();
    redraw();
  }

  function scheduleZoom(next: ZoomTransition): void {
    if (reducedMotion.matches) {
      camera = next.to;
      transition = undefined;
      positionDrag();
    } else {
      transition = next;
    }
    redraw();
  }

  function guideCamera(target: Camera): void {
    boardSnap = undefined;
    scheduleZoom({ kind: "guided", from: { ...camera }, to: target, started: undefined });
  }

  function focusIsland(region: MapRegion, scale: number): void {
    guideCamera(cameraAt({ x: region.x + regionWidth / 2, y: region.y + regionHeight / 2 }, center(), scale));
  }

  function focusBoard(cluster: MapCluster, scale: number): void {
    const xs = cluster.notes.map(note => note.position.x);
    const ys = cluster.notes.map(note => note.position.y);
    const point = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    guideCamera(cameraAt(point, center(), scale));
  }

  function advanceZoom(time: number): void {
    if (!transition) return;
    const { to } = transition;
    let settled: boolean;
    if (transition.kind === "wheel") {
      transition.lastFrame ??= time;
      const elapsed = time - transition.lastFrame;
      transition.lastFrame = time;
      camera = blendCamera(camera, to, 1 - Math.exp(-elapsed / 32));
      settled = Math.abs(camera.scale / to.scale - 1) < 0.0005
        && Math.hypot(camera.x - to.x, camera.y - to.y) < 0.25;
    } else {
      transition.started ??= time;
      const elapsed = Math.min(1, (time - transition.started) / 220);
      const eased = elapsed * elapsed * (3 - 2 * elapsed);
      camera = blendCamera(transition.from, to, eased);
      settled = elapsed === 1;
    }
    if (settled) {
      camera = to;
      transition = undefined;
    } else {
      redraw();
    }
    positionDrag();
  }

  function openNote(
    note: MapNote, created = false, departure = camera, targetBoard?: MapCluster, focus?: NoteEditorFocus,
  ): void {
    if (openedNote || gesture || imageDrop || settingsDialog.open || pileDialog.open || boardDialog.open || confirmPrompt.isOpen()) return;
    hideSelectedThread();
    dismissCaptureMenu();
    returnCamera = { ...departure };
    noteToRefocus = undefined;
    openedNote = note;
    syncFavoriteButton();
    uiSounds.play("open");
    labels.inert = true;
    noteActions.open = false;
    noteThreads.open = false;
    noteTypography.open = false;
    syncNoteTypography(note);
    noteActions.hidden = !editor || created;
    showThreadActions(editor && !created ? note : undefined);
    if (editor) {
      notePanel.dataset.editing = "true";
      notePanel.hidden = false;
      noteTitle.textContent = note.title;
      transition = undefined;
      if (focus && note.passageSize) {
        inlineEdit = { ...note.passageSize };
        notePanel.dataset.inline = "";
        noteCards.get(note)!.element.dataset.editing = "";
        inlineObserver.observe(notePanel, { box: "border-box" });
        boardSnap = undefined;
      } else if (isBlockKind(note.face.kind)) {
        // Keep the item in view at its current size so each change shows on the map beside the panel.
        const scale = Math.max(camera.scale, boardScale(viewport.x));
        const size = mapNoteSize(note);
        const left = Math.max(24, viewport.x * 0.36 - (size.width * scale) / 2 - 12);
        const target = cameraAt(note.position, { x: left + size.width * scale / 2, y: viewport.y / 2 }, scale);
        if (!created || note.inLimbo || Math.abs(target.x - camera.x) > viewport.x * 0.2 || scale !== camera.scale) guideCamera(target);
      } else if (!created || note.inLimbo) {
        guideCamera(cameraAt(note.position, center(), openNoteScale));
      }
      positionEditor();
      const placement = created ? savedNotePlacement(note) : undefined;
      editor.open({ id: note.id, markdown: note.body }, placement ? {
        kind: captureKind(note.face.kind),
        placementFor(markdown) {
          return placement.inLimbo ? { ...placement, ...firstLimboPosition(fixture.notes, mapNoteFace(markdown)) } : placement;
        },
        onCreated(authored, actualPlacement) {
          uiSounds.play("create");
          note.id = authored.id;
          note.position = { x: actualPlacement.x + (note.region?.x ?? 0), y: actualPlacement.y + (note.region?.y ?? 0) };
          fixture.notes.push(note);
          noteCards.set(note, makeNoteCard(note));
          syncFavoriteButton();
          noteActions.hidden = false;
          showThreadActions(note);
          updateMarkdown(note.id, authored.markdown);
          syncNoteTypography(note);
          if (targetBoard?.layout) {
            putOnBoard(targetBoard, note);
            commitNoteMoves([note]);
          }
          syncThreads();
        },
        onDiscard() {
          removeNote(note);
        },
      } : undefined, inlineEdit && { ...focus, revealCaret: revealInlineCaret });
      redraw();
    } else {
      guideCamera(cameraAt(note.position, center(), openNoteScale));
    }
  }

  function dismissNote(restoreFocus: boolean): void {
    if (restoreFocus && openedNote) {
      if (noteCards.has(openedNote)) noteToRefocus = openedNote;
      else board.focus({ preventScroll: true });
    }
    if (inlineEdit) {
      const card = openedNote && noteCards.get(openedNote);
      const repack = openedNote && noteBoardLayout(openedNote)?.autolayout;
      if (card) delete card.element.dataset.editing;
      inlineObserver.disconnect();
      inlineEdit = undefined;
      cachedRoutes = undefined;
      if (repack) syncClusters();
      delete notePanel.dataset.inline;
      notePanel.style.width = "";
      notePanel.style.minHeight = "";
      notePanel.style.scale = "";
    }
    openedNote = undefined;
    returnCamera = undefined;
    labels.inert = false;
    notePanel.hidden = true;
    if (notePanel.dataset.editing === "true") {
      editor?.dismiss();
      delete notePanel.dataset.editing;
      notePanel.style.left = "";
      notePanel.style.top = "";
    }
  }

  function returnToMap(navigation?: "overview" | "limbo"): void {
    const destination = navigation === "overview" ? mapOverview()
      : navigation === "limbo" ? limboCamera(viewport, radius) : inlineEdit ? undefined : returnCamera;
    dismissNote(!navigation);
    if (destination) guideCamera(destination);
    else redraw();
  }

  function closeNote(navigation?: "overview" | "limbo"): boolean | Promise<boolean> {
    if (!returnCamera || closingNote) return false;
    if (notePanel.dataset.editing === "true" && editor) {
      closingNote = true;
      const draft = openedNote && !openedNote.id;
      return editor.finish().then(saved => {
        closingNote = false;
        if (saved) {
          // A draft saved on close already sounded its creation.
          if (!navigation && !(draft && openedNote?.id)) uiSounds.play("close");
          returnToMap(navigation);
        }
        return saved;
      });
    }
    if (!navigation) uiSounds.play("close");
    returnToMap(navigation);
    return true;
  }

  async function deleteNote(note: MapNote | undefined): Promise<void> {
    if (!note?.id || !notes || closingNote) return;
    const inEditor = openedNote === note;
    const previousFocus = document.activeElement;
    closingNote = true;
    if (inEditor) notePanel.inert = true;
    try {
      if (inEditor && !await editor?.flush()) return;
      if (!await notes.delete(note.id)) return;
      uiSounds.play("delete");
      removeNote(note);
      if (inEditor) returnToMap();
      else board.focus({ preventScroll: true });
    } catch {
      showLayoutStatus("The note could not be moved to the deletion pile.");
    } finally {
      closingNote = false;
      notePanel.inert = false;
      if (inEditor && openedNote === note) {
        const refocus = previousFocus instanceof HTMLElement && notePanel.contains(previousFocus) ? previousFocus : notePanel;
        refocus.focus({ preventScroll: true });
      }
    }
  }

  async function deleteNotes(items: MapNote[]): Promise<void> {
    if (!notes?.deleteMany || closingNote) return;
    closingNote = true;
    try {
      const deleted = new Set(await notes.deleteMany(items.map(note => note.id)));
      if (!deleted.size) return;
      uiSounds.play("delete");
      for (const note of items) {
        if (deleted.has(note.id)) removeNote(note);
      }
      if (deleted.size < items.length) showLayoutStatus("Some notes could not be moved to the deletion pile.");
      board.focus({ preventScroll: true });
    } catch {
      showLayoutStatus("The notes could not be moved to the deletion pile.");
    } finally {
      closingNote = false;
    }
  }

  function flashStatus(message: string): void {
    snapStatus.textContent = message;
    if (snapStatusTimer !== undefined) window.clearTimeout(snapStatusTimer);
    snapStatusTimer = window.setTimeout(() => { snapStatus.textContent = ""; }, 2200);
  }

  async function copyNotes(items: MapNote[]): Promise<void> {
    if (!notes?.copyToClipboard) return;
    const envelope = noteEnvelope(items);
    const middle = { x: envelope.x + envelope.width / 2, y: envelope.y + envelope.height / 2 };
    const text = items.filter(note => note.face.kind !== "photo")
      .map(note => noteCopyText(note.body)).filter(Boolean).join("\n\n");
    const copied: ClipboardNote[] = items.map(note => {
      const { mapScale, mapWidth, mapPassage, mapTextStyle } = savedNotePlacement(note);
      return {
        markdown: note.body, x: note.position.x - middle.x, y: note.position.y - middle.y,
        ...(mapScale !== undefined && { mapScale }), ...(mapWidth !== undefined && { mapWidth }),
        ...(mapPassage && { mapPassage }), ...(mapTextStyle && { mapTextStyle }),
      };
    });
    try {
      await notes.copyToClipboard({ text, image: items.length === 1 ? items[0].face.image?.name : undefined, notes: copied });
      flashStatus(items.length === 1 ? "Copied" : `Copied ${items.length} items`);
    } catch {
      showLayoutStatus("The selection could not be copied.");
    }
  }

  function pasteFromClipboard(): void {
    const storage = notes;
    if (!storage?.pasteFromClipboard || imageDrop) return;
    const point = worldPoint(camera, lastPointer ?? center());
    clearThreadSelection();
    hideSelectedThread();
    // The paste holds the same lock as a drop, so map actions wait for its notes.
    imageDrop = (async () => {
      const content = await storage.pasteFromClipboard!();
      const failures: string[] = [];
      let items: NewMapNote[] = [];
      if (content?.kind === "notes") {
        items = content.notes.map(({ markdown, x, y, ...style }) => ({ markdown, offset: { x, y }, style }));
      } else if (content?.kind === "text") {
        items = [{ markdown: content.text }];
      } else if (content?.kind === "images") {
        const files = content.images.map(({ bytes, type, name }) => new File([bytes], name, { type }));
        const imported = await importImageReferences(storage, files);
        failures.push(...imported.failures);
        items = imported.references.map(markdown => ({ markdown }));
      }
      if (!content) flashStatus("Nothing to paste");
      const placed = await placeNewNotes(storage, point, items, failures);
      if (placed.length) selectGroup(placed);
      if (failures.length) showLayoutStatus(failures[0]);
    })().catch(() => showLayoutStatus("The clipboard could not be pasted.")).finally(() => { imageDrop = undefined; });
  }

  function positionEditor(): void {
    if (!openedNote || notePanel.dataset.editing !== "true") return;
    if (inlineEdit) {
      const anchor = screenPoint(camera, mapNoteBounds(openedNote));
      notePanel.style.left = `${anchor.x}px`;
      notePanel.style.top = `${anchor.y}px`;
      const scale = openedNote.mapScale ?? 1;
      notePanel.style.width = `${inlineEdit.width}px`;
      notePanel.style.minHeight = `${mapNoteSize(openedNote).height / scale}px`;
      notePanel.style.scale = String(camera.scale * scale);
      return;
    }
    const anchor = screenPoint(camera, openedNote.position);
    const halfWidth = notePanel.offsetWidth / 2;
    const halfHeight = notePanel.offsetHeight / 2;
    if (isBlockKind(openedNote.face.kind)) {
      // Colors, lists, shapes and tags open beside the item instead of over it.
      const bounds = mapNoteBounds(openedNote);
      const corner = screenPoint(camera, bounds);
      const right = corner.x + bounds.width * camera.scale + 24 + halfWidth;
      const left = corner.x - 24 - halfWidth;
      anchor.x = right + halfWidth + 16 <= viewport.x ? right : left - halfWidth >= 16 ? left : anchor.x;
    }
    notePanel.style.left = `${Math.min(viewport.x - halfWidth - 16, Math.max(halfWidth + 16, anchor.x))}px`;
    notePanel.style.top = `${Math.min(viewport.y - halfHeight - 38, Math.max(halfHeight + 16, anchor.y))}px`;
  }

  function revealInlineCaret(bounds: { left: number; top: number; right: number; bottom: number }): void {
    if (!inlineEdit || gesture || transition) return;
    const surface = board.getBoundingClientRect();
    const inset = 28;
    const dx = Math.max(inset - (bounds.left - surface.left), 0)
      - Math.max(bounds.right - surface.left - viewport.x + inset, 0);
    const dy = Math.max(inset - (bounds.top - surface.top), 0)
      - Math.max(bounds.bottom - surface.top - viewport.y + inset, 0);
    if (dx || dy) {
      shiftCamera(dx, dy);
      redraw();
    }
  }

  function syncNotePanel(): void {
    positionEditor();
    if (transition) return;
    if (openedNote && notePanel.hidden) {
      noteTitle.textContent = openedNote.title;
      noteBody.textContent = openedNote.body;
      notePanel.hidden = false;
      notePanel.focus({ preventScroll: true });
    }
    if (noteToRefocus) {
      labelFor(noteToRefocus).focus({ preventScroll: true });
      noteToRefocus = undefined;
    }
  }

  function islandOffset(drag: IslandGesture): Point {
    return { x: drag.position.x - drag.region.x, y: drag.position.y - drag.region.y };
  }

  function moveIsland(region: MapRegion, target: Point): void {
    const x = target.x - region.x;
    const y = target.y - region.y;
    if (x === 0 && y === 0) return;
    region.x = target.x;
    region.y = target.y;
    for (const note of fixture.notes) {
      if (note.region === region) note.position = { x: note.position.x + x, y: note.position.y + y };
    }
    cachedRoutes = undefined;
  }

  function reflowLimbo(): void {
    const to = limboRadius(fixture.notes);
    const targets = limboBoardPositions(islandHomes, to);
    if (to === radius && [...targets].every(([region, target]) => region.x === target.x && region.y === target.y)) {
      limboMotion = undefined;
      return;
    }
    cachedRoutes = undefined;
    if (reducedMotion.matches) {
      radius = to;
      for (const [region, target] of targets) moveIsland(region, target);
      limboMotion = undefined;
    } else {
      limboMotion = {
        from: radius, to, targets,
        starts: new Map(fixture.regions.map(region => [region, { x: region.x, y: region.y }])),
      };
    }
    redraw();
  }

  function advanceLimbo(time: number): void {
    if (!limboMotion || gesture) return;
    const motion = limboMotion;
    motion.started ??= time;
    const elapsed = Math.min(1, (time - motion.started) / 240);
    const eased = elapsed * elapsed * (3 - 2 * elapsed);
    radius = motion.from + (motion.to - motion.from) * eased;
    cachedRoutes = undefined;
    for (const [region, target] of motion.targets) {
      const start = motion.starts.get(region)!;
      moveIsland(region, clearOfLimbo({
        x: start.x + (target.x - start.x) * eased,
        y: start.y + (target.y - start.y) * eased,
      }, radius));
    }
    if (elapsed === 1) limboMotion = undefined;
    else redraw();
  }

  function displayedNotePosition(note: MapNote): Point {
    if (!gesture?.moved) return note.position;
    if (gesture.kind === "note" && gesture.note === note) return gesture.position;
    if (gesture.kind === "group" && gesture.members.has(note)) {
      return { x: note.position.x + gesture.delta.x, y: note.position.y + gesture.delta.y };
    }
    const packed = previewMasonry?.get(note);
    if (packed) return packed;
    if (gesture.kind === "resize" && gesture.note === note) return gesture.position;
    if (gesture.kind === "island" && gesture.region === note.region) {
      const offset = islandOffset(gesture);
      return { x: note.position.x + offset.x, y: note.position.y + offset.y };
    }
    if (gesture.kind === "board" && gesture.cluster.notes.includes(note)) {
      return { x: note.position.x + gesture.position.x, y: note.position.y + gesture.position.y };
    }
    return note.position;
  }

  function displayedNoteScale(note: MapNote): number {
    return gesture?.kind === "resize" && gesture.note === note ? gesture.scale : note.mapScale ?? 1;
  }

  function displayedPassageSize(note: MapNote): NoteImageSize | undefined {
    return gesture?.kind === "resize" && gesture.note === note ? gesture.passageSize : note.passageSize;
  }

  function displayedNoteSize(note: MapNote): NoteImageSize {
    return mapNoteSize(note, displayedNoteScale(note), displayedPassageSize(note));
  }

  function displayedNoteBounds(note: MapNote): LinkRect {
    const bounds = mapNoteBounds(note, displayedNotePosition(note), displayedNoteSize(note));
    if (note !== openedNote || !inlineEdit) return bounds;
    const scale = displayedNoteScale(note);
    return { ...bounds, width: inlineEdit.width * scale, height: inlineEdit.height * scale };
  }

  function displayedBoardCardBounds(note: MapNote): LinkRect {
    const packed = previewMasonry?.get(note);
    return packed ? mapNoteBounds(note, packed, displayedNoteSize(note)) : displayedNoteBounds(note);
  }

  function displayedIslandPosition(region: MapRegion): Point {
    return gesture?.kind === "island" && gesture.moved && gesture.region === region ? gesture.position : region;
  }

  function linkRoutes(): MapLinkRoutes {
    if (cachedRoutes) return cachedRoutes;
    const islands = new Map<MapRegion, LinkRect>();
    for (const region of fixture.regions) {
      islands.set(region, islandBounds(displayedIslandPosition(region)));
    }
    const notes = new Map<MapNote, NoteLinkRect>();
    const drag = gesture?.kind === "note" && gesture.moved ? gesture : undefined;
    for (const note of fixture.notes) {
      const region = drag?.note === note ? drag.region : note.region;
      notes.set(note, { ...displayedNoteBounds(note), region });
    }
    cachedRoutes = mapLinkRoutes(fixture, islands, notes, 15, radius);
    return cachedRoutes;
  }

  function drawLinks(paths: Point[][], width: number, color = linkColor): void {
    if (paths.length === 0) return;
    drawing.beginPath();
    for (const path of paths) traceLink(drawing, path, 10);
    drawing.strokeStyle = color;
    drawing.lineWidth = width;
    drawing.lineCap = "round";
    drawing.stroke();
  }

  function threadAt(point: Point, routes = linkRoutes()): MapLink | undefined {
    if (!notes?.disconnect || threadSelection) return;
    if (threadHitPaths?.routes !== routes) {
      const paths = routes.notes.map(points => {
        const path = new Path2D();
        traceLink(path, points, 10);
        return path;
      });
      threadHitPaths = { routes, paths };
    }
    const world = worldPoint(camera, point);
    let closest: MapLink | undefined;
    let width = 18 / camera.scale;
    drawing.save();
    drawing.resetTransform();
    drawing.lineCap = drawing.lineJoin = "round";
    drawing.setLineDash([]);
    for (const [index, path] of threadHitPaths.paths.entries()) {
      drawing.lineWidth = width;
      if (!drawing.isPointInStroke(path, world.x, world.y)) continue;
      closest = fixture.links[index];
      // Narrow the hit stroke so nearby threads select the closest curve.
      let low = 0;
      for (let step = 0; step < 5; step++) {
        drawing.lineWidth = (low + width) / 2;
        if (drawing.isPointInStroke(path, world.x, world.y)) width = drawing.lineWidth;
        else low = drawing.lineWidth;
      }
    }
    drawing.restore();
    return closest;
  }

  function drawThreadPreview(routes: MapLinkRoutes): void {
    const selection = threadSelection;
    if (!selection) return;
    let pointer: Point | undefined;
    let target = selection.focused;
    if (selection.pointer) {
      const bounds = board.getBoundingClientRect();
      const hit = document.elementFromPoint(selection.pointer.x + bounds.left, selection.pointer.y + bounds.top);
      if (isMapSurface(hit)) {
        pointer = worldPoint(camera, selection.pointer);
        target = noteAtTarget(hit);
      }
    }
    if (target && !canChooseThreadTarget(selection, target)) target = undefined;
    if (selection.highlighted !== target) {
      if (selection.highlighted) labelFor(selection.highlighted).classList.remove("is-thread-target");
      if (target) labelFor(target).classList.add("is-thread-target");
      selection.highlighted = target;
    }

    let path: Point[] = [];
    if (target) {
      if (selection.preview?.target !== target || selection.preview.routes !== routes) {
        selection.preview = { target, routes, path: routes.routeNote(selection.source, target) };
      }
      path = selection.preview.path;
    }
    if (path.length === 0 && pointer) {
      const source = displayedNotePosition(selection.source);
      const { width, height } = displayedNoteSize(selection.source);
      if (selection.fromPoint) {
        // The loose thread leaves from the frame's connection dot at the middle of the lower edge.
        path = [{ x: source.x, y: source.y + height / 2 }, pointer];
      } else {
        const dx = pointer.x - source.x;
        const dy = pointer.y - source.y;
        const fromEdge = Math.max(Math.abs(dx) / (width / 2), Math.abs(dy) / (height / 2));
        if (fromEdge > 1) path = [{ x: source.x + dx / fromEdge, y: source.y + dy / fromEdge }, pointer];
      }
    }
    if (path.length === 0) return;
    drawing.setLineDash([5 / camera.scale, 4 / camera.scale]);
    drawLinks([path], 1.5 / camera.scale);
    drawing.setLineDash([]);
  }

  function syncZoomWidget(): void {
    const text = `${Math.round(camera.scale * 100)}%`;
    if (zoomLevel.textContent !== text) zoomLevel.textContent = text;
    const atLimboScale = Math.abs(camera.scale - limboCamera(viewport, radius).scale) < 0.0005;
    const atOverviewScale = Math.abs(camera.scale - mapOverview().scale) < 0.0005;
    limboButton.setAttribute("aria-current", String(atLimboScale));
    overviewButton.setAttribute("aria-current", String(!atLimboScale && atOverviewScale));
  }

  function mapOverview(): Camera {
    return overviewCamera(fixture.regions, viewport, radius, fixture.notes);
  }

  function boardHasReadableFill(cluster: MapCluster): boolean {
    const color = clusterColors(cluster).fill;
    const channels = [1, 3, 5].map(index => {
      const value = Number.parseInt(color.slice(index, index + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const [red, green, blue] = channels;
    // Keep the secondary excerpt ink above 4.5:1 even with a custom board color.
    return red * 0.2126 + green * 0.7152 + blue * 0.0722 <= (materials ? 0.049 : 0.065);
  }

  // The largest headline on a board is its label. Its id keys the board's automatic hue.
  function clusterLabel(cluster: MapCluster): MapNote | undefined {
    let label: MapNote | undefined;
    let size = 0;
    for (const note of cluster.notes) {
      const style = note.face.headlineStyle;
      if (!style) continue;
      const scale = style.scale * (note.mapScale ?? 1);
      if (scale > size || (scale === size && label && note.id < label.id)) {
        label = note;
        size = scale;
      }
    }
    return label;
  }

  function clusterColors(cluster: MapCluster): BoardColors {
    const custom = cluster.anchor && identities[cluster.anchor.id]?.color;
    if (custom) return boardColorsForFill(custom);
    const key = clusterLabel(cluster)?.id
      || cluster.notes.reduce((first, note) => note.id && (!first || note.id < first) ? note.id : first, "");
    return automaticBoardColors(key, regionColors.cool);
  }

  function drawBoardCaptions(visibleClusters: MapCluster[], readable: Set<MapCluster>, zIndex: number): void {
    const visible = new Set<string>();
    for (const cluster of visibleClusters) {
      if (!cluster.anchor || !cluster.caption) continue;
      const band = boardTerritory(cluster, displayedBoardCardBounds).caption!;
      const point = screenPoint(camera, { x: band.x, y: band.y + band.height / 2 });
      const width = band.width * camera.scale;
      if (width < 54 || point.x + width < 0 || point.x > viewport.x || point.y < -24 || point.y > viewport.y + 24) continue;
      const id = cluster.anchor.id;
      visible.add(id);
      let caption = captions.get(id);
      if (!caption) {
        caption = document.createElement("div");
        caption.className = "board-caption";
        captions.set(id, caption);
        labels.append(caption);
      }
      if (caption.textContent !== cluster.caption) caption.textContent = cluster.caption;
      caption.dataset.backed = String(!readable.has(cluster));
      caption.style.setProperty("--board-ink", clusterColors(cluster).ink);
      caption.style.translate = `${point.x}px ${point.y}px`;
      caption.style.maxWidth = `${width}px`;
      caption.style.fontSize = `${Math.max(12, Math.min(32, 30 * camera.scale))}px`;
      caption.style.zIndex = String(zIndex);
    }
    for (const [id, caption] of captions) {
      if (visible.has(id)) continue;
      caption.remove();
      captions.delete(id);
    }
  }

  function draw(time: number): void {
    framePending = false;
    advanceLimbo(time);
    advanceZoom(time);
    syncZoomWidget();
    const ratio = window.devicePixelRatio;
    const bufferWidth = Math.round(viewport.x * ratio);
    const bufferHeight = Math.round(viewport.y * ratio);
    if (canvas.width !== bufferWidth) canvas.width = bufferWidth;
    if (canvas.height !== bufferHeight) canvas.height = bufferHeight;
    drawing.setTransform(1, 0, 0, 1, 0, 0);
    drawing.clearRect(0, 0, bufferWidth, bufferHeight);
    const scale = camera.scale * ratio;
    drawing.setTransform(scale, 0, 0, scale, camera.x * ratio, camera.y * ratio);

    const showMapDetail = camera.scale >= mapDetailScale;
    board.dataset.showMapDetail = String(showMapDetail);
    board.dataset.showFrame = String(frameShown());
    board.dataset.canConnect = String(Boolean(notes?.connect));
    const paths = linkRoutes();
    drawLinks(paths.islands, 3.5);
    const limboAnchor = screenPoint(camera, { x: 0, y: -radius });
    limboAnchor.y += 9;
    limboLabel.style.translate = `${limboAnchor.x}px ${limboAnchor.y}px`;

    const drag = gesture?.moved ? gesture : undefined;
    const hoveredThread = hoverPoint && !gesture && !openedNote && threadAt(hoverPoint, paths);
    const hoverWorld = hoverPoint && !gesture && !openedNote && !hoveredThread && !selectedThread
      ? worldPoint(camera, hoverPoint)
      : undefined;
    const hoveredBoard = hoverWorld && clusterBoardAt(hoverWorld);
    const hovered = hoverWorld && !hoveredBoard && topRegionAt(fixture.regions, hoverWorld);
    board.dataset.overBoard = String(Boolean(hovered || hoveredBoard));
    board.dataset.overThread = String(Boolean(hoveredThread));
    const movingIsland = drag?.kind === "island" ? drag.region : undefined;
    const drawOrder = movingIsland
      ? [...fixture.regions.filter(region => region !== movingIsland), movingIsland]
      : fixture.regions;
    const layer = new Map<MapRegion, number>();
    const surfaces: MapMaterialBoard[] = [];
    for (const [index, region] of drawOrder.entries()) {
      const position = displayedIslandPosition(region);
      const tint = regionColors[region.tint];
      if (materials) {
        let shape = regionOutlines.get(region);
        if (!shape || shape.x !== position.x || shape.y !== position.y) {
          const { x, y } = position;
          shape = { x, y, outline: materialRoundRect({ x, y, width: regionWidth, height: regionHeight }, regionCorner) };
          regionOutlines.set(region, shape);
        }
        surfaces.push({ outline: shape.outline, tint });
      }
      drawing.beginPath();
      drawing.roundRect(position.x, position.y, regionWidth, regionHeight, regionCorner);
      if (!materials) {
        drawing.fillStyle = tint;
        drawing.fill();
      }
      if ((drag?.kind === "note" || drag?.kind === "island") && region === drag.region) {
        drawing.strokeStyle = selectionColor;
        drawing.lineWidth = 2 / camera.scale;
        drawing.stroke();
      } else if (region === hovered) {
        drawing.strokeStyle = selectionColor;
        drawing.lineWidth = 1 / camera.scale;
        drawing.stroke();
      }
      layer.set(region, index * 2);
      const label = regionLabels.get(region);
      const anchor = screenPoint(camera, position);
      if (label) {
        const inset = showMapDetail ? 14 : 0;
        const top = anchor.y + (showMapDetail ? 9 : -4);
        label.style.translate = `${anchor.x + inset}px ${top}px`;
        label.style.maxWidth = `${Math.max(0, regionWidth * camera.scale - inset * 2)}px`;
        label.style.zIndex = String(showMapDetail ? index * 2 + 1 : drawOrder.length * 2 + index + 1);
      }
    }

    const safeRadius = limboSafeRadius(Math.max(radius, captureRadius));
    const visibleClusters = previewClusters ?? clusters.clusters;
    prepareBoardTerritories(visibleClusters, displayedBoardCardBounds);
    if (visibleClusters.length) {
      drawing.save();
      drawing.beginPath();
      const origin = worldPoint(camera, { x: 0, y: 0 });
      drawing.rect(origin.x, origin.y, viewport.x / camera.scale, viewport.y / camera.scale);
      drawing.moveTo(safeRadius, 0);
      drawing.arc(0, 0, safeRadius, 0, 2 * Math.PI);
      drawing.clip("evenodd");
      for (const cluster of visibleClusters) {
        const territory = boardTerritory(cluster, displayedBoardCardBounds);
        const tint = clusterColors(cluster).fill;
        const selected = cluster === hoveredBoard || (drag?.kind === "board" && cluster.notes.some(note => drag.cluster.notes.includes(note)));
        if (materials) surfaces.push({ outline: territory.outline, tint, clearLimbo: true });
        if (!materials || selected) traceBoard(drawing, territory);
        if (!materials) {
          drawing.fillStyle = tint;
          drawing.fill("evenodd");
        }
        if (selected) {
          drawing.strokeStyle = selectionColor;
          drawing.lineWidth = 1.5 / camera.scale;
          drawing.stroke();
        } else if (!materials) {
          drawing.strokeStyle = "rgba(232, 228, 222, 0.22)";
          drawing.lineWidth = 1 / camera.scale;
          drawing.stroke();
        }
      }
      drawing.restore();
    }
    materials?.draw({
      camera, viewport, width: bufferWidth, height: bufferHeight, boards: surfaces, radius, safeRadius,
    });
    const readable = new Set(visibleClusters.filter(boardHasReadableFill));
    drawBoardCaptions(visibleClusters, readable, layer.size * 2 + 1);
    const anchors = new Set(visibleClusters.flatMap(cluster => cluster.anchor ? [cluster.anchor] : []));
    const boardInk = new Map<MapNote, string>();
    const boardHue = new Map<MapNote, { colors: BoardColors; rank: "board" | "section" }>();
    for (const cluster of visibleClusters) {
      const ink = readable.has(cluster) ? "bare" : "backed";
      const colors = clusterColors(cluster);
      const label = clusterLabel(cluster);
      for (const note of cluster.notes) {
        boardInk.set(note, ink);
        boardHue.set(note, { colors, rank: note === label ? "board" : "section" });
      }
    }

    drawing.strokeStyle = limboColor;
    if (!materials) {
      drawing.beginPath();
      drawing.arc(0, 0, radius, 0, 2 * Math.PI);
      drawing.globalAlpha = 0.48;
      drawing.lineWidth = 1.5 / camera.scale;
      drawing.stroke();
      drawing.globalAlpha = 1;
    }
    if (drag?.kind === "note" || drag?.kind === "board") {
      drawing.save();
      drawing.beginPath();
      drawing.arc(0, 0, safeRadius, 0, 2 * Math.PI);
      drawing.globalAlpha = 0.45;
      drawing.lineWidth = 1 / camera.scale;
      drawing.setLineDash([4 / camera.scale, 5 / camera.scale]);
      drawing.stroke();
      drawing.restore();
    }

    if (openedNote && inlineEdit) {
      const related: Point[][] = [];
      const ambient: Point[][] = [];
      for (const [index, path] of paths.notes.entries()) {
        const link = fixture.links[index];
        (link.from === openedNote || link.to === openedNote ? related : ambient).push(path);
      }
      drawing.globalAlpha = 0.34;
      drawLinks(ambient, 1.45);
      drawing.globalAlpha = 1;
      drawLinks(related, Math.max(1.4 / camera.scale, 1.45));
    } else {
      drawLinks(paths.notes, 1.45);
    }
    const activeThread = selectedThread ?? hoveredThread;
    if (activeThread) {
      const path = paths.notes[fixture.links.indexOf(activeThread)];
      if (path) drawLinks([path], Math.max(2.5 / camera.scale, 2.25), selectedThread ? selectionColor : linkColor);
    }
    drawSnapGuides();
    for (const note of fixture.notes) {
      const { element, label, image, heading, excerpt, detail } = noteCards.get(note)!;
      const ink = boardInk.get(note);
      if (ink) element.dataset.boardInk = ink;
      else delete element.dataset.boardInk;
      const hue = boardHue.get(note);
      if (hue?.colors.ink !== element.dataset.boardHue || hue?.rank !== element.dataset.labelRank) {
        if (hue) {
          element.dataset.boardHue = hue.colors.ink;
          element.dataset.labelRank = hue.rank;
          element.style.setProperty("--board-ink", hue.colors.ink);
          element.style.setProperty("--section-ink", hue.colors.sectionInk);
        } else {
          delete element.dataset.boardHue;
          delete element.dataset.labelRank;
          element.style.removeProperty("--board-ink");
          element.style.removeProperty("--section-ink");
        }
      }
      if (anchors.has(note) !== (element.dataset.anchor !== undefined)) {
        if (anchors.has(note)) {
          element.dataset.anchor = "";
          label.setAttribute("aria-description", "Board anchor");
        } else {
          delete element.dataset.anchor;
          label.removeAttribute("aria-description");
        }
      }
      const bounds = displayedNoteBounds(note);
      const noteWidth = bounds.width * camera.scale;
      const noteHeight = bounds.height * camera.scale;
      const isDragged = (drag?.kind === "note" || drag?.kind === "resize") && drag.note === note;
      const { x: left, y: top } = screenPoint(camera, bounds);
      element.hidden = left + noteWidth < 0 || left > viewport.x || top + noteHeight < 0 || top > viewport.y;
      if (!element.hidden) {
        showLocalNoteImage(image, note.face.image, notes);
        element.style.width = `${noteWidth}px`;
        element.style.height = `${noteHeight}px`;
        element.style.translate = `${left}px ${top}px`;
        const compactFrame = noteWidth < 40 || noteHeight < 28;
        if (compactFrame !== (element.dataset.compactFrame !== undefined)) {
          if (compactFrame) element.dataset.compactFrame = "";
          else delete element.dataset.compactFrame;
        }
        const passage = displayedPassageSize(note);
        const faceSize = passage ?? note.face;
        const textScale = camera.scale * displayedNoteScale(note);
        label.style.width = `${faceSize.width}px`;
        label.style.height = `${faceSize.height}px`;
        label.style.scale = String(textScale);
        const headline = note.face.headlineStyle;
        const style = note.mapTextStyle ?? defaultMapTextStyle;
        const thresholds = textThresholds.get(style.font)!;
        const readableScale = textScale * mapTextScale(style);
        showMapText(heading, headline
          ? (showMapDetail || headline.showInOverview) && textScale * headline.scale / 100 >= headlineTitleScale
          : readableScale >= (passage ? thresholds.passage.title : thresholds.excerpt.title));
        if (note.face.kind === "list") showMapText(detail, textScale >= thresholds.excerpt.title);
        showMapText(excerpt, readableScale >= (passage ? thresholds.passage.body
          : note.face.kind === "line" ? thresholds.line
          : note.face.kind === "color" ? thresholds.excerpt.title : thresholds.excerpt.body));
        if (passage && note.face.image) image.style.height = `${passageImageHeight(note.face.image, passage.width)}px`;
        const islandLayer = note.region ? layer.get(note.region) : undefined;
        // The selected card sits above its neighbors so their faces never cover its handles.
        element.style.zIndex = String(note === selectedNote ? layer.size * 2 + 2
          : isDragged || islandLayer === undefined ? layer.size * 2 : islandLayer);
      }
    }
    drawThreadPreview(paths);
    const marquee = gesture?.kind === "marquee" && gesture.moved ? gesture : undefined;
    selectionBox.hidden = !marquee;
    if (marquee) {
      const from = screenPoint(camera, marquee.origin);
      selectionBox.style.left = `${Math.min(from.x, marquee.last.x)}px`;
      selectionBox.style.top = `${Math.min(from.y, marquee.last.y)}px`;
      selectionBox.style.width = `${Math.abs(marquee.last.x - from.x)}px`;
      selectionBox.style.height = `${Math.abs(marquee.last.y - from.y)}px`;
    }
    syncNotePanel();
    positionQuickLine();
  }

  function pointerPosition(event: MouseEvent): Point {
    const bounds = board.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  function noteAtTarget(target: EventTarget | null): MapNote | undefined {
    const card = target instanceof HTMLElement ? target.closest<HTMLElement>("[data-note]") : null;
    return card ? fixture.notes.find(note => note.id === card.dataset.note) : undefined;
  }

  function isMapSurface(target: EventTarget | null): boolean {
    return target instanceof HTMLElement
      && !target.closest("#quick-line, #map-zoom, #open-note, #map-actions, #map-tools, #map-favorites, #thread-controls, #thread-actions, .map-dialog");
  }

  function imageDropTarget(target: EventTarget | null): ImageDropTarget | undefined {
    if (!notes || imageDrop || gesture || closingNote || threadSelection?.saving || disconnecting
      || settingsDialog.open || pileDialog.open || boardDialog.open || confirmPrompt.isOpen() || board.querySelector("#world-switcher:popover-open")) return;
    if (openedNote) {
      if (acceptsImages(openedNote) && editor && target instanceof Node && notePanel.contains(target)) return "editor";
      return;
    }
    if (isMapSurface(target)) {
      const note = noteAtTarget(target);
      if (!note || acceptsImages(note)) return note ?? "map";
    }
  }

  function acceptsImages(note: MapNote): boolean {
    return note.face.kind !== "headline" && !isBlockKind(note.face.kind);
  }

  function highlightImageDrop(target: ImageDropTarget | undefined): void {
    if (highlightedImageDrop === target) return;
    const element = (item: ImageDropTarget | undefined) => item === "editor" ? notePanel
      : typeof item === "object" ? noteCards.get(item)?.label : undefined;
    element(highlightedImageDrop)?.classList.remove("is-image-drop-target");
    highlightedImageDrop = target;
    element(target)?.classList.add("is-image-drop-target");
  }

  function showImageDropGhost(target?: ImageDropTarget, pointer?: Point): void {
    highlightImageDrop(target);
    imageDropGhost.hidden = !target || !pointer;
    if (!target || !pointer) {
      limboImageGhost = undefined;
      return;
    }
    if (target === "map") {
      const point = worldPoint(camera, pointer);
      const inLimbo = Math.hypot(point.x, point.y) <= limboRadius(fixture.notes);
      const anchor = inLimbo
        ? screenPoint(camera, limboImageGhost ??= firstLimboPosition(fixture.notes, imageGhostSize))
        : pointer;
      imageDropGhost.dataset.mode = "placement";
      imageDropGhost.style.width = `${Math.max(72, Math.min(288, imageGhostSize.width * camera.scale))}px`;
      imageDropGhost.style.left = `${anchor.x}px`;
      imageDropGhost.style.top = `${anchor.y}px`;
    } else {
      imageDropGhost.dataset.mode = "attachment";
      imageDropGhost.style.width = "72px";
      imageDropGhost.style.left = `${Math.min(viewport.x - 76, pointer.x + 12)}px`;
      imageDropGhost.style.top = `${Math.min(viewport.y - 49, pointer.y + 12)}px`;
    }
  }

  // Creates notes around a map point. Notes with an offset keep their arrangement and the rest form a row.
  async function placeNewNotes(storage: NotesBridge, point: Point, items: NewMapNote[], failures: string[]): Promise<MapNote[]> {
    const inLimbo = Math.hypot(point.x, point.y) <= limboRadius(fixture.notes);
    let targetBoard = clusterBoardAt(point)?.layout;
    const direction = point.x < 0 ? -1 : 1;
    let nextEdge: number | undefined;
    const placed: MapNote[] = [];
    for (const { markdown, offset, style } of items) {
      const face = mapNoteFace(markdown, false, style?.mapTextStyle, style?.mapWidth);
      const position = inLimbo ? firstLimboPosition(fixture.notes, face)
        : offset ? { x: point.x + offset.x, y: point.y + offset.y }
        : { x: nextEdge === undefined ? point.x : nextEdge + direction * face.width / 2, y: point.y };
      const region = inLimbo || targetBoard || clusterBoardAt(position) ? undefined : topRegionAt(fixture.regions, position);
      const placement: NotePlacement = {
        ...style,
        x: position.x - (region?.x ?? 0),
        y: position.y - (region?.y ?? 0),
        regionId: region?.id ?? null,
        ...(inLimbo && { inLimbo: true }),
      };
      try {
        const note = await storage.create(placement, markdown);
        const created = placeStoredNote({ ...note, placement });
        placed.push(created);
        uiSounds.play("create");
        const target = targetBoard && clusters.clusters.find(cluster => cluster.layout === targetBoard);
        if (target) {
          targetBoard = putOnBoard(target, created);
          commitNoteMoves([created]);
        }
        nextEdge = position.x + direction * (face.width / 2 + 24);
      } catch {
        failures.push(face.kind === "photo" ? "Could not create an image note." : "Could not create a note.");
      }
    }
    return placed;
  }

  async function acceptImageDrop(target: ImageDropTarget, point: Point, files: File[]): Promise<void> {
    if (!notes || !files.length) return;
    try {
      if (target === "editor") {
        await editor?.addImages(files);
        return;
      }
      const { references, failures } = await importImageReferences(notes, files);
      if (target === "map") {
        await placeNewNotes(notes, point, references.map(markdown => ({ markdown })), failures);
      } else if (references.length) {
        const base = target.body;
        const markdown = base + imageReferenceSuffix(base, references, splitNoteMarkdown(base).lineBreak);
        const result = await notes.save(target.id, base, markdown);
        if (result.kind === "saved") updateMarkdown(target.id, markdown);
        else {
          if (result.markdown !== null) updateMarkdown(target.id, result.markdown);
          showLayoutStatus(`The note changed on disk. Your edits were saved to ${result.recoveryPath}`);
          return;
        }
      }
      if (failures.length) showLayoutStatus(failures[0]);
    } catch {
      showLayoutStatus("The image drop could not be saved.");
    }
  }

  function queueImageDrop(target: ImageDropTarget, point: Point, files: File[]): void {
    if (imageDrop || !files.length) return;
    if (target !== "editor") {
      clearThreadSelection();
      hideSelectedThread();
      dismissCaptureMenu();
    }
    imageDrop = acceptImageDrop(target, point, files).finally(() => { imageDrop = undefined; });
  }

  board.addEventListener("dragover", event => {
    const transfer = event.dataTransfer;
    if (!transfer?.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    const target = imageDropTarget(event.target);
    transfer.dropEffect = target ? "copy" : "none";
    showImageDropGhost(target, pointerPosition(event));
  }, true);
  board.addEventListener("dragleave", event => {
    if (!(event.relatedTarget instanceof Node) || !board.contains(event.relatedTarget)) showImageDropGhost();
  });
  window.addEventListener("blur", () => showImageDropGhost());
  board.addEventListener("drop", event => {
    const transfer = event.dataTransfer;
    if (!transfer || (!transfer.types.includes("Files") && !transfer.files.length)) return;
    event.preventDefault();
    event.stopPropagation();
    showImageDropGhost();
    const target = imageDropTarget(event.target);
    if (target) queueImageDrop(target, worldPoint(camera, pointerPosition(event)), Array.from(transfer.files));
  }, true);

  function dismissCaptureMenu(refocus = false): void {
    if (!captureMenu) return;
    captureMenu = undefined;
    captureInput.value = "";
    actions.hidden = true;
    if (refocus) board.focus({ preventScroll: true });
  }

  function islandBounds(position: Point): LinkRect {
    return { x: position.x, y: position.y, width: regionWidth, height: regionHeight };
  }

  function boardBounds(cluster: MapCluster): LinkRect {
    return noteEnvelope(cluster.notes);
  }

  function dragBounds(drag: NoteGesture | BoardGesture | IslandGesture, position: Point): LinkRect {
    if (drag.kind === "note") return mapNoteBounds(drag.note, position);
    if (drag.kind === "island") return islandBounds(position);
    const bounds = boardBounds(drag.cluster);
    return { ...bounds, x: bounds.x + position.x, y: bounds.y + position.y };
  }

  function drawSnapGuides(): void {
    if (!gesture?.moved || gesture.kind === "pan" || gesture.kind === "thread"
      || gesture.kind === "marquee" || gesture.kind === "group") return;
    const drag = gesture;
    if (drag.kind === "resize") {
      if (!drag.snap) return;
      drawing.beginPath();
      traceResizeGuides(drawing, drag.snap, displayedNoteBounds(drag.note), camera.scale);
    } else {
      if (!drag.snaps.x && !drag.snaps.y) return;
      drawing.beginPath();
      tracePlacementGuides(drawing, drag.snaps, dragBounds(drag, drag.position), camera.scale);
    }
    drawing.strokeStyle = selectionColor;
    drawing.lineWidth = 1.25 / camera.scale;
    drawing.stroke();
  }

  function otherNoteBounds(source: MapNote, insideLimbo: boolean): LinkRect[] {
    return fixture.notes.filter(note => note !== source && Boolean(note.inLimbo) === insideLimbo)
      .map(note => mapNoteBounds(note));
  }

  function snapTargets(drag: NoteGesture | BoardGesture | IslandGesture, insideLimbo: boolean): LinkRect[] {
    if (drag.kind === "note") return otherNoteBounds(drag.note, insideLimbo);
    const grouped = new Set(clusters.clusters.flatMap(cluster => cluster.notes));
    return [
      ...fixture.regions.filter(region => drag.kind !== "island" || region !== drag.region).map(islandBounds),
      ...clusters.clusters.filter(cluster => drag.kind !== "board" || cluster !== drag.cluster).map(boardBounds),
      ...fixture.notes.filter(note => !note.region && !note.inLimbo && !grouped.has(note)).map(note => mapNoteBounds(note)),
    ];
  }

  function snapDrag(
    drag: NoteGesture | BoardGesture | IslandGesture, raw: Point, allowed: (point: Point) => boolean, insideLimbo = false,
  ): Point {
    const prior = drag.snaps;
    drag.snaps = {};
    if (!snapping || drag.skipSnapping || !allowed(raw)) return raw;
    const bounds = dragBounds(drag, raw);
    const snaps = placementSnaps(bounds, snapTargets(drag, insideLimbo), camera.scale, prior);
    const position = {
      x: raw.x + ((snaps.x?.position ?? bounds.x) - bounds.x),
      y: raw.y + ((snaps.y?.position ?? bounds.y) - bounds.y),
    };
    if (!allowed(position)) return raw;
    drag.snaps = snaps;
    if ((snaps.x && snaps.x.position !== prior.x?.position) || (snaps.y && snaps.y.position !== prior.y?.position)) {
      uiSounds.play("snap");
    }
    return position;
  }

  function showFrameValues(card: NoteCard, scale: number, width: number): void {
    const percent = Math.round(scale * 100);
    card.resizeHandle.setAttribute("aria-valuenow", String(percent));
    card.resizeHandle.setAttribute("aria-valuetext", `${percent} percent`);
    const pixels = Math.round(width);
    card.widthHandle.setAttribute("aria-valuenow", String(pixels));
    card.widthHandle.setAttribute("aria-valuetext", `${pixels} pixels wide`);
  }

  function showNoteFrameValues(note: MapNote): void {
    showFrameValues(noteCards.get(note)!, note.mapScale ?? 1, (note.passageSize ?? note.face).width);
  }

  function commitNoteScale(note: MapNote, scale: number, position: Point): void {
    if (scale === (note.mapScale ?? 1)) return;
    note.mapScale = scale === 1 ? undefined : scale;
    showNoteFrameValues(note);
    commitNoteDimensions(note, position);
  }

  function commitNoteWidth(note: MapNote, width: number, position?: Point): void {
    const previous = mapNoteBounds(note);
    note.mapWidth = width;
    refreshMapNoteFace(note);
    syncNoteFace(note, noteCards.get(note)!);
    commitNoteDimensions(note, position ?? resizedNotePosition(previous, mapNoteSize(note)));
  }

  async function commitShapeSize(note: MapNote, size: NoteImageSize, position: Point, previousFace: MapNoteFace): Promise<void> {
    const parts = splitNoteMarkdown(note.body);
    if (!notes || !parts.shapeStyle) return;
    const base = note.body;
    const previousPosition = note.position;
    const markdown = writeShapeMarkdown(parts, parts.title, { ...parts.shapeStyle, ...size });
    note.body = markdown;
    refreshMapNoteFace(note);
    syncNoteFace(note, noteCards.get(note)!);
    commitNoteDimensions(note, position);
    try {
      const result = await notes.save(note.id, base, markdown);
      if (result.kind === "conflict") {
        if (result.markdown !== null) updateMarkdown(note.id, result.markdown);
        showLayoutStatus(`The note changed on disk. Your edits were saved to ${result.recoveryPath}`);
      }
    } catch {
      note.body = base;
      note.face = previousFace;
      syncNoteFace(note, noteCards.get(note)!);
      commitNoteDimensions(note, previousPosition);
      showLayoutStatus("The shape size could not be saved.");
    }
  }

  function commitPassage(note: MapNote, passage: MapPassage, measured?: NoteImageSize, position?: Point): void {
    const previous = mapNoteBounds(note);
    note.mapPassage = passage;
    note.passageSize = passage.shown ? measured ?? measurePassage(note, passage.width) : undefined;
    syncNoteFace(note, noteCards.get(note)!);
    commitNoteDimensions(note, position ?? resizedNotePosition(previous, mapNoteSize(note)));
  }

  function commitNoteDimensions(note: MapNote, position: Point): void {
    note.position = position;
    const layout = noteBoardLayout(note);
    if (layout && !layout.autolayout) {
      const members = layout.members.map(member => member.id === note.id ? boardMember(note, layout.origin) : member);
      replaceBoardLayout(layout, { ...layout, members });
    }
    cachedRoutes = undefined;
    if (note.inLimbo) reflowLimbo();
    commitNoteMoves([note]);
    redraw();
  }

  function previewResize(drag: ResizeGesture): void {
    const pointer = worldPoint(camera, drag.last);
    const { bounds, handle, note } = drag;
    const { width, height } = bounds;
    // Measure the drag outward from the dragged corner or side.
    const dx = (pointer.x - drag.startPoint.x) * (handle.endsWith("w") ? -1 : 1);
    const useSnapping = snapping && !drag.skipSnapping;
    const card = noteCards.get(note)!;
    const shapeStyle = drag.face.shapeStyle;
    if (shapeStyle) {
      // Shapes take a new width and height. A square or circle keeps equal sides.
      const scale = drag.scale;
      const dy = (pointer.y - drag.startPoint.y) * (handle.startsWith("n") ? -1 : 1);
      const sideways = handle === "w" || handle === "e";
      const clampSide = (value: number) => Math.min(maxShapeSize, Math.max(minShapeSize, Math.round(value / scale)));
      let next: NoteImageSize;
      if (shapeStyle.shape === "rectangle") {
        next = { width: clampSide(width + dx), height: sideways ? shapeStyle.height : clampSide(height + dy) };
      } else {
        const ratio = sideways ? 1 + dx / width : 1 + (dx * width + dy * height) / (width ** 2 + height ** 2);
        const side = clampSide(width * ratio);
        next = { width: side, height: side };
      }
      if (next.width === drag.shapeSize?.width && next.height === drag.shapeSize.height) return;
      drag.shapeSize = next;
      note.face = { ...drag.face, ...next, shapeStyle: { ...shapeStyle, ...next } };
      syncNoteFace(note, card);
    } else if (handle === "w" || handle === "e") {
      const scale = drag.scale;
      const [min, max] = drag.passageSize ? [minPassageWidth, maxPassageWidth] : [minMapWidth, maxMapWidth];
      const rawWidth = width + dx;
      const limits: SnapRange = [min * scale, max * scale];
      const target = useSnapping ? matchResizeWidth(bounds, rawWidth, drag.targets, camera.scale, limits, drag.snap?.target) : undefined;
      drag.snap = target && { axis: "x", target };
      const nextWidth = target ? target.width / scale : Math.min(max, Math.max(min, Math.round(rawWidth / scale)));
      if (drag.passageSize) {
        if (nextWidth === drag.passageSize.width) return;
        drag.passageSize = measurePassage(note, nextWidth);
      } else {
        if (nextWidth === (drag.width ?? note.face.width)) return;
        drag.width = nextWidth;
        refreshMapNoteFace(note, nextWidth);
        syncNoteFace(note, card);
      }
    } else {
      const dy = (pointer.y - drag.startPoint.y) * (handle.startsWith("n") ? -1 : 1);
      const ratio = 1 + (dx * width + dy * height) / (width ** 2 + height ** 2);
      const rawScale = (note.mapScale ?? 1) * ratio;
      const base = drag.passageSize ?? note.face;
      const origin = anchoredNoteBounds(bounds, mapNoteSize(note, clampMapNoteScale(rawScale), drag.passageSize), handle);
      const snap = useSnapping ? matchResize(origin, base, rawScale, drag.targets, camera.scale, drag.snap) : undefined;
      drag.snap = snap;
      const scale = snap?.scale ?? clampMapNoteScale(rawScale);
      if (scale === drag.scale) return;
      drag.scale = scale;
    }
    const size = displayedNoteSize(note);
    const anchored = anchoredNoteBounds(bounds, size, handle);
    drag.position = { x: anchored.x + size.width / 2, y: anchored.y + size.height / 2 };
    cachedRoutes = undefined;
    showFrameValues(card, drag.scale, (drag.passageSize ?? note.face).width);
    if (!drag.note.region && !drag.note.inLimbo) {
      const layout = noteBoardLayout(drag.note);
      const cluster = layout?.autolayout && clusters.clusters.find(item => item.layout === layout);
      if (cluster) {
        previewMasonry = masonryPositions(cluster.notes, masonryOrigin(layout), captureRadius, displayedNoteSize);
      }
      previewClusters = mapClusters(fixture.notes, priorContacts, captureRadius, identities,
        displayedBoardCardBounds, onOpenGround, boardLayouts).clusters;
    }
  }

  function previewNoteDrop(drag: NoteGesture, source: BoardLayout | undefined): void {
    const target = drag.targetBoard?.layout;
    const layouts = boardLayouts.map(layout => {
      const order = layout === target ? drag.order ?? [...layout.order.filter(id => id !== drag.note.id), drag.note.id]
        : layout === source ? layout.order.filter(id => id !== drag.note.id) : layout.order;
      return order === layout.order ? layout : { ...layout, order };
    });
    previewMasonry = new Map();
    const byId = new Map(fixture.notes.filter(note => note === drag.note || onOpenGround(note)).map(note => [note.id, note]));
    for (const [index, layout] of layouts.entries()) {
      if (layout === boardLayouts[index] || !layout.autolayout) continue;
      const members = layout.order.flatMap(id => byId.get(id) ?? []);
      for (const [note, point] of masonryPositions(members, masonryOrigin(layout), captureRadius)) {
        previewMasonry.set(note, point);
      }
    }
    previewClusters = mapClusters(fixture.notes, priorContacts, captureRadius, identities, displayedBoardCardBounds,
      note => note === drag.note ? !drag.region : onOpenGround(note), layouts).clusters;
  }

  function positionDrag(): void {
    if (!gesture?.moved || gesture.kind === "pan" || gesture.kind === "thread") return;
    const drag = gesture;
    if (drag.kind === "resize") {
      previewResize(drag);
      return;
    }
    if (drag.kind === "marquee") {
      selectGroup([...drag.base, ...notesInBox(drag.origin, worldPoint(camera, drag.last))]);
      return;
    }
    cachedRoutes = undefined;
    if (drag.kind === "group") {
      const end = worldPoint(camera, drag.last);
      const delta = { x: end.x - drag.grabbedAt.x, y: end.y - drag.grabbedAt.y };
      const shifted = (note: MapNote) => ({ x: note.position.x + delta.x, y: note.position.y + delta.y });
      // Like a board, the group stops at Limbo's buffer and keeps its last clear position.
      if ([...drag.members].every(note => noteClearsLimbo(note, shifted(note), captureRadius))) drag.delta = delta;
      previewClusters = mapClusters(fixture.notes, priorContacts, captureRadius, identities, displayedNoteBounds,
        onOpenGround, boardLayouts).clusters;
      return;
    }
    if (drag.kind === "board") {
      const end = worldPoint(camera, drag.last);
      const delta = { x: end.x - drag.grabbedAt.x, y: end.y - drag.grabbedAt.y };
      const layout = drag.cluster.layout;
      const visible = boardBounds(drag.cluster);
      const manual = layout?.autolayout && new Map(layout.members.map(member => [member.id, manualBoardPosition(layout, member)]));
      const allowed = (point: Point) => {
        if (manual && !noteBoundsClearLimbo({ ...visible, x: visible.x + point.x, y: visible.y + point.y }, captureRadius)) return false;
        return drag.cluster.notes.every(note => {
          const position = (manual && manual.get(note.id)) || note.position;
          return noteClearsLimbo(note, { x: position.x + point.x, y: position.y + point.y }, captureRadius);
        });
      };
      const position = snapDrag(drag, delta, allowed);
      if (allowed(position)) drag.position = position;
      previewClusters = mapClusters(fixture.notes, priorContacts, captureRadius, identities, displayedNoteBounds,
        onOpenGround, boardLayouts).clusters;
      return;
    }
    const raw = worldPoint(camera, { x: drag.last.x - drag.offset.x, y: drag.last.y - drag.offset.y });
    if (drag.kind === "note") {
      const inLimbo = (point: Point) => Math.hypot(point.x, point.y) <= captureRadius;
      const inside = inLimbo(raw);
      const allowed = inside ? inLimbo : (point: Point) => noteClearsLimbo(drag.note, point, captureRadius);
      const pointer = worldPoint(camera, drag.last);
      const source = noteBoardLayout(drag.note);
      const target = clusterBoardAt(pointer);
      const conflictingAnchor = identities[drag.note.id] && target?.layout?.order.some(id => id !== drag.note.id && identities[id]);
      drag.targetBoard = target?.layout && !inside && allowed(raw) && !conflictingAnchor ? target : undefined;
      drag.order = drag.targetBoard?.layout?.autolayout ? masonryInsertion(drag.targetBoard.notes, drag.note, pointer) : undefined;
      if (source?.autolayout || drag.order) {
        drag.snaps = {};
        drag.position = raw;
      } else {
        drag.position = snapDrag(drag, raw, allowed, inside);
      }
      drag.region = !drag.targetBoard && noteClearsLimbo(drag.note, drag.position, captureRadius)
        ? regionAt(fixture.regions, drag.position, drag.region) : undefined;
      previewNoteDrop(drag, source);
    } else {
      const position = snapDrag(drag, raw, point => islandDistanceFromLimbo(point.x, point.y) >= radius + islandLimboGap);
      drag.position = clearOfLimbo(position, radius);
    }
  }

  function updateGesture(event: PointerEvent): void {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const point = pointerPosition(event);
    if (!gesture.moved && Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < 4) return;
    const lifts = gesture.kind !== "pan" && gesture.kind !== "thread" && gesture.kind !== "marquee";
    if (!gesture.moved && lifts) uiSounds.play("lift");
    gesture.moved = true;
    if (gesture.kind === "pan") {
      shiftCamera(point.x - gesture.last.x, point.y - gesture.last.y);
    } else if (lifts) {
      if ("skipSnapping" in gesture) gesture.skipSnapping = event.shiftKey;
      if (gesture.kind !== "resize") board.classList.add("is-grabbing");
    }
    if (gesture.kind === "note") labelFor(gesture.note).classList.add("is-dragged");
    gesture.last = point;
    positionDrag();
    redraw();
  }

  function commitIsland(drag: IslandGesture): void {
    const { region } = drag;
    moveIsland(region, drag.position);
    islandHomes.set(region, { ...drag.position });
    fixture.regions.splice(fixture.regions.indexOf(region), 1);
    fixture.regions.push(region);
    reflowLimbo();
  }

  function commitGroupMove({ members, delta }: GroupGesture): void {
    if (!delta.x && !delta.y) return;
    const shift = (point: Point) => ({ x: point.x + delta.x, y: point.y + delta.y });
    // A board whose every card moves travels whole. Cards taken from a board leave it.
    for (const layout of boardLayouts.slice()) {
      const live = fixture.notes.filter(note => layout.order.includes(note.id));
      if (!live.length) continue;
      if (live.every(note => members.has(note))) {
        replaceBoardLayout(layout, { ...layout, origin: shift(layout.origin) });
      } else {
        for (const note of live) {
          const current = members.has(note) && noteBoardLayout(note);
          if (current) leaveBoard(current, note);
        }
      }
    }
    let leftLimbo = false;
    for (const note of members) {
      if (note.inLimbo) {
        note.inLimbo = undefined;
        leftLimbo = true;
      }
      note.position = shift(note.position);
      note.region = noteBoardLayout(note) ? undefined : regionAt(fixture.regions, note.position, note.region);
    }
    if (leftLimbo) reflowLimbo();
    commitNoteMoves([...members]);
  }

  function endGesture(pointerId: number, event?: PointerEvent): void {
    if (!gesture || gesture.pointerId !== pointerId) return;
    if (event) updateGesture(event);
    const completed = gesture;
    const commit = event !== undefined;
    gesture = undefined;
    previewClusters = undefined;
    previewMasonry = undefined;
    if (commit) movedOnLastRelease = completed.moved;
    if (commit && completed.moved && completed.kind !== "pan" && completed.kind !== "thread" && completed.kind !== "marquee") {
      uiSounds.play("drop");
    }
    board.classList.remove("is-grabbing");
    if ((completed.kind === "thread" || completed.kind === "island" || completed.kind === "board")
      && commit && !completed.moved && completed.thread) {
      showSelectedThread(completed.thread, completed.last);
    } else if (completed.kind === "pan") {
      if (commit && !completed.moved && completed.toggle && noteCards.has(completed.toggle)) toggleSelected(completed.toggle);
    } else if (completed.kind === "marquee") {
      if (commit && completed.moved && selectedItems().length > completed.base.length) uiSounds.play("select");
    } else if (completed.kind === "group") {
      cachedRoutes = undefined;
      if (commit && completed.moved) {
        commitGroupMove(completed);
      } else if (commit) {
        // A click inside the group narrows the selection to that item, as in Explorer.
        selectNote(completed.note);
        labelFor(completed.note).focus({ preventScroll: true });
      }
    } else if (completed.kind === "note") {
      cachedRoutes = undefined;
      labelFor(completed.note).classList.remove("is-dragged");
      if (commit && completed.moved) {
        labelFor(completed.note).focus({ preventScroll: true });
        const wasInLimbo = completed.note.inLimbo;
        const inside = Math.hypot(completed.position.x, completed.position.y) <= captureRadius;
        if (!wasInLimbo || inside || noteClearsLimbo(completed.note, completed.position, captureRadius)) {
          const source = noteBoardLayout(completed.note);
          if (source && source !== completed.targetBoard?.layout) leaveBoard(source, completed.note);
          completed.note.position = completed.position;
          completed.note.region = completed.region;
          completed.note.inLimbo = inside ? true : undefined;
          if (completed.targetBoard) putOnBoard(completed.targetBoard, completed.note, completed.order);
          if (wasInLimbo || inside) reflowLimbo();
          commitNoteMoves([completed.note]);
        }
      } else if (commit && completed.toggleItem !== undefined && !threadSelection) {
        labelFor(completed.note).focus({ preventScroll: true });
        void toggleListItem(completed.note, completed.toggleItem);
      } else if (commit) {
        // The first click selects. A click on the selected item opens it, like the second click of a double-click.
        if (threadSelection || completed.wasSelected) {
          void activateNote(completed.note, { point: { x: event.clientX, y: event.clientY }, title: completed.editTitle });
        } else {
          labelFor(completed.note).focus({ preventScroll: true });
        }
      }
    } else if (completed.kind === "resize") {
      cachedRoutes = undefined;
      board.classList.remove("is-resizing");
      delete board.dataset.resizeHandle;
      const card = noteCards.get(completed.note)!;
      card.element.classList.remove("is-resizing");
      const { note, passageSize, width, handle } = completed;
      const sideways = handle === "w" || handle === "e";
      if (commit && completed.moved && completed.shapeSize) {
        void commitShapeSize(note, completed.shapeSize, completed.position, completed.face);
      } else if (commit && completed.moved) {
        if (!sideways) commitNoteScale(note, completed.scale, completed.position);
        else if (passageSize && passageSize.width !== note.passageSize?.width) {
          commitPassage(note, { width: passageSize.width, shown: true }, passageSize, completed.position);
        } else if (!passageSize && width !== undefined && width !== note.mapWidth) {
          commitNoteWidth(note, width, completed.position);
        }
      } else if (note.face !== completed.face) {
        note.face = completed.face;
        syncNoteFace(note, card);
      }
      showNoteFrameValues(note);
    } else if (completed.kind === "island") {
      cachedRoutes = undefined;
      if (commit && completed.moved) {
        commitIsland(completed);
        void storage?.saveIsland(completed.region.id, completed.position).catch(saveFailed);
      }
    } else if (completed.kind === "board") {
      cachedRoutes = undefined;
      const { x, y } = completed.position;
      if (commit && completed.moved && (x !== 0 || y !== 0)) {
        const layout = completed.cluster.layout;
        if (layout) {
          const origin = { x: layout.origin.x + x, y: layout.origin.y + y };
          const first = mapNoteBounds(completed.cluster.notes[0]);
          const masonryOffset = layout.autolayout ? { x: first.x - layout.origin.x, y: first.y - layout.origin.y } : undefined;
          replaceBoardLayout(layout, { ...layout, origin, masonryOffset });
        }
        for (const note of completed.cluster.notes) note.position = { x: note.position.x + x, y: note.position.y + y };
        commitNoteMoves(completed.cluster.notes);
      }
    }
    redraw();
  }

  function grabOffset(last: Point, position: Point): Point {
    const anchor = screenPoint(camera, position);
    return { x: last.x - anchor.x, y: last.y - anchor.y };
  }

  board.addEventListener("pointerdown", event => {
    const surface = isMapSurface(event.target);
    const pan = event.button === 1 || (event.button === 0 && event.ctrlKey);
    if (event.target instanceof Node && !threadActions.contains(event.target)) hideSelectedThread();
    outsidePress = openedNote && event.button === 0 && surface && !(inlineEdit && pan)
      ? { note: openedNote, pointerId: event.pointerId, point: pointerPosition(event) } : undefined;
    if (gesture || (openedNote && !(inlineEdit && pan)) || imageDrop || (event.button !== 0 && event.button !== 1) || !surface) return;
    if (!openedNote && !noteAtTarget(event.target)) board.focus({ preventScroll: true });
    dismissCaptureMenu();
    movedOnLastRelease = false;
    priorContacts = clusters.contacts;
    const last = pointerPosition(event);
    const base = { pointerId: event.pointerId, start: last, last, moved: false };
    if (pan) {
      gesture = { ...base, kind: "pan", toggle: event.button === 0 ? noteAtTarget(event.target) : undefined };
      board.classList.add("is-grabbing");
    } else {
      if (event.target instanceof HTMLElement && event.target.closest(".map-passage-toggle")) return;
      const placement = { ...base, skipSnapping: event.shiftKey, snaps: {} };
      const note = noteAtTarget(event.target);
      if (note) {
        const card = noteCards.get(note)!;
        const handle = event.target instanceof HTMLElement ? event.target.dataset.handle as FrameHandle | undefined : undefined;
        const framed = note === selectedNote && frameShown();
        if (event.target === card.connection) {
          if (!framed) return;
          startThreadDrag(note, event, last);
          return;
        } else if (handle && card.handles.get(handle) === event.target) {
          if (!framed) return;
          transition = undefined;
          boardSnap = undefined;
          gesture = {
            ...base, kind: "resize", handle, note, bounds: mapNoteBounds(note), startPoint: worldPoint(camera, last),
            scale: note.mapScale ?? 1, passageSize: note.passageSize, face: note.face, position: note.position,
            skipSnapping: event.shiftKey, targets: otherNoteBounds(note, Boolean(note.inLimbo)),
          };
          card.element.classList.add("is-resizing");
          board.classList.add("is-resizing");
          board.dataset.resizeHandle = handle;
          card.label.focus({ preventScroll: true });
        } else if (groupSelection.has(note) && !threadSelection) {
          gesture = {
            ...base, kind: "group", note, members: new Set(groupSelection), grabbedAt: worldPoint(camera, last),
            delta: { x: 0, y: 0 },
          };
        } else {
          const wasSelected = note === selectedNote;
          if (!threadSelection) selectNote(note);
          if (!threadSelection && !wasSelected) uiSounds.play("select");
          gesture = {
            ...placement, kind: "note", offset: grabOffset(last, note.position), note, position: note.position,
            region: note.region, editTitle: event.target === card.heading, wasSelected,
            toggleItem: event.target instanceof HTMLElement && event.target.classList.contains("map-list-check")
              ? Number(event.target.dataset.index) : undefined,
          };
        }
      } else {
        const point = worldPoint(camera, last);
        // Alt starts the selection box over a board or island instead of moving it.
        const cluster = event.altKey ? undefined : clusterBoardAt(point);
        const region = event.altKey ? undefined : topRegionAt(fixture.regions, point);
        const thread = event.altKey ? undefined : threadAt(last);
        const adding = event.shiftKey && !cluster && !region && !thread;
        if (!adding) selectNote(undefined);
        if (!cluster && !region && !thread) {
          gesture = { ...base, kind: "marquee", origin: point, base: adding ? selectedItems() : [] };
        } else if (cluster) {
          gesture = { ...placement, kind: "board", cluster, grabbedAt: point, position: { x: 0, y: 0 }, thread };
        } else if (region) {
          gesture = { ...placement, kind: "island", offset: grabOffset(last, region), region, position: region, thread };
        } else if (thread) {
          gesture = { ...base, kind: "thread", thread };
        }
      }
    }
    board.setPointerCapture(event.pointerId);
    event.preventDefault();
    redraw();
  });
  board.addEventListener("pointermove", event => {
    if (outsidePress?.pointerId === event.pointerId) {
      const point = pointerPosition(event);
      if (Math.hypot(point.x - outsidePress.point.x, point.y - outsidePress.point.y) >= 4) outsidePress = undefined;
    }
    if (!gesture || gesture.pointerId === event.pointerId) {
      const point = pointerPosition(event);
      const overMap = isMapSurface(event.target) && point.x >= 0 && point.y >= 0
        && point.x <= viewport.x && point.y <= viewport.y;
      const overNote = overMap ? noteAtTarget(event.target) : undefined;
      hoverPoint = overMap && !overNote ? point : undefined;
      lastPointer = overMap ? point : undefined;
      // The cue marks entering a different note. Lingering or crossing its parts stays quiet.
      if (overNote !== hoveredNote) {
        hoveredNote = overNote;
        if (overNote && !gesture && !openedNote) uiSounds.play("hover");
      }
      if (threadSelection) {
        threadSelection.pointer = overMap ? point : undefined;
        threadSelection.focused = undefined;
        const drag = threadSelection.drag;
        if (drag?.pointerId === event.pointerId && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) >= 4) {
          drag.moved = true;
        }
      }
      redraw();
    }
    updateGesture(event);
  });
  board.addEventListener("pointerleave", () => {
    hoverPoint = undefined;
    lastPointer = undefined;
    hoveredNote = undefined;
    if (threadSelection) threadSelection.pointer = undefined;
    redraw();
  });
  board.addEventListener("pointerup", event => {
    if (outsidePress?.pointerId === event.pointerId) {
      const { note, point } = outsidePress;
      outsidePress = undefined;
      const end = pointerPosition(event);
      if (note === openedNote && isMapSurface(event.target) && Math.hypot(end.x - point.x, end.y - point.y) < 4) closeNote();
    }
    if (finishThreadDrag(event.pointerId, event)) return;
    endGesture(event.pointerId, event);
  });
  board.addEventListener("pointercancel", event => {
    if (outsidePress?.pointerId === event.pointerId) outsidePress = undefined;
    if (threadSelection?.drag?.pointerId === event.pointerId) {
      threadSelection.drag.moved = true;
      finishThreadDrag(event.pointerId);
    }
    endGesture(event.pointerId);
  });
  board.addEventListener("lostpointercapture", event => {
    if (threadSelection?.drag?.pointerId === event.pointerId) {
      threadSelection.drag.moved = true;
      finishThreadDrag(event.pointerId);
    }
    endGesture(event.pointerId);
  });
  board.addEventListener("dblclick", event => {
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    if (openedNote || imageDrop || threadSelection || selectedThread || gesture || movedOnLastRelease || event.ctrlKey || event.button !== 0
      || !isMapSurface(event.target) || !isMapSurface(hit) || noteAtTarget(hit) || noteAtTarget(event.target)) return;
    event.preventDefault();
    if (!notes || !editor) {
      showLayoutStatus("Note storage or the Markdown editor is unavailable.");
      return;
    }
    const pointer = pointerPosition(event);
    const point = worldPoint(camera, pointer);
    const cluster = clusterBoardAt(point);
    editBoard.hidden = !cluster || !storage;
    editBoard.textContent = cluster && boardIdentityId(cluster) ? "Edit board…" : "Name board…";
    autolayoutButton.hidden = !cluster || !storage;
    autolayoutButton.setAttribute("aria-pressed", String(Boolean(cluster?.layout?.autolayout)));
    const region = cluster ? undefined : topRegionAt(fixture.regions, point);
    captureMenu = { region, offset: { x: point.x - (region?.x ?? 0), y: point.y - (region?.y ?? 0) }, cluster };
    transition = undefined;
    boardSnap = undefined;
    hoverPoint = undefined;
    const insetX = Math.min(156, viewport.x / 2);
    const insetY = Math.min(140, viewport.y / 2);
    actions.style.left = `${Math.min(viewport.x - insetX, Math.max(insetX, pointer.x))}px`;
    actions.style.top = `${Math.min(viewport.y - insetY, Math.max(insetY, pointer.y))}px`;
    actions.hidden = false;
    captureInput.focus({ preventScroll: true });
    redraw();
  });

  function capturePoint({ region, offset }: CaptureMenu): Point {
    return region ? { x: region.x + offset.x, y: region.y + offset.y } : offset;
  }

  autolayoutButton.addEventListener("click", () => {
    const cluster = captureMenu?.cluster;
    if (!cluster || !storage) return;
    const previous = cluster.layout;
    let next: BoardLayout;
    if (previous?.autolayout) {
      const outside = fixture.notes.filter(note => !cluster.notes.includes(note)).map(note => mapNoteBounds(note));
      next = restoreManualBoard(previous, cluster.notes, outside);
    } else if (previous) {
      next = { ...previous, autolayout: true };
    } else {
      const { x, y } = boardBounds(cluster);
      const origin = { x, y };
      const readingOrder = cluster.notes.map(note => ({ note, bounds: mapNoteBounds(note) }))
        .sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
      next = {
        origin, autolayout: true, members: cluster.notes.map(note => boardMember(note, origin)),
        order: readingOrder.map(({ note }) => note.id),
      };
    }
    replaceBoardLayout(previous, next);
    dismissCaptureMenu(true);
    commitNoteMoves(cluster.notes);
    redraw();
  });

  function boardIdentityId(cluster: MapCluster): string | undefined {
    return cluster.anchor?.id ?? cluster.layout?.order.find(id => identities[id]);
  }

  editBoard.addEventListener("click", () => {
    if (!captureMenu || !storage) return;
    const point = capturePoint(captureMenu);
    const cluster = captureMenu.cluster;
    if (!cluster) return;
    const distance = (note: MapNote) => Math.hypot(note.position.x - point.x, note.position.y - point.y);
    editingAnchor = cluster.anchor ?? cluster.notes.reduce((a, b) => distance(a) <= distance(b) ? a : b);
    const identityId = boardIdentityId(cluster);
    const identity = identityId ? identities[identityId] : undefined;
    boardName.value = identity?.name ?? clusterLabel(cluster)?.title ?? "";
    boardColor.value = identity?.color ?? clusterColors(cluster).fill;
    boardAnchor.replaceChildren(...cluster.notes.map(note => {
      const option = document.createElement("option");
      option.value = note.id;
      option.textContent = `${mapItemTypes[note.face.kind]} · ${note.title}`;
      return option;
    }));
    boardAnchor.value = editingAnchor.id;
    boardStatus.textContent = "";
    dismissCaptureMenu();
    boardDialog.showModal();
    boardName.focus();
  });
  cancelBoard.addEventListener("click", () => boardDialog.close());
  boardDialog.addEventListener("cancel", event => {
    if (savingIdentity) event.preventDefault();
  });
  boardDialog.addEventListener("close", () => {
    editingAnchor = undefined;
    board.focus({ preventScroll: true });
  });
  boardForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!storage || !editingAnchor || savingIdentity) return;
    const name = boardName.value.trim();
    if (!name) {
      boardStatus.textContent = "Enter a board name.";
      boardName.focus();
      return;
    }
    const originalAnchor = editingAnchor;
    const cluster = clusters.clusters.find(group => group.notes.includes(originalAnchor));
    if (!cluster?.notes.some(note => note.id === boardAnchor.value)) return;
    const next = { ...identities };
    const identityId = boardIdentityId(cluster);
    if (identityId) delete next[identityId];
    next[boardAnchor.value] = { name, color: boardColor.value };
    boardAnchor.disabled = boardName.disabled = boardColor.disabled = saveBoard.disabled = cancelBoard.disabled = true;
    savingIdentity = (async () => {
      if (!await saveMoves()) return false;
      await storage.saveNoteMoves({}, clusters.contacts, next);
      identities = next;
      priorContacts = clusters.contacts;
      syncClusters();
      redraw();
      return true;
    })().catch(() => false);
    const saved = await savingIdentity;
    savingIdentity = undefined;
    boardAnchor.disabled = boardName.disabled = boardColor.disabled = saveBoard.disabled = cancelBoard.disabled = false;
    if (saved) boardDialog.close();
    else boardStatus.textContent = "The board could not be saved. Try again.";
  });

  function beginCapture(markdown = "", kind: NoteCapture["kind"] = "note"): void {
    if (!captureMenu) return;
    const { region, cluster } = captureMenu;
    const point = capturePoint(captureMenu);
    // Anything outside Limbo's buffer stays where the writer clicked.
    const atPoint = Boolean(region || cluster)
      || Math.hypot(point.x, point.y) > limboSafeRadius(Math.max(radius, captureRadius));
    captureNote(atPoint ? point : firstLimboPosition(fixture.notes), region, markdown, !atPoint, kind, cluster);
  }

  function captureNote(
    position: Point, region?: MapRegion, markdown = "", inLimbo = !region, kind: NoteCapture["kind"] = "note",
    targetBoard?: MapCluster,
  ): void {
    const template = captureTemplate(kind);
    openNote({
      id: "", title: kind === "note" ? "Untitled note" : `Untitled ${mapItemTypes[kind].toLowerCase()}`, body: markdown,
      face: template ? mapNoteFace(template) : blankMapFace, position, region, inLimbo: inLimbo ? true : undefined,
    }, true, camera, targetBoard);
    redraw();
  }

  const lineGap = 10;

  // Save the open note and start a fresh one under it, left-aligned, on the same board.
  async function captureNextLine(): Promise<void> {
    const note = openedNote;
    if (!note || inlineEdit || closingNote || !acceptsImages(note)) return;
    if (!await closeNote() || !noteCards.has(note)) return;
    if (note.inLimbo) {
      captureNote(firstLimboPosition(fixture.notes));
      return;
    }
    const bounds = mapNoteBounds(note);
    const cluster = clusters.clusters.find(group => group.notes.includes(note));
    const top = { x: bounds.x, y: bounds.y + bounds.height + lineGap };
    captureNote(
      { x: top.x + blankMapFace.width / 2, y: top.y + blankMapFace.height / 2 }, note.region, "", false, "note", cluster,
    );
  }

  notePanel.addEventListener("loci-next-line", () => { void captureNextLine(); });

  // Quick lines: right-click the map and type. Loci picks the board, position, role and style.
  type QuickRole = "label" | "section" | "line";
  interface QuickLine {
    note?: MapNote;
    topLeft: Point;
    region?: MapRegion;
    cluster?: MapCluster;
    inLimbo: boolean;
    freshGround: boolean;
    role: QuickRole;
    chosenRole: boolean;
    width: number;
    // Matches the enlargement of the line it continues.
    scale?: number;
  }
  const quickInput = document.createElement("textarea");
  quickInput.id = "quick-line";
  quickInput.rows = 1;
  quickInput.spellcheck = true;
  quickInput.hidden = true;
  quickInput.setAttribute("aria-label", "Write a line");
  quickInput.setAttribute("aria-keyshortcuts", "Enter Shift+Enter Escape Control+1 Control+2 Control+3");
  board.append(quickInput);
  let quick: QuickLine | undefined;
  let quickSaves: Promise<unknown> = Promise.resolve();
  const quickReach = 200;
  const quickJoin = 110;
  const quickColumnReach = 96;
  const labelHeadlineScale = 175;
  const maxQuickLabel = 48;

  function quickEditable(note: MapNote): boolean {
    return Boolean(notes && note.id) && (note.face.kind === "line" || note.face.kind === "headline");
  }

  function quickRoleOf(note: MapNote): QuickRole {
    const style = note.face.headlineStyle;
    if (!style) return "line";
    return style.scale >= 150 ? "label" : "section";
  }

  function quickText(note: MapNote): string {
    return note.face.kind === "headline" ? note.face.heading : note.face.excerpt;
  }

  function quickMarkdown(text: string, role: QuickRole, previous?: MapNote): string {
    if (role === "line") return text + "\n";
    const title = text.replace(/\s*\n\s*/g, " ");
    if (previous?.face.headlineStyle && quickRoleOf(previous) === role) {
      return writeHeadlineMarkdown(splitNoteMarkdown(previous.body), title, previous.face.headlineStyle) || previous.body;
    }
    const scale = role === "label" ? `loci-headline-scale: ${labelHeadlineScale}\n` : "";
    const literal = title.replace(/\\/g, "\\\\").replace(/(^|[ \t])(#+)$/, "$1\\$2");
    return `---\nloci-kind: headline\n${scale}---\n# ${literal}\n`;
  }

  function boundsGap(bounds: LinkRect, point: Point): number {
    const dx = Math.max(bounds.x - point.x, point.x - bounds.x - bounds.width, 0);
    const dy = Math.max(bounds.y - point.y, point.y - bounds.y - bounds.height, 0);
    return Math.hypot(dx, dy);
  }

  // Choose the board the writer meant, then align with the item just above the click.
  function quickTarget(point: Point): Omit<QuickLine, "role" | "chosenRole" | "width"> {
    const sizeOf = (note: MapNote) => note.face.kind === "line" || note.face.kind === "text" ? note.mapScale : undefined;
    if (Math.hypot(point.x, point.y) <= limboSafeRadius(Math.max(radius, captureRadius))) {
      return { topLeft: point, inLimbo: true, freshGround: false };
    }
    const region = topRegionAt(fixture.regions, point);
    if (region) return { topLeft: point, region, inLimbo: false, freshGround: false };
    let cluster = clusterBoardAt(point);
    let nearest: LinkRect | undefined;
    if (!cluster) {
      let distance = quickReach;
      for (const group of clusters.clusters) {
        for (const note of group.notes) {
          const bounds = mapNoteBounds(note);
          const gap = boundsGap(bounds, point);
          if (gap < distance) {
            distance = gap;
            cluster = group;
            nearest = bounds;
          }
        }
      }
    }
    if (!cluster) return { topLeft: point, inLimbo: false, freshGround: true };
    let above: LinkRect | undefined;
    let aboveNote: MapNote | undefined;
    for (const note of cluster.notes) {
      const bounds = mapNoteBounds(note);
      const bottom = bounds.y + bounds.height;
      if (point.x < bounds.x - 24 || point.x > bounds.x + bounds.width || bottom > point.y + 8
        || point.y - bottom > quickColumnReach) continue;
      if (!above || bottom > above.y + above.height) {
        above = bounds;
        aboveNote = note;
      }
    }
    if (above) {
      return {
        topLeft: { x: above.x, y: above.y + above.height + lineGap }, cluster, inLimbo: false, freshGround: false,
        scale: aboveNote && sizeOf(aboveNote),
      };
    }
    let topLeft = point;
    if (nearest) {
      // Pull a near miss in close enough to join the board.
      topLeft = {
        x: Math.min(nearest.x + nearest.width + quickJoin, Math.max(nearest.x - quickJoin, point.x)),
        y: Math.min(nearest.y + nearest.height + quickJoin, Math.max(nearest.y - quickJoin, point.y)),
      };
    }
    return { topLeft, cluster, inLimbo: false, freshGround: false };
  }

  function canStartQuickLine(): boolean {
    return Boolean(notes) && !openedNote && !imageDrop && !threadSelection && !gesture && !closingNote
      && !settingsDialog.open && !pileDialog.open && !boardDialog.open && !confirmPrompt.isOpen();
  }

  function startQuickLine(point: Point): void {
    showQuickLine({ ...quickTarget(point), role: "line", chosenRole: false, width: lineMaxWidth }, "");
  }

  function editQuickLine(note: MapNote): void {
    if (!canStartQuickLine() || quick) return;
    const bounds = mapNoteBounds(note);
    showQuickLine({
      note, topLeft: { x: bounds.x, y: bounds.y }, region: note.region, inLimbo: Boolean(note.inLimbo), freshGround: false,
      role: quickRoleOf(note), chosenRole: false, width: Math.max(lineMaxWidth, bounds.width / (note.mapScale ?? 1)),
    }, quickText(note));
  }

  function showQuickLine(next: QuickLine, text: string): void {
    hideSelectedThread();
    dismissCaptureMenu();
    quick = next;
    quickInput.value = text;
    quickInput.dataset.role = next.role;
    quickInput.hidden = false;
    if (next.note) noteCards.get(next.note)!.element.dataset.editing = "";
    const cluster = next.cluster ?? (next.note && clusters.clusters.find(group => group.notes.includes(next.note!)));
    if (cluster) quickInput.style.setProperty("--board-ink", clusterColors(cluster).ink);
    else quickInput.style.removeProperty("--board-ink");
    positionQuickLine();
    quickInput.focus({ preventScroll: true });
    quickInput.setSelectionRange?.(text.length, text.length);
    redraw();
  }

  function positionQuickLine(): void {
    if (!quick) return;
    const anchor = screenPoint(camera, quick.topLeft);
    quickInput.style.translate = `${anchor.x}px ${anchor.y}px`;
    quickInput.style.width = `${quick.width}px`;
    quickInput.style.scale = String(camera.scale * (quick.note?.mapScale ?? quick.scale ?? 1));
    quickInput.style.height = "auto";
    const height = quickInput.scrollHeight;
    if (height) quickInput.style.height = `${height}px`;
  }

  function closeQuickLine(): void {
    if (!quick) return;
    if (quick.note) delete noteCards.get(quick.note)?.element.dataset.editing;
    quick = undefined;
    quickInput.hidden = true;
    quickInput.value = "";
    redraw();
  }

  // Save the current line and return where the next line below it would start.
  function commitQuickLine(continuing: boolean): QuickLine | undefined {
    const current = quick;
    if (!current || !notes) return;
    const text = quickInput.value.replace(/\r\n?/g, "\n").trim();
    if (!text) return;
    const previous = current.note;
    let role = current.role;
    // A short first line on empty ground, followed by more lines, names the new board.
    if (continuing && current.freshGround && !current.chosenRole && !previous
      && !text.includes("\n") && Array.from(text).length <= maxQuickLabel) role = "label";
    const markdown = quickMarkdown(text, role, previous);
    const face = mapNoteFace(markdown, false, previous?.mapTextStyle);
    const scale = previous ? previous.mapScale ?? 1 : current.scale ?? 1;
    const size = { width: face.width * scale, height: face.height * scale };
    if (previous) {
      if (markdown !== previous.body) {
        const base = previous.body;
        quickSaves = quickSaves.then(() => notes.save(previous.id, base, markdown)).then(result => {
          if (result.kind === "saved") updateMarkdown(previous.id, markdown);
          else showLayoutStatus("This line changed on disk. Loci kept your version in the recovered folder.");
        }, () => showLayoutStatus("The line could not be saved."));
      }
    } else {
      const position = current.inLimbo
        ? firstLimboPosition(fixture.notes, face)
        : { x: current.topLeft.x + size.width / 2, y: current.topLeft.y + size.height / 2 };
      const note: MapNote = {
        id: "", title: markdownTitle(markdown), body: markdown, face, position,
        region: current.region, inLimbo: current.inLimbo ? true : undefined,
        mapScale: !current.inLimbo && scale !== 1 ? scale : undefined,
      };
      const placement = savedNotePlacement(note);
      const cluster = current.cluster;
      quickSaves = quickSaves.then(() => notes.create(placement, markdown)).then(authored => {
        uiSounds.play("create");
        note.id = authored.id;
        fixture.notes.push(note);
        noteCards.set(note, makeNoteCard(note));
        if (cluster?.layout && clusters.clusters.includes(cluster)) putOnBoard(cluster, note);
        if (note.inLimbo) reflowLimbo();
        commitNoteMoves([note]);
        redraw();
      }, () => showLayoutStatus("The line could not be saved."));
    }
    return {
      topLeft: { x: current.topLeft.x, y: current.topLeft.y + size.height + lineGap },
      region: current.region, cluster: current.cluster, inLimbo: current.inLimbo, freshGround: false,
      role: "line", chosenRole: false, width: lineMaxWidth, scale: role === "line" && !current.inLimbo ? scale : undefined,
    };
  }

  quickInput.addEventListener("keydown", event => {
    if (!quick || event.isComposing) return;
    const roles: Record<string, QuickRole> = { "1": "label", "2": "section", "3": "line" };
    const role = event.ctrlKey && !event.altKey && !event.metaKey ? roles[event.key] : undefined;
    if (role) {
      event.preventDefault();
      event.stopPropagation();
      quick.role = role;
      quick.chosenRole = true;
      quickInput.dataset.role = role;
      positionQuickLine();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      const next = commitQuickLine(true);
      const inLimbo = quick.inLimbo;
      closeQuickLine();
      // In Limbo each line takes the next free spot, so keep writing there too.
      if (next) showQuickLine(inLimbo ? { ...next, topLeft: { x: 0, y: 0 } } : next, "");
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      commitQuickLine(false);
      closeQuickLine();
      board.focus({ preventScroll: true });
    }
  });
  quickInput.addEventListener("input", event => {
    uiSounds.typed(event);
    positionQuickLine();
  });
  quickInput.addEventListener("blur", () => {
    if (!quick || (typeof document.hasFocus === "function" && !document.hasFocus())) return;
    commitQuickLine(false);
    closeQuickLine();
  });
  quickInput.addEventListener("pointerdown", event => event.stopPropagation());
  quickInput.addEventListener("wheel", event => event.stopPropagation());

  board.addEventListener("contextmenu", event => {
    if (!canStartQuickLine() || quick) return;
    const target = noteAtTarget(event.target);
    if (target) {
      if (!quickEditable(target)) return;
      event.preventDefault();
      editQuickLine(target);
      return;
    }
    if (!isMapSurface(event.target)) return;
    event.preventDefault();
    startQuickLine(worldPoint(camera, pointerPosition(event)));
  });

  function acceptCaptureInput(): void {
    if (captureInput.value) beginCapture(captureInput.value);
  }

  newNoteButton.addEventListener("click", () => beginCapture());
  newHeadlineButton.addEventListener("click", () => beginCapture("", "headline"));
  for (const kind of ["list", "color", "shape", "tag"] as const) {
    board.querySelector<HTMLButtonElement>(`#new-${kind}`)?.addEventListener("click", () => beginCapture("", kind));
  }
  newImageButton.addEventListener("click", () => {
    if (!captureMenu || imageDrop) return;
    imagePickerPoint = capturePoint(captureMenu);
    dismissCaptureMenu(true);
    mapImageInput.click();
  });
  mapImageInput.addEventListener("cancel", () => { imagePickerPoint = undefined; });
  mapImageInput.addEventListener("change", () => {
    const point = imagePickerPoint;
    const files = Array.from(mapImageInput.files ?? []);
    imagePickerPoint = undefined;
    mapImageInput.value = "";
    if (point) queueImageDrop("map", point, files);
  });
  captureInput.addEventListener("input", event => {
    uiSounds.typed(event);
    if (!event.isComposing) acceptCaptureInput();
  });
  captureInput.addEventListener("compositionend", () => queueMicrotask(acceptCaptureInput));
  captureInput.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing || !captureMenu) return;
    event.preventDefault();
    beginCapture();
  });

  board.addEventListener("wheel", event => {
    if (settingsDialog.open || pileDialog.open || boardDialog.open || confirmPrompt.isOpen() || favoritesMenu.matches(":popover-open")
      || board.querySelector("#world-switcher:popover-open")) return;
    if (notePanel.dataset.editing === "true" && !isMapSurface(event.target)
      && !(inlineEdit && event.target instanceof Node && notePanel.contains(event.target))) return;
    if (gesture?.kind === "resize") {
      event.preventDefault();
      return;
    }
    hideSelectedThread();
    dismissCaptureMenu();
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.y : 1;
    let delta = event.deltaY * unit;
    if (delta === 0) return;
    if (openedNote && !inlineEdit) {
      if (delta > 0) closeNote();
      return;
    }

    const direction = Math.sign(delta);
    const wheel = transition?.kind === "wheel" ? transition : undefined;
    let baseScale = wheel?.direction === direction ? wheel.to.scale : camera.scale;
    let leavingSnap = false;
    if (boardSnap) {
      if (direction < 0) {
        if (event.timeStamp - boardSnap.time < 160) {
          boardSnap.time = event.timeStamp;
          boardSnap.travel -= delta;
          const releaseTravel = 72;
          if (boardSnap.travel <= releaseTravel) return;
          delta = releaseTravel - boardSnap.travel;
        }
        baseScale = transition?.to.scale ?? camera.scale;
        leavingSnap = true;
      }
      boardSnap = undefined;
    }

    const pointer = pointerPosition(event);
    const anchor = worldPoint(camera, pointer);
    const minimum = Math.min(0.12, mapOverview().scale);
    const scale = Math.min(maxMapScale, Math.max(minimum, baseScale * Math.exp(-delta * 0.0015)));
    const workingScale = boardScale(viewport.x);
    const canOpenNote = !threadSelection && baseScale < openNoteScale && approachesZoomStop(camera.scale, scale, openNoteScale);
    const canFocusBoard = !leavingSnap && baseScale < workingScale
      && approachesZoomStop(camera.scale, scale, workingScale);
    if (direction < 0 && !openedNote && !gesture && (canOpenNote || canFocusBoard)) {
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      if (isMapSurface(hit)) {
        const note = noteAtTarget(hit);
        if (note && canOpenNote && !note.passageSize) {
          openNote(note);
          return;
        }
        if (canFocusBoard) {
          const cluster = note ? clusters.clusters.find(item => item.notes.includes(note))
            : clusterBoardAt(anchor);
          const region = note?.region ?? topRegionAt(fixture.regions, anchor);
          if (cluster || region) {
            if (cluster) focusBoard(cluster, workingScale);
            else if (region) focusIsland(region, workingScale);
            boardSnap = { time: event.timeStamp, travel: 0 };
            return;
          }
        }
      }
    }

    const target = cameraAt(anchor, pointer, scale);
    if (scale !== baseScale) uiSounds.play("zoom");
    scheduleZoom({ kind: "wheel", to: target, direction, lastFrame: wheel?.lastFrame });
  }, { passive: false });

  overviewButton.addEventListener("click", () => {
    hideSelectedThread();
    dismissCaptureMenu();
    uiSounds.play("travel");
    if (openedNote) closeNote("overview");
    else guideCamera(mapOverview());
  });
  limboButton.addEventListener("click", () => {
    hideSelectedThread();
    dismissCaptureMenu();
    uiSounds.play("travel");
    if (openedNote) {
      closeNote("limbo");
    } else {
      guideCamera(limboCamera(viewport, radius));
    }
  });
  favoriteButton.addEventListener("click", () => openedNote?.id && setFavorite(openedNote.id, !favoriteIds.has(openedNote.id)));
  connectButton.addEventListener("click", startThreadFromEditor);
  disconnectButton.addEventListener("click", () => selectedThread && disconnectThread(selectedThread));
  cancelThreadButton.addEventListener("click", cancelThreadSelection);
  deleteButton.addEventListener("click", () => deleteNote(openedNote));
  function openSettings(): void {
    if (gesture || openedNote || threadSelection?.saving || settingsDialog.open) return;
    hideSelectedThread();
    clearThreadSelection();
    dismissCaptureMenu();
    settingsDialog.showModal();
  }
  closeSettings.addEventListener("click", () => settingsDialog.close());
  createFromSettings.addEventListener("click", () => {
    if (!editor) return;
    settingsDialog.close();
    captureNote(firstLimboPosition(fixture.notes));
  });
  exitButton.addEventListener("click", () => window.lociNotes?.requestWindowClose());
  function setSnapping(enabled: boolean): void {
    snapping = enabled;
    snapToggle.checked = enabled;
    try {
      window.localStorage.setItem(snapSettingKey, enabled ? "on" : "off");
    } catch {
      // Keep the preference for this window if local storage is unavailable.
    }
    positionDrag();
    redraw();
    uiSounds.play("toggle");
  }
  snapToggle.addEventListener("change", () => setSnapping(snapToggle.checked));

  // Font, size, color and VS Code controls stay out of the way unless the writer asks for them.
  const stylingToggle = board.querySelector<HTMLInputElement>("#styling-toggle");
  const stylingSettingKey = "loci-styling-controls";
  function setStylingControls(enabled: boolean, save = true): void {
    if (stylingToggle) stylingToggle.checked = enabled;
    if (enabled) board.dataset.stylingControls = "";
    else delete board.dataset.stylingControls;
    if (!save) return;
    try {
      window.localStorage.setItem(stylingSettingKey, enabled ? "on" : "off");
    } catch {
      // Keep the preference for this window if local storage is unavailable.
    }
  }
  try {
    setStylingControls(window.localStorage.getItem(stylingSettingKey) === "on", false);
  } catch {
    setStylingControls(false, false);
  }
  stylingToggle?.addEventListener("change", () => {
    setStylingControls(stylingToggle.checked);
    uiSounds.play("toggle");
  });
  const soundToggle = board.querySelector<HTMLInputElement>("#sound-toggle");
  const typingSoundToggle = board.querySelector<HTMLInputElement>("#typing-sound-toggle");
  if (soundToggle) {
    soundToggle.checked = uiSounds.enabled;
    soundToggle.addEventListener("change", () => {
      uiSounds.setEnabled(soundToggle.checked);
      if (typingSoundToggle) typingSoundToggle.disabled = !soundToggle.checked;
      if (soundVolume) soundVolume.disabled = !soundToggle.checked;
      uiSounds.play("toggle");
    });
  }
  const soundVolume = board.querySelector<HTMLInputElement>("#sound-volume");
  const soundVolumeValue = board.querySelector<HTMLOutputElement>("#sound-volume-value");
  if (soundVolume) {
    soundVolume.value = String(uiSounds.volume);
    soundVolume.disabled = !uiSounds.enabled;
    if (soundVolumeValue) soundVolumeValue.textContent = `${uiSounds.volume}%`;
    // Each step previews the new level with the select cue.
    soundVolume.addEventListener("input", () => {
      uiSounds.setVolume(Number(soundVolume.value));
      if (soundVolumeValue) soundVolumeValue.textContent = `${uiSounds.volume}%`;
      uiSounds.play("select");
    });
  }
  if (typingSoundToggle) {
    typingSoundToggle.checked = uiSounds.typingEnabled;
    typingSoundToggle.disabled = !uiSounds.enabled;
    typingSoundToggle.addEventListener("change", () => {
      uiSounds.setTypingEnabled(typingSoundToggle.checked);
      uiSounds.play("toggle");
    });
  }
  uiSounds.onUnavailable(() => {
    for (const id of ["sound-setting", "sound-volume-setting", "typing-sound-setting"]) {
      const setting = board.querySelector<HTMLElement>(`#${id}`);
      if (setting) setting.hidden = true;
    }
  });
  // Map shortcuts act on the selection only while no field, note, menu or dialog has the keyboard.
  function mapCommandTarget(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && !target.isContentEditable
      && !target.closest("input, textarea, select, [contenteditable=true]") && !notePanel.contains(target)
      && !openedNote && !captureMenu && !threadSelection && !gesture && !closingNote && !disconnecting && !imageDrop
      && !settingsDialog.open && !pileDialog.open && !boardDialog.open && !confirmPrompt.isOpen() && !favoritesMenu.matches(":popover-open")
      && !board.querySelector("#world-switcher:popover-open");
  }

  function updateSnapModifier(event: KeyboardEvent): void {
    if (!gesture?.moved || !("skipSnapping" in gesture) || gesture.skipSnapping === event.shiftKey) return;
    gesture.skipSnapping = event.shiftKey;
    positionDrag();
    redraw();
  }
  window.addEventListener("keyup", updateSnapModifier);
  fontSelect.addEventListener("change", changeNoteTypography);
  textSizeInput.addEventListener("change", changeNoteTypography);
  notePanel.addEventListener("pointerdown", event => {
    if (!(event.target instanceof Node)) return;
    if (!noteActions.contains(event.target)) noteActions.open = false;
    if (!noteThreads.contains(event.target)) noteThreads.open = false;
    if (!noteTypography.contains(event.target)) noteTypography.open = false;
  });
  window.addEventListener("keydown", event => {
    if (event.repeat || event.isComposing || event.defaultPrevented) return;
    updateSnapModifier(event);
    if (event.key.toLowerCase() === "g" && event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      setSnapping(!snapping);
      if (!settingsDialog.open) {
        snapStatus.textContent = snapping ? "Snapping on" : "Snapping off";
        if (snapStatusTimer !== undefined) window.clearTimeout(snapStatusTimer);
        snapStatusTimer = window.setTimeout(() => { snapStatus.textContent = ""; }, 2200);
      }
      return;
    }
    const command = event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey ? event.key.toLowerCase() : "";
    if ((command === "a" || command === "c" || command === "v") && mapCommandTarget(event.target)) {
      if (command === "a") {
        event.preventDefault();
        selectGroup(fixture.notes);
        if (selectedItems().length) uiSounds.play("select");
      } else if (command === "c") {
        const items = selectedItems();
        if (!items.length || !notes?.copyToClipboard) return;
        event.preventDefault();
        void copyNotes(items);
      } else if (notes?.pasteFromClipboard) {
        event.preventDefault();
        pasteFromClipboard();
      }
      return;
    }
    if ((event.key !== "Delete" && event.key !== "Escape")
      || settingsDialog.open || pileDialog.open || boardDialog.open || confirmPrompt.isOpen() || favoritesMenu.matches(":popover-open")
      || board.querySelector("#world-switcher:popover-open")) return;
    if (event.key === "Delete") {
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.isContentEditable || target.closest("input, textarea, select, [contenteditable=true]")
        || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || captureMenu || threadSelection || gesture
        || closingNote || disconnecting || imageDrop) return;
      if (selectedThread && threadActions.contains(target)) {
        event.preventDefault();
        const thread = selectedThread;
        void confirmPrompt.ask({
          title: "Disconnect thread",
          message: `Disconnect “${thread.from.title}” from “${thread.to.title}”?`,
          confirm: "Disconnect",
        }).then(confirmed => {
          if (confirmed && fixture.links.includes(thread)) void disconnectThread(thread);
        });
        return;
      }
      const onMap = target === board || target === document.body;
      const targetNote = noteAtTarget(target);
      if (!openedNote && groupSelection.size && notes?.deleteMany && (onMap || (targetNote && groupSelection.has(targetNote)))) {
        event.preventDefault();
        void deleteNotes([...groupSelection]);
        return;
      }
      const note = openedNote && (notePanel.contains(target) || onMap)
        ? openedNote : noteAtTarget(target) ?? (onMap ? selectedNote : undefined);
      if (note?.id && notes) {
        event.preventDefault();
        void deleteNote(note);
      }
      return;
    }
    event.preventDefault();
    if (gesture?.kind === "resize") {
      const { pointerId } = gesture;
      endGesture(pointerId);
      if (board.hasPointerCapture(pointerId)) board.releasePointerCapture(pointerId);
      return;
    }
    if (noteActions.open && openedNote) {
      noteActions.open = false;
      noteActions.querySelector("summary")?.focus();
    } else if (noteThreads.open && openedNote) {
      noteThreads.open = false;
      noteThreads.querySelector("summary")?.focus();
    } else if (noteTypography.open && openedNote) {
      noteTypography.open = false;
      noteTypography.querySelector("summary")?.focus();
    } else if (openedNote) closeNote();
    else if (threadSelection) cancelThreadSelection();
    else if (selectedThread) hideSelectedThread(true);
    else if (captureMenu) {
      dismissCaptureMenu(true);
      uiSounds.play("cancel");
    } else if (selectedNote || groupSelection.size) {
      selectNote(undefined);
      uiSounds.play("cancel");
      board.focus({ preventScroll: true });
    } else openSettings();
  });
  if (materialCanvas) {
    function initMaterials(): void {
      if (!materialCanvas) return;
      try {
        materials = createMapMaterialRenderer(materialCanvas, groundColor);
      } catch (error) {
        console.warn("Loci could not initialize map materials.", error);
      }
      materialCanvas.hidden = !materials;
      redraw();
    }
    materialCanvas.addEventListener("webglcontextlost", event => {
      event.preventDefault();
      materials = undefined;
      materialCanvas.hidden = true;
      redraw();
    });
    materialCanvas.addEventListener("webglcontextrestored", initMaterials);
    initMaterials();
  }
  window.addEventListener("resize", resize);
  resize();
}

const board = document.querySelector<HTMLElement>("#map");
if (!board) throw new Error("The Loci map is missing its rendering elements.");
const prototypeLayout = window.lociLayout;
let loadedLayout: LayoutLoadResult = { error: "Layout storage is unavailable. Moves in this window won’t be saved." };
try {
  if (prototypeLayout) loadedLayout = prototypeLayout.load();
} catch (error) {
  console.error("Loci could not connect to layout storage.", error);
}
const startMap = () => mountMap(board, prototypeLayout, loadedLayout);
if (document.fonts) void document.fonts.load('19px "Open Sans"').then(startMap, startMap);
else startMap();
