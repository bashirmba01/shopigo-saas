// Incremental list windowing: render the first page of rows, grow the
// window as the user scrolls (IntersectionObserver sentinel) or taps
// "Show more". Keeps thousand-row catalogs/sales lists at a constant DOM
// size without a virtualization dependency. Pure helpers are unit-tested;
// the hook is a thin React wrapper.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export const DEFAULT_WINDOW = 60;

export function windowSlice(items, count) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, Math.max(0, count));
}

export function nextWindowCount(current, total, step = DEFAULT_WINDOW) {
  return Math.min(total, current + step);
}

export function hasMore(count, total) {
  return count < total;
}

// Reset key: when the underlying list identity changes (new search/filter),
// the window restarts from the first page.
export function useWindowedList(items, { step = DEFAULT_WINDOW, resetKey = '' } = {}) {
  const [count, setCount] = useState(step);
  const sentinelRef = useRef(null);

  useEffect(() => {
    setCount(step);
  }, [resetKey, step]);

  const total = items?.length || 0;
  const visible = useMemo(() => windowSlice(items, count), [items, count]);
  const more = hasMore(count, total);

  const loadMore = useCallback(() => {
    setCount((c) => nextWindowCount(c, total, step));
  }, [total, step]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !more || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: '240px' }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [more, loadMore]);

  return { visible, total, count, hasMore: more, loadMore, sentinelRef };
}
