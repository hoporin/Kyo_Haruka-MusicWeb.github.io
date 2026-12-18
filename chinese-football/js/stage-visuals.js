/**
 * High-DPI 60fps Canvas Visual Choreographies for Chinese Football
 * 1. HeroBeatCanvas: architectural pitch geometry + peripheral manga speedlines
 * 2. StageVisuals: 4 distinct album-tailored beat-synced worlds:
 *    - chinese-football (2015 世界悲): Pitch geometry + deep-sea sonar ripples + manga speedlines
 *    - new-challenger   (2017 电动少女): Spinning snare-drum spirograph + reverse-snapping orbitals + pixel sparks
 *    - continue         (2019 漂流人间): Slanted storm rain streaks + ocean waveform ribbons + drifting starlight
 *    - win-and-lose     (2022 世界一分为二): Diagonal 50/50 split-world polarity + reactive fault-line shear + manga shards
 * 3. WaveformRenderer: interactive 200-bar beat-map scrubber with climax markers
 */

function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  return {
    bg: cs.getPropertyValue('--stage-bg').trim() || '#F8F6F0',
    ink: cs.getPropertyValue('--ink').trim() || '#111110',
    muted: cs.getPropertyValue('--ink-muted').trim() || '#55524B',
    accent: cs.getPropertyValue('--accent').trim() || '#DF3821',
    accent2: cs.getPropertyValue('--accent-2').trim() || '#111110',
    surface: cs.getPropertyValue('--surface').trim() || '#FFFFFF',
  };
}

