/**
 * DollarIQ mark: savings sprouting from a coin. Same artwork as app/icon.svg (the browser-tab icon).
 * `onDark`: adds a faint outline so the navy tile stays visible on dark backgrounds (sidebar, sign-in panel).
 */
export function LogoMark({ size = 32, title, onDark = false }: { size?: number; title?: string; onDark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title} style={{ flex: "none", display: "block" }}>
      <rect width="64" height="64" rx="16" fill="#0E2A3B" />
      {onDark && <rect x="1" y="1" width="62" height="62" rx="15" fill="none" stroke="#5EEAD4" strokeOpacity="0.35" strokeWidth="2" />}
      <path d="M32 34V20" stroke="#2DD4A7" strokeWidth="4" strokeLinecap="round" />
      <path d="M32 25C24 25 19.5 19.5 19.5 12.5C27 12.5 32 17 32 25Z" fill="#2DD4A7" />
      <path d="M32 21.5C38.5 21.5 44.5 17.5 44.5 10C37 10 32 14 32 21.5Z" fill="#5EEAD4" />
      <ellipse cx="32" cy="45" rx="15" ry="8" fill="#C9A227" />
      <ellipse cx="32" cy="42" rx="15" ry="8" fill="#FDE68A" />
      <ellipse cx="32" cy="42" rx="9.5" ry="4.6" fill="none" stroke="#C9A227" strokeWidth="1.8" />
    </svg>
  );
}
