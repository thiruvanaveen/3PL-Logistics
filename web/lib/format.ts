export const fmt = (n: number) => n.toLocaleString('en-US');
export const clock = (d: Date) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
