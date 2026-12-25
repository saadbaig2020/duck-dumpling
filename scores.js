/* Freeplay high scores. Every run is kept on this phone first; if there is a shared leaderboard, each course's best is sent there too,
   now or the next time it can be reached. Nothing else in the game talks to the score service. */
(function (root) {
  const SERVICE = 'https://duck-dumpling-scores.saadbaig.workers.dev', KEY = 'duck-dumpling-scores', KEEP = 10, WAIT = 6000;   // SERVICE is the address of the Worker in the scores folder
  const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';
  class Scores {
    constructor(shared) {
      this.url = shared ? root.SCORE_SERVICE || SERVICE : ''; this.cache = [null, null, null];
      const s = this.data = { id: '', name: '', runs: [[], [], []], sent: [0, 0, 0] };
      try { Object.assign(s, JSON.parse(localStorage.getItem(KEY))); } catch (e) {}
      if (!s.id) { s.id = Array.from(crypto.getRandomValues(new Uint8Array(20)), v => LETTERS[v % 36]).join(''); this.store(); }
    }
    store() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) {} }
    get shared() { return !!this.url; }
    get name() { return this.data.name; }
    best(course) { const r = this.data.runs[course][0]; return r ? r.score : 0; }
    /* Saves a finished run; true if it beats every earlier one on this phone. */
    add(course, score, time) {
      const record = score > this.best(course), runs = this.data.runs[course]; if (!score) return false;
      runs.push({ score, time: Math.round(time * 10) / 10, at: Date.now() }); runs.sort((a, b) => b.score - a.score || a.at - b.at); runs.length = Math.min(KEEP, runs.length);
      this.store(); return record;
    }
    async ask(path, body) {
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), WAIT);
      try { const r = await fetch(this.url + path, { signal: stop.signal, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) }); if (!r.ok) throw Object.assign(new Error('scores'), { status: r.status }); return await r.json(); }
      finally { clearTimeout(t); }
    }
    async rename(name) {
      name = String(name).normalize('NFC').replace(/[^\p{L}\p{N} ._'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12).trim(); if (!name) return false;
      this.data.name = name; this.data.sent = [0, 0, 0]; this.store(); return true;
    }
    /* This phone's own runs, in the same shape as the shared list. */
    local(course) { return { shared: false, top: this.data.runs[course].map((r, i) => ({ rank: i + 1, name: new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), score: r.score, me: false, at: r.at })), you: null }; }
    /* The shared list, after sending anything still waiting. Throws if the service can't be reached. */
    async load(course) {
      const { id, name, runs, sent } = this.data, best = runs[course][0]; let got;
      if (name && best && best.score > sent[course]) {
        try { got = await this.ask('/score', { id, name, course, score: best.score, time: best.time }); }
        catch (e) { if (e.status !== 400) throw e; }                                                     // refused for good, so stop asking
        sent[course] = best.score; this.store();
      }
      got = got || await this.ask(`/top?course=${course}&id=${id}`);
      return this.cache[course] = { shared: true, top: got.top, you: got.you };
    }
  }
  root.Scores = Scores;
})(window);
