/* A table for up to three phones. Two ways to connect, with the same face to the game:
   Relay passes everything through a small service (the Worker in the relay folder), which works on any network and keeps a phone's seat while it is away.
   Room links phones directly, and is only used while the relay can't be reached. It often fails between iPhones. */
/* Room: phones find each other through the free PeerJS meeting server and then talk directly.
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

  const SERVICE = 'https://duck-dumpling-relay-2.saadbaig.workers.dev', STALE = 5500;            // ms without a word from the relay before starting a fresh connection
  class Relay {
    constructor(on, code) {
      Object.assign(this, { on, code: code || '', me: code ? -1 : 0, course: 0, playing: false, closed: false, made: !code, seated: false, seats: new Map(), queue: [], tries: 0 });
      this.id = pick('abcdefghijkmnpqrstuvwxyz23456789', 20); this.state = 'connecting'; if (this.made) this.seats.set(0, this.seat());
      this.wake = () => { if (!document.hidden && !this.closed && performance.now() - this.last > 1500) this.dial(); };
      document.addEventListener('visibilitychange', this.wake); addEventListener('online', this.wake);
      this.beaten = performance.now(); this.timer = setInterval(() => this.beat(), 1000); this.dial();
    }
    seat(away = false) { return { heard: performance.now(), rtt: 0, away }; }
    status(name) { if (this.state !== name && !this.closed) { this.state = name; this.on.status(name); } }
    get others() { return [...this.seats.keys()].filter(s => s !== this.me); }
    get here() { return [...this.seats.keys()].filter(s => s === this.me || !this.seats.get(s).away); }      // seats whose phones are in the game right now
    get leader() { return Math.min(...this.seats.keys()); }
    get host() { return this.me >= 0 && this.leader === this.me; }                                            // whoever leads can invite and choose the course
    silent(s) { const q = this.seats.get(s); return q ? performance.now() - q.heard : Infinity; }
    rtt(s) { const q = this.seats.get(s); return q ? q.rtt : 0; }
    dial() {
      if (this.closed) return; clearTimeout(this.again); const old = this.ws; this.ws = null; if (old) old.close();
      if (this.made && !this.code) this.code = pick(LETTERS, SIZE);
      this.last = performance.now(); let ws; const url = `${root.RELAY || SERVICE}/table/${this.code}?id=${this.id}${this.made && !this.seated ? '&new=1' : ''}`.replace(/^http/, 'ws');
      try { ws = this.ws = new WebSocket(url); } catch (e) { return this.retry(); }
      ws.onmessage = e => { if (ws !== this.ws) return; this.last = performance.now(); let m; try { m = JSON.parse(e.data); } catch (x) { return; } this.hear(m); };
      ws.onclose = () => { if (ws === this.ws) { this.ws = null; this.retry(); } };
    }
    retry(wait) { if (this.closed) return; clearTimeout(this.again); this.tries++; if (this.tries > 2 && !wait) this.status('offline'); this.again = setTimeout(() => this.dial(), wait || Math.min(3000, 250 * 2 ** this.tries)); }
    hear(m) {
      if (m.t === 'no') {
        const ws = this.ws; this.ws = null; ws.close(); this.tries = 0;
        if (this.made && m.why === 'taken') { if (this.lost) { this.made = false; return this.dial(); } this.code = ''; return this.dial(); }     // someone else has this code
        if (this.made && m.why === 'none') { this.seated = false; this.lost = true; return this.dial(); }                                           // everyone left while this phone slept, so set the table again
        if (this.seated) { this.seated = false; this.me = -1; this.seats.clear(); }
        this.status(m.why === 'busy' || m.why === 'none' ? m.why : 'full'); return m.why === 'full' ? undefined : this.retry(AGAIN);
      }
      if (m.t === 'table' && Array.isArray(m.seats)) {
        const first = !this.seated, now = new Map(); this.tries = 0;
        for (const [s, away] of m.seats) if (s >= 0 && s < SEATS) { const q = this.seats.get(s) || this.seat(); q.away = !!away; now.set(s, q); }
        this.seats = now; this.me = m.you; this.seated = true;
        if (first && this.made && this.course) this.put({ t: 'course', c: this.course }); else if (m.course >= 0 && m.course < 3) this.course = m.course | 0;
        for (const x of this.queue.splice(0)) this.put(x);
        this.status(this.host ? 'open' : 'seated'); this.state = this.host ? 'open' : 'seated'; this.on.table();
      } else if (m.t === 'via' && this.seats.has(m.from) && m.m && typeof m.m === 'object') this.take(m.from, m.m);
      else if (m.t === 'left' && this.seats.delete(m.s)) { this.on.left(m.s); this.on.table(); }
    }
    take(from, m) {
      const q = this.seats.get(from); q.heard = performance.now(); q.away = false;
      if (m.t === 'ping') this.send({ t: 'pong', s: m.s }, from);
      else if (m.t === 'pong') { const r = performance.now() - m.s; if (r >= 0 && r < 5000) q.rtt = q.rtt ? q.rtt * .7 + r * .3 : r; }
      else this.on.message(from, m);
    }
    put(m) { if (this.ws && this.ws.readyState === 1 && this.seated) this.ws.send(JSON.stringify(m)); else if (this.playing && this.queue.length < 400 && m.t === 'to' && !/^p[io]ng$/.test(m.m.t)) this.queue.push(m); }
    send(m, to) { this.put({ t: 'to', to, m }); }
    tell() { this.put({ t: 'course', c: this.course }); }
    free() {}                                                    // the relay decides who keeps a seat
    beat() {
      const now = performance.now(); if (now - this.beaten > 3000) for (const q of this.seats.values()) q.heard = now;                                // this phone was asleep, so the silence was ours
      this.beaten = now; if (this.ws && now - this.last > (this.ws.readyState ? STALE : TRY)) return this.dial();
      if (this.odd = !this.odd) this.others.length ? this.send({ t: 'ping', s: now }) : this.put({ t: 'here' });      // every other second, to stay well inside the free plan
    }
    rest(done = true) { this.playing = false; if (done) this.put({ t: 'rest' }); }
    close() {
      if (this.closed) return; this.put({ t: 'bye' }); this.closed = true; clearInterval(this.timer); clearTimeout(this.again);
      document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake); const ws = this.ws; if (ws) setTimeout(() => ws.close(), 300);
    }
  }
  /* Picks the way to connect. Asked again until the relay has answered once. */
  let relay = null;
  async function best() {
    if (relay) return Relay; const stop = new AbortController(), t = setTimeout(() => stop.abort(), 4000);
    try { relay = (await (await fetch((root.RELAY || SERVICE) + '/', { signal: stop.signal, cache: 'no-store' })).json()).ok || null; } catch (e) {} clearTimeout(t);
    return relay ? Relay : Room;
  }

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
    get here() { return [...this.seats.keys()]; }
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
  root.Net = { best, clean, SIZE };
})(window);
