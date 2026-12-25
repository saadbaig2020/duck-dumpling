/* Draws the match with three.js. It only reads the match; nothing here can change who wins. */
(function (root) {
  const T = THREE, U = Sim.UNITS, LANES = [0, -1.8, 1.8], DUO = 1.15, BELT = 6.3;
  const LOOKS = [
    { sky: ['#2b2749', '#724a57'], fog: '#704b59', ground: '#7d5a66', belt: '#38204f', slat: '#4c2f68', rail: '#ffb648', stall: ['#c98a6a', '#b5735f', '#a8657a'], awn: ['#e0505a', '#ffe2c4'], lamp: '#ffd27a',
      backdrop: { src: 'market.jpg', w: 1493, h: 640, x: 755, y: 338, tall: 1, counters: [[142, 345, 282, 485], [1195, 370, 1295, 480], [505, 315, 590, 390], [1055, 340, 1150, 425]] }, light: ['#cdb8ff', '#ff9f7a', .66, '#ffdcae', .66], glow: 1 },
    { sky: ['#e8c5b6', '#f3d3ab'], fog: '#e6c8a8', ground: '#86a9ae', belt: '#1f5263', slat: '#2a6677', rail: '#c98a55', stall: ['#5f9d98', '#d9826b', '#e3b260'], awn: ['#5fa9a4', '#fff0da'], lamp: '#fff2b0',
      backdrop: { src: 'harbour.jpg', w: 1493, h: 640, x: 746, y: 277, tall: .82, counters: [[78, 350, 176, 432], [252, 322, 330, 392], [1337, 350, 1440, 432], [1192, 322, 1284, 392]] }, light: ['#fff3e6', '#d9a08a', .7, '#ffe3b8', .6], glow: .4 },
    { sky: ['#a7afd3', '#e8bfcd'], fog: '#d3c5d8', ground: '#e6deea', belt: '#2f3f78', slat: '#3e5190', rail: '#a56c48', stall: ['#8f5b3f', '#7c4d38', '#9c6646'], awn: ['#f0a3a8', '#fff6f0'], lamp: '#ffe9a6',
      backdrop: { src: 'snow.jpg', w: 1493, h: 640, x: 745, y: 358, tall: .9, counters: [[280, 392, 418, 462], [1088, 392, 1208, 462], [176, 365, 246, 452], [958, 392, 1030, 436]] }, light: ['#f4f0ff', '#c9a3b4', .68, '#ffe6cf', .58], glow: .55 },
  ];
  const RED = '#ff3148', REDD = '#c9152f', BLUE = '#1f6bff', BLUED = '#1349c4', CREAM = '#fff4dd', WOOD = '#d79a5b', WOODD = '#a96b38';
  // Colours follow the title painting: pale dough, told apart by what they wear.
  const DOUGH = [
    { skin: '#f5dfb4', fold: '#e6c78d', build: [1, 1] },
    { skin: '#ecdfb0', fold: '#d3c284', build: [1.07, .94] },
    { skin: '#f6d6b2', fold: '#e4b98a', build: [.96, 1.05] },
  ];
  const mats = {}, mat = (c, o) => mats[c + (o || '')] || (mats[c + (o || '')] = new T.MeshLambertMaterial(o ? { color: c, emissive: c, emissiveIntensity: o } : { color: c }));
  // Glossy surfaces: a highlight plus a warm edge light, so shapes stand off the dark street.
  const shine = {}, gloss = (c, edge = .35, glowing = 0) => shine[c] || (shine[c] = (() => {
    const m = new T.MeshPhongMaterial({ color: c, specular: '#5a4e48', shininess: 40, emissive: c, emissiveIntensity: glowing });
    m.onBeforeCompile = p => { p.fragmentShader = p.fragmentShader.replace('#include <dithering_fragment>',
      `#include <dithering_fragment>\n gl_FragColor.rgb += vec3(1., .82, .62) * ${edge.toFixed(2)} * pow(1. - saturate(dot(normalize(vViewPosition), normal)), 3.);`); };
    m.customProgramCacheKey = () => 'edge' + edge;
    return m;
  })());
  const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); return new T.CanvasTexture(c); };
  const soft = paint(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const star = paint(128, 128, x => { x.fillStyle = '#fff'; x.translate(64, 64); x.beginPath(); for (let i = 0; i < 20; i++) { const r = i % 2 ? 26 : 60, a = i * Math.PI / 10; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill(); });
  const tiles = paint(128, 64, x => { x.fillStyle = '#a8484f'; x.fillRect(0, 0, 128, 64); for (let i = 0; i < 8; i++) { x.fillStyle = '#c8625f'; x.fillRect(i * 16 + 2, 0, 8, 64); x.fillStyle = '#7b2f42'; x.fillRect(i * 16 + 13, 0, 3, 64); } x.fillStyle = 'rgba(70,20,45,.4)'; for (let j = 0; j < 4; j++) x.fillRect(0, j * 16 + 13, 128, 3); });
  tiles.wrapS = tiles.wrapT = T.RepeatWrapping; tiles.repeat.set(3, 1);
  const roofMat = new T.MeshLambertMaterial({ map: tiles });
  const puff = (map, color, opacity, add) => new T.Sprite(new T.SpriteMaterial({ map, color, opacity, transparent: true, depthWrite: false, fog: false, blending: add ? T.AdditiveBlending : T.NormalBlending }));
  /* Joins the still parts of a group into one mesh per material, which keeps phones fast. */
  function bake(g, shadow) {
    const by = new Map(); g.updateMatrixWorld(true); const inv = new T.Matrix4().copy(g.matrixWorld).invert(), kids = [];
    g.traverse(o => { if (o.isMesh) kids.push(o); });
    for (const o of kids) { const q = o.geometry.toNonIndexed().applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld)); by.has(o.material) || by.set(o.material, []); by.get(o.material).push(q); o.parent.remove(o); }
    for (const [m, list] of by) {
      const out = new T.BufferGeometry();
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const all = new Float32Array(list.reduce((n, q) => n + q.attributes[name].array.length, 0)); let at = 0;
        for (const q of list) { all.set(q.attributes[name].array, at); at += q.attributes[name].array.length; }
        out.setAttribute(name, new T.BufferAttribute(all, size));
      }
      const joined = new T.Mesh(out, m); joined.castShadow = !!shadow; g.add(joined);
    }
    return g;
  }
  const geo = {
    box: new T.BoxGeometry(1, 1, 1), ball: new T.SphereGeometry(1, 20, 14), tube: new T.CylinderGeometry(1, 1, 1, 20),
    cone: new T.ConeGeometry(1, 1, 18), ring: new T.TorusGeometry(1, .16, 8, 28),
  };
  const add = (to, g, m, x, y, z, sx, sy, sz, cast) => {
    const o = new T.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
    if (cast) o.castShadow = true;
    to.add(o); return o;
  };
  const ease = (a, b, dt, k) => a + (b - a) * (1 - Math.exp(-k * dt));

  function doughShape() {
    const g = new T.SphereGeometry(.66, 48, 32), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i) / .66, z = p.getZ(i);
      const a = Math.atan2(z, x), up = Math.max(0, y);
      const pleat = 1 + .13 * up * Math.cos(a * 11 + up * 2.5);           // folds that twist to the crown
      const pinch = 1 - .3 * up ** 4, belly = y < 0 ? 1.06 : 1;
      p.setXYZ(i, x * pleat * pinch * belly, y < 0 ? y * .5 + .5 : .5 + y * .6 + .1 * up ** 8, z * pleat * pinch * belly);
    }
    // Shade the creases between the pleats, fading out down the belly.
    const c = new Float32Array(p.count * 3), uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const y = 1 - 2 * (1 - uv.getY(i)), up = Math.max(0, Math.sin(y * Math.PI / 2)), a = Math.atan2(p.getZ(i), p.getX(i)), dip = Math.max(0, -Math.cos(a * 11 + up * 2.5)) * Math.min(1, up * 1.5);
      c.set([1 - .2 * dip, 1 - .33 * dip, 1 - .45 * dip], i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
  }
  const doughGeo = doughShape();

  const edge = new T.MeshBasicMaterial({ color: '#6b4030', side: T.BackSide });   // drawn outline, as in the painting
  function dumpling(k) {
    const d = DOUGH[k], g = new T.Group(), body = new T.Group(), dough = gloss(d.skin, .22, .06), folded = dough.clone(); g.add(body);
    folded.vertexColors = true; folded.onBeforeCompile = dough.onBeforeCompile; folded.customProgramCacheKey = () => 'folded';
    add(body, doughGeo, folded, 0, .1, 0, 1, 1, 1, true); add(body, doughGeo, edge, 0, .078, 0, 1.04, 1.035, 1.04);
    add(body, geo.ball, gloss(d.fold, .2, .1), 0, 1.18, 0, .17, .1, .17, true);
    for (const s of [-1, 1]) add(body, geo.ball, mat('#ffb3a6', .1), s * .41, .5, -.51, .1, .06, .05);
    // Arms swing from the shoulder.
    const arms = [-1, 1].map(s => {
      const a = new T.Group(); a.position.set(s * .6, .62, -.05); body.add(a);
      add(a, geo.ball, dough, s * .16, 0, 0, .22, .1, .11, true); add(a, geo.ball, dough, s * .36, 0, 0, .13, .13, .13, true); return a;
    });
    const ink = mat('#2a1730'), face = {}, look = n => { const f = new T.Group(); body.add(f); f.visible = false; return face[n] = f; };
    const arc = new T.TorusGeometry(.085, .026, 6, 14, Math.PI);
    const open = look('open'), shut = look('shut'), joy = look('joy'), dizzy = look('dizzy'), blink = look('blink');
    for (const s of [-1, 1]) {
      add(open, geo.ball, ink, s * .23, .66, -.6, .092, .135, .06);
      add(open, geo.ball, mat('#ffffff', .5), s * .23 + .03, .715, -.655, .036); add(open, geo.ball, mat('#ffffff', .5), s * .23 - .03, .62, -.657, .018);
      add(blink, geo.box, ink, s * .23, .65, -.63, .17, .03, .05);
      add(joy, arc, ink, s * .23, .63, -.64, 1);
      for (const k of [-1, 1]) { add(dizzy, geo.box, ink, s * .23, .66, -.645, .2, .045, .04).rotation.z = k * .8; add(shut, geo.box, ink, s * .23, .66 + k * .035, -.645, .15, .042, .04).rotation.z = s * k * .5; }
    }
    for (const s of [-1, 1]) add(open, geo.box, ink, s * .24, .86, -.55, .19, .035, .04).rotation.z = s * [.35, -.3, -.4][k]; // Pip worries, Nori scowls, Bao dares
    const red = mat('#a3203a'), say = {}, mouth = n => { const f = new T.Group(); body.add(f); f.visible = false; return say[n] = f; };
    add(mouth('small'), geo.ball, red, 0, .5, -.665, .075, .055, .04);
    add(mouth('wide'), geo.ball, red, 0, .47, -.655, .11, .13, .05); add(say.wide, geo.ball, mat('#ff8d95'), 0, .41, -.69, .07, .05, .03);
    add(mouth('sad'), arc, red, 0, .43, -.665, .8);
    const hat = new T.Group(); body.add(hat); let tails = null;
    if (k === 0) {                                                              // Pip: chef's hat, worn at an angle
      const white = gloss('#ffffff', .15, .12); hat.position.set(.2, 1.12, 0); hat.userData.tilt = -.3;
      add(hat, geo.tube, white, 0, .13, 0, .25, .32, .25, true); add(hat, geo.tube, mat('#e6d9d2'), 0, .02, 0, .262, .07, .262);
      for (let i = 0; i < 5; i++) add(hat, geo.ball, white, Math.cos(i * 1.257) * .2, .38, Math.sin(i * 1.257) * .2, .2, .18, .2, true); add(hat, geo.ball, white, 0, .5, 0, .24, .19, .24, true);
    }
    if (k === 1) {                                                              // Nori: seaweed scarf, knotted in front, tails flying behind
      const sea = gloss('#1f5a3a', .3, .1), dark = mat('#143d2a');
      const band = add(body, new T.TorusGeometry(.66, .1, 10, 36), sea, 0, .48, 0, 1.04, 1.04, 1.5, true); band.rotation.x = Math.PI / 2 - .26;
      add(body, geo.ball, dark, 0, .3, -.74, .13, .11, .09); for (const s of [-1, 1]) add(body, geo.cone, sea, s * .16, .2, -.74, .12, .3, .05, true).rotation.z = s * 2.3;
      tails = [-1, 1].map(s => { const q = new T.Group(); q.position.set(s * .12, .66, .68); body.add(q); add(q, geo.box, s < 0 ? sea : dark, 0, 0, .28, .17, .05, .56, true); return q; });
    }
    if (k === 2) {                                                              // Bao: bamboo steamer lid
      const cane = gloss('#dca561', .3, .1), rim = mat('#a86f38'); hat.position.set(0, 1.08, 0); hat.userData.tilt = .14;
      add(hat, geo.tube, cane, 0, .12, 0, .68, .22, .68, true); add(hat, geo.tube, mat('#efc583', .08), 0, .235, 0, .6, .02, .6);
      for (const y of [.02, .21]) { const q = add(hat, geo.ring, rim, 0, y, 0, .68, .68, .28); q.rotation.x = Math.PI / 2; }
      for (const x of [-.3, 0, .3]) add(hat, geo.box, rim, x, .25, 0, .03, .015, 1.1);
      add(hat, geo.ring, rim, 0, .25, 0, .13, .15, .4);
    }
    const feet = [-1, 1].map(s => add(g, geo.ball, gloss(d.fold, .2, .1), s * .27, .1, -.04, .17, .12, .23, true));
    return { g, body, feet, arms, hat, tails, hop: 0, flip: 0, hatHome: hat.position.clone(), face, say, yaw: 0, squash: 1, vs: 0, spin: 0, look: 0, fly: null };
  }

  /* Obstacles by course: 0 market, 1 harbour, 2 snow. Low ones stay red and high ones blue everywhere, so the rule never changes. */
  function lowThing(skin, course) {
    const g = new T.Group(), red = gloss(RED, .45, .3), dark = gloss(REDD, .45, .3), cream = mat(CREAM, .25);
    if (course === 1 && skin === 0) {                                           // a line of crabs
      for (let i = 0; i < 4; i++) {
        const x = -2.28 + i * 1.52; add(g, geo.ball, red, x, .3, 0, .5, .27, .34, true); add(g, geo.ball, gloss('#ff7d74', .3, .25), x, .22, .06, .44, .18, .31);
        for (const s of [-1, 1]) {
          add(g, geo.tube, dark, x + s * .15, .58, .12, .03, .16, .03); add(g, geo.ball, mat('#ffffff', .3), x + s * .15, .67, .13, .085); add(g, geo.ball, mat('#2a1730'), x + s * .15, .68, .2, .045);
          add(g, geo.ball, red, x + s * .6, .4, .16, .17, .14, .15, true); add(g, geo.cone, red, x + s * .57, .55, .16, .06, .2, .06).rotation.z = s * .35; add(g, geo.cone, red, x + s * .7, .53, .16, .05, .17, .05).rotation.z = -s * .35;
          for (const z of [-.16, 0, .16]) add(g, geo.box, dark, x + s * .47, .12, z, .3, .06, .06).rotation.z = -s * .5;
        }
      }
    } else if (course === 1 && skin === 1) {                                    // red crab traps
      for (let i = 0; i < 4; i++) {
        const x = -2.28 + i * 1.52, w = 1.36; add(g, geo.box, mat('#7a2030', .2), x, .27, 0, w - .12, .42, .52);
        for (const y of [.05, .52]) for (const z of [-.3, .3]) add(g, geo.box, red, x, y, z, w, .08, .08, true);
        for (let k = 0; k <= 5; k++) for (const z of [-.3, .3]) add(g, geo.box, red, x - w / 2 + k * w / 5, .28, z, .06, .5, .06, true);
        for (const k of [-.5, -.17, .17, .5]) add(g, geo.box, red, x + k * w * .96, .53, 0, .06, .06, .62);
        add(g, geo.box, red, x, .53, 0, w, .06, .06); add(g, geo.ball, cream, x, .56, .1, .15, .1, .15);
      }
    } else if (course === 2 && skin !== 1) {                                    // rolling peppermint log
      const at = (m, x, w, q) => { add(g, geo.tube, m, x, .29, 0, q, w, q, true).rotation.z = Math.PI / 2; };
      at(red, 0, 6, .29); for (let i = 0; i < 6; i++) at(cream, -2.5 + i, .24, .296);
      for (const s of [-1, 1]) { at(cream, s * 3.02, .1, .3); at(red, s * 3.08, .06, .2); }
      add(g, geo.box, mat('#fff', .4), 0, .56, .1, 5.6, .02, .05);
    } else if (course === 2) {                                                  // snowballs bundled up in red
      add(g, geo.box, red, 0, .07, 0, 6.1, .14, .6, true);
      for (let i = 0; i < 5; i++) {
        const x = -2.44 + i * 1.22; add(g, geo.ball, gloss('#ffffff', .2, .12), x, .3, 0, .46, .27, .36, true); add(g, geo.tube, red, x, .27, 0, .475, .15, .375, true);
        add(g, geo.ball, red, x, .47, 0, .33, .16, .27, true); add(g, geo.ball, cream, x, .64, 0, .1); add(g, geo.box, dark, x + .2, .2, .36, .14, .24, .05).rotation.z = .2;
      }
    } else if (skin === 1) {                                                           // tomato row
      for (let i = 0; i < 6; i++) { const x = -2.6 + i * 1.04; add(g, geo.ball, gloss(RED, .45, .3), x, .28, 0, .5, .3, .34, true); add(g, geo.cone, gloss('#2f9e44'), x, .59, 0, .17, .1, .17); }
    } else {                                                                    // one giant chilli
      const b = add(g, geo.tube, gloss(RED, .45, .3), -.3, .28, 0, .29, 5.1, .29, true); b.rotation.z = Math.PI / 2;
      const c = add(g, geo.cone, gloss(REDD, .45, .3), 2.8, .28, 0, .29, 1.1, .29, true); c.rotation.z = -Math.PI / 2;
      add(g, geo.ball, gloss('#2f9e44'), -2.9, .3, 0, .2, .33, .33, true);
      const s = add(g, geo.tube, gloss('#2f9e44'), -3.2, .4, 0, .07, .5, .07); s.rotation.z = 1;
      add(g, geo.box, mat('#ffb0ac', .4), -.3, .53, .1, 4.6, .03, .07);
      if (skin === 2) for (const x of [-1.9, 0, 1.6]) add(g, geo.tube, mat(CREAM, .25), x, .28, 0, .31, .18, .31).rotation.z = Math.PI / 2;
    }
    return g;
  }
  function posts(g, z, h) {
    for (const s of [-1, 1]) add(g, geo.box, mat(WOODD), s * 3.15, h / 2, z, .2, h, .2, true);
    add(g, geo.box, mat(WOOD), 0, h, z, 6.9, .2, .24, true);
  }
  function highThing(skin, len, course) {
    const g = new T.Group(), blue = mat(BLUE, .4), deep = mat(BLUED, .4), cream = mat(CREAM, .25), ice = gloss('#2f7dff', .7, .35);
    if (len) {                                                                  // steam tunnel
      const n = Math.round(len * 4);
      for (let i = 0; i <= n; i++) {
        const z = -i * len * U / n;
        add(g, geo.box, i % 2 ? cream : course === 2 ? ice : blue, 0, 1.0, z, 6.1, .16, .24, true);
        if (course === 1 && i % 2 === 0) for (const x of [-2.4, -.8, .8, 2.4]) add(g, geo.ball, cream, x, 1.04, z, .17, .17, .19); // net floats
        if (course === 2) for (let k = 0; k < 7; k++) { const h = .1 + (k * 3 + i) % 3 * .05; add(g, geo.ball, mat('#ffffff', .3), -2.7 + k * .9, 1.1, z, .4, h * .6, .17); }
        for (const s of [-1, 1]) add(g, geo.box, mat(WOODD), s * 3.15, .7, z, .16, 1.4, .16, true);
      }
      for (const s of [-1, 1]) add(g, geo.box, mat(WOOD), s * 3.15, 1.45, -len * U / 2, .24, .14, len * U + .5, true);
      return g;
    }
    posts(g, 0, 2.5);
    if (course === 2) for (let i = 0; i < 8; i++) add(g, geo.ball, mat('#ffffff', .25), -3.1 + i * .89, 2.6, 0, .55, .15 + i % 3 * .04, .24);
    if (course === 1 && skin === 0) {                                           // hanging fishing net with cork floats
      add(g, geo.box, deep, 0, 1.66, -.05, 6, 1.5, .03, true);
      for (let i = 0; i <= 12; i++) add(g, geo.box, mat('#8fc2ff', .4), -3 + i * .5, 1.66, 0, .05, 1.5, .05);
      for (let i = 0; i < 4; i++) add(g, geo.box, mat('#8fc2ff', .4), 0, 1.2 + i * .36, 0, 6, .05, .05);
      add(g, geo.box, blue, 0, .93, 0, 6.1, .13, .15, true); for (let i = 0; i < 7; i++) { add(g, geo.ball, cream, -2.7 + i * .9, .98, .05, .17, .15, .17, true); add(g, geo.ball, cream, -2.7 + i * .9, 2.38, .05, .12); }
    } else if (course === 1 && skin === 1) {                                    // blue fish hung up to dry
      for (const [y, dx, n] of [[1.98, 0, 4], [1.22, 0, 4]]) for (let i = 0; i < n; i++) {
        const x = -2.2 + i * 1.5 + dx, f = i % 2 === (y > 1.5 ? 0 : 1) ? 1 : -1, body = gloss(BLUE, .5, .35);
        add(g, geo.box, mat(WOODD), x, y + .4, 0, .04, .5, .04);
        add(g, geo.ball, body, x, y, 0, .56, .34, .2, true); add(g, geo.ball, cream, x + f * .04, y - .09, .04, .46, .23, .18);
        add(g, geo.cone, body, x - f * .62, y, 0, .32, .36, .1, true).rotation.z = -f * Math.PI / 2; add(g, geo.cone, deep, x - f * .05, y + .36, 0, .2, .2, .06);
        add(g, geo.ball, mat('#ffffff', .4), x + f * .33, y + .1, .16, .095); add(g, geo.ball, mat('#2a1730'), x + f * .35, y + .1, .235, .05);
      }
    } else if (course === 2 && skin === 0) {                                    // icicles
      add(g, geo.box, ice, 0, 2.28, 0, 6.1, .34, .3, true);
      for (let i = 0; i < 9; i++) { const h = 1.2 - (i % 3 === 1 ? .22 : 0), c = add(g, geo.cone, i % 2 ? ice : gloss('#66a8ff', .7, .35), -2.68 + i * .67, 2.12 - h / 2, 0, .36, h, .22, true); c.rotation.x = Math.PI; add(g, geo.box, mat('#d8ebff', .5), -2.76 + i * .67, 1.9, .2, .05, .34, .03); }
    } else if (course === 2 && skin === 1) {                                    // hanging ice blocks with something frozen inside
      for (let i = 0; i < 4; i++) {
        const x = -2.28 + i * 1.52; add(g, geo.box, ice, x, 1.6, 0, 1.34, 1.46, .36, true); add(g, geo.box, mat('#a9d0ff', .45), x, 1.62, .17, 1.08, 1.18, .04); add(g, geo.box, mat('#eaf5ff', .5), x - .34, 1.86, .2, .1, .5, .03).rotation.z = -.35;
        add(g, geo.ball, cream, x + .08, 1.5, .2, .28, .24, .05); add(g, geo.cone, cream, x + .08, 1.76, .2, .13, .16, .05); add(g, geo.ball, mat(BLUED, .3), x + .08, 1.42, .24, .05);
      }
    } else if (skin === 1) {                                                           // stacked steamers hung from the beam
      for (let i = 0; i < 4; i++) { const x = -2.28 + i * 1.52; for (const [y, c] of [[1.12, BLUE], [1.62, CREAM], [2.1, BLUE]]) add(g, geo.tube, mat(c, .35), x, y, 0, .7, .44, .3, true); }
    } else {                                                                    // split shop curtain
      for (let i = 0; i < 4; i++) {
        const x = -2.28 + i * 1.52; add(g, geo.box, mat(BLUE, .4), x, 1.64, 0, 1.44, 1.56, .12, true); add(g, geo.box, mat(BLUED, .4), x, .95, .01, 1.44, .16, .14);
        if (skin === 2) add(g, geo.box, mat(CREAM, .25), x, 1.65, .07, .7, .7, .04).rotation.z = Math.PI / 4;
        else { const c = add(g, geo.tube, mat(CREAM, .25), x, 1.65, .07, .42, .04, .42); c.rotation.x = Math.PI / 2; }
      }
    }
    return g;
  }
  /* Each obstacle is built once, joined, and then copied, so new ones cost nothing mid-match. */
  const molds = {}, mold = (kind, skin, len, course) => {
    const key = [kind, skin, len, course].join();
    return (molds[key] || (molds[key] = bake(kind === 'low' ? lowThing(skin, course) : highThing(skin, len, course), true))).clone();
  };

  /* What moves in each painting, in its own pixels: [x, y, half width, half height]. The painting itself is bent and lit, so nothing is redrawn. */
  const row = (r, ...at) => at.map(([x, y]) => [x, y, r, r * 1.25]);
  const LIFE = [
    { sway: [...row(26, [605, 236], [647, 241], [687, 245], [730, 244], [773, 241], [817, 234], [861, 221], [901, 207]), ...row(32, [957, 200], [992, 210], [1035, 217], [1083, 217], [415, 210], [326, 210], [268, 198]), ...row(28, [608, 333], [911, 329], [1016, 345], [483, 345])], bob: [], drift: [],
      glint: [[477, 235, 18, 24], [525, 237, 18, 24], [856, 263, 16, 18], [665, 340, 40, 26], [845, 338, 40, 26], [1000, 208, 14, 20]] },
    { sway: row(24, [372, 236], [402, 245], [430, 245], [453, 238], [1060, 238], [1088, 245], [1118, 243], [1148, 235]), bob: [[548, 365, 80, 62], [526, 298, 44, 34], [845, 303, 28, 22], [960, 350, 88, 98], [408, 470, 120, 120], [1100, 495, 115, 65]],
      drift: [[340, 110, 210, 75], [1160, 110, 200, 75]], glint: [[745, 345, 90, 50], [549, 212, 16, 16], [912, 205, 16, 16]], water: [285, 560] },
    { sway: row(24, [512, 312], [898, 326], [290, 372], [430, 368], [1068, 368], [1195, 372]), bob: [], drift: [[515, 95, 130, 60], [965, 112, 115, 55], [240, 73, 60, 28], [668, 180, 70, 30], [1265, 66, 70, 28]],
      glint: [[598, 308, 18, 30], [587, 387, 14, 24], [537, 380, 14, 18], [940, 305, 18, 30], [990, 380, 14, 18], [937, 388, 12, 22], [680, 340, 24, 14], [710, 365, 20, 16], [780, 340, 22, 14], [775, 365, 20, 16]] },
  ];
  function alive(material, course, w, h) {
    const L = LIFE[course], kinds = ['sway', 'bob', 'drift', 'glint'], all = kinds.flatMap((k, n) => L[k].map((q, i) => [q, n, (i * 2.4 + n) % 6.28]));
    const time = { value: 0 }, box = { value: all.map(([q]) => new T.Vector4(...q)) }, how = { value: all.map(([, n, p]) => new T.Vector2(n, p)) };
    material.onBeforeCompile = p => {
      Object.assign(p.uniforms, { time, box, how });
      p.fragmentShader = `uniform float time; uniform vec4 box[${all.length}]; uniform vec2 how[${all.length}];\n` + p.fragmentShader.replace('#include <map_fragment>', `
        vec2 size = vec2(${w}., ${h}.), px = vec2(vUv.x, 1. - vUv.y) * size, off = vec2(0.); float lit = 0.;
        for (int i = 0; i < ${all.length}; i++) {
          vec2 d = (px - box[i].xy) / box[i].zw; float far = dot(d, d);
          if (far < 1.) {
            float m = smoothstep(0., .55, 1. - far), k = how[i].x, a = how[i].y;
            if (k < .5) off.x += m * sin(time * 1.7 + a) * 5.5 * (.65 + .35 * d.y);
            else if (k < 1.5) off += m * vec2(sin(time * .8 + a) * 2.5, sin(time * 1.5 + a) * 5.);
            else if (k < 2.5) off.x += m * sin(time * .16 + a) * 26.;
            else lit += (1. - far) * (1. - far) * (.5 + .5 * sin(time * (1.3 + a * .35) + a * 3.) * sin(time * .7 + a)) * .3;
          }
        }
        ${L.water ? `float sea = smoothstep(${L.water[0]}., ${L.water[0] + 40}., px.y) * (1. - smoothstep(${L.water[1] - 60}., ${L.water[1]}., px.y)) * smoothstep(75., 150., abs(px.x - 745.) + 60.);
        vec3 here = texture2D(map, vUv).rgb; sea *= smoothstep(-.01, .07, here.b - here.r); // only the blue of the water ripples
        off.x += sea * sin(px.y * .22 + time * 2.) * 1.8;` : ''}
        vec4 paintTexel = texture2D(map, clamp((px - off) / size * vec2(1., -1.) + vec2(0., 1.), 0., 1.));
        diffuseColor.rgb *= paintTexel.rgb * (1. + lit);`);
    };
    material.customProgramCacheKey = () => 'alive' + course;
    return time;
  }

  class Stage {
    constructor(canvas) {
      this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFSoftShadowMap;
      this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(42, .5, .1, 140);
      this.hemi = new T.HemisphereLight(); this.scene.add(this.hemi);
      const sun = this.sun = new T.DirectionalLight(); sun.position.set(-7, 13, 6); sun.target.position.set(0, 0, -5);
      sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.002;
      Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 16, bottom: -9, near: 1, far: 45 });
      this.scene.add(sun, sun.target);
      this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.me = 0; this.who = [0, 1, 2]; this.lanes = LANES.slice();
      this.dumplings = LANES.map((x, i) => { const d = dumpling(i); d.g.position.x = x; this.scene.add(d.g); return d; });
      this.marker = new T.Group(); const c = add(this.marker, geo.cone, mat('#ffffff', .6), 0, 0, 0, .2, .32, .2); c.rotation.x = Math.PI;
      this.halo = new T.Mesh(geo.ring, new T.MeshBasicMaterial({ color: '#ffffff' })); this.halo.rotation.x = Math.PI / 2; this.halo.scale.set(.78, .78, .3);
      this.scene.add(this.marker, this.halo);
      this.flash = puff(star, '#fff1c4', 1, false); this.flash.visible = false; this.flashFor = 0; this.scene.add(this.flash);
      this.rings = Array.from({ length: 4 }, () => { const m = new T.Mesh(geo.ring, new T.MeshBasicMaterial({ color: '#ffe9c9', transparent: true, depthWrite: false })); m.rotation.x = Math.PI / 2; m.visible = false; m.userData.life = 0; this.scene.add(m); return m; });
      this.steam = Array.from({ length: 18 }, (_, i) => { const p = puff(soft, '#fff3ea', 0, false); p.userData = { i, age: i / 18 }; this.scene.add(p); return p; });
      this.sparks = Array.from({ length: 16 }, (_, i) => { const p = puff(soft, '#ffd27a', 1, true); p.scale.setScalar(.3); p.userData = { x: 0, y: -9, z: 0, vx: 0, vy: 0, life: 0 }; this.scene.add(p); return p; });
      this.confetti = Array.from({ length: 70 }, (_, i) => { const m = new T.Mesh(geo.box, mat(['#ff3148', '#ffcf5a', '#1f6bff', '#fff4dd', '#3fae4a'][i % 5], .4)); m.scale.set(.16, .02, .1); m.visible = false; this.scene.add(m); return m; });
      this.lines = Array.from({ length: 22 }, (_, i) => { const m = new T.Mesh(geo.box, new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false })); m.userData = { x: (i % 2 ? 1 : -1) * (3.7 + Math.random() * 2.6), y: .3 + Math.random() * 4.5, z: Math.random() * 44 }; m.scale.set(.05, .05, 6); this.scene.add(m); return m; });
      this.slow = 0; this.focus = 0; this.close = 0; this.party = false; this.rush = 0; this.stray = [];
      this.flakes = new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(Float32Array.from({ length: 270 }, (_, i) => [-13 + Math.random() * 26, Math.random() * 13, -34 + Math.random() * 40][i % 3]), 3)),
        new T.PointsMaterial({ map: soft, color: '#ffffff', size: .3, transparent: true, opacity: .85, depthWrite: false, fog: false }));
      this.flakes.frustumCulled = false; this.scene.add(this.flakes);
      this.things = new Map(); this.bits = []; this.shake = 0; this.t = 0; this.title = 1; this.lift = 0;
      this.at = new T.Vector3(); this.pos = new T.Vector3();
      this.resize();
    }
    /* The person holding this phone always rides in the middle. */
    /* who = the dumplings taking part. This phone's own stands in the middle, or on the left when there are only two. */
    seat(me, who = [0, 1, 2]) { this.who = who; this.me = this.focus = me; let k = 1; this.lanes = LANES.map((_, i) => who.length === 2 ? i === me ? -DUO : DUO : i === me ? 0 : LANES[k++]); }
    setCourse(n) {
      if (this.course === n) return;
      this.course = n; const L = this.look = LOOKS[n];
      if (this.world) this.scene.remove(this.world);
      const w = this.world = new T.Group(); this.scene.add(w); this.scene.fog = new T.Fog(L.fog, 30, L.backdrop ? 74 : 62);
      const c = document.createElement('canvas'); c.width = 4; c.height = 256; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, L.sky[0]); gr.addColorStop(.62, L.sky[1]); gr.addColorStop(1, L.sky[1]); x.fillStyle = gr; x.fillRect(0, 0, 4, 256);
      if (this.scene.background) this.scene.background.dispose();
      this.scene.background = new T.CanvasTexture(c);
      const [up, low, amount, key, power] = L.light; this.hemi.color.set(up); this.hemi.groundColor.set(low); this.hemi.intensity = amount; this.sun.color.set(key); this.sun.intensity = power;
      const flat = (g, col, px, py, pz) => { const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: col, fog: false })); m.position.set(px, py, pz); w.add(m); return m; };
      this.back = null; let art = null;
      if (L.backdrop) {                                                         // painted street, held on the belt's vanishing point
        const B = L.backdrop, k = .0755; art = new T.TextureLoader().load(B.src); art.minFilter = T.LinearFilter;
        const m = this.back = new T.Mesh(new T.PlaneGeometry(B.w * k, B.h * k), new T.MeshBasicMaterial({ map: art, fog: false, depthWrite: false }));
        m.geometry.translate((B.w / 2 - B.x) * k, (B.y - B.h / 2) * k, 0); m.renderOrder = -1; w.add(m); this.life = alive(m.material, n, B.w, B.h);
        const fade = paint(4, 64, x => { const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, '#fff'); x.fillStyle = g; x.fillRect(0, 0, 4, 64); });
        const haze = new T.Mesh(new T.PlaneGeometry(200, 8), new T.MeshBasicMaterial({ map: fade, color: L.fog, transparent: true, depthWrite: false, fog: false }));
        haze.position.set(0, 2.2, -69); w.add(haze);                            // mist where the ground meets the painting
      } else flat(new T.CircleGeometry(9, 48), L.sun, 0, 3, -78);
      // Counter scenes cut from the painting: [left, top, right, bottom] in its pixels.
      const counters = art && L.backdrop.counters.map(([x0, y0, x1, y1]) => {
        const q = new T.PlaneGeometry(1, 1), B = L.backdrop; q.attributes.uv.array.set([x0 / B.w, 1 - y0 / B.h, x1 / B.w, 1 - y0 / B.h, x0 / B.w, 1 - y1 / B.h, x1 / B.w, 1 - y1 / B.h]); return q;
      }), counterMat = art && new T.MeshBasicMaterial({ map: art });
      const ground = add(w, geo.box, mat(L.ground), 0, -1.7, -30, 160, .2, 110);
      const bed = add(w, geo.box, mat(L.belt), 0, -.13, -28, BELT, .25, 84); bed.receiveShadow = true;
      add(w, geo.box, mat(L.slat), 0, -.95, -28, BELT - .8, 1.4, 84);
      this.slats = [];
      for (let i = 0; i < 44; i++) { const s = add(w, geo.box, mat(L.slat), 0, .003, 0, BELT, .012, .62); s.receiveShadow = true; this.slats.push(s); }
      for (const s of [-1, 1]) add(w, geo.box, mat(L.rail), s * (BELT / 2 + .16), .02, -28, .32, .4, 84).receiveShadow = true;
      // Street furniture rides past at belt speed; every piece is a box, ball, tube or cone.
      this.props = [];
      for (let i = 0; i < 16; i++) {
        const side = i % 2 ? 1 : -1, g = new T.Group(), h = 3 + (i * 7 % 5) * .55, col = L.stall[i % 3];
        g.userData = { z: -Math.floor(i / 2) * 9 - (i % 2) * 4 };
        g.position.x = side * 8.4;
        if (n === 0) {                                                          // timber stall with a tiled roof
          const x = side * .9, in_ = -side, red = mat('#a8323f'), wood = mat('#7a4334');
          add(g, geo.box, mat(col), x, h / 2 - 1.1, 0, 3.4, h - 1, 5);
          add(g, geo.box, wood, side * .1, -1.15, 0, 3.2, 1, 5.2); add(g, geo.box, mat('#c07a4c'), in_ * .75, -.6, 0, 1.7, .14, 5.4);
          for (const z of [-2.5, 0, 2.5]) add(g, geo.box, red, in_ * .95, .2, z, .22, 3.6, .22);
          const c = add(g, counters[i % 4], counterMat, in_ * .82, .28, 0, 4.9, 1.7, 1); c.rotation.y = in_ * Math.PI / 2;
          for (let k = 0; k < 8; k++) { const a = add(g, geo.box, mat(L.awn[k % 2], .18), in_ * 1.45, 1.45, -2.45 + k * .7, 1.5, .1, .7); a.rotation.z = side * .42; add(g, geo.ball, mat(L.awn[k % 2], .18), in_ * 2.13, 1.1, -2.45 + k * .7, .05, .2, .35); }
          const roof = new T.ConeGeometry(1, 1, 4, 1); roof.rotateY(Math.PI / 4);
          add(g, roof, roofMat, x, h - 1, 0, 3.5, 1.5, 4.7); add(g, geo.box, red, x, h - 1.72, 0, 4.7, .16, 6.3); add(g, geo.box, red, x, h - .3, 0, .5, .2, .5);
          if (h > 4) for (const z of [-1.2, 1.2]) { add(g, geo.box, red, in_ * .82, h - 2.45, z, .1, .8, 1.1); add(g, geo.box, mat(L.lamp, .9), in_ * .86, h - 2.45, z, .1, .6, .85); }
        } else if (n === 2 && i % 4 > 1) {                                      // pine under heavy snow
          const white = mat('#f7f3fb'), k = .85 + (i % 3) * .15; g.scale.setScalar(k); g.position.x = side * 7.6;
          add(g, geo.tube, mat('#7a5140'), 0, -1.2, 0, .3, 1.2, .3); add(g, geo.ball, white, 0, -1.65, 0, 2.3, .45, 2.3);
          for (const [y, q] of [[.1, 2], [1.35, 1.6], [2.5, 1.2], [3.5, .8]]) { add(g, geo.cone, mat('#2f8a72'), 0, y, 0, q, 1.7, q); add(g, geo.cone, white, 0, y + .2, 0, q * .93, 1.7, q * .93); }
        } else if (n === 2) {                                                   // log stall with a thick snow roof
          const x = side * .9, in_ = -side, wood = mat(col), dark = mat('#5f3a2c'), white = mat('#f7f3fb');
          add(g, geo.box, mat('#e9c594'), x, .4, 0, 3.2, 3.2, 4.8); add(g, geo.box, wood, side * .1, -1.1, 0, 3, 1, 5); add(g, geo.box, mat('#b87d52'), in_ * .75, -.55, 0, 1.6, .14, 5.2);
          for (const z of [-2.45, 2.45]) add(g, geo.box, dark, in_ * .95, .25, z, .24, 3.4, .24);
          const c = add(g, counters[Math.floor(i / 4) * 2 % 4 + i % 2], counterMat, in_ * .78, .3, 0, 4.7, 1.7, 1); c.rotation.y = in_ * Math.PI / 2;
          add(g, geo.tube, dark, x, 1.95, 0, 1.95, 5.3, 1.05).rotation.x = Math.PI / 2; add(g, geo.tube, white, x, 2.2, 0, 2.05, 5.7, 1.1).rotation.x = Math.PI / 2;
          for (let k = 0; k < 6; k++) add(g, geo.ball, white, in_ * 1.05, 2.15, -2.4 + k * .96, .3, .26 + (k * 7 % 3) * .08, .55);
          for (let k = 0; k < 8; k++) { const m = mat(L.awn[k % 2], .12), a = add(g, geo.box, m, in_ * 1.4, 1.5, -2.45 + k * .7, 1.3, .1, .7); a.rotation.z = side * .42; add(g, geo.ball, m, in_ * 1.99, 1.2, -2.45 + k * .7, .05, .2, .35); }
          add(g, geo.box, mat('#8d7a86'), x + side * .5, 3.3, 1.3, .6, 1.3, .6); add(g, geo.box, white, x + side * .5, 4, 1.3, .75, .2, .75);
          add(g, geo.ball, white, in_ * .9, -1.65, 2.6, 1.5, .5, 1.6); add(g, geo.ball, white, in_ * .6, -1.7, -2.9, 1.7, .45, 1.4);
        } else if (n === 1 && i % 4 > 1) {                                      // moored rowing boat with a mast
          g.position.x = side * 8; g.userData.boat = true; const hull = mat(i % 3 ? '#4f9490' : '#cf6f58'), wood = mat('#a86f45');
          add(g, geo.ball, hull, 0, -1.25, 0, 1.45, .95, 3.2); add(g, geo.ball, mat(CREAM), 0, -.78, 0, 1.44, .3, 3.1); add(g, geo.ball, mat('#6f452f'), 0, -.62, 0, 1.15, .2, 2.7);
          for (const z of [-1.1, .9]) add(g, geo.box, wood, 0, -.45, z, 2.1, .1, .5);
          add(g, geo.tube, wood, 0, 1.4, -.3, .09, 4.2, .09); add(g, geo.cone, mat('#fff0da'), 0, 1.9, .55, .06, 2.8, 1.1);
        } else if (n === 1) {                                                   // barrel-roofed kiosk on its own dock
          const x = side * .9, in_ = -side, wood = mat('#8a5a3c'), plank = mat('#b57c50'), top = mat(col);
          add(g, geo.box, plank, side * .4, -1.35, 0, 5.2, .25, 7.4); for (let k = 0; k < 7; k++) add(g, geo.box, wood, side * .4, -1.215, -3.1 + k * 1.03, 5.2, .03, .07);
          for (const z of [-3.3, 3.3]) { add(g, geo.tube, wood, in_ * 1.9, -.95, z, .2, 1.7, .2); add(g, geo.tube, mat(CREAM), in_ * 1.9, -.35, z, .215, .16, .215); }
          add(g, geo.box, mat('#e8c79c'), x, .4, 0, 3.2, 3.2, 4.8); add(g, geo.box, top, side * .1, -.95, 0, 3, .8, 5); add(g, geo.box, plank, in_ * .75, -.5, 0, 1.6, .14, 5.2);
          for (const z of [-2.4, 2.4]) add(g, geo.box, wood, in_ * .95, .3, z, .2, 3, .2);
          const c = add(g, counters[Math.floor(i / 4) * 2 % 4 + i % 2], counterMat, in_ * .78, .35, 0, 4.7, 1.65, 1); c.rotation.y = in_ * Math.PI / 2;
          const roof = add(g, geo.tube, top, x, 2, 0, 1.9, 5.5, 1.15); roof.rotation.set(Math.PI / 2, 0, 0); roof.scale.set(1.95, 5.5, 1);
          for (let k = 0; k < 8; k++) { const m = k % 2 ? mat(L.awn[1], .15) : top, a = add(g, geo.box, m, in_ * 1.4, 1.5, -2.45 + k * .7, 1.5, .1, .7); a.rotation.z = side * .42; add(g, geo.ball, m, in_ * 2.08, 1.15, -2.45 + k * .7, .05, .2, .35); }
        }
        bake(g); w.add(g); this.props.push(g);
      }
      this.fliers = [];
      if (n === 0) for (let i = 0; i < 6; i++) { const g = puff(soft, i % 2 ? '#ffcf7a' : '#ff8a5c', .8, true); g.scale.set(1.1, 1.4, 1); w.add(g); this.fliers.push({ g, x: -11 + i * 4.3 }); }
      if (n === 1) for (let i = 0; i < 3; i++) {
        const g = new T.Group(), white = new T.MeshBasicMaterial({ color: '#fffaf0', fog: false }); add(g, geo.ball, white, 0, 0, 0, .3, .16, .16);
        const wings = [-1, 1].map(s => { const q = new T.Group(); g.add(q); const f = add(q, geo.box, white, 0, 0, s * .5, .24, .04, 1); f.rotation.x = -s * .15; return q; }); g.scale.setScalar(1.3);
        w.add(g); this.fliers.push({ g, wings });
      }
      this.lamps = [];
      for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
        const g = new T.Group(); g.userData = { z: -i * 10 - 6 }; g.position.x = s * 4.5;
        add(g, geo.box, mat(WOODD), 0, .9, 0, .12, 5, .12); add(g, geo.box, mat(WOODD), -s * .3, 3.35, 0, .8, .1, .1);
        const hang = new T.Group(); hang.position.set(-s * .6, 3.35, 0); g.add(hang);
        const b = add(hang, geo.ball, mat(n === 1 ? '#ff8a5c' : n === 2 ? '#ffd66b' : i % 2 ? '#ffd27a' : '#ff6a5c', n ? .45 : .75), 0, -.6, 0, .42, .48, .42);
        add(hang, geo.tube, mat(L.lamp, .7), 0, -1.07, 0, .18, .09, .18); add(hang, geo.tube, mat(L.lamp, .7), 0, -.13, 0, .18, .09, .18); add(hang, geo.box, mat('#d3283c', .2), 0, -1.25, 0, .05, .3, .05);
        for (const y of [-.5, 0, .5]) { const e = Math.sqrt(1 - y * y) * 1.01; add(b, geo.ring, mat('#7a2a35'), 0, y, 0, e, e, .12).rotation.x = Math.PI / 2; }
        const halo = puff(soft, n === 2 ? '#ffd98a' : '#ff9a5c', .55 * L.glow, true); halo.position.set(0, -.6, 0); halo.scale.setScalar(3.4); hang.add(halo);
        const pool = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: soft, color: '#ff9c55', opacity: .5 * L.glow, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
        pool.rotation.x = -Math.PI / 2; pool.position.set(-s * 2.5, .03, 0); pool.scale.set(5, 6, 1); g.add(pool);
        w.add(g); this.lamps.push({ g, b, hang });
      }
        this.warm();
    const css = document.documentElement.style;
      css.setProperty('--sky', L.sky[0]);
    }
    warm() { for (const kind of ['low', 'high']) for (const skin of [0, 1, 2]) mold(kind, skin, 0, this.course); if (this.course) for (const skin of [0, 1]) mold('high', skin, 1, this.course); }
    resize() {
      const w = innerWidth, h = innerHeight; this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.r.setSize(w, h, false);
      this.cam.aspect = w / h; this.cam.fov = w < h ? 46 : 38; this.cam.updateProjectionMatrix();
    }
    reset() {
      for (const o of this.things.values()) this.scene.remove(o.g); this.things.clear();
      for (const b of this.bits) this.scene.remove(b.m); this.bits = []; this.flashFor = 0; for (const q of this.rings) q.userData.life = 0;
      this.stray = []; this.slow = 0; this.party = false;
      this.dumplings.forEach((d, i) => { d.body.add(d.hat); d.hat.position.copy(d.hatHome); d.hat.rotation.set(0, 0, 0); d.hat.scale.setScalar(1); d.hop = d.flip = 0; d.fly = null; d.spin = 0; d.squash = 1; d.vs = 0; d.g.visible = true; d.g.rotation.set(0, d.yaw, 0); d.g.position.set(this.lanes[i], 0, 0); });
    }
    burst(x, y, z, col, n) {
      if (this.still) return;
      for (let i = 0; i < n; i++) {
        const m = add(this.scene, geo.ball, mat(col), x, y, z, .07 + Math.random() * .12);
        this.bits.push({ m, v: [(Math.random() - .5) * 7, 2 + Math.random() * 6, (Math.random() - .3) * 7], life: .7 });
      }
    }
    ring(x, z, size) { const q = this.rings.find(q => q.userData.life <= 0); if (q) { q.userData = { life: .35, size }; q.position.set(x, .06, z); } }
    pow(p) { this.flashFor = .22; this.flash.position.set(p.x, p.y + .8, p.z - .2); this.flash.material.rotation = Math.random() * 3; }
    event(e, match) {
      const d = this.dumplings[e.i], p = d && d.g.position;
      if (e.type === 'jump') { d.vs = 7; d.flip = !this.still && Math.random() < .15 ? 1 : 0; this.burst(p.x, .1, p.z, CREAM, 5); }
      if (e.type === 'land') { d.vs = -5; this.ring(p.x, p.z, 1.3); this.burst(p.x, .1, p.z, '#d9bfae', 3); }
      if (e.type === 'crouch') { d.vs = -7; this.burst(p.x, .1, p.z, '#d9bfae', 3); }
      if (e.type === 'over') { this.slow = 1.2; return; }                        // the last knockout plays out slowly
      if (e.type === 'dodge') d.look = Math.random() < .3 ? .55 : d.look;
      if (e.type === 'hit') { d.spin = 1; d.vs = -8; this.pow(p); this.ring(p.x, p.z, 2.2); this.shake = e.i !== this.me ? .2 : .6; this.burst(p.x, .7, p.z, DOUGH[e.i].skin, 9); }
      if (e.type === 'out') { this.pow(p); this.ring(p.x, p.z, 3); d.fly = [(Math.sign(this.lanes[e.i]) || (Math.random() < .5 ? -1 : 1)) * 4, 15, 4]; this.shake = e.i !== this.me ? .35 : .8; this.focus = e.i; if (e.i === this.me && !match.online) this.slow = .8;
        if (e.i !== 1) { this.scene.attach(d.hat); this.stray.push({ m: d.hat, v: [(Math.random() - .5) * 5, 11, 1] }); }
        this.burst(p.x, .7, p.z, DOUGH[e.i].skin, 16); }
    }
    ambience(dt, match) {
      const n = this.course; this.flakes.visible = n === 2;
      if (n === 2) {
        const f = this.flakes.geometry.attributes.position, v = f.array;
        for (let i = 0; i < v.length; i += 3) { v[i] += Math.sin(this.t + i) * .5 * dt; v[i + 1] -= (1.1 + i % 7 * .15) * dt; v[i + 2] += 5 * dt; if (v[i + 1] < -1) v[i + 1] += 14; if (v[i + 2] > 6) v[i + 2] -= 40; }
        f.needsUpdate = true;
      }
      for (const p of this.steam) {                                              // steam rises off the counters, or off the water by the harbour
        const u = p.userData; u.age += dt * .38;
        if (u.age >= 1 || !u.on) { u.age %= 1; u.on = true; u.home = this.props[(u.i * 5 + Math.floor(this.t)) % this.props.length]; u.dz = (Math.random() - .5) * 3; }
        const s = Math.sign(u.home.position.x);
        p.position.set(u.home.position.x - s * (1.9 + u.age * .5), .1 + u.age * 3.4, u.home.position.z + u.dz); p.scale.setScalar(.7 + u.age * 2.4);
        p.material.opacity = Math.sin(u.age * Math.PI) * (n === 1 ? .5 : .32) * Math.min(1, Math.max(0, (6 - p.position.z) / 6));
      }
      const fast = match ? Math.max(0, Math.min(1.3, (match.rushAt(match.beat) - .3) / .7 * match.press ** .5)) : 0; this.rush = ease(this.rush, fast, dt, 3);
      for (const m of this.lines) { const u = m.userData; u.z = (u.z + 90 * dt) % 44; m.position.set(u.x, u.y, u.z - 36); m.material.opacity = this.rush ** 2 * .65; m.visible = this.rush > .05; }
      // the rails throw sparks near top speed
      for (const p of this.sparks) {
        const u = p.userData; u.life -= dt;
        if (u.life <= 0 && Math.random() < fast * dt * 9) { const s = Math.random() < .5 ? -1 : 1; Object.assign(u, { x: s * 3.3, y: .25, z: -8 + Math.random() * 8, vx: s * (.5 + Math.random() * 1.5), vy: 2 + Math.random() * 3, life: .5 }); }
        u.vy -= 9 * dt; u.x += u.vx * dt; u.y += u.vy * dt; u.z += 12 * dt; p.position.set(u.x, u.y, u.z); p.visible = u.life > 0;
      }
    }
    /* mode: 'title' | 'play' | 'done'; beat drives everything on the belt. */
    draw(match, beat, dt, mode, winner) {
      const real = dt; if (this.slow > 0 && !this.still) dt *= .25;            // knockouts run in slow motion
      this.t += dt; const t = this.t, pulse = Math.max(0, 1 - (beat % 1 + 1) % 1 * 2.2);
      const gone = match ? match.travel(beat) : beat * U;
      if (this.rode !== match) { this.offset = (this.roll || 0) - gone; this.rode = match; } this.roll = gone + this.offset; // no jump in the scenery between screens
      const wrap = (z, span) => ((z + this.roll + 12) % span + span) % span - span + 12;
      this.slats.forEach((s, i) => { s.position.z = wrap(-i * 1.55, 44 * 1.55); });
      for (const g of this.props) g.position.z = wrap(g.userData.z, 72);
      if (this.still) this.flakes.visible = false; else this.ambience(dt, match);
      if (this.life) this.life.value = this.still ? 0 : t;
      if (!this.still) {
        this.lamps.forEach((l, i) => { l.hang.rotation.z = Math.sin(t * 1.8 + i * 1.3) * .16; l.hang.rotation.x = Math.sin(t * 1.3 + i * 2) * .08; });
        this.props.forEach((g, i) => { if (g.userData.boat) { g.position.y = Math.sin(t * 1.5 + i) * .13; g.rotation.z = Math.sin(t * 1.1 + i) * .05; g.rotation.x = Math.sin(t * .9 + i * 2) * .03; } });
        this.fliers.forEach((f, i) => {                                         // gulls over the harbour, paper lanterns over the market
          if (f.wings) { const a = t * .22 + i * 2.1; f.g.position.set(Math.sin(a) * 15, 8.4 + i * .9 + Math.sin(t + i) * .4, -44 + Math.cos(a) * 7); f.g.rotation.y = a + (Math.cos(a) > 0 ? 0 : Math.PI); const w = Math.sin(t * 7 + i * 2) * .5; f.wings[0].rotation.z = w; f.wings[1].rotation.z = -w; }
          else { const u = (t * .035 + i * .17) % 1; f.g.position.set(f.x + Math.sin(t * .5 + i) * .8, 2 + u * 24, -58); f.g.material.opacity = Math.min(1, u * 5, (1 - u) * 4) * .9; }
        });
      }
      for (const l of this.lamps) { l.g.position.z = wrap(l.g.userData.z, 70); l.b.scale.set(.42 + pulse * .05, .48 + pulse * .05, .42 + pulse * .05); }

      const live = new Set();
      if (match) for (const o of match.obstacles) {
        const z = gone - match.travel(o.beat), long = match.travel(o.beat + o.len) - match.travel(o.beat); if (z < -62) continue;
        live.add(o.id); let v = this.things.get(o.id);
        if (!v) {
          v = { g: new T.Group(), k: match.shown(o) === 'low' ? 0 : 1 };
          if (o.flip) { v.lo = mold('low', 2, 0, this.course); v.hi = mold('high', 2, 0, this.course); v.g.add(v.lo, v.hi); } else v.g.add(mold(o.kind, o.skin % 2, o.len, this.course));
          this.things.set(o.id, v); this.scene.add(v.g);
        }
        v.g.position.z = z;
        if (o.flip) {
          v.k = ease(v.k, match.shown(o) === 'low' ? 0 : 1, dt, 16);
          v.lo.scale.set(1, Math.max(.01, 1 - v.k), 1); v.lo.visible = v.k < .98; v.hi.visible = v.k > .02; v.hi.scale.set(1, 1, 1); v.hi.position.y = -(1 - v.k) * 2.7;
          const wait = o.beat - beat - match.flipBeats; v.g.position.x = wait > 0 && wait < 1.6 ? Math.sin(t * 45) * .07 : 0;  // rattles before it swaps
        }
        if (o.len) v.g.scale.z = long / (o.len * U);
        const past = z - long - .9;                                        // fold flat once cleared, so the view stays open
        v.g.rotation.x = o.kind === 'high' && !o.len ? Math.sin(t * 5 + o.id) * .03 : 0;
        v.g.scale.y = past > 0 ? Math.max(.01, 1 - past / 1.5) : 1; v.g.visible = past < 1.5;
      }
      for (const [id, v] of this.things) if (!live.has(id)) { this.scene.remove(v.g); this.things.delete(id); }

      for (const h of this.stray) { h.v[1] -= 15 * dt; h.m.position.x += h.v[0] * dt; h.m.position.y += h.v[1] * dt; h.m.position.z += h.v[2] * dt; h.m.rotation.x += 5 * dt; h.m.rotation.z += 3 * dt; }
      this.dumplings.forEach((d, i) => {
        const p = match && match.players[i], g = d.g, won = mode === 'done' && winner === i, lost = mode === 'done' && winner !== i;
        const hurt = d.fly || d.spin > 0, eyes = hurt ? 'dizzy' : won ? 'joy' : p && p.crouch ? 'shut' : (t + i * 1.7) % 3.4 < .13 ? 'blink' : 'open', lips = hurt || won || (p && p.y > 0) ? 'wide' : lost || (p && p.crouch) ? 'sad' : i === 2 && mode === 'title' ? 'wide' : lost ? 'sad' : 'small';
        for (const n in d.face) d.face[n].visible = n === eyes; for (const n in d.say) d.say[n].visible = n === lips;
        if (d.fly) {
          d.fly[1] -= 26 * dt; g.position.x += d.fly[0] * dt; g.position.y += d.fly[1] * dt; g.position.z += d.fly[2] * dt; g.rotation.x += 9 * dt; g.rotation.z += 7 * dt;
          if (g.position.y < -9) g.visible = false; return;
        }
        const down = p && p.crouch && p.y <= 0, front = mode !== 'play';
        d.vs += ((down ? .52 : 1) - d.squash) * 420 * dt - d.vs * Math.min(1, 24 * dt); d.squash = Math.min(1.38, Math.max(.4, d.squash + d.vs * dt));
        const bob = down || (p && p.y > 0) ? 0 : Math.abs(Math.sin(beat * Math.PI)) * .06, wide = 1 / Math.sqrt(Math.max(.4, d.squash));
        const [bx, by] = DOUGH[i].build; d.body.scale.set(wide * bx, (d.squash + bob) * by, wide * bx);
        const air = p && p.y > 0, rise = air ? Math.max(-1, Math.min(1, p.vy / 10)) : 0;
        if (!air) d.flip = 0;                                                    // now and then a jump turns into a somersault
        d.body.rotation.x = air ? (d.flip ? -Math.PI * (1 - rise) : -.28 * rise) : down ? 0 : front ? 0 : -.1; d.body.position.y = d.flip ? .55 * (1 - Math.cos(d.body.rotation.x)) : 0; d.body.position.z = d.flip ? -.55 * Math.sin(d.body.rotation.x) : 0;
        d.hop = ease(d.hop, air ? .16 + Math.max(0, -rise) * .3 : 0, dt, 14);     // hats lift as they fall, then settle
        d.hat.position.y = d.hatHome.y + d.hop; d.hat.rotation.z = (d.hat.userData.tilt || 0) + Math.sin(t * 9 + i) * .03 + d.hop * .3; d.hat.scale.y = down ? .7 : 1;
        const swing = Math.sin(beat * Math.PI * 2 + i) * (front ? .25 : .7), party = mode === 'done' && winner === i;
        d.arms.forEach((m, k) => { const s = k ? 1 : -1; m.rotation.z = ease(m.rotation.z, s * (air || party ? 1.05 + Math.sin(t * 16) * .15 : down ? -.15 : -.5), dt, 18); m.rotation.y = ease(m.rotation.y, air || down || party ? 0 : swing, dt, 18); });
        if (d.tails) d.tails.forEach((q, k) => { q.rotation.x = -.35 + Math.sin(t * 11 + k * 1.3) * .22 + rise * .7; q.rotation.y = (k ? 1 : -1) * .25 + Math.sin(t * 8 + k) * .15; });
        const cheer = mode === 'done' && winner === i;
        g.position.y = cheer ? Math.abs(Math.sin(t * 6)) * .7 : p && mode === 'play' ? Math.max(0, p.y + p.slip) : 0;
        d.look = Math.max(0, d.look - dt);
        d.yaw = ease(d.yaw, front ? Math.PI + Math.sign(this.lanes[i]) * -.12 + Math.sin(t * 1.5 + i) * .12 : d.look > 0 ? (this.lanes[i] > 0 ? 1.1 : -1.1) : 0, dt, 9);
        d.spin = Math.max(0, d.spin - dt * 1.4); g.rotation.set(0, d.yaw + d.spin * Math.PI * 4, 0);
        g.visible = this.who.includes(i) && !(p && p.safe > 0 && !d.spin && mode === 'play' && Math.floor(t * 14) % 2);
        const step = beat * Math.PI * 2 + i;
        d.feet.forEach((f, k) => { const a = step + k * Math.PI; f.position.z = -.04 + (p && p.y > 0 ? .1 : Math.sin(a) * (front ? .02 : .2)); f.position.y = .1 + (p && p.y > 0 ? .08 : Math.max(0, Math.cos(a)) * (front ? .02 : .12)); });
      });
      const me = this.dumplings[this.me]; const show = me.g.visible && !me.fly;
      this.marker.visible = show && mode === 'play'; this.halo.visible = !me.fly && mode === 'play';
      this.marker.position.set(me.g.position.x, me.g.position.y + 1.7 * me.squash + 1.05 + Math.sin(t * 5) * .07, 0); this.halo.position.set(me.g.position.x, .04, 0);

      this.flashFor -= dt; this.flash.visible = this.flashFor > 0; this.flash.scale.setScalar(1.6 + (.22 - this.flashFor) * 9);
      for (const q of this.rings) { const u = q.userData; u.life -= dt; q.visible = u.life > 0; const f = 1 - u.life / .35; q.scale.set(.5 + f * u.size, .5 + f * u.size, .2); q.material.opacity = Math.max(0, 1 - f) * .8; }
      this.bits = this.bits.filter(b => {
        b.life -= dt; b.v[1] -= 18 * dt; b.m.position.x += b.v[0] * dt; b.m.position.y += b.v[1] * dt; b.m.position.z += b.v[2] * dt;
        if (b.life <= 0) this.scene.remove(b.m); return b.life > 0;
      });
      const done = mode === 'done' && winner >= 0;
      if (done && !this.party) { this.party = true; for (const m of this.confetti) { m.visible = !this.still; m.userData = { v: [(Math.random() - .5) * 9, 5 + Math.random() * 8, (Math.random() - .5) * 5], r: Math.random() * 9 }; m.position.set(this.lanes[winner], 1, 0); } }
      if (!done) { if (this.confetti[0].visible) for (const m of this.confetti) m.visible = false; }
      else for (const m of this.confetti) { const u = m.userData, k = Math.exp(-1.6 * dt); u.v[0] *= k; u.v[2] *= k; u.v[1] = Math.max(-1.5, u.v[1] - 11 * dt); m.position.x += (u.v[0] + Math.sin(t * 3 + u.r) * .5) * dt; m.position.y += u.v[1] * dt; m.position.z += u.v[2] * dt; m.rotation.set(t * 5 + u.r, u.r, t * 3); if (m.position.y < -.5) { m.position.set(this.lanes[winner] + (Math.random() - .5) * 7, 6, (Math.random() - .5) * 4); u.v = [0, -1.5, 0]; } }
      this.slow = Math.max(0, this.slow - real); this.close = ease(this.close, done && this.cam.aspect < 1 ? 1 : 0, dt, 2.6); const zoom = this.zoom = ease(this.zoom || 0, this.slow > 0 && !this.still ? 1 : 0, real, 9);
      if (done) this.focus = winner;
      // Low and close on the title so you can see their faces, then up and behind to read the belt.
      this.title = ease(this.title, mode === 'play' ? 0 : 1, dt, 3.2); const q = this.title, a = this.cam.aspect, far = Math.max(1, Math.min(1.5, .66 / a));
      this.lift = ease(this.lift, mode === 'done' ? 1 : 0, dt, 4);
      this.shake = Math.max(0, this.shake - dt); const s = this.still ? 0 : this.shake;
      this.pos.set(-1.9 * (1 - q) + Math.sin(t * 90) * s * .3, ((a < 1 ? 5.1 : 6) * far) * (1 - q) + 2.6 * q + Math.sin(t * 77) * s * .25, (9.2 * far) * (1 - q) + (10.4 - 3.2 * this.close) * far * q);
      this.at.set(.6 * (1 - q), (a < 1 ? 1.65 : 1.2) * (1 - q) + (.9 - 2.7 * this.lift) * q, -4.6 * (1 - q));
      const fx = this.lanes[this.focus]; this.at.x += fx * .8 * this.close * q; this.pos.x += fx * .5 * this.close * q; this.at.y += (a > .5 ? -.1 : .8) * this.close * q;
      if (zoom > .01) { this.pos.lerp(this.at.clone().set(fx * .8 - .4, 2.6, 6.5), zoom * .4); this.at.lerp(new T.Vector3(fx, 1.6, -1), zoom * .5); } // push in on a knockout
      const wide = this.still || mode !== 'play' ? 0 : this.rush * 4, fov = (a < 1 ? 46 : 38) + wide; if (Math.abs(this.cam.fov - fov) > .05) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
      if (this.back) this.back.scale.setScalar(a < 1 ? this.look.backdrop.tall : Math.max(1, a / 1.75)), this.back.position.set(this.pos.x, this.pos.y, this.pos.z - 74);
      this.cam.position.copy(this.pos); this.cam.lookAt(this.at); this.r.render(this.scene, this.cam);
    }
  }
  root.Stage = Stage;
})(window);
