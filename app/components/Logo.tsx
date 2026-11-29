export default function Logo({ size = 30 }: { size?: number }) {
  // Two strands joined by "nexus" rungs — DNA meets a network node.
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#062a30" />
      <path d="M10 6c0 7 12 7 12 13s-12 6-12 7" stroke="#8fd3cf" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M22 6c0 7-12 7-12 13s12 6 12 7" stroke="#0f8b8d" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="16" cy="12.5" r="2" fill="#fff" />
      <circle cx="16" cy="22.5" r="1.4" fill="#8fd3cf" />
    </svg>
  );
}
