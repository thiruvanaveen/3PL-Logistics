import type { Tone } from '../../shared/types';
export function Pill({ tone, children }: { tone: Tone | 'warn'; children: React.ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}
