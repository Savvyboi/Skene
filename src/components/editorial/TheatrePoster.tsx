import type { PosterTheme } from "@/db/schema";

interface TheatrePosterProps {
  title: string;
  theatreName: string;
  genreLabel: string;
  theme: PosterTheme;
  aspect?: "portrait" | "landscape";
}

/**
 * Art-directed Nordic editorial print poster rendered as crisp vector SVG
 * (zero stock-photo clichés, instant LCP, zero external image dependencies).
 */
export function TheatrePoster({
  title,
  theatreName,
  genreLabel,
  theme,
  aspect = "portrait",
}: TheatrePosterProps) {
  const w = aspect === "landscape" ? 800 : 480;
  const h = aspect === "landscape" ? 560 : 640;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`${title} — ${theatreName}`}
      className="w-full h-full block select-none"
    >
      <rect width={w} height={h} fill={theme.bg} />

      {/* Subtle architectural grid lines */}
      <line
        x1={28}
        y1={28}
        x2={w - 28}
        y2={28}
        stroke={theme.fg}
        strokeOpacity={0.22}
        strokeWidth={1}
      />
      <line
        x1={28}
        y1={h - 28}
        x2={w - 28}
        y2={h - 28}
        stroke={theme.fg}
        strokeOpacity={0.22}
        strokeWidth={1}
      />

      {/* Motif composition */}
      {theme.motif === "archipelago" && (
        <g>
          <circle
            cx={w * 0.68}
            cy={h * 0.34}
            r={w * 0.14}
            fill={theme.accent}
            fillOpacity={0.85}
          />
          <path
            d={`M 28 ${h * 0.66} Q ${w * 0.34} ${h * 0.52} ${w * 0.62} ${h * 0.63} T ${w - 28} ${h * 0.59} L ${w - 28} ${h * 0.72} L 28 ${h * 0.72} Z`}
            fill={theme.fg}
            fillOpacity={0.12}
          />
          <line
            x1={28}
            y1={h * 0.72}
            x2={w - 28}
            y2={h * 0.72}
            stroke={theme.accent}
            strokeWidth={2}
          />
        </g>
      )}

      {theme.motif === "lighthouse" && (
        <g>
          <polygon
            points={`${w * 0.45},${h * 0.28} ${w * 0.92},${h * 0.14} ${w * 0.92},${h * 0.42}`}
            fill={theme.accent}
            fillOpacity={0.32}
          />
          <polygon
            points={`${w * 0.45},${h * 0.28} ${w * 0.08},${h * 0.18} ${w * 0.08},${h * 0.38}`}
            fill={theme.accent}
            fillOpacity={0.16}
          />
          <rect
            x={w * 0.41}
            y={h * 0.28}
            width={w * 0.08}
            height={h * 0.38}
            fill={theme.fg}
            fillOpacity={0.88}
          />
          <circle cx={w * 0.45} cy={h * 0.26} r={w * 0.04} fill={theme.accent} />
        </g>
      )}

      {theme.motif === "wire" && (
        <g stroke={theme.accent} fill="none">
          <line x1={28} y1={h * 0.22} x2={w - 28} y2={h * 0.56} strokeWidth={1.5} />
          <line x1={28} y1={h * 0.36} x2={w - 28} y2={h * 0.42} strokeWidth={2.5} />
          <line x1={28} y1={h * 0.54} x2={w - 28} y2={h * 0.26} strokeWidth={1} strokeOpacity={0.6} />
          <circle cx={w * 0.56} cy={h * 0.41} r={34} stroke={theme.fg} strokeWidth={1.5} />
        </g>
      )}

      {theme.motif === "foxes" && (
        <g>
          <polygon
            points={`${w * 0.3},${h * 0.56} ${w * 0.48},${h * 0.24} ${w * 0.66},${h * 0.56}`}
            fill={theme.accent}
            fillOpacity={0.86}
          />
          <polygon
            points={`${w * 0.52},${h * 0.56} ${w * 0.68},${h * 0.31} ${w * 0.82},${h * 0.56}`}
            fill={theme.fg}
            fillOpacity={0.18}
          />
          <circle cx={w * 0.25} cy={h * 0.28} r={22} fill={theme.fg} fillOpacity={0.88} />
        </g>
      )}

      {theme.motif === "lunar" && (
        <g>
          <circle
            cx={w * 0.5}
            cy={h * 0.4}
            r={Math.min(w, h) * 0.22}
            fill="none"
            stroke={theme.accent}
            strokeWidth={1.5}
          />
          <path
            d={`M ${w * 0.5} ${h * 0.4 - Math.min(w, h) * 0.22} A ${Math.min(w, h) * 0.22} ${Math.min(w, h) * 0.22} 0 1 1 ${w * 0.5} ${h * 0.4 + Math.min(w, h) * 0.22} A ${Math.min(w, h) * 0.14} ${Math.min(w, h) * 0.22} 0 1 0 ${w * 0.5} ${h * 0.4 - Math.min(w, h) * 0.22}`}
            fill={theme.fg}
            fillOpacity={0.86}
          />
        </g>
      )}

      {theme.motif === "lake" && (
        <g>
          <circle cx={w * 0.72} cy={h * 0.29} r={34} fill={theme.accent} />
          {[0, 1, 2, 3, 4].map((idx) => (
            <line
              key={idx}
              x1={40 + idx * 14}
              y1={h * 0.5 + idx * 18}
              x2={w - 40 - idx * 14}
              y2={h * 0.5 + idx * 18}
              stroke={theme.fg}
              strokeOpacity={0.45 - idx * 0.06}
              strokeWidth={2}
            />
          ))}
        </g>
      )}

      {/* Editorial print metadata */}
      <text
        x={32}
        y={56}
        fill={theme.fg}
        fillOpacity={0.78}
        fontSize={13}
        letterSpacing="2.2"
        fontFamily="var(--font-jetbrains), monospace"
      >
        {genreLabel.toUpperCase()} · {theme.issueNo}
      </text>

      <text
        x={32}
        y={h - 86}
        fill={theme.fg}
        fontSize={aspect === "landscape" ? 44 : 34}
        fontFamily="var(--font-newsreader), Georgia, serif"
        fontWeight={500}
      >
        {title}
      </text>

      <text
        x={32}
        y={h - 48}
        fill={theme.fg}
        fillOpacity={0.75}
        fontSize={14}
        letterSpacing="1"
        fontFamily="var(--font-jakarta), sans-serif"
      >
        {theatreName}
      </text>
    </svg>
  );
}
