import type { Classroom, ClassroomSnapshot } from '../types/academic';
import { buildClassroomIcs } from '../utils/icsGenerator';

const SNAPSHOT_CACHE_PREFIX = 'mah_offline_snapshot_v1_';
const OFFLINE_CACHE_NAME = 'academic-hub-offline-v1';

export interface OfflineSnapshotRecord {
  classId: string;
  courseCode?: string;
  cachedAt: string;
  snapshot: ClassroomSnapshot;
}

export interface OfflineCacheSummary {
  cachedClassCount: number;
  cacheApiSupported: boolean;
  pinnedAssetCount: number;
  currentClassCachedAt: string | null;
  approxBytes: number;
}

export function saveClassroomSnapshotOffline(
  classId: string,
  snapshot: ClassroomSnapshot,
  courseCode?: string,
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: OfflineSnapshotRecord = {
      classId,
      courseCode,
      cachedAt: new Date().toISOString(),
      snapshot,
    };
    window.localStorage.setItem(`${SNAPSHOT_CACHE_PREFIX}${classId}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadClassroomSnapshotOffline(classId: string): OfflineSnapshotRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${SNAPSHOT_CACHE_PREFIX}${classId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineSnapshotRecord;
    if (parsed && parsed.snapshot && parsed.classId === classId) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export async function pinClassroomOfflinePack(params: {
  classroom: Classroom;
  snapshot: ClassroomSnapshot;
  signedPdfUrls?: string[];
}): Promise<{ cachedAt: string; pinnedAssets: number }> {
  const { classroom, snapshot, signedPdfUrls = [] } = params;
  saveClassroomSnapshotOffline(classroom.class_id, snapshot, classroom.course_code);

  let pinnedAssets = 0;
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await window.caches.open(OFFLINE_CACHE_NAME);

      // Pin JSON snapshot response in Cache Storage
      const snapResp = new Response(JSON.stringify(snapshot), {
        headers: { 'Content-Type': 'application/json', 'X-Cached-At': new Date().toISOString() },
      });
      await cache.put(`/offline-cache/class/${classroom.class_id}/snapshot.json`, snapResp);
      pinnedAssets += 1;

      // Pin generated .ics calendar feed
      const { icsText } = buildClassroomIcs({
        classroom,
        routines: snapshot.routines,
        assignments: snapshot.assignments,
        polls: snapshot.polls,
        liveSessions: snapshot.liveSessions,
      });
      const icsResp = new Response(icsText, {
        headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
      });
      await cache.put(`/offline-cache/class/${classroom.class_id}/calendar.ics`, icsResp);
      pinnedAssets += 1;

      // Best-effort pin signed PDF slide decks for offline reading
      for (const url of signedPdfUrls.slice(0, 6)) {
        try {
          const pdfResp = await fetch(url);
          if (pdfResp.ok) {
            await cache.put(url, pdfResp.clone());
            pinnedAssets += 1;
          }
        } catch {
          // Skip individual unreachable file
        }
      }
    } catch {
      // Cache API unavailable in restricted iframe
    }
  }

  return {
    cachedAt: new Date().toISOString(),
    pinnedAssets,
  };
}

export async function getOfflineCacheSummary(activeClassId?: string): Promise<OfflineCacheSummary> {
  let cachedClassCount = 0;
  let approxBytes = 0;
  let currentClassCachedAt: string | null = null;

  if (typeof window !== 'undefined') {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(SNAPSHOT_CACHE_PREFIX)) {
        cachedClassCount += 1;
        const val = window.localStorage.getItem(key) ?? '';
        approxBytes += val.length * 2;
        if (activeClassId && key === `${SNAPSHOT_CACHE_PREFIX}${activeClassId}`) {
          try {
            const parsed = JSON.parse(val) as OfflineSnapshotRecord;
            currentClassCachedAt = parsed.cachedAt ?? null;
          } catch {
            // ignore
          }
        }
      }
    }
  }

  const cacheApiSupported = typeof window !== 'undefined' && 'caches' in window;
  let pinnedAssetCount = 0;
  if (cacheApiSupported) {
    try {
      const cache = await window.caches.open(OFFLINE_CACHE_NAME);
      const keys = await cache.keys();
      pinnedAssetCount = keys.length;
    } catch {
      pinnedAssetCount = 0;
    }
  }

  return {
    cachedClassCount,
    cacheApiSupported,
    pinnedAssetCount,
    currentClassCachedAt,
    approxBytes,
  };
}

export async function clearOfflineCache(): Promise<void> {
  if (typeof window === 'undefined') return;
  const toRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith(SNAPSHOT_CACHE_PREFIX)) {
      toRemove.push(key);
    }
  }
  for (const key of toRemove) {
    window.localStorage.removeItem(key);
  }
  if ('caches' in window) {
    try {
      await window.caches.delete(OFFLINE_CACHE_NAME);
    } catch {
      // ignore
    }
  }
}
