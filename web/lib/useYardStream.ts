'use client';
import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../../shared/types';
import { API } from './api';

/**
 * Subscribes to the server's live stream (Server-Sent Events, 10 messages a second).
 * `onRaw` receives every message (used to feed the 3D scene); the returned `snap` state is throttled
 * to ~4 updates a second so the React tree is not re-rendered for every message.
 */
export function useYardStream(onRaw?: (s: Snapshot) => void) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [online, setOnline] = useState(false);
  const raw = useRef(onRaw);
  raw.current = onRaw;

  useEffect(() => {
    const es = new EventSource(API + '/api/stream');
    let lastUi = 0;
    es.onopen = () => setOnline(true);
    es.onerror = () => setOnline(false); // EventSource reconnects by itself
    es.onmessage = (e) => {
      const s: Snapshot = JSON.parse(e.data);
      raw.current?.(s);
      const now = performance.now();
      if (now - lastUi > 250) { lastUi = now; setSnap(s); }
    };
    return () => es.close();
  }, []);

  return { snap, online };
}
