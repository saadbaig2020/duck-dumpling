/* Music and effects. Effects are synthesised live. A course with an entry in TRACKS plays that recording, which speeds up only a little,
   with more drums joining as the match gets harder. The others play a synthesised tune that follows the match's beat clock,
   so obstacles land on the beat and the song speeds up with the belt. That tune also stands in while a recording is loading. */
(function (root) {
  const TUNES = [
    { root: 57, scale: [0, 2, 4, 7, 9], chords: [0, 9, 5, 7], lead: '0.2.4.2.5...4.2.0.2.4.7.5.4.2...', wave: 'triangle' },
    { root: 55, scale: [0, 2, 3, 7, 9], chords: [0, 5, 3, 10], lead: '4..2..0.2..4..5.7..5..4.2.0.2...', wave: 'square' },
    { root: 60, scale: [0, 3, 5, 7, 10], chords: [0, 8, 3, 10], lead: '7.5.4.5.2.4.0...2.4.5.7.8.7.5.4.', wave: 'triangle' },
  ];
  // Times are seconds in the file. After the first pass the music goes round between loop[0] and loop[1], which is a whole number of bars.
  const TRACKS = [{ src: 'market.mp3', bpm: 130, first: .05, loop: [14.81923, 88.6654], gain: .26 }, null, null];
  const FASTER = .1, LATE = 8;     // how much quicker a recording plays at top speed; beats into a match after which a late download waits for the next one
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  class Sound {
    constructor() { this.ctx = null; this.on = true; this.next = 0; this.tune = TUNES[0]; this.tapes = []; this.tape = null; this.playing = null; this.at = 0; }
    unlock() {
      if (!this.ctx) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        this.ctx = new C();
        this.master = this.ctx.createGain(); this.master.gain.value = this.on ? .5 : 0;
        const squash = this.ctx.createDynamicsCompressor();
        this.master.connect(squash); squash.connect(this.ctx.destination);
        // Music and effects have a channel each, so effects can always sit on top.
        this.band = this.ctx.createGain(); this.band.connect(this.master); this.loud = this.ctx.createGain(); this.loud.gain.value = 1.5; this.loud.connect(this.master); this.out = this.loud;
        const n = this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * .4, this.ctx.sampleRate), d = n.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      this.tapes.forEach(t => this.decode(t));
    }
    /* Downloads a course's recording ahead of time. It can only be unpacked once the player has touched the screen. */
    fetch(course) {
      const T = TRACKS[course]; if (!T || this.tapes[course]) return;
      const t = this.tapes[course] = { ...T, data: null, sound: null };
      fetch(T.src + (window.BUILD ? '?v=' + BUILD : '')).then(r => { if (!r.ok) throw new Error('music'); return r.arrayBuffer(); }).then(d => { t.data = d; this.decode(t); }).catch(() => { delete this.tapes[course]; });
    }
    decode(t) {
      if (!this.ctx || !t || !t.data) return; const d = t.data; t.data = null;
      this.ctx.decodeAudioData(d).then(s => { t.sound = s; }, () => {});
    }
    /* Starts, or carries on, the recording at the place it had reached. */
    roll() {
      const t = this.tape, s = this.ctx.createBufferSource(), g = this.ctx.createGain(), now = this.ctx.currentTime;
      s.buffer = t.sound; s.loop = true; [s.loopStart, s.loopEnd] = t.loop; s.playbackRate.value = this.rate = 1;
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(t.gain, now + .03); s.connect(g); g.connect(this.band); s.start(now, this.at);
      this.playing = { s, g }; this.clock = now;
    }
    /* Silences the recording and remembers the place. Safe to call at any time. */
    hush() {
      if (!this.playing) return; const { s, g } = this.playing, now = this.ctx.currentTime; this.track(); this.playing = null;
      g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, .05); s.stop(now + .4);
    }
    track() {
      const now = this.ctx.currentTime, [a, b] = this.tape.loop; this.at += (now - this.clock) * this.rate; this.clock = now;
      if (this.at >= b) { this.at -= b - a; this.step -= Math.round((b - a) * this.tape.bpm / 15); }
    }
    sixteenth() { return (this.at - this.tape.first) * this.tape.bpm / 15; }
    /* heat: 0 at the start, 1 at top speed, more beyond it. */
    record(heat, slow) {
      if (!this.playing) { this.roll(); this.step = Math.ceil(this.sixteenth()); } else this.track();
      const want = slow ? .55 : 1 + FASTER * Math.min(1, heat) + Math.min(.05, Math.max(0, heat - 1) * .1);
      if (Math.abs(want - this.rate) > .002) this.playing.s.playbackRate.setValueAtTime(this.rate = want, this.clock);
      const per = 15 / this.tape.bpm / this.rate, here = this.sixteenth();
      while (this.step < here + .16 / per) {                                     // drums over the recording, on its own beat
        const n = this.step++, at = this.clock + Math.max(0, (n - here) * per), s = n % 16, last = Math.floor(n / 16) % 4 === 3; if (n < 0 || slow) continue;
        if (heat > .3 && s % 4 === 2) this.hiss(at, .05, 8500, .12);
        if (heat > .6 && s % 2) this.hiss(at, .025, 9500, .07);
        if (heat > .85 && s % 4 === 0) this.tone(140, at, .13, { to: 48, vol: .3 });
        if (heat > .85 && s % 8 === 4) this.hiss(at, .1, 1700, .2);
        if (heat > 1.1 && [3, 6, 11, 14].includes(s)) this.tone(s > 8 ? 210 : 270, at, .09, { to: 120, vol: .16, wave: 'triangle' });
        if (heat > .6 && last && s > 11) this.hiss(at, .06, 2100, .1 + (s - 12) * .04);                                             // a roll into every fourth bar
      }
    }
    mute(off) { this.on = !off; if (this.ctx) this.master.gain.setTargetAtTime(off ? 0 : .5, this.ctx.currentTime, .02); }
    tone(f, at, dur, { wave = 'sine', vol = .2, to = f } = {}) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = wave; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur);
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + .006); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
      o.connect(g); g.connect(this.out); o.start(at); o.stop(at + dur + .02);
    }
    hiss(at, dur, freq, vol) {
      const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = .8;
      g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
      s.connect(f); f.connect(g); g.connect(this.out); s.start(at); s.stop(at + dur);
    }
    start(course, beat) {
      this.hush(); this.fetch(course); const t = this.tapes[course]; if (beat < 1 || this.tape !== t) this.at = t ? t.first - .05 : 0; this.tape = t || null; this.taped = !!(t && t.sound);
      this.tune = TUNES[course % TUNES.length]; this.next = Math.ceil(beat * 4); }
    /* Call every frame while the belt runs: queues the sixteenth notes due in the next moment. */
    music(beat, bpm, heat = 0, slow = false) {
      this.out = this.band;
      if (this.tape && !this.taped && this.tape.sound && beat < LATE) this.taped = true;
      if (this.taped && this.ctx && this.ctx.state === 'running') return this.record(heat, slow);
      if (!this.ctx || this.ctx.state !== 'running') { this.next = Math.ceil(beat * 4); return; }
      let div = 1; while (bpm > 320) { bpm /= 2; div *= 2; }                     // very long matches: the band drops to half time and builds again
      beat /= div; if (div !== this.div) { this.div = div; this.next = Math.ceil(beat * 4); }
      const T = this.tune, per = 60 / bpm;
      while (this.next / 4 < beat + .16 / per) {
        const n = this.next++, at = this.ctx.currentTime + Math.max(0, (n / 4 - beat) * per), s = n % 16;
        const chord = T.chords[Math.floor(n / 16) % 4], base = T.root + chord;
        if (n < 0) continue;
        if (s % 8 === 0 || s === 10) this.tone(150, at, .16, { to: 45, vol: .55 });
        if (s % 8 === 4) this.hiss(at, .12, 1900, .3);
        if (s % 2 === 0) this.hiss(at, .035, 8000, s % 4 ? .13 : .06);
        if ([0, 3, 6, 10, 12].includes(s)) this.tone(hz(base - 24 + (s === 10 ? 7 : 0)), at, per * .5, { wave: 'sawtooth', vol: .13 });
        if (s % 4 === 2) for (const k of [0, 7, 12]) this.tone(hz(base + k), at, .11, { wave: 'triangle', vol: .06 });
        const pace = bpm > 200 ? 4 : 2, c = T.lead[Math.floor(n / pace) % 32];    // the tune drops to half time when the beat gets very quick
        if (n % pace === 0 && c !== '.') {
          const d = +c, note = T.root + 12 + T.scale[d % 5] + 12 * Math.floor(d / 5);
          this.tone(hz(note), at, per * .55, { wave: T.wave, vol: T.wave === 'square' ? .055 : .15 });
        }
      }
    }
    /* The music steps back for a moment under a sound that matters. */
    dip() { const g = this.band.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(.55, t, .008); g.setTargetAtTime(1, t + .14, .09); }
    fx(name, mine = true) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      this.out = this.loud; if (name === 'streak' || mine && name !== 'dodge' && name !== 'land') this.dip();
      const t = this.ctx.currentTime, v = mine ? 1 : .25;
      if (name === 'jump') { this.tone(420, t, .17, { to: 1050, vol: .26 * v }); this.hiss(t, .07, 3200, .14 * v); }
      if (name === 'crouch') { this.tone(620, t, .15, { to: 230, vol: .3 * v, wave: 'triangle' }); this.hiss(t, .09, 1500, .16 * v); }
      if (name === 'dodge' && mine) this.tone(1568, t, .1, { vol: .13 });
      if (name === 'hit') { this.tone(220, t, .3, { to: 60, vol: .5 * v, wave: 'square' }); this.hiss(t, .2, 700, .6 * v); }
      if (name === 'out') { this.tone(900, t, .8, { to: 110, vol: .3 * v, wave: 'triangle' }); this.hiss(t, .3, 500, .6 * v); }
      if (name === 'streak') [0, 4, 7, 12].forEach((k, i) => this.tone(hz(74 + mine * 2 + k), t + i * .055, .16, { wave: 'triangle', vol: .17 }));   // here mine is the streak's level, 0 to 4
      if (name === 'tick') this.tone(660, t, .12, { vol: .3 });
      if (name === 'go') this.tone(1320, t, .35, { vol: .3 });
      if (name === 'win') [0, 4, 7, 12, 16].forEach((k, i) => this.tone(hz(69 + k), t + i * .1, .35, { wave: 'triangle', vol: .3 }));
      if (name === 'lose') [7, 4, 0].forEach((k, i) => this.tone(hz(62 + k), t + i * .16, .35, { wave: 'triangle', vol: .3 }));
    }
  }
  root.Sound = Sound;
})(window);
