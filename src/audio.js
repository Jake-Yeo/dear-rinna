// Sound, made entirely in the browser (no audio files): a night by the bay and a little music box.
//   · water lapping at the promenade, the low hum of the city, tropical insects in the trees,
//     and now and then a bumboat's horn across the water
//   · a slow music-box tune in the pentatonic scale, soft and a little old-fashioned,
//     which turns into "Happy Birthday" at the end
//   · fireworks: the whistle going up, then the boom, arriving late the way it does from across the bay
//   · a soft whoosh when a lantern is let go
// Nothing plays until she taps Open (browsers require a tap before sound).
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);

export function createAudio() {
  let ctx = null, master, music, amb, sfx, verb, started = false, muted = false;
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
    const f = NOTE(midi);
    const g = ctx.createGain(); g.connect(dest);
    g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(0.22 * vel, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, time + 2.6);
    for (const [mul, amp] of [[1, 1], [2.01, 0.28], [3.98, 0.1], [5.4, 0.05]]) {   // a metal tine's slightly stretched partials
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul;
      const a = ctx.createGain(); a.gain.value = amp; o.connect(a); a.connect(g);
      o.start(time); o.stop(time + 2.8);
    }
  }
  // "Rasa Sayang", the folk song every Singapore school sang; [semitones from C5, beats, soft bass note]
  //   Ra-sa sa-yang, hey!  /  Ra-sa sa-yang sa-yang hey!  /  Hey, li-hat no-na ja-uh  /  Ra-sa sa-yang sa-yang hey!
  const LINE = [[7, .5, 0], [9, .5], [12, .75], [12, .25], [14, .5, 5], [12, .5], [9, .5], [7, .5]];
  const TUNE = [...LINE,
                [4, .5, 0], [7, .5], [9, .5], [12, .5], [12, .5, 7], [14, .5], [12, 1],
                ...LINE,
                [4, .5, 0], [7, .5], [9, .5], [12, .5], [16, .5, 7], [14, .5], [12, 1.5, 0]];
  const BASS = [0, 9 - 12, 5 - 12, 7 - 12];   // under Happy Birthday
  // "Happy Birthday" (the tune has been in the public domain for years), in C
  const BIRTHDAY = [[-5, .75], [-5, .25], [-3, 1], [-5, 1], [0, 1], [-1, 2], [-5, .75], [-5, .25], [-3, 1], [-5, 1], [2, 1], [0, 2],
                    [-5, .75], [-5, .25], [7, 1], [4, 1], [0, 1], [-1, 1], [-3, 2], [5, .75], [5, .25], [4, 1], [0, 1], [2, 1], [0, 3]];
  let nextT = 0, idx = 0, bar = 0, song = TUNE, wantBirthday = false;
  const BEAT = 0.62;
  function schedule() {
    if (!ctx) return;
    while (nextT < ctx.currentTime + 0.6) {
      if (idx === 0) { song = wantBirthday ? BIRTHDAY : TUNE; }
      const [n, beats, bass] = song[idx];
      tine(nextT, 72 + n, 0.9 + Math.random() * 0.15);
      if (song === TUNE ? bass !== undefined : idx % 4 === 0) tine(nextT, 48 + (song === TUNE ? bass : 12 + BASS[bar++ % BASS.length]), 0.45);   // a soft low note under the tune
      nextT += beats * BEAT * (song === BIRTHDAY ? 0.95 : 1);
      idx = (idx + 1) % song.length;
      if (idx === 0) nextT += BEAT * 3;   // breathe between verses
    }
  }

  // ── occasional things across the water ─────────────────────────────────────
  function horn() {
    const t = ctx.currentTime, o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = o2.type = 'sawtooth'; o.frequency.value = 98; o2.frequency.value = 98 * 1.26;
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
    f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(3200, t + 1.2);
    const g = ctx.createGain(), v = 0.12 / (1 + dist / 120);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.15); g.gain.linearRampToValueAtTime(0, t + 1.25);
    n.connect(f); f.connect(g); g.connect(sfx); n.start(t); n.stop(t + 1.4);
  }
  function burst(dist, big = false) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + Math.min(2.4, dist * 5 / 343 * 0.6);
    const v = (big ? 0.9 : 0.7) / (1 + dist / 140);
    // the thump
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.5);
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
    tine(t + 0.05, 84 + [0, 2, 4, 7, 9][Math.random() * 5 | 0], 0.5, sfx);   // and a little chime, like a wish
  }

  const set = (param, v, s = 1.5) => { if (param) param.setTargetAtTime(v, ctx.currentTime, s); };

  return {
    // call from the Open tap: browsers only allow sound to start from a tap
    start() {
      if (started) return;
      started = true;
      try { muted = localStorage.getItem('rinna-muted') === '1'; } catch {}
      build();
      ctx.resume?.();
      nextT = ctx.currentTime + 1.2;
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
    birthday(on) { wantBirthday = on; },
    launch, burst, whoosh,
    update() {
      if (!ctx || ctx.state !== 'running') return;
      schedule();
      set(mix.water.gain, 0.4 * mood.water); set(mix.city.gain, 0.3 * mood.city); set(mix.insects.gain, 0.6 * mood.insects);
      set(music.gain, 0.5 * mood.music, 2);
      if (ctx.currentTime > nextHorn) { horn(); nextHorn = ctx.currentTime + 50 + Math.random() * 70; }
    },
    suspend() { ctx?.suspend(); },
    resume() { if (started) ctx?.resume(); },
  };
}
