/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PreferencesProvider, usePreferences } from './context/PreferencesContext';
import { ToastProvider } from './context/ToastContext';
import type { ExternalReaderRequest } from './pages/FilesPage';
import type { SlideAiContext } from './pages/AiTutorPage';
import { OfflineIndicator } from './components/ui/PWAControls';
import { WorkspaceSkeleton } from './components/ui/MotionPrimitives';
import { PageErrorBoundary } from './components/ui/PageErrorBoundary';
import { AmbientBackground } from './components/ui/AmbientBackground';
import { ComputerBootIntro } from './components/intro/ComputerBootIntro';
import { CustomCursor } from './components/ui/CustomCursor';
import { SmoothScrollProvider, useLenis } from './components/ui/SmoothScrollProvider';
import { FloatingWorld } from './components/world/FloatingWorld';
import type { NavigationDirection } from './components/navigation/WindowTransitionStage';
import { parseRouteFromHash, routeToHash } from './components/navigation/routeMeta';
import type { ClassroomFile, WorkspaceRoute } from './types/academic';

const AppShell = lazy(() =>
  import('./components/layout/AppShell').then((m) => ({ default: m.AppShell })),
);
const WindowTransitionStage = lazy(() =>
  import('./components/navigation/WindowTransitionStage').then((m) => ({
    default: m.WindowTransitionStage,
  })),
);
const CreateClassModal = lazy(() =>
  import('./components/modals/ClassroomModals').then((m) => ({ default: m.CreateClassModal })),
);
const JoinClassModal = lazy(() =>
  import('./components/modals/ClassroomModals').then((m) => ({ default: m.JoinClassModal })),
);

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const LiveClassPage = lazy(() =>
  import('./pages/LiveClassPage').then((m) => ({ default: m.LiveClassPage })),
);
const CourseworkPage = lazy(() =>
  import('./pages/CourseworkPage').then((m) => ({ default: m.CourseworkPage })),
);
const NoticesPage = lazy(() =>
  import('./pages/NoticesPage').then((m) => ({ default: m.NoticesPage })),
);
const FilesPage = lazy(() =>
  import('./pages/FilesPage').then((m) => ({ default: m.FilesPage })),
);
const AiTutorPage = lazy(() =>
  import('./pages/AiTutorPage').then((m) => ({ default: m.AiTutorPage })),
);
const RoutinePage = lazy(() =>
  import('./pages/RoutinePage').then((m) => ({ default: m.RoutinePage })),
);
const SimulationLabPage = lazy(() =>
  import('./pages/SimulationLabPage').then((m) => ({ default: m.SimulationLabPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

interface NavHistoryState {
  mahNavId?: number;
  route?: WorkspaceRoute;
}

function AcademicHubRouter() {
  const { user, authLoading, activeMembership } = useAuth();
  const { capabilities } = usePreferences();
  const lenis = useLenis();

  // Support direct hash routes like /#simulation on very first page load (zero window transition on mount)
  const [activeRoute, setActiveRoute] = useState<WorkspaceRoute>(
    () => parseRouteFromHash() ?? 'dashboard',
  );
  const [navigationSeq, setNavigationSeq] = useState(0);
  const [navDirection, setNavDirection] = useState<NavigationDirection>('forward');
  const [globalSearch, setGlobalSearch] = useState('');
  const [createClassOpen, setCreateClassOpen] = useState(false);
  const [joinClassOpen, setJoinClassOpen] = useState(false);
  const [pendingSlideOpen, setPendingSlideOpen] = useState<ExternalReaderRequest | null>(null);
  const [pendingAiSlideContext, setPendingAiSlideContext] = useState<SlideAiContext | null>(null);

  const activeRouteRef = useRef<WorkspaceRoute>(activeRoute);
  activeRouteRef.current = activeRoute;

  const entryCounterRef = useRef(1);
  const currentEntryIdRef = useRef(1);
  const scrollPositionsRef = useRef<Map<number, number>>(new Map());
  const pendingScrollTargetRef = useRef<number | null>(null);

  const scrollViewportTo = useCallback(
    (y: number) => {
      if (lenis) {
        lenis.scrollTo(y, { immediate: true });
      } else if (typeof window !== 'undefined') {
        window.scrollTo({ top: y, behavior: 'auto' });
      }
    },
    [lenis],
  );

  // Stamp initial history entry once authenticated so browser Back/Forward works from the first click
  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    try {
      const existing = (window.history.state ?? {}) as NavHistoryState;
      const navId = typeof existing.mahNavId === 'number' ? existing.mahNavId : 1;
      currentEntryIdRef.current = navId;
      entryCounterRef.current = Math.max(entryCounterRef.current, navId);
      window.history.replaceState(
        { ...existing, mahNavId: navId, route: activeRouteRef.current },
        '',
        routeToHash(activeRouteRef.current),
      );
    } catch {
      // Ignore history restrictions in sandboxed environments
    }
  }, [user]);

  // Apply scroll target after route updates: 0 on new forward pages, saved scrollY on Back/Forward
  useEffect(() => {
    if (navigationSeq === 0) return;
    const targetY = pendingScrollTargetRef.current ?? 0;
    pendingScrollTargetRef.current = null;
    if (targetY === 0) {
      scrollViewportTo(0);
      return;
    }
    const rafId = requestAnimationFrame(() => {
      scrollViewportTo(targetY);
    });
    return () => cancelAnimationFrame(rafId);
  }, [activeRoute, navigationSeq, scrollViewportTo]);

  // Immediate route navigation with hash sync & scroll history preservation
  const handleNavigate = useCallback((nextRoute: WorkspaceRoute) => {
    if (nextRoute === activeRouteRef.current) return;

    if (typeof window !== 'undefined') {
      scrollPositionsRef.current.set(currentEntryIdRef.current, window.scrollY);
      const nextNavId = ++entryCounterRef.current;
      currentEntryIdRef.current = nextNavId;
      try {
        window.history.pushState(
          { mahNavId: nextNavId, route: nextRoute },
          '',
          routeToHash(nextRoute),
        );
      } catch {
        window.location.hash = routeToHash(nextRoute);
      }
    }

    pendingScrollTargetRef.current = 0;
    setNavDirection('forward');
    setActiveRoute(nextRoute);
    setNavigationSeq((s) => s + 1);
  }, []);

  // Browser Back / Forward & direct hashchange listener using the same Window-Open transition
  useEffect(() => {
    if (!user || typeof window === 'undefined') return;

    const handleHistoryChange = (stateOverride?: NavHistoryState | null) => {
      const state = stateOverride ?? ((window.history.state ?? null) as NavHistoryState | null);
      const nextRoute = state?.route ?? parseRouteFromHash(window.location.hash) ?? 'dashboard';
      if (nextRoute === activeRouteRef.current) return;

      // Preserve current scroll position before switching
      scrollPositionsRef.current.set(currentEntryIdRef.current, window.scrollY);

      const targetNavId = typeof state?.mahNavId === 'number' ? state.mahNavId : null;
      const goingBack =
        targetNavId !== null ? targetNavId < currentEntryIdRef.current : true;

      if (targetNavId !== null) {
        currentEntryIdRef.current = targetNavId;
        pendingScrollTargetRef.current = scrollPositionsRef.current.get(targetNavId) ?? 0;
      } else {
        const freshId = ++entryCounterRef.current;
        currentEntryIdRef.current = freshId;
        pendingScrollTargetRef.current = 0;
      }

      setNavDirection(goingBack ? 'back' : 'forward');
      setActiveRoute(nextRoute);
      setNavigationSeq((s) => s + 1);
    };

    const onPopState = (e: PopStateEvent) => {
      handleHistoryChange((e.state ?? null) as NavHistoryState | null);
    };

    const onHashChange = () => {
      handleHistoryChange(null);
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [user]);

  const handleOpenFileAtPage = useCallback(
    (fileId: string, pageNumber: number) => {
      setPendingSlideOpen({ fileId, pageNumber: Math.max(1, pageNumber), nonce: Date.now() });
      handleNavigate('files');
    },
    [handleNavigate],
  );

  const handleConsumeSlideOpen = useCallback(() => {
    setPendingSlideOpen(null);
  }, []);

  const handleAskAiAboutSlide = useCallback(
    (file: ClassroomFile, pageNumber: number) => {
      setPendingAiSlideContext({
        fileId: file.file_id,
        fileTitle: file.title,
        pageNumber,
      });
      handleNavigate('ai_tutor');
    },
    [handleNavigate],
  );

  const handleClearAiSlideContext = useCallback(() => {
    setPendingAiSlideContext(null);
  }, []);

  const pageFallback = (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <WorkspaceSkeleton />
    </div>
  );

  if (authLoading) {
    return (
      <MotionConfig reducedMotion={capabilities.prefersReducedMotion ? 'always' : 'user'}>
        {pageFallback}
      </MotionConfig>
    );
  }

  if (!user) {
    return (
      <MotionConfig reducedMotion={capabilities.prefersReducedMotion ? 'always' : 'user'}>
        <FloatingWorld variant="landing" />
        <PageErrorBoundary resetKey="landing">
          <Suspense fallback={pageFallback}>
            <LandingPage />
          </Suspense>
        </PageErrorBoundary>
      </MotionConfig>
    );
  }

  const reduced = capabilities.prefersReducedMotion;
  const activeRole = activeMembership?.member.role ?? 'student';

  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'user'}>
      <FloatingWorld variant="workspace" />
      <Suspense fallback={pageFallback}>
        <AppShell
          activeRoute={activeRoute}
          onNavigate={handleNavigate}
          globalSearch={globalSearch}
          onGlobalSearchChange={setGlobalSearch}
          onOpenCreateClass={() => setCreateClassOpen(true)}
          onOpenJoinClass={() => setJoinClassOpen(true)}
        >
          <PageErrorBoundary resetKey={activeRoute}>
            <WindowTransitionStage
              activeRoute={activeRoute}
              role={activeRole}
              navigationSeq={navigationSeq}
              direction={navDirection}
            >
              <Suspense fallback={<WorkspaceSkeleton />}>
                {activeRoute === 'dashboard' && (
                  <DashboardPage
                    onNavigate={handleNavigate}
                    onOpenCreateClass={() => setCreateClassOpen(true)}
                    onOpenJoinClass={() => setJoinClassOpen(true)}
                  />
                )}
                {activeRoute === 'live_class' && <LiveClassPage />}
                {activeRoute === 'coursework' && <CourseworkPage onNavigate={handleNavigate} />}
                {activeRoute === 'notices' && <NoticesPage globalSearch={globalSearch} />}
                {activeRoute === 'files' && (
                  <FilesPage
                    globalSearch={globalSearch}
                    externalReaderRequest={pendingSlideOpen}
                    onConsumeExternalReaderRequest={handleConsumeSlideOpen}
                    onAskAiAboutSlide={handleAskAiAboutSlide}
                  />
                )}
                {activeRoute === 'ai_tutor' && (
                  <AiTutorPage
                    initialSlideContext={pendingAiSlideContext}
                    onClearInitialSlideContext={handleClearAiSlideContext}
                    onOpenFileAtPage={handleOpenFileAtPage}
                  />
                )}
                {activeRoute === 'routine' && <RoutinePage globalSearch={globalSearch} />}
                {activeRoute === 'simulation_lab' && (
                  <SimulationLabPage onOpenSamplePdf={handleOpenFileAtPage} />
                )}
                {activeRoute === 'settings' && <SettingsPage />}
              </Suspense>
            </WindowTransitionStage>
          </PageErrorBoundary>
        </AppShell>
      </Suspense>

      {createClassOpen && (
        <Suspense fallback={null}>
          <CreateClassModal open={createClassOpen} onClose={() => setCreateClassOpen(false)} />
        </Suspense>
      )}
      {joinClassOpen && (
        <Suspense fallback={null}>
          <JoinClassModal open={joinClassOpen} onClose={() => setJoinClassOpen(false)} />
        </Suspense>
      )}
    </MotionConfig>
  );
}

export default function App() {
  return (
    <PreferencesProvider>
      <ToastProvider>
        <AuthProvider>
          <AmbientBackground />
          <ComputerBootIntro />
          <CustomCursor />
          <SmoothScrollProvider>
            <AcademicHubRouter />
            <OfflineIndicator />
          </SmoothScrollProvider>
        </AuthProvider>
      </ToastProvider>
    </PreferencesProvider>
  );
}
