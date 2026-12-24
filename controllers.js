/* Who is steering. Every controller answers read(view) with {jump, crouch}, and the match cannot tell them apart.
   To add a real opponent, write one more class here whose read() returns the inputs received for that tick. */
(function (root) {
  class TouchController {
    constructor() { this.jump = this.crouch = false; this.tapJump = this.tapCrouch = false; }
    set(action, down) {
      this[action] = down;
      if (down) this[action === 'jump' ? 'tapJump' : 'tapCrouch'] = true; // keep taps shorter than a frame
    }
    clear() { this.jump = this.crouch = this.tapJump = this.tapCrouch = false; }
    read() {
      const out = { jump: this.jump || this.tapJump, crouch: this.crouch || this.tapCrouch };
      this.tapJump = this.tapCrouch = false;
      return out;
    }
  }

  /* slip = chance of fumbling an obstacle, from the start of a match to full speed. */
  class BotController {
    constructor({ rand, slipJump, slipDuck }) { Object.assign(this, { rand, slipJump, slipDuck }); this.plans = new Map(); }
    plan(o, k, prev, half) {
      const low = o.kind === 'low', slip = low ? this.slipJump : this.slipDuck;
      const fumble = this.rand() < slip[0] + (slip[1] - slip[0]) * k * k;
      const wobble = (this.rand() - .5) * .1;
      if (low) return { kind: 'low', at: Math.max(o.arrive - half + wobble, prev && prev.kind === 'high' ? prev.leave + .09 : 0) + (fumble ? (this.rand() < .6 ? .3 : -.34) : 0), done: false };
      const from = Math.max(o.arrive - .2 + wobble, prev && prev.kind === 'low' ? prev.arrive + .1 : 0);
      return fumble && this.rand() < .6 ? { kind: 'high', from: o.arrive + .12, to: o.leave + .3 }
        : fumble ? { kind: 'high', from: from - .25, to: o.arrive - .1 } : { kind: 'high', from, to: o.leave + .1 };
    }
    read(view) {
      const out = { jump: false, crouch: false };
      let prev = null;
      for (const o of view.ahead) {
        if (o.arrive - view.now > .75) break;
        let p = this.plans.get(o.id);
        if (!p || p.shown !== o.kind) { p = this.plan(o, view.intensity, prev, view.jumpTime / 2); p.shown = o.kind; this.plans.set(o.id, p); }
        if (p.kind === 'low') { if (!p.done && view.now >= p.at) { out.jump = true; if (view.me.y > 0) p.done = true; else if (view.now > p.at + .06) p.done = true; } }
        else if (view.now >= p.from && view.now <= p.to) out.crouch = true;
        prev = o;
      }
      if (out.jump) out.crouch = false;
      return out;
    }
  }
  root.Controllers = { TouchController, BotController };
})(typeof window === 'undefined' ? module.exports : window);
