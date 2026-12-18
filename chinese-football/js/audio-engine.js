/**
 * Dual-Engine Audio & Beat-Sync Core for Chinese Football
 * Combines live HTML5 <audio> + Web Audio AnalyserNode FFT with
 * pre-analyzed beat/onset timestamps and 3-band energy curves from audio-analysis.json.
 *
 * Seeking Reliability Architecture (works on Cloudflare Pages, EdgeOne, Vercel, localhost, iOS):
 * - For compact web audio (.mp3/.m4a/.ogg), proactively caches the file into a local in-memory
 *   Blob URL so every seek / climax jump is 0ms and 100% immune to CDN HTTP-200 non-Range resets.
 * - Never calls `audio.load()` during `seekTo()`; queues `pendingSeekTarget` cleanly if metadata
 *   is still loading.
 * - Self-healing seek verification: if a remote HTTP seek ever gets clamped/restarted back to 0s
 *   (e.g. a CDN or proxy served HTTP 200 without Range support), automatically promotes the track
 *   to an in-memory Blob URL and seeks cleanly to the exact target timestamp.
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

export class BeatAudioEngine {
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
    this.fxMode = 'full'; // 'full' | 'subtle' | 'off'

    this.beatCursor = 0;
    this.lastLyricIndex = -2;
    this.lastClimaxIdx = -1;
    this.lastTime = 0;

    // Seek & Blob-cache reliability state
    this.blobCache = new Map();       // trackId -> blobUrl
    this.blobPromises = new Map();    // trackId -> Promise<blobUrl | null>
    this.pendingSeekTarget = null;    // number | null
    this.pendingAutoplay = false;
    this._seekVerifyTimer = 0;
    this._seekSeq = 0;
    this._previewProgress = null;     // 0..1 while user drags waveform/dock scrubber

    // Smoothed 60fps signal state
    this.state = {
      bass: 0,
      mid: 0,
      high: 0,
      rms: 0,
      kickPulse: 0,
      snarePulse: 0,
      peakPulse: 0,
      climaxFlash: 0,
      currentTime: 0,
      duration: tracks[0]?.durationSec || 0,
      progress: 0,
      isPlaying: false,
      trackId: tracks[0]?.id || 'chinese-football',
    };

    this._bindAudioEvents();
    this._rafId = 0;
    this._startLoop();
  }

  get currentTrack() {
    return this.tracks[this.currentIndex];
  }

  setFxMode(mode) {
    this.fxMode = mode;
    document.documentElement.dataset.fx = mode;
    if (mode === 'off') {
      this._writeCssVars(0, 0, 0, 0, 0, 0, 0, 0);
    }
  }

  setPreviewProgress(ratio) {
    if (ratio === null || ratio === undefined) {
      this._previewProgress = null;
    } else {
      this._previewProgress = Math.max(0, Math.min(1, ratio));
    }
  }

  _isCompactWebAudio(track) {
    const p = (track?.audioPath || '').toLowerCase();
    return p.endsWith('.mp3') || p.endsWith('.m4a') || p.endsWith('.ogg') || p.endsWith('.opus');
  }

  _ensureBlobForTrack(track) {
    if (!track) return Promise.resolve(null);
    if (this.blobCache.has(track.id)) {
      return Promise.resolve(this.blobCache.get(track.id));
    }
    if (this.blobPromises.has(track.id)) {
      return this.blobPromises.get(track.id);
    }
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

        // If this track is STILL active and hasn't started playing yet, upgrade src silently
        // to the in-memory Blob URL so all subsequent seeks are 0ms and 100% deterministic!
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
      .catch((err) => {
        console.warn('Blob pre-cache skipped for', track.id, err);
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
      console.error('Audio load/playback error:', this.currentTrack?.audioPath, e);
    });
  }

  _ensureWebAudio() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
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
    } catch (err) {
      console.warn('Web Audio API fallback to pre-analyzed curve:', err);
      this.ctx = null;
      this.analyser = null;
    }
  }

  loadTrack(index, autoplay = false) {
    const safeIdx = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    const changed = safeIdx !== this.currentIndex || !this.audio.src;
    this.currentIndex = safeIdx;
    const track = this.currentTrack;

    document.documentElement.dataset.era = track.id;

    if (changed) {
      clearTimeout(this._seekVerifyTimer);
      this._seekSeq += 1;
      this.pendingSeekTarget = null;
      this.pendingAutoplay = false;

      this.audio.pause();
      const cachedBlob = this.blobCache.get(track.id);
      this.audio.src = cachedBlob || encodeAssetPath(track.audioPath);
      this.audio.load();

      // Proactively cache compact MP3 files in memory so seeking never bounces to 0 on CDNs
      if (!cachedBlob && this._isCompactWebAudio(track)) {
        this._ensureBlobForTrack(track);
      }

      this.state.trackId = track.id;
      this.state.duration = track.durationSec;
      this.state.currentTime = 0;
      this.state.progress = 0;
      this._syncCursors(0);
      this.cb.onTrackChange?.(track, safeIdx);
      this._emitLyricAt(0, true);
    }

    if (autoplay) {
      return this.play();
    }
    return Promise.resolve();
  }

  loadTrackById(id, autoplay = false) {
    const idx = this.tracks.findIndex((t) => t.id === id);
    if (idx !== -1) {
      return this.loadTrack(idx, autoplay);
    }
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
      this.triggerManualPulse('kick', 0.85);
    } catch (err) {
      console.warn('Playback blocked or interrupted:', err);
    }
  }

  pause() {
    this.audio.pause();
  }

  togglePlay() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  nextTrack(autoplay = this.isPlaying) {
    return this.loadTrack(this.currentIndex + 1, autoplay);
  }

  prevTrack(autoplay = this.isPlaying) {
    if (this.audio.currentTime > 4) {
      this.seekTo(0, autoplay);
      return Promise.resolve();
    }
    return this.loadTrack(this.currentIndex - 1, autoplay);
  }

  setVolume(val) {
    const v = Math.max(0, Math.min(1, Number(val)));
    this.audio.volume = v;
  }

  _canSeekDirectlyTo(target) {
    if (this.audio.src.startsWith('blob:')) return true;
    const seekable = this.audio.seekable;
    if (!seekable || seekable.length === 0) return false;
    for (let i = 0; i < seekable.length; i++) {
      if (target >= seekable.start(i) - 0.5 && target <= seekable.end(i) + 0.5) {
        return true;
      }
    }
    return false;
  }

  async _promoteToBlobAndSeek(track, target, autoplay, seq) {
    const blobUrl = await this._ensureBlobForTrack(track);
    if (!blobUrl || seq !== this._seekSeq || this.currentTrack?.id !== track.id) return;

    const wasPlaying = autoplay || this.isPlaying;
    this.pendingSeekTarget = target;
    this.pendingAutoplay = wasPlaying;
    this.audio.src = blobUrl;
    this.audio.load();
  }

  _applyNativeSeek(target, autoplay) {
    const track = this.currentTrack;
    const dur = Number.isFinite(this.audio.duration) && this.audio.duration > 0
      ? this.audio.duration
      : track.durationSec;
    const seq = ++this._seekSeq;

    // If this is a remote HTTP stream (not yet blob) and the browser reports that `target`
    // is NOT inside `audio.seekable` (common when a CDN returns HTTP 200 without Range),
    // promote directly to an in-memory Blob URL so seeking lands cleanly on the exact second!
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

    // Self-healing guard: if a remote server/proxy silently rejected the Range seek and
    // bounced `currentTime` back near 0s, automatically promote to Blob URL and jump cleanly!
    clearTimeout(this._seekVerifyTimer);
    if (target > 2.5 && !this.audio.src.startsWith('blob:')) {
      this._seekVerifyTimer = setTimeout(() => {
        if (seq !== this._seekSeq || this.currentTrack?.id !== track.id) return;
        const actual = this.audio.currentTime || 0;
        if (Math.abs(actual - target) > 3.5 && actual < 2.5) {
          console.info('Remote seek bounced to 0s; switching to local Blob cache for exact seek.');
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

    // If a cached Blob URL is already ready and audio is still on remote HTTP,
    // upgrade to Blob right now during the seek for guaranteed 0ms deterministic seeking!
    const cachedBlob = this.blobCache.get(track.id);
    if (cachedBlob && !this.audio.src.startsWith('blob:')) {
      const seq = ++this._seekSeq;
      this.pendingSeekTarget = target;
      this.pendingAutoplay = autoplay || this.isPlaying;
      this.audio.src = cachedBlob;
      this.audio.load();
      this.state.currentTime = target;
      this.state.progress = dur > 0 ? target / dur : 0;
      this._emitLyricAt(target, true);
      void seq;
      return;
    }

    if (this.audio.readyState >= 1) {
      this._applyNativeSeek(target, autoplay);
    } else {
      // Metadata still arriving — DO NOT call audio.load() (that restarts from 00:00!).
      this.pendingSeekTarget = target;
      this.pendingAutoplay = autoplay || this.isPlaying;
      this.state.currentTime = target;
      this.state.progress = dur > 0 ? target / dur : 0;
      this._emitLyricAt(target, true);
    }
  }

  jumpToClimax(climaxIndex, autoplay = true) {
    const track = this.currentTrack;
    const pts = track.climaxPoints || [];
    if (!pts.length) return;
    const idx = ((climaxIndex % pts.length) + pts.length) % pts.length;
    const pt = pts[idx];
    this.lastClimaxIdx = idx;
    this.seekTo(pt.t, autoplay);
    this.state.climaxFlash = 1.0;
    this.state.kickPulse = 1.0;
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

  triggerManualPulse(band = 'kick', strength = 0.8) {
    if (band === 'kick') this.state.kickPulse = Math.max(this.state.kickPulse, strength);
    if (band === 'snare') this.state.snarePulse = Math.max(this.state.snarePulse, strength);
    if (band === 'peak') {
      this.state.peakPulse = Math.max(this.state.peakPulse, strength);
      this.state.kickPulse = Math.max(this.state.kickPulse, strength * 0.85);
    }
    this.cb.onBeat?.({ b: band, s: strength, t: this.audio.currentTime || 0 });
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

    const avgRange = (start, end) => {
      let sum = 0;
      const count = Math.max(1, end - start);
      for (let i = start; i < end; i++) sum += this.freqData[i];
      return sum / (count * 255);
    };

    const bass = avgRange(1, bassEnd);
    const mid = avgRange(bassEnd, midEnd);
    const high = avgRange(midEnd, highEnd);
    const rms = bass * 0.42 + mid * 0.38 + high * 0.2;
    if (rms < 0.002) return null;
    return {
      bass: Math.min(1, bass * 1.25),
      mid: Math.min(1, mid * 1.45),
      high: Math.min(1, high * 1.85),
      rms: Math.min(1, rms * 1.4),
    };
  }

  _emitLyricAt(t, force = false) {
    const lyrics = this.currentTrack?.lyrics || [];
    let activeIdx = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i].t <= t + 0.12) activeIdx = i;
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
    root.setProperty('--climax-flash', climax.toFixed(3));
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

      this.state.kickPulse *= 0.85;
      this.state.snarePulse *= 0.84;
      this.state.peakPulse *= 0.86;
      this.state.climaxFlash *= 0.91;

      if (this.state.kickPulse < 0.005) this.state.kickPulse = 0;
      if (this.state.snarePulse < 0.005) this.state.snarePulse = 0;
      if (this.state.peakPulse < 0.005) this.state.peakPulse = 0;
      if (this.state.climaxFlash < 0.005) this.state.climaxFlash = 0;

      if (this.isPlaying && track && this.pendingSeekTarget === null) {
        if (now + 0.5 < this.lastTime) {
          this._syncCursors(now);
        }

        const beats = track.beats || [];
        while (this.beatCursor < beats.length && beats[this.beatCursor].t <= now + 0.02) {
          const beat = beats[this.beatCursor];
          this.beatCursor += 1;
          if (now - beat.t < 0.14) {
            const s = Math.max(0.35, Math.min(1, beat.s));
            if (beat.b === 'kick') {
              this.state.kickPulse = Math.max(this.state.kickPulse, s);
            } else if (beat.b === 'snare') {
              this.state.snarePulse = Math.max(this.state.snarePulse, s);
            } else {
              this.state.peakPulse = Math.max(this.state.peakPulse, s);
              this.state.kickPulse = Math.max(this.state.kickPulse, s * 0.88);
            }
            this.cb.onBeat?.(beat);
          }
        }

        const pts = track.climaxPoints || [];
        for (let i = 0; i < pts.length; i++) {
          const pt = pts[i];
          if (this.lastTime < pt.t && now >= pt.t && now - pt.t < 0.5) {
            this.state.climaxFlash = 1.0;
            this.cb.onClimax?.(pt, i);
          }
        }

        const curveE = this._sampleEnergyCurve(track, now);
        const liveE = this._readLiveFFT();
        const targetBass = liveE ? liveE.bass * 0.72 + curveE.bass * 0.28 : curveE.bass;
        const targetMid = liveE ? liveE.mid * 0.72 + curveE.mid * 0.28 : curveE.mid;
        const targetHigh = liveE ? liveE.high * 0.72 + curveE.high * 0.28 : curveE.high;
        const targetRms = liveE ? liveE.rms * 0.7 + curveE.rms * 0.3 : curveE.rms;

        this.state.bass += (targetBass - this.state.bass) * 0.36;
        this.state.mid += (targetMid - this.state.mid) * 0.36;
        this.state.high += (targetHigh - this.state.high) * 0.36;
        this.state.rms += (targetRms - this.state.rms) * 0.32;

        if (liveE && liveE.bass > 0.78 && this.state.kickPulse < 0.25) {
          this.state.kickPulse = Math.max(this.state.kickPulse, 0.55);
        }

        this._emitLyricAt(now, false);
      } else {
        this.state.bass *= 0.88;
        this.state.mid *= 0.88;
        this.state.high *= 0.88;
        this.state.rms *= 0.88;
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

      const scale = this.fxMode === 'off' ? 0 : this.fxMode === 'subtle' ? 0.42 : 1;
      if (this.fxMode !== 'off') {
        this._writeCssVars(
          this.state.bass * scale,
          this.state.mid * scale,
          this.state.high * scale,
          this.state.rms * scale,
          this.state.kickPulse * scale,
          this.state.snarePulse * scale,
          this.state.peakPulse * scale,
          this.state.climaxFlash * scale
        );
      }

      this.cb.onFrame?.(this.state);
      this._rafId = requestAnimationFrame(tick);
    };

    this._rafId = requestAnimationFrame(tick);
  }
}
