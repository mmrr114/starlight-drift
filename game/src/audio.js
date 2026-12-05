// All sound is synthesised with WebAudio: no audio files, no network. Every call is a
// no-op until the player first interacts (browsers gate AudioContext), and a no-op in
// headless runs where AudioContext does not exist.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx || muted) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    const c = ensure();
    if (!c) return;
    try {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, c.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), c.currentTime + dur);
      gain.gain.setValueAtTime(vol || 0.12, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start();
      osc.stop(c.currentTime + dur + 0.02);
    } catch {
      // Sound is garnish; never let it break the game.
    }
  }

  return {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume().catch(() => {});
    },
    click() { tone(660, 0.07, 'triangle', 0.08); },
    scan() {
      tone(440, 0.5, 'sine', 0.1, 1320);
      tone(880, 0.3, 'sine', 0.05, 1760);
    },
    warp() {
      tone(180, 0.9, 'sawtooth', 0.07, 1200);
      tone(90, 0.9, 'sine', 0.1, 40);
    },
    land() { tone(320, 0.4, 'triangle', 0.1, 160); },
    hit() { tone(140, 0.25, 'square', 0.12, 60); },
    coin() {
      tone(880, 0.1, 'sine', 0.1);
      setTimeout(() => tone(1318, 0.18, 'sine', 0.1), 90);
    },
    beacon() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'sine', 0.1), i * 110));
    },
    win() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.1), i * 130));
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.45, 'sine', 0.09), i * 160));
    },
    engine(on) {
      const c = ensure();
      if (!c) return;
      try {
        if (on && !engineOsc) {
          engineOsc = c.createOscillator();
          engineGain = c.createGain();
          engineOsc.type = 'sawtooth';
          engineOsc.frequency.setValueAtTime(55, c.currentTime);
          engineGain.gain.setValueAtTime(0.0, c.currentTime);
          engineGain.gain.linearRampToValueAtTime(0.035, c.currentTime + 0.2);
          engineOsc.connect(engineGain);
          engineGain.connect(c.destination);
          engineOsc.start();
        } else if (!on && engineOsc) {
          const osc = engineOsc;
          const gain = engineGain;
          engineOsc = null;
          engineGain = null;
          gain.gain.linearRampToValueAtTime(0.0, c.currentTime + 0.15);
          setTimeout(() => { try { osc.stop(); } catch { /* already stopped */ } }, 200);
        }
      } catch {
        // See above.
      }
    },
  };
}
