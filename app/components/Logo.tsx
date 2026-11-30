/* eslint-disable @next/next/no-img-element */
// BioNexus mark: DNA double helix with molecular nodes (public/logo-mark-transparent.png).
export default function Logo({ size = 30 }: { size?: number }) {
  return <img className="brand-mark" src="/logo-mark-transparent.png" width={size} height={size} alt="" aria-hidden="true" />;
}
