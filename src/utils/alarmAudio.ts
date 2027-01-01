import type { AlarmSound } from '../types';

/**
 * Web Audio API 기반 알람 사운드 엔진 (외부 오디오 파일 의존성 없음)
 */
class AlarmAudioEngine {
  private ctx: AudioContext | null = null;
  private intervalId: number | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public playOnce(sound: AlarmSound): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, duration: number, type: OscillatorType, volume = 0.22) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(volume, now + startOffset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (sound === 'chime') {
      playTone(523.25, 0, 0.35, 'sine', 0.2); // C5
      playTone(659.25, 0.18, 0.35, 'sine', 0.2); // E5
      playTone(783.99, 0.36, 0.55, 'sine', 0.24); // G5
      playTone(1046.5, 0.58, 0.7, 'triangle', 0.16); // C6
    } else if (sound === 'bell') {
      playTone(880, 0, 0.22, 'triangle', 0.25);
      playTone(880, 0.28, 0.22, 'triangle', 0.25);
      playTone(1174.66, 0.56, 0.35, 'triangle', 0.25);
    } else {
      playTone(440, 0, 0.18, 'square', 0.14);
      playTone(554.37, 0.22, 0.18, 'square', 0.14);
      playTone(659.25, 0.44, 0.35, 'square', 0.16);
    }
  }

  public startLoop(sound: AlarmSound): void {
    this.stop();
    this.playOnce(sound);
    this.intervalId = window.setInterval(() => {
      this.playOnce(sound);
    }, 1800);
  }

  public stop(): void {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}

export const alarmAudio = new AlarmAudioEngine();
