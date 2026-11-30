import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileText,
  HelpCircle,
  Lightbulb,
  Loader2,
  Mail,
  MessageSquareQuote,
  ShieldCheck,
  Vote,
  XCircle,
} from 'lucide-react';
import type {
  BringFileCardData,
  ChatToolCard,
  ClassroomFile,
  McqQuizCardData,
  PollCardData,
  RemindersCardData,
  VivaQuestionsCardData,
} from '../../types/academic';
import {
  emailFileCardAction,
  emailReminderCardAction,
  getFilePdfSourceAction,
} from '../../services/classroomService';
import { useToast } from '../../context/ToastContext';
import { PdfThumbnail } from '../files/PdfThumbnail';

interface ChatToolCardsProps {
  cards: ChatToolCard[];
  classId: string;
  courseCode: string;
  files: ClassroomFile[];
  isPreviewUser?: boolean;
  prefersReducedMotion: boolean;
  onOpenFileAtPage: (fileId: string, pageNumber: number) => void;
  onVotePoll: (pollId: string, optionIndex: number) => Promise<void>;
}

export function ChatToolCards({
  cards,
  classId,
  courseCode,
  files,
  isPreviewUser,
  prefersReducedMotion,
  onOpenFileAtPage,
  onVotePoll,
}: ChatToolCardsProps) {
  if (!cards.length) return null;

  return (
    <div className="mt-3 space-y-3">
      {cards.map((card, index) => (
        <motion.div
          key={`${card.type}-${index}-${card.type === 'bring_file' ? card.fileId : card.type === 'poll' ? card.pollId : index}`}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.28,
            delay: prefersReducedMotion ? 0 : index * 0.06,
            ease: [0.16, 1, 0.3, 1],
          }}
        >
          {card.type === 'bring_file' && (
            <BringFileCard
              card={card}
              classId={classId}
              courseCode={courseCode}
              files={files}
              isPreviewUser={isPreviewUser}
              onOpenFileAtPage={onOpenFileAtPage}
            />
          )}
          {card.type === 'mcq_quiz' && (
            <McqQuizCard card={card} onOpenFileAtPage={onOpenFileAtPage} />
          )}
          {card.type === 'viva_questions' && (
            <VivaQuestionsCard card={card} onOpenFileAtPage={onOpenFileAtPage} />
          )}
          {card.type === 'poll' && (
            <PollVotingCard
              card={card}
              prefersReducedMotion={prefersReducedMotion}
              onVotePoll={onVotePoll}
            />
          )}
          {card.type === 'reminders' && (
            <RemindersCard
              card={card}
              classId={classId}
              isPreviewUser={isPreviewUser}
            />
          )}
        </motion.div>
      ))}
    </div>
  );
}

