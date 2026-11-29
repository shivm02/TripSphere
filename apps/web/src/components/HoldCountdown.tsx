'use client';

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

export function HoldCountdown({ expiresAt, onExpire }: { expiresAt: string; onExpire?: () => void }) {
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
  );

  useEffect(() => {
    const tick = () => {
      const rem = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0 && onExpire) onExpire();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt, onExpire]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const expired = secondsLeft === 0;
  const urgent = secondsLeft > 0 && secondsLeft <= 180;

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium tabular-nums ${
        expired
          ? 'border-red-300 bg-red-50 text-red-800'
          : urgent
          ? 'border-ochre/40 bg-ochre-soft text-ochre'
          : 'border-forest/30 bg-forest-soft text-forest'
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      {expired
        ? 'Inventory hold expired — rooms released'
        : `Room locked exclusively for ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`}
    </div>
  );
}
