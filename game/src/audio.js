// audio.js — Lantern Street GP: every sound is synthesised live.
// No audio files, no network: an engine hum that follows speed, a skid
// hiss, countdown beeps and a finish jingle, all from one AudioContext
// that only starts after the player's first key or click.

export function makeAudio() {
  const state = { ctx: null, muted: false, engine: null, engineGain: null, skid: null, skidGain: null };
  return {
    get muted() {
      return state.muted;
    },
    toggleMute() {
      state.muted = !state.muted;
      if (state.engineGain) state.engineGain.gain.value = state.muted ? 0 : 0.05;
      return state.muted;
    },
    unlock() {
      if (state.ctx) {
        if (state.ctx.state === 'suspended') state.ctx.resume();
        return;
      }
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        state.ctx = new Ctx();
        // Engine: a low sawtooth through a low-pass, pitch follows speed.
        state.engine = state.ctx.createOscillator();
        state.engine.type = 'sawtooth';
        state.engine.frequency.value = 55;
        const filter = state.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        state.engineGain = state.ctx.createGain();
        state.engineGain.gain.value = state.muted ? 0 : 0.05;
        state.engine.connect(filter).connect(state.engineGain).connect(state.ctx.destination);
        state.engine.start();
        // Skid: looped noise through a band-pass.
        const len = state.ctx.sampleRate * 1;
        const buf = state.ctx.createBuffer(1, len, state.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        state.skid = state.ctx.createBufferSource();
        state.skid.buffer = buf;
        state.skid.loop = true;
        const band = state.ctx.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.value = 900;
        state.skidGain = state.ctx.createGain();
        state.skidGain.gain.value = 0;
        state.skid.connect(band).connect(state.skidGain).connect(state.ctx.destination);
        state.skid.start();
      } catch {
        state.ctx = null;
      }
    },
    engine(speed, drifting) {
      if (!state.ctx || state.muted) return;
      const t = state.ctx.currentTime;
      state.engine.frequency.setTargetAtTime(52 + Math.abs(speed) * 0.32, t, 0.06);
      state.engineGain.gain.setTargetAtTime(0.035 + Math.abs(speed) / 560 * 0.035, t, 0.1);
      state.skidGain.gain.setTargetAtTime(drifting ? 0.06 : 0, t, 0.08);
    },
    beep(freq, dur = 0.14, when = 0) {
      if (!state.ctx || state.muted) return;
      const t = state.ctx.currentTime + when;
      const o = state.ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = freq;
      const g = state.ctx.createGain();
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(state.ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    },
    countdown() {
      this.beep(880, 0.14, 0);
      this.beep(880, 0.14, 0.7);
      this.beep(880, 0.14, 1.4);
      this.beep(1320, 0.4, 2.1);
    },
    finish() {
      [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.22, i * 0.16));
    },
  };
}
