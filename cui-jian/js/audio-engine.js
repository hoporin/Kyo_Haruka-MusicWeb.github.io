/**
 * Cui Jian Soundwall Dual-Engine Audio Core
 * - Streams 18 local lossless FLACs or compact deployed web MP3s seamlessly
 * - Proactive in-memory Blob pre-caching + self-healing Blob promotion so seeking
 *   and climax jumps are instant and NEVER reset to 00:00 on static CDNs
 * - Combines live Web Audio AnalyserNode FFT with pre-analyzed beats & 3-band energy curves
 */

export function encodeAssetPath(relPath) {
  return relPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export class SoundwallAudioEngine {
  constructor(tracks, callbacks = {}) {
    this.tracks = tracks;
    this.cb = callbacks;

    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';
    this.audio.volume = 0.85;

    this.ctx = null;
    this.analyser = null;
    this.sourceNode = null;
    this.freqData = null;

    this.currentIndex = 0;
    this.isPlaying = false;
    this.signalMode = 'full'; // 'full' | 'subtle' | 'static'

    this.beatCursor = 0;
    this.lastLyricIndex = -2;
    this.lastTime = 0;

    // Bulletproof Blob-backed seek state
    this.blobCache = new Map();
    this.blobPromises = new Map();
    this.pendingSeekTarget = null;
    this.pendingAutoplay = false;
    this._seekVerifyTimer = 0;
    this._seekSeq = 0;
    this._previewProgress = null;

    this.state = {
      bass: 0,
      mid: 0,
      highMid: 0,
      high: 0,
      rms: 0,
      kickPulse: 0,
      snarePulse: 0,
      peakPulse: 0,
      climaxSurge: 0,
      currentTime: 0,
      duration: tracks[0]?.durationSec || 0,
      progress: 0,
      isPlaying: false,
      albumId: tracks[0]?.albumId || 'changzheng',
      trackId: tracks[0]?.id || '',
    };

    this._bindAudioEvents();
    this._rafId = 0;
    this._startLoop();
  }

  get currentTrack() {
    return this.tracks[this.currentIndex];
  }

  setSignalMode(mode) {
    this.signalMode = mode;
    document.documentElement.dataset.signal = mode;
    if (mode === 'static') {
      this._writeCssVars(0, 0, 0, 0, 0, 0, 0, 0);
    }
  }

  setPreviewProgress(ratio) {
    this._previewProgress = ratio == null ? null : Math.max(0, Math.min(1, ratio));
  }

  _isCompactWebAudio(track) {
    const p = (track?.audioPath || '').toLowerCase();
    return p.endsWith('.mp3') || p.endsWith('.m4a') || p.endsWith('.ogg') || p.endsWith('.opus');
  }

  _ensureBlobForTrack(track) {
    if (!track) return Promise.resolve(null);
    if (this.blobCache.has(track.id)) return Promise.resolve(this.blobCache.get(track.id));
    if (this.blobPromises.has(track.id)) return this.blobPromises.get(track.id);

    const url = encodeAssetPath(track.audioPath);
    const p = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        const blobUrl = URL.createObjectURL(blob);
        this.blobCache.set(track.id, blobUrl);
        this.blobPromises.delete(track.id);
        if (
          this.currentTrack?.id === track.id &&
          !this.isPlaying &&
          (this.audio.currentTime || 0) < 0.05 &&
          !this.audio.src.startsWith('blob:')
        ) {
          this.audio.src = blobUrl;
          this.audio.load();
        }
        return blobUrl;
      })
      .catch(() => {
        this.blobPromises.delete(track.id);
        return null;
      });

    this.blobPromises.set(track.id, p);
    return p;
  }

  _bindAudioEvents() {
    this.audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.state.isPlaying = true;
      document.body.classList.add('is-playing');
      this.cb.onPlayStateChange?.(true);
    });

    this.audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.state.isPlaying = false;
      document.body.classList.remove('is-playing');
      this.cb.onPlayStateChange?.(false);
    });

    this.audio.addEventListener('ended', () => {
      this.nextTrack(true);
    });

    this.audio.addEventListener('loadedmetadata', () => {
      const dur = Number.isFinite(this.audio.duration) && this.audio.duration > 0
        ? this.audio.duration
        : (this.currentTrack?.durationSec || 0);
      this.state.duration = dur;
      this._flushPendingSeek();
    });

    this.audio.addEventListener('canplay', () => {
      this._flushPendingSeek();
    });

    this.audio.addEventListener('error', () => {
      console.warn('Audio element error on track:', this.currentTrack?.audioPath);
    });
  }

  _ensureAudioContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.72;
      this.sourceNode = this.ctx.createMediaElementSource(this.audio);
      this.sourceNode.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    } catch {
      this.ctx = null;
      this.analyser = null;
    }
  }

  loadTrack(index, autoplay = false) {
    const safeIdx = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    const track = this.tracks[safeIdx];
    if (!track) return;

    clearTimeout(this._seekVerifyTimer);
    this._seekSeq += 1;
    this.pendingSeekTarget = null;
    this.pendingAutoplay = false;
    this._previewProgress = null;

    this.currentIndex = safeIdx;
    this.beatCursor = 0;
    this.lastLyricIndex = -2;
    this.lastTime = 0;

    document.documentElement.dataset.album = track.albumId;
    this.state.albumId = track.albumId;
    this.state.trackId = track.id;
    this.state.duration = track.durationSec || 0;
    this.state.currentTime = 0;
    this.state.progress = 0;

    const cachedBlob = this.blobCache.get(track.id);
    this.audio.src = cachedBlob || encodeAssetPath(track.audioPath);
    this.audio.load();

    if (this._isCompactWebAudio(track) && !cachedBlob) {
      this._ensureBlobForTrack(track);
    }

    this.cb.onTrackChange?.(track, safeIdx);
    this._emitLyric(0, true);

    if (autoplay) this.play();
  }

  loadTrackById(trackId, autoplay = false) {
    const idx = this.tracks.findIndex((t) => t.id === trackId);
    if (idx !== -1) this.loadTrack(idx, autoplay);
  }

  loadAlbumById(albumId, autoplay = false) {
    const idx = this.tracks.findIndex((t) => t.albumId === albumId);
    if (idx !== -1) this.loadTrack(idx, autoplay);
  }

  play() {
    this._ensureAudioContext();
    const p = this.audio.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }

  pause() {
    this.audio.pause();
  }

  togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  nextTrack(autoplay = true) {
    this.loadTrack(this.currentIndex + 1, autoplay);
  }

  prevTrack(autoplay = true) {
    this.loadTrack(this.currentIndex - 1, autoplay);
  }

  setVolume(val) {
    this.audio.volume = Math.max(0, Math.min(1, Number(val)));
  }

  _flushPendingSeek() {
    if (this.pendingSeekTarget == null) return;
    if (this.audio.readyState < 1) return;
    const target = this.pendingSeekTarget;
    const shouldPlay = this.pendingAutoplay;
    this.pendingSeekTarget = null;
    this.pendingAutoplay = false;
    this._applySeekNow(target, shouldPlay);
  }

  _applySeekNow(targetSec, shouldPlay) {
    const track = this.currentTrack;
    const dur = (Number.isFinite(this.audio.duration) && this.audio.duration > 0)
      ? this.audio.duration
      : (track?.durationSec || 0);
    const clamped = Math.max(0, Math.min(dur > 0 ? dur - 0.15 : targetSec, targetSec));

    try {
      if (typeof this.audio.fastSeek === 'function' && this.audio.src.startsWith('blob:')) {
        this.audio.fastSeek(clamped);
      } else {
        this.audio.currentTime = clamped;
      }
    } catch {
      this.audio.currentTime = clamped;
    }

    this._resetCursorsForTime(clamped);
    this.state.currentTime = clamped;
    this.state.progress = dur > 0 ? clamped / dur : 0;
    this._emitLyric(clamped, true);

    if (shouldPlay) this.play();

    // Self-healing fallback: if a CDN drops Range requests and resets playback to ~0s, promote to Blob!
    if (clamped > 2.5 && !this.audio.src.startsWith('blob:') && track) {
      const seq = ++this._seekSeq;
      clearTimeout(this._seekVerifyTimer);
      this._seekVerifyTimer = setTimeout(() => {
        if (seq !== this._seekSeq || this.currentTrack?.id !== track.id) return;
        const actual = this.audio.currentTime || 0;
        if (Math.abs(actual - clamped) > 3.0 && actual < 1.5) {
          this._promoteToBlobAndSeek(track, clamped, shouldPlay || this.isPlaying);
        }
      }, 420);
    }
  }

  _promoteToBlobAndSeek(track, targetSec, shouldPlay) {
    const seq = this._seekSeq;
    this._ensureBlobForTrack(track).then((blobUrl) => {
      if (!blobUrl || seq !== this._seekSeq || this.currentTrack?.id !== track.id) return;
      this.pendingSeekTarget = targetSec;
      this.pendingAutoplay = shouldPlay;
      this.audio.src = blobUrl;
      this.audio.load();
    });
  }

  seekTo(sec, autoplay = false) {
    const track = this.currentTrack;
    if (!track) return;
    const dur = (Number.isFinite(this.audio.duration) && this.audio.duration > 0)
      ? this.audio.duration
      : (track.durationSec || 0);
    const clamped = Math.max(0, Math.min(dur > 0 ? dur - 0.15 : sec, sec));
    const wantPlay = autoplay || this.isPlaying;

    if (this.audio.readyState < 1) {
      this.pendingSeekTarget = clamped;
      this.pendingAutoplay = wantPlay;
      if (wantPlay) this._ensureAudioContext();
      return;
    }

    this._applySeekNow(clamped, wantPlay);
  }

  jumpToClimax(idx, autoplay = true) {
    const pts = this.currentTrack?.climaxPoints || [];
    if (!pts.length) return;
    const pt = pts[idx % pts.length];
    this.seekTo(pt.t, autoplay);
    this.state.climaxSurge = 1;
    this.cb.onClimax?.(pt);
  }

  jumpToNextClimax() {
    const pts = this.currentTrack?.climaxPoints || [];
    if (!pts.length) return;
    const cur = this.audio.currentTime || 0;
    const nextIdx = pts.findIndex((p) => p.t > cur + 1.5);
    this.jumpToClimax(nextIdx === -1 ? 0 : nextIdx, true);
  }

  _resetCursorsForTime(t) {
    const beats = this.currentTrack?.beats || [];
    let lo = 0;
    let hi = beats.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid].t < t) lo = mid + 1;
      else hi = mid;
    }
    this.beatCursor = lo;
    this.lastTime = t;
    this.lastLyricIndex = -2;
  }

  _sampleCurve(t) {
    const curve = this.currentTrack?.energyCurve;
    if (!curve || !curve.length) return { bass: 0, mid: 0, high: 0, rms: 0 };
    const fIdx = Math.max(0, Math.min(curve.length - 1, t / 0.5));
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(curve.length - 1, i0 + 1);
    const a = fIdx - i0;
    const c0 = curve[i0];
    const c1 = curve[i1];
    return {
      bass: c0.bass + (c1.bass - c0.bass) * a,
      mid: c0.mid + (c1.mid - c0.mid) * a,
      high: c0.high + (c1.high - c0.high) * a,
      rms: c0.rms + (c1.rms - c0.rms) * a,
    };
  }

  _sampleLiveFFT() {
    if (!this.analyser || !this.freqData || !this.isPlaying) return null;
    this.analyser.getByteFrequencyData(this.freqData);
    const bins = this.freqData;
    const avg = (s, e) => {
      let sum = 0;
      const hi = Math.min(bins.length, e);
      for (let i = s; i < hi; i++) sum += bins[i];
      return hi > s ? sum / ((hi - s) * 255) : 0;
    };
    const bass = avg(1, 7);
    const mid = avg(7, 44);
    const highMid = avg(44, 110);
    const high = avg(110, 260);
    const rms = Math.min(1, bass * 0.4 + mid * 0.4 + high * 0.25);
    return { bass, mid, highMid, high, rms };
  }

  _emitLyric(t, force = false) {
    const lrc = this.currentTrack?.lyrics || [];
    let idx = -1;
    for (let i = 0; i < lrc.length; i++) {
      if (lrc[i].t <= t + 0.08) idx = i;
      else break;
    }
    if (!force && idx === this.lastLyricIndex) return;
    this.lastLyricIndex = idx;
    this.cb.onLyricChange?.({
      index: idx,
      prev: idx > 0 ? lrc[idx - 1].text : '',
      current: idx >= 0 ? lrc[idx].text : '',
      next: idx + 1 < lrc.length ? lrc[idx + 1].text : '',
    });
  }

  _writeCssVars(bass, mid, high, rms, kick, snare, peak, surge) {
    const s = document.documentElement.style;
    s.setProperty('--audio-bass', bass.toFixed(3));
    s.setProperty('--audio-mid', mid.toFixed(3));
    s.setProperty('--audio-high', high.toFixed(3));
    s.setProperty('--audio-rms', rms.toFixed(3));
    s.setProperty('--beat-kick', kick.toFixed(3));
    s.setProperty('--beat-snare', snare.toFixed(3));
    s.setProperty('--beat-peak', peak.toFixed(3));
    s.setProperty('--climax-surge', surge.toFixed(3));
  }

  _startLoop() {
    const tick = () => {
      const track = this.currentTrack;
      const dur = (Number.isFinite(this.audio.duration) && this.audio.duration > 0)
        ? this.audio.duration
        : (track?.durationSec || 0);
      const t = this._previewProgress != null && dur > 0
        ? this._previewProgress * dur
        : (this.audio.currentTime || 0);

      this.state.duration = dur;
      this.state.currentTime = t;
      this.state.progress = dur > 0 ? Math.max(0, Math.min(1, t / dur)) : 0;

      // Decay envelopes
      this.state.kickPulse *= 0.85;
      this.state.snarePulse *= 0.84;
      this.state.peakPulse *= 0.86;
      this.state.climaxSurge *= 0.94;

      if (this.isPlaying && track && this._previewProgress == null) {
        if (t < this.lastTime - 0.5) this._resetCursorsForTime(t);

        const curve = this._sampleCurve(t);
        const live = this._sampleLiveFFT();
        const mult = this.signalMode === 'subtle' ? 0.45 : (this.signalMode === 'static' ? 0 : 1);

        const bass = live ? (live.bass * 0.6 + curve.bass * 0.4) : curve.bass;
        const mid = live ? (live.mid * 0.6 + curve.mid * 0.4) : curve.mid;
        const high = live ? (live.high * 0.55 + curve.high * 0.45) : curve.high;
        const highMid = live ? live.highMid : (mid * 0.65 + high * 0.35);
        const rms = live ? (live.rms * 0.55 + curve.rms * 0.45) : curve.rms;

        this.state.bass = (this.state.bass * 0.45 + bass * 0.55) * mult;
        this.state.mid = (this.state.mid * 0.45 + mid * 0.55) * mult;
        this.state.highMid = (this.state.highMid * 0.45 + highMid * 0.55) * mult;
        this.state.high = (this.state.high * 0.45 + high * 0.55) * mult;
        this.state.rms = (this.state.rms * 0.45 + rms * 0.55) * mult;

        // Beat scheduler
        const beats = track.beats || [];
        while (this.beatCursor < beats.length && beats[this.beatCursor].t <= t + 0.03) {
          const b = beats[this.beatCursor];
          this.beatCursor += 1;
          if (t - b.t < 0.25 && mult > 0) {
            const amp = Math.min(1, b.s * mult);
            if (b.b === 'kick') this.state.kickPulse = Math.max(this.state.kickPulse, amp);
            else if (b.b === 'snare') this.state.snarePulse = Math.max(this.state.snarePulse, amp);
            else this.state.peakPulse = Math.max(this.state.peakPulse, amp);
            this.cb.onBeat?.(b);
          }
        }

        // Climax surge detector
        for (const cp of track.climaxPoints || []) {
          if (this.lastTime < cp.t && t >= cp.t && mult > 0) {
            this.state.climaxSurge = 1;
            this.cb.onClimax?.(cp);
          }
        }

        this.lastTime = t;
        this._emitLyric(t, false);
      } else {
        this.state.bass *= 0.88;
        this.state.mid *= 0.88;
        this.state.highMid *= 0.88;
        this.state.high *= 0.88;
        this.state.rms *= 0.88;
      }

      if (this.signalMode !== 'static') {
        this._writeCssVars(
          this.state.bass,
          this.state.mid,
          this.state.high,
          this.state.rms,
          this.state.kickPulse,
          this.state.snarePulse,
          this.state.peakPulse,
          this.state.climaxSurge
        );
      }

      this.cb.onFrame?.(this.state);
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }
}
