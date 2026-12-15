import React from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/** The Active Stack — 3-pill stack brand icon with subtle machined glass rim */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 32, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 512 512"
    width={size}
    height={size}
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="tq-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#232329" />
        <stop offset="100%" stopColor="#0D0D10" />
      </linearGradient>
      <linearGradient id="tq-emerald" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#34D399" />
        <stop offset="100%" stopColor="#10B981" />
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="120" fill="url(#tq-bg)" />
    <rect
      x="6"
      y="6"
      width="500"
      height="500"
      rx="114"
      fill="none"
      stroke="rgba(255,255,255,0.16)"
      strokeWidth="10"
    />
    <rect x="116" y="144" width="280" height="56" rx="28" fill="url(#tq-emerald)" />
    <rect x="116" y="228" width="280" height="56" rx="28" fill="#FFFFFF" />
    <rect x="116" y="312" width="280" height="56" rx="28" fill="#64748B" />
  </svg>
);
