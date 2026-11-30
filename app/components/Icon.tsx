const paths: Record<string, React.ReactNode> = {
  chat: <path d="M4 5h16v11H8l-4 4V5z" />,
  dna: (
    <>
      <path d="M7 3c0 6 10 6 10 12s-10 6-10 6" />
      <path d="M17 3c0 6-10 6-10 12s10 6 10 6" />
      <path d="M8.5 7h7M8.5 17h7M10 12h4" />
    </>
  ),
  protein: (
    <>
      <circle cx="6" cy="7" r="2.2" />
      <circle cx="12" cy="12" r="2.2" />
      <circle cx="18" cy="7" r="2.2" />
      <circle cx="16" cy="18" r="2.2" />
      <path d="M7.7 8.6l2.6 1.9M13.7 10.5l2.6-1.9M13 14l2 2" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </>
  ),
  chart: <path d="M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3" />,
  paper: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4M9 12h7M9 16h7" />
    </>
  ),
  viz: (
    <>
      <path d="M3 17l5-6 4 3 7-9" />
      <circle cx="8" cy="11" r="1.3" />
      <circle cx="12" cy="14" r="1.3" />
    </>
  ),
  report: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
    </>
  ),
  tree: <path d="M4 12h5M9 6v12M9 6h5M9 18h5M14 3v6M14 3h6M14 9h6M14 15v6M14 15h6M14 21h6" />,
  dock: (
    <>
      <path d="M12 3l7 4v10l-7 4-7-4V7z" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  code: <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" />,
};

export default function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name] ?? paths.dna}
    </svg>
  );
}
