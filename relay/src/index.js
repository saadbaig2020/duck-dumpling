/* The meeting place for online matches of Duck, Dumpling!. Every table is one Durable Object that hands out seats and passes messages between phones.
   It knows nothing about the rules. A seat belongs to a random id made up by the phone, so a phone that drops off, or goes to another app to send an invite,
   gets the same seat back. */
import { DurableObject } from 'cloudflare:workers';

const SEATS = 3, AWAY = 5000, FORGET = 30 * 60000;                     // ms: silence before a player shows as away; an empty table is cleared after FORGET
const HOLD = [5 * 60000, 60000, 60000];                               // ms a silent player keeps each seat between matches: the host is often in another app, inviting
const BIG = 2000, FAST = 80, BACKLOG = 400;                           // characters in a message, messages a second from one phone, messages kept for a phone that is reconnecting

export class Table extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.heard = [0, 0, 0]; this.missed = [[], [], []]; this.rate = new Map(); this.shown = '';
    ctx.blockConcurrencyWhile(async () => { this.t = await ctx.storage.get('table') || { seats: [null, null, null], course: 0, playing: false }; const now = Date.now(); this.heard = this.t.seats.map(s => s ? now : 0); });
  }
  save() { return this.ctx.storage.put('table', this.t); }
  socket(s) { return this.ctx.getWebSockets().find(w => { const a = w.deserializeAttachment(); return a && a.live && this.t.seats[s] === a.id; }); }
  give(s, m) {
    const w = this.socket(s), text = JSON.stringify(m); if (w) { try { w.send(text); return; } catch {} }
    if (this.t.playing && this.t.seats[s] && m.t === 'via' && this.missed[s].length < BACKLOG) this.missed[s].push(text);
  }
  taken() { return this.t.seats.map((id, s) => id ? s : -1).filter(s => s >= 0); }
  tell(only) {
    const now = Date.now(), seats = this.taken().map(s => [s, now - this.heard[s] > AWAY || !this.socket(s) ? 1 : 0]), shown = JSON.stringify([seats, this.t.course]);
    if (only === undefined) this.shown = shown;
    for (const s of only === undefined ? this.taken() : [only]) this.give(s, { t: 'table', you: s, course: this.t.course, seats });
    return shown;
  }
  free(s) {
    if (!this.t.seats[s]) return; const w = this.socket(s); this.t.seats[s] = null; this.missed[s] = [];
    if (w) { const a = w.deserializeAttachment(); w.serializeAttachment({ ...a, live: false }); try { w.close(1000, 'left'); } catch {} }
    for (const o of this.taken()) this.give(o, { t: 'left', s });
  }
  /* Between matches, seats of players who stayed away too long open up again. */
  async sweep(limit) {
    const now = Date.now(); let changed = false;
    if (!this.t.playing) for (const s of this.taken()) if (now - this.heard[s] > (limit ?? HOLD[s])) { this.free(s); changed = true; }
    if (changed) await this.save();
    const was = this.shown, seats = this.taken().map(s => [s, now - this.heard[s] > AWAY || !this.socket(s) ? 1 : 0]); if (changed || JSON.stringify([seats, this.t.course]) !== was) this.tell();
  }

  async fetch(request) {
    const url = new URL(request.url), id = url.searchParams.get('id'), fresh = url.searchParams.get('new') === '1';
    const [phone, w] = Object.values(new WebSocketPair());
    const no = why => { w.accept(); w.send(JSON.stringify({ t: 'no', why })); w.close(1000, why); return new Response(null, { status: 101, webSocket: phone }); };
    let s = this.t.seats.indexOf(id);
    if (this.t.playing && this.taken().every(k => Date.now() - this.heard[k] > 15000)) this.t.playing = false;                // a match everybody dropped out of
    if (s < 0) {
      if (!this.t.playing) await this.sweep();
      const empty = !this.taken().length;
      if (fresh !== empty) return no(empty ? 'none' : 'taken');
      if (this.t.playing) return no('busy');
      s = this.t.seats.indexOf(null); if (s < 0) return no('full');
      this.t.seats[s] = id; if (empty) { this.t.course = 0; this.t.playing = false; } await this.save();
    }
    const old = this.socket(s); if (old) { old.serializeAttachment({ id: '', live: false }); try { old.close(1000, 'replaced'); } catch {} }
    this.ctx.acceptWebSocket(w); w.serializeAttachment({ id, live: true }); this.heard[s] = Date.now();
    this.tell(); for (const text of this.missed[s].splice(0)) w.send(text);
    await this.ctx.storage.deleteAlarm();
    return new Response(null, { status: 101, webSocket: phone });
  }
  async webSocketMessage(w, text) {
    const a = w.deserializeAttachment(), s = a && a.live ? this.t.seats.indexOf(a.id) : -1; if (s < 0 || typeof text !== 'string' || text.length > BIG) return;
    const now = Date.now(), sec = Math.floor(now / 1000), r = this.rate.get(s); if (!r || r.sec !== sec) this.rate.set(s, { sec, n: 1 }); else if (++r.n > FAST) return;
    let m; try { m = JSON.parse(text); } catch { return; } if (!m || typeof m !== 'object') return;
    this.heard[s] = now; const leader = Math.min(...this.taken());
    if (m.t === 'here' || m.t === 'to' && m.m && m.m.t === 'ping') { w.send('{"t":"ok"}'); await this.sweep(); }
    if (m.t === 'to' && m.m && typeof m.m === 'object') {
      if (m.m.t === 'start') { if (s !== leader) return; this.t.playing = true; this.missed = [[], [], []]; await this.save(); }
      for (const o of this.taken()) if (o !== s && (m.to === undefined || m.to === o)) this.give(o, { t: 'via', from: s, m: m.m });
    } else if (m.t === 'course' && s === leader && [0, 1, 2].includes(m.c)) { this.t.course = m.c; await this.save(); this.tell(); }
    else if (m.t === 'rest' && this.t.playing) { this.t.playing = false; this.missed = [[], [], []]; await this.save(); await this.sweep(5000); }
    else if (m.t === 'bye') { this.free(s); await this.save(); this.tell(); if (!this.taken().length) await this.ctx.storage.deleteAll(); }
  }
  async webSocketClose(w) { try { w.close(); } catch {} if (!this.ctx.getWebSockets().some(o => o !== w && o.readyState === 1)) await this.ctx.storage.setAlarm(Date.now() + FORGET); else if (!this.t.playing) this.tell(); }
  async webSocketError(w) { return this.webSocketClose(w); }
  async alarm() { if (this.ctx.getWebSockets().some(w => w.readyState === 1)) return; this.t = { seats: [null, null, null], course: 0, playing: false }; await this.ctx.storage.deleteAll(); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), allowed = env.ORIGINS.split(' '), origin = request.headers.get('origin'), headers = { 'access-control-allow-origin': allowed.includes(origin) ? origin : allowed[0], vary: 'origin', 'cache-control': 'no-store' };
    if (url.pathname === '/') return Response.json({ ok: true, game: 'Duck, Dumpling! relay' }, { headers });
    const code = (url.pathname.match(/^\/table\/([A-HJKMNP-Z]{5})$/) || [])[1];
    if (!code || !/^[a-z0-9]{20}$/.test(url.searchParams.get('id') || '')) return new Response('not found', { status: 404, headers });
    if (request.headers.get('upgrade') !== 'websocket') return new Response('websocket only', { status: 426, headers });
    if (!allowed.includes(origin)) return new Response('origin', { status: 403, headers });
    return env.TABLES.get(env.TABLES.idFromName(code)).fetch(request);
  },
};
