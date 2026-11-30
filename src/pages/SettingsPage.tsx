import React, { useState } from 'react';
import {
  Box,
  Check,
  Copy,
  Gauge,
  Lock,
  Moon,
  PanelTop,
  Play,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useToast } from '../context/ToastContext';
import { BandiMascot } from '../components/mascot/BandiMascot';
import { UserAvatarArt } from '../components/art';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/PageStates';
import { CornerTicks } from '../components/dashboard/DashboardWidgets';
import { playSoftBootTone } from '../utils/uiSounds';

function PillSwitch({
  checked,
  label,
  onToggle,
  accent = 'violet',
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  accent?: 'violet' | 'cyan' | 'emerald' | 'amber';
}) {
  const activeBg =
    accent === 'cyan'
      ? 'bg-cyan-500'
      : accent === 'emerald'
        ? 'bg-emerald-500'
        : accent === 'amber'
          ? 'bg-amber-500'
          : 'bg-violet-500';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
        checked ? activeBg : 'bg-[var(--border-strong)]'
      }`}
    >
      <span
        className={`block h-5 w-5 translate-y-1 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function SettingsPage() {
  const { activeMembership, snapshot, snapshotLoading, updateClassSettings, appointMemberRole } =
    useAuth();
  const {
    theme,
    toggleTheme,
    enable3DPreference,
    toggle3D,
    isLowDataOverride,
    setLowDataOverride,
    reducedMotionOverride,
    toggleReducedMotion,
    showBandi,
    toggleBandi,
    playIntroPreference,
    togglePlayIntro,
    uiSoundsEnabled,
    toggleUiSounds,
    triggerIntroReplay,
    windowAnimationsEnabled,
    toggleWindowAnimations,
    capabilities,
  } = usePreferences();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const isTeacher = activeMembership?.member.role === 'teacher';

  if (snapshotLoading && !snapshot && isTeacher) {
    return <PageSkeleton variant="settings" />;
  }

  const classroom = activeMembership?.classroom;
  const members = snapshot?.members ?? [];

  const handleCopy = async () => {
    if (!classroom) return;
    await navigator.clipboard.writeText(classroom.join_code);
    setCopied(true);
    showToast({ variant: 'success', title: `Copied join code ${classroom.join_code}` });
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleClassPolicy = async (field: 'ai_hint_mode' | 'cr_needs_approval') => {
    if (!classroom) return;
    try {
      const next = !classroom[field];
      await updateClassSettings({ [field]: next });
      showToast({ variant: 'success', title: 'Classroom policy updated' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Update failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleRoleChange = async (
    memberId: string,
    fullName: string,
    nextRole: 'monitor' | 'student',
  ) => {
    try {
      await appointMemberRole(memberId, nextRole);
      showToast({
        variant: 'success',
        title:
          nextRole === 'monitor'
            ? `Appointed ${fullName} as CR`
            : `Updated ${fullName} to Student`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Role update failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Illustrated Page Header (Slate Accent) */}
      <PageHeader
        variant="settings"
        monoLabel="// settings"
        title="Workspace"
        accentWord="Settings"
        description={
          isTeacher && classroom
            ? `Customize theme, 3D graphics, animations, Bandi, and governance for ${classroom.course_code}.`
            : 'Personalize your theme, 3D effects, Low-Data Mode, motion preferences, Bandi companion, and intro.'
        }
        figCaption="fig. 09 · settings"
        meta={
          classroom ? (
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              · {classroom.course_code} · {classroom.section_name}
            </span>
          ) : undefined
        }
      />

      {/* GROUPED CARD 1: Appearance & Performance */}
      <section className="glass-panel relative space-y-5 rounded-3xl p-4 sm:p-6">
        <CornerTicks color="rgba(148, 163, 184, 0.45)" />

        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Appearance &amp; Performance
          </p>
          <h2 className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
            Display, 3D Graphics &amp; Motion
          </h2>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {/* Theme: Dark / Light */}
          <div className="flex items-center justify-between gap-4 py-4 first:pt-0">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 text-amber-500 dark:text-cyan-300">
                {theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">Theme</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Switch between dark studio glass and bright daylight paper surfaces. Currently{' '}
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {theme === 'dark' ? 'Dark' : 'Light'}
                  </span>
                  .
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                toggleTheme();
                showToast({
                  variant: 'info',
                  title: theme === 'dark' ? 'Light theme enabled' : 'Dark theme enabled',
                });
              }}
              className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-cyan-500/50"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-indigo-500" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>

          {/* 3D Effects */}
          <div className="flex items-center justify-between gap-4 py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 text-cyan-500">
                <Box className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">3D Effects</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Enable WebGL 3D scenes for the Virtual Classroom, Slide Heatmap, Simulation Lab, and opening laptop intro.
                  {!capabilities.webglSupported && ' (WebGL unavailable on this device.)'}
                </p>
              </div>
            </div>
            <PillSwitch
              checked={enable3DPreference}
              label="3D Effects"
              accent="cyan"
              onToggle={() => {
                const next = !enable3DPreference;
                toggle3D();
                showToast({
                  variant: 'info',
                  title: next ? '3D Effects enabled' : 'Switched to crisp 2D views',
                });
              }}
            />
          </div>

          {/* Low-Data Mode */}
          <div className="flex items-center justify-between gap-4 py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 text-amber-500">
                <WifiOff className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">Low-Data Mode</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Skip heavy 3D canvases and PDF page thumbnails to conserve bandwidth and battery.
                </p>
              </div>
            </div>
            <PillSwitch
              checked={isLowDataOverride}
              label="Low-Data Mode"
              accent="amber"
              onToggle={() => {
                const next = !isLowDataOverride;
                setLowDataOverride(next);
                showToast({
                  variant: 'info',
                  title: next ? 'Low-Data Mode enabled' : 'Standard rich media restored',
                });
              }}
            />
          </div>

          {/* Reduced Motion */}
          <div className="flex items-center justify-between gap-4 py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 text-emerald-500">
                <Gauge className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">Reduced Motion</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Minimize parallax, ambient float, and spring transitions across the workspace.
                </p>
              </div>
            </div>
            <PillSwitch
              checked={reducedMotionOverride}
              label="Reduced Motion"
              accent="emerald"
              onToggle={() => {
                const next = !reducedMotionOverride;
                toggleReducedMotion();
                showToast({
                  variant: 'info',
                  title: next ? 'Reduced Motion enabled' : 'Full motion restored',
                });
              }}
            />
          </div>

          {/* Window Animations */}
          <div className="flex items-center justify-between gap-4 pt-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 text-violet-500">
                <PanelTop className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">Window animations</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Open sidebar pages inside a floating desktop-style window. When Off, pages switch with an instant fade.
                </p>
              </div>
            </div>
            <PillSwitch
              checked={windowAnimationsEnabled}
              label="Window animations"
              accent="violet"
              onToggle={() => {
                const next = !windowAnimationsEnabled;
                toggleWindowAnimations();
                showToast({
                  variant: 'info',
                  title: next
                    ? 'Window animations enabled'
                    : 'Switched to instant fade transitions',
                });
              }}
            />
          </div>
        </div>
      </section>

      {/* GROUPED CARD 2: Intro, Companion & Audio */}
      <section className="glass-panel relative space-y-5 rounded-3xl p-4 sm:p-6">
        <CornerTicks color="rgba(139, 92, 246, 0.4)" />

        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400">
            Experience &amp; Companion
          </p>
          <h2 className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
            Bandi, Boot Intro &amp; Audio
          </h2>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {/* Show Bandi Mascot */}
          <div className="flex flex-col justify-between gap-4 pb-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <div className="shrink-0">
                <BandiMascot pose={showBandi ? 'wave' : 'sleepy'} size="sm" forceVisible />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">Show Bandi</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Display Bandi the bandicoot across the login screen, AI Assistant, empty states, and celebration moments.
                </p>
              </div>
            </div>
            <div className="self-start sm:self-center">
              <PillSwitch
                checked={showBandi}
                label="Show Bandi"
                accent="violet"
                onToggle={() => {
                  const next = !showBandi;
                  toggleBandi();
                  showToast({
                    variant: 'info',
                    title: next ? 'Bandi is back!' : 'Bandi hidden',
                    description: next
                      ? 'Bandi will accompany you across empty states, AI chat, and celebrations.'
                      : 'You can bring Bandi back anytime from Settings or your profile menu.',
                  });
                }}
              />
            </div>
          </div>

          {/* Play Intro Animation + Replay */}
          <div className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 text-cyan-500">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">Play intro animation</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Play the opening laptop boot sequence once per session (automatically adapts to 2D or Reduced Motion).
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 self-start sm:self-center">
              <button
                type="button"
                onClick={() => triggerIntroReplay()}
                className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Replay intro</span>
              </button>
              <PillSwitch
                checked={playIntroPreference}
                label="Play intro animation"
                accent="violet"
                onToggle={() => {
                  const next = !playIntroPreference;
                  togglePlayIntro();
                  showToast({
                    variant: 'info',
                    title: next
                      ? 'Boot intro enabled'
                      : 'Boot intro disabled for future sessions',
                  });
                }}
              />
            </div>
          </div>

          {/* UI Sounds */}
          <div className="flex items-center justify-between gap-4 pt-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 text-cyan-500">
                {uiSoundsEnabled ? (
                  <Volume2 className="h-4 w-4 text-cyan-500" />
                ) : (
                  <VolumeX className="h-4 w-4 text-[var(--text-muted)]" />
                )}
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">UI sounds</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Optional quiet chime when the laptop screen powers on (Off by default).
                </p>
              </div>
            </div>
            <PillSwitch
              checked={uiSoundsEnabled}
              label="UI sounds"
              accent="cyan"
              onToggle={() => {
                const next = !uiSoundsEnabled;
                toggleUiSounds();
                if (next) playSoftBootTone();
                showToast({
                  variant: 'info',
                  title: next ? 'Quiet UI sounds enabled' : 'UI sounds muted',
                });
              }}
            />
          </div>
        </div>
      </section>

      {/* GROUPED CARD 3: Teacher Governance & Roster (Teachers only) */}
      {isTeacher && classroom ? (
        <>
          <section className="glass-panel relative space-y-5 rounded-3xl p-4 sm:p-6">
            <CornerTicks color="rgba(99, 102, 241, 0.45)" />

            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Classroom Administration · {classroom.course_code}
              </p>
              <h2 className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
                Join Code &amp; Section Policies
              </h2>
            </div>

            <div className="flex flex-col justify-between gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Section Join Code</h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Students use this code to enroll directly into {classroom.section_name}.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 font-mono text-base font-bold tracking-widest text-indigo-500 dark:text-indigo-400">
                  {classroom.join_code}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="btn-tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  Require Teacher Approval for CR Routine Edits
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Enforced via PostgreSQL trigger on <span className="font-mono">routines</span>. When on, CR edits enter{' '}
                  <span className="font-mono">pending_approval</span>.
                </p>
              </div>
              <PillSwitch
                checked={classroom.cr_needs_approval}
                label="Require Teacher Approval for CR Routine Edits"
                accent="violet"
                onToggle={() => void handleToggleClassPolicy('cr_needs_approval')}
              />
            </div>

            <div className="h-px bg-[var(--border-subtle)]" />

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  AI Hint-Only (Socratic Tutor) Mode
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  When active, the classroom AI gives Socratic hints and slide page numbers instead of direct answers.
                </p>
              </div>
              <PillSwitch
                checked={classroom.ai_hint_mode}
                label="AI Hint-Only Mode"
                accent="violet"
                onToggle={() => void handleToggleClassPolicy('ai_hint_mode')}
              />
            </div>
          </section>

          {/* Roster & CR Appointment */}
          <section className="glass-panel relative rounded-3xl p-4 sm:p-6">
            <CornerTicks color="rgba(148, 163, 184, 0.4)" />

            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Enrolled Roster ({members.length})
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Appoint or revoke Class Representative (CR) privileges for this section
                </p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                    <th className="py-2.5 pr-4 font-semibold">Member</th>
                    <th className="py-2.5 pr-4 font-semibold">Roll</th>
                    <th className="py-2.5 pr-4 font-semibold">Role</th>
                    <th className="py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {members.map((m) => (
                    <tr key={m.member_id} className="hover:bg-[var(--bg-surface-muted)]/40">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2.5">
                          <UserAvatarArt name={m.full_name} role={m.role} size="xs" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[var(--text-primary)]">
                              {m.full_name}
                            </p>
                            <p className="truncate text-xs text-[var(--text-muted)]">{m.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-[var(--text-secondary)]">
                        {m.student_roll ?? '—'}
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold">
                        {m.role === 'teacher' && (
                          <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Teacher</span>
                          </span>
                        )}
                        {m.role === 'monitor' && (
                          <span className="inline-flex items-center gap-1 text-cyan-700 dark:text-cyan-400">
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>Class Rep (CR)</span>
                          </span>
                        )}
                        {m.role === 'student' && (
                          <span className="text-emerald-700 dark:text-emerald-400">Student</span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        {m.role === 'student' && (
                          <button
                            type="button"
                            onClick={() => void handleRoleChange(m.member_id, m.full_name, 'monitor')}
                            className="min-h-[38px] rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-cyan-500/60"
                          >
                            Appoint CR
                          </button>
                        )}
                        {m.role === 'monitor' && (
                          <button
                            type="button"
                            onClick={() => void handleRoleChange(m.member_id, m.full_name, 'student')}
                            className="min-h-[38px] rounded-full border border-[var(--border-subtle)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            Set as Student
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <div className="glass-panel rounded-3xl p-6 text-center sm:p-8">
          <Lock className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
          <h2 className="mt-2.5 text-base font-bold text-[var(--text-primary)]">
            Classroom Governance (Teacher Only)
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[var(--text-secondary)]">
            Only the classroom teacher can modify section join policies or appoint a Class Representative. Your personal preferences above are saved automatically.
          </p>
        </div>
      )}
    </div>
  );
}
