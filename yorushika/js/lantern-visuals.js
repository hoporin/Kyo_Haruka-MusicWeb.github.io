/**
 * Yorushika Poetic Magic-Lantern & Literary Visual Choreographies (60fps HiDPI Canvas)
 * 1. PreludeCanvas: Drifting kerosene fireflies & breathing ambient moonlight halos
 * 2. SalonVisuals: 8 distinct bespoke album atmospheres sampled from the 8 real covers:
 *    - natsukusa (2017): Bleached summer bouquet petals & diagonal sunlit rays
 *    - makeinu   (2018): Deep iris pupil concentric ripples & floating ink dust
 *    - dakaboku  (2019): Stockholm streetlamp bokeh & Amy's white chalk strokes
 *    - elma      (2019): Nordic café window rain ripples & dappled garden light
 *    - tousaku   (2020): Undulating cyanotype musical staves & thin golden lightning cracks
 *    - sousaku   (2021): Drifting sakura petals & silver-blush crescent moon halo
 *    - gentou    (2023): Hanging kerosene lantern glow orbs along catenary wire & rising fireflies
 *    - ninishou  (2026): Unfolding manuscript crease geometry & flowing cobalt wind ribbons
 * 3. SilkWaveRenderer: Delicate mirrored silk-thread acoustic waveform scrubber
 * 4. CreatorRibbonRenderer: Calligraphic harmonic & vocal breath sine ribbons for n-buna & suis
 */

function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  return {
    bg: cs.getPropertyValue('--salon-bg').trim() || '#0B151D',
    ink: cs.getPropertyValue('--ink').trim() || '#F3EDE2',
    muted: cs.getPropertyValue('--ink-muted').trim() || '#A4B2BE',
    accent: cs.getPropertyValue('--accent').trim() || '#ECBA65',
    accent2: cs.getPropertyValue('--accent-2').trim() || '#C98C88',
    isDark: cs.getPropertyValue('--is-dark').trim() === '1',
  };
}

function prepCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

/* ==========================================================================
   1. Prelude Nocturnal Lantern & Dust-Mote Canvas (#prelude-canvas)
   ========================================================================== */
