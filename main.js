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
  const KEY = 'duck-dumpling-1';
  let save = { open: 0, course: 0, best: [0, 0, 0], sound: true };
  try { Object.assign(save, JSON.parse(localStorage.getItem(KEY))); } catch (e) {}
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

  const stage = new Stage($('view')), sound = new Sound(), touch = new Controllers.TouchController();
  let mode = 'title', match = null, drivers = [], beat = 0, debt = 0, wait = 0, count = 0, winner = -1, after = 0, streakTimer = 0, goTimer = 0;
  sound.mute(!save.sound);

  const heart = full => `<svg class="${full ? '' : 'x'}" viewBox="0 0 24 22"><path d="M12 21C4 15 1 11 1 7a6 6 0 0 1 11-3.3A6 6 0 0 1 23 7c0 4-3 8-11 14z"/></svg>`;
  $('hud').innerHTML = CAST.map((p, i) => `<div class="p${i ? '' : ' me'}" id="p${i}" style="--c:${p.c}"><b><i class="f${i}"></i>${i ? p.name : 'You'}</b><div class="h" id="h${i}"></div></div>`).join('')
    + '<button id="pause" aria-label="Pause"><svg viewBox="0 0 18 18"><path d="M3 1h4v16H3zM11 1h4v16h-4z"/></svg></button>';
  const hearts = i => { const n = match.players[i].hearts; $('h' + i).innerHTML = Array.from({ length: HEARTS }, (_, k) => heart(k < n)).join(''); $('p' + i).classList.toggle('out', !n); };

  function show(name) {
    mode = name;
    $('title').hidden = name !== 'title'; $('end').hidden = name !== 'end'; $('stop').hidden = name !== 'pause';
    $('hud').hidden = $('pads').hidden = !['count', 'play', 'pause'].includes(name); $('streak').hidden = name !== 'play';
    if (name !== 'count') $('big').textContent = '';
  }
  function title() {
    $('courses').innerHTML = COURSES.map((c, i) => `<button data-i="${i}" class="c${i}" aria-pressed="${i === save.course}" ${i > save.open ? 'disabled' : ''}>${c.name}<small>${i > save.open ? 'Locked' : save.best[i] ? 'Best ' + save.best[i] : 'New'}</small></button>`).join('');
    $('note').textContent = save.open < 2 ? `${COURSES[save.course].note} Win to open ${COURSES[save.open + 1].name}.` : COURSES[save.course].note;
    $('sound').setAttribute('aria-pressed', save.sound);
    stage.setCourse(save.course); stage.reset(); match = null; winner = -1; show('title');
  }
  function begin() {
    const seed = Math.random() * 2 ** 31 | 0, bots = BOTS[save.course];
    match = new Match({ seed, course: save.course, players: CAST });
    drivers = [touch, ...bots.map((b, i) => new Controllers.BotController({ rand: rng(seed + 11 + i), ...b }))];
    touch.clear(); beat = 0; debt = 0; count = 3; wait = .1; winner = -1; after = 0; cue('');
    stage.setCourse(save.course); stage.reset(); CAST.forEach((_, i) => hearts(i)); $('streak').textContent = '';
    show('count');
  }
  function cue(which) { $('jump').classList.toggle('cue', which === 'low'); $('duck').classList.toggle('cue', which === 'high'); }
  function finish() {
    // If you are already out, play the rest instantly so you see the final places without waiting.
    while (!match.over) match.step(drivers.map((d, i) => i ? d.read(match.view(i)) : {}));
    const me = match.players[0], course = save.course, best = me.dodged > (save.best[course] || 0), opened = me.place === 1 && course === save.open && save.open < 2;
    if (best) save.best[course] = me.dodged;
    if (opened) save.open++;
    store(); winner = match.players.findIndex(p => p.place === 1);
    $('verdict').textContent = me.place === 1 ? 'You win!' : `${CAST[winner].name} wins`;
    $('detail').textContent = opened ? `${COURSES[course + 1].name} is open.` : best ? `New best: ${me.dodged} dodged in ${COURSES[course].name}.` : `You dodged ${me.dodged}, with ${me.best} in a row.`;
    $('ranks').innerHTML = [...match.players].sort((a, b) => a.place - b.place).map(p => `<li class="${p.i ? '' : 'me'}" style="--c:${CAST[p.i].c}"><span>${p.place}</span><i class="f${p.i}"></i><span>${p.i ? CAST[p.i].name : 'You (Pip)'}</span><span>${p.dodged} dodged</span></li>`).join('');
    const go = me.place === 1 && course < 2; $('next').textContent = go ? `Next: ${COURSES[course + 1].name}` : 'Choose a course'; $('next').dataset.go = go ? course + 1 : '';
    sound.fx(me.place === 1 ? 'win' : 'lose'); stage.reset(); match = null; show('end');
  }
  function resume() { count = 3; wait = 0; show('count'); }   // a fresh countdown, so you are never dropped into a hit
  function pause() { if (mode === 'play' || mode === 'count') { touch.clear(); lift(); show('pause'); } }

  function react(e) {
    stage.event(e);
    if (e.type === 'over') { if (!match.players[0].out) sound.fx('go'); } else sound.fx(e.type, e.i === 0);
    if (e.type === 'hit' || e.type === 'out') {
      hearts(e.i); const el = $('p' + e.i); el.classList.add('ow'); setTimeout(() => el.classList.remove('ow'), 180);
      if (e.i === 0 && navigator.vibrate) navigator.vibrate(60);
      if (e.saved) { $('streak').textContent = 'Tie! Next slip decides it'; streakTimer = 2; }
      if (e.i === 0 && e.type === 'out') after = 1.8;
    }
    if (e.type === 'dodge' && e.i === 0 && e.streak % 5 === 0) { $('streak').textContent = `${e.streak} in a row`; streakTimer = 1.4; }
    if (e.type === 'over') after = Math.max(after, 2);
  }
  const pace = () => stage.slow > 0 && !stage.still ? .25 : 1;   // knockouts run in slow motion
  const painted = matchMedia('(max-aspect-ratio: 7/10)');        // tall screens show the title painting instead of the 3D scene
  function advance(dt) {
    if (mode === 'title' || mode === 'end') beat += dt * 1.3;
    if (mode === 'count' && (wait -= dt) <= 0) {
      if (count) { $('big').textContent = count--; sound.fx('tick'); wait = .6; }
      else { show('play'); $('big').textContent = 'Go!'; sound.fx('go'); sound.start(save.course, match.beat); goTimer = .7; }
    }
    if (mode === 'play') {
      const real = dt; dt *= pace(); debt += dt;
      while (debt >= TICK) { debt -= TICK; match.step(drivers.map((d, i) => d.read(match.view(i)))); }
      for (const e of match.drain()) react(e);
      if (goTimer > 0 && (goTimer -= dt) <= 0) $('big').textContent = '';
      if (match.over) beat += dt * match.bpm / 60; else beat = match.beat;   // keep rolling after the last hit
      sound.music(beat, match.bpm * pace());
      if (save.course === 0 && match.beat < 20) {                            // teach with the first few obstacles
        const n = match.view(0).ahead[0], s = n && n.arrive - match.time; cue(n && s < .5 && s > -.1 ? n.kind : '');
      } else cue('');
      if (streakTimer > 0 && (streakTimer -= dt) <= 0) $('streak').textContent = '';
      if (after && (after -= real) <= 0) finish();
    }
  }
  const drawMode = () => mode === 'title' ? 'title' : mode === 'end' ? 'done' : 'play';
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now;
    if (mode !== 'pause') { advance(dt); if (mode !== 'title' || !painted.matches) stage.draw(match, beat, dt, drawMode(), winner); }
    requestAnimationFrame(frame);
  }

  // Each half of the screen is a button, and every finger is tracked, so both thumbs can overlap.
  const fingers = new Map(), halves = { duck: 'crouch', jump: 'jump' };
  const sync = (id, a, down) => { touch.set(a, down); $(id).classList.toggle('on', down); };
  function lift() { fingers.clear(); for (const id in halves) $(id).classList.remove('on'); }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function steam(id) {                                                         // a puff escapes when a steamer is pressed
    if (calm) return;
    $(id).querySelectorAll('u').forEach((p, i) => p.animate && p.animate([
      { transform: 'translate(-50%,-50%) scale(.4)', opacity: .95 },
      { transform: `translate(calc(-50% + ${(i - 1.5) * 34}px),calc(-50% - ${58 + i % 2 * 22}px)) scale(1.5)`, opacity: 0 }], { duration: 480, easing: 'ease-out' }));
  }
  for (const id in halves) $(id).addEventListener('pointerdown', e => { e.preventDefault(); sound.unlock(); fingers.set(e.pointerId, id); sync(id, halves[id], true); steam(id); });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => {
    const id = fingers.get(e.pointerId); sound.ctx && sound.unlock(); if (!id) return;
    fingers.delete(e.pointerId); if (![...fingers.values()].includes(id)) sync(id, halves[id], false);
  });
  const keys = { ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'duck', KeyS: 'duck' };
  addEventListener('keydown', e => {
    if (e.code === 'Escape') return mode === 'pause' ? resume() : pause();
    if (keys[e.code] && (mode === 'play' || mode === 'count')) { e.preventDefault(); if (!e.repeat) sync(keys[e.code], halves[keys[e.code]], true); }
  });
  addEventListener('keyup', e => { if (keys[e.code]) sync(keys[e.code], halves[keys[e.code]], false); });
  for (const t of ['touchmove', 'gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });

  $('courses').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) { save.course = +b.dataset.i; store(); title(); } };
  $('sound').onclick = () => { save.sound = !save.sound; store(); sound.unlock(); sound.mute(!save.sound); $('sound').setAttribute('aria-pressed', save.sound); };
  $('play').onclick = $('again').onclick = () => { sound.unlock(); begin(); };
  $('next').onclick = () => { const go = $('next').dataset.go; sound.unlock(); if (go) { save.course = +go; store(); begin(); } else title(); };
  $('pause').onclick = pause;
  $('resume').onclick = () => { sound.unlock(); resume(); };
  $('quit').onclick = title;
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('blur', () => { touch.clear(); lift(); });
  addEventListener('resize', () => stage.resize());

  title(); requestAnimationFrame(frame);
}
