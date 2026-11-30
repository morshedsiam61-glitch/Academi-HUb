import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellRing,
  BookOpen,
  FileSearch,
  GraduationCap,
  HelpCircle,
  Lightbulb,
  Loader2,
  MessageSquareQuote,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Vote,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useToast } from '../context/ToastContext';
import { sendClassAiChatAction } from '../services/classroomService';
import type { AiChatMessage, AiToolKind } from '../types/academic';
import { ChatToolCards } from '../components/chat/ChatToolCards';
import { BandiMascot } from '../components/mascot/BandiMascot';
import { PageHeader } from '../components/ui/PageHeader';
import { PageEmptyState, PageSkeleton } from '../components/ui/PageStates';
import { UserAvatarArt } from '../components/art';
import { CornerTicks } from '../components/dashboard/DashboardWidgets';

export interface SlideAiContext {
  fileId: string;
  fileTitle: string;
  pageNumber: number;
}

interface AiTutorPageProps {
  initialSlideContext?: SlideAiContext | null;
  onClearInitialSlideContext?: () => void;
  onOpenFileAtPage: (fileId: string, pageNumber: number) => void;
}

const QUICK_TOOLS: Array<{
  id: AiToolKind;
  label: string;
  prompt: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'bring_file',
    label: 'Bring Me the File',
    prompt: 'Bring me the latest lecture slides PDF with summary and download link',
    icon: FileSearch,
  },
  {
    id: 'generate_mcqs',
    label: 'Practice MCQs',
    prompt: 'Generate 3 exam-style practice MCQs from our section lecture slides',
    icon: HelpCircle,
  },
  {
    id: 'generate_viva',
    label: 'Viva Questions',
    prompt: 'Give me 3 conceptual viva defense questions with slide page references',
    icon: MessageSquareQuote,
  },
  {
    id: 'class_polls',
    label: 'Class Polls',
    prompt: 'Show active classroom polls so I can vote right here',
    icon: Vote,
  },
  {
    id: 'class_reminders',
    label: 'Reminders',
    prompt: 'List my upcoming assignments, class routine slots, and urgent reminders',
    icon: BellRing,
  },
];

const SUGGESTION_CHIPS: Array<{ label: string; prompt: string; tool?: AiToolKind }> = [
  {
    label: 'Find lecture 4',
    prompt: 'Bring me lecture 4 or the closest matching lecture slides with summary',
    tool: 'bring_file',
  },
  {
    label: 'Make 5 practice questions',
    prompt: 'Make 5 exam-style practice questions from our section lecture slides',
    tool: 'generate_mcqs',
  },
];

function createWelcomeMessage(courseCode: string, sectionName: string, hintMode: boolean): AiChatMessage {
  return {
    id: `welcome-${courseCode}`,
    role: 'assistant',
    createdAt: new Date().toISOString(),
    hintMode,
    content: hintMode
      ? `Welcome to the ${courseCode} (${sectionName}) AI Tutor. Your instructor has enabled Hint-Only Socratic Mode — I will guide you with targeted hints and exact slide page references instead of giving away direct answers. Use a quick tool below or ask about any slide concept.`
      : `Welcome to the ${courseCode} (${sectionName}) AI Assistant. Every answer is strictly isolated to this section’s uploaded lecture slides, notices, routine, and polls. Ask a question or launch a classroom tool below.`,
  };
}

