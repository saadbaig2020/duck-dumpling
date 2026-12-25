/* A table for up to three phones. Phones find each other through the free PeerJS meeting server and then talk directly.
   The host's phone hands out seats; every phone links to every other, so the match goes on if the host leaves.
   Nothing here knows the rules of the game: it moves small messages between seats. */
(function (root) {
  const PREFIX = 'duck-dumpling-', LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ', SIZE = 5, VERSION = 1, SEATS = 3;
  const TRY = 10000, AGAIN = 2500, QUIET = 10000;        // ms: one attempt to join, the wait between attempts, silence before a seat at the table is freed
  const pick = (from, n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), v => from[v % from.length]).join('');
  const clean = text => { const c = String(text || '').toUpperCase().replace(/[^A-Z]/g, ''); return c.length === SIZE && [...c].every(l => LETTERS.includes(l)) ? c : ''; };
  let library = null;
  const load = () => library = library || new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js'; s.onload = ok; s.onerror = () => { library = null; s.remove(); no(new Error('library')); }; document.head.append(s);
  });

  class Room {
    /* on: { status(name), table(), message(from, m), left(seat) }. With a code this phone joins that table, without one it opens a new one. */
    constructor(on, code) {
      Object.assign(this, { on, host: !code, code: code || '', me: code ? -1 : 0, course: 0, playing: false, orphan: false, closed: false });
      this.seats = new Map(); this.links = new Map(); this.trying = null; this.next = 0; this.missed = 0;
      if (this.host) this.seats.set(0, this.seat(''));
      this.state = 'connecting'; this.last = performance.now(); this.timer = setInterval(() => this.beat(), 1000); this.open();
    }
    seat(id) { return { id, heard: performance.now(), rtt: 0 }; }
    status(name) { if (this.state !== name && !this.closed) { this.state = name; this.on.status(name); } }
    get others() { return [...this.seats.keys()].filter(s => s !== this.me); }
    get leader() { return Math.min(...this.seats.keys()); }     // whoever may start a match: the host, or the next seat once the host is gone
    silent(s) { const q = this.seats.get(s); return q ? performance.now() - q.heard : Infinity; }
    rtt(s) { const q = this.seats.get(s); return q ? q.rtt : 0; }

    async open() {
      this.opening = true;
      try { await load(); } catch (e) { this.opening = false; this.status('offline'); return; }
      this.opening = false; if (this.closed) return;
      if (this.host) { if (!this.code) this.code = pick(LETTERS, SIZE); this.id = PREFIX + this.code; }
      else if (!this.id) this.id = PREFIX + 'guest-' + pick('abcdefghijkmnpqrstuvwxyz23456789', 14);
      if (this.host) this.seats.get(0).id = this.id;
      const peer = this.peer = new Peer(this.id, { debug: 0, ...root.PEER_OPTIONS });
      peer.on('open', () => { if (peer !== this.peer) return; if (this.host) { this.status('open'); this.tell(); } else { this.next = 0; this.beat(); } });
      peer.on('connection', c => this.wire(c));
      peer.on('error', e => {
        if (this.closed || peer !== this.peer) return;
        if (e.type === 'unavailable-id' && this.host && this.state !== 'open') { this.code = ''; peer.destroy(); this.open(); }   // someone else has this code
        else if (e.type === 'peer-unavailable') { if (this.me < 0 && this.trying) { this.trying = null; this.next = performance.now() + AGAIN; this.status('finding'); } }
        else if (e.type === 'browser-incompatible') this.status('unsupported');
        else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type) && !this.links.size) this.status('offline');
      });
    }
    wire(c) {
      c.on('open', () => {
        if (this.closed) return c.close();
        const old = this.links.get(c.peer); this.links.set(c.peer, c); if (old && old !== c) old.close();
      });
      c.on('data', m => { if (!this.closed && m && typeof m === 'object' && this.links.get(c.peer) === c) this.hear(c, m); });
      c.on('close', () => this.cut(c)); c.on('error', () => this.cut(c));
    }
    cut(c) {
      if (this.links.get(c.peer) !== c) return;
      this.links.delete(c.peer);
      if (this.host && !this.playing) this.free(this.seatOf(c.peer));
    }
    seatOf(id) { for (const [s, q] of this.seats) if (q.id === id) return s; return -1; }

    hear(c, m) {
      const from = this.seatOf(c.peer);
      if (this.host && m.t === 'hello') return this.greet(c, m, from);
      if (!this.host && c.peer === PREFIX + this.code) {
        if (m.t === 'no') { this.trying = null; this.next = performance.now() + (m.why === 'busy' ? AGAIN : Infinity); c.close(); return this.status(['busy', 'full', 'version'].includes(m.why) ? m.why : 'full'); }
        if (m.t === 'table') return this.sit(m);
        if (m.t === 'via' && this.seats.has(m.from) && m.m) return this.take(m.from, m.m);
      }
      if (from < 0) return;
      if (this.host && m.t === 'fwd') { const q = this.seats.get(m.to), l = q && this.links.get(q.id); this.seats.get(from).heard = performance.now(); if (l && l.open) l.send({ t: 'via', from, m: m.m }); return; }
      this.take(from, m);
    }
    take(from, m) {
      const q = this.seats.get(from); if (!q || from === this.me) return; q.heard = performance.now();
      if (m.t === 'ping') this.send({ t: 'pong', s: m.s }, from);
      else if (m.t === 'pong') { const r = performance.now() - m.s; if (r >= 0 && r < 5000) q.rtt = q.rtt ? q.rtt * .7 + r * .3 : r; }
      else if (m.t === 'bye') this.free(from);
      else this.on.message(from, m);
    }
    greet(c, m, from) {
      const no = why => c.send({ t: 'no', why });
      if (m.v !== VERSION) return no('version');
      if (this.playing) return no('busy');
      if (from < 0) { from = [1, 2].find(s => !this.seats.has(s)); if (!from) return no('full'); this.seats.set(from, this.seat(c.peer)); }
      this.seats.get(from).heard = performance.now(); this.tell(); this.on.table();
    }
    /* Host: tell everyone who sits where. */
    tell() { if (this.host) for (const s of this.others) this.send({ t: 'table', you: s, course: this.course, seats: [...this.seats].map(([k, q]) => [k, q.id]) }, s); }
    sit(m) {
      if (!Array.isArray(m.seats) || !(m.you > 0 && m.you < SEATS)) return;
      const now = new Map();
      for (const [s, id] of m.seats) if (s >= 0 && s < SEATS && typeof id === 'string') { const old = this.seats.get(s); now.set(s, old && old.id === id ? old : this.seat(id)); }
      this.seats = now; this.me = m.you; this.trying = null; this.missed = 0; this.seats.get(0).heard = performance.now();
      if (m.course >= 0 && m.course < 3) this.course = m.course | 0;
      for (const [s, q] of now) if (s && s < this.me && !this.links.has(q.id)) this.dial(q.id);   // guests also link to each other
      this.status('seated'); this.on.table();
    }
    dial(id) { if (!this.peer || this.peer.disconnected || this.peer.destroyed) return null; const c = this.peer.connect(id, { reliable: true, serialization: 'json' }); if (c) this.wire(c); return c; }
    seek(now) {
      const c = this.trying = this.dial(PREFIX + this.code); if (!c) return;
      this.until = now + TRY; c.on('open', () => c.send({ t: 'hello', v: VERSION }));
    }

    /* Direct if the two phones are linked, otherwise passed on by the host. */
    send(m, to) {
      for (const s of to === undefined ? this.others : [to]) {
        const q = this.seats.get(s), l = q && this.links.get(q.id), h = this.links.get(PREFIX + this.code);
        if (l && l.open) l.send(m); else if (!this.host && s && h && h.open) h.send({ t: 'fwd', to: s, m });
      }
    }
    free(s) {
      if (s < 0 || !this.seats.has(s) || s === this.me) return;
      const q = this.seats.get(s), l = this.links.get(q.id); this.links.delete(q.id); this.seats.delete(s); if (l) l.close();
      if (s === 0) this.orphan = true;
      this.on.left(s); this.tell(); this.on.table();
    }
    beat() {
      const now = performance.now(), p = this.peer;
      if (now - this.last > 3000) for (const q of this.seats.values()) q.heard = now;                 // this phone was asleep, so the silence was ours
      this.last = now;
      if (!p || p.destroyed) { if (!this.opening) this.open(); }
      else if (p.disconnected) { try { p.reconnect(); } catch (e) {} }                                // the meeting server hangs up on sleeping phones
      this.send({ t: 'ping', s: now });
      if (this.playing) return;
      if (this.host) { for (const s of this.others) if (this.silent(s) > QUIET || !this.links.has(this.seats.get(s).id)) this.free(s); return; }
      if (this.orphan) { for (const s of this.others) if (this.silent(s) > QUIET) this.free(s); return; }
      if (this.me >= 0 && (this.silent(0) > QUIET || !this.links.has(PREFIX + this.code))) { this.me = -1; this.trying = null; this.next = 0; this.status('finding'); }
      if (this.me >= 0) return;
      if (this.trying && this.state === 'connecting' && now > this.until - TRY + 3000) this.status('finding');
      if (this.trying && now > this.until) { this.trying.close(); this.trying = null; this.next = now + 1000; if (++this.missed > 1) this.status('blocked'); }
      if (!this.trying && now >= this.next) this.seek(now);
    }
    /* After a match: seats whose phones went quiet are cleared, and new guests may sit down again. */
    rest() { this.playing = false; this.beat(); }
    close() {
      if (this.closed) return; this.send({ t: 'bye' }); this.closed = true; clearInterval(this.timer);
      const p = this.peer; if (p) setTimeout(() => p.destroy(), 400);
    }
  }
  root.Net = { Room, clean, SIZE };
})(window);
