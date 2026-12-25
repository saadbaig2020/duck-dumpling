/* Original music and effects, synthesised live so nothing is downloaded. The tune follows the match's beat clock,
   so obstacles land on the beat and the song speeds up with the belt. */
(function (root) {
  const TUNES = [
    { root: 57, scale: [0, 2, 4, 7, 9], chords: [0, 9, 5, 7], lead: '0.2.4.2.5...4.2.0.2.4.7.5.4.2...', wave: 'triangle' },
    { root: 55, scale: [0, 2, 3, 7, 9], chords: [0, 5, 3, 10], lead: '4..2..0.2..4..5.7..5..4.2.0.2...', wave: 'square' },
    { root: 60, scale: [0, 3, 5, 7, 10], chords: [0, 8, 3, 10], lead: '7.5.4.5.2.4.0...2.4.5.7.8.7.5.4.', wave: 'triangle' },
  ];
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  class Sound {
    constructor() { this.ctx = null; this.on = true; this.next = 0; this.tune = TUNES[0]; }
    unlock() {
      if (!this.ctx) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        this.ctx = new C();
        this.master = this.ctx.createGain(); this.master.gain.value = this.on ? .5 : 0;
        const squash = this.ctx.createDynamicsCompressor();
        this.master.connect(squash); squash.connect(this.ctx.destination);
        const n = this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * .4, this.ctx.sampleRate), d = n.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    }
    mute(off) { this.on = !off; if (this.ctx) this.master.gain.setTargetAtTime(off ? 0 : .5, this.ctx.currentTime, .02); }
    tone(f, at, dur, { wave = 'sine', vol = .2, to = f } = {}) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = wave; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur);
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + .006); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
      o.connect(g); g.connect(this.master); o.start(at); o.stop(at + dur + .02);
    }
    hiss(at, dur, freq, vol) {
      const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = .8;
      g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
      s.connect(f); f.connect(g); g.connect(this.master); s.start(at); s.stop(at + dur);
    }
    start(course, beat) { this.tune = TUNES[course % TUNES.length]; this.next = Math.ceil(beat * 4); }
    /* Call every frame while the belt runs: queues the sixteenth notes due in the next moment. */
    music(beat, bpm) {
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
    fx(name, mine = true) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime, v = mine ? 1 : .25;
      if (name === 'jump') this.tone(320, t, .16, { to: 780, vol: .22 * v });
      if (name === 'crouch') this.tone(300, t, .12, { to: 150, vol: .24 * v, wave: 'triangle' });
      if (name === 'dodge' && mine) this.tone(1320, t, .09, { vol: .08 });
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
