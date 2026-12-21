import type { TruckDTO } from '../../shared/types';
import { DOCK_X, R, DZ, ZF, RT, X_IN, X_OUT } from '../../shared/constants';
import { clamp } from './format';

/** Where a truck is along the five-step line (0..4), from its live state. */
export function trackerPos(t: TruckDTO): number {
  const s = t.state, DX = DOCK_X[t.dock];
  if (s === 'ENTER' || s === 'WAIT') return clamp((t.x - X_IN) / (DX + R - X_IN), 0, 1);
  if (s === 'BACK') return 1 + clamp(t.ang / (Math.PI / 2), 0, 1);
  if (s === 'DOCKED') return 2;
  if (s === 'WORK') return 2 + t.done / t.total;
  if (s === 'CLOSING' || s === 'LEAVEWAIT') return 3;
  let q: number;
  if (t.a < Math.PI - 1e-4) q = t.z < ZF - RT ? 0.4 * clamp((t.z - DZ) / (ZF - RT - DZ), 0, 1) : 0.4 + 0.2 * ((t.a - Math.PI / 2) / (Math.PI / 2));
  else q = 0.6 + 0.4 * clamp((DX - 8 - t.x) / (DX - 8 - X_OUT), 0, 1);
  return 3 + q;
}