function setupHiDPI(canvas) {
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
   1. Hero Beat Canvas (Delicate Pitch Arcs + Beat Speedlines)
   ========================================================================== */
export class HeroBeatCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.rings = [];
    this.time = 0;
  }

  onBeat(beat) {
    if (beat.b === 'kick' || beat.b === 'peak') {
      this.rings.push({ r: 28, alpha: 0.55 * (beat.s || 0.7), speed: 4.5 + (beat.s || 0.7) * 4 });
      if (this.rings.length > 8) this.rings.shift();
    }
  }

  render(state, fxMode) {
    if (!this.canvas) return;
    const { ctx, w, h } = setupHiDPI(this.canvas);
    ctx.clearRect(0, 0, w, h);
    if (fxMode === 'off') return;

    this.time += 0.016;
    const pal = readPalette();
    const scale = fxMode === 'subtle' ? 0.45 : 1;
    const cx = w * 0.5;
    const cy = h * 0.46;
    const kick = state.kickPulse * scale;
    const rms = state.rms * scale;

    // Subtle architectural pitch center-circle + halfway touchline
    ctx.save();
    ctx.strokeStyle = pal.ink;
    ctx.globalAlpha = 0.09 + rms * 0.14;
    ctx.lineWidth = 1.5;

    const baseR = Math.min(w, h) * 0.24 + kick * 18;
    ctx.beginPath();
    ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();

    // Expanding beat shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.r += ring.speed * (fxMode === 'subtle' ? 0.6 : 1);
      ring.alpha *= 0.94;
      if (ring.alpha < 0.02) {
        this.rings.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = ring.alpha * scale;
      ctx.lineWidth = 2;
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Peripheral manga speedlines bursting subtly on strong kicks
    if (kick > 0.18) {
      const rays = 36;
      const outer = Math.hypot(w, h) * 0.62;
      const innerBase = Math.min(w, h) * (0.42 - kick * 0.09);
      ctx.strokeStyle = pal.ink;
      ctx.globalAlpha = kick * 0.22;
      ctx.lineWidth = 1.6;
      for (let i = 0; i < rays; i++) {
        const angle = (i / rays) * Math.PI * 2 + Math.sin(this.time + i) * 0.01;
        const inner = innerBase + ((i * 37) % 52);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
        ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/* ==========================================================================
   2. Four-Era Bespoke Stage Visual Theater (#stage-canvas)
   ========================================================================== */
export class StageVisuals {
  constructor(canvas) {
    this.canvas = canvas;
    this.era = 'chinese-football';
    this.time = 0;

    // Era 01: Sonar rings
    this.sonarRings = [];

    // Era 02: Spinning spirograph state + crimson pixel sparks
    this.spinAngle = 0;
    this.spinDir = 1;
    this.sparks = [];

    // Era 03: Storm rain streaks + drifting constellation stars
    this.rain = Array.from({ length: 78 }, (_, i) => ({
      x: (i * 97) % 1000 / 1000,
      y: (i * 53) % 1000 / 1000,
      len: 16 + (i % 5) * 9,
      speed: 0.7 + (i % 7) * 0.16,
    }));
    this.stars = Array.from({ length: 42 }, (_, i) => ({
      x: ((i * 137.5) % 100) / 100,
      y: ((i * 61.3) % 62) / 100,
      r: 1.4 + (i % 3) * 1.1,
      phase: i * 0.8,
    }));

    // Era 04: Floating manga rock-debris shards
    this.shards = Array.from({ length: 18 }, (_, i) => ({
      x: ((i * 79) % 100) / 100,
      y: ((i * 43) % 100) / 100,
      size: 6 + (i % 4) * 5,
      rot: (i * 0.9) % (Math.PI * 2),
      vRot: (i % 2 === 0 ? 1 : -1) * (0.012 + (i % 3) * 0.008),
      vx: ((i % 5) - 2) * 0.00045,
      vy: -0.0005 - (i % 4) * 0.00025,
    }));
  }

  setEra(eraId) {
    this.era = eraId;
    this.sonarRings = [];
    this.sparks = [];
  }

  onBeat(beat) {
    const s = beat.s || 0.7;
    if (this.era === 'chinese-football') {
      this.sonarRings.push({
        r: 44,
        alpha: 0.75 * s,
        speed: 3.4 + s * 3.8,
        accent: beat.b === 'peak' || s > 0.78,
        width: beat.b === 'kick' ? 3 : 1.8,
      });
      if (this.sonarRings.length > 14) this.sonarRings.shift();
    } else if (this.era === 'new-challenger') {
      if (beat.b === 'snare' && s > 0.52) {
        this.spinDir *= -1;
      }
      const count = Math.round(6 + s * 10);
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        this.sparks.push({
          angle: ang,
          dist: 76 + Math.random() * 44,
          speed: 2.2 + Math.random() * 4.5 * s,
          size: 4 + Math.random() * 5,
          alpha: 0.95,
        });
      }
      if (this.sparks.length > 70) this.sparks.splice(0, this.sparks.length - 70);
    } else if (this.era === 'win-and-lose') {
      // Nudge rock shards violently along the fault line on hits
      for (const sh of this.shards) {
        sh.y -= 0.015 * s;
        sh.rot += 0.25 * s * (sh.vRot > 0 ? 1 : -1);
      }
    }
  }

  render(state, fxMode) {
    if (!this.canvas) return;
    const { ctx, w, h } = setupHiDPI(this.canvas);
    const pal = readPalette();
    this.time += 0.016;

    const scale = fxMode === 'off' ? 0 : fxMode === 'subtle' ? 0.42 : 1;
    const eff = {
      bass: state.bass * scale,
      mid: state.mid * scale,
      high: state.high * scale,
      rms: state.rms * scale,
      kick: state.kickPulse * scale,
      snare: state.snarePulse * scale,
      peak: state.peakPulse * scale,
      climax: state.climaxFlash * scale,
      isPlaying: state.isPlaying && fxMode !== 'off',
    };

    ctx.clearRect(0, 0, w, h);

    if (this.era === 'chinese-football') {
      this._drawEra01PitchSonar(ctx, w, h, pal, eff);
    } else if (this.era === 'new-challenger') {
      this._drawEra02SnareSpirograph(ctx, w, h, pal, eff);
    } else if (this.era === 'continue') {
      this._drawEra03StormOcean(ctx, w, h, pal, eff);
    } else {
      this._drawEra04SplitWorld(ctx, w, h, pal, eff);
    }
  }

  /* ERA 01: Chinese Football (2015 · 《世界悲》)
     Shōnen Sports Manga Pitch Lines + Deep-Sea Sonar Ripples + Impact Speedlines */
  _drawEra01PitchSonar(ctx, w, h, pal, eff) {
    const cx = w * 0.5;
    const cy = h * 0.41;

    // Subtle halftone screentone corner bands
    ctx.save();
    ctx.fillStyle = pal.ink;
    ctx.globalAlpha = 0.06;
    for (let y = 10; y < h; y += 16) {
      for (let x = 10; x < w; x += 16) {
        const d = Math.hypot(x - cx, y - cy) / Math.max(w, h);
        if (d > 0.38) {
          ctx.beginPath();
          ctx.arc(x, y, 1.5 + d * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // Crisp architectural football pitch markings
    ctx.save();
    ctx.strokeStyle = pal.ink;
    ctx.globalAlpha = 0.14 + eff.rms * 0.16;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(20, 20, w - 40, h - 40);
    ctx.beginPath();
    ctx.moveTo(20, cy);
    ctx.lineTo(w - 20, cy);
    ctx.moveTo(cx, 20);
    ctx.lineTo(cx, h - 20);
    ctx.stroke();

    const pitchR = Math.min(w, h) * 0.25 + eff.bass * 18;
    ctx.beginPath();
    ctx.arc(cx, cy, pitchR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Expanding sonar shockwave rings ("就让我坠入海底 / 像珊瑚一样呼吸")
    ctx.save();
    for (let i = this.sonarRings.length - 1; i >= 0; i--) {
      const ring = this.sonarRings[i];
      ring.r += ring.speed * (eff.isPlaying ? 1 : 0.4);
      ring.alpha *= 0.952;
      if (ring.alpha < 0.02) {
        this.sonarRings.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.strokeStyle = ring.accent ? pal.accent : pal.ink;
      ctx.globalAlpha = ring.alpha;
      ctx.lineWidth = ring.width;
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Manga radial impact speedlines erupting from frame edges on kicks & climax
    const burst = Math.max(eff.kick, eff.climax);
    if (burst > 0.14) {
      ctx.save();
      const count = 48;
      const outer = Math.hypot(w, h) * 0.65;
      const innerBase = Math.min(w, h) * (0.37 - burst * 0.1);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const inner = innerBase + ((i * 29) % 44);
        ctx.strokeStyle = i % 5 === 0 ? pal.accent : pal.ink;
        ctx.globalAlpha = burst * (i % 5 === 0 ? 0.55 : 0.28);
        ctx.lineWidth = i % 3 === 0 ? 2.4 : 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ERA 02: Here Comes a New Challenger! (2017 · 《电动少女》)
     Spinning Snare-Drum Spirograph + Crossed Drumsticks + 8-Bit Crimson Sparks */
  _drawEra02SnareSpirograph(ctx, w, h, pal, eff) {
    const cx = w * 0.5;
    const cy = h * 0.41;

    const speed = eff.isPlaying ? (0.015 + eff.mid * 0.055 + eff.kick * 0.04) : 0.004;
    this.spinAngle += speed * this.spinDir;

    // Warm sketchbook paper horizontal ruling lines (subtle VHS/notebook hybrid)
    ctx.save();
    ctx.strokeStyle = pal.ink;
    ctx.globalAlpha = 0.06 + eff.high * 0.08;
    ctx.lineWidth = 1;
    for (let y = 12; y < h; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();

    // Multi-ring spinning snare-drum spirograph ("她不停地旋转 无休止的节拍")
    ctx.save();
    ctx.translate(cx, cy);

    const rings = [
      { r: 120, segs: 12, mul: 1, col: pal.ink, w: 2 },
      { r: 162, segs: 16, mul: -1.4, col: pal.accent, w: 2.5 },
      { r: 205, segs: 24, mul: 0.75, col: pal.ink, w: 1.5 },
    ];

    for (const ring of rings) {
      const r = ring.r + eff.bass * 18 + eff.kick * 10;
      ctx.save();
      ctx.rotate(this.spinAngle * ring.mul);
      ctx.strokeStyle = ring.col;
      ctx.globalAlpha = ring.col === pal.accent ? 0.34 + eff.snare * 0.5 : 0.22 + eff.rms * 0.28;
      ctx.lineWidth = ring.w;

      // Dashed orbital arcs
      for (let i = 0; i < ring.segs; i++) {
        const a0 = (i / ring.segs) * Math.PI * 2;
        const a1 = a0 + (Math.PI * 2 / ring.segs) * 0.58;
        ctx.beginPath();
        ctx.arc(0, 0, r, a0, a1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Twin crossed geometric drumstick vectors flashing on snare
    ctx.save();
    ctx.rotate(this.spinAngle * 0.35 + eff.snare * 0.16);
    ctx.strokeStyle = pal.accent;
    ctx.globalAlpha = 0.14 + eff.snare * 0.55;
    ctx.lineWidth = 3;
    const stickLen = Math.min(w, h) * 0.42;
    ctx.beginPath();
    ctx.moveTo(-stickLen, -stickLen * 0.45);
    ctx.lineTo(stickLen, stickLen * 0.45);
    ctx.moveTo(-stickLen, stickLen * 0.45);
    ctx.lineTo(stickLen, -stickLen * 0.45);
    ctx.stroke();
    ctx.restore();

    // 8-bit crimson square pixel sparks flung outward on snare hits
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.dist += sp.speed;
      sp.alpha *= 0.935;
      if (sp.alpha < 0.03) {
        this.sparks.splice(i, 1);
        continue;
      }
      const x = Math.cos(sp.angle + this.spinAngle * 0.4) * sp.dist;
      const y = Math.sin(sp.angle + this.spinAngle * 0.4) * sp.dist;
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha = sp.alpha;
      ctx.fillRect(x - sp.size / 2, y - sp.size / 2, sp.size, sp.size);
    }

    ctx.restore();
  }

  /* ERA 03: Continue？ (2019 · 《漂流人间》)
     Stormy Slanted Comic Rain Streaks + Drifting Starlight + Ocean Waveform Ribbons */
  _drawEra03StormOcean(ctx, w, h, pal, eff) {
    // 1. Drifting golden constellation stars ("漫天星辰都与我作伴")
    ctx.save();
    for (const st of this.stars) {
      const twinkle = 0.38 + 0.62 * Math.sin(this.time * 2.2 + st.phase);
      const boost = eff.mid * 0.65 + eff.climax * 0.8;
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha = Math.min(1, (0.25 + twinkle * 0.4 + boost) * (eff.isPlaying ? 1 : 0.75));
      const r = st.r + eff.mid * 1.6;
      ctx.beginPath();
      ctx.arc(st.x * w, st.y * h, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. Slanted -18deg comic-book rain streaks (matching the Continue? cover!)
    ctx.save();
    ctx.strokeStyle = pal.accent2;
    const rainMul = eff.isPlaying ? (1.1 + eff.high * 2.2 + eff.kick * 1.4) : 0.35;
    for (const drop of this.rain) {
      drop.y += 0.011 * drop.speed * rainMul;
      drop.x -= 0.0036 * drop.speed * rainMul;
      if (drop.y > 1.08) {
        drop.y = -0.08;
        drop.x = Math.random() * 1.15;
      }
      if (drop.x < -0.1) drop.x = 1.1;

      const x0 = drop.x * w;
      const y0 = drop.y * h;
      const len = drop.len * (1 + eff.high * 0.9);
      ctx.globalAlpha = 0.16 + eff.high * 0.34;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 - len * 0.32, y0 + len);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Multi-layered undulating ocean waveform horizon ("我毫无防备就登上了这艘船")
    const layers = [
      { yFrac: 0.62, amp: 14, freq: 0.012, phase: 0, col: pal.accent2, alpha: 0.32 },
      { yFrac: 0.70, amp: 20, freq: 0.017, phase: 2.1, col: pal.accent, alpha: 0.5 },
      { yFrac: 0.78, amp: 16, freq: 0.022, phase: 4.3, col: '#F3F5FA', alpha: 0.28 },
    ];

    ctx.save();
    for (const layer of layers) {
      const amp = layer.amp * (0.45 + eff.bass * 1.35 + eff.mid * 0.75 + eff.kick * 0.8);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 10) {
        const y =
          h * layer.yFrac +
          Math.sin(x * layer.freq + this.time * 2.6 + layer.phase) * amp +
          Math.cos(x * layer.freq * 0.55 - this.time * 1.4) * (amp * 0.4);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = layer.col;
      ctx.globalAlpha = layer.alpha;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    ctx.restore();

    // Subtle lightning surge on climax hits
    if (eff.climax > 0.2) {
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha = eff.climax * 0.16;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }

  /* ERA 04: Win&Lose (2022 · 《世界一分为二》)
     Diagonal 50/50 Split-World Polarity + Reactive Fault-Line Shear + Tumbling Shards */
  _drawEra04SplitWorld(ctx, w, h, pal, eff) {
    const shear = (eff.kick * 22 + eff.peak * 16 + eff.climax * 26);

    // Upper-left bright bone-white world half
    ctx.save();
    ctx.translate(-shear * 0.45, -shear * 0.25);
    ctx.fillStyle = '#FFF6EC';
    ctx.beginPath();
    ctx.moveTo(-40, -40);
    ctx.lineTo(w * 0.72, -40);
    ctx.lineTo(w * 0.28, h + 40);
    ctx.lineTo(-40, h + 40);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Lower-right obsidian dark world half
    ctx.save();
    ctx.translate(shear * 0.45, shear * 0.25);
    ctx.fillStyle = '#141416';
    ctx.beginPath();
    ctx.moveTo(w * 0.72, -40);
    ctx.lineTo(w + 40, -40);
    ctx.lineTo(w + 40, h + 40);
    ctx.lineTo(w * 0.28, h + 40);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Blazing tangerine + golden-yellow fault line cleaving the world in two
    ctx.save();
    const xTop = w * 0.72;
    const xBot = w * 0.28;
    const segments = 14;

    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const bx = xTop + (xBot - xTop) * t;
      const by = t * h;
      const jitter = (i === 0 || i === segments)
        ? 0
        : Math.sin(i * 3.7 + this.time * 9) * (4 + eff.kick * 18 + eff.mid * 10);
      if (i === 0) ctx.moveTo(bx + jitter, by);
      else ctx.lineTo(bx + jitter, by);
    }
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 7 + eff.kick * 10;
    ctx.stroke();

    ctx.strokeStyle = '#F5C400';
    ctx.lineWidth = 2.5 + eff.snare * 4;
    ctx.stroke();
    ctx.restore();

    // Floating angular manga rock-debris shards (directly inspired by Win&Lose cover!)
    ctx.save();
    for (const sh of this.shards) {
      sh.x += sh.vx * (1 + eff.rms * 2);
      sh.y += sh.vy * (eff.isPlaying ? (1.4 + eff.bass * 3) : 0.4);
      sh.rot += sh.vRot * (1 + eff.snare * 3);
      if (sh.y < -0.08) { sh.y = 1.08; sh.x = Math.random(); }
      if (sh.x < -0.08) sh.x = 1.08;
      if (sh.x > 1.08) sh.x = -0.08;

      const px = sh.x * w;
      const py = sh.y * h;
      const s = sh.size * (1 + eff.kick * 0.35);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(sh.rot);
      ctx.fillStyle = sh.x > 0.5 ? '#F5C400' : '#EB6D1F';
      ctx.strokeStyle = '#111112';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.85, -s * 0.2);
      ctx.lineTo(s * 0.55, s * 0.9);
      ctx.lineTo(-s * 0.75, s * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
}

/* ==========================================================================
   3. Interactive Beat-Map Waveform Scrubber Renderer (#waveform-canvas)
   ========================================================================== */
export class WaveformRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.track = null;
  }

  setTrack(track) {
    this.track = track;
    this.render(0, 0);
  }

  render(progress = 0, kickPulse = 0) {
    if (!this.canvas || !this.track) return;
    const { ctx, w, h } = setupHiDPI(this.canvas);
    const pal = readPalette();
    const bars = this.track.waveform || [];
    const dur = this.track.durationSec || 1;
    const climax = this.track.climaxPoints || [];

    ctx.clearRect(0, 0, w, h);

    // Center axis hairline
    ctx.strokeStyle = pal.muted;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 200 RMS bars
    const count = bars.length;
    if (count > 0) {
      const step = w / count;
      const barW = Math.max(1.4, step - 1.2);
      const playedIdx = Math.floor(progress * count);

      for (let i = 0; i < count; i++) {
        const val = Math.max(0.08, bars[i]);
        const distFromHead = Math.abs(i - playedIdx);
        const bounce = distFromHead < 3 ? kickPulse * 0.22 * (1 - distFromHead / 3) : 0;
        const barH = Math.min(h - 10, (val + bounce) * (h - 12));
        const x = i * step;
        const y = (h - barH) / 2;

        ctx.fillStyle = i <= playedIdx ? pal.accent : pal.ink;
        ctx.globalAlpha = i <= playedIdx ? 0.95 : 0.26;
        ctx.fillRect(x, y, barW, barH);
      }
      ctx.globalAlpha = 1;
    }

    // Climax drop pins
    for (const pt of climax) {
      const px = Math.max(4, Math.min(w - 4, (pt.t / dur) * w));
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
      ctx.setLineDash([]);

      // Small top triangle marker
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.moveTo(px - 4.5, 0);
      ctx.lineTo(px + 4.5, 0);
      ctx.lineTo(px, 7);
      ctx.closePath();
      ctx.fill();
    }

    // Playhead needle
    const headX = Math.max(1, Math.min(w - 1, progress * w));
    ctx.fillStyle = pal.ink;
    ctx.fillRect(headX - 1.25, 0, 2.5, h);
  }
}
