'use client';

import { useEffect, useState } from 'react';
import { formatTimeRemaining } from '@/lib/formatters';

export function ResponseCountdown({ deadline }: { deadline: string }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const expired = new Date(deadline).getTime() <= now;
  return <p className={`text-xs font-semibold ${expired ? 'text-rose-700' : 'text-amber-800'}`} aria-live="polite">
    Hạn phản hồi: {formatTimeRemaining(deadline, now)}
  </p>;
}