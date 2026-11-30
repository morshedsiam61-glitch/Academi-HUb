import React, { useEffect, useState } from 'react';

const RESOLVED_CACHE = new Map<string, string | null>();
const EXTENSIONS = ['webp', 'avif', 'png'] as const;

async function resolvePublicArtUrl(artKey: string): Promise<string | null> {
  if (RESOLVED_CACHE.has(artKey)) {
    return RESOLVED_CACHE.get(artKey) ?? null;
  }

  for (const ext of EXTENSIONS) {
    const url = `/art/${artKey}.${ext}`;
    try {
      const res = await fetch(url, { method: 'HEAD' });
      const contentType = res.headers.get('content-type') ?? '';
      if (res.ok && contentType.startsWith('image/')) {
        RESOLVED_CACHE.set(artKey, url);
        return url;
      }
    } catch {
      // Ignore network/offline errors and fall back to inline SVG
    }
  }

  RESOLVED_CACHE.set(artKey, null);
  return null;
}

export interface ArtPackAssetProps {
  /** Base filename in /public/art without extension (e.g. "hero-dashboard", "empty-notices"). */
  artKey: string;
  /** Accessible alt text for the artwork. */
  alt: string;
  /** Aspect ratio CSS class or inline value to prevent layout shift (default "16 / 10"). */
  aspectRatio?: string;
  /** Inline SVG fallback rendered immediately and whenever no local /public/art file exists. */
  fallbackSvg: React.ReactNode;
  className?: string;
}

/**
 * Smart art pack renderer:
 * 1. Displays the crisp inline SVG immediately (zero network latency, zero CLS).
 * 2. Checks once per session whether `/public/art/{artKey}.(webp|avif|png)` exists.
 * 3. If found, lazy-loads the user's custom image with a smooth blur-up transition.
 */
export function ArtPackAsset({
  artKey,
  alt,
  aspectRatio = '16 / 10',
  fallbackSvg,
  className = '',
}: ArtPackAssetProps) {
  const [customUrl, setCustomUrl] = useState<string | null>(
    () => RESOLVED_CACHE.get(artKey) ?? null,
  );
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    if (RESOLVED_CACHE.has(artKey)) {
      setCustomUrl(RESOLVED_CACHE.get(artKey) ?? null);
      return;
    }

    void resolvePublicArtUrl(artKey).then((found) => {
      if (active) setCustomUrl(found);
    });

    return () => {
      active = false;
    };
  }, [artKey]);

  const showCustomImage = Boolean(customUrl) && !failed;

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{ aspectRatio }}
      role="img"
      aria-label={alt}
    >
      {/* Inline SVG renders instantly and acts as blur-up placeholder */}
      <div
        aria-hidden={showCustomImage && loaded}
        className={`h-full w-full transition-opacity duration-500 ${
          showCustomImage && loaded ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {fallbackSvg}
      </div>

      {/* Optional drop-in custom image from /public/art */}
      {showCustomImage && customUrl && (
        <img
          src={customUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-all duration-500 ${
            loaded ? 'scale-100 opacity-100 blur-0' : 'scale-105 opacity-0 blur-md'
          }`}
        />
      )}
    </div>
  );
}