// ============================================================================
// 1. "Bring Me the File" Card (Download, Summary, Open Slide, Send to Gmail)
// ============================================================================
function BringFileCard({
  card,
  classId,
  courseCode,
  files,
  isPreviewUser,
  onOpenFileAtPage,
}: {
  card: BringFileCardData;
  classId: string;
  courseCode: string;
  files: ClassroomFile[];
  isPreviewUser?: boolean;
  onOpenFileAtPage: (fileId: string, pageNumber: number) => void;
}) {
  const { showToast } = useToast();
  const [summaryExpanded, setSummaryExpanded] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailSent, setEmailSent] = useState(false);

  const safeFilename = `${card.title.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'slides'}.pdf`;

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      let url = card.signedDownloadUrl;
      let objectUrlToRevoke: string | null = null;

      if (!url) {
        const matchedFile = files.find((f) => f.file_id === card.fileId);
        if (!matchedFile) {
          throw new Error('Slide deck record not found in this section.');
        }
        const source = await getFilePdfSourceAction({
          file: matchedFile,
          courseCode,
          isPreviewUser,
        });
        if (source.signedUrl) {
          url = source.signedUrl;
        } else if (source.bytes) {
          const blob = new Blob([new Uint8Array(source.bytes)], { type: 'application/pdf' });
          objectUrlToRevoke = URL.createObjectURL(blob);
          url = objectUrlToRevoke;
        }
      }

      if (!url) {
        throw new Error('Could not prepare download link for this PDF.');
      }

      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = safeFilename;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      if (objectUrlToRevoke) {
        window.setTimeout(() => URL.revokeObjectURL(objectUrlToRevoke!), 3000);
      }

      showToast({ variant: 'success', title: `Downloading ${card.title}` });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Download failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleSendToGmail = async () => {
    if (sendingEmail) return;
    setSendingEmail(true);
    try {
      const res = await emailFileCardAction({
        classId,
        fileId: card.fileId,
        isPreviewUser,
      });
      setEmailSent(true);
      showToast({
        variant: 'success',
        title: res.status === 'captured' ? 'Captured in Outbox' : 'Sent to Gmail',
        description: res.message,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Email delivery unavailable',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSendingEmail(false);
    }
  };

  const matchedFile = files.find((f) => f.file_id === card.fileId) ?? null;

  return (
    <div className="glass-panel rounded-2xl border border-cyan-500/20 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {matchedFile && (
            <PdfThumbnail
              file={matchedFile}
              courseCode={courseCode}
              isPreviewUser={isPreviewUser}
              compact
              className="hidden h-20 w-28 shrink-0 sm:block"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-bold text-cyan-600 dark:text-cyan-400">
                {card.isOfficial ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Official Lecture</span>
                  </>
                ) : (
                  <>
                    <FileText className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                    <span className="text-indigo-600 dark:text-indigo-400">Student Shared</span>
                  </>
                )}
              </span>
              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
              <span className="font-mono text-[var(--text-muted)]">
                Best match: Slide {card.recommendedPage}
              </span>
              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
              <span className="font-mono text-[var(--text-muted)]">
                {new Date(card.createdAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            </div>
            <h3 className="mt-1 text-sm font-bold text-[var(--text-primary)] sm:text-base">
              {card.title}
            </h3>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSummaryExpanded((prev) => !prev)}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <span>Summary</span>
          {summaryExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {summaryExpanded && (
        <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
          {card.summaryBullets.length > 0 ? (
            <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {card.summaryBullets.slice(0, 5).map((bullet, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              5-bullet summary not generated yet. Open the slide deck or re-index from Files &amp; Slides.
            </p>
          )}
        </div>
      )}

      {/* Primary Action Strip */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3.5">
        <button
          type="button"
          onClick={() => onOpenFileAtPage(card.fileId, card.recommendedPage)}
          className="primary-gradient-btn inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold"
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Open Slide {card.recommendedPage}</span>
        </button>

        {card.signedDownloadUrl ? (
          <a
            href={card.signedDownloadUrl}
            download={safeFilename}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-indigo-500/60"
          >
            <Download className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
            <span>Download</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={downloading}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-indigo-500/60 disabled:opacity-50"
          >
            {downloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
            ) : (
              <Download className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
            )}
            <span>Download</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleSendToGmail()}
          disabled={sendingEmail}
          className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-indigo-500/60 disabled:opacity-50"
        >
          {sendingEmail ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
          ) : emailSent ? (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <Mail className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          )}
          <span>{emailSent ? 'Sent to Gmail' : 'Send to Gmail'}</span>
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// 2. Interactive Practice MCQ Quiz Card
// ============================================================================
function McqQuizCard({
  card,
  onOpenFileAtPage,
}: {
  card: McqQuizCardData;
  onOpenFileAtPage: (fileId: string, pageNumber: number) => void;
}) {
  const [selectedByQ, setSelectedByQ] = useState<Record<string, number>>({});
  const [hintOpenByQ, setHintOpenByQ] = useState<Record<string, boolean>>({});

  const answeredCount = Object.keys(selectedByQ).length;
  const correctCount = card.questions.reduce((acc, q) => {
    return selectedByQ[q.id] === q.correctIndex ? acc + 1 : acc;
  }, 0);

  return (
    <div className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
            Practice MCQs{card.hintMode ? ' · Socratic Hint Mode' : ''}
          </p>
          <h3 className="mt-0.5 text-sm font-bold text-[var(--text-primary)] sm:text-base">
            {card.topic}
          </h3>
        </div>
        <div className="font-mono text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
          Score: {correctCount}/{card.questions.length}
          {answeredCount > 0 ? ` (${Math.round((correctCount / card.questions.length) * 100)}%)` : ''}
        </div>
      </div>

      <div className="mt-4 divide-y divide-[var(--border-subtle)]">
        {card.questions.map((q, qIdx) => {
          const picked = selectedByQ[q.id];
          const isAnswered = typeof picked === 'number';
          const isCorrect = isAnswered && picked === q.correctIndex;
          const showHint = Boolean(hintOpenByQ[q.id]) || (card.hintMode && isAnswered && !isCorrect);

          return (
            <div key={q.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm font-semibold leading-snug text-[var(--text-primary)]">
                  <span className="mr-1.5 font-mono text-xs text-indigo-500 dark:text-indigo-400">
                    Q{qIdx + 1}.
                  </span>
                  {q.question}
                </p>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {q.options.map((opt, optIdx) => {
                  const isPicked = picked === optIdx;
                  const revealCorrect = !card.hintMode && isAnswered && optIdx === q.correctIndex;
                  const confirmedCorrect = isPicked && optIdx === q.correctIndex;
                  const confirmedWrong = isPicked && optIdx !== q.correctIndex;

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() => {
                        setSelectedByQ((prev) => ({ ...prev, [q.id]: optIdx }));
                        if (card.hintMode && optIdx !== q.correctIndex) {
                          setHintOpenByQ((prev) => ({ ...prev, [q.id]: true }));
                        }
                      }}
                      className={`flex min-h-[42px] items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition-colors ${
                        confirmedCorrect || revealCorrect
                          ? 'border-emerald-500/60 bg-emerald-500/12 text-[var(--text-primary)]'
                          : confirmedWrong
                            ? 'border-red-500/60 bg-red-500/12 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 text-[var(--text-secondary)] hover:border-indigo-500/50 hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="mt-0.5 font-mono text-[11px] font-bold text-[var(--text-muted)]">
                        {String.fromCharCode(65 + optIdx)}.
                      </span>
                      <span className="flex-1 leading-relaxed">{opt}</span>
                      {(confirmedCorrect || revealCorrect) && (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      )}
                      {confirmedWrong && (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Controls & Feedback Footer */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setHintOpenByQ((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                    }
                    className="inline-flex items-center gap-1 font-semibold text-amber-600 hover:underline dark:text-amber-400"
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>{showHint ? 'Hide Hint' : 'Socratic Hint'}</span>
                  </button>

                  {q.fileId ? (
                    <button
                      type="button"
                      onClick={() => onOpenFileAtPage(q.fileId!, q.pageNumber)}
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-indigo-500 hover:underline dark:text-indigo-400"
                    >
                      <BookOpen className="h-3 w-3" />
                      <span>
                        {q.fileTitle} · Slide {q.pageNumber}
                      </span>
                    </button>
                  ) : (
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {q.fileTitle} · Slide {q.pageNumber}
                    </span>
                  )}
                </div>

                {isAnswered && (
                  <span
                    className={`font-semibold ${
                      isCorrect
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {isCorrect
                      ? 'Correct'
                      : card.hintMode
                        ? 'Not quite — check the Socratic hint & retry'
                        : 'Incorrect'}
                  </span>
                )}
              </div>

              {showHint && (
                <p className="mt-2 rounded-xl border border-amber-500/25 bg-amber-500/8 px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  <span className="font-bold text-amber-600 dark:text-amber-400">Hint: </span>
                  {q.hint}
                </p>
              )}

              {isAnswered && (!card.hintMode || isCorrect) && (
                <p className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  <span className="font-bold text-[var(--text-primary)]">Slide Reasoning: </span>
                  {q.explanation}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 3. Viva / Oral Defense Questions Card
// ============================================================================
function VivaQuestionsCard({
  card,
  onOpenFileAtPage,
}: {
  card: VivaQuestionsCardData;
  onOpenFileAtPage: (fileId: string, pageNumber: number) => void;
}) {
  const [openHint, setOpenHint] = useState<Record<string, boolean>>({});
  const [openRubric, setOpenRubric] = useState<Record<string, boolean>>({});

  return (
    <div className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-600 dark:text-violet-400">
            <MessageSquareQuote className="h-3.5 w-3.5" />
            <span>Viva / Oral Exam Prep{card.hintMode ? ' · Socratic Mode' : ''}</span>
          </p>
          <h3 className="mt-0.5 text-sm font-bold text-[var(--text-primary)] sm:text-base">
            {card.topic}
          </h3>
        </div>
        <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
          {card.items.length} prompts
        </span>
      </div>

      <div className="mt-4 divide-y divide-[var(--border-subtle)]">
        {card.items.map((item, idx) => {
          const hintShown = Boolean(openHint[item.id]);
          const rubricShown = Boolean(openRubric[item.id]);
          const diffTone =
            item.difficulty === 'Deep Dive'
              ? 'text-red-600 dark:text-red-400'
              : item.difficulty === 'Conceptual'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400';

          return (
            <div key={item.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-bold text-violet-500 dark:text-violet-400">
                  0{idx + 1}.
                </span>
                <span className={`font-semibold ${diffTone}`}>{item.difficulty}</span>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                {item.fileId ? (
                  <button
                    type="button"
                    onClick={() => onOpenFileAtPage(item.fileId!, item.pageNumber)}
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-indigo-500 hover:underline dark:text-indigo-400"
                  >
                    <BookOpen className="h-3 w-3" />
                    <span>
                      {item.fileTitle} · Slide {item.pageNumber}
                    </span>
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    {item.fileTitle} · Slide {item.pageNumber}
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-sm font-semibold leading-snug text-[var(--text-primary)]">
                {item.prompt}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setOpenHint((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                  }
                  className="inline-flex items-center gap-1 font-semibold text-amber-600 hover:underline dark:text-amber-400"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>{hintShown ? 'Hide Socratic Hint' : 'Show Socratic Hint'}</span>
                </button>

                {!card.hintMode && (
                  <button
                    type="button"
                    onClick={() =>
                      setOpenRubric((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                    }
                    className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>{rubricShown ? 'Hide Key Points' : 'Key Defense Points'}</span>
                  </button>
                )}
              </div>

              {hintShown && (
                <p className="mt-2 rounded-xl border border-amber-500/25 bg-amber-500/8 px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  <span className="font-bold text-amber-600 dark:text-amber-400">Socratic Cue: </span>
                  {item.socraticHint}
                </p>
              )}

              {!card.hintMode && rubricShown && item.rubricPoints.length > 0 && (
                <ul className="mt-2 space-y-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2.5 text-xs text-[var(--text-secondary)]">
                  {item.rubricPoints.map((pt, pIdx) => (
                    <li key={pIdx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-500" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 4. Interactive Classroom Poll Voting Card
// ============================================================================
function PollVotingCard({
  card,
  prefersReducedMotion,
  onVotePoll,
}: {
  card: PollCardData;
  prefersReducedMotion: boolean;
  onVotePoll: (pollId: string, optionIndex: number) => Promise<void>;
}) {
  const { showToast } = useToast();
  const [myVote, setMyVote] = useState<number | null>(card.mySelectedOption);
  const [counts, setCounts] = useState<number[]>(card.voteCounts);
  const [totalVotes, setTotalVotes] = useState<number>(card.totalVotes);
  const [votingIdx, setVotingIdx] = useState<number | null>(null);

  const handleVote = async (optionIdx: number) => {
    if (card.isClosed || votingIdx !== null) return;
    const prevVote = myVote;
    const prevCounts = [...counts];
    const prevTotal = totalVotes;

    // Optimistic vote update
    const nextCounts = [...counts];
    let nextTotal = totalVotes;
    if (prevVote !== null && prevVote >= 0 && prevVote < nextCounts.length) {
      nextCounts[prevVote] = Math.max(0, nextCounts[prevVote] - 1);
    } else {
      nextTotal += 1;
    }
    nextCounts[optionIdx] = (nextCounts[optionIdx] ?? 0) + 1;

    setMyVote(optionIdx);
    setCounts(nextCounts);
    setTotalVotes(nextTotal);
    setVotingIdx(optionIdx);

    try {
      await onVotePoll(card.pollId, optionIdx);
      showToast({
        variant: 'success',
        title: prevVote === null ? 'Vote recorded' : 'Vote updated',
      });
    } catch (err) {
      setMyVote(prevVote);
      setCounts(prevCounts);
      setTotalVotes(prevTotal);
      showToast({
        variant: 'error',
        title: 'Could not save vote',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setVotingIdx(null);
    }
  };

  return (
    <div className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 font-bold text-cyan-600 dark:text-cyan-400">
            <Vote className="h-3.5 w-3.5" />
            <span>Section Poll</span>
          </span>
          <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
          <span className="text-[var(--text-muted)]">
            {card.isAnonymous ? 'Anonymous' : 'Named'}
          </span>
          <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
          <span className="font-mono text-[var(--text-muted)]">
            {card.isClosed
              ? 'Closed'
              : `Closes ${new Date(card.closesAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                })}`}
          </span>
        </div>
        <span className="font-mono text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
          {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
        </span>
      </div>

      <h3 className="mt-1.5 text-sm font-bold text-[var(--text-primary)] sm:text-base">
        {card.question}
      </h3>

      <div className="mt-3 space-y-2">
        {card.options.map((opt, idx) => {
          const count = counts[idx] ?? 0;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const selected = myVote === idx;

          return (
            <button
              key={idx}
              type="button"
              disabled={card.isClosed || votingIdx !== null}
              onClick={() => void handleVote(idx)}
              className={`relative w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:cursor-default ${
                selected
                  ? 'border-indigo-500/70 bg-indigo-500/10'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 hover:border-indigo-500/45'
              }`}
            >
              {/* Animated Vote Share Fill (compositor scaleX) */}
              <motion.div
                initial={false}
                animate={{ scaleX: pct / 100 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.35,
                  ease: [0.16, 1, 0.3, 1],
                }}
                style={{ transformOrigin: 'left center' }}
                className={`pointer-events-none absolute inset-0 ${
                  selected ? 'bg-indigo-500/16' : 'bg-cyan-500/10'
                }`}
              />

              <div className="relative z-10 flex items-center justify-between gap-3 text-xs">
                <span className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                  {votingIdx === idx ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                  ) : selected ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                  ) : (
                    <span className="h-3.5 w-3.5 rounded-full border border-[var(--border-strong)]" />
                  )}
                  <span>{opt}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] font-bold text-[var(--text-secondary)] tabular-nums">
                  {pct}% ({count})
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 5. Classroom Reminders Card (Assignments, Routine, Polls, Notices + Gmail)
// ============================================================================
function RemindersCard({
  card,
  classId,
  isPreviewUser,
}: {
  card: RemindersCardData;
  classId: string;
  isPreviewUser?: boolean;
}) {
  const { showToast } = useToast();
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});

  const handleEmailReminder = async (item: RemindersCardData['items'][number]) => {
    if (sendingId) return;
    setSendingId(item.id);
    try {
      const res = await emailReminderCardAction({
        classId,
        title: item.title,
        dueLabel: item.dueLabel,
        details: item.details,
        isPreviewUser,
      });
      setSentIds((prev) => ({ ...prev, [item.id]: true }));
      showToast({
        variant: 'success',
        title: res.status === 'captured' ? 'Reminder captured in outbox' : 'Reminder sent to Gmail',
        description: res.message,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not email reminder',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSendingId(null);
    }
  };

  const categoryMeta = (cat: RemindersCardData['items'][number]['category']) => {
    switch (cat) {
      case 'assignment':
        return { label: 'Assignment', icon: Clock, cls: 'text-amber-600 dark:text-amber-400' };
      case 'poll':
        return { label: 'Poll Closing', icon: Vote, cls: 'text-cyan-600 dark:text-cyan-400' };
      case 'notice':
        return { label: 'Urgent Notice', icon: Bell, cls: 'text-red-600 dark:text-red-400' };
      default:
        return { label: 'Routine', icon: CalendarDays, cls: 'text-indigo-600 dark:text-indigo-400' };
    }
  };

  return (
    <div className="glass-panel rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
            {card.courseCode} · Upcoming Schedule &amp; Deadlines
          </p>
          <h3 className="mt-0.5 text-sm font-bold text-[var(--text-primary)] sm:text-base">
            Section Reminders
          </h3>
        </div>
        <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
          {card.items.length} items
        </span>
      </div>

      {card.items.length === 0 ? (
        <p className="py-5 text-center text-xs text-[var(--text-muted)]">
          No upcoming deadlines or scheduled slots found in this section right now.
        </p>
      ) : (
        <div className="mt-3 divide-y divide-[var(--border-subtle)]">
          {card.items.map((item) => {
            const meta = categoryMeta(item.category);
            const Icon = meta.icon;
            const sent = Boolean(sentIds[item.id]);
            const sending = sendingId === item.id;

            return (
              <div
                key={item.id}
                className="flex flex-col gap-2.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`inline-flex items-center gap-1 font-bold ${meta.cls}`}>
                      <Icon className="h-3.5 w-3.5" />
                      <span>{meta.label}</span>
                    </span>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                    <span className="font-mono font-semibold text-[var(--text-secondary)]">
                      {item.dueLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{item.details}</p>
                </div>

                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleEmailReminder(item)}
                  className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-indigo-500/60 disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                  ) : sent ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Mail className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                  )}
                  <span>{sent ? 'Emailed' : 'Send to Gmail'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
