import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCw } from 'lucide-react';
import { FILTER_MODES } from '../data/mockData';
import { useCanvasVisibility } from '../hooks/useCanvasVisibility';
import { FRAME_MS_60 } from '../utils/format';
import { drawSharpVelvetCloth } from './ClothTear';
import type { FilterModeId, Model3DId, ModelOption } from '../types/kryon';

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const BOX_V = new Float32Array(24);
const BOX_FACES: Array<[number, number, number, number, number]> = [
  [4, 5, 6, 7, 0],
  [1, 0, 3, 2, -0.1],
  [0, 4, 7, 3, -0.05],
  [5, 1, 2, 6, 0.08],
  [0, 1, 5, 4, 0.14],
  [7, 6, 2, 3, -0.16],
];
const BOX_ORDER = [0, 1, 2, 3, 4, 5];

const rot3D = (
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number
): [number, number, number] => {
  const crx = Math.cos(rx),
    srx = Math.sin(rx);
  const cry = Math.cos(ry),
    sry = Math.sin(ry);
  const crz = Math.cos(rz),
    srz = Math.sin(rz);
  const y1 = y * crx - z * srx;
  const z1 = y * srx + z * crx;
  const x2 = x * cry + z1 * sry;
  const z2 = -x * sry + z1 * cry;
  return [x2 * crz - y1 * srz, x2 * srz + y1 * crz, z2];
};

interface DitheredArtifactCanvasProps {
  modelId?: Model3DId;
  modelList?: ModelOption[];
  onSelectModel?: (id: Model3DId) => void;
  filterMode?: FilterModeId;
  autoRotateFilter?: boolean;
  onToggleAutoFilter?: () => void;
  onSelectFilter?: (mode: FilterModeId) => void;
  reducedMotion?: boolean;
  speedMult?: number;
  height?: number;
  canvasHeightClass?: string;
  showToolbar?: boolean;
  pauseBelow768?: boolean;
}

