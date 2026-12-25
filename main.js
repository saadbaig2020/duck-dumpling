/* Screens, touch input and the frame loop. Joins the match, controllers, sound and stage together. */
{
  const $ = id => document.getElementById(id), { Match, COURSES, TICK, HEARTS, rng } = Sim;
  const CAST = [{ id: 'pip', name: 'Pip', c: '#f2b631' }, { id: 'nori', name: 'Nori', c: '#2f8a55' }, { id: 'bao', name: 'Bao', c: '#c98a45' }];
  // Chance of fumbling [at the start, at full speed]. Nori jumps better, Bao ducks better.
  const BOTS = [
    [{ slipJump: [0.0125, 0.049], slipDuck: [0.018, 0.06] }, { slipJump: [0.018, 0.06], slipDuck: [0.0125, 0.049] }],
    [{ slipJump: [0.01, 0.042], slipDuck: [0.0145, 0.054] }, { slipJump: [0.0145, 0.054], slipDuck: [0.01, 0.042] }],
    [{ slipJump: [0.008, 0.0395], slipDuck: [0.012, 0.051] }, { slipJump: [0.012, 0.051], slipDuck: [0.008, 0.0395] }],
  ];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LEAD = 2600;                                              // ms from Start to Go online: three counts plus time for the message to arrive
  const KEY = 'duck-dumpling-1';
  let save = { open: 0, course: 0, best: [0, 0, 0], sound: true, hand: '' };   // hand: '' for both thumbs, or 'left' / 'right'
  try { Object.assign(save, JSON.parse(localStorage.getItem(KEY))); } catch (e) {}
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

  const form = $('sign'); let solo = save.course;                 // solo = the course picked for freeplay
  const stage = new Stage($('view')), sound = new Sound(), touch = new Controllers.TouchController();
  let mode = 'title', playing = 0, match = null, drivers = [], beat = 0, debt = 0, wait = 0, count = 0, winner = -1, after = 0, streakTimer = 0, goTimer = 0, comboTimer = 0;
  // me = this phone's dumpling: always Pip alone, any of the three with friends. room and sync only exist online.
  let me = 0, room = null, sync = null, humans = [0], ended = null, asked = '', free = false;
  const scores = new Scores(/(^|\.)github\.io$|^localhost$/.test(location.hostname));
  const HOME = 'https://saadbaig2020.github.io/duck-dumpling/', online = /(^|\.)github\.io$|^localhost$/.test(location.hostname);
  const who = i => i === me ? 'You' : CAST[i].name;
  sound.mute(!save.sound);

  const heart = full => `<svg class="${full ? '' : 'x'}" viewBox="0 0 24 22"><path d="M12 21C4 15 1 11 1 7a6 6 0 0 1 11-3.3A6 6 0 0 1 23 7c0 4-3 8-11 14z"/></svg>`;
  const seating = () => match.players.filter(p => !p.absent).map(p => p.i).sort((a, b) => (b === me) - (a === me));    // this phone's own player first
  function cards() { $('cards').innerHTML = seating().map(i => `<div class="p${i === me ? ' me' : ''}" id="p${i}" style="--c:${CAST[i].c}"><b><i class="f${i}"></i>${i === me ? `<em id="s${i}">0</em>` : CAST[i].name}</b><div class="r"><div class="h" id="h${i}"></div>${i === me ? '<small>You</small>' : `<em id="s${i}">0</em>`}</div></div>`).join('') + (free ? `<div class="p goal"><b>To beat</b><div class="r"><em>${scores.best(playing) || '–'}</em></div></div>` : ''); points = [0, 0, 0]; $('combo').textContent = ''; }
  /* One point per dodge, for everyone. */
  let points = [0, 0, 0];
  function score() {
    for (const p of match.players) if (p.dodged !== points[p.i]) {
      const el = $('s' + p.i), up = p.dodged > points[p.i]; el.textContent = points[p.i] = p.dodged;
      if (up && p.i === me && !calm && el.animate) el.animate([{ transform: 'scale(1.45)' }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    }
  }
  /* Streak callouts live in the strip of sky under the score cards, and the rest of the show is at the edges of the screen, so the belt stays clear. */
  const PRAISE = ['Tasty!', 'Sizzling!', 'Steaming!', 'Unstoppable!', 'Legendary!'], TINT = ['#ffcf5a', '#ff9a3d', '#ff7ac0', '#b98cff', '#5cf0c0'];
  function combo(n) {
    const k = Math.min(4, n / 5 - 1), box = $('combo'), glow = $('glow'); $('streak').textContent = '';
    for (const el of [box, glow]) el.style.setProperty('--c', TINT[k]);
    box.innerHTML = `<b>${n}</b><span>in a row<i>${PRAISE[k]}</i></span>${'<u></u>'.repeat(calm ? 0 : 8 + k * 2)}`; comboTimer = 1.15; sound.fx('streak', k);
    if (calm || !box.animate) return;
    box.animate([{ transform: 'scale(.3) rotate(-9deg)', opacity: 0 }, { transform: 'scale(1.18) rotate(3deg)', opacity: 1, offset: .16 }, { transform: 'scale(1) rotate(-2deg)', offset: .28 }, { transform: 'scale(1.03) rotate(-2deg)', opacity: 1, offset: .8 }, { transform: 'translateY(-14px) scale(.9)', opacity: 0 }], { duration: 1150, easing: 'ease-out', fill: 'forwards' });
    box.querySelectorAll('u').forEach((u, i, all) => {
      const side = i % 2 ? 1 : -1, far = 95 + i / all.length * 75;
      u.animate([{ transform: 'translate(0,0) scale(1.4)' }, { opacity: 1, offset: .6 }, { transform: `translate(${side * far}px,${(i * 37 % 60) - 34}px) rotate(${side * 240}deg) scale(.5)`, opacity: 0 }], { duration: 650 + i * 25, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' });
    });
    glow.animate([{ opacity: 0 }, { opacity: .55 + k * .1, offset: .15 }, { opacity: 0 }], { duration: 700 });
  }
  $('hud').innerHTML = '<div id="cards"></div><button id="pause" aria-label="Pause"><svg viewBox="0 0 18 18"><path d="M3 1h4v16H3zM11 1h4v16h-4z"/></svg></button>';
  const hearts = i => { const n = match.players[i].hearts; $('h' + i).innerHTML = Array.from({ length: HEARTS }, (_, k) => heart(k < n)).join(''); $('p' + i).classList.toggle('out', !n); };

  function show(name) {
    closeSettings(); mode = name; if (name !== 'play') sound.hush();
    $('title').hidden = name !== 'title'; $('end').hidden = name !== 'end'; $('stop').hidden = name !== 'pause'; $('table').hidden = name !== 'table'; $('solo').hidden = name !== 'solo';
    $('hud').hidden = $('pads').hidden = !['count', 'play', 'pause'].includes(name); $('streak').hidden = $('combo').hidden = name !== 'play';
    if (name !== 'count') $('big').textContent = '';
  }
  function title() {
    leave(); $('end').classList.remove('free'); $('courses').innerHTML = COURSES.map((c, i) => `<button data-i="${i}" class="c${i}" aria-pressed="${i === save.course}" ${i > save.open ? 'disabled' : ''}>${c.name}<small>${i > save.open ? 'Locked' : save.best[i] ? 'Best ' + save.best[i] : 'New'}</small></button>`).join('');
    $('note').textContent = save.open < 2 ? `${COURSES[save.course].note} Win to open ${COURSES[save.open + 1].name}.` : COURSES[save.course].note;
    $('sound').setAttribute('aria-pressed', save.sound);
    free = false; me = 0; humans = [0]; stage.seat(0); stage.setCourse(save.course); stage.reset(); match = null; winner = -1; show('title');
  }
  function ready(course) {                                       // shared by both kinds of match
    touch.clear(); lift(); beat = 0; debt = 0; count = 3; wait = .1; winner = -1; after = 0; streakTimer = 0; goTimer = 0; cue('');
    playing = course; stage.seat(me, seating()); stage.setCourse(course); stage.reset(); cards(); seating().forEach(hearts); $('streak').textContent = '';
    show('count');
  }
  function begin() {
    leave(); free = false; me = 0; humans = [0];
    const seed = Math.random() * 2 ** 31 | 0, bots = BOTS[save.course];
    match = new Match({ seed, course: save.course, players: CAST });
    drivers = [touch, ...bots.map((b, i) => new Controllers.BotController({ rand: rng(seed + 11 + i), ...b }))];
    ready(save.course);
  }

  /* Freeplay: one dumpling, three hearts, and the belt until you lose. Every course is open. */
  function practise() {
    leave(); free = true; me = 0; humans = [0];
    match = new Match({ seed: Math.random() * 2 ** 31 | 0, course: solo, players: CAST.slice(0, 1), solo: true });
    drivers = [touch]; ready(solo);
  }
  function freeplay() {
    leave(); free = true; me = 0; match = null; winner = -1; stage.seat(0, [0]); stage.setCourse(solo); stage.reset();
    $('levels').innerHTML = COURSES.map((c, i) => `<button data-i="${i}" class="c${i}" aria-pressed="${i === solo}">${c.name}<small>${scores.best(i) ? 'Best ' + scores.best(i) : 'New'}</small></button>`).join('');
    show('solo'); board($('board'), solo); sign($('soloname'));
  }
  /* A leaderboard. Shows what this phone knows at once, then the shared list when it arrives. */
  let asking = 0;
  function rows(el, list, fresh) {
    const head = document.createElement('p'), ol = document.createElement('ol'), all = list.you && list.you.rank > list.top.length ? [...list.top, { ...list.you, me: true, last: true }] : list.top;
    head.textContent = list.shared ? 'Everyone’s best' : scores.shared ? 'Best runs on this phone. The shared list can’t be reached right now.' : 'Best runs on this phone';
    for (const r of all) {
      const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span'), c = document.createElement('span');
      a.textContent = r.rank; b.textContent = r.me ? `${r.name} (you)` : r.name; c.textContent = r.score;   // names come from other people, so only ever as text
      li.className = (r.me || fresh && r.at === fresh ? 'me' : '') + (r.last ? ' last' : ''); li.append(a, b, c); ol.append(li);
    }
    if (!all.length) head.textContent = list.shared ? 'Nobody has a score here yet. Be the first!' : 'No runs here yet. Set the first score!';
    el.replaceChildren(head, ol);
  }
  function board(el, course, fresh) {
    const turn = ++asking; if (!scores.shared) return rows(el, scores.local(course), fresh);
    if (scores.cache[course]) rows(el, scores.cache[course]); else { el.innerHTML = '<p>Fetching the leaderboard…</p>'; }
    scores.load(course).then(l => { if (turn === asking) rows(el, l); }, () => { if (turn === asking) rows(el, scores.local(course), fresh); });
  }
  /* One small form for the leaderboard name, used by whichever card is open. */
  function sign(slot, open) {
    const f = $('sign'); slot.append(f); f.hidden = !scores.shared; f.classList.toggle('done', !!scores.name && !open);
    $('called').textContent = scores.name; $('name').value = scores.name;
  }
  function finishFree() {
    const p = match.players[0], old = scores.best(playing), record = scores.add(playing, p.dodged, match.time), at = Math.max(0, ...scores.data.runs[playing].map(r => r.at));
    $('verdict').textContent = record && old ? 'New high score!' : `${p.dodged} point${p.dodged === 1 ? '' : 's'}`;
    $('detail').textContent = record && old ? `${p.dodged} points in ${COURSES[playing].name}, up from ${old}.` : `${COURSES[playing].name}, with ${p.best} in a row.${old && !record ? ` Your best is ${old}.` : ''}`;
    winner = record ? 0 : -1; sound.fx(record ? 'win' : 'lose'); stage.reset(); match = null; $('end').classList.add('free');
    $('again').textContent = 'Try again'; $('again').disabled = false; $('next').textContent = 'Back'; $('next').dataset.go = '';
    show('end'); board($('score'), playing, at); sign($('endname'));
  }

  /* Settings open over whatever is on screen, and show the real buttons where they will be. */
  function hand() {
    $('pads').className = save.hand ? 'one ' + save.hand : '';
    for (const b of $('hands').children) b.setAttribute('aria-pressed', b.dataset.hand === save.hand);
    $('handnote').textContent = save.hand ? 'Slide your thumb between the buttons, or tap near them.' : 'Duck on the left, jump on the right.';
    $('soundset').setAttribute('aria-pressed', save.sound); $('soundset').textContent = save.sound ? 'On' : 'Off';
  }
  function settings() { $('gearslot').append($('controls')); hand(); $('settings').hidden = $('pads').hidden = false; document.body.classList.add('setting'); }
  function closeSettings() { $('settings').hidden = true; document.body.classList.remove('setting'); $('pads').hidden = !['count', 'play', 'pause'].includes(mode); }

  /* Playing with friends. The table screen has three faces: open or join, a friend's invite, and the waiting room. */
  function leave() { sitting++; if (room) { room.close(); room = null; } sync = null; }
  function table(face, note = '') {
    free = false; $('end').classList.remove('free');
    if (mode !== 'table') { match = null; sync = null; winner = -1; stage.reset(); }
    $('table').dataset.face = face; $('problem').textContent = note; show('table'); if (face === 'wait') seats();
  }
  const SAY = {
    connecting: 'Setting the table…', offline: 'Can’t reach the internet meeting point. Trying again…', unsupported: 'This browser can’t play online. Try Safari or Chrome.',
    finding: 'Looking for the table. Ask your friend to keep the game open on their phone.', busy: 'They’re in the middle of a match. You’ll sit down when it ends.',
    full: 'That table already has three players.', version: 'One of you has an older copy of the game. Refresh the page on both phones.',
    blocked: 'Your phones can’t reach each other yet. Check that your friend has the game open on their screen. Still trying…', none: 'No table with that code is open. Check the code, or ask your friend for a new invite.',
  };
  function seats() {
    if (!room) return;
    const sat = room.me >= 0, boss = sat && room.leader === room.me, n = room.seats.size, friends = sat ? room.others.length : 0, here = sat ? room.here : [], ready = here.length > 1;
    me = sat ? room.me : 0; stage.seat(me, friends === 1 ? [...room.seats.keys()] : undefined); if (mode === 'table') { stage.reset(); stage.setCourse(room.course); }
    $('code').textContent = room.code || '·····';
    $('seats').innerHTML = CAST.map((p, i) => `<li class="${sat && i === me ? 'me' : ''}" style="--c:${p.c}"><i class="f${i}"></i><span>${p.name}</span><span>${!sat ? '…' : i === me ? 'You' : room.seats.has(i) ? here.includes(i) ? 'Friend' : 'Away…' : !room.host ? 'Empty' : friends || i === 1 ? 'Waiting…' : 'One more friend'}</span></li>`).join('');
    $('menu').innerHTML = COURSES.map((c, i) => `<button data-i="${i}" class="c${i}" aria-pressed="${i === room.course}" ${boss && room.host ? '' : 'disabled'}>${c.name}</button>`).join('');
    $('seats').hidden = $('menu').hidden = !sat;
    $('invite').hidden = !room.host || n > 2; $('invite').disabled = room.state !== 'open'; $('invite').classList.toggle('alt', friends > 0);
    $('deal').hidden = !(boss && ready);
    $('hint').textContent = SAY[room.state] || (boss ? friends && !ready ? 'Your friend is away from the game for a moment.' : friends ? n > 2 ? 'Everyone is here.' : 'Start now, just the two of you, or invite one more friend.' : room.host ? 'Send the invite, then come back here.' : 'Your friends have left the table.' : here.includes(room.leader) ? `${CAST[room.leader].name} starts the match.` : `${CAST[room.leader].name} is away from the game for a moment, maybe sending an invite.`);
  }
  let sitting = 0;
  async function sit(code) {
    leave(); sound.unlock(); const turn = ++sitting; table('wait'); $('code').textContent = code || '·····'; $('hint').textContent = SAY.connecting; for (const id of ['seats', 'menu', 'invite', 'deal']) $(id).hidden = true; $('invite').disabled = true;
    const Kind = await Net.best(); if (turn !== sitting || mode !== 'table') return;
    const r = room = new Kind({
      status: () => { if (r === room) seats(); },
      table: () => { if (r !== room) return; if (mode === 'table') seats(); else if (mode === 'end') endButtons(); },
      message: (from, m) => { if (r === room) hear(from, m); },
      left: s => {
        if (r !== room) return;
        if (sync && (mode === 'play' || mode === 'count')) sync.drop(s);
        else if (s === 0 && room.orphan && mode === 'table' && !room.others.length) { leave(); table('open', 'Your friend closed the table.'); }
      },
    }, code);
    if (!code) r.course = save.course;
    table('wait');
  }
  function hear(from, m) {
    if (m.t === 'start' && from === room.leader && COURSES[m.course] && Number.isInteger(m.seed) && Array.isArray(m.seats) && m.seats.every(s => s === 0 || s === 1 || s === 2) && m.seats.includes(room.me) && m.lead > 0 && m.lead < 1e4)
      start(m.seed, m.course, m.seats, m.lead - Math.min(500, room.rtt(from) / 2));
    else if (m.t === 'at' && (!sync || match.over) && (sync ? sync.ended : ended)) room.send(sync ? sync.ended : ended, from);      // that phone missed the result
    else if (sync) sync.hear(from, m, performance.now());
  }
  function deal() {
    if (!room || room.leader !== room.me || room.here.length < 2) return;
    const m = { t: 'start', seed: Math.random() * 2 ** 31 | 0, course: room.course, seats: room.here.sort(), lead: LEAD };
    room.send(m); start(m.seed, m.course, m.seats, LEAD);
  }
  function start(seed, course, seated, lead) {
    me = room.me; humans = seated; ended = null; room.course = course; room.playing = true;
    for (const s of humans) if (room.seats.has(s)) room.seats.get(s).heard = performance.now();
    match = new Match({ seed, course, players: CAST, online: true, seats: humans });
    drivers = CAST.map((_, i) => i === me ? touch : new Controllers.BotController({ rand: rng(seed + 11 + i), ...BOTS[course][i ? i - 1 : 0] }));
    sync = new Sync({ room, match, me, humans, drivers, start: performance.now() + lead });
    ready(course);
  }
  function endButtons() {
    const again = $('again'), next = $('next'); again.disabled = false;
    if (!room) return;
    const friends = room.me >= 0 ? room.here.length - 1 : 0, boss = friends && room.leader === room.me;
    again.textContent = boss ? 'Play again' : friends ? `Waiting for ${CAST[room.leader].name}` : 'Back to the table'; again.disabled = !!friends && !boss;
    next.textContent = friends ? 'Back to the table' : 'Leave the table';
  }
  function cue(which) { $('jump').classList.toggle('cue', which === 'low'); $('duck').classList.toggle('cue', which === 'high'); }
  function finish() {
    if (free) return finishFree();
    $('end').classList.remove('free'); $('soloname').append(form);
    if (sync) return finishOnline();
    // If you are already out, play the rest instantly so you see the final places without waiting.
    while (!match.over) match.step(drivers.map((d, i) => i ? d.read(match.view(i)) : {}));
    const mine = match.players[0], course = save.course, best = mine.dodged > (save.best[course] || 0), opened = mine.place === 1 && course === save.open && save.open < 2;
    if (best) save.best[course] = mine.dodged;
    if (opened) save.open++;
    store(); winner = match.players.findIndex(p => p.place === 1);
    $('verdict').textContent = mine.place === 1 ? 'You win!' : `${CAST[winner].name} wins`;
    $('detail').textContent = opened ? `${COURSES[course + 1].name} is open.` : best ? `New best: ${mine.dodged} points in ${COURSES[course].name}.` : `You scored ${mine.dodged}, with ${mine.best} in a row.`;
    ranks();
    const go = mine.place === 1 && course < 2; $('next').textContent = go ? `Next: ${COURSES[course + 1].name}` : 'Choose a course'; $('next').dataset.go = go ? course + 1 : ''; $('again').textContent = 'Play again'; $('again').disabled = false;
    sound.fx(mine.place === 1 ? 'win' : 'lose'); stage.reset(); match = null; show('end');
  }
  function ranks() {
    $('ranks').innerHTML = match.players.filter(p => !p.absent).sort((a, b) => a.place - b.place).map(p => `<li class="${p.i === me ? 'me' : ''}" style="--c:${CAST[p.i].c}"><span>${p.place}</span><i class="f${p.i}"></i><span>${p.i === me ? `You (${CAST[p.i].name})` : CAST[p.i].name}</span><span>${p.left ? 'Left' : p.dodged + (p.dodged === 1 ? ' point' : ' points')}</span></li>`).join('');
  }
  function finishOnline() {
    const mine = match.players[me], first = match.players.filter(p => p.place === 1);
    winner = first.includes(mine) ? me : first[0].i;
    $('verdict').textContent = first.length > 1 && first.includes(mine) ? 'A tie!' : mine.place === 1 ? 'You win!' : `${CAST[winner].name} wins`;
    $('detail').textContent = first.length > 1 && first.includes(mine) ? 'You fell at the very same moment.' : `You scored ${mine.dodged}, with ${mine.best} in a row.`;
    ranks(); sound.fx(mine.place === 1 ? 'win' : 'lose'); stage.reset(); const gone = humans.filter(i => !sync.live.has(i)); match = null; ended = sync.ended || null; sync = null; gone.forEach(i => room.free(i)); room.rest(); $('next').dataset.go = ''; show('end'); endButtons();
  }
  function resume() { count = 3; wait = 0; show('count'); }   // a fresh countdown, so you are never dropped into a hit
  function pause() {
    $('stopped').textContent = sync ? 'Leave the match?' : 'Paused'; $('stopnote').textContent = sync ? humans.length > 2 ? 'Your friends keep playing without you.' : 'Your friend wins if you leave now.' : 'The belt is waiting for you.'; $('stopslot').append($('controls')); hand();
    if (sync) { $('stop').hidden = !$('stop').hidden; return; }  // friends keep playing, so online this only asks if you want to leave
    if (mode === 'play' || mode === 'count') { touch.clear(); lift(); show('pause'); }
  }

  function react(e) {
    stage.event(e, match);
    if (e.type === 'over') { if (!match.players[me].out) sound.fx('go'); } else sound.fx(e.type, e.i === me);
    if (e.type === 'hit' || e.type === 'out') {
      hearts(e.i); const el = $('p' + e.i); el.classList.add('ow'); setTimeout(() => el.classList.remove('ow'), 180);
      if (e.i === me && navigator.vibrate) navigator.vibrate(60);
      if (e.saved) { $('streak').textContent = 'Tie! Next slip decides it'; streakTimer = 2; }
      if (sync && !e.left && e.i === me && e.type === 'out' && !match.over) { $('streak').textContent = 'You’re out! Watch who lasts'; streakTimer = 3; }
      if (e.left) { $('streak').textContent = `${CAST[e.i].name} left the match`; streakTimer = 2.5; }
      if (!sync && e.i === me && e.type === 'out') after = 1.8;
    }
    if (e.type === 'dodge' && e.i === me && e.streak % (e.streak < 30 ? 5 : 10) === 0) combo(e.streak);
    if ((e.type === 'hit' || e.type === 'out') && e.i === me) $('combo').textContent = '';
    if (e.type === 'over') $('combo').textContent = '';
    if (e.type === 'over') after = Math.max(after, 2);
  }
  const pace = () => stage.slow > 0 && !stage.still && (!sync || match.over) ? .25 : 1;   // knockouts run in slow motion
  const painted = matchMedia('(max-aspect-ratio: 7/10)');        // tall screens show the title painting instead of the 3D scene
  function go() { show('play'); $('big').textContent = 'Go!'; sound.fx('go'); sound.start(playing, match.beat); goTimer = .7; }
  /* Online the match follows the shared clock, not this phone's frames. */
  function pump() {
    if (sync.run(performance.now())) return true;
    room.rest(false); table('wait', 'Your phone was away too long, so the others played on. You’re in the next one.'); return false;
  }
  setInterval(() => { if (document.hidden && sync) pump(); }, 250);
  function advance(dt) {
    if (mode === 'title' || mode === 'end' || mode === 'table' || mode === 'solo') beat += dt * 1.3;
    if (sync && !pump()) return;
    if (mode === 'count' && sync) {                              // the countdown is read off the shared clock
      const n = Math.ceil((sync.start - performance.now()) / 600);
      if (n < count + 1 && n > 0) { count = n - 1; $('big').textContent = n; sound.fx('tick'); }
      if (n <= 0) go();
    } else if (mode === 'count' && (wait -= dt) <= 0) {
      if (count) { $('big').textContent = count--; sound.fx('tick'); wait = .6; }
      else go();
    }
    if (mode === 'play') {
      const real = dt; dt *= pace(); debt += dt;
      if (sync) debt = 0; else while (debt >= TICK) { debt -= TICK; match.step(drivers.map((d, i) => d.read(match.view(i)))); }
      for (const e of match.drain()) react(e);
      score(); if (comboTimer > 0 && (comboTimer -= real) <= 0) $('combo').textContent = '';
      if (goTimer > 0 && (goTimer -= dt) <= 0) $('big').textContent = '';
      if (match.over) beat += dt * match.bpm / 60; else beat = match.beat;   // keep rolling after the last hit
      sound.music(beat, match.bpm * pace(), match.rushAt(match.beat) + (match.press - 1) * 3, pace() < 1);
      if (playing === 0 && match.beat < 20 && !match.players[me].out) {                            // teach with the first few obstacles
        const n = match.view(me).ahead[0], s = n && n.arrive - match.time; cue(n && s < .5 && s > -.1 ? n.kind : '');
      } else cue('');
      if (streakTimer > 0 && (streakTimer -= dt) <= 0) $('streak').textContent = '';
      if (after && (after -= real) <= 0) finish();
    }
  }
  const drawMode = () => mode === 'title' || mode === 'table' || mode === 'solo' ? 'title' : mode === 'end' ? 'done' : 'play';
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now;
    if (mode !== 'pause') { advance(dt); if (mode !== 'title' || !painted.matches) stage.draw(match, beat, dt, drawMode(), winner); }
    requestAnimationFrame(frame);
  }

  // Each half of the screen is a button, and every finger is tracked, so both thumbs can overlap.
  const fingers = new Map(), halves = { duck: 'crouch', jump: 'jump' };
  const press = (id, a, down) => { touch.set(a, down); $(id).classList.toggle('on', down); };
  function lift() { fingers.clear(); for (const id in halves) $(id).classList.remove('on'); }
  function steam(id) {                                                         // a puff escapes when a steamer is pressed
    if (calm) return;
    $(id).querySelectorAll('u').forEach((p, i) => p.animate && p.animate([
      { transform: 'translate(-50%,-50%) scale(.4)', opacity: .95 },
      { transform: `translate(calc(-50% + ${(i - 1.5) * 34}px),calc(-50% - ${58 + i % 2 * 22}px)) scale(1.5)`, opacity: 0 }], { duration: 480, easing: 'ease-out' }));
  }
  for (const id in halves) $(id).addEventListener('pointerdown', e => { e.preventDefault(); sound.unlock(); fingers.set(e.pointerId, id); press(id, halves[id], true); steam(id); });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => {
    const id = fingers.get(e.pointerId); sound.ctx && sound.unlock(); if (!id) return;
    fingers.delete(e.pointerId); if (![...fingers.values()].includes(id)) press(id, halves[id], false);
  });
  /* With one thumb you can slide from one button to the other without lifting. */
  addEventListener('pointermove', e => {
    const id = fingers.get(e.pointerId); if (!id || !save.hand) return;
    const line = $('duck').getBoundingClientRect().top, to = e.clientY < line - 8 ? 'jump' : e.clientY > line + 8 ? 'duck' : id;
    if (to === id) return;
    fingers.set(e.pointerId, to); if (![...fingers.values()].includes(id)) press(id, halves[id], false); press(to, halves[to], true); steam(to);
  });
  const keys = { ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'duck', KeyS: 'duck' };
  addEventListener('keydown', e => {
    if (e.code === 'Escape' && !$('settings').hidden) return closeSettings();
    if (e.code === 'Escape') return mode === 'pause' ? resume() : pause();
    if (e.target.tagName === 'INPUT') return;
    if (keys[e.code] && (mode === 'play' || mode === 'count')) { e.preventDefault(); if (!e.repeat) press(keys[e.code], halves[keys[e.code]], true); }
  });
  addEventListener('keyup', e => { if (keys[e.code]) press(keys[e.code], halves[keys[e.code]], false); });
  for (const t of ['touchmove', 'gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });

  $('courses').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) { save.course = +b.dataset.i; store(); title(); } };
  $('sound').onclick = () => { save.sound = !save.sound; store(); sound.unlock(); sound.mute(!save.sound); $('sound').setAttribute('aria-pressed', save.sound); };
  $('gear').onclick = settings;
  $('done').onclick = closeSettings;
  $('soundset').onclick = () => { $('sound').onclick(); hand(); };
  $('hands').onclick = e => { const b = e.target.closest('button'); if (b) { save.hand = b.dataset.hand; store(); hand(); } };
  $('play').onclick = () => { sound.unlock(); begin(); };
  $('again').onclick = () => { sound.unlock(); if (free) practise(); else if (!room) begin(); else if (room.me >= 0 && room.here.length > 1) deal(); else table('wait'); };
  $('next').onclick = () => {
    if (free) return freeplay();
    if (room) return room.me >= 0 && room.others.length ? table('wait') : title();
    const go = $('next').dataset.go; sound.unlock(); if (go) { save.course = +go; store(); begin(); } else title();
  };
  $('pause').onclick = pause;
  $('resume').onclick = () => { sound.unlock(); if (sync) $('stop').hidden = true; else resume(); };

  $('free').onclick = freeplay;
  $('go').onclick = () => { sound.unlock(); practise(); };
  $('levels').onclick = e => { const b = e.target.closest('button'); if (b) { solo = +b.dataset.i; freeplay(); } };
  $('rename').onclick = () => { sign($('sign').parentNode, true); $('name').focus(); };
  form.onsubmit = async e => {
    e.preventDefault(); if (!await scores.rename($('name').value)) return $('name').focus();
    $('name').blur(); const end = mode === 'end'; sign($('sign').parentNode); board(end ? $('score') : $('board'), end ? playing : solo);
  };
  $('friends').onclick = e => { if (online) { e.preventDefault(); table('open'); } };   // elsewhere it is a plain link to the public page
  $('friends').href = HOME + '#friends'; if (!online) $('friends').target = '_blank';
  $('host').onclick = () => sit();
  $('enter').onsubmit = e => { e.preventDefault(); const c = Net.clean($('typed').value); $('typed').blur(); if (c) sit(c); else $('problem').textContent = 'A table code is five letters.'; };
  $('accept').onclick = () => sit(asked);
  $('deal').onclick = () => { sound.unlock(); deal(); };
  $('menu').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled && room) { room.course = +b.dataset.i; room.tell(); seats(); } };
  $('invite').onclick = async () => {
    const url = (location.hostname === 'localhost' ? location.origin + location.pathname : HOME) + '#join-' + room.code, text = `Play Duck, Dumpling! with me. Table ${room.code}`;
    if (navigator.share) { try { await navigator.share({ title: 'Duck, Dumpling!', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); $('hint').textContent = 'Link copied. Paste it to your friend, then come back here.'; }
    catch (e) { $('hint').textContent = 'Ask your friend to open ' + url; }
  };
  for (const b of document.querySelectorAll('.home')) b.onclick = title;
  addEventListener('pagehide', () => { if (room) room.send({ t: 'bye' }); });
  function arrive() {                                              // opened from an invite, or from the copy inside Claude
    const h = location.hash, code = Net.clean((h.match(/^#join-(\w+)/i) || [])[1]);
    if (!online || !/^#(join-|friends)/i.test(h)) return;
    history.replaceState(null, '', location.pathname + location.search); leave();
    if (code) { asked = code; $('asked').textContent = code; table('asked'); } else table('open', /^#join/i.test(h) ? 'That invite is missing its code. Type it here instead.' : '');
  }
  addEventListener('hashchange', arrive);
  $('quit').onclick = () => free ? freeplay() : title();
  document.addEventListener('visibilitychange', () => { if (document.hidden) { sound.hush(); if (!sync) pause(); } });
  addEventListener('blur', () => { touch.clear(); lift(); });
  addEventListener('resize', () => stage.resize());

  addEventListener('load', () => COURSES.forEach((_, i) => sound.fetch(i)));   // after the pictures, so the title is never held up
  /* The web host lets phones keep an old copy for ten minutes. So ask what the newest build is, and if this is an older one, fetch it and start again.
     Only from the title screen, and only once per build, so it can never interrupt a match or loop. */
  async function update() {
    if (!window.BUILD || mode !== 'title' || document.hidden) return;
    try {
      const r = await fetch('version.txt', { cache: 'no-store' }), newest = r.ok ? (await r.text()).trim() : ''; let tried = ''; try { tried = sessionStorage.getItem('tried'); } catch (e) { return; }
      if (!/^[a-z0-9]{6,20}$/.test(newest) || newest === BUILD || tried === newest) return;
      sessionStorage.setItem('tried', newest); await fetch(location.pathname, { cache: 'reload' });
      if (mode === 'title') location.reload();
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', update); addEventListener('pageshow', update);
  if (!['left', 'right'].includes(save.hand)) save.hand = '';
  hand(); title(); arrive(); requestAnimationFrame(frame);
}
