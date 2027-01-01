import React from 'react';
import type { Segment2D } from '../data/trianglePuzzle';

interface TrianglePuzzleSvgProps {
  segments: Segment2D[];
  className?: string;
}

export const TrianglePuzzleSvg: React.FC<TrianglePuzzleSvgProps> = ({
  segments,
  className = 'w-full max-w-[260px] h-52 mx-auto',
}) => {
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      role="img"
      aria-label="삼각형 개수 세기 도형"
    >
      <rect x="2" y="2" width="96" height="96" rx="8" fill="#0f172a" stroke="#334155" strokeWidth="1" />
      {segments.map((s, idx) => (
        <line
          key={idx}
          x1={s.a.x}
          y1={s.a.y}
          x2={s.b.x}
          y2={s.b.y}
          stroke="#fbbf24"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
};
