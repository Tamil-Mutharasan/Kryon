import { useEffect, useRef, type RefObject } from 'react';

export function useCanvasVisibility(ref: RefObject<HTMLElement | null>) {
  const visibleRef = useRef(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let inView = true;
    const update = () => {
      visibleRef.current = inView && document.visibilityState === 'visible';
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        update();
      },
      { threshold: 0.02 }
    );
    io.observe(el);
    document.addEventListener('visibilitychange', update);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [ref]);

  return visibleRef;
}