export const DitheredArtifactCanvas: React.FC<DitheredArtifactCanvasProps> = memo(
  ({
    modelId = 'rtx5090',
    modelList = [],
    onSelectModel,
    filterMode = 'PAPER_HALFTONE',
    autoRotateFilter = false,
    onToggleAutoFilter,
    onSelectFilter,
    reducedMotion = false,
    speedMult = 1.0,
    height = 310,
    canvasHeightClass = '',
    showToolbar = true,
    pauseBelow768 = false,
  }) => {
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const clothRef = useRef<HTMLCanvasElement | null>(null);
    const rotTextRef = useRef<HTMLSpanElement | null>(null);
    const timeRef = useRef(0);
    const pausedRef = useRef(false);
    const mobilePausedRef = useRef(false);
    const sizeRef = useRef({ w: 540, h: height });
    const visibleRef = useCanvasVisibility(wrapRef);
    const ptrRef = useRef({
      tx: 0,
      ty: 0,
      x: 0,
      y: 0,
      dragX: 0,
      dragY: 0,
      dragging: false,
      lastX: 0,
      lastY: 0,
      mx: -999,
    });
    const [paused, setPaused] = useState(false);
    const [shutterKey, setShutterKey] = useState(0);

    const preset = useMemo(
      () => FILTER_MODES.find((f) => f.id === filterMode) || FILTER_MODES[0],
      [filterMode]
    );

    useEffect(() => {
      pausedRef.current = paused;
    }, [paused]);
    useEffect(() => {
      setShutterKey((k) => k + 1);
    }, [modelId, filterMode]);

    useEffect(() => {
      const el = stageRef.current;
      if (!el) return;
      const updateSize = () => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          sizeRef.current = { w: Math.floor(r.width), h: Math.floor(r.height) };
        }
      };
      updateSize();
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    useEffect(() => {
      if (!pauseBelow768 || typeof window === 'undefined') {
        mobilePausedRef.current = false;
        return undefined;
      }
      const mq = window.matchMedia('(max-width: 767px)');
      const sync = () => {
        mobilePausedRef.current = mq.matches;
      };
      sync();
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }, [pauseBelow768]);

    useEffect(() => {
      const canvas = canvasRef.current;
      const clothCanvas = clothRef.current;
      if (!canvas || !clothCanvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      const clothCtx = clothCanvas.getContext('2d');
      if (!ctx || !clothCtx) return;

      const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
      let px = typeof devMem === 'number' && devMem <= 4 ? 4 : 3;
      const frameTimes = new Float32Array(16);
      let ftIdx = 0;
      let ftCount = 0;

      const off = document.createElement('canvas');
      const offCtx = off.getContext('2d', { willReadFrequently: true });
      if (!offCtx) return;
      let curBw = 0,
        curBh = 0,
        outImg: ImageData | null = null,
        outData: Uint8ClampedArray | null = null;

      let rafId = 0,
        lastTime = 0,
        hudCounter = 0;

      const drawBox = (
        cx: number,
        cy: number,
        sc: number,
        bx: number,
        by: number,
        bz: number,
        w: number,
        h: number,
        d: number,
        bias: number,
        rx: number,
        ry: number,
        rz: number
      ) => {
        const hw = w * 0.5,
          hh = h * 0.5,
          hd = d * 0.5;
        const crx = Math.cos(rx),
          srx = Math.sin(rx);
        const cry = Math.cos(ry),
          sry = Math.sin(ry);
        const crz = Math.cos(rz),
          srz = Math.sin(rz);

        for (let i = 0; i < 8; i++) {
          const vx = bx + (i === 1 || i === 2 || i === 5 || i === 6 ? hw : -hw);
          const vy = by + (i === 2 || i === 3 || i === 6 || i === 7 ? hh : -hh);
          const vz = bz + (i >= 4 ? hd : -hd);
          const y1 = vy * crx - vz * srx;
          const z1 = vy * srx + vz * crx;
          const x2 = vx * cry + z1 * sry;
          const z2 = -vx * sry + z1 * cry;
          const o = i * 3;
          BOX_V[o] = x2 * crz - y1 * srz;
          BOX_V[o + 1] = x2 * srz + y1 * crz;
          BOX_V[o + 2] = z2;
        }

        BOX_ORDER.sort((a, b) => {
          const fa = BOX_FACES[a],
            fb = BOX_FACES[b];
          return (
            BOX_V[fa[0] * 3 + 2] +
            BOX_V[fa[2] * 3 + 2] -
            (BOX_V[fb[0] * 3 + 2] + BOX_V[fb[2] * 3 + 2])
          );
        });

        for (let f = 0; f < 6; f++) {
          const fc = BOX_FACES[BOX_ORDER[f]];
          const o0 = fc[0] * 3,
            o1 = fc[1] * 3,
            o2 = fc[2] * 3;
          const ux = BOX_V[o1] - BOX_V[o0],
            uy = BOX_V[o1 + 1] - BOX_V[o0 + 1],
            uz = BOX_V[o1 + 2] - BOX_V[o0 + 2];
          const vx = BOX_V[o2] - BOX_V[o0],
            vy = BOX_V[o2 + 1] - BOX_V[o0 + 1],
            vz = BOX_V[o2 + 2] - BOX_V[o0 + 2];
          let nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx;
          const len = Math.hypot(nx, ny, nz) || 1;
          nx /= len;
          ny /= len;
          nz /= len;
          if (nz < -0.1) continue;
          const g = Math.round(
            Math.max(0.14, Math.min(1, nx * -0.35 + ny * -0.45 + nz * 0.8 + bias + fc[4])) * 255
          );
          offCtx.beginPath();
          for (let k = 0; k < 4; k++) {
            const ok = fc[k] * 3;
            const p = 4.6 / (4.6 - BOX_V[ok + 2]);
            if (k === 0) offCtx.moveTo(cx + BOX_V[ok] * sc * p, cy + BOX_V[ok + 1] * sc * p);
            else offCtx.lineTo(cx + BOX_V[ok] * sc * p, cy + BOX_V[ok + 1] * sc * p);
          }
          offCtx.closePath();
          offCtx.fillStyle = `rgb(${g},${g},${g})`;
          offCtx.fill();
          offCtx.strokeStyle = 'rgb(255,255,255)';
          offCtx.lineWidth = 0.8;
          offCtx.stroke();
        }
      };

      const drawRing3D = (
        cx: number,
        cy: number,
        sc: number,
        r: number,
        segs: number,
        rx: number,
        ry: number,
        rz: number,
        lum = 235,
        lw = 1.6,
        zOff = 0
      ) => {
        offCtx.strokeStyle = `rgb(${lum},${lum},${lum})`;
        offCtx.lineWidth = lw;
        offCtx.beginPath();
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const [x, y, z] = rot3D(Math.cos(a) * r, Math.sin(a) * r, zOff, rx, ry, rz);
          const p = 4.6 / (4.6 - z);
          if (i === 0) offCtx.moveTo(cx + x * sc * p, cy + y * sc * p);
          else offCtx.lineTo(cx + x * sc * p, cy + y * sc * p);
        }
        offCtx.stroke();
      };

      const drawFan = (
        cx: number,
        cy: number,
        sc: number,
        fx: number,
        fy: number,
        fz: number,
        radius: number,
        blades: number,
        spin: number,
        rx: number,
        ry: number,
        rz: number
      ) => {
        offCtx.fillStyle = 'rgb(22,22,22)';
        offCtx.beginPath();
        for (let i = 0; i <= 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          const [x, y, z] = rot3D(fx + Math.cos(a) * radius, fy + Math.sin(a) * radius, fz - 0.02, rx, ry, rz);
          const p = 4.6 / (4.6 - z);
          if (i === 0) offCtx.moveTo(cx + x * sc * p, cy + y * sc * p);
          else offCtx.lineTo(cx + x * sc * p, cy + y * sc * p);
        }
        offCtx.fill();
        for (let b = 0; b < blades; b++) {
          const a0 = spin + (b / blades) * Math.PI * 2;
          const [hx, hy, hz] = rot3D(
            fx + Math.cos(a0) * radius * 0.24,
            fy + Math.sin(a0) * radius * 0.24,
            fz,
            rx,
            ry,
            rz
          );
          const [t1x, t1y, t1z] = rot3D(
            fx + Math.cos(a0 + 0.14) * radius * 0.9,
            fy + Math.sin(a0 + 0.14) * radius * 0.9,
            fz + 0.05,
            rx,
            ry,
            rz
          );
          const [t2x, t2y, t2z] = rot3D(
            fx + Math.cos(a0 + 0.44) * radius * 0.9,
            fy + Math.sin(a0 + 0.44) * radius * 0.9,
            fz - 0.02,
            rx,
            ry,
            rz
          );
          const pH = 4.6 / (4.6 - hz),
            p1 = 4.6 / (4.6 - t1z),
            p2 = 4.6 / (4.6 - t2z);
          const sh = 170 + Math.round(Math.sin(a0) * 60);
          offCtx.fillStyle = `rgb(${sh},${sh},${sh})`;
          offCtx.beginPath();
          offCtx.moveTo(cx + hx * sc * pH, cy + hy * sc * pH);
          offCtx.lineTo(cx + t1x * sc * p1, cy + t1y * sc * p1);
          offCtx.lineTo(cx + t2x * sc * p2, cy + t2y * sc * p2);
          offCtx.closePath();
          offCtx.fill();
        }
        const [mx, my, mz] = rot3D(fx, fy, fz + 0.04, rx, ry, rz);
        const pm = 4.6 / (4.6 - mz);
        offCtx.fillStyle = 'rgb(245,245,245)';
        offCtx.beginPath();
        offCtx.arc(cx + mx * sc * pm, cy + my * sc * pm, radius * 0.22 * sc * pm, 0, Math.PI * 2);
        offCtx.fill();
      };

      const render = (now: number) => {
        rafId = requestAnimationFrame(render);
        if (!visibleRef.current || mobilePausedRef.current) return;
        if (now - lastTime < FRAME_MS_60) return;
        lastTime = now - ((now - lastTime) % FRAME_MS_60);
        const frameStart = performance.now();

        const { w: cssW, h: cssH } = sizeRef.current;
        const bw = Math.max(96, Math.round(cssW / px));
        const bh = Math.max(64, Math.round(cssH / px));

        if (bw !== curBw || bh !== curBh) {
          curBw = bw;
          curBh = bh;
          canvas.width = bw;
          canvas.height = bh;
          off.width = bw;
          off.height = bh;
          outImg = offCtx.createImageData(bw, bh);
          outData = outImg.data;
        }
        if (!outImg || !outData) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const cH = 88;
        const clothW = Math.floor(cssW * dpr);
        const clothH = Math.floor(cH * dpr);
        if (clothCanvas.width !== clothW || clothCanvas.height !== clothH) {
          clothCanvas.width = clothW;
          clothCanvas.height = clothH;
        }
        clothCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const pr = ptrRef.current;
        pr.x += (pr.tx - pr.x) * 0.1;
        pr.y += (pr.ty - pr.y) * 0.1;
        if (!reducedMotion && !pausedRef.current) {
          timeRef.current += 0.014 * speedMult;
        }
        const t = timeRef.current;

        hudCounter++;
        if (hudCounter >= 12) {
          hudCounter = 0;
          if (rotTextRef.current) {
            const deg = Math.round((((t * 180) / Math.PI) % 360 + 360) % 360);
            rotTextRef.current.textContent = `ROT ${String(deg).padStart(3, '0')}° · 60FPS CAP · BAYER 4×4`;
          }
        }

        const cx = bw * 0.5;
        const cy = bh * 0.45;
        const sc = Math.min(bw, bh) * 0.45;
        const rx = 0.22 + pr.y * 0.35 + pr.dragY;
        const ry = Math.sin(t * 0.72) * 0.62 + pr.x * 0.65 + pr.dragX;
        const rz = -0.04 + Math.cos(t * 0.42) * 0.04;

        offCtx.fillStyle = '#000';
        offCtx.fillRect(0, 0, bw, bh);
        offCtx.strokeStyle = 'rgb(200,200,200)';
        offCtx.lineWidth = 1.25;
        offCtx.beginPath();
        offCtx.arc(cx, cy, Math.min(bw, bh) * 0.41, 0, Math.PI * 2);
        offCtx.stroke();

        if (modelId === 'rtx5090') {
          drawBox(cx, cy, sc, 0, 0, -0.08, 2.7, 1.0, 0.34, 0.05, rx, ry, rz);
          drawBox(cx, cy, sc, -0.18, 0.54, -0.1, 1.05, 0.12, 0.05, 0.26, rx, ry, rz);
          drawBox(cx, cy, sc, -1.4, 0.04, 0, 0.12, 1.14, 0.4, 0.22, rx, ry, rz);
          drawBox(cx, cy, sc, 0.32, -0.52, 0.02, 0.34, 0.08, 0.14, 0.3, rx, ry, rz);
          drawFan(cx, cy, sc, -0.82, 0, 0.11, 0.38, 7, t * 5.2, rx, ry, rz);
          drawFan(cx, cy, sc, 0, 0, 0.11, 0.38, 7, -t * 5.6, rx, ry, rz);
          drawFan(cx, cy, sc, 0.82, 0, 0.11, 0.38, 7, t * 5.2, rx, ry, rz);
        } else if (modelId === 'ddr5_ram') {
          [-0.32, 0.32].forEach((zOff, idx) => {
            const xOff = idx === 0 ? -0.18 : 0.18,
              yOff = idx === 0 ? -0.22 : 0.22;
            drawBox(cx, cy, sc, xOff, yOff, zOff, 2.65, 0.62, 0.16, 0.08, rx + 0.12, ry, rz);
            drawBox(cx, cy, sc, xOff, yOff - 0.36, zOff, 2.52, 0.1, 0.14, 0.38, rx + 0.12, ry, rz);
            drawBox(cx, cy, sc, xOff - 0.65, yOff + 0.36, zOff, 1.15, 0.11, 0.05, 0.35, rx + 0.12, ry, rz);
            drawBox(cx, cy, sc, xOff + 0.68, yOff + 0.36, zOff, 1.08, 0.11, 0.05, 0.35, rx + 0.12, ry, rz);
          });
        } else if (modelId === 'cpu_die') {
          drawBox(cx, cy, sc, 0, 0, -0.06, 1.92, 1.92, 0.16, 0.02, rx + 0.25, ry * 1.1, rz);
          drawBox(cx, cy, sc, 0, 0, 0.08, 1.48, 1.48, 0.14, 0.18, rx + 0.25, ry * 1.1, rz);
          drawBox(cx, cy, sc, -0.24, 0, 0.19, 0.56, 0.92, 0.08, 0.38, rx + 0.25, ry * 1.1, rz);
          drawBox(cx, cy, sc, 0.34, -0.26, 0.19, 0.42, 0.42, 0.08, 0.28, rx + 0.25, ry * 1.1, rz);
          drawBox(cx, cy, sc, 0.34, 0.26, 0.19, 0.42, 0.42, 0.08, 0.28, rx + 0.25, ry * 1.1, rz);
        } else if (modelId === 'nvme_gen5') {
          drawBox(cx, cy, sc, 0, 0.18, -0.02, 2.75, 0.46, 0.12, 0.1, rx + 0.18, ry, rz);
          drawBox(cx, cy, sc, -0.08, -0.14, 0.02, 2.45, 0.24, 0.48, 0.2, rx + 0.18, ry, rz);
          for (let i = -7; i <= 7; i++)
            drawBox(cx, cy, sc, i * 0.15, -0.34, 0.02, 0.05, 0.26, 0.46, 0.3, rx + 0.18, ry, rz);
        } else if (modelId === 'turbo_fan') {
          drawBox(cx, cy, sc, 0, 0, -0.06, 1.9, 1.9, 0.36, 0.05, rx, ry, rz);
          drawFan(cx, cy, sc, 0, 0, 0.15, 0.82, 9, t * 6.0, rx, ry, rz);
        } else if (modelId === 'atx_psu') {
          drawBox(cx, cy, sc, 0, 0, 0, 2.2, 1.25, 1.55, 0.06, rx + 0.2, ry, rz);
          drawFan(cx, cy, sc, -0.2, 0, 0.8, 0.56, 7, t * 4.5, rx + 0.2, ry, rz);
          for (let i = 0; i < 4; i++)
            drawBox(cx, cy, sc, 0.72, -0.32 + i * 0.22, 0.79, 0.38, 0.12, 0.06, 0.32, rx + 0.2, ry, rz);
        } else if (modelId === 'rack_4u') {
          drawBox(cx, cy, sc, 0, 0, 0, 2.65, 1.1, 1.35, 0.06, rx + 0.16, ry, rz);
          drawBox(cx, cy, sc, -1.42, 0, 0.65, 0.18, 1.15, 0.1, 0.3, rx + 0.16, ry, rz);
          drawBox(cx, cy, sc, 1.42, 0, 0.65, 0.18, 1.15, 0.1, 0.3, rx + 0.16, ry, rz);
          for (let i = -3; i <= 3; i++)
            drawBox(cx, cy, sc, i * 0.34, 0, 0.7, 0.26, 0.82, 0.08, 0.24, rx + 0.16, ry, rz);
        } else if (modelId === 'vapor_cooler') {
          drawBox(cx, cy, sc, 0, 0.62, 0, 1.5, 0.18, 1.2, 0.28, rx + 0.12, ry, rz);
          for (let i = 0; i < 8; i++)
            drawBox(cx, cy, sc, 0, 0.36 - i * 0.13, 0, 1.85, 0.05, 1.1, 0.2, rx + 0.12, ry, rz);
          drawBox(cx, cy, sc, -0.5, 0, 0.58, 0.14, 1.25, 0.14, 0.35, rx + 0.12, ry, rz);
          drawBox(cx, cy, sc, 0.5, 0, 0.58, 0.14, 1.25, 0.14, 0.35, rx + 0.12, ry, rz);
        } else if (modelId === 'freighter_jet') {
          drawBox(cx, cy, sc, 0, 0, 0, 2.9, 0.38, 0.42, 0.22, rx + 0.22, ry + 0.4, rz);
          drawBox(cx, cy, sc, -0.1, 0.05, 0, 0.65, 0.08, 2.75, 0.28, rx + 0.22, ry + 0.4, rz);
          drawBox(cx, cy, sc, -1.25, -0.35, 0, 0.45, 0.68, 0.08, 0.32, rx + 0.22, ry + 0.4, rz);
          drawBox(cx, cy, sc, 0.12, 0.16, 0.68, 0.42, 0.22, 0.22, 0.35, rx + 0.22, ry + 0.4, rz);
          drawBox(cx, cy, sc, 0.12, 0.16, -0.68, 0.42, 0.22, 0.22, 0.35, rx + 0.22, ry + 0.4, rz);
        } else if (modelId === 'cargo_vessel') {
          drawBox(cx, cy, sc, 0, 0.34, 0, 2.95, 0.42, 0.85, 0.12, rx + 0.18, ry, rz);
          drawBox(cx, cy, sc, -1.05, -0.18, 0, 0.45, 0.65, 0.72, 0.34, rx + 0.18, ry, rz);
          for (let i = -2; i <= 3; i++) {
            drawBox(
              cx,
              cy,
              sc,
              i * 0.36,
              -0.02,
              0,
              0.3,
              0.32,
              0.68,
              0.24 + (i % 2) * 0.08,
              rx + 0.18,
              ry,
              rz
            );
          }
        } else if (modelId === 'sat_globe') {
          for (let i = 0; i < 6; i++)
            drawRing3D(cx, cy, sc, 0.92, 24, rx, ry + (i * Math.PI) / 6, rz, 215, 1.3);
          drawRing3D(cx, cy, sc, 1.35, 32, rx + 1.15, ry, rz + 0.35, 255, 1.8);
          const sx = Math.cos(t * 2.2) * 1.35,
            sy = Math.sin(t * 2.2) * 1.35;
          drawBox(cx, cy, sc, sx, sy, 0, 0.22, 0.12, 0.22, 0.4, rx + 1.15, ry, rz + 0.35);
        } else if (modelId === 'wafer_300mm') {
          drawRing3D(cx, cy, sc, 1.12, 32, rx + 0.45, ry, rz, 250, 2.2);
          for (let gx = -3; gx <= 3; gx++) {
            for (let gy = -3; gy <= 3; gy++) {
              if (gx * gx + gy * gy <= 9) {
                drawBox(
                  cx,
                  cy,
                  sc,
                  gx * 0.26,
                  gy * 0.26,
                  0,
                  0.21,
                  0.21,
                  0.04,
                  0.18 + ((gx + gy) & 1) * 0.12,
                  rx + 0.45,
                  ry,
                  rz
                );
              }
            }
          }
        } else if (modelId === 'euv_optics') {
          for (let i = -2; i <= 2; i++)
            drawRing3D(cx, cy, sc, 0.72 - Math.abs(i) * 0.1, 24, rx + 1.1, ry, rz, 235, 1.8, i * 0.32);
          drawBox(cx, cy, sc, 0, 0, 0, 0.22, 1.65, 0.22, 0.36, rx, ry, rz);
        } else if (modelId === 'cowos_robot') {
          drawBox(cx, cy, sc, -0.75, 0.45, 0, 0.55, 0.55, 0.55, 0.2, rx + 0.15, ry, rz);
          const swing = Math.sin(t * 1.8) * 0.35;
          drawBox(cx, cy, sc, -0.1, 0.05, 0, 1.35, 0.18, 0.22, 0.3, rx + 0.15, ry + swing, rz + 0.22);
          drawBox(cx, cy, sc, 0.75, -0.22, 0, 0.9, 0.12, 0.34, 0.38, rx + 0.15, ry - swing, rz);
        } else if (modelId === 'data_hypercube') {
          drawBox(cx, cy, sc, 0, 0, 0, 1.5, 1.5, 1.5, 0.16, rx + t * 0.35, ry + t * 0.45, rz);
          drawBox(cx, cy, sc, 0, 0, 0, 0.82, 0.82, 0.82, 0.38, -rx - t * 0.6, -ry - t * 0.5, rz);
        } else if (modelId === 'auth_vault') {
          drawRing3D(cx, cy, sc, 1.15, 28, rx, ry + t * 0.5, rz, 245, 2.0);
          drawRing3D(cx, cy, sc, 0.82, 24, rx + t * 0.7, ry, rz, 225, 1.8);
          drawRing3D(cx, cy, sc, 0.48, 20, rx, ry - t * 0.9, rz + 0.6, 255, 2.0);
          drawBox(cx, cy, sc, 0, 0, 0, 0.32, 0.32, 0.32, 0.4, rx, ry, rz);
        } else if (modelId === 'decision_tree') {
          drawBox(cx, cy, sc, 0, -0.68, 0, 0.42, 0.26, 0.26, 0.38, rx, ry, rz);
          drawBox(cx, cy, sc, -0.68, -0.05, 0.12, 0.34, 0.24, 0.24, 0.28, rx, ry, rz);
          drawBox(cx, cy, sc, 0.68, -0.05, -0.12, 0.34, 0.24, 0.24, 0.28, rx, ry, rz);
          [-1.08, -0.32, 0.32, 1.08].forEach((lx, i) => {
            drawBox(
              cx,
              cy,
              sc,
              lx,
              0.62,
              i % 2 === 0 ? 0.18 : -0.18,
              0.28,
              0.22,
              0.22,
              i === 0 ? 0.42 : 0.2,
              rx,
              ry,
              rz
            );
          });
          drawBox(cx, cy, sc, -0.34, -0.36, 0.06, 0.76, 0.05, 0.05, 0.35, rx, ry, rz - 0.68);
          drawBox(cx, cy, sc, 0.34, -0.36, -0.06, 0.76, 0.05, 0.05, 0.35, rx, ry, rz + 0.68);
        } else if (modelId === 'forest_grid') {
          for (let gx = -1; gx <= 1; gx++) {
            for (let gz = -1; gz <= 1; gz++) {
              const h = 0.55 + Math.abs(Math.sin(t * 1.4 + gx + gz * 1.3)) * 0.55;
              drawBox(
                cx,
                cy,
                sc,
                gx * 0.62,
                0.4 - h * 0.5,
                gz * 0.62,
                0.34,
                h,
                0.34,
                0.18 + ((gx + gz + 2) % 2) * 0.14,
                rx + 0.24,
                ry,
                rz
              );
            }
          }
        } else if (modelId === 'arena_slab') {
          for (let s = -2; s <= 2; s++) {
            const pulse = Math.sin(t * 2.4 + s * 0.7) * 0.08;
            drawBox(
              cx,
              cy,
              sc,
              s * 0.46,
              pulse,
              0,
              0.34,
              0.95,
              1.25,
              0.2 + (s === 0 ? 0.18 : 0),
              rx + 0.22,
              ry,
              rz
            );
          }
        } else {
          for (let i = -8; i <= 8; i++) {
            const a = i * 0.45 + t * 2.0;
            drawBox(
              cx,
              cy,
              sc,
              i * 0.17,
              Math.sin(a) * 0.52,
              Math.cos(a) * 0.52,
              0.14,
              0.14,
              0.14,
              0.34,
              rx,
              ry,
              rz
            );
            drawBox(
              cx,
              cy,
              sc,
              i * 0.17,
              -Math.sin(a) * 0.52,
              -Math.cos(a) * 0.52,
              0.14,
              0.14,
              0.14,
              0.22,
              rx,
              ry,
              rz
            );
          }
        }

        const src = offCtx.getImageData(0, 0, bw, bh).data;
        const fg = preset.fgRgb,
          ec = preset.echoRgb;
        for (let y = 0; y < bh; y++) {
          const row = BAYER_4X4[y & 3];
          const rowOff = y * bw;
          for (let x = 0; x < bw; x++) {
            const i = (rowOff + x) << 2;
            const lum = src[i] / 255;
            const th = (row[x & 3] + 0.5) / 16;
            if (lum > th && lum > 0.05) {
              if (filterMode === 'THERMAL_ENGRAVE' && y % 3 === 0) {
                outData[i] = 242;
                outData[i + 1] = 239;
                outData[i + 2] = 233;
                outData[i + 3] = 245;
              } else {
                outData[i] = fg[0];
                outData[i + 1] = fg[1];
                outData[i + 2] = fg[2];
                outData[i + 3] = 255;
              }
            } else {
              const eL = x > 10 ? src[(rowOff + x - 10) << 2] : 0;
              const eR = x < bw - 10 ? src[(rowOff + x + 10) << 2] : 0;
              const echo = (eL > eR ? eL : eR) / 440;
              if (echo > th && echo > 0.12) {
                outData[i] = ec[0];
                outData[i + 1] = ec[1];
                outData[i + 2] = ec[2];
                outData[i + 3] = 190;
              } else {
                outData[i + 3] = 0;
              }
            }
          }
        }
        offCtx.putImageData(outImg, 0, 0);

        ctx.fillStyle = preset.bgHex;
        ctx.fillRect(0, 0, bw, bh);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, 0, 0);

        clothCtx.clearRect(0, 0, cssW, cH);
        drawSharpVelvetCloth(
          clothCtx,
          cssW,
          cH,
          t * 1.1,
          pr.mx,
          'top-horizon',
          !reducedMotion && !pausedRef.current
        );

        const ft = performance.now() - frameStart;
        frameTimes[ftIdx] = ft;
        ftIdx = (ftIdx + 1) & 15;
        if (ftCount < 16) ftCount++;
        if (px === 3 && ftCount === 16) {
          let sum = 0;
          for (let k = 0; k < 16; k++) sum += frameTimes[k];
          if (sum / 16 > 22) {
            px = 4;
            curBw = 0;
            curBh = 0;
          }
        }
      };

      rafId = requestAnimationFrame(render);
      return () => {
        cancelAnimationFrame(rafId);
        outImg = null;
        outData = null;
        off.width = 0;
        off.height = 0;
        canvas.width = 0;
        canvas.height = 0;
        clothCanvas.width = 0;
        clothCanvas.height = 0;
      };
    }, [modelId, filterMode, preset, reducedMotion, speedMult, visibleRef]);

    const handlePointerStart = (clientX: number, clientY: number) => {
      ptrRef.current.dragging = true;
      ptrRef.current.lastX = clientX;
      ptrRef.current.lastY = clientY;
    };

    const handlePointerMove = (rect: DOMRect, clientX: number, clientY: number) => {
      ptrRef.current.mx = clientX - rect.left;
      ptrRef.current.tx = ((clientX - rect.left) / rect.width - 0.5) * 2;
      ptrRef.current.ty = ((clientY - rect.top) / rect.height - 0.5) * 2;
      if (ptrRef.current.dragging) {
        ptrRef.current.dragX += (clientX - ptrRef.current.lastX) * 0.01;
        ptrRef.current.dragY += (clientY - ptrRef.current.lastY) * 0.01;
        ptrRef.current.lastX = clientX;
        ptrRef.current.lastY = clientY;
      }
    };

    const handlePointerEnd = () => {
      ptrRef.current.dragging = false;
    };

    return (
      <div
        ref={wrapRef}
        className="relative border overflow-hidden select-none"
        style={{ borderColor: 'var(--hairline-strong)' }}
      >
        {showToolbar && (
          <div
            className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b"
            style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center gap-1">
              {modelList.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectModel?.(m.id)}
                  className="px-2.5 py-1 font-mono-tech text-[12px] uppercase cursor-pointer border transition-colors"
                  style={{
                    backgroundColor: modelId === m.id ? 'var(--crimson-primary)' : 'transparent',
                    borderColor: modelId === m.id ? 'var(--crimson-primary)' : 'var(--hairline)',
                    color: modelId === m.id ? '#F2EFE9' : 'var(--ink-secondary)',
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {onToggleAutoFilter && (
                <button
                  type="button"
                  onClick={onToggleAutoFilter}
                  className="relative overflow-hidden flex items-center gap-1.5 px-2.5 py-1 border font-mono-tech text-[12px] cursor-pointer"
                  style={{
                    borderColor: autoRotateFilter ? 'var(--crimson-signal)' : 'var(--hairline)',
                    color: autoRotateFilter ? 'var(--crimson-signal)' : 'var(--ink-secondary)',
                  }}
                >
                  <RotateCw size={12} className={autoRotateFilter ? 'animate-spin' : ''} />
                  <span>{autoRotateFilter ? 'AUTO 6.5s' : 'MANUAL'}</span>
                  {autoRotateFilter && (
                    <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#DC1E26] kryon-auto-bar" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="p-1.5 border cursor-pointer"
                style={{ borderColor: 'var(--hairline)', color: 'var(--ink-secondary)' }}
                aria-label="Pause or Play 3D Stage"
              >
                {paused ? <Play size={12} /> : <Pause size={12} />}
              </button>
            </div>
          </div>
        )}

        <div
          ref={stageRef}
          className={`relative cursor-grab active:cursor-grabbing overflow-hidden ${canvasHeightClass}`}
          style={canvasHeightClass ? undefined : { height }}
          onMouseMove={(e) =>
            handlePointerMove(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY)
          }
          onMouseDown={(e) => handlePointerStart(e.clientX, e.clientY)}
          onMouseUp={handlePointerEnd}
          onMouseLeave={() => {
            handlePointerEnd();
            ptrRef.current.tx = 0;
            ptrRef.current.ty = 0;
            ptrRef.current.mx = -999;
          }}
          onTouchStart={(e) => {
            const touch = e.touches[0];
            if (touch) handlePointerStart(touch.clientX, touch.clientY);
          }}
          onTouchMove={(e) => {
            const touch = e.touches[0];
            if (touch)
              handlePointerMove(e.currentTarget.getBoundingClientRect(), touch.clientX, touch.clientY);
          }}
          onTouchEnd={handlePointerEnd}
        >
          <canvas ref={canvasRef} className="w-full h-full block" style={{ imageRendering: 'pixelated' }} />
          <canvas
            ref={clothRef}
            className="absolute bottom-0 inset-x-0 w-full h-[88px] pointer-events-none z-10"
          />

          <div
            key={shutterKey}
            className="absolute inset-0 bg-[#DC1E26] pointer-events-none z-20 kryon-shutter"
          />

          <svg
            className="absolute top-3 left-3 w-5 h-5 animate-star-pulse pointer-events-none z-10"
            viewBox="0 0 24 24"
            fill={preset.starColor}
          >
            <path d="M12 0 L14.2 9.8 L24 12 L14.2 14.2 L12 24 L9.8 14.2 L0 12 L9.8 9.8 Z" />
          </svg>
          <svg
            className="absolute top-3 right-3 w-4 h-4 animate-star-pulse pointer-events-none z-10"
            viewBox="0 0 24 24"
            fill={preset.textOnStage}
          >
            <path d="M12 0 L14.2 9.8 L24 12 L14.2 14.2 L12 24 L9.8 14.2 L0 12 L9.8 9.8 Z" />
          </svg>

          <div className="absolute bottom-2.5 inset-x-3 sm:inset-x-4 flex items-center justify-between gap-2 font-mono-tech text-[10px] sm:text-[12px] pointer-events-none z-20 text-[#F2EFE9]">
            <span className="truncate">{preset.label.toUpperCase()}</span>
            <span ref={rotTextRef} className="whitespace-nowrap shrink-0">ROT 000° · 60FPS CAP · BAYER 4×4</span>
          </div>
        </div>

        {showToolbar && onSelectFilter && (
          <div
            className="grid grid-cols-2 sm:grid-cols-4 border-t"
            style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)' }}
          >
            {FILTER_MODES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectFilter(f.id)}
                className="py-2 sm:py-1.5 px-2 font-mono-tech text-[11px] sm:text-[12px] uppercase tracking-wider border-r last:border-r-0 cursor-pointer"
                style={{
                  borderColor: 'var(--hairline)',
                  backgroundColor: filterMode === f.id ? 'rgba(184, 17, 24, 0.16)' : 'transparent',
                  color: filterMode === f.id ? 'var(--crimson-signal)' : 'var(--ink-muted)',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
);
