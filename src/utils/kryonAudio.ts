export const createKryonAudio = () => {
  let ctx: AudioContext | null = null;
  let enabled = true;
  let volume = 0.45;

  const ensureCtx = (): AudioContext | null => {
    if (!enabled || typeof window === 'undefined') return null;
    try {
      const AC =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch {
      return null;
    }
  };

  const tone = (
    freqStart: number,
    freqEnd: number,
    dur: number,
    type: OscillatorType = 'sine',
    peak = 0.12,
    delay = 0
  ) => {
    const c = ensureCtx();
    if (!c) return;
    try {
      const t0 = c.currentTime + delay;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t0);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
      }
      const amp = Math.max(0.0008, peak * volume);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(amp, t0 + Math.min(0.018, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
      osc.onended = () => {
        osc.onended = null;
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // Fail silently if browser blocks audio playback.
    }
  };

  return {
    setConfig: (nextEnabled: boolean, nextVolume?: number) => {
      enabled = Boolean(nextEnabled);
      if (typeof nextVolume === 'number') volume = Math.max(0, Math.min(1, nextVolume));
    },
    unlock: () => {
      ensureCtx();
    },
    playClick: () => {
      tone(620, 320, 0.045, 'triangle', 0.08);
    },
    playDrawerOpen: () => {
      tone(190, 340, 0.16, 'sine', 0.08);
      tone(520, 640, 0.14, 'triangle', 0.04, 0.04);
    },
    playDrawerClose: () => {
      tone(320, 140, 0.14, 'sine', 0.07);
    },
    playSuccess: () => {
      tone(440, 440, 0.18, 'triangle', 0.09, 0);
      tone(659.25, 659.25, 0.28, 'sine', 0.09, 0.09);
    },
    playAlert: () => {
      tone(220, 185, 0.13, 'sawtooth', 0.04, 0);
      tone(196, 155, 0.18, 'triangle', 0.07, 0.13);
    },
    playLogout: () => {
      tone(392, 220, 0.24, 'sine', 0.07, 0);
      tone(196, 110, 0.3, 'triangle', 0.05, 0.1);
    },
    playLoginChime: () => {
      tone(65.41, 98.0, 0.9, 'sine', 0.16, 0);
      tone(130.81, 130.81, 1.15, 'triangle', 0.06, 0.45);
      tone(196.0, 196.0, 1.25, 'sine', 0.06, 0.55);
      tone(293.66, 293.66, 1.35, 'sine', 0.05, 0.65);
      tone(523.25, 587.33, 0.9, 'sine', 0.04, 1.25);
    },
    playGateOpen: () => {
      tone(146.83, 293.66, 0.36, 'sine', 0.08, 0);
      tone(440, 587.33, 0.42, 'sine', 0.05, 0.08);
    },
  };
};

export const kryonAudio = createKryonAudio();
