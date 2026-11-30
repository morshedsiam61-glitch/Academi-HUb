import type {
  Classroom,
  ClassroomAssignment,
  ClassroomPoll,
  DayOfWeek,
  LiveSession,
  RoutineSlot,
} from '../types/academic';

const DAY_META: Record<DayOfWeek, { byDay: string; jsDay: number }> = {
  Sunday: { byDay: 'SU', jsDay: 0 },
  Monday: { byDay: 'MO', jsDay: 1 },
  Tuesday: { byDay: 'TU', jsDay: 2 },
  Wednesday: { byDay: 'WE', jsDay: 3 },
  Thursday: { byDay: 'TH', jsDay: 4 },
  Friday: { byDay: 'FR', jsDay: 5 },
  Saturday: { byDay: 'SA', jsDay: 6 },
};

function escapeIcsText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatUtcIcs(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function nextWeekdayOccurrence(targetJsDay: number, hhmm: string): Date {
  const now = new Date();
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr) || 9;
  const m = Number(mStr) || 0;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
  const diff = (targetJsDay - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + diff);
  return d;
}

export interface IcsEventPreview {
  id: string;
  kind: 'routine' | 'assignment' | 'poll' | 'live';
  summary: string;
  whenLabel: string;
  location?: string;
}

export function buildClassroomIcs(params: {
  classroom: Classroom;
  routines: RoutineSlot[];
  assignments: ClassroomAssignment[];
  polls: ClassroomPoll[];
  liveSessions: LiveSession[];
}): { icsText: string; events: IcsEventPreview[] } {
  const { classroom, routines, assignments, polls, liveSessions } = params;
  const dtStamp = formatUtcIcs(new Date());
  const events: IcsEventPreview[] = [];

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Multi-Classroom Academic Hub//Calendar Feed 1.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`${classroom.course_code} — ${classroom.section_name}`)}`,
  ];

  for (const slot of routines.filter((r) => r.status === 'published')) {
    const meta = DAY_META[slot.day_of_week] ?? DAY_META.Monday;
    const startDt = nextWeekdayOccurrence(meta.jsDay, slot.start_time);
    const endDt = slot.end_time
      ? nextWeekdayOccurrence(meta.jsDay, slot.end_time)
      : new Date(startDt.getTime() + 60 * 60 * 1000);
    if (endDt <= startDt) endDt.setTime(startDt.getTime() + 60 * 60 * 1000);

    const summary = `[${classroom.course_code}] ${slot.topic_label}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:routine-${slot.routine_id}@academichub.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatUtcIcs(startDt)}`,
      `DTEND:${formatUtcIcs(endDt)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${meta.byDay};COUNT=16`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `LOCATION:${escapeIcsText(`Room ${slot.room_no}`)}`,
      `DESCRIPTION:${escapeIcsText(`${classroom.course_code} (${classroom.section_name}) weekly class slot.`)}`,
      'END:VEVENT',
    );
    events.push({
      id: `routine-${slot.routine_id}`,
      kind: 'routine',
      summary,
      whenLabel: `Every ${slot.day_of_week} · ${slot.start_time}${slot.end_time ? `–${slot.end_time}` : ''}`,
      location: `Room ${slot.room_no}`,
    });
  }

  for (const assign of assignments) {
    const due = new Date(assign.due_at);
    const start = new Date(due.getTime() - 30 * 60 * 1000);
    const summary = `[Due] ${classroom.course_code}: ${assign.title}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:assign-${assign.assign_id}@academichub.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatUtcIcs(start)}`,
      `DTEND:${formatUtcIcs(due)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(`Assignment deadline for ${classroom.course_code} (${classroom.section_name}).`)}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT24H',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`24 hours left: ${assign.title}`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'TRIGGER:-PT2H',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`2 hours left: ${assign.title}`)}`,
      'END:VALARM',
      'END:VEVENT',
    );
    events.push({
      id: `assign-${assign.assign_id}`,
      kind: 'assignment',
      summary,
      whenLabel: due.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    });
  }

  for (const poll of polls) {
    const closes = new Date(poll.closes_at);
    const start = new Date(closes.getTime() - 15 * 60 * 1000);
    const summary = `[Poll Closes] ${classroom.course_code}: ${poll.question}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:poll-${poll.poll_id}@academichub.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatUtcIcs(start)}`,
      `DTEND:${formatUtcIcs(closes)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      'END:VEVENT',
    );
    events.push({
      id: `poll-${poll.poll_id}`,
      kind: 'poll',
      summary,
      whenLabel: closes.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    });
  }

  for (const session of liveSessions.slice(0, 6)) {
    const start = new Date(session.started_at);
    const end = session.ended_at ? new Date(session.ended_at) : new Date(start.getTime() + 60 * 60 * 1000);
    const summary = `[Live Class] ${classroom.course_code} (${session.room_slug})`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:live-${session.session_id}@academichub.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatUtcIcs(start)}`,
      `DTEND:${formatUtcIcs(end)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return {
    icsText: `${lines.join('\r\n')}\r\n`,
    events,
  };
}

export function downloadClassroomIcs(courseCode: string, icsText: string): void {
  const safeName = `${courseCode.replace(/[^a-zA-Z0-9_-]/g, '-')}-schedule.ics`;
  const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
