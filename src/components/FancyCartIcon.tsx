interface FancyCartIconProps {
  size?: number;
  className?: string;
  filled?: boolean;
}

export function FancyCartIcon({
  size = 20,
  className = '',
  filled = false,
}: FancyCartIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Sculpted curved boutique handles */}
      <path
        d="M8.5 8.5V6.75C8.5 4.68 10.07 3 12 3C13.93 3 15.5 4.68 15.5 6.75V8.5"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      {/* Architectural flared tote body */}
      <path
        d="M4.8 9.4C4.92 8.6 5.61 8 6.42 8H17.58C18.39 8 19.08 8.6 19.2 9.4L20.35 17.65C20.53 18.95 19.52 20.1 18.21 20.1H5.79C4.48 20.1 3.47 18.95 3.65 17.65L4.8 9.4Z"
        fill={filled ? 'currentColor' : 'none'}
        fillOpacity={filled ? 0.16 : 0}
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      {/* Luxury top pleat trim */}
      <path
        d="M6.8 11.1H17.2"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeOpacity="0.55"
      />
      {/* Signature Aura diamond clasp */}
      <path
        d="M12 13.2L13.65 15.1L12 17L10.35 15.1L12 13.2Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="0.75"
        strokeLinejoin="round"
      />
    </svg>
  );
}
