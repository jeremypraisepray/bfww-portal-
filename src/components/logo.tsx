/* eslint-disable @next/next/no-img-element */
// The official logo file, never redrawn or recoloured.
export function Logo({ size = 40, className = "" }: { size?: number; className?: string }) {
  return <img src="/logo.svg" alt="Break Free Worldwide" width={size} height={size} className={className} />;
}
