import type React from 'react';
import {
  Bell,
  CalendarDays,
  ClipboardList,
  FileText,
  FlaskConical,
  LayoutDashboard,
  Settings,
  Sparkles,
  Video,
} from 'lucide-react';
import type { WorkspaceRoute } from '../../types/academic';

export interface RouteMeta {
  id: WorkspaceRoute;
  label: string;
  slug: string;
  address: string;
  bootLine: string;
  isBigFeature: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

export const WORKSPACE_ROUTE_META: Record<WorkspaceRoute, RouteMeta> = {
  dashboard: {
    id: 'dashboard',
    label: 'Dashboard',
    slug: 'dashboard',
    address: 'academichub / dashboard',
    bootLine: '// opening classroom-dashboard...',
    isBigFeature: false,
    icon: LayoutDashboard,
  },
  live_class: {
    id: 'live_class',
    label: 'Live Class',
    slug: 'live-class',
    address: 'academichub / live-class',
    bootLine: '// opening live-class studio...',
    isBigFeature: true,
    icon: Video,
  },
  coursework: {
    id: 'coursework',
    label: 'Coursework & Ops',
    slug: 'coursework',
    address: 'academichub / coursework',
    bootLine: '// opening coursework-ops...',
    isBigFeature: false,
    icon: ClipboardList,
  },
  notices: {
    id: 'notices',
    label: 'Notices',
    slug: 'notices',
    address: 'academichub / notices',
    bootLine: '// opening notice-board...',
    isBigFeature: false,
    icon: Bell,
  },
  files: {
    id: 'files',
    label: 'Files & Slides',
    slug: 'files',
    address: 'academichub / files',
    bootLine: '// opening files-and-slides...',
    isBigFeature: false,
    icon: FileText,
  },
  ai_tutor: {
    id: 'ai_tutor',
    label: 'AI Assistant',
    slug: 'ai-assistant',
    address: 'academichub / ai-assistant',
    bootLine: '// opening ai-assistant...',
    isBigFeature: true,
    icon: Sparkles,
  },
  routine: {
    id: 'routine',
    label: 'Routine',
    slug: 'routine',
    address: 'academichub / routine',
    bootLine: '// opening weekly-routine...',
    isBigFeature: false,
    icon: CalendarDays,
  },
  simulation_lab: {
    id: 'simulation_lab',
    label: 'Simulation Lab',
    slug: 'simulation',
    address: 'academichub / simulation',
    bootLine: '// opening simulation-lab...',
    isBigFeature: true,
    icon: FlaskConical,
  },
  settings: {
    id: 'settings',
    label: 'Settings',
    slug: 'settings',
    address: 'academichub / settings',
    bootLine: '// opening settings...',
    isBigFeature: false,
    icon: Settings,
  },
};

const HASH_ALIAS_MAP: Record<string, WorkspaceRoute> = {
  dashboard: 'dashboard',
  home: 'dashboard',
  'live-class': 'live_class',
  live_class: 'live_class',
  live: 'live_class',
  coursework: 'coursework',
  ops: 'coursework',
  notices: 'notices',
  files: 'files',
  slides: 'files',
  'ai-assistant': 'ai_tutor',
  ai_tutor: 'ai_tutor',
  ai: 'ai_tutor',
  tutor: 'ai_tutor',
  routine: 'routine',
  simulation: 'simulation_lab',
  'simulation-lab': 'simulation_lab',
  simulation_lab: 'simulation_lab',
  heatmap: 'simulation_lab',
  settings: 'settings',
};

export function parseRouteFromHash(rawHash?: string): WorkspaceRoute | null {
  if (typeof window === 'undefined' && rawHash === undefined) return null;
  const hash = (rawHash ?? window.location.hash ?? '').trim();
  if (!hash || hash === '#' || hash === '#/') return null;
  const normalized = hash
    .replace(/^#\/?/, '')
    .split(/[?#]/)[0]
    .trim()
    .toLowerCase();
  return HASH_ALIAS_MAP[normalized] ?? null;
}

export function routeToHash(route: WorkspaceRoute): string {
  return `#${WORKSPACE_ROUTE_META[route].slug}`;
}
