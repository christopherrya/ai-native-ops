// The shape of GET /api/state (server.js). The API is unchanged by the app.
export interface Worker { name: string; job?: string }
export interface Option { label: string; detail?: string }
export interface Evidence { text?: string; files: string[]; links: string[]; images: string[] }

export interface Item {
  id: string;
  created: string;
  worker: Worker;
  area: string;
  title: string;
  question: string;
  options: Option[];
  recommended?: number;
  evidence: Evidence;
  risk: 'read-only' | 'reversible' | 'outward';
  kind?: string;
  text?: string;
  target?: string;
  link?: string;
  cost?: string;
  undo?: string;
  urgency: string;
  due?: string;
  rank?: { urgency?: string; note?: string };
  item_hash: string;
  mode: 'queue' | 'sealed' | 'touchid' | 'attach' | 'never';
  goal?: string;
  objective?: number;
  blocks: number;
  // How you answered this same question (same --key) before.
  history?: { label: string; times: number; of: number; choice: number | null } | null;
}

export interface LogRow {
  id: string;
  title: string;
  area: string;
  worker: Worker;
  risk: string;
  kind?: string;
  choice: number;
  choice_label: string;
  notes: string;
  edited: boolean;
  correction: string[];
  answered_at: string;
  verified: boolean;
  reason?: string;
  used?: unknown;
  created?: string;
  picked_up_at?: string | null;
}

export interface Bar { pct: number; items?: string[] }
export interface Goal extends Bar { id: string; title: string; note?: string }
export interface Objective extends Bar { n: number; name: string }

export interface Progress {
  state: 'ok' | 'missing' | 'error';
  error?: string;
  updated_at?: string;
  objectives_at?: string;
  stale?: boolean;
  day?: Bar & { headline?: string };
  goals?: Goal[];
  objectives?: Objective[];
}

export interface Trust {
  enrolled: boolean;
  pinned?: boolean;
  fingerprint?: string;
  pin_command?: string | null;
}

export interface State {
  now: string;
  open: Item[];
  log: LogRow[];
  stats: { week: string; answers: number; corrections: number }[];
  week: string;
  blocked: Worker[];
  progress: Progress;
  trust: Trust;
  app_key?: AppKey;
  approval_window_hours: number;
  build?: string | null;
}

export interface AppKey {
  set_up: boolean;
  pinned?: boolean;
  fingerprint?: string;
  pin_command?: string | null;
}

// From the app's main process: can this Mac sign in the app?
export interface NativeStatus {
  ok: boolean;
  available: boolean;
  key_on_mac?: boolean;
  set_up: boolean;
  pinned: boolean;
  mismatch?: boolean;
  fingerprint?: string | null;
  pin_command?: string | null;
  error?: string | null;
}

export interface NativeResult {
  ok: boolean;
  error?: string;
  cancelled?: boolean;
  saved?: string[];
  skipped?: { id: string; reason: string }[];
  fingerprint?: string | null;
  pin_command?: string | null;
  pinned?: boolean;
}

// What a pick carries to the signing page. Same fields /api/prepare takes.
export interface Pick {
  id: string;
  choice: number;
  item_hash: string;
  notes: string;
  edited_text?: string;
}

// Exposed by app/preload.js inside the Mac app. Absent in a browser.
export interface DqApp {
  isApp: true;
  signInBrowser(hash: string): Promise<{ ok: boolean; error?: string }>;
  openExternal(url: string): Promise<{ ok: boolean; error?: string }>;
  restartServer(): Promise<{ ok: boolean; error?: string }>;
  nativeStatus(): Promise<NativeStatus>;
  nativeSetup(): Promise<NativeResult>;
  nativeTest(): Promise<NativeResult>;
  signNative(picks: Pick[]): Promise<NativeResult>;
  onFocusItem(cb: (id: string) => void): () => void;
  onSigned(cb: () => void): () => void;
}

declare global {
  interface Window { dqApp?: DqApp }
}
