// Sound, made entirely in the browser (no audio files): a night by the bay and a little music box.
//   · water lapping at the promenade, the low hum of the city, tropical insects in the trees,
//     and now and then a bumboat's horn across the water
//   · a music-box arrangement of "The Moon Represents My Heart" throughout the story
//   · fireworks: the whistle going up, then the boom, arriving late the way it does from across the bay
//   · a soft whoosh when a lantern is let go
// Nothing plays until she taps Open (browsers require a tap before sound).
import { MOON_LOOP_SECONDS, MOON_NOTES } from './moon-music.js';

const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
const TINE_FREQUENCY_DIVISOR = 100;

export function createAudio() {
  let ctx = null, master, music, amb, sfx, verb, tineWave, started = false, muted = false;
  const mix = { water: null, city: null, insects: null };
  let mood = { water: 0.5, city: 0.4, insects: 0.2, music: 0.55 };

  function noiseBuffer(seconds, brown = false) {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return b;
  }
  function loopNoise(brown, dest) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuffer(4, brown); s.loop = true; s.connect(dest); s.start(); return s;
  }
  // a small hall: decaying noise as an impulse response, so the music box and the booms sound like they're outdoors at night
  function reverb(seconds = 2.8) {
    const len = ctx.sampleRate * seconds, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const v = ctx.createConvolver(); v.buffer = b; return v;
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    verb = reverb(); const verbOut = ctx.createGain(); verbOut.gain.value = 0.35; verb.connect(verbOut); verbOut.connect(master);
    music = ctx.createGain(); music.gain.value = 0.5; music.connect(master); music.connect(verb);
    amb = ctx.createGain(); amb.gain.value = 0.8; amb.connect(master);
    sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master); sfx.connect(verb);

    // Express the tine's stretched partials on a lower base frequency so one oscillator can play all four.
    const partials = new Float32Array(541);
    partials[100] = 1;
    partials[201] = 0.28;
    partials[398] = 0.1;
    partials[540] = 0.05;
    tineWave = ctx.createPeriodicWave(new Float32Array(partials.length), partials, { disableNormalization: true });

    // water: brown noise, low-passed, swelling and falling like small waves against the wall
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 420; wf.Q.value = 0.4;
    const wg = ctx.createGain(); wg.gain.value = 0.4; wf.connect(wg); wg.connect(amb);
    loopNoise(true, wf);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13; const lg = ctx.createGain(); lg.gain.value = 0.22; lfo.connect(lg); lg.connect(wg.gain); lfo.start();
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.31; const lg2 = ctx.createGain(); lg2.gain.value = 140; lfo2.connect(lg2); lg2.connect(wf.frequency); lfo2.start();
    mix.water = wg;

    // the city: a very low, distant hum of traffic and air conditioning
    const cf = ctx.createBiquadFilter(); cf.type = 'lowpass'; cf.frequency.value = 140;
    const cg = ctx.createGain(); cg.gain.value = 0.25; cf.connect(cg); cg.connect(amb);
    loopNoise(true, cf);
    mix.city = cg;

    // insects: bursts of high chirps from the trees, left and right
    const ig = ctx.createGain(); ig.gain.value = 0.2; ig.connect(amb);
    mix.insects = ig;
    for (const [f, pan, rate] of [[4700, -0.6, 21], [5300, 0.5, 26], [4100, 0.1, 17]]) {
      const o = ctx.createOscillator(); o.frequency.value = f;
      const gate = ctx.createGain(); gate.gain.value = 0;
      const pulse = ctx.createOscillator(); pulse.type = 'square'; pulse.frequency.value = rate;
      const pg = ctx.createGain(); pg.gain.value = 0.012; pulse.connect(pg); pg.connect(gate.gain);
      const swell = ctx.createOscillator(); swell.frequency.value = 0.07 + Math.random() * 0.08;
      const sg = ctx.createGain(); sg.gain.value = 0.01; swell.connect(sg); sg.connect(gate.gain);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (p.pan) p.pan.value = pan;
      o.connect(gate); gate.connect(p); p.connect(ig);
      o.start(); pulse.start(); swell.start();
    }
  }

  // ── the music box ──────────────────────────────────────────────────────────
  function tine(time, midi, vel = 1, dest = music) {
    const g = ctx.createGain(); g.connect(dest);
    g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(0.22 * vel, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, time + 2.6);
    const o = ctx.createOscillator();
    o.setPeriodicWave(tineWave);
    o.frequency.value = NOTE(midi) / TINE_FREQUENCY_DIVISOR;
    o.connect(g); o.start(time); o.stop(time + 2.8);
  }
  let songStart = 0, noteIndex = 0;
  function schedule() {
    const now = ctx.currentTime;
    // Keep the notes spaced when a slow frame misses the next onset.
    songStart = Math.max(songStart, now - MOON_NOTES[noteIndex][0]);
    while (songStart + MOON_NOTES[noteIndex][0] < now + 1.2) {
      const [offset, pitch, velocity] = MOON_NOTES[noteIndex];
      tine(songStart + offset, pitch, velocity / 90);
      noteIndex++;
      if (noteIndex === MOON_NOTES.length) {
        noteIndex = 0;
        songStart += MOON_LOOP_SECONDS;
      }
    }
  }

  // ── occasional things across the water ─────────────────────────────────────
  function horn() {
    const t = ctx.currentTime, o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = o2.type = 'sawtooth'; o.frequency.value = 103.83; o2.frequency.value = 103.83 * 1.26;   // A-flat and C: in the song's key (D-flat major)
    f.type = 'lowpass'; f.frequency.value = 520;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.25); g.gain.setValueAtTime(0.05, t + 1.3); g.gain.linearRampToValueAtTime(0, t + 2.1);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(amb); g.connect(verb);
    o.start(t); o2.start(t); o.stop(t + 2.2); o2.stop(t + 2.2);
  }
  let nextHorn = 0;

  // ── fireworks ──────────────────────────────────────────────────────────────
  // distance in scene units (1 unit = 5 m); sound takes its time across the water
  function launch(dist, delay = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + delay + Math.min(2, dist * 5 / 343 * 0.6);
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(1.4);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(830.6, t); f.frequency.exponentialRampToValueAtTime(2217.5, t + 1.2);   // A-flat up to D-flat, in the song's key
    const g = ctx.createGain(), v = 0.07 / (1 + dist / 120);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.15); g.gain.linearRampToValueAtTime(0, t + 1.25);
    n.connect(f); f.connect(g); g.connect(sfx); n.start(t); n.stop(t + 1.4);
  }
  function burst(dist, big = false) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + Math.min(2.4, dist * 5 / 343 * 0.6);
    const v = (big ? 0.55 : 0.42) / (1 + dist / 140);   // sits under the music
    // the thump
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.frequency.setValueAtTime(138.6, t); o.frequency.exponentialRampToValueAtTime(34.65, t + 0.5);   // D-flat down to a low D-flat
    og.gain.setValueAtTime(v, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(og); og.connect(sfx); o.start(t); o.stop(t + 1);
    // the crack, dulled by distance
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(2.5);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400 / (1 + dist / 200);
    const g = ctx.createGain(); g.gain.setValueAtTime(v * 0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
    n.connect(f); f.connect(g); g.connect(sfx); n.start(t); n.stop(t + 2.5);
    // and the crackle that follows
    for (let i = 0; i < 26; i++) {
      const ct = t + 0.35 + Math.random() * 1.4, c = ctx.createBufferSource(); c.buffer = noiseBuffer(0.03);
      const cg = ctx.createGain(); cg.gain.setValueAtTime(v * 0.18 * Math.random(), ct); cg.gain.exponentialRampToValueAtTime(0.0005, ct + 0.03);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
      c.connect(hp); hp.connect(cg); cg.connect(sfx); c.start(ct);
    }
  }
  function whoosh() {
    if (!ctx || muted) return;
    const t = ctx.currentTime, n = ctx.createBufferSource(); n.buffer = noiseBuffer(1.6);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1400, t + 1.2);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.08, t + 0.3); g.gain.linearRampToValueAtTime(0, t + 1.5);
    n.connect(f); f.connect(g); g.connect(sfx); n.start(t); n.stop(t + 1.6);
    tine(t + 0.05, [85, 87, 89, 92, 94][Math.random() * 5 | 0], 0.32, sfx);   // and a little chime, like a wish: D-flat major pentatonic, in the song's key
  }

  const set = (param, v, s = 1.5) => { if (param) param.setTargetAtTime(v, ctx.currentTime, s); };

  return {
    // call from the Open tap: browsers only allow sound to start from a tap
    // Build the whole sound engine ahead of time (while the page loads), paused and silent, so the tap on
    // "Open" only has to switch it on: the music starts at once instead of after a stall.
    prepare() {
      if (ctx || started) return;
      try { build(); } catch (e) { ctx = null; }
    },
    start() {
      if (started) return;
      started = true;
      try { muted = localStorage.getItem('rinna-muted') === '1'; } catch {}
      if (!ctx || ctx.state === 'closed') build();
      ctx.resume?.();
      // iPhones only unlock sound for a context that plays something inside the tap itself
      try { const b = ctx.createBuffer(1, 1, ctx.sampleRate), src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(0); } catch (e) {}
      // the notes are queued from a timer as well as from each frame, so a slow frame never leaves a gap
      setInterval(() => { if (ctx && ctx.state === 'running') schedule(); }, 250);
      songStart = ctx.currentTime + 0.5;
      set(master.gain, muted ? 0 : 0.9, 1.2);
      nextHorn = ctx.currentTime + 25 + Math.random() * 30;
    },
    get started() { return started; },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('rinna-muted', muted ? '1' : '0'); } catch {}
      if (ctx) { ctx.resume?.(); set(master.gain, muted ? 0 : 0.9, 0.2); }
      return muted;
    },
    // how the soundscape should sit in each part of the story
    setMood(m) { mood = { ...mood, ...m }; },
    launch, burst, whoosh,
    update() {
      if (!ctx || ctx.state !== 'running') return;
      schedule();
      set(mix.water.gain, 0.4 * mood.water); set(mix.city.gain, 0.3 * mood.city); set(mix.insects.gain, 0.6 * mood.insects);
      set(music.gain, 0.5 * mood.music, 2);
      if (ctx.currentTime > nextHorn) { horn(); nextHorn = ctx.currentTime + 50 + Math.random() * 70; }
    },
    suspend() { ctx?.suspend(); },
    // Bring the sound back after the phone paused it (locking the screen, switching apps, a call).
    //   kick: it says it's running but its clock has frozen, as iPhones do after the screen locks: stop and start it.
    //   And if the phone shut the sound engine down altogether, make a new one and carry on from the same place in the song.
    resume(kick = false) {
      if (!started || !ctx) return Promise.resolve();
      if (ctx.state === 'closed') {
        build();
        songStart = ctx.currentTime + 0.3 - MOON_NOTES[noteIndex][0];   // the new engine's clock starts again from zero
        nextHorn = ctx.currentTime + 30;
        set(master.gain, muted ? 0 : 0.9, 0.5);
        return ctx.resume ? ctx.resume() : Promise.resolve();
      }
      if (kick && ctx.state === 'running') ctx.suspend();
      return ctx.resume();
    },
    // false when the phone has paused the sound and won't restart it without a tap
    get running() { return !ctx || ctx.state === 'running'; },
    get time() { return ctx ? ctx.currentTime : 0; },
  };
}
