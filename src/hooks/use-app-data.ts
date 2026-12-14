"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db";
import { loadDrawState } from "@/lib/draw";
import { DEFAULT_SETTINGS, getSettings } from "@/lib/settings";
import type { AppSettings, DrawSession } from "@/lib/types";

/** Live settings. `undefined` while loading. */
export function useSettings(): AppSettings | undefined {
  return useLiveQuery(getSettings, []);
}

export function useSessions(): DrawSession[] | undefined {
  return useLiveQuery(() => getDb().sessions.orderBy("createdAt").reverse().toArray(), []);
}

/**
 * The session currently selected for administration and Event Mode.
 * Falls back to the most recently created session when none is selected.
 */
export function useCurrentSession() {
  return useLiveQuery(async () => {
    const settings = await getSettings();
    const db = getDb();
    let session = settings.activeSessionId ? await db.sessions.get(settings.activeSessionId) : undefined;
    if (!session) session = await db.sessions.orderBy("createdAt").last();
    return { settings, session: session ?? null };
  }, []);
}

/** Full live draw state for the current session (employees, gifts, winners, counts). */
export function useCurrentDrawState() {
  return useLiveQuery(async () => {
    const settings = await getSettings();
    const db = getDb();
    let session = settings.activeSessionId ? await db.sessions.get(settings.activeSessionId) : undefined;
    if (!session) session = await db.sessions.orderBy("createdAt").last();
    const state = await loadDrawState(session?.id);
    return { settings, ...state };
  }, []);
}

export { DEFAULT_SETTINGS };
