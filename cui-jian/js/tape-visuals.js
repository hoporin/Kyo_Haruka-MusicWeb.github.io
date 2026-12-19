/**
 * Cui Jian Analog Studio Visual Engines
 * 1. HeroScopeCanvas: Background dual-reel schematic + analog oscilloscope sweep
 * 2. DeckVisuals: 7 bespoke Cui Jian album choreographies (Suona March, Red Cloth & Guzheng,
 *    Jazz-Rock Concrete Pulse, 90s Hip-Hop Oscilloscope, RGB Tri-Color, Frozen Light Prism,
 *    Spotlight & B-Side Tape)
 * 3. VuWaveRenderer: 160-bar Peak-Hold Studio VU Spectrum Scrubber with CUE ticks
 */

function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  return {
    accent: cs.getPropertyValue('--accent').trim() || '#DC1F26',
    accent2: cs.getPropertyValue('--accent-2').trim() || '#D4A34A',
    ink: cs.getPropertyValue('--ink').trim() || '#F2ECE4',
    muted: cs.getPropertyValue('--ink-muted').trim() || '#A69A96',
    line: cs.getPropertyValue('--line').trim() || 'rgba(242,236,228,0.14)',
    isLight: cs.getPropertyValue('--is-light').trim() === '1',
  };
}

function resizeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { w, h, dpr };
}

/* ==========================================================================
   1. HeroScopeCanvas — Analog Studio Oscilloscope + Faint Dual Tape Reels
   ========================================================================== */
