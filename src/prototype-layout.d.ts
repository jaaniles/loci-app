interface LayoutPoint {
  x: number;
  y: number;
}

interface IslandPlacement extends LayoutPoint {
  placedAt: number;
}

interface NotePlacement extends LayoutPoint {
  regionId: string | null;
  inLimbo?: true;
  mapScale?: number;
  mapWidth?: number;
  mapPassage?: MapPassage;
  mapTextStyle?: MapTextStyle;
}

type MapTextFont = "open-sans" | "georgia";

interface MapTextStyle {
  font: MapTextFont;
  size: number;
}

interface MapPassage {
  width: number;
  shown: boolean;
}

type NoteContact = [string, string];

interface BoardIdentity {
  name: string;
  color: string;
}

type BoardIdentities = Record<string, BoardIdentity>;

interface BoardMember extends LayoutPoint {
  id: string;
  added?: true;
}

interface BoardLayout {
  origin: LayoutPoint;
  autolayout: boolean;
  masonryOffset?: LayoutPoint;
  members: BoardMember[];
  order: string[];
}

interface PrototypeLayout {
  islands: Record<string, IslandPlacement>;
  notes: Record<string, NotePlacement>;
  contacts?: NoteContact[];
  boards?: BoardIdentities;
  boardLayouts?: BoardLayout[];
}

interface LayoutLoadResult {
  layout?: PrototypeLayout;
  boardTitles?: string[];
  notes?: StoredNote[];
  threads?: NoteThread[];
  favorites?: string[];
  worlds?: WorldState;
  error?: string;
}

interface WorldSummary {
  id: string;
  name: string;
}

interface WorldState {
  activeId: string;
  worlds: WorldSummary[];
  cleanupPending: boolean;
}

interface WorldsBridge {
  select(id: string): Promise<void>;
  create(name: string): Promise<void>;
  rename(name: string): Promise<WorldState>;
  delete(): Promise<boolean>;
}

interface StoredNote {
  id: string;
  markdown: string;
}

interface NoteImageSize {
  width: number;
  height: number;
}

interface NoteThread {
  fromId: string;
  toId: string;
}

interface RestoredNote extends StoredNote {
  placement?: NotePlacement;
}

type NoteSaveResult =
  | { kind: "saved" }
  | { kind: "conflict"; markdown: string | null; recoveryPath: string };

interface ClipboardNote extends LayoutPoint {
  markdown: string;
  mapScale?: number;
  mapWidth?: number;
  mapPassage?: MapPassage;
  mapTextStyle?: MapTextStyle;
}

interface ClipboardCopy {
  text: string;
  image?: string;
  notes: ClipboardNote[];
}

interface ClipboardImage {
  bytes: ArrayBuffer;
  type: string;
  name: string;
}

type ClipboardPaste =
  | { kind: "notes"; notes: ClipboardNote[] }
  | { kind: "text"; text: string }
  | { kind: "images"; images: ClipboardImage[] };

interface NotesBridge {
  create(placement: NotePlacement, markdown: string): Promise<StoredNote>;
  discardEmpty(id: string): { discarded?: boolean; error?: string };
  read(id: string): Promise<string | null>;
  importImage(contents: ArrayBuffer, size: NoteImageSize): Promise<string>;
  readImage(name: string): Promise<ArrayBuffer | null>;
  imagePath?(name: string): Promise<string | null>;
  revealImage?(name: string): Promise<void>;
  copyToClipboard?(content: ClipboardCopy): Promise<void>;
  pasteFromClipboard?(): Promise<ClipboardPaste | null>;
  save(id: string, base: string | null, markdown: string): Promise<NoteSaveResult>;
  connect(fromId: string, toId: string): Promise<NoteThread[]>;
  disconnect(fromId: string, toId: string): Promise<NoteThread[]>;
  delete(id: string): Promise<boolean>;
  deleteMany?(ids: string[]): Promise<string[]>;
  listDeletionPile(): Promise<StoredNote[]>;
  restoreDeleted(id: string, limboPosition: LayoutPoint): Promise<RestoredNote>;
  purgeDeleted(id: string): Promise<boolean>;
  emptyDeletionPile(): Promise<{ count: number; failed: boolean }>;
  openInCode(id: string): Promise<void>;
  onWindowClose(listener: () => void): void;
  finishWindowClose(saved: boolean): void;
  requestWindowClose(): void;
}

interface NoteCapture {
  kind: "note" | "headline" | "color" | "list" | "shape" | "tag";
  placementFor(markdown: string): NotePlacement;
  onCreated(note: StoredNote, placement: NotePlacement): void;
  onDiscard(): void;
}

interface NoteEditorFocus {
  point?: LayoutPoint;
  title?: boolean;
  revealCaret?(bounds: { left: number; top: number; right: number; bottom: number }): void;
}

interface NoteEditor {
  open(note: StoredNote, capture?: NoteCapture, focus?: NoteEditorFocus): void;
  addImages(files: File[]): Promise<void>;
  flush(): Promise<boolean>;
  finish(): Promise<boolean>;
  dismiss(): void;
}

interface PrototypeLayoutBridge {
  load(): LayoutLoadResult;
  saveIsland(id: string, position: LayoutPoint): Promise<void>;
  saveNoteMoves(
    placements: Record<string, NotePlacement>, contacts: NoteContact[], boards?: BoardIdentities, boardLayouts?: BoardLayout[],
  ): Promise<void>;
  setNoteFavorite(id: string, favorite: boolean): Promise<void>;
}

// A destructive confirmation the desktop process asks the window to show.
interface ConfirmPrompt {
  title: string;
  message: string;
  detail?: string;
  confirm: string;
}

interface PromptsBridge {
  onConfirm(listener: (prompt: ConfirmPrompt) => Promise<boolean>): void;
}

interface Window {
  readonly lociPrompts?: PromptsBridge;
  readonly lociLayout?: PrototypeLayoutBridge;
  readonly lociNotes?: NotesBridge;
  readonly lociWorlds?: WorldsBridge;
  mountLociNoteEditor?: (
    panel: HTMLElement,
    notes: NotesBridge,
    onMarkdown: (id: string, markdown: string) => void,
    onStatus: (message: string) => void,
    palette?: () => string[],
  ) => NoteEditor;
}
