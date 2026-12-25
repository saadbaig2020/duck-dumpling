/* Keeps one online match the same on every phone.
   Each phone runs the match on the same clock and seed. A phone decides the hits of its own player, so touch never lags, and tells the others.
   The referee is the lowest seat still connected: it also steers the bot, and names the places once one player is left. */
(function (root) {
  const TICK = root.Sim.TICK, GONE = 6000, BEAT = 400, LATE = 30;   // ms of silence before a player is out, ms between heartbeats, ticks of catching up during which touch is ignored
  const whole = n => Number.isInteger(n) && n >= 0 && n < 1e7;
  class Sync {
    constructor({ room, match, me, humans, drivers, start }) {
      Object.assign(this, { room, match, me, humans, drivers, start }); this.live = new Set(humans); this.known = [0, 0, 0]; this.sent = [0, 0, 0]; this.last = null; this.next = 0;
      this.hits = [];                                                // the latest hit of each player this phone decides, repeated with every heartbeat
      match.report = (p, id) => { const hit = { p: p.i, k: match.tick, id, h: p.hearts, d: p.dodged, b: p.best }; this.hits[p.i] = hit; room.send({ t: 'hit', ...hit }); };
      this.own();
    }
    get referee() { return Math.min(...this.live); }
    owner(i) { return this.humans.includes(i) ? i : this.referee; }
    own() { this.match.players.forEach((p, i) => { const mine = this.owner(i) === this.me; if (mine && p.remote) { p.inbox = []; p.slip = 0; this.sent[i] = -1; } p.remote = !mine; }); }
    /* Runs the match up to the shared clock. Returns false if this phone was asleep so long that the others have given up on it. */
    run(now) {
      if (this.last !== null && now - this.last > GONE && this.live.size > 1) return false;
      this.last = now; const m = this.match, target = Math.floor((now - this.start) / 1000 / TICK);
      while (m.tick < target && !m.over) {
        const asleep = target - m.tick > LATE;
        const inputs = m.players.map((p, i) => p.remote || p.out ? {} : i === this.me && asleep ? {} : this.drivers[i].read(m.view(i)));
        inputs.forEach((x, i) => {
          const bits = (x.jump ? 1 : 0) + (x.crouch ? 2 : 0);
          if (!m.players[i].remote && !m.players[i].out && bits !== this.sent[i]) { this.sent[i] = bits; this.room.send({ t: 'in', p: i, k: m.tick + 1, x: bits }); }
        });
        m.step(inputs);
      }
      if (!m.over && now >= this.next && m.tick > 0) { this.next = now + BEAT; const p = m.players[this.me]; this.room.send({ t: 'at', k: m.tick, d: p.dodged, b: p.best, z: this.hits.filter(Boolean) }); }
      for (const s of this.live) if (s !== this.me && this.room.silent(s) > GONE) this.drop(s);
      this.judge(); return true;
    }
    drop(s) { if (!this.live.delete(s)) return; this.match.leave(s, this.known[s]); this.own(); }
    hear(from, m, now) {
      if (!this.live.has(from) || this.match.over) return;
      if (m.t === 'at' && Array.isArray(m.z)) for (const h of m.z.slice(0, 3)) if (h) this.hear(from, { ...h, t: 'hit' }, now);
      const mine = whole(m.p) && m.p < 3 && this.owner(m.p) === from;
      if (whole(m.k)) this.known[from] = Math.max(this.known[from], m.k);
      if (m.t === 'in' && mine && whole(m.k)) this.match.receive(m.p, m.k, { jump: !!(m.x & 1), crouch: !!(m.x & 2) });
      else if (m.t === 'hit' && mine && whole(m.k) && whole(m.id) && whole(m.d) && whole(m.b) && whole(m.h) && m.h < 3) this.match.strike(m.p, { tick: m.k, id: m.id, hearts: m.h, dodged: m.d, best: m.b });
      else if (m.t === 'at' && whole(m.k)) {
        const p = this.match.players[from]; if (whole(m.d) && whole(m.b) && !p.out) { p.dodged = m.d; p.best = Math.max(p.best, m.b); }
        // If another phone is clearly ahead, its clock wins, so every belt shows the same moment.
        const ahead = m.k * TICK * 1000 + Math.min(500, this.room.rtt(from) / 2) - (now - this.start); if (ahead > 120 && ahead < 20000) this.start -= ahead;
      }
      else if (m.t === 'end' && from === this.referee && [m.w, m.d, m.b].every(a => Array.isArray(a) && a.length === 3 && a.every(whole)) && m.w.includes(1)) {
        this.match.players.forEach((p, i) => { p.dodged = m.d[i]; p.best = m.b[i]; }); this.match.finish(m.w);
      }
    }
    judge() {
      const m = this.match; if (m.over || this.me !== this.referee) return;
      const up = m.alive; if (up.length > 1) return;
      const last = Math.max(...m.players.map(p => p.outAt));
      if (up.some(p => p.remote && this.known[this.owner(p.i)] < last)) return;    // they may have fallen first and the news is still on its way
      const w = m.ranking(); this.ended = { t: 'end', w, d: m.players.map(p => p.dodged), b: m.players.map(p => p.best) }; this.room.send(this.ended); m.finish(w);
    }
  }
  root.Sync = Sync;
})(typeof window === 'undefined' ? Object.assign(module.exports, require('./sim.js')) : window);