export function AiTutorPage({
  initialSlideContext,
  onClearInitialSlideContext,
  onOpenFileAtPage,
}: AiTutorPageProps) {
  const {
    user,
    activeMembership,
    snapshot,
    snapshotLoading,
    updateClassSettings,
    votePoll,
  } = useAuth();
  const { capabilities } = usePreferences();
  const { showToast } = useToast();

  const classroom = activeMembership?.classroom;
  const member = activeMembership?.member;
  const files = snapshot?.files ?? [];
  const isTeacher = member?.role === 'teacher';

  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [sending, setSending] = useState(false);
  const [togglingHint, setTogglingHint] = useState(false);
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [pinnedSlidePage, setPinnedSlidePage] = useState<number | null>(null);

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Reset conversation cleanly when switching classrooms
  useEffect(() => {
    if (!classroom) return;
    setMessages([
      createWelcomeMessage(
        classroom.course_code,
        classroom.section_name,
        classroom.ai_hint_mode,
      ),
    ]);
    setInputValue('');
    setSelectedFileId('');
    setPinnedSlidePage(null);
  }, [classroom?.class_id]);

  // Apply deep-linked slide context when arriving from "Ask AI about Slide N" in PDF.js reader
  useEffect(() => {
    if (!initialSlideContext) return;
    setSelectedFileId(initialSlideContext.fileId);
    setPinnedSlidePage(initialSlideContext.pageNumber);
    setInputValue(
      `Help me understand Slide ${initialSlideContext.pageNumber} of "${initialSlideContext.fileTitle}".`,
    );
    inputRef.current?.focus();
    onClearInitialSlideContext?.();
  }, [initialSlideContext, onClearInitialSlideContext]);

  // Smooth auto-scroll on new messages
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({
      behavior: capabilities.prefersReducedMotion ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages, sending, capabilities.prefersReducedMotion]);

  const selectedFileObj = useMemo(
    () => files.find((f) => f.file_id === selectedFileId) ?? null,
    [files, selectedFileId],
  );

  if (!activeMembership || !classroom || !member) {
    return (
      <PageEmptyState
        illustration="ai_tutor"
        title="No classroom selected"
        description="Select or join a classroom to launch your section-scoped AI Assistant."
      />
    );
  }

  if (snapshotLoading && !snapshot) {
    return <PageSkeleton variant="ai" />;
  }

  if (!snapshot) return null;

  const handleToggleHintMode = async () => {
    if (!isTeacher || togglingHint) return;
    setTogglingHint(true);
    const nextValue = !classroom.ai_hint_mode;
    try {
      await updateClassSettings({ ai_hint_mode: nextValue });
      showToast({
        variant: 'success',
        title: nextValue
          ? 'Teacher Hint-Only Mode enabled'
          : 'Standard AI Assistant restored',
        description: nextValue
          ? 'All students in this section now receive Socratic hints and slide page pointers instead of direct answers.'
          : 'Full explanations and rubric points are now unlocked for this section.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not update Hint-Only Mode',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTogglingHint(false);
    }
  };

  const handleSend = async (overridePrompt?: string, requestedTool?: AiToolKind) => {
    const text = (overridePrompt ?? inputValue).trim();
    if (!text || sending) return;

    const userMsg: AiChatMessage = {
      id: `msg-user-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg]
      .filter((m) => !m.id.startsWith('welcome-'))
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (!overridePrompt) setInputValue('');
    setSending(true);

    try {
      const aiReply = await sendClassAiChatAction({
        classroom,
        member,
        snapshot,
        message: text,
        requestedTool,
        contextFileId: selectedFileId || undefined,
        contextPageNumber: pinnedSlidePage ?? undefined,
        history: nextHistory,
        isPreviewUser: user?.isPreviewUser,
      });
      setMessages((prev) => [...prev, aiReply]);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'AI response failed',
        description: err instanceof Error ? err.message : undefined,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-err-${Date.now()}`,
          role: 'assistant',
          createdAt: new Date().toISOString(),
          content:
            'I ran into a network error reaching the section tutor. Please try again in a moment.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleResetChat = () => {
    setMessages([
      createWelcomeMessage(
        classroom.course_code,
        classroom.section_name,
        classroom.ai_hint_mode,
      ),
    ]);
    setPinnedSlidePage(null);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Illustrated Page Header (Violet Accent) */}
      <PageHeader
        variant="ai_tutor"
        monoLabel="// ai assistant"
        title={classroom.section_name}
        accentWord="AI Assistant"
        description={
          classroom.ai_hint_mode
            ? 'Socratic Hint-Only Mode is active — get guided hints and exact slide page references.'
            : 'Section-scoped RAG assistant grounded strictly in this class’s slides, notices, routine, and polls.'
        }
        figCaption="fig. 06 · ai assistant"
        meta={
          <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
            · {classroom.course_code} · {files.length} slide {files.length === 1 ? 'deck' : 'decks'} indexed
          </span>
        }
        illustrationAside={
          <BandiMascot
            pose={sending ? 'thinking' : classroom.ai_hint_mode ? 'pointing' : 'idle'}
            size="sm"
            className="hidden shrink-0 xl:inline-flex"
          />
        }
        actions={
          <>
            {isTeacher ? (
              <button
                type="button"
                role="switch"
                aria-checked={classroom.ai_hint_mode}
                disabled={togglingHint}
                onClick={() => void handleToggleHintMode()}
                className={`inline-flex min-h-[44px] items-center gap-3 rounded-full border px-4 py-2 text-left transition-colors ${
                  classroom.ai_hint_mode
                    ? 'border-amber-500/55 bg-amber-500/12 text-[var(--text-primary)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]/80 text-[var(--text-primary)] hover:border-violet-500/50'
                }`}
              >
                <Lightbulb
                  className={`h-4 w-4 shrink-0 ${
                    classroom.ai_hint_mode
                      ? 'text-amber-500'
                      : 'text-[var(--text-muted)]'
                  }`}
                />
                <div className="min-w-0">
                  <p className="whitespace-nowrap text-xs font-bold leading-tight">
                    Hint-Only Mode
                  </p>
                  <p className="whitespace-nowrap text-[10px] text-[var(--text-muted)]">
                    {classroom.ai_hint_mode
                      ? 'Socratic hints & slide refs'
                      : 'Direct explanations allowed'}
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative ml-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    classroom.ai_hint_mode ? 'bg-amber-500' : 'bg-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      classroom.ai_hint_mode ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            ) : (
              <div
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold ${
                  classroom.ai_hint_mode
                    ? 'border-amber-500/45 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-violet-500/30 bg-[var(--bg-canvas)]/75 text-[var(--text-secondary)]'
                }`}
              >
                {classroom.ai_hint_mode ? (
                  <>
                    <Lightbulb className="h-4 w-4 shrink-0 text-amber-500" />
                    <span className="whitespace-nowrap">Socratic Hint Mode Active</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span className="whitespace-nowrap">Isolated to {classroom.course_code}</span>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleResetChat}
              className="btn-tactile inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-4 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-violet-500/50 hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>New Chat</span>
            </button>
          </>
        }
        footer={
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Quick Tool Triggers + Suggestion Chips */}
            <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto sm:flex-wrap">
              {QUICK_TOOLS.map((tool) => {
                const Icon = tool.icon;
                const contextualPrompt = selectedFileObj
                  ? `${tool.prompt} focusing on "${selectedFileObj.title}"${
                      pinnedSlidePage ? ` (Slide ${pinnedSlidePage})` : ''
                    }`
                  : tool.prompt;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSend(contextualPrompt, tool.id)}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-violet-500/60 hover:bg-violet-500/10 disabled:opacity-50"
                  >
                    <Icon className="h-3.5 w-3.5 text-violet-500 dark:text-violet-400" />
                    <span>{tool.label}</span>
                  </button>
                );
              })}

              {SUGGESTION_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSend(chip.prompt, chip.tool)}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-violet-500/30 bg-violet-500/10 px-3.5 text-xs font-semibold text-violet-700 transition-colors hover:border-violet-400 hover:bg-violet-500/18 disabled:opacity-50 dark:text-violet-300"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>

            {/* Slide Deck Focus Selector */}
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="ai-focus-deck" className="sr-only">
                Focus slide deck
              </label>
              <select
                id="ai-focus-deck"
                value={selectedFileId}
                onChange={(e) => {
                  setSelectedFileId(e.target.value);
                  setPinnedSlidePage(null);
                }}
                className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-violet-500 sm:w-auto sm:max-w-[240px]"
              >
                <option value="">All section slides &amp; notices</option>
                {files.map((f) => (
                  <option key={f.file_id} value={f.file_id}>
                    {f.is_official ? '[Official] ' : ''}
                    {f.title}
                  </option>
                ))}
              </select>

              {selectedFileObj && pinnedSlidePage !== null && (
                <button
                  type="button"
                  onClick={() => setPinnedSlidePage(null)}
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-violet-500/45 bg-violet-500/12 px-3 font-mono text-xs font-semibold text-violet-600 dark:text-violet-300"
                  title="Remove pinned slide number"
                >
                  <span>Slide {pinnedSlidePage}</span>
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        }
      />

      {/* Main Glass Chat Stage */}
      <section className="glass-panel relative flex min-h-[540px] flex-col overflow-hidden rounded-3xl">
        <CornerTicks color="rgba(139, 92, 246, 0.3)" />

        {/* Scrollable Message Transcript */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          <AnimatePresence initial={false}>
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <motion.div
                  key={msg.id}
                  initial={capabilities.prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: capabilities.prefersReducedMotion ? 0 : 0.24,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className={`flex items-start gap-2.5 sm:gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {/* AI Sparkle Avatar Badge */}
                  {!isUser && (
                    <div
                      aria-hidden="true"
                      className="mt-6 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-violet-400/40 bg-gradient-to-br from-violet-500/25 via-indigo-500/20 to-cyan-500/20 text-violet-500 shadow-[0_0_16px_-4px_rgba(139,92,246,0.6)] dark:text-violet-300"
                    >
                      <Sparkles className="h-4 w-4" />
                    </div>
                  )}

                  <div className={`min-w-0 flex-1 ${isUser ? 'max-w-xl' : 'max-w-3xl'}`}>
                    {/* Author & Metadata Line */}
                    <div
                      className={`mb-1.5 flex items-center gap-2 text-[11px] text-[var(--text-muted)] ${
                        isUser ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <span className="font-semibold text-[var(--text-secondary)]">
                        {isUser ? member.full_name : `${classroom.course_code} AI Tutor`}
                      </span>
                      {!isUser && msg.hintMode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                            Socratic Hint Mode
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {/* Glass Message Bubble */}
                    <div
                      className={`rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                        isUser
                          ? 'primary-gradient-btn ml-auto shadow-[0_10px_28px_-12px_rgba(139,92,246,0.55)]'
                          : 'border border-violet-500/20 bg-[var(--bg-surface)]/85 text-[var(--text-primary)] shadow-sm backdrop-blur-md'
                      }`}
                    >
                      {msg.content.split('\n').map((line, i) =>
                        line.trim() ? (
                          <p key={i} className={i > 0 ? 'mt-2' : ''}>
                            {line}
                          </p>
                        ) : null,
                      )}
                    </div>

                    {/* Structured Function-Calling Cards */}
                    {!isUser && msg.cards && msg.cards.length > 0 && (
                      <ChatToolCards
                        cards={msg.cards}
                        classId={classroom.class_id}
                        courseCode={classroom.course_code}
                        files={files}
                        isPreviewUser={user?.isPreviewUser}
                        prefersReducedMotion={capabilities.prefersReducedMotion}
                        onOpenFileAtPage={onOpenFileAtPage}
                        onVotePoll={votePoll}
                      />
                    )}

                    {/* Clickable RAG Slide Citations */}
                    {!isUser && msg.citations && msg.citations.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                        <span className="font-semibold text-[var(--text-muted)]">
                          Slide references:
                        </span>
                        {msg.citations.slice(0, 4).map((c) => (
                          <button
                            key={c.chunkId}
                            type="button"
                            onClick={() => {
                              if (c.sourceType === 'file' && c.sourceId) {
                                onOpenFileAtPage(c.sourceId, c.pageNumber ?? 1);
                              }
                            }}
                            className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-violet-600 hover:underline dark:text-violet-400"
                          >
                            <BookOpen className="h-3 w-3" />
                            <span>
                              {c.title}
                              {c.pageNumber ? ` · Slide ${c.pageNumber}` : ''}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {!isUser && msg.fallbackNotice && (
                      <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                        {msg.fallbackNotice}
                      </p>
                    )}
                  </div>

                  {/* User Avatar */}
                  {isUser && (
                    <div className="mt-6 shrink-0">
                      <UserAvatarArt name={member.full_name} role={member.role} size="xs" />
                    </div>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>

          {/* Animated Typing / Retrieval State with Bandi Thinking */}
          {sending && (
            <motion.div
              initial={capabilities.prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center justify-start gap-2.5"
            >
              <BandiMascot pose="thinking" size="xs" className="shrink-0" />
              <div className="inline-flex items-center gap-2.5 rounded-2xl border border-violet-500/30 bg-[var(--bg-surface)]/85 px-4 py-3 text-xs font-medium text-[var(--text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin text-violet-500" />
                <span>
                  Searching {classroom.course_code} slides &amp; preparing{' '}
                  {classroom.ai_hint_mode ? 'Socratic guidance…' : 'response…'}
                </span>
              </div>
            </motion.div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Glass Message Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 p-3.5 sm:p-4"
        >
          <div className="flex items-end gap-2.5">
            <div className="relative flex-1">
              <textarea
                ref={inputRef}
                rows={1}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  classroom.ai_hint_mode
                    ? `Ask ${classroom.course_code} AI for a Socratic hint, practice MCQs, viva prep, or slides…`
                    : `Ask about ${classroom.course_code} slides, request a PDF, take MCQs, vote in polls, or check reminders…`
                }
                aria-label="Message classroom AI assistant"
                className="max-h-36 min-h-[46px] w-full resize-none rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={sending || !inputValue.trim()}
              aria-label="Send message"
              className="primary-gradient-btn inline-flex h-[46px] min-w-[46px] shrink-0 items-center justify-center gap-2 rounded-2xl px-4 text-xs font-semibold disabled:opacity-45 sm:px-5"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <GraduationCap className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
              <span>
                Strict section boundary: queries only read <span className="font-mono">{classroom.course_code}</span> chunks via PostgreSQL RLS
              </span>
            </span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <Sparkles className="h-3 w-3 text-indigo-500" />
              <span>Press Enter to send</span>
            </span>
          </div>
        </form>
      </section>
    </div>
  );
}
