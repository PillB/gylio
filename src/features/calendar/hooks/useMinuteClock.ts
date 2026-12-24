import { useEffect, useState } from 'react';

/** The current time, refreshed each minute, so a calendar left open keeps its "today" and "now" marks right. */
export function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}