export class PreludeCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.t = 0;
    this.motes = Array.from({ length: 44 }, (_, i) => ({
      x: ((i * 83.7) % 100) / 100,
      y: ((i * 47.3) % 100) / 100,
      r: 1.4 + (i % 4) * 1.1,
      vx: ((i % 5) - 2) * 0.00016,
      vy: -0.00022 - (i % 4) * 0.00009,
      phase: i * 0.7,
    }));
  }

  render(state, mode) {
    if (!this.canvas) return;
    const { ctx, w, h } = prepCanvas(this.canvas);
    ctx.clearRect(0, 0, w, h);
    if (mode === 'still') return;

    this.t += 0.012;
    const pal = readTheme();
    const scale = mode === 'gentle' ? 0.45 : 1;
    const rms = state.rms * scale;
    const kick = state.kickPulse * scale;

    // Soft ambient gallery radial wash behind the central triptych
    const cx = w * 0.56;
    const cy = h * 0.48;
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.52);
    grad.addColorStop(0, pal.accent);
    grad.addColorStop(1, 'transparent');
    ctx.save();
    ctx.globalAlpha = (pal.isDark ? 0.14 : 0.09) + rms * 0.14 + kick * 0.06;
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // Floating lantern fireflies / sunlit paper dust motes
    ctx.save();
    for (const m of this.motes) {
      m.x += m.vx + Math.sin(this.t + m.phase) * 0.00018;
      m.y += m.vy * (1 + rms * 2.2);
      if (m.y < -0.04) { m.y = 1.04; m.x = Math.random(); }
      if (m.x < -0.04) m.x = 1.04;
      if (m.x > 1.04) m.x = -0.04;

      const glow = 0.25 + 0.55 * Math.abs(Math.sin(this.t * 1.4 + m.phase)) + kick * 0.35;
      ctx.fillStyle = m.r > 3 ? pal.accent : pal.ink;
      ctx.globalAlpha = Math.min(0.85, glow * (pal.isDark ? 0.65 : 0.32));
      ctx.beginPath();
      ctx.arc(m.x * w, m.y * h, m.r * (1 + kick * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/* ==========================================================================
   2. Eight-Album Bespoke Magic Lantern Salon Canvas (#salon-canvas)
   ========================================================================== */
export class SalonVisuals {
  constructor(canvas) {
    this.canvas = canvas;
    this.albumId = 'gentou';
    this.t = 0;

    // Ripples (makeinu iris / elma café rain / gentou lantern pulse)
    this.ripples = [];
    // Chalk strokes (dakaboku)
    this.chalkStrokes = [];
    // Floating petals (natsukusa summer bouquet / sousaku sakura)
    this.petals = Array.from({ length: 34 }, (_, i) => ({
      x: ((i * 73.1) % 100) / 100,
      y: ((i * 39.7) % 100) / 100,
      w: 5 + (i % 4) * 2.5,
      h: 3 + (i % 3) * 1.6,
      rot: (i * 0.7) % (Math.PI * 2),
      vRot: (i % 2 === 0 ? 1 : -1) * 0.015,
      vx: 0.00045 + (i % 4) * 0.00022,
      vy: 0.00055 + (i % 5) * 0.00025,
      tone: i % 4,
    }));
    // Firefly embers (gentou)
    this.embers = Array.from({ length: 42 }, (_, i) => ({
      x: ((i * 91.3) % 100) / 100,
      y: ((i * 57.1) % 100) / 100,
      r: 1.5 + (i % 3) * 1.3,
      phase: i * 0.6,
      speed: 0.00035 + (i % 5) * 0.00014,
    }));
  }

  setAlbum(albumId) {
    this.albumId = albumId;
    this.ripples = [];
    this.chalkStrokes = [];
  }

  onBeat(beat) {
    const s = beat.s || 0.65;
    if (this.albumId === 'makeinu' || this.albumId === 'elma' || this.albumId === 'gentou') {
      const rx = this.albumId === 'elma' ? (0.12 + Math.random() * 0.76) : 0.24;
      const ry = this.albumId === 'elma' ? (0.15 + Math.random() * 0.7) : 0.45;
      this.ripples.push({
        x: rx,
        y: ry,
        r: 12,
        maxR: this.albumId === 'elma' ? 85 + s * 65 : 220 + s * 140,
        alpha: 0.42 * s,
        speed: this.albumId === 'elma' ? 1.4 + s * 1.2 : 2.1 + s * 2.0,
      });
      if (this.ripples.length > 14) this.ripples.shift();
    } else if (this.albumId === 'dakaboku') {
      this.chalkStrokes.push({
        x: 0.1 + Math.random() * 0.8,
        y: 0.15 + Math.random() * 0.7,
        len: 70 + s * 130,
        angle: -0.14 + (Math.random() - 0.5) * 0.18,
        alpha: 0.48 * s,
      });
      if (this.chalkStrokes.length > 18) this.chalkStrokes.shift();
    }
  }

  render(state, mode) {
    if (!this.canvas) return;
    const { ctx, w, h } = prepCanvas(this.canvas);
    ctx.clearRect(0, 0, w, h);
    if (mode === 'still') return;

    this.t += 0.014;
    const pal = readTheme();
    const scale = mode === 'gentle' ? 0.45 : 1;
    const e = {
      bass: state.bass * scale,
      mid: state.mid * scale,
      high: state.high * scale,
      rms: state.rms * scale,
      kick: state.kickPulse * scale,
      snare: state.snarePulse * scale,
      climax: state.climaxGlow * scale,
      playing: state.isPlaying,
    };

    switch (this.albumId) {
      case 'natsukusa': this._drawNatsukusa(ctx, w, h, pal, e); break;
      case 'makeinu':   this._drawMakeinu(ctx, w, h, pal, e); break;
      case 'dakaboku':  this._drawDakaboku(ctx, w, h, pal, e); break;
      case 'elma':      this._drawElma(ctx, w, h, pal, e); break;
      case 'tousaku':   this._drawTousaku(ctx, w, h, pal, e); break;
      case 'sousaku':   this._drawSousaku(ctx, w, h, pal, e); break;
      case 'ninishou':  this._drawNinishou(ctx, w, h, pal, e); break;
      default:          this._drawGentou(ctx, w, h, pal, e); break;
    }
  }

  /* VII · 幻燈: Five glowing kerosene lanterns hanging on a wire + rising golden fireflies */
  _drawGentou(ctx, w, h, pal, e) {
    // Delicate hanging catenary wire across upper stage
    ctx.save();
    ctx.strokeStyle = pal.ink;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.12);
    ctx.quadraticCurveTo(w * 0.5, h * 0.24, w, h * 0.10);
    ctx.stroke();

    // Five warm swaying kerosene lantern light-orbs
    const xs = [0.12, 0.30, 0.50, 0.70, 0.88];
    xs.forEach((xf, idx) => {
      const sway = Math.sin(this.t * (0.9 + idx * 0.14) + idx) * (6 + e.mid * 10);
      const lx = xf * w + sway;
      const sag = Math.sin(xf * Math.PI) * h * 0.08;
      const ly = h * 0.14 + sag + 22;
      const rad = 64 + e.rms * 62 + e.kick * 36 + (idx === 2 ? 22 : 0);

      const g = ctx.createRadialGradient(lx, ly, 3, lx, ly, rad);
      g.addColorStop(0, '#FFE4A3');
      g.addColorStop(0.32, pal.accent);
      g.addColorStop(1, 'transparent');
      ctx.globalAlpha = 0.22 + e.rms * 0.26 + e.climax * 0.2;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, rad, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    // Rising lantern fireflies
    ctx.save();
    for (const em of this.embers) {
      em.y -= em.speed * (e.playing ? (1.2 + e.mid * 2.5) : 0.45);
      em.x += Math.sin(this.t * 1.1 + em.phase) * 0.00035;
      if (em.y < -0.05) { em.y = 1.05; em.x = Math.random(); }
      const flicker = 0.3 + 0.7 * Math.abs(Math.sin(this.t * 2 + em.phase));
      ctx.fillStyle = em.r > 2.6 ? pal.accent : pal.accent2;
      ctx.globalAlpha = flicker * (0.35 + e.high * 0.45);
      ctx.beginPath();
      ctx.arc(em.x * w, em.y * h, em.r * (1 + e.kick * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    this._drawRipples(ctx, w, h, pal.accent, 1.2);
  }

  /* I · 夏草が邪魔をする: Bleached diagonal summer rays + pastel bouquet petals */
  _drawNatsukusa(ctx, w, h, pal, e) {
    // Diagonal sunlit summer haze beams
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const bx = w * (0.15 + i * 0.24) + Math.sin(this.t * 0.5 + i) * 26;
      const g = ctx.createLinearGradient(bx, 0, bx + 160, h);
      g.addColorStop(0, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.3 + e.rms * 0.28;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 90, 0);
      ctx.lineTo(bx + 240, h);
      ctx.lineTo(bx + 110, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const colors = ['#A582C7', '#E3B94B', '#D97B93', '#7DA376'];
    this._drawPetals(ctx, w, h, colors, e, 0.48);
  }

  /* II · 負け犬にアンコールはいらない: Concentric iris pupil rings & ink motes */
  _drawMakeinu(ctx, w, h, pal, e) {
    const cx = w * 0.24;
    const cy = h * 0.45;
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const r = 70 + i * 54 + Math.sin(this.t + i) * 6 + e.bass * 24;
      ctx.strokeStyle = i % 2 === 0 ? pal.accent : pal.ink;
      ctx.globalAlpha = 0.08 + e.rms * 0.12;
      ctx.lineWidth = i === 1 ? 2 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    this._drawRipples(ctx, w, h, pal.accent, 1.5);
  }

  /* III · だから僕は音楽を辞めた: Warm Stockholm bokeh + Amy's chalk strokes */
  _drawDakaboku(ctx, w, h, pal, e) {
    // Warm amber alley bokeh orbs
    ctx.save();
    for (let i = 0; i < 5; i++) {
      const x = w * (0.14 + i * 0.19);
      const y = h * (0.28 + ((i * 23) % 45) / 100);
      const r = 45 + (i % 3) * 28 + e.bass * 26;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, pal.accent);
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.08 + e.rms * 0.12;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Expressive white chalk-sketch lines triggered on snare/vocal beats
    ctx.save();
    for (let i = this.chalkStrokes.length - 1; i >= 0; i--) {
      const st = this.chalkStrokes[i];
      st.alpha *= 0.96;
      if (st.alpha < 0.02) {
        this.chalkStrokes.splice(i, 1);
        continue;
      }
      const x0 = st.x * w;
      const y0 = st.y * h;
      ctx.strokeStyle = '#FFFFFF';
      ctx.globalAlpha = st.alpha;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + Math.cos(st.angle) * st.len, y0 + Math.sin(st.angle) * st.len);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* IV · エルマ: Falling Nordic café window rain ripples & dappled forest canopy circles */
  _drawElma(ctx, w, h, pal, e) {
    // Dappled sunlit canopy circles
    ctx.save();
    for (let i = 0; i < 8; i++) {
      const x = w * ((i * 0.13 + 0.07) % 1) + Math.sin(this.t * 0.6 + i) * 14;
      const y = h * ((i * 0.19 + 0.12) % 0.85);
      const r = 34 + (i % 3) * 22 + e.mid * 18;
      ctx.fillStyle = i % 2 === 0 ? pal.accent2 : '#FFFFFF';
      ctx.globalAlpha = 0.09 + e.rms * 0.09;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Gentle café window rain ripples
    this._drawRipples(ctx, w, h, pal.accent, 1.3);
  }

  /* V · 盗作: Undulating cyanotype musical staves + delicate golden lightning veins */
  _drawTousaku(ctx, w, h, pal, e) {
    ctx.save();
    // 5-line musical stave undulating with music
    const baseY = h * 0.34;
    for (let line = 0; line < 5; line++) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 14) {
        const wave = Math.sin(x * 0.008 + this.t * 1.8 + line * 0.35) * (6 + e.mid * 24 + e.bass * 12);
        const y = baseY + line * 16 + wave;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = 0.18 + e.rms * 0.24;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Thin golden lightning crack pulsing on strong kicks/climax (directly from 盗作 cover!)
    if (e.kick > 0.22 || e.climax > 0.18) {
      ctx.beginPath();
      let lx = w * 0.76;
      let ly = 0;
      ctx.moveTo(lx, ly);
      for (let step = 1; step <= 9; step++) {
        lx += Math.sin(step * 4.3 + this.t * 6) * 22;
        ly = (step / 9) * h;
        ctx.lineTo(lx, ly);
      }
      ctx.strokeStyle = pal.accent2;
      ctx.globalAlpha = Math.max(e.kick, e.climax) * 0.65;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* VI · 創作: Silver crescent moon halo (嘘月) + swirling sakura petals (春泥棒) */
  _drawSousaku(ctx, w, h, pal, e) {
    // Delicate embossed crescent halo in upper-right
    const mx = w * 0.84;
    const my = h * 0.26;
    const mr = 54 + e.bass * 14;
    ctx.save();
    ctx.strokeStyle = pal.accent;
    ctx.globalAlpha = 0.16 + e.rms * 0.22;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx + 14, my - 6, mr * 0.86, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const sakura = ['#D899A5', '#E8B8C1', '#C47683', '#EED3D8'];
    this._drawPetals(ctx, w, h, sakura, e, 0.55);
  }

  /* VIII · 二人称: Unfolding manuscript creases + flowing cobalt wind ribbons (晴る / 千鳥) */
  _drawNinishou(ctx, w, h, pal, e) {
    // Subtle envelope-flap geometric crease hairlines
    ctx.save();
    ctx.strokeStyle = pal.accent2;
    ctx.globalAlpha = 0.22 + e.rms * 0.12;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.5, h * 0.34);
    ctx.lineTo(w, 0);
    ctx.stroke();

    // Flowing cobalt wind ribbons (晴る / 千鳥)
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      const y0 = h * (0.28 + r * 0.24);
      for (let x = 0; x <= w; x += 14) {
        const y =
          y0 +
          Math.sin(x * 0.007 - this.t * (1.8 + r * 0.4) + r * 1.9) * (14 + e.mid * 26 + e.kick * 14);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = r === 1 ? pal.accent2 : pal.accent;
      ctx.globalAlpha = 0.18 + e.rms * 0.24;
      ctx.lineWidth = r === 0 ? 1.8 : 1.1;
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawPetals(ctx, w, h, colors, e, baseAlpha) {
    ctx.save();
    const drift = e.playing ? (1.1 + e.high * 1.8 + e.kick * 1.2) : 0.42;
    for (const p of this.petals) {
      p.x += p.vx * drift + Math.sin(this.t + p.rot) * 0.00025;
      p.y += p.vy * drift;
      p.rot += p.vRot * drift;
      if (p.y > 1.06) { p.y = -0.06; p.x = Math.random(); }
      if (p.x > 1.06) p.x = -0.06;

      ctx.save();
      ctx.translate(p.x * w, p.y * h);
      ctx.rotate(p.rot);
      ctx.fillStyle = colors[p.tone % colors.length];
      ctx.globalAlpha = baseAlpha * (0.65 + e.rms * 0.45);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.w, p.h, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawRipples(ctx, w, h, color, lineW) {
    ctx.save();
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += rp.speed;
      rp.alpha *= 0.965;
      if (rp.alpha < 0.015 || rp.r > rp.maxR) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = color;
      ctx.globalAlpha = rp.alpha;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.arc(rp.x * w, rp.y * h, rp.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* ==========================================================================
   3. Delicate Silk-Thread Acoustic Waveform Scrubber (#silk-wave-canvas)
   ========================================================================== */
export class SilkWaveRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.track = null;
  }

  setTrack(track) {
    this.track = track;
    this.render(0, 0);
  }

  render(progress = 0, kick = 0) {
    if (!this.canvas || !this.track) return;
    const { ctx, w, h } = prepCanvas(this.canvas);
    const pal = readTheme();
    const pts = this.track.waveform || [];
    const dur = this.track.durationSec || 1;
    const midY = h * 0.5;

    ctx.clearRect(0, 0, w, h);

    // Hairline horizon
    ctx.strokeStyle = pal.muted;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    if (pts.length > 1) {
      const step = w / (pts.length - 1);
      const drawEnvelope = (clipWidth, fillAlpha, strokeAlpha, color) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, clipWidth, h);
        ctx.clip();

        ctx.beginPath();
        ctx.moveTo(0, midY);
        for (let i = 0; i < pts.length; i++) {
          const x = i * step;
          const amp = Math.max(0.05, pts[i]) * (h * 0.42);
          ctx.lineTo(x, midY - amp);
        }
        for (let i = pts.length - 1; i >= 0; i--) {
          const x = i * step;
          const amp = Math.max(0.05, pts[i]) * (h * 0.42);
          ctx.lineTo(x, midY + amp);
        }
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.globalAlpha = fillAlpha;
        ctx.fill();

        ctx.strokeStyle = color;
        ctx.globalAlpha = strokeAlpha;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      };

      // Unplayed translucent silk ribbon
      drawEnvelope(w, 0.10, 0.28, pal.ink);
      // Played illuminated ribbon
      drawEnvelope(progress * w, 0.26, 0.92, pal.accent);
    }

    // Diamond markers for the 3 curated chapter cues
    ctx.save();
    for (const pt of this.track.climaxPoints || []) {
      const cx = Math.max(6, Math.min(w - 6, (pt.t / dur) * w));
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(cx, midY - 5);
      ctx.lineTo(cx + 4.5, midY);
      ctx.lineTo(cx, midY + 5);
      ctx.lineTo(cx - 4.5, midY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Glowing lantern bead playhead
    const hx = Math.max(4, Math.min(w - 4, progress * w));
    ctx.save();
    ctx.strokeStyle = pal.accent;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(hx, 4);
    ctx.lineTo(hx, h - 4);
    ctx.stroke();

    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(hx, midY, 4 + kick * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/* ==========================================================================
   4. Calligraphic Acoustic Silk-Ribbons for n-buna (harmonic) & suis (vocal)
   ========================================================================== */
export class CreatorRibbonRenderer {
  constructor(canvas, role) {
    this.canvas = canvas;
    this.role = role; // 'harmonic' | 'vocal'
    this.t = 0;
  }

  render(state, mode) {
    if (!this.canvas) return;
    const { ctx, w, h } = prepCanvas(this.canvas);
    ctx.clearRect(0, 0, w, h);

    const pal = readTheme();
    this.t += mode === 'still' ? 0 : 0.025;
    const scale = mode === 'still' ? 0 : mode === 'gentle' ? 0.5 : 1;
    const energy = this.role === 'harmonic'
      ? (state.high * 0.65 + state.mid * 0.45 + state.snarePulse * 0.35) * scale
      : (state.mid * 0.72 + state.rms * 0.45 + state.bass * 0.25) * scale;

    const midY = h * 0.5;
    const waves = this.role === 'harmonic' ? 3 : 2;

    ctx.save();
    for (let i = 0; i < waves; i++) {
      ctx.beginPath();
      const freq = this.role === 'harmonic' ? (0.024 + i * 0.011) : (0.013 + i * 0.005);
      const amp = (4 + energy * (h * 0.36)) * (1 - i * 0.24);
      for (let x = 0; x <= w; x += 4) {
        const taper = Math.sin((x / w) * Math.PI);
        const y = midY + Math.sin(x * freq + this.t * (1.4 + i * 0.4) + i) * amp * taper;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = i === 0 ? pal.accent : pal.ink;
      ctx.globalAlpha = i === 0 ? (0.45 + energy * 0.55) : (0.18 + energy * 0.25);
      ctx.lineWidth = i === 0 ? 1.6 : 1;
      ctx.stroke();
    }
    ctx.restore();
  }
}
