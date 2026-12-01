import React, {useId} from 'react';

interface KronosLogoMarkProps {
  className?: string;
  title?: string;
}

export const KronosLogoMark: React.FC<KronosLogoMarkProps> = ({
  className = 'h-9 w-9 rounded-xl',
  title = 'KRONOS',
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `kronosBg_${uid}`;
  const neonId = `kronosNeon_${uid}`;
  const chromeId = `kronosChrome_${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      role="img"
      aria-label={title}
      className={`pointer-events-none shrink-0 select-none ${className}`}
    >
      <defs>
        <radialGradient id={bgId} cx="50%" cy="40%" r="70%">
          <stop offset="0%" stopColor="#141e29" />
          <stop offset="55%" stopColor="#0a0f17" />
          <stop offset="100%" stopColor="#05070b" />
        </radialGradient>
        <linearGradient id={neonId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#6ee7b7" />
          <stop offset="50%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#22d3ee" />
        </linearGradient>
        <linearGradient id={chromeId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
      </defs>

      <rect width="512" height="512" rx="112" fill={`url(#${bgId})`} />
      <circle cx="256" cy="256" r="228" fill="none" stroke="#1e293b" strokeWidth="2" />

      <polygon
        points="256,56 429,156 429,356 256,456 83,356 83,156"
        fill="#0b121c"
        stroke={`url(#${neonId})`}
        strokeWidth="12"
        strokeLinejoin="round"
      />
      <polygon
        points="256,78 410,167 410,345 256,434 102,345 102,167"
        fill="none"
        stroke="#22d3ee"
        strokeWidth="2.5"
        opacity="0.45"
      />

      <path
        d="M 142 308 A 132 132 0 1 1 352 152"
        fill="none"
        stroke={`url(#${neonId})`}
        strokeWidth="9"
        strokeLinecap="round"
        opacity="0.85"
      />

      <g fill={`url(#${chromeId})`} stroke={`url(#${neonId})`} strokeWidth="3">
        <rect x="184" y="146" width="38" height="168" rx="8" />
        <polygon points="232,230 314,146 362,146 270,232 364,314 314,314 232,238" />
      </g>

      <text
        x="256"
        y="382"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="800"
        fontSize="38"
        letterSpacing="8"
        fill="#6ee7b7"
      >
        KRONOS
      </text>
    </svg>
  );
};
