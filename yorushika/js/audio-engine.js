/**
 * Yorushika Dual-Engine Audio & Poetic Light-Sync Core
 * - Streams 14 local Hi-Res FLAC or compact deployed MP3 tracks seamlessly
 * - Proactive in-memory Blob pre-caching + self-healing Blob fallback so seeking
 *   and climax jumps are 0ms and NEVER reset to 00:00 on any static CDN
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

export class LanternAudioEngine {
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
    this.motionMode = 'poetic'; // 'poetic' | 'gentle' | 'still'

    this.beatCursor = 0;
    this.lastLyricIndex = -2;
    this.lastTime = 0;

    // Bulletproof Blob-backed seek reliability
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
      high: 0,
      rms: 0,
      kickPulse: 0,
      snarePulse: 0,
      peakPulse: 0,
      climaxGlow: 0,
      currentTime: 0,
      duration: tracks[0]?.durationSec || 0,
      progress: 0,
      isPlaying: false,
      albumId: tracks[0]?.albumId || 'gentou',
      trackId: tracks[0]?.id || '',
    };

    this._bindAudioEvents();
    this._rafId = 0;
    this._startLoop();
  }

  get currentTrack() {
    return this.tracks[this.currentIndex];
  }

  setMotionMode(mode) {
    this.motionMode = mode;
    document.documentElement.dataset.motion = mode;
    if (mode === 'still') {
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
      if (this.pendingSeekTarget !== null) {
        const target = this.pendingSeekTarget;
        const shouldPlay = this.pendingAutoplay;
        this.pendingSeekTarget = null;
        this.pendingAutoplay = false;
        this._applyNativeSeek(target, shouldPlay);
      }
    });

    this.audio.addEventListener('seeked', () => {
      this._syncCursors(this.audio.currentTime);
    });

    this.audio.addEventListener('error', (e) => {
      console.error('Audio playback error:', this.currentTrack?.audioPath, e);
    });
  }

  _ensureWebAudio() {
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
      this.analyser.smoothingTimeConstant = 0.78;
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
    const changed = safeIdx !== this.currentIndex || !this.audio.src;
    this.currentIndex = safeIdx;
    const track = this.currentTrack;

    document.documentElement.dataset.album = track.albumId;

    if (changed) {
      clearTimeout(this._seekVerifyTimer);
      this._seekSeq += 1;
      this.pendingSeekTarget = null;
      this.pendingAutoplay = false;

      this.audio.pause();
      const cachedBlob = this.blobCache.get(track.id);
      this.audio.src = cachedBlob || encodeAssetPath(track.audioPath);
      this.audio.load();

      if (!cachedBlob && this._isCompactWebAudio(track)) {
        this._ensureBlobForTrack(track);
      }

      this.state.trackId = track.id;
      this.state.albumId = track.albumId;
      this.state.duration = track.durationSec;
      this.state.currentTime = 0;
      this.state.progress = 0;
      this._syncCursors(0);
      this.cb.onTrackChange?.(track, safeIdx);
      this._emitLyricAt(0, true);
    }

    if (autoplay) return this.play();
    return Promise.resolve();
  }

  loadTrackById(trackId, autoplay = false) {
    const idx = this.tracks.findIndex((t) => t.id === trackId);
    if (idx !== -1) return this.loadTrack(idx, autoplay);
    return Promise.resolve();
  }

  loadAlbumById(albumId, autoplay = false) {
    const idx = this.tracks.findIndex((t) => t.albumId === albumId);
    if (idx !== -1) return this.loadTrack(idx, autoplay);
    return Promise.resolve();
  }

  async play() {
    if (!this.audio.src) {
      const cachedBlob = this.blobCache.get(this.currentTrack.id);
      this.audio.src = cachedBlob || encodeAssetPath(this.currentTrack.audioPath);
    }
    this._ensureWebAudio();
    try {
      await this.audio.play();
      this.state.kickPulse = Math.max(this.state.kickPulse, 0.72);
    } catch (err) {
      console.warn('Playback interrupted:', err);
    }
  }

  pause() {
    this.audio.pause();
  }

  togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  nextTrack(autoplay = this.isPlaying) {
    return this.loadTrack(this.currentIndex + 1, autoplay);
  }

  prevTrack(autoplay = this.isPlaying) {
    if ((this.audio.currentTime || 0) > 4) {
      this.seekTo(0, autoplay);
      return Promise.resolve();
    }
    return this.loadTrack(this.currentIndex - 1, autoplay);
  }

  setVolume(val) {
    this.audio.volume = Math.max(0, Math.min(1, Number(val)));
  }

  _canSeekDirectlyTo(target) {
    if (this.audio.src.startsWith('blob:')) return true;
    const seekable = this.audio.seekable;
    if (!seekable || seekable.length === 0) return false;
    for (let i = 0; i < seekable.length; i++) {
      if (target >= seekable.start(i) - 0.5 && target <= seekable.end(i) + 0.5) return true;
    }
    return false;
  }

  async _promoteToBlobAndSeek(track, target, autoplay, seq) {
    const blobUrl = await this._ensureBlobForTrack(track);
    if (!blobUrl || seq !== this._seekSeq || this.currentTrack?.id !== track.id) return;
    this.pendingSeekTarget = target;
    this.pendingAutoplay = autoplay || this.isPlaying;
    this.audio.src = blobUrl;
    this.audio.load();
  }

  _applyNativeSeek(target, autoplay) {
    const track = this.currentTrack;
    const dur = Number.isFinite(this.audio.duration) && this.audio.duration > 0
      ? this.audio.duration
      : track.durationSec;
    const seq = ++this._seekSeq;

    if (target > 1.5 && !this._canSeekDirectlyTo(target)) {
      this.state.currentTime = target;
      this.state.progress = dur > 0 ? target / dur : 0;
      this._emitLyricAt(target, true);
      this._promoteToBlobAndSeek(track, target, autoplay, seq);
      return;
    }

    try {
      this.audio.currentTime = target;
    } catch {
      this.pendingSeekTarget = target;
      this.pendingAutoplay = autoplay;
      return;
    }

    this._syncCursors(target);
    this.state.currentTime = target;
    this.state.progress = dur > 0 ? target / dur : 0;
    this._emitLyricAt(target, true);

    if (autoplay && this.audio.paused) {
      this.play();
    }

    clearTimeout(this._seekVerifyTimer);
    if (target > 2.5 && !this.audio.src.startsWith('blob:')) {
      this._seekVerifyTimer = setTimeout(() => {
        if (seq !== this._seekSeq || this.currentTrack?.id !== track.id) return;
        const actual = this.audio.currentTime || 0;
        if (Math.abs(actual - target) > 3.5 && actual < 2.5) {
          this._promoteToBlobAndSeek(track, target, autoplay || this.isPlaying, seq);
        }
      }, 280);
    }
  }

  seekTo(seconds, autoplay = false) {
    const track = this.currentTrack;
    const dur = Number.isFinite(this.audio.duration) && this.audio.duration > 0
      ? this.audio.duration
      : track.durationSec;
    const target = Math.max(0, Math.min(dur - 0.15, seconds));

    if (!this.audio.src) {
      const cachedBlob = this.blobCache.get(track.id);
      this.audio.src = cachedBlob || encodeAssetPath(track.audioPath);
      this.pendingSeekTarget = target;
      this.pendingAutoplay = autoplay;
      this.audio.load();
      return;
    }

    const cachedBlob = this.blobCache.get(track.id);
    if (cachedBlob && !this.audio.src.startsWith('blob:')) {
      this._seekSeq += 1;
      this.pendingSeekTarget = target;
      this.pendingAutoplay = autoplay || this.isPlaying;
      this.audio.src = cachedBlob;
      this.audio.load();
      this.state.currentTime = target;
      this.state.progress = dur > 0 ? target / dur : 0;
      this._emitLyricAt(target, true);
      return;
    }

    if (this.audio.readyState >= 1) {
      this._applyNativeSeek(target, autoplay);
    } else {
      this.pendingSeekTarget = target;
      this.pendingAutoplay = autoplay || this.isPlaying;
      this.state.currentTime = target;
      this.state.progress = dur > 0 ? target / dur : 0;
      this._emitLyricAt(target, true);
    }
  }

  jumpToClimax(cueIdx, autoplay = true) {
    const pts = this.currentTrack.climaxPoints || [];
    if (!pts.length) return;
    const idx = ((cueIdx % pts.length) + pts.length) % pts.length;
    const pt = pts[idx];
    this.seekTo(pt.t, autoplay);
    this.state.climaxGlow = 1.0;
    this.state.kickPulse = 0.9;
    this.cb.onClimax?.(pt, idx);
  }

  jumpToNextClimax() {
    const pts = this.currentTrack.climaxPoints || [];
    if (!pts.length) return;
    const now = this.audio.currentTime || 0;
    let nextIdx = pts.findIndex((p) => p.t > now + 2.5);
    if (nextIdx === -1) nextIdx = 0;
    this.jumpToClimax(nextIdx, true);
  }

  _syncCursors(timeSec) {
    const beats = this.currentTrack?.beats || [];
    let lo = 0;
    let hi = beats.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid].t < timeSec - 0.03) lo = mid + 1;
      else hi = mid;
    }
    this.beatCursor = lo;
    this.lastTime = timeSec;
  }

  _sampleEnergyCurve(track, t) {
    const curve = track.energyCurve;
    if (!curve || !curve.length) return { bass: 0, mid: 0, high: 0, rms: 0 };
    const idxFloat = t * 2;
    const i0 = Math.max(0, Math.min(curve.length - 1, Math.floor(idxFloat)));
    const i1 = Math.min(curve.length - 1, i0 + 1);
    const frac = idxFloat - i0;
    const a = curve[i0];
    const b = curve[i1];
    return {
      bass: a.bass + (b.bass - a.bass) * frac,
      mid: a.mid + (b.mid - a.mid) * frac,
      high: a.high + (b.high - a.high) * frac,
      rms: a.rms + (b.rms - a.rms) * frac,
    };
  }

  _readLiveFFT() {
    if (!this.analyser || !this.freqData || !this.ctx) return null;
    this.analyser.getByteFrequencyData(this.freqData);
    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    const bassEnd = Math.max(2, Math.floor(190 / binHz));
    const midEnd = Math.max(bassEnd + 2, Math.floor(2400 / binHz));
    const highEnd = Math.min(this.freqData.length - 1, Math.floor(11000 / binHz));

    const avg = (s, e) => {
      let sum = 0;
      const n = Math.max(1, e - s);
      for (let i = s; i < e; i++) sum += this.freqData[i];
      return sum / (n * 255);
    };
    const bass = avg(1, bassEnd);
    const mid = avg(bassEnd, midEnd);
    const high = avg(midEnd, highEnd);
    const rms = bass * 0.4 + mid * 0.4 + high * 0.2;
    if (rms < 0.002) return null;
    return {
      bass: Math.min(1, bass * 1.2),
      mid: Math.min(1, mid * 1.45),
      high: Math.min(1, high * 1.8),
      rms: Math.min(1, rms * 1.38),
    };
  }

  _emitLyricAt(t, force = false) {
    const lyrics = this.currentTrack?.lyrics || [];
    let activeIdx = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i].t <= t + 0.14) activeIdx = i;
      else break;
    }
    if (force || activeIdx !== this.lastLyricIndex) {
      this.lastLyricIndex = activeIdx;
      this.cb.onLyricChange?.({
        index: activeIdx,
        prev: activeIdx > 0 ? lyrics[activeIdx - 1].text : '',
        current: activeIdx >= 0 ? lyrics[activeIdx].text : '',
        next: activeIdx + 1 < lyrics.length ? lyrics[activeIdx + 1].text : '',
      });
    }
  }

  _writeCssVars(bass, mid, high, rms, kick, snare, peak, climax) {
    const root = document.documentElement.style;
    root.setProperty('--audio-bass', bass.toFixed(3));
    root.setProperty('--audio-mid', mid.toFixed(3));
    root.setProperty('--audio-high', high.toFixed(3));
    root.setProperty('--audio-rms', rms.toFixed(3));
    root.setProperty('--beat-kick', kick.toFixed(3));
    root.setProperty('--beat-snare', snare.toFixed(3));
    root.setProperty('--beat-peak', peak.toFixed(3));
    root.setProperty('--climax-glow', climax.toFixed(3));
  }

  _startLoop() {
    const tick = () => {
      const track = this.currentTrack;
      const dur = Number.isFinite(this.audio.duration) && this.audio.duration > 0
        ? this.audio.duration
        : track.durationSec;
      const now = this.pendingSeekTarget !== null
        ? this.pendingSeekTarget
        : (this.audio.currentTime || 0);

      // Gentle, lyrical exponential decay
      this.state.kickPulse *= 0.89;
      this.state.snarePulse *= 0.88;
      this.state.peakPulse *= 0.9;
      this.state.climaxGlow *= 0.94;
      if (this.state.kickPulse < 0.004) this.state.kickPulse = 0;
      if (this.state.snarePulse < 0.004) this.state.snarePulse = 0;
      if (this.state.peakPulse < 0.004) this.state.peakPulse = 0;
      if (this.state.climaxGlow < 0.004) this.state.climaxGlow = 0;

      if (this.isPlaying && track && this.pendingSeekTarget === null) {
        if (now + 0.5 < this.lastTime) this._syncCursors(now);

        const beats = track.beats || [];
        while (this.beatCursor < beats.length && beats[this.beatCursor].t <= now + 0.02) {
          const beat = beats[this.beatCursor++];
          if (now - beat.t < 0.15) {
            const s = Math.max(0.35, Math.min(1, beat.s));
            if (beat.b === 'kick') this.state.kickPulse = Math.max(this.state.kickPulse, s);
            else if (beat.b === 'snare') this.state.snarePulse = Math.max(this.state.snarePulse, s);
            else {
              this.state.peakPulse = Math.max(this.state.peakPulse, s);
              this.state.kickPulse = Math.max(this.state.kickPulse, s * 0.8);
            }
            this.cb.onBeat?.(beat);
          }
        }

        const pts = track.climaxPoints || [];
        for (let i = 0; i < pts.length; i++) {
          if (this.lastTime < pts[i].t && now >= pts[i].t && now - pts[i].t < 0.5) {
            this.state.climaxGlow = 1.0;
            this.cb.onClimax?.(pts[i], i);
          }
        }

        const curveE = this._sampleEnergyCurve(track, now);
        const liveE = this._readLiveFFT();
        const tBass = liveE ? liveE.bass * 0.72 + curveE.bass * 0.28 : curveE.bass;
        const tMid = liveE ? liveE.mid * 0.72 + curveE.mid * 0.28 : curveE.mid;
        const tHigh = liveE ? liveE.high * 0.72 + curveE.high * 0.28 : curveE.high;
        const tRms = liveE ? liveE.rms * 0.7 + curveE.rms * 0.3 : curveE.rms;

        this.state.bass += (tBass - this.state.bass) * 0.28;
        this.state.mid += (tMid - this.state.mid) * 0.28;
        this.state.high += (tHigh - this.state.high) * 0.28;
        this.state.rms += (tRms - this.state.rms) * 0.26;

        this._emitLyricAt(now, false);
      } else {
        this.state.bass *= 0.9;
        this.state.mid *= 0.9;
        this.state.high *= 0.9;
        this.state.rms *= 0.9;
      }

      this.lastTime = now;
      this.state.duration = dur;
      if (this._previewProgress !== null) {
        this.state.progress = this._previewProgress;
        this.state.currentTime = this._previewProgress * dur;
      } else {
        this.state.currentTime = now;
        this.state.progress = dur > 0 ? Math.max(0, Math.min(1, now / dur)) : 0;
      }

      const scale = this.motionMode === 'still' ? 0 : this.motionMode === 'gentle' ? 0.45 : 1;
      if (this.motionMode !== 'still') {
        this._writeCssVars(
          this.state.bass * scale,
          this.state.mid * scale,
          this.state.high * scale,
          this.state.rms * scale,
          this.state.kickPulse * scale,
          this.state.snarePulse * scale,
          this.state.peakPulse * scale,
          this.state.climaxGlow * scale
        );
      }

      this.cb.onFrame?.(this.state);
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }
}
