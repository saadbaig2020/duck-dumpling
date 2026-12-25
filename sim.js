/* Match rules. No drawing, sound, touch or bot code lives here.
   The match advances in fixed ticks from a seed plus one {jump, crouch} input per player per tick,
   so the same inputs always replay the same match.
   Online, every phone runs the whole match and decides only the hits of the players it owns; the rest arrive through receive(), strike(), leave() and finish(). */
(function (root) {
  const TICK = 1 / 120;
  const UNITS = 6.2;            // belt travel per beat at the start of a match
  const STRETCH = .56;          // at top speed the belt also covers this much more ground per beat; with the tempo rising 2.5 times, that makes 3.9 times the starting speed
  const JUMP_SLOW = 0.62, JUMP_FAST = 0.5, JUMP_HEIGHT = 1.6; // jumps get quicker as the belt speeds up, but stay as high
  // Past top speed the match never levels off: the tempo compounds by CREEP a second, and the ground covered per beat by a third of that.
  // Gaps, jumps and shutters all shorten with the tempo, so everything can still be cleared; only reactions run out.
  const CREEP = .003, GROUND = 1 / 3;
  const STAND = 1.25, CROUCH = 0.62;
  const LOW_TOP = 0.55, HIGH_BOTTOM = 0.85, HALF = 0.28, BODY = 0.28;
  const HEARTS = 3, SAFE_TIME = 1.3, BUFFER = 0.12, MIN_CROUCH = 0.16;
  const FLIP_BEATS = 2.4, FLIP_TIME = .8; // a shutter settles this long before it arrives, whichever is longer
  const REWIND = 150;           // ticks of a remote player's past kept, so an input that arrives late can still be applied when it happened
  const TIGHTEN = .2;           // at top speed these gaps shrink by this much
  // Fewest seconds from the end of one obstacle to the next, so that full speed stays possible to clear.
  const ROOM = { low: { low: .8, high: .52, flip: .8 }, high: { low: .42, high: .3, flip: .42 }, flip: { low: .8, high: .52, flip: .8 } };

  // A pattern is a list of [beat offset, kind, length in beats]. "at" is how far into a match it unlocks (0 to 1).
  const L = 'low', H = 'high', F = 'flip';
  const BASIC = [
    { at: 0, w: 3, p: [[0, L]] }, { at: 0, w: 3, p: [[0, H]] },
    { at: .12, w: 3, p: [[0, L], [2, H]] }, { at: .12, w: 3, p: [[0, H], [2, L]] },
    { at: .3, w: 2, p: [[0, L], [2, L]] }, { at: .3, w: 2, p: [[0, H], [1, L]] },
    { at: .5, w: 2, p: [[0, L], [1.5, H]] }, { at: .55, w: 2, p: [[0, H], [1, L], [2.5, H]] },
    { at: .7, w: 2, p: [[0, L], [2, H], [3, L]] },
  ];
  const TUNNELS = [
    { at: 0, w: 2, p: [[0, H, 1]] }, { at: .25, w: 3, p: [[0, L], [2, H, 1]] },
    { at: .35, w: 3, p: [[0, H, 1], [2, L]] }, { at: .6, w: 2, p: [[0, H, 1], [2, L], [3.5, H]] },
  ];
  const FLIPS = [
    { at: 0, w: 3, p: [[0, F]] }, { at: .25, w: 3, p: [[0, F], [2, F]] },
    { at: .5, w: 3, p: [[0, L], [2, F], [4, H]] },
  ];
  // climb = beats until top speed (about 20 seconds); ramp = beats until the hardest patterns and the shakiest bots.
  const COURSES = [
    { id: 'alley', name: 'Lantern Alley', note: 'Jump the chillies, duck the banners.', bpm: [96, 240], climb: 52, ramp: 126, patterns: BASIC },
    { id: 'harbour', name: 'Harbour Steam', note: 'Jump the crabs, duck the nets, and hold it in tunnels.', bpm: [106, 265], climb: 58, ramp: 134, patterns: BASIC.concat(TUNNELS) },
    { id: 'freezer', name: 'Snow Kitchen', note: 'Jump the peppermint, duck the ice. Rattling gates swap!', bpm: [114, 285], climb: 62, ramp: 141, patterns: BASIC.concat(TUNNELS, FLIPS) },
  ];

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  class Match {
    constructor({ seed = 1, course = 0, players, online = false, solo = false, seats = null }) {
      this.online = online; this.solo = solo;             // solo: one player, until the last heart is gone
      this.report = null;          // report(player, obstacle) is called for every hit this phone decides
      this.course = COURSES[course];
      this.rand = rng(seed);
      this.tick = 0; this.beat = 0; this.cursor = 7; this.nextId = 1;
      this.obstacles = []; this.events = []; this.over = false; this.lastPattern = null; this.tail = null;
      this.players = players.map((p, i) => ({
        i, id: p.id, y: 0, vy: 0, crouch: false, crouchFor: 0, buffer: 0, held: false, ducked: false, drop: false,
        hearts: HEARTS, safe: 0, out: false, place: 0, dodged: 0, streak: 0, best: 0, hits: {}, outAt: 0, left: false, remote: false, input: {}, inbox: [], log: [], slip: 0,
      }));
      if (seats) for (const p of this.players) if (!seats.includes(p.i)) Object.assign(p, { absent: true, out: true, outAt: -1, hearts: 0, place: 3 });   // an empty spot: nobody there at all
      this.fill();
    }
    get intensity() { return Math.min(1, this.beat / this.course.ramp); }
    rushAt(beat) { return Math.min(1, Math.max(0, beat) / this.course.climb); }   // 0 at the start, 1 at top speed
    /* 1 up to top speed, then growing exponentially with time (which is a straight line when counted in beats). */
    get creepPerBeat() { return CREEP * 60 / this.course.bpm[1]; }
    pressAt(beat) { return 1 + this.creepPerBeat * Math.max(0, beat - this.course.climb); }
    get press() { return this.pressAt(this.beat); }
    get jumpTime() { return (JUMP_SLOW + (JUMP_FAST - JUMP_SLOW) * this.rushAt(this.beat)) / this.press; }
    bpmAt(beat) { const [a, b] = this.course.bpm; return (a + (b - a) * this.rushAt(beat)) * this.pressAt(beat); }
    get bpm() { return this.bpmAt(this.beat); }
    get flipBeats() { return Math.max(FLIP_BEATS, FLIP_TIME * this.bpm / 60 / this.press); }
    /* How far the belt has moved by a given beat. Everything riding the belt is placed with this, so spacing grows with speed. */
    travel(beat) {
      const c = this.course.climb;
      if (beat <= 0) return UNITS * beat;
      if (beat < c) return UNITS * (beat + STRETCH * beat * beat / (2 * c));
      const beyond = (this.pressAt(beat) ** (1 + GROUND) - 1) / (this.creepPerBeat * (1 + GROUND));
      return UNITS * (c * (1 + STRETCH / 2) + (1 + STRETCH) * beyond);
    }
    get speed() { return this.bpm / 60 * UNITS * (1 + STRETCH * this.rushAt(this.beat)) * this.press ** GROUND; }
    get time() { return this.tick * TICK; }
    get alive() { return this.players.filter(p => !p.out); }

    fill() {
      while (this.cursor < this.beat + 14) {
        const k = Math.min(1, this.cursor / this.course.ramp);
        const open = this.course.patterns.filter(p => p.at <= k && p !== this.lastPattern);
        let r = this.rand() * open.reduce((s, p) => s + p.w, 0), pick = open[0];
        for (const p of open) { pick = p; if ((r -= p.w) < 0) break; }
        // The opening always teaches one jump and then one duck.
        if (this.nextId === 1) pick = BASIC[0]; else if (this.nextId === 2) pick = BASIC[1];
        this.lastPattern = pick;
        let slip = 0, beat = 0, end = 0;
        for (const [off, kind, len = 0] of pick.p) {
          beat = this.cursor + off + slip;
          // At high speed a beat is too short for some moves, so push the obstacle back by half beats, still in time.
          while (this.tail && (beat - this.tail.end) * 60 / this.bpmAt(beat) < ROOM[this.tail.kind][kind] * (1 - TIGHTEN * this.rushAt(beat)) / this.pressAt(beat)) { beat += .5; slip += .5; }
          this.tail = { kind, end: beat + len };
          const o = { id: this.nextId++, beat, len, skin: Math.floor(this.rand() * 3), kind, flip: false, scored: false };
          if (kind === F) { o.flip = true; o.kind = this.rand() < .5 ? L : H; }
          this.obstacles.push(o);
          end = off + slip + len;
        }
        this.cursor += end + (k < .3 ? 3 : k < .75 ? 2 : (this.rand() < .3 ? 3 : 2));
      }
    }
    /* What a shutter is showing right now; other obstacles never change. */
    shown(o) { return o.flip && o.beat - this.beat > this.flipBeats ? (o.kind === L ? H : L) : o.kind; }

    /* All that a controller may look at: what a person could see on the screen. */
    view(i) {
      const s = 60 / this.bpm;
      return {
        now: this.time, jumpTime: this.jumpTime, over: this.press, intensity: this.intensity, me: this.players[i],
        ahead: this.obstacles.filter(o => !o.scored).map(o => ({
          id: o.id, kind: this.shown(o), arrive: this.time + (o.beat - this.beat) * s, leave: this.time + (o.beat + o.len - this.beat) * s,
        })),
      };
    }

    step(inputs) {
      if (this.over) return;
      this.tick++;
      this.beat += TICK * this.bpm / 60;
      this.fill();
      for (const p of this.players) if (!p.out) { if (p.remote) this.follow(p); else this.move(p, inputs[p.i] || {}); }
      this.collide();
      while (this.obstacles.length && this.travel(this.beat) - this.travel(this.obstacles[0].beat + this.obstacles[0].len) > 12) this.obstacles.shift();
    }
    move(p, input) {
      if (input.jump && !p.held) p.buffer = BUFFER;
      p.held = !!input.jump;
      p.buffer = Math.max(0, p.buffer - TICK);
      p.safe = Math.max(0, p.safe - TICK);
      p.crouchFor = Math.max(0, p.crouchFor - TICK);
      const ground = p.y <= 0;
      if (ground || !input.crouch) p.drop = false; else if (!p.ducked) p.drop = true; // a new press in mid-air, not a thumb still resting on duck
      p.ducked = !!input.crouch;
      if (ground && p.buffer > 0) {
        p.jumpTime = this.jumpTime; p.vy = 4 * JUMP_HEIGHT / p.jumpTime; p.y = 1e-4; p.buffer = 0; p.crouch = false; p.crouchFor = 0;
        this.events.push({ type: 'jump', i: p.i });
      } else if (input.crouch) {
        if (!ground) { if (p.drop) p.vy = Math.min(p.vy, -17 * this.press); }   // ducking in the air drops you fast
        else { if (!p.crouch) { p.crouchFor = MIN_CROUCH / this.press; this.events.push({ type: 'crouch', i: p.i }); } p.crouch = true; }
      } else if (p.crouchFor <= 0) p.crouch = false;
      if (p.y > 0) {
        p.vy -= 8 * JUMP_HEIGHT / p.jumpTime ** 2 * TICK; p.y += p.vy * TICK;
        if (p.y <= 0) { p.y = 0; p.vy = 0; this.events.push({ type: 'land', i: p.i }); }
      }
    }
    /* Online: a player owned by another phone keeps its last known input until a new one arrives. */
    follow(p) {
      while (p.inbox.length && p.inbox[0].tick <= this.tick) p.input = p.inbox.shift().input;
      p.log.push({ tick: this.tick, was: Match.pose(p), input: p.input }); if (p.log.length > REWIND) p.log.shift();
      this.move(p, p.input); p.slip *= .93;
    }
    static pose(p) { const { y, vy, crouch, crouchFor, buffer, held, ducked, drop, jumpTime } = p; return { y, vy, crouch, crouchFor, buffer, held, ducked, drop, jumpTime }; }
    receive(i, tick, input) {
      const p = this.players[i]; if (p.out) return;
      if (tick > this.tick) { p.inbox.push({ tick, input }); return; }
      const from = p.log.findIndex(e => e.tick >= tick), was = Match.pose(p), safe = p.safe, heard = this.events.length;
      p.input = input; if (from < 0) return;
      Object.assign(p, p.log[from].was);                 // go back to that moment and play it again with the right input
      for (const e of p.log.slice(from)) { e.was = Match.pose(p); e.input = input; this.move(p, input); }
      p.safe = safe; this.events.length = heard; p.slip += was.y - p.y;   // the drawing slides over the correction instead of jumping
      if (p.y > 0 && was.y <= 0) this.events.push({ type: 'jump', i }); if (p.y <= 0 && was.y > 0) this.events.push({ type: 'land', i });
      if (p.crouch && !was.crouch) this.events.push({ type: 'crouch', i });
    }
    strike(i, { tick, id, hearts, dodged, best }) {
      const p = this.players[i]; if (p.out || p.hits[id]) return;   // hits are repeated in case one got lost
      Object.assign(p, { hearts, dodged, best, streak: 0, safe: Math.max(0, SAFE_TIME - (this.tick - tick) * TICK) }); p.hits[id] = true;
      if (!hearts) { p.out = true; p.outAt = tick; }
      this.events.push({ type: hearts ? 'hit' : 'out', i });
    }
    leave(i, tick) { const p = this.players[i]; p.left = true; if (p.out) return; p.out = true; p.outAt = tick; p.hearts = 0; this.events.push({ type: 'out', i, left: true }); }
    /* Places by who fell last; the same instant is split by dodges, then by best streak, then shared. */
    ranking() {
      const at = p => p.out ? p.outAt : Infinity, ahead = (a, b) => (a.absent || 0) - (b.absent || 0) || a.left - b.left || (at(a) === at(b) ? 0 : at(b) - at(a)) || b.dodged - a.dodged || b.best - a.best;
      return this.players.map(p => 1 + this.players.filter(q => ahead(q, p) < 0).length);
    }
    finish(places) {
      if (this.over) return;
      this.players.forEach((p, i) => { p.place = places[i]; if (!p.out && p.place > 1) { p.out = true; p.hearts = 0; this.events.push({ type: 'out', i }); } });
      this.over = true; this.events.push({ type: 'over' });
    }
    collide() {
      const struck = [], here = this.travel(this.beat);
      for (const o of this.obstacles) {
        if (o.scored) continue;
        const front = here - this.travel(o.beat) + HALF, back = here - this.travel(o.beat + o.len) - HALF;
        if (front < -BODY) break;
        if (back > BODY) {
          o.scored = true;
          for (const p of this.players) if (!p.out && !p.hits[o.id]) {
            p.dodged++; p.streak++; p.best = Math.max(p.best, p.streak);
            this.events.push({ type: 'dodge', i: p.i, streak: p.streak });
          }
          continue;
        }
        for (const p of this.players) {
          if (p.out || p.remote || p.hits[o.id]) continue;
          const touch = o.kind === L ? p.y < LOW_TOP : p.y + (p.crouch ? CROUCH : STAND) > HIGH_BOTTOM;
          if (!touch) continue;
          p.hits[o.id] = true;                             // passing through while safe earns no dodge
          if (p.safe <= 0) { p.by = o.id; struck.push(p); }
        }
      }
      if (!struck.length) return;
      if (this.online) {                                 // no sudden death: the phones compare the exact moment of each fall instead
        for (const p of struck) {
          p.streak = 0; p.safe = SAFE_TIME; p.hearts--; if (!p.hearts) { p.out = true; p.outAt = this.tick; }
          this.events.push({ type: p.hearts ? 'hit' : 'out', i: p.i }); if (this.report) this.report(p, p.by);
        }
        return;
      }
      const alive = this.alive, falling = struck.filter(p => p.hearts === 1);
      const suddenDeath = !this.solo && falling.length === alive.length; // never end with nobody left
      for (const p of struck) {
        p.streak = 0; p.safe = SAFE_TIME;
        if (!(suddenDeath && p.hearts === 1)) p.hearts--;
        this.events.push({ type: p.hearts ? 'hit' : 'out', i: p.i, saved: suddenDeath });
      }
      const gone = struck.filter(p => !p.hearts).sort((a, b) => a.dodged - b.dodged);
      gone.forEach((p, k) => { p.out = true; p.place = alive.length - k; });
      if (this.alive.length <= (this.solo ? 0 : 1)) {
        for (const p of this.alive) p.place = 1;
        this.over = true; this.events.push({ type: 'over' });
      }
    }
    drain() { const e = this.events; this.events = []; return e; }
  }
  root.Sim = { Match, COURSES, TICK, UNITS, HEARTS, rng };
})(typeof window === 'undefined' ? module.exports : window);
