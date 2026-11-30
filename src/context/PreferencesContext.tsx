import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeMode = 'dark' | 'light';

interface DeviceCapabilities {
  webglSupported: boolean;
  isSoftwareGl: boolean;
  isLowEndDevice: boolean;
  isLowDataMode: boolean;
  prefersReducedMotion: boolean;
  isMobileViewport: boolean;
}

interface PreferencesContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  enable3DPreference: boolean;
  setEnable3DPreference: (enabled: boolean) => void;
  toggle3D: () => void;
  /** True only when user wants 3D AND WebGL is supported AND low-data mode is off */
  canRender3D: boolean;
  /** True when post-processing / high-cost shaders are safe */
  isHighEndDesktop: boolean;
  capabilities: DeviceCapabilities;
  isLowDataOverride: boolean;
  setLowDataOverride: (enabled: boolean) => void;
  reducedMotionOverride: boolean;
  setReducedMotionOverride: (enabled: boolean) => void;
  toggleReducedMotion: () => void;
  showBandi: boolean;
  setShowBandi: (enabled: boolean) => void;
  toggleBandi: () => void;
  playIntroPreference: boolean;
  setPlayIntroPreference: (enabled: boolean) => void;
  togglePlayIntro: () => void;
  uiSoundsEnabled: boolean;
  setUiSoundsEnabled: (enabled: boolean) => void;
  toggleUiSounds: () => void;
  introReplayNonce: number;
  triggerIntroReplay: () => void;
  windowAnimationsEnabled: boolean;
  setWindowAnimationsEnabled: (enabled: boolean) => void;
  toggleWindowAnimations: () => void;
}

const THEME_STORAGE_KEY = 'mah_theme_v2';
const EFFECTS_3D_STORAGE_KEY = 'mah_3d_effects_v1';
const LOW_DATA_STORAGE_KEY = 'mah_low_data_v1';
const REDUCED_MOTION_STORAGE_KEY = 'mah_reduced_motion_v1';
const SHOW_BANDI_STORAGE_KEY = 'mah_show_bandi_v1';
const PLAY_INTRO_STORAGE_KEY = 'mah_play_intro_v1';
const UI_SOUNDS_STORAGE_KEY = 'mah_ui_sounds_v1';
const WINDOW_ANIMATIONS_STORAGE_KEY = 'mah_window_animations_v1';

let cachedWebGLProbe: { webglSupported: boolean; isSoftwareGl: boolean } | null = null;

function probeWebGL(): { webglSupported: boolean; isSoftwareGl: boolean } {
  if (cachedWebGLProbe) return cachedWebGLProbe;
  if (typeof window === 'undefined') {
    return { webglSupported: false, isSoftwareGl: false };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      cachedWebGLProbe = { webglSupported: false, isSoftwareGl: false };
      return cachedWebGLProbe;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    cachedWebGLProbe = { webglSupported: true, isSoftwareGl };
    return cachedWebGLProbe;
  } catch {
    cachedWebGLProbe = { webglSupported: false, isSoftwareGl: false };
    return cachedWebGLProbe;
  }
}

