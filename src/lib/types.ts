export type SessionStatus = "draft" | "active" | "paused" | "completed";

export interface DrawSession {
  id: string;
  name: string;
  description?: string;
  status: SessionStatus;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  completedAt?: number;
}

export interface Employee {
  id: string;
  sessionId: string;
  name: string;
  department?: string;
  employeeCode?: string;
  email?: string;
  createdAt: number;
}

export interface Gift {
  id: string;
  sessionId: string;
  name: string;
  description?: string;
  /** Data URL of a resized image. */
  image?: string;
  /** Total units available for this session. */
  quantity: number;
  /** Units already awarded. Always 0 <= awarded <= quantity. */
  awarded: number;
  createdAt: number;
}

export interface Winner {
  id: string;
  sessionId: string;
  employeeId: string;
  giftId: string;
  /** Sequential draw number within the session (1-based). */
  drawNumber: number;
  /** Snapshots taken at the moment of winning. */
  employeeName: string;
  department?: string;
  employeeCode?: string;
  giftName: string;
  giftDescription?: string;
  wonAt: number;
  /** When the gift was revealed on screen (presentation only). */
  revealedAt?: number;
  /** When the organizer pressed CONTINUE. Until then no new draw is allowed. */
  acknowledgedAt?: number;
}

export type BackgroundStyle = "aurora" | "starfield" | "spotlight" | "solid";

/** What the wheel shows: gifts (an employee is then matched to the drawn gift) or employees. */
export type WheelMode = "gifts" | "employees";

export interface AppSettings {
  key: "app";
  eventName: string;
  companyName: string;
  subtitle: string;
  logo?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  wheelPalette: string[];
  backgroundStyle: BackgroundStyle;
  wheelMode: WheelMode;
  soundEnabled: boolean;
  confettiEnabled: boolean;
  mysteryRevealEnabled: boolean;
  spinDurationSeconds: number;
  /** Optional PIN required to leave Event Mode. Stored as SHA-256 hex. */
  adminPinHash?: string;
  activeSessionId?: string;
}
