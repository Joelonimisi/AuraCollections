import { useEffect, useState } from 'react';
import { resolveCatalogImageUrl } from '../data/catalog';

interface AuraImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function AuraImage({ src, alt, className = '' }: AuraImageProps) {
  const resolvedSrc = resolveCatalogImageUrl(src, alt);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (failed || !resolvedSrc) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-surface-2 text-ink-2 p-2 text-center ${className}`}
      >
        <span className="material-symbols-outlined text-[24px] mb-1 opacity-60" aria-hidden="true">
          checkroom
        </span>
        <span className="text-body-sm line-clamp-2 max-w-[140px]">{alt}</span>
      </div>
    );
  }

  const isExternalHttp =
    resolvedSrc.startsWith('http://') || resolvedSrc.startsWith('https://');

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy={isExternalHttp ? 'no-referrer' : undefined}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