export class HeroScopeCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.phase = 0;
  }

  render(state, mode) {
    if (!this.canvas || !this.ctx) return;
    const { w, h, dpr } = resizeCanvas(this.canvas);
    const ctx = this.ctx;
    const pal = readPalette();
    ctx.clearRect(0, 0, w, h);

    const speed = mode === 'static' ? 0 : (state.isPlaying ? 0.032 + state.rms * 0.04 : 0.008);
    this.phase += speed;

    // Subtle studio calibration gridlines
    ctx.save();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = dpr;
    const step = 72 * dpr;
    for (let x = step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    // Dual faint spinning reel rings behind hero
    const reelR = Math.min(w, h) * 0.24;
    const centers = [
      [w * 0.22, h * 0.56],
      [w * 0.78, h * 0.44],
    ];
    ctx.globalAlpha = pal.isLight ? 0.1 : 0.12;
    ctx.strokeStyle = pal.accent2;
    centers.forEach(([cx, cy], idx) => {
      ctx.beginPath();
      ctx.arc(cx, cy, reelR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, reelR * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const ang = this.phase * (idx === 0 ? 0.6 : -0.6) + (k * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * reelR * 0.34, cy + Math.sin(ang) * reelR * 0.34);
        ctx.lineTo(cx + Math.cos(ang) * reelR * 0.94, cy + Math.sin(ang) * reelR * 0.94);
        ctx.stroke();
      }
    });

    // Live horizontal analog oscilloscope trace across the lower third
    const baseY = h * 0.84;
    const amp = (10 + state.bass * 36 + state.kickPulse * 24) * dpr * (mode === 'static' ? 0.25 : 1);
    ctx.globalAlpha = pal.isLight ? 0.36 : 0.42;
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.6 * dpr;
    ctx.beginPath();
    const pts = 96;
    for (let i = 0; i <= pts; i++) {
      const u = i / pts;
      const x = u * w;
      const env = Math.sin(u * Math.PI);
      const y = baseY
        + Math.sin(u * 16 + this.phase * 2.2) * amp * env
        + Math.sin(u * 42 - this.phase * 3.4) * (amp * 0.32 * (0.3 + state.high)) * env;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/* ==========================================================================
   2. DeckVisuals — 7 Bespoke Cui Jian Album Soundwall Choreographies
   ========================================================================== */
export class DeckVisuals {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.albumId = 'changzheng';
    this.t = 0;
    this.pulses = [];
    this.sparks = [];
  }

  setAlbum(albumId) {
    this.albumId = albumId;
    this.pulses = [];
    this.sparks = [];
  }

  onBeat(beat) {
    if (this.pulses.length < 18) {
      this.pulses.push({
        age: 0,
        strength: beat.s || 0.7,
        kind: beat.b || 'kick',
        seed: Math.random(),
      });
    }
    if (beat.b === 'snare' || beat.b === 'kick') {
      for (let i = 0; i < 4; i++) {
        if (this.sparks.length < 48) {
          this.sparks.push({
            x: 0.15 + Math.random() * 0.7,
            y: 0.2 + Math.random() * 0.6,
            vx: (Math.random() - 0.5) * 0.009,
            vy: (Math.random() - 0.5) * 0.009,
            life: 1,
          });
        }
      }
    }
  }

  render(state, mode) {
    if (!this.canvas || !this.ctx) return;
    const { w, h, dpr } = resizeCanvas(this.canvas);
    const ctx = this.ctx;
    const pal = readPalette();
    ctx.clearRect(0, 0, w, h);

    if (mode === 'static') return;
    const mult = mode === 'subtle' ? 0.5 : 1;
    this.t += state.isPlaying ? 0.03 + state.rms * 0.035 : 0.007;

    // Update pulses & sparks
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      this.pulses[i].age += 0.025;
      if (this.pulses[i].age >= 1) this.pulses.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.x += sp.vx;
      sp.y += sp.vy;
      sp.life -= 0.03;
      if (sp.life <= 0) this.sparks.splice(i, 1);
    }

    ctx.save();
    switch (this.albumId) {
      case 'changzheng':
        this._drawSuonaMarch(ctx, w, h, dpr, state, pal, mult);
        break;
      case 'jiejue':
        this._drawRedClothGuzheng(ctx, w, h, dpr, state, pal, mult);
        break;
      case 'hongqixia':
        this._drawJazzPulse(ctx, w, h, dpr, state, pal, mult);
        break;
      case 'wuneng':
        this._drawHipHopScope(ctx, w, h, dpr, state, pal, mult);
        break;
      case 'yanse':
        this._drawTriColor(ctx, w, h, dpr, state, pal, mult);
        break;
      case 'guangdong':
        this._drawFrozenPrism(ctx, w, h, dpr, state, pal, mult);
        break;
      case 'feigou':
      default:
        this._drawSpotlightBSide(ctx, w, h, dpr, state, pal, mult);
        break;
    }
    ctx.restore();
  }

  _drawSuonaMarch(ctx, w, h, dpr, st, pal, mult) {
    // Marching crimson frequency columns + brass shockwave rings
    const cols = 36;
    const colW = w / cols;
    ctx.fillStyle = pal.accent;
    for (let i = 0; i < cols; i++) {
      const wave = 0.5 + 0.5 * Math.sin(i * 0.55 + this.t * 2.4);
      const barH = (12 + (st.bass * 0.7 + st.mid * 0.5 + st.kickPulse * 0.6) * wave * h * 0.36) * mult;
      ctx.globalAlpha = 0.09 + wave * 0.1;
      ctx.fillRect(i * colW + 2 * dpr, h - barH, colW - 4 * dpr, barH);
    }
    ctx.strokeStyle = pal.accent2;
    ctx.lineWidth = 1.6 * dpr;
    for (const p of this.pulses) {
      ctx.globalAlpha = (1 - p.age) * 0.36 * mult;
      const r = p.age * Math.min(w, h) * 0.58;
      ctx.beginPath();
      ctx.arc(w * 0.19, h * 0.45, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  _drawRedClothGuzheng(ctx, w, h, dpr, st, pal, mult) {
    // Sweeping red blindfold band + 5 taut silver guzheng strings vibrating on high/snare
    ctx.globalAlpha = 0.16 * mult;
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    const midY = h * 0.46;
    const bandH = (44 + st.bass * 36) * dpr;
    ctx.moveTo(0, midY - bandH / 2);
    for (let x = 0; x <= w; x += 28 * dpr) {
      const dy = Math.sin(x * 0.006 + this.t * 2.1) * (12 + st.kickPulse * 24) * dpr;
      ctx.lineTo(x, midY - bandH / 2 + dy);
    }
    for (let x = w; x >= 0; x -= 28 * dpr) {
      const dy = Math.sin(x * 0.006 + this.t * 2.1 + 0.5) * (12 + st.kickPulse * 24) * dpr;
      ctx.lineTo(x, midY + bandH / 2 + dy);
    }
    ctx.closePath();
    ctx.fill();

    // 5 plucked guzheng strings
    ctx.strokeStyle = pal.accent2;
    ctx.lineWidth = 1.2 * dpr;
    for (let s = 0; s < 5; s++) {
      const sy = h * (0.22 + s * 0.14);
      const vib = (2 + st.high * 18 + st.snarePulse * 14) * dpr * mult;
      ctx.globalAlpha = 0.22 + st.high * 0.2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 20 * dpr) {
        const u = x / w;
        const y = sy + Math.sin(u * Math.PI) * Math.sin(this.t * (7 + s * 2) + u * 12) * vib;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  _drawJazzPulse(ctx, w, h, dpr, st, pal, mult) {
    // Architectural concentric concrete rings + crimson percussion radial ticks
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.min(w, h) * 0.48;
    ctx.strokeStyle = pal.accent2;
    ctx.lineWidth = dpr;
    for (let r = 1; r <= 5; r++) {
      ctx.globalAlpha = 0.08 + st.rms * 0.08;
      ctx.beginPath();
      ctx.arc(cx, cy, (maxR * r) / 5 + st.bass * 12 * dpr, 0, Math.PI * 2);
      ctx.stroke();
    }
    const ticks = 32;
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2 * dpr;
    for (let i = 0; i < ticks; i++) {
      const ang = (i / ticks) * Math.PI * 2 + this.t * 0.35;
      const len = (14 + (0.5 + 0.5 * Math.sin(i * 3 + this.t * 4)) * (26 + st.kickPulse * 48)) * dpr * mult;
      ctx.globalAlpha = 0.2 + st.snarePulse * 0.25;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * (maxR * 0.52), cy + Math.sin(ang) * (maxR * 0.52));
      ctx.lineTo(cx + Math.cos(ang) * (maxR * 0.52 + len), cy + Math.sin(ang) * (maxR * 0.52 + len));
      ctx.stroke();
    }
  }

  _drawHipHopScope(ctx, w, h, dpr, st, pal, mult) {
    // 90s dual-channel CRT oscilloscope (Amber + Cobalt) + industrial grid
    const traces = [
      { color: pal.accent, freq: 14, shift: 0, amp: 24 + st.bass * 56 + st.kickPulse * 30 },
      { color: pal.accent2, freq: 26, shift: 1.8, amp: 16 + st.mid * 44 + st.snarePulse * 26 },
    ];
    traces.forEach((tr) => {
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = 1.8 * dpr;
      ctx.globalAlpha = 0.34 * mult;
      ctx.beginPath();
      for (let i = 0; i <= 110; i++) {
        const u = i / 110;
        const x = u * w;
        const env = Math.sin(u * Math.PI);
        const y = h * 0.5 + Math.sin(u * tr.freq + this.t * 3.1 + tr.shift) * tr.amp * dpr * env;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
  }

  _drawTriColor(ctx, w, h, dpr, st, _pal, mult) {
    // Red (Heart), Gold (Love), Blue (Wisdom) overlapping silkscreen ribbons on light paper!
    const bands = [
      { color: '#D4172E', yBase: 0.34, amp: 18 + st.bass * 48, spd: 2.2 },
      { color: '#D9A400', yBase: 0.50, amp: 14 + st.mid * 44, spd: 2.8 },
      { color: '#1E4D9C', yBase: 0.66, amp: 14 + st.high * 40, spd: 3.4 },
    ];
    bands.forEach((b, idx) => {
      ctx.strokeStyle = b.color;
      ctx.lineWidth = (3 + st.kickPulse * 2) * dpr;
      ctx.globalAlpha = 0.24 * mult;
      ctx.beginPath();
      for (let i = 0; i <= 90; i++) {
        const u = i / 90;
        const x = u * w;
        const y = h * b.yBase + Math.sin(u * 10 + this.t * b.spd + idx * 1.4) * b.amp * dpr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
  }

  _drawFrozenPrism(ctx, w, h, dpr, st, pal, mult) {
    // Shattering glacial light shards & cold beam cracks radiating from left-center
    const ox = w * 0.22;
    const oy = h * 0.48;
    const rays = 14;
    for (let i = 0; i < rays; i++) {
      const ang = (i / rays) * Math.PI * 2 + Math.sin(this.t * 0.3 + i) * 0.08;
      const len = (0.35 + (i % 3) * 0.16 + st.rms * 0.45 + st.climaxSurge * 0.3) * Math.max(w, h);
      ctx.strokeStyle = i % 2 === 0 ? pal.accent : pal.accent2;
      ctx.lineWidth = (1 + (i % 2) * 0.6) * dpr;
      ctx.globalAlpha = (0.08 + st.high * 0.16) * mult;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(ang) * len, oy + Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.fillStyle = pal.accent;
    for (const sp of this.sparks) {
      ctx.globalAlpha = sp.life * 0.35 * mult;
      ctx.fillRect(sp.x * w, sp.y * h, 4 * dpr, 4 * dpr);
    }
  }

  _drawSpotlightBSide(ctx, w, h, dpr, st, pal, mult) {
    // Dramatic overhead studio spotlight cones + crimson B-side pulse strip
    const cones = [0.22, 0.56, 0.82];
    cones.forEach((cxRatio, idx) => {
      const sway = Math.sin(this.t * (0.7 + idx * 0.25) + idx) * 0.06;
      const topX = w * cxRatio;
      const botX = w * (cxRatio + sway);
      const spread = (80 + st.rms * 70 + st.kickPulse * 34) * dpr;
      const grad = ctx.createLinearGradient(topX, 0, botX, h);
      grad.addColorStop(0, idx === 1 ? 'rgba(229, 30, 30, 0.20)' : 'rgba(200, 184, 162, 0.12)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.globalAlpha = mult;
      ctx.beginPath();
      ctx.moveTo(topX - 10 * dpr, 0);
      ctx.lineTo(topX + 10 * dpr, 0);
      ctx.lineTo(botX + spread, h);
      ctx.lineTo(botX - spread, h);
      ctx.closePath();
      ctx.fill();
    });

    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.5 * dpr;
    ctx.globalAlpha = 0.28 + st.kickPulse * 0.3;
    const y = h * 0.78;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

/* ==========================================================================
   3. VuWaveRenderer — 160-Bar Peak-Hold Studio VU Spectrum Scrubber
   ========================================================================== */
export class VuWaveRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.track = null;
  }

  setTrack(track) {
    this.track = track;
  }

  render(progress, kickPulse) {
    if (!this.canvas || !this.ctx || !this.track) return;
    const { w, h, dpr } = resizeCanvas(this.canvas);
    const ctx = this.ctx;
    const pal = readPalette();
    ctx.clearRect(0, 0, w, h);

    const wf = this.track.waveform || [];
    const n = wf.length || 160;
    const gap = Math.max(1, Math.round(1.5 * dpr));
    const barW = Math.max(1.5 * dpr, (w - gap * (n - 1)) / n);
    const midY = h * 0.62;

    // Baseline ruler
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    const playX = progress * w;

    for (let i = 0; i < n; i++) {
      const val = wf[i] ?? 0.2;
      const x = i * (barW + gap);
      const passed = x <= playX;
      const ampUp = Math.max(3 * dpr, val * (midY - 6 * dpr));
      const ampDn = Math.max(2 * dpr, val * (h - midY - 4 * dpr) * 0.72);

      ctx.fillStyle = passed ? pal.accent : pal.muted;
      ctx.globalAlpha = passed ? 0.92 : (pal.isLight ? 0.34 : 0.28);
      ctx.fillRect(x, midY - ampUp, barW, ampUp);

      ctx.globalAlpha = passed ? 0.45 : 0.16;
      ctx.fillRect(x, midY + dpr, barW, ampDn);

      // Peak-hold cap dot on high-energy bars
      if (val > 0.78 && passed) {
        ctx.fillStyle = pal.accent2;
        ctx.globalAlpha = 0.95;
        ctx.fillRect(x, midY - ampUp - 3 * dpr, barW, 2 * dpr);
      }
    }

    // Climax CUE vertical markers
    const dur = this.track.durationSec || 1;
    ctx.globalAlpha = 0.9;
    for (const cp of this.track.climaxPoints || []) {
      const cx = (cp.t / dur) * w;
      ctx.fillStyle = pal.accent2;
      ctx.fillRect(cx - dpr, 0, 2 * dpr, 7 * dpr);
    }

    // Playhead cursor line
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.ink;
    ctx.fillRect(playX - dpr, 0, (2 + kickPulse * 1.2) * dpr, h);
  }
}
