import { useState } from 'react';

interface AuraImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function AuraImage({ src, alt, className = '' }: AuraImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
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

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
