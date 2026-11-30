import React, { useMemo, useRef, useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Box,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  FileText,
  FlaskConical,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Moon,
  MoreHorizontal,
  PauseCircle,
  Play,
  PlusCircle,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import { PREVIEW_ACCOUNTS } from '../../services/previewStore';
import type { WorkspaceRoute } from '../../types/academic';
import { ClassCoverArt, UserAvatarArt } from '../art';
import { getRoleDisplay } from '../ui/MotionPrimitives';
import { PWAInstallButton } from '../ui/PWAControls';

interface AppShellProps {
  activeRoute: WorkspaceRoute;
  onNavigate: (route: WorkspaceRoute) => void;
  globalSearch: string;
  onGlobalSearchChange: (q: string) => void;
  onOpenCreateClass: () => void;
  onOpenJoinClass: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeRoute,
  onNavigate,
  globalSearch,
  onGlobalSearchChange,
  onOpenCreateClass,
  onOpenJoinClass,
  children,
}: AppShellProps) {
  const {
    user,
    isPreviewMode,
    memberships,
    activeMembership,
    snapshot,
    selectClassroom,
    signInAsPreviewAccount,
    signOut,
  } = useAuth();
  const {
    theme,
    toggleTheme,
    enable3DPreference,
    canRender3D,
    toggle3D,
    isLowDataOverride,
    setLowDataOverride,
    reducedMotionOverride,
    toggleReducedMotion,
    showBandi,
    toggleBandi,
    triggerIntroReplay,
    windowAnimationsEnabled,
    toggleWindowAnimations,
    capabilities,
  } = usePreferences();
  const { showToast } = useToast();

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [bellWiggleKey, setBellWiggleKey] = useState(0);

  const switcherRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const prevNotifCountRef = useRef<number>(0);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (switcherRef.current && !switcherRef.current.contains(target)) setSwitcherOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Ctrl/Cmd + K focuses top bar search input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const role = activeMembership?.member.role ?? 'student';
  const roleInfo = getRoleDisplay(role);
  const isTeacher = role === 'teacher';
  const reduced = capabilities.prefersReducedMotion;

  const navItems = useMemo(() => {
    const base: Array<{
      id: WorkspaceRoute;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    }> = [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'live_class', label: 'Live Class', icon: Video },
      { id: 'coursework', label: 'Coursework & Ops', icon: ClipboardList },
      { id: 'notices', label: 'Notices', icon: Bell },
      { id: 'files', label: 'Files & Slides', icon: FileText },
      { id: 'ai_tutor', label: 'AI Assistant', icon: Sparkles },
      { id: 'routine', label: 'Routine', icon: CalendarDays },
    ];
    if (isTeacher) {
      base.push({ id: 'simulation_lab', label: 'Simulation Lab', icon: FlaskConical });
      base.push({ id: 'settings', label: 'Settings', icon: Settings });
    }
    return base;
  }, [isTeacher]);

  // Mobile bottom bar: 4 core routes + "More" sheet trigger = 5 spacious tabs
  const mobileCoreRoutes: WorkspaceRoute[] = ['dashboard', 'live_class', 'files', 'ai_tutor'];
  const mobileCoreItems = useMemo(
    () => navItems.filter((item) => mobileCoreRoutes.includes(item.id)),
    [navItems],
  );
  const mobileMoreItems = useMemo(
    () => navItems.filter((item) => !mobileCoreRoutes.includes(item.id)),
    [navItems],
  );
  const activeIsInMore = mobileMoreItems.some((item) => item.id === activeRoute);

  // Real counts from existing snapshot data for sidebar badges & notification bell
  const unreadNoticeCount = useMemo(() => {
    const currentMemberId = activeMembership?.member.member_id;
    if (!currentMemberId) return 0;
    return (snapshot?.notices ?? []).filter((n) => !n.read_member_ids.includes(currentMemberId))
      .length;
  }, [snapshot?.notices, activeMembership?.member.member_id]);

  const pendingApprovalCount = useMemo(() => {
    if (role === 'student') return 0;
    return (snapshot?.routines ?? []).filter((r) => r.status === 'pending_approval').length;
  }, [snapshot?.routines, role]);

  const notifications = useMemo(() => {
    const items: Array<{ id: string; title: string; subtitle: string; route: WorkspaceRoute }> = [];
    const currentMemberId = activeMembership?.member.member_id;

    for (const notice of snapshot?.notices ?? []) {
      if (currentMemberId && !notice.read_member_ids.includes(currentMemberId)) {
        items.push({
          id: notice.notice_id,
          title: notice.is_urgent ? `Urgent: ${notice.title}` : notice.title,
          subtitle: `Unread notice · ${notice.author_name ?? 'Staff'}`,
          route: 'notices',
        });
      }
    }

    if (isTeacher) {
      for (const slot of snapshot?.routines ?? []) {
        if (slot.status === 'pending_approval') {
          items.push({
            id: slot.routine_id,
            title: `Routine Approval: ${slot.day_of_week} ${slot.start_time}`,
            subtitle: `Room ${slot.room_no} · Proposed by ${slot.updated_by_name ?? 'CR'}`,
            route: 'routine',
          });
        }
      }
    }
    return items;
  }, [snapshot, activeMembership, isTeacher]);

  // Wiggle the notification bell whenever a new notification/notice arrives
  useEffect(() => {
    if (notifications.length > prevNotifCountRef.current) {
      setBellWiggleKey((k) => k + 1);
    }
    prevNotifCountRef.current = notifications.length;
  }, [notifications.length]);

  const handleSwitchPreviewAccount = async (email: string, label: string) => {
    await signInAsPreviewAccount(email);
    setProfileOpen(false);
    onNavigate('dashboard');
    showToast({ variant: 'info', title: `Switched preview role to ${label}` });
  };

  const getSidebarBadgeCount = (routeId: WorkspaceRoute): number => {
    if (routeId === 'notices') return unreadNoticeCount;
    if (routeId === 'routine') return pendingApprovalCount;
    return 0;
  };

  const displayName = user?.fullName || activeMembership?.member.full_name || 'Member';

  return (
    <div className="flex min-h-screen overflow-x-clip bg-transparent text-[var(--text-primary)]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden h-screen sticky top-0 w-[268px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-glass)] backdrop-blur-xl shadow-[inset_-1px_0_0_rgba(255,255,255,0.85),8px_0_32px_-20px_rgba(15,23,42,0.08)] dark:shadow-none md:flex">
        {/* Brand Wordmark & Role Indicator */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="font-display text-left text-base font-extrabold tracking-tight text-[var(--text-primary)]"
          >
            Academic Hub
          </button>
          <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${roleInfo.textClass}`}>
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: roleInfo.accentVar }}
            />
            {role === 'monitor' ? 'CR' : roleInfo.label}
          </span>
        </div>

        {/* Multi-Classroom Switcher with Generated Cover Art & Avatar */}
        <div ref={switcherRef} className="relative shrink-0 px-3.5 pb-2 pt-3.5">
          <button
            type="button"
            onClick={() => setSwitcherOpen((o) => !o)}
            className="group flex w-full min-h-[56px] items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)]/90 p-2 text-left transition-colors hover:border-cyan-400/50"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {activeMembership ? (
                <ClassCoverArt
                  courseCode={activeMembership.classroom.course_code}
                  sectionName={activeMembership.classroom.section_name}
                  compact
                  className="h-10 w-10 shrink-0 rounded-xl ring-1 ring-white/15"
                />
              ) : (
                <UserAvatarArt name={displayName} role={role} size="sm" />
              )}
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-bold text-cyan-600 dark:text-cyan-300">
                  {activeMembership ? activeMembership.classroom.course_code : 'No Section'}
                </p>
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {activeMembership ? activeMembership.classroom.section_name : 'Create or join a class'}
                </p>
              </div>
            </div>
            <ChevronDown
              className={`mr-1 h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
                switcherOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {switcherOpen && (
            <div className="glass-panel absolute left-3.5 right-3.5 top-[74px] z-40 rounded-2xl p-2">
              <p className="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                Your Classrooms ({memberships.length})
              </p>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {memberships.map((m) => {
                  const active = m.classroom.class_id === activeMembership?.classroom.class_id;
                  const mRole = getRoleDisplay(m.member.role);
                  return (
                    <button
                      key={m.classroom.class_id}
                      type="button"
                      onClick={() => {
                        selectClassroom(m.classroom.class_id);
                        setSwitcherOpen(false);
                        if (
                          m.member.role !== 'teacher' &&
                          (activeRoute === 'simulation_lab' || activeRoute === 'settings')
                        ) {
                          onNavigate('dashboard');
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left transition-colors ${
                        active
                          ? 'bg-violet-500/15 text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-surface-muted)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ClassCoverArt
                          courseCode={m.classroom.course_code}
                          compact
                          className="h-8 w-8 shrink-0 rounded-lg"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs font-bold">{m.classroom.course_code}</p>
                          <p className="truncate text-[11px] text-[var(--text-muted)]">
                            {m.classroom.section_name}
                          </p>
                        </div>
                      </div>
                      <span className={`shrink-0 text-[10px] font-bold ${mRole.textClass}`}>
                        {m.member.role === 'monitor' ? 'CR' : mRole.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    onOpenCreateClass();
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-[var(--bg-surface-muted)] px-2 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90"
                >
                  <PlusCircle className="h-3.5 w-3.5 text-violet-500" />
                  <span>Create</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    onOpenJoinClass();
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-[var(--bg-surface-muted)] px-2 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90"
                >
                  <KeyRound className="h-3.5 w-3.5 text-emerald-500" />
                  <span>Join</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Links with Hover Icon Micro-Motion, Glowing Role Pill & Real Count Badges */}
        <nav aria-label="Classroom navigation" className="no-scrollbar flex-1 space-y-0.5 overflow-y-auto px-3 py-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            const badgeCount = getSidebarBadgeCount(item.id);
            const pillGlowStyle =
              canRender3D && !capabilities.isLowDataMode
                ? role === 'teacher'
                  ? { boxShadow: '0 8px 24px -8px rgba(139, 92, 246, 0.55)' }
                  : role === 'monitor'
                    ? { boxShadow: '0 8px 24px -8px rgba(34, 211, 238, 0.50)' }
                    : { boxShadow: '0 8px 24px -8px rgba(52, 211, 153, 0.48)' }
                : undefined;
            const pillAccentClasses =
              role === 'teacher'
                ? 'bg-violet-500/14 border-violet-400/35'
                : role === 'monitor'
                  ? 'bg-cyan-500/14 border-cyan-400/35'
                  : 'bg-emerald-500/14 border-emerald-400/35';
            const activeIconColor =
              role === 'teacher'
                ? 'text-violet-500 dark:text-violet-400'
                : role === 'monitor'
                  ? 'text-cyan-600 dark:text-cyan-400'
                  : 'text-emerald-600 dark:text-emerald-400';

            return (
              <motion.button
                key={item.id}
                type="button"
                data-nav-route={item.id}
                aria-current={active ? 'page' : undefined}
                whileTap={reduced ? undefined : { scale: 0.96 }}
                onClick={() => onNavigate(item.id)}
                className={`group relative flex w-full min-h-[42px] items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]/60 hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="sidebarActivePill"
                    style={pillGlowStyle}
                    transition={
                      reduced
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 430, damping: 32 }
                    }
                    className={`absolute inset-0 -z-0 rounded-xl border ${pillAccentClasses}`}
                  />
                )}
                <span className="relative z-10 flex min-w-0 items-center gap-3">
                  <motion.span
                    key={active ? `${item.id}-active` : item.id}
                    initial={false}
                    animate={
                      active && !reduced
                        ? { scale: [1, 1.24, 0.94, 1], rotate: [0, -7, 3, 0] }
                        : { scale: 1, rotate: 0 }
                    }
                    transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
                    className="inline-flex shrink-0 items-center justify-center transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6"
                  >
                    <Icon
                      className={`h-4 w-4 ${active ? activeIconColor : 'text-[var(--text-muted)]'}`}
                    />
                  </motion.span>
                  <span className="truncate">{item.label}</span>
                </span>

                {badgeCount > 0 && (
                  <span
                    className={`relative z-10 inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-bold ${
                      item.id === 'notices'
                        ? 'bg-orange-500/20 text-orange-600 dark:text-orange-300'
                        : 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </motion.button>
            );
          })}
        </nav>

        {/* Compact Sidebar Footer: Clean Pill Toggle Switches Always Visible Without Scrolling */}
        <div className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] px-3.5 py-3">
          <div className="space-y-1.5">
            <button
              type="button"
              role="switch"
              aria-checked={capabilities.isLowDataMode}
              onClick={() => {
                const next = !isLowDataOverride;
                setLowDataOverride(next);
                showToast({
                  variant: 'info',
                  title: next ? 'Low-Data Mode enabled' : 'Standard Mode restored',
                  description: next ? '3D scenes switched to lightweight 2D SVG.' : undefined,
                });
              }}
              className="flex w-full min-h-[34px] items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span className="inline-flex items-center gap-2">
                <WifiOff
                  className={`h-3.5 w-3.5 ${
                    capabilities.isLowDataMode ? 'text-amber-500' : 'text-[var(--text-muted)]'
                  }`}
                />
                <span>Low-Data</span>
              </span>
              <span
                className={`inline-flex h-4 w-8 items-center rounded-full p-0.5 transition-colors ${
                  capabilities.isLowDataMode ? 'bg-amber-500' : 'bg-[var(--border-strong)]'
                }`}
              >
                <span
                  className={`h-3 w-3 rounded-full bg-white shadow transition-transform ${
                    capabilities.isLowDataMode ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={capabilities.prefersReducedMotion}
              onClick={() => {
                const next = !reducedMotionOverride;
                toggleReducedMotion();
                showToast({
                  variant: 'info',
                  title: next ? 'Reduced Motion enabled' : 'Standard motion restored',
                  description: next
                    ? '3D scenes render on-demand and transitions are minimized.'
                    : undefined,
                });
              }}
              className="flex w-full min-h-[34px] items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span className="inline-flex items-center gap-2">
                <PauseCircle
                  className={`h-3.5 w-3.5 ${
                    capabilities.prefersReducedMotion ? 'text-violet-400' : 'text-[var(--text-muted)]'
                  }`}
                />
                <span>Reduced Motion</span>
              </span>
              <span
                className={`inline-flex h-4 w-8 items-center rounded-full p-0.5 transition-colors ${
                  capabilities.prefersReducedMotion ? 'bg-violet-500' : 'bg-[var(--border-strong)]'
                }`}
              >
                <span
                  className={`h-3 w-3 rounded-full bg-white shadow transition-transform ${
                    capabilities.prefersReducedMotion ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex min-w-0 items-center gap-2">
              <UserAvatarArt name={displayName} role={role} size="xs" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[var(--text-primary)]">{displayName}</p>
                <p className="truncate text-[10px] text-[var(--text-muted)]">{user?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Sign out"
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-glass)] px-3 backdrop-blur-xl shadow-[0_1px_0_rgba(255,255,255,0.85)_inset,0_6px_20px_-14px_rgba(15,23,42,0.10)] dark:shadow-none sm:gap-3 sm:px-6">
          {/* Mobile Class Switcher Trigger + Search with Ctrl/Cmd+K hint */}
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => setSwitcherOpen((o) => !o)}
              className="inline-flex min-h-[40px] max-w-[144px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-bold sm:max-w-[180px] md:hidden"
            >
              {activeMembership && (
                <ClassCoverArt
                  courseCode={activeMembership.classroom.course_code}
                  compact
                  className="h-6 w-6 shrink-0 rounded-md"
                />
              )}
              <span className="truncate font-mono text-cyan-600 dark:text-cyan-300">
                {activeMembership?.classroom.course_code ?? 'Classes'}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            </button>

            <div className="relative hidden max-w-sm flex-1 sm:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                ref={searchInputRef}
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder="Search notices, slides, rooms, or topics..."
                aria-label="Search classroom"
                className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-16 text-xs text-[var(--text-primary)] outline-none transition-colors focus:border-cyan-400"
              />
              {globalSearch ? (
                <button
                  type="button"
                  onClick={() => onGlobalSearchChange('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-muted)]">
                  ⌘K
                </kbd>
              )}
            </div>
          </div>

          {/* Right Controls: PWA, 3D Toggle, Theme Toggle, Wiggling Bell, Avatar Profile */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <div className="hidden lg:block">
              <PWAInstallButton />
            </div>

            <button
              type="button"
              onClick={toggle3D}
              aria-pressed={enable3DPreference && canRender3D}
              aria-label={`3D Effects: ${enable3DPreference && canRender3D ? 'On' : 'Off'}`}
              className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2 py-1.5 text-xs font-semibold transition-colors sm:px-2.5 ${
                enable3DPreference && canRender3D
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-cyan-400/60'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 text-[var(--text-muted)] hover:border-cyan-400/60'
              }`}
              title={
                capabilities.isLowDataMode
                  ? 'Low-Data Mode is active (2D fallback)'
                  : !capabilities.webglSupported
                    ? 'WebGL unavailable (2D fallback)'
                    : 'Toggle 3D visual effects'
              }
            >
              <Box
                className={`h-3.5 w-3.5 ${
                  enable3DPreference && canRender3D
                    ? 'text-violet-500 dark:text-violet-400'
                    : 'text-[var(--text-muted)]'
                }`}
              />
              <span className="hidden sm:inline">3D: {enable3DPreference && canRender3D ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark or light theme"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:border-cyan-400/60"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications Popover with Wiggle on New Notice */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Classroom notifications"
                className="relative inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:border-cyan-400/60"
              >
                <motion.span
                  key={bellWiggleKey}
                  animate={
                    bellWiggleKey > 0 && !reduced
                      ? { rotate: [0, -16, 16, -10, 10, 0] }
                      : { rotate: 0 }
                  }
                  transition={{ duration: 0.55 }}
                  className="inline-flex"
                >
                  <Bell className="h-4 w-4" />
                </motion.span>
                {notifications.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-500 px-1 font-mono text-[10px] font-bold text-white shadow">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="glass-panel absolute right-0 top-12 z-40 w-[min(320px,calc(100vw-2rem))] rounded-2xl p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      Actionable Updates ({notifications.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                      All notices read and approvals up to date.
                    </p>
                  ) : (
                    <ul className="mt-3 max-h-64 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                      {notifications.map((n) => (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              onNavigate(n.route);
                            }}
                            className="w-full py-2.5 text-left transition-colors hover:opacity-80"
                          >
                            <p className="text-xs font-semibold text-[var(--text-primary)]">{n.title}</p>
                            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{n.subtitle}</p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Profile Menu Trigger with Real Avatar & Name */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                aria-label="Open profile menu"
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 pl-1.5 pr-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-cyan-400/60"
              >
                <UserAvatarArt name={displayName} role={role} size="xs" />
                <span className="hidden max-w-[120px] truncate lg:inline">{displayName}</span>
              </button>

              {profileOpen && (
                <div className="glass-panel absolute right-0 top-12 z-40 w-[min(280px,calc(100vw-2rem))] rounded-2xl p-3">
                  <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-2 pb-2.5">
                    <UserAvatarArt name={displayName} role={role} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[var(--text-primary)]">{displayName}</p>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">{user?.email}</p>
                    </div>
                  </div>

                  {isPreviewMode && (
                    <div className="mt-2.5 border-b border-[var(--border-subtle)] pb-2.5">
                      <p className="flex items-center gap-1.5 px-2 text-[11px] font-semibold text-[var(--text-muted)]">
                        <SlidersHorizontal className="h-3 w-3" />
                        <span>Switch Preview Role</span>
                      </p>
                      <div className="mt-1.5 space-y-1">
                        {PREVIEW_ACCOUNTS.map((acc) => {
                          const active = user?.email === acc.email;
                          return (
                            <button
                              key={acc.id}
                              type="button"
                              onClick={() => void handleSwitchPreviewAccount(acc.email, acc.defaultRoleLabel)}
                              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                                active
                                  ? 'bg-violet-500/15 font-bold text-[var(--text-primary)]'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]'
                              }`}
                            >
                              <span>{acc.defaultRoleLabel}</span>
                              <span className="truncate pl-2 text-[11px] text-[var(--text-muted)]">
                                {acc.fullName.split(' ')[0]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="mt-2 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showBandi;
                        toggleBandi();
                        showToast({
                          variant: 'info',
                          title: next ? 'Bandi mascot shown' : 'Bandi mascot hidden',
                        });
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                        <span>Show Bandi</span>
                      </span>
                      <span className="font-mono text-[11px]">{showBandi ? 'On' : 'Off'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !windowAnimationsEnabled;
                        toggleWindowAnimations();
                        showToast({
                          variant: 'info',
                          title: next ? 'Window animations enabled' : 'Instant fade transitions enabled',
                        });
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <LayoutDashboard className="h-3.5 w-3.5 text-violet-400" />
                        <span>Window Animations</span>
                      </span>
                      <span className="font-mono text-[11px]">{windowAnimationsEnabled ? 'On' : 'Off'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        triggerIntroReplay();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    >
                      <Play className="h-3.5 w-3.5 text-cyan-500" />
                      <span>Replay Intro</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onOpenCreateClass();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    >
                      <PlusCircle className="h-3.5 w-3.5 text-violet-500" />
                      <span>Create New Classroom</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onOpenJoinClass();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Join with Section Code</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void signOut();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Class Switcher Sheet (< md) */}
        {switcherOpen && (
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 md:hidden">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[var(--text-primary)]">Switch Classroom</p>
              <button
                type="button"
                onClick={() => setSwitcherOpen(false)}
                className="text-xs text-[var(--text-muted)]"
              >
                Done
              </button>
            </div>
            <div className="mt-2.5 space-y-1.5">
              {memberships.map((m) => (
                <button
                  key={m.classroom.class_id}
                  type="button"
                  onClick={() => {
                    selectClassroom(m.classroom.class_id);
                    setSwitcherOpen(false);
                  }}
                  className={`flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs ${
                    m.classroom.class_id === activeMembership?.classroom.class_id
                      ? 'bg-violet-500/15 font-bold text-[var(--text-primary)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ClassCoverArt courseCode={m.classroom.course_code} compact className="h-7 w-7 shrink-0 rounded-md" />
                    <span className="truncate">
                      <span className="font-mono">{m.classroom.course_code}</span> · {m.classroom.section_name}
                    </span>
                  </span>
                  <span className="ml-2 shrink-0 text-[11px] font-semibold">
                    {m.member.role === 'monitor' ? 'CR' : m.member.role}
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen(false);
                  onOpenCreateClass();
                }}
                className="min-h-[44px] rounded-xl bg-[var(--bg-surface-muted)] text-xs font-semibold"
              >
                Create Class
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen(false);
                  onOpenJoinClass();
                }}
                className="min-h-[44px] rounded-xl bg-[var(--bg-surface-muted)] text-xs font-semibold"
              >
                Join with Code
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 pb-24 pt-5 sm:px-6 sm:pt-6 md:pb-10 lg:px-8">
          {children}
        </main>
      </div>

      {/* Mobile "More" Drawer Sheet (< md) */}
      <AnimatePresence>
        {moreSheetOpen && (
          <div className="fixed inset-0 z-40 md:hidden">
            <motion.button
              type="button"
              aria-label="Close navigation drawer"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMoreSheetOpen(false)}
              className="absolute inset-0 bg-black/55 backdrop-blur-xs"
            />
            <motion.div
              initial={reduced ? { opacity: 0 } : { y: '100%' }}
              animate={reduced ? { opacity: 1 } : { y: 0 }}
              exit={reduced ? { opacity: 0 } : { y: '100%' }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="glass-panel absolute inset-x-3 bottom-[72px] rounded-3xl p-4"
            >
              <div className="mb-3 flex items-center justify-between">
                <p className="text-xs font-bold text-[var(--text-primary)]">More Workspace Pages</p>
                <button
                  type="button"
                  onClick={() => setMoreSheetOpen(false)}
                  aria-label="Close more sheet"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {mobileMoreItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeRoute === item.id;
                  const count = getSidebarBadgeCount(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-nav-route={item.id}
                      onClick={() => {
                        setMoreSheetOpen(false);
                        onNavigate(item.id);
                      }}
                      className={`flex min-h-[46px] items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left text-xs font-semibold ${
                        active
                          ? 'border-cyan-400/50 bg-cyan-500/12 text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Icon className="h-4 w-4 shrink-0 text-cyan-400" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count > 0 && (
                        <span className="rounded-full bg-orange-500/20 px-1.5 font-mono text-[10px] font-bold text-orange-400">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Quick Accessibility Switches inside More Sheet */}
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    const next = !isLowDataOverride;
                    setLowDataOverride(next);
                    showToast({
                      variant: 'info',
                      title: next ? 'Low-Data Mode enabled' : 'Standard Mode restored',
                    });
                  }}
                  className="flex min-h-[42px] items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-2.5 text-[11px] font-semibold"
                >
                  <span>Low-Data</span>
                  <span className="font-mono text-amber-400">{capabilities.isLowDataMode ? 'On' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !reducedMotionOverride;
                    toggleReducedMotion();
                    showToast({
                      variant: 'info',
                      title: next ? 'Reduced Motion enabled' : 'Standard motion restored',
                    });
                  }}
                  className="flex min-h-[42px] items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-2.5 text-[11px] font-semibold"
                >
                  <span>Reduced</span>
                  <span className="font-mono text-violet-400">
                    {capabilities.prefersReducedMotion ? 'On' : 'Off'}
                  </span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Tab Bar (< md, 5 items with sliding pill & More sheet) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 flex h-[62px] items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--bg-glass-solid)] px-1.5 backdrop-blur-xl shadow-[0_-8px_28px_-14px_rgba(15,23,42,0.12)] dark:shadow-none md:hidden"
      >
        {mobileCoreItems.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id && !moreSheetOpen;
          return (
            <button
              key={item.id}
              type="button"
              data-nav-route={item.id}
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                setMoreSheetOpen(false);
                onNavigate(item.id);
              }}
              className={`relative flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[10px] font-semibold transition-colors ${
                active ? 'text-cyan-600 dark:text-cyan-300' : 'text-[var(--text-muted)]'
              }`}
            >
              {active && (
                <motion.div
                  layoutId="mobileNavActivePill"
                  transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 -z-0 rounded-xl border border-cyan-400/35 bg-cyan-500/12"
                />
              )}
              <Icon className="relative z-10 h-4 w-4" />
              <span className="relative z-10 max-w-[60px] truncate">
                {item.label
                  .replace('Live Class', 'Live')
                  .replace('Files & Slides', 'Files')
                  .replace('AI Assistant', 'AI')}
              </span>
            </button>
          );
        })}

        {/* 5th Tab: More Sheet Trigger */}
        <button
          type="button"
          onClick={() => setMoreSheetOpen((o) => !o)}
          aria-expanded={moreSheetOpen}
          className={`relative flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[10px] font-semibold transition-colors ${
            moreSheetOpen || activeIsInMore
              ? 'text-cyan-600 dark:text-cyan-300'
              : 'text-[var(--text-muted)]'
          }`}
        >
          {(moreSheetOpen || activeIsInMore) && (
            <motion.div
              layoutId="mobileNavActivePill"
              transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
              className="absolute inset-0 -z-0 rounded-xl border border-cyan-400/35 bg-cyan-500/12"
            />
          )}
          <span className="relative z-10 inline-flex">
            <MoreHorizontal className="h-4 w-4" />
            {(unreadNoticeCount > 0 || pendingApprovalCount > 0) && (
              <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-orange-500" />
            )}
          </span>
          <span className="relative z-10">More</span>
        </button>
      </nav>
    </div>
  );
}