function detectInitialCapabilities(): DeviceCapabilities {
  if (typeof window === 'undefined') {
    return {
      webglSupported: false,
      isSoftwareGl: false,
      isLowEndDevice: false,
      isLowDataMode: false,
      prefersReducedMotion: false,
      isMobileViewport: false,
    };
  }

  const { webglSupported, isSoftwareGl } = probeWebGL();
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 8;
  const isLowEndDevice = cores <= 2 || memory <= 2;
  const isLowDataMode =
    Boolean(nav.connection?.saveData) ||
    nav.connection?.effectiveType === '2g' ||
    nav.connection?.effectiveType === 'slow-2g';
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobileViewport = window.innerWidth < 768;

  return {
    webglSupported,
    isSoftwareGl,
    isLowEndDevice,
    isLowDataMode,
    prefersReducedMotion,
    isMobileViewport,
  };
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [capabilities, setCapabilities] = useState<DeviceCapabilities>(() =>
    detectInitialCapabilities(),
  );

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'light';
    try {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      return stored === 'light' || stored === 'dark' ? stored : 'light';
    } catch {
      return 'light';
    }
  });

  const [isLowDataOverride, setLowDataOverrideState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(LOW_DATA_STORAGE_KEY) === 'true';
  });

  const [reducedMotionOverride, setReducedMotionOverrideState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY) === 'true';
  });

  const [showBandi, setShowBandiState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const stored = window.localStorage.getItem(SHOW_BANDI_STORAGE_KEY);
    return stored === 'false' ? false : true;
  });

  const [playIntroPreference, setPlayIntroPreferenceState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem(PLAY_INTRO_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const [uiSoundsEnabled, setUiSoundsEnabledState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(UI_SOUNDS_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [introReplayNonce, setIntroReplayNonce] = useState(0);

  const [windowAnimationsEnabled, setWindowAnimationsEnabledState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem(WINDOW_ANIMATIONS_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const [enable3DPreference, setEnable3DPreferenceState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const stored = window.localStorage.getItem(EFFECTS_3D_STORAGE_KEY);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
    const initial = detectInitialCapabilities();
    return initial.webglSupported && !initial.isLowEndDevice && !initial.isLowDataMode;
  });

  // Apply Tailwind v4 `.dark` class and theme-color meta tag
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access restrictions
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#070B14' : '#F4F6FB');
    }
  }, [theme]);

  const effectiveReducedMotion = capabilities.prefersReducedMotion || reducedMotionOverride;

  // Mirror reduced-motion override onto html.reduced-motion for CSS animations & scroll-behavior
  useEffect(() => {
    const root = document.documentElement;
    if (effectiveReducedMotion) {
      root.classList.add('reduced-motion');
    } else {
      root.classList.remove('reduced-motion');
    }
  }, [effectiveReducedMotion]);

  // Listen for prefers-reduced-motion and viewport resize
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = (e: MediaQueryListEvent) => {
      setCapabilities((prev) => ({ ...prev, prefersReducedMotion: e.matches }));
    };
    const onResize = () => {
      setCapabilities((prev) => ({ ...prev, isMobileViewport: window.innerWidth < 768 }));
    };

    mq.addEventListener('change', onMotionChange);
    window.addEventListener('resize', onResize);
    return () => {
      mq.removeEventListener('change', onMotionChange);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const setTheme = (next: ThemeMode) => setThemeState(next);
  const toggleTheme = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const setEnable3DPreference = (enabled: boolean) => {
    setEnable3DPreferenceState(enabled);
    window.localStorage.setItem(EFFECTS_3D_STORAGE_KEY, String(enabled));
  };

  const toggle3D = () => setEnable3DPreference(!enable3DPreference);

  const setLowDataOverride = (enabled: boolean) => {
    setLowDataOverrideState(enabled);
    window.localStorage.setItem(LOW_DATA_STORAGE_KEY, String(enabled));
  };

  const setReducedMotionOverride = (enabled: boolean) => {
    setReducedMotionOverrideState(enabled);
    window.localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, String(enabled));
  };

  const toggleReducedMotion = () => setReducedMotionOverride(!reducedMotionOverride);

  const setShowBandi = (enabled: boolean) => {
    setShowBandiState(enabled);
    window.localStorage.setItem(SHOW_BANDI_STORAGE_KEY, String(enabled));
  };

  const toggleBandi = () => setShowBandi(!showBandi);

  const setPlayIntroPreference = (enabled: boolean) => {
    setPlayIntroPreferenceState(enabled);
    try {
      window.localStorage.setItem(PLAY_INTRO_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  };

  const togglePlayIntro = () => setPlayIntroPreference(!playIntroPreference);

  const setUiSoundsEnabled = (enabled: boolean) => {
    setUiSoundsEnabledState(enabled);
    try {
      window.localStorage.setItem(UI_SOUNDS_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleUiSounds = () => setUiSoundsEnabled(!uiSoundsEnabled);

  const triggerIntroReplay = () => {
    setIntroReplayNonce((n) => n + 1);
  };

  const setWindowAnimationsEnabled = (enabled: boolean) => {
    setWindowAnimationsEnabledState(enabled);
    try {
      window.localStorage.setItem(WINDOW_ANIMATIONS_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleWindowAnimations = () => setWindowAnimationsEnabled(!windowAnimationsEnabled);

  const effectiveLowData = capabilities.isLowDataMode || isLowDataOverride;

  const canRender3D =
    enable3DPreference && capabilities.webglSupported && !effectiveLowData;

  const isHighEndDesktop =
    canRender3D &&
    !capabilities.isMobileViewport &&
    !capabilities.isLowEndDevice &&
    !capabilities.isSoftwareGl &&
    !effectiveReducedMotion;

  const value = useMemo<PreferencesContextValue>(
    () => ({
      theme,
      toggleTheme,
      setTheme,
      enable3DPreference,
      setEnable3DPreference,
      toggle3D,
      canRender3D,
      isHighEndDesktop,
      capabilities: {
        ...capabilities,
        isLowDataMode: effectiveLowData,
        prefersReducedMotion: effectiveReducedMotion,
      },
      isLowDataOverride,
      setLowDataOverride,
      reducedMotionOverride,
      setReducedMotionOverride,
      toggleReducedMotion,
      showBandi,
      setShowBandi,
      toggleBandi,
      playIntroPreference,
      setPlayIntroPreference,
      togglePlayIntro,
      uiSoundsEnabled,
      setUiSoundsEnabled,
      toggleUiSounds,
      introReplayNonce,
      triggerIntroReplay,
      windowAnimationsEnabled,
      setWindowAnimationsEnabled,
      toggleWindowAnimations,
    }),
    [
      theme,
      enable3DPreference,
      canRender3D,
      isHighEndDesktop,
      capabilities,
      effectiveLowData,
      effectiveReducedMotion,
      isLowDataOverride,
      reducedMotionOverride,
      showBandi,
      playIntroPreference,
      uiSoundsEnabled,
      introReplayNonce,
      windowAnimationsEnabled,
    ],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider');
  }
  return ctx;
}
