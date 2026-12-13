// Simple stroke icons. Decorative unless given a label by the parent.
type P = { size?: number; className?: string };
const base = (size: number) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true });

export const HomeIcon = ({ size = 22, className }: P) => <svg {...base(size)} className={className}><path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" /></svg>;
export const CalendarIcon = ({ size = 22, className }: P) => <svg {...base(size)} className={className}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>;
export const UserIcon = ({ size = 22, className }: P) => <svg {...base(size)} className={className}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>;
export const GlobeIcon = ({ size = 22, className }: P) => <svg {...base(size)} className={className}><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></svg>;
export const CheckIcon = ({ size = 18, className }: P) => <svg {...base(size)} className={className}><path d="m4 12 5 5L20 6" /></svg>;
export const CloseIcon = ({ size = 18, className }: P) => <svg {...base(size)} className={className}><path d="M6 6l12 12M18 6 6 18" /></svg>;
export const BackIcon = ({ size = 18, className }: P) => <svg {...base(size)} className={className}><path d="m15 6-6 6 6 6" /></svg>;
export const SearchIcon = ({ size = 18, className }: P) => <svg {...base(size)} className={className}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
export const SettingsIcon = ({ size = 18, className }: P) => <svg {...base(size)} className={className}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>;

/** The globe meridian mark used for the check-in action. */
export const MeridianIcon = ({ size = 28, className }: P) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden className={className}>
    <circle cx="16" cy="16" r="13" /><ellipse cx="16" cy="16" rx="6" ry="13" /><path d="M16 3v26M3.5 12h25M3.5 20h25" />
  </svg>
);
