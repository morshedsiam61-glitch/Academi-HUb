import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Download,
  HardDrive,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useOnlineStatus } from '../../hooks/usePWA';
import { isSupabaseConfigured } from '../../lib/supabase';
import { getFilePdfSourceAction } from '../../services/classroomService';
import {
  clearOfflineCache,
  getOfflineCacheSummary,
  pinClassroomOfflinePack,
  type OfflineCacheSummary,
} from '../../services/offlineCache';
import { buildClassroomIcs, downloadClassroomIcs } from '../../utils/icsGenerator';
import { PWAInstallButton } from '../ui/PWAControls';

export function CalendarAndOfflinePanel() {
  const { activeMembership, snapshot, user } = useAuth();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();

  const [copiedUrl, setCopiedUrl] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [cacheInfo, setCacheInfo] = useState<OfflineCacheSummary | null>(null);

  const classId = activeMembership?.classroom.class_id;

  const refreshCacheSummary = async () => {
    const info = await getOfflineCacheSummary(classId);
    setCacheInfo(info);
  };

  useEffect(() => {
    void refreshCacheSummary();
  }, [classId, snapshot]);

  const icsBundle = useMemo(() => {
    if (!activeMembership || !snapshot) return null;
    return buildClassroomIcs({
      classroom: activeMembership.classroom,
      routines: snapshot.routines,
      assignments: snapshot.assignments,
      polls: snapshot.polls,
      liveSessions: snapshot.liveSessions,
    });
  }, [activeMembership, snapshot]);

  if (!activeMembership || !snapshot || !icsBundle) return null;

  const { classroom } = activeMembership;
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, '');
  const feedEndpointUrl =
    isSupabaseConfigured && supabaseUrl
      ? `${supabaseUrl}/functions/v1/classroom-ics-feed?classId=${encodeURIComponent(classroom.class_id)}`
      : null;

  const handleDownloadIcs = () => {
    downloadClassroomIcs(classroom.course_code, icsBundle.icsText);
    showToast({
      variant: 'success',
      title: `Downloaded ${classroom.course_code}-schedule.ics`,
      description: 'Import into Google Calendar, Apple Calendar, or Outlook.',
    });
  };

  const handleCopyFeedUrl = async () => {
    if (!feedEndpointUrl) return;
    await navigator.clipboard.writeText(feedEndpointUrl);
    setCopiedUrl(true);
    showToast({ variant: 'success', title: 'Copied live .ics Edge Function endpoint' });
    window.setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handlePinOfflinePack = async () => {
    setPinning(true);
    try {
      const signedUrls: string[] = [];
      if (!user?.isPreviewUser && isSupabaseConfigured) {
        for (const f of snapshot.files.slice(0, 4)) {
          try {
            const src = await getFilePdfSourceAction({
              file: f,
              courseCode: classroom.course_code,
              isPreviewUser: false,
            });
            if (src.signedUrl) signedUrls.push(src.signedUrl);
          } catch {
            // Skip inaccessible file
          }
        }
      }
      const res = await pinClassroomOfflinePack({
        classroom,
        snapshot,
        signedPdfUrls: signedUrls,
      });
      await refreshCacheSummary();
      showToast({
        variant: 'success',
        title: `${classroom.course_code} pinned for offline access`,
        description: `Cached classroom snapshot, .ics schedule, and ${res.pinnedAssets} asset(s).`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Offline pin failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setPinning(false);
    }
  };

  const handleClearCache = async () => {
    await clearOfflineCache();
    await refreshCacheSummary();
    showToast({ variant: 'info', title: 'Cleared local PWA offline cache' });
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* .ics Calendar Feed */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5 xl:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <Calendar className="h-4 w-4 text-indigo-500" />
              <span>Section Calendar Feed (.ics)</span>
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              RFC 5545 feed bundling recurring weekly routines, assignment deadlines (with 24h & 2h alarms), and poll closures.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadIcs}
            className="primary-gradient-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download .ics</span>
          </button>
        </div>

        {feedEndpointUrl && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                Edge Function Feed Endpoint (Bearer Authenticated)
              </span>
              <button
                type="button"
                onClick={() => void handleCopyFeedUrl()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-500 hover:underline"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
            <p className="mt-1 truncate font-mono text-[11px] text-[var(--text-secondary)]">
              {feedEndpointUrl}
            </p>
          </div>
        )}

        <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4">
          {icsBundle.events.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              No scheduled routines or deadlines in this classroom yet.
            </p>
          ) : (
            icsBundle.events.slice(0, 10).map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--text-primary)]">{ev.summary}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {ev.whenLabel}
                    {ev.location ? ` · ${ev.location}` : ''}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[10px] font-bold uppercase text-indigo-500 dark:text-indigo-400">
                  {ev.kind}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* PWA Offline Cache Manager */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5 xl:col-span-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <HardDrive className="h-4 w-4 text-emerald-500" />
              <span>PWA Offline Cache</span>
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Workbox service worker + Cache Storage API keep routines, notices, and lecture PDFs readable offline.
            </p>
          </div>
          <PWAInstallButton />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <p className="text-[11px] text-[var(--text-muted)]">Connectivity</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              {isOnline ? (
                <>
                  <Wifi className="h-4 w-4 text-emerald-500" />
                  <span>Online</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-4 w-4 text-amber-500" />
                  <span>Offline</span>
                </>
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <p className="text-[11px] text-[var(--text-muted)]">Pinned Cache Assets</p>
            <p className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
              {cacheInfo?.pinnedAssetCount ?? 0} file{(cacheInfo?.pinnedAssetCount ?? 0) === 1 ? '' : 's'}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <p className="text-[11px] text-[var(--text-muted)]">Cached Classrooms</p>
            <p className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
              {cacheInfo?.cachedClassCount ?? 0} section{(cacheInfo?.cachedClassCount ?? 0) === 1 ? '' : 's'}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <p className="text-[11px] text-[var(--text-muted)]">Snapshot Size</p>
            <p className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
              {Math.max(1, Math.round((cacheInfo?.approxBytes ?? 0) / 1024))} KB
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--text-secondary)]">
          <p className="font-semibold text-[var(--text-primary)]">
            {classroom.course_code} Offline Pack Status
          </p>
          <p className="mt-1">
            {cacheInfo?.currentClassCachedAt
              ? `Last synced ${new Date(cacheInfo.currentClassCachedAt).toLocaleString()}`
              : 'Auto-caches on every classroom load; click below to pin PDF slides & .ics feed.'}
          </p>
          {snapshot.offlineCachedAt && (
            <p className="mt-1.5 font-semibold text-amber-500">
              Currently viewing offline snapshot from {new Date(snapshot.offlineCachedAt).toLocaleTimeString()}.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={pinning}
            onClick={() => void handlePinOfflinePack()}
            className="primary-gradient-btn inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${pinning ? 'animate-spin' : ''}`} />
            <span>{pinning ? 'Pinning...' : 'Pin Section for Offline'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleClearCache()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-red-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </section>
    </div>
  );
}
