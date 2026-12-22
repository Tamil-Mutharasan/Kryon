import React, { memo, useEffect, useState } from 'react';
import { FRAME_MS_60 } from '../utils/format';
import { BodyPortal } from './Primitives';

interface PerfStats {
  fps: number;
  heap: number | null;
  canvases: number;
  domNodes: number;
}

export const FpsMonitor: React.FC<{ visible: boolean }> = memo(({ visible }) => {
  const [stats, setStats] = useState<PerfStats>({
    fps: 60,
    heap: null,
    canvases: 0,
    domNodes: 0,
  });

  useEffect(() => {
    if (!visible) return undefined;
    let frames = 0,
      last = performance.now(),
      lastTick = 0,
      lastDomCheck = 0,
      cachedCanvases = document.querySelectorAll('canvas').length,
      cachedDomNodes = document.getElementsByTagName('*').length,
      raf = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - lastTick < FRAME_MS_60) return;
      lastTick = now - ((now - lastTick) % FRAME_MS_60);
      frames++;
      const dt = now - last;
      if (dt >= 600) {
        if (now - lastDomCheck >= 1000) {
          cachedCanvases = document.querySelectorAll('canvas').length;
          cachedDomNodes = document.getElementsByTagName('*').length;
          lastDomCheck = now;
        }
        const perfMem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
        const mem = perfMem ? Math.round(perfMem.usedJSHeapSize / 1048576) : null;
        setStats({
          fps: Math.min(60, Math.round((frames * 1000) / dt)),
          heap: mem,
          canvases: cachedCanvases,
          domNodes: cachedDomNodes,
        });
        frames = 0;
        last = now;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  if (!visible) return null;
  return (
    <BodyPortal>
      <div
        className="fixed bottom-4 left-4 z-50 flex flex-wrap items-center gap-2.5 px-3.5 py-1.5 text-[11px] sm:text-[12px] font-mono-tech border max-w-[calc(100vw-2rem)]"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--hairline-strong)',
          color: 'var(--ink-primary)',
        }}
      >
        <span className="w-2 h-2 rounded-full bg-[var(--accent-emerald)] shrink-0" />
        <span>{stats.fps} FPS</span>
        {stats.heap !== null && (
          <>
            <span style={{ color: 'var(--ink-muted)' }}>|</span>
            <span style={{ color: 'var(--ink-secondary)' }}>{stats.heap} MB</span>
          </>
        )}
        <span style={{ color: 'var(--ink-muted)' }}>|</span>
        <span style={{ color: 'var(--crimson-signal)' }}>{stats.canvases} CV</span>
        <span style={{ color: 'var(--ink-muted)' }}>|</span>
        <span style={{ color: 'var(--ink-secondary)' }}>{stats.domNodes} DOM</span>
      </div>
    </BodyPortal>
  );
});
