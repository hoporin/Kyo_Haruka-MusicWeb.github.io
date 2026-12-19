/**
 * Cui Jian Soundwall Archive Controller
 * Coordinates 7 studio albums, 18 FLAC/MP3 master tracks, 7 audio-reactive tape choreographies,
 * 5-channel real-time LED ensemble meters, 3-color manifesto deck, and 6 Bilibili 35mm screenings.
 */

import { SoundwallAudioEngine, formatTime } from './audio-engine.js';
import { HeroScopeCanvas, DeckVisuals, VuWaveRenderer } from './tape-visuals.js';

const DECK_ALGO_LABELS = {
  changzheng: 'SUONA & MARCH // 唢呐行进声墙',
  jiejue: 'RED CLOTH & GUZHENG // 红布与古筝弦波',
  hongqixia: 'JAZZ-ROCK PULSE // 爵士打击乐脉冲',
  wuneng: '90s OSCILLOSCOPE // 双通道示波器',
  yanse: 'RGB TRI-COLOR // 红黄蓝三色频谱',
  guangdong: 'FROZEN PRISM // 冰裂棱镜射线',
  feigou: 'SPOTLIGHT & B-SIDE // 聚光与B面磁带',
};

const SIGNAL_CYCLE = [
  { mode: 'full', label: '声场: 全开' },
  { mode: 'subtle', label: '声场: 克制' },
  { mode: 'static', label: '声场: 静态' },
];

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

async function loadJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${path}`);
  return res.json();
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function cleanCueText(raw, idx) {
  if (!raw) return ['前奏落拍', '核心副歌', '终章爆发'][idx] || `CUE 0${idx + 1}`;
  const cleaned = raw.replace(/^Chorus:\s*/i, '').trim();
  return cleaned.length > 12 ? `${cleaned.slice(0, 12)}…` : cleaned;
}

async function init() {
  const [bandData, audioRaw] = await Promise.all([
    loadJSON('data/band-data.json'),
    loadJSON('data/audio-analysis.json'),
  ]);

  const rawTracks = Array.isArray(audioRaw) ? audioRaw : (audioRaw.tracks || []);
  const tracks = rawTracks.map((t) => ({
    ...t,
    audioPath: t.audioPath || `${t.folder}/${t.file}.flac`,
    coverPath: t.coverPath || t.cover,
  }));

  const albums = bandData.discography || [];
  const albumById = new Map(albums.map((a) => [a.id, a]));
  const tracksByAlbum = new Map();
  const trackById = new Map(tracks.map((t) => [t.id, t]));
  for (const t of tracks) {
    if (!tracksByAlbum.has(t.albumId)) tracksByAlbum.set(t.albumId, []);
    tracksByAlbum.get(t.albumId).push(t);
  }

  const heroScope = new HeroScopeCanvas($('#hero-scope-canvas'));
  const deckVisuals = new DeckVisuals($('#deck-visual-canvas'));
  const vuWave = new VuWaveRenderer($('#vu-wave-canvas'));

  const deckEl = $('#master-deck');
  let surgeTimer = 0;
  let activeVideoIdx = 0;
  let isVideoOpen = false;
  const ensembleMeters = []; // { bandKey, segs: HTMLElement[] }

  // Render editorial & rack sections
  renderHeroChannels(albums);
  renderTapeRack(albums, tracksByAlbum);
  renderEnsembleSection(bandData, ensembleMeters);
  renderManifestoTabs(bandData);
  renderFootageAndChronology(bandData, albumById);
  renderFooter(bandData);

  // Hoisted helpers (declared BEFORE SoundwallAudioEngine init!)
  function closeVideoPlayer() {
    isVideoOpen = false;
    const wrap = $('#video-iframe-wrap');
    if (wrap) {
      wrap.innerHTML = '';
      wrap.hidden = true;
    }
    const playBtn = $('#video-play-btn');
    const closeBtn = $('#video-close-btn');
    if (playBtn) playBtn.hidden = false;
    if (closeBtn) closeBtn.hidden = true;
  }

  function handlePlayToggle() {
    if (isVideoOpen) closeVideoPlayer();
    engine.togglePlay();
  }

  function applySignalMode(entry) {
    engine.setSignalMode(entry.mode);
    const btn = $('#signal-fx-btn');
    if (btn) btn.textContent = entry.label;
  }

  const engine = new SoundwallAudioEngine(tracks, {
    onTrackChange: (track) => {
      deckVisuals.setAlbum(track.albumId);
      vuWave.setTrack(track);
      syncTrackAndAlbumUI(track, albumById.get(track.albumId), engine.isPlaying);
    },
    onPlayStateChange: (playing) => {
      syncPlayButtons(engine.currentTrack, playing);
    },
    onBeat: (beat) => {
      if (engine.signalMode === 'static') return;
      deckVisuals.onBeat(beat);
    },
    onClimax: () => {
      if (engine.signalMode === 'static' || !deckEl) return;
      deckEl.classList.add('is-surge');
      clearTimeout(surgeTimer);
      surgeTimer = setTimeout(() => deckEl.classList.remove('is-surge'), 700);
    },
    onLyricChange: (lrc) => {
      syncLyricsUI(engine.currentTrack, lrc);
    },
    onFrame: (state) => {
      heroScope.render(state, engine.signalMode);
      deckVisuals.render(state, engine.signalMode);
      vuWave.render(state.progress, state.kickPulse);
      updateEnsembleMeters(state, ensembleMeters);
      updateTimeAndDock(state);
    },
  });

  // Respect prefers-reduced-motion
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let signalIdx = prefersReduced ? 1 : 0;
  applySignalMode(SIGNAL_CYCLE[signalIdx]);

  // Default opening track: CH.01 · 1989 《一无所有》 (iconic birth of Chinese Rock!)
  const defaultIdx = Math.max(0, tracks.findIndex((t) => t.id === 'yiwu-suoyou'));
  engine.loadTrack(defaultIdx, false);

  // Deterministic visibility for floating monitor dock (strictly hidden while #signal is visible!)
  const heroEl = $('#signal');
  function updateMonitorVisibility() {
    if (!heroEl) {
      document.body.classList.add('show-monitor');
      return;
    }
    const pastHero = heroEl.getBoundingClientRect().bottom <= 140;
    document.body.classList.toggle('show-monitor', pastHero);
  }
  window.addEventListener('scroll', updateMonitorVisibility, { passive: true });
  window.addEventListener('resize', updateMonitorVisibility, { passive: true });
  updateMonitorVisibility();

  // ------------------------------------------------------------------------
  // Interactive Wiring
  // ------------------------------------------------------------------------
  $('#signal-fx-btn')?.addEventListener('click', () => {
    signalIdx = (signalIdx + 1) % SIGNAL_CYCLE.length;
    applySignalMode(SIGNAL_CYCLE[signalIdx]);
  });

  $('#nav-play-btn')?.addEventListener('click', handlePlayToggle);
  $('#hero-play-btn')?.addEventListener('click', handlePlayToggle);
  $('#btn-play-deck')?.addEventListener('click', handlePlayToggle);
  $('#dock-play')?.addEventListener('click', handlePlayToggle);

  $('#btn-prev')?.addEventListener('click', () => engine.prevTrack(true));
  $('#dock-prev')?.addEventListener('click', () => engine.prevTrack(true));
  $('#btn-next')?.addEventListener('click', () => engine.nextTrack(true));
  $('#dock-next')?.addEventListener('click', () => engine.nextTrack(true));
  $('#dock-cue-btn')?.addEventListener('click', () => {
    if (isVideoOpen) closeVideoPlayer();
    engine.jumpToNextClimax();
  });

  $('#hero-channels')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.ch-btn');
    if (!btn) return;
    if (isVideoOpen) closeVideoPlayer();
    engine.loadAlbumById(btn.dataset.albumId, engine.isPlaying);
  });

  $('#tape-rack')?.addEventListener('click', (ev) => {
    const slot = ev.target.closest('.tape-slot');
    if (!slot) return;
    if (isVideoOpen) closeVideoPlayer();
    const shouldPlay = engine.isPlaying || slot.dataset.albumId === engine.currentTrack.albumId;
    engine.loadAlbumById(slot.dataset.albumId, shouldPlay);
  });

  $('#footer-next-album')?.addEventListener('click', () => {
    if (isVideoOpen) closeVideoPlayer();
    const curIdx = albums.findIndex((a) => a.id === engine.currentTrack.albumId);
    const nextAlb = albums[(curIdx + 1) % albums.length];
    if (nextAlb) {
      engine.loadAlbumById(nextAlb.id, true);
      $('#deck')?.scrollIntoView({ behavior: 'smooth' });
    }
  });

  // Volume sync
  const syncVol = (val) => {
    engine.setVolume(val);
    const dv = $('#deck-volume');
    const mv = $('#dock-volume');
    if (dv) dv.value = val;
    if (mv) mv.value = val;
  };
  $('#deck-volume')?.addEventListener('input', (e) => syncVol(e.target.value));
  $('#dock-volume')?.addEventListener('input', (e) => syncVol(e.target.value));

  // Dock collapse
  $('#dock-collapse')?.addEventListener('click', () => {
    const dock = $('#monitor-dock');
    const collapsed = dock.classList.toggle('is-collapsed');
    $('#dock-collapse').textContent = collapsed ? '▴' : '▾';
  });

  // 160-Bar VU Spectrum Scrubber (preview on drag, commit seek ONCE on release)
  const waveWrap = $('#vu-wave-wrap');
  const waveTip = $('#vu-wave-tip');
  if (waveWrap) {
    let dragging = false;
    let ratio = 0;
    const calc = (ev) => {
      const r = waveWrap.getBoundingClientRect();
      return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    };
    waveWrap.addEventListener('pointerdown', (ev) => {
      dragging = true;
      ratio = calc(ev);
      waveWrap.setPointerCapture(ev.pointerId);
      engine.setPreviewProgress(ratio);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      if (waveTip) {
        waveTip.style.left = `${ratio * 100}%`;
        waveTip.textContent = formatTime(ratio * dur);
      }
    });
    waveWrap.addEventListener('pointermove', (ev) => {
      const r = calc(ev);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      if (waveTip) {
        waveTip.style.left = `${r * 100}%`;
        waveTip.textContent = formatTime(r * dur);
      }
      if (dragging) {
        ratio = r;
        engine.setPreviewProgress(ratio);
      }
    });
    const commit = () => {
      if (!dragging) return;
      dragging = false;
      engine.setPreviewProgress(null);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      engine.seekTo(ratio * dur, engine.isPlaying);
    };
    waveWrap.addEventListener('pointerup', commit);
    waveWrap.addEventListener('pointercancel', () => {
      dragging = false;
      engine.setPreviewProgress(null);
    });
  }

  // Dock progress scrubber
  const dockProg = $('#dock-progress');
  if (dockProg) {
    let dragging = false;
    let ratio = 0;
    const calc = (ev) => {
      const r = dockProg.getBoundingClientRect();
      return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    };
    dockProg.addEventListener('pointerdown', (ev) => {
      dragging = true;
      ratio = calc(ev);
      dockProg.setPointerCapture(ev.pointerId);
      engine.setPreviewProgress(ratio);
    });
    dockProg.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      ratio = calc(ev);
      engine.setPreviewProgress(ratio);
    });
    dockProg.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      engine.setPreviewProgress(null);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      engine.seekTo(ratio * dur, engine.isPlaying);
    });
    dockProg.addEventListener('pointercancel', () => {
      dragging = false;
      engine.setPreviewProgress(null);
    });
  }

  // Three-Color Manifesto Interactive Channels
  const channels = bandData.manifestoChannels || [];
  function selectManifesto(idx) {
    const ch = channels[idx];
    if (!ch) return;
    $$('#manifesto-tabs .mf-tab').forEach((t, i) => {
      t.classList.toggle('is-active', i === idx);
      t.setAttribute('aria-selected', String(i === idx));
    });

    const mon = $('#manifesto-monitor');
    if (mon) {
      mon.dataset.color = ch.colorKey || 'red';
      mon.classList.remove('is-switching');
      void mon.offsetWidth;
      mon.classList.add('is-switching');
    }

    $('#mf-code').textContent = ch.code;
    $('#mf-title').textContent = ch.title;
    $('#mf-sub').textContent = ch.subtitle;
    $('#mf-quote').textContent = ch.quote;
    $('#mf-body').textContent = ch.body;

    const tagsEl = $('#mf-tags');
    tagsEl.innerHTML = '';
    (ch.tags || []).forEach((tg) => tagsEl.appendChild(el('span', 'mf-chip', tg)));

    const jumpsEl = $('#mf-jumps');
    jumpsEl.innerHTML = '';
    (ch.jumpTrackIds || []).forEach((tid) => {
      const tr = trackById.get(tid);
      if (!tr) return;
      const btn = el('button', 'rack-switch', `▶ 试听《${tr.trackTitle}》 (${tr.year})`);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (isVideoOpen) closeVideoPlayer();
        engine.loadTrackById(tid, true);
        $('#deck')?.scrollIntoView({ behavior: 'smooth' });
      });
      jumpsEl.appendChild(btn);
    });
  }

  $('#manifesto-tabs')?.addEventListener('click', (ev) => {
    const tab = ev.target.closest('.mf-tab');
    if (!tab) return;
    selectManifesto(Number(tab.dataset.idx));
  });
  if (channels.length) selectManifesto(0);

  // 35mm Contact Sheet Screening Room (Bilibili Embeds)
  const videos = bandData.videos || [];
  function selectVideo(idx) {
    const v = videos[idx];
    if (!v) return;
    activeVideoIdx = idx;
    closeVideoPlayer();
    $('#film-frame-code').textContent = v.frameNo || `FILM 0${idx + 1}A`;
    $('#video-poster').src = v.thumbPath;
    $('#video-poster').alt = v.title;
    $('#video-meta').textContent = `${v.frameNo || `FILM 0${idx + 1}A`} · ${v.year} · BILIBILI (${v.uploader})`;
    $('#video-title').textContent = v.title;
    $('#video-desc').textContent = v.description;
    $('#video-ext-link').href = v.bilibiliUrl;

    $$('#contact-strip .strip-frame').forEach((item, i) => {
      item.classList.toggle('is-active', i === idx);
    });
  }

  function openVideoPlayer() {
    const v = videos[activeVideoIdx];
    if (!v) return;
    engine.pause();
    isVideoOpen = true;
    const wrap = $('#video-iframe-wrap');
    wrap.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.src = `https://player.bilibili.com/player.html?isOutside=true&bvid=${encodeURIComponent(v.bvid)}&p=1&high_quality=1&danmaku=0&autoplay=1`;
    iframe.title = v.title;
    iframe.setAttribute('scrolling', 'no');
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.allow = 'autoplay; fullscreen; encrypted-media';
    wrap.appendChild(iframe);
    wrap.hidden = false;
    $('#video-play-btn').hidden = true;
    $('#video-close-btn').hidden = false;
  }

  $('#video-play-btn')?.addEventListener('click', openVideoPlayer);
  $('#video-close-btn')?.addEventListener('click', closeVideoPlayer);
  $('#contact-strip')?.addEventListener('click', (ev) => {
    const item = ev.target.closest('.strip-frame');
    if (!item) return;
    selectVideo(Number(item.dataset.idx));
  });
  if (videos.length) selectVideo(0);

  // Chronology jump switches
  $('#chrono-list')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-jump-album]');
    if (!btn) return;
    if (isVideoOpen) closeVideoPlayer();
    engine.loadAlbumById(btn.dataset.jumpAlbum, true);
    $('#deck')?.scrollIntoView({ behavior: 'smooth' });
  });

  // Active Nav Section Highlight
  const navSecs = ['signal', 'deck', 'ensemble', 'manifesto', 'footage']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if ('IntersectionObserver' in window && navSecs.length) {
    const navObs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            $$('.console-nav a').forEach((a) => {
              a.classList.toggle('is-active', a.dataset.nav === e.target.id);
            });
          }
        }
      },
      { rootMargin: '-34% 0px -52% 0px' }
    );
    navSecs.forEach((s) => navObs.observe(s));
  }

  // Keyboard shortcuts
  window.addEventListener('keydown', (ev) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (ev.code === 'Space') {
      ev.preventDefault();
      handlePlayToggle();
    } else if (ev.key >= '1' && ev.key <= '7') {
      const alb = albums[Number(ev.key) - 1];
      if (alb) {
        if (isVideoOpen) closeVideoPlayer();
        engine.loadAlbumById(alb.id, true);
      }
    } else if (ev.key === 'c' || ev.key === 'C') {
      if (isVideoOpen) closeVideoPlayer();
      engine.jumpToNextClimax();
    } else if (ev.key === 'ArrowRight') {
      engine.seekTo((engine.state.currentTime || 0) + 5, engine.isPlaying);
    } else if (ev.key === 'ArrowLeft') {
      engine.seekTo(Math.max(0, (engine.state.currentTime || 0) - 5), engine.isPlaying);
    }
  });

  // ------------------------------------------------------------------------
  // UI Sync Helpers
  // ------------------------------------------------------------------------
  function syncTrackAndAlbumUI(track, album, playing) {
    const ch = album?.channel || `CH.0${track.albumIndex || 1}`;
    const audioExt = (track.audioPath.split('.').pop() || 'AUDIO').toUpperCase();
    const displayRate = audioExt === 'MP3' && track.sampleRate > 48000 ? 48 : track.sampleRate / 1000;

    // Hero monitor & channel bar
    $('#hero-bezel-ch').textContent = `${ch} // ${track.year}`;
    $('#hero-cover-img').src = track.coverPath;
    $('#hero-cover-img').alt = `${track.albumTitle} 专辑封面`;
    $('#hero-cover-cap').textContent = `${String(track.albumIndex).padStart(2, '0')} · ${track.albumTitle} (${track.year})`;

    $$('#hero-channels .ch-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.albumId === track.albumId);
    });

    // 7-tape rack
    $$('#tape-rack .tape-slot').forEach((s) => {
      const act = s.dataset.albumId === track.albumId;
      s.classList.toggle('is-active', act);
      s.setAttribute('aria-selected', String(act));
    });

    // Master Deck header & artwork
    $('#deck-ch-badge').textContent = `${ch} · ${track.year}`;
    $('#deck-bpm-badge').textContent = `${track.bpm} BPM`;
    $('#deck-algo-badge').textContent = DECK_ALGO_LABELS[track.albumId] || 'SOUNDWALL';
    $('#deck-rate-tag').textContent = `${displayRate.toFixed(1)}kHz ${audioExt}`;
    $('#deck-cover').src = track.coverPath;
    $('#deck-cover').alt = `${track.albumTitle} 封面`;
    $('#deck-track-name').textContent = track.trackTitle;
    $('#deck-album-meta').textContent = `${track.albumTitle} · ${track.releaseType} (${track.year})`;

    // Intra-album track switches (T1 / T2 / T3)
    const bank = $('#deck-track-switches');
    bank.innerHTML = '';
    const sibs = tracksByAlbum.get(track.albumId) || [track];
    sibs.forEach((st, idx) => {
      const btn = el(
        'button',
        `track-sw${st.id === track.id ? ' is-active' : ''}`,
        `T${idx + 1} · ${st.trackTitle}`
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (isVideoOpen) closeVideoPlayer();
        engine.loadTrackById(st.id, true);
      });
      bank.appendChild(btn);
    });

    // CUE buttons & dock markers
    const cueList = $('#deck-cues');
    const dockMarks = $('#dock-cue-marks');
    cueList.innerHTML = '';
    dockMarks.innerHTML = '';
    (track.climaxPoints || []).forEach((pt, idx) => {
      const btn = el('button', 'cue-sw', `${formatTime(pt.t)} ${cleanCueText(pt.label, idx)}`);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (isVideoOpen) closeVideoPlayer();
        engine.jumpToClimax(idx, true);
      });
      cueList.appendChild(btn);

      const mk = el('span', 'dock-cue-mark');
      mk.style.left = `${(pt.t / track.durationSec) * 100}%`;
      dockMarks.appendChild(mk);
    });

    // Floating dock metadata
    $('#dock-cover').src = track.coverPath;
    $('#dock-track').textContent = track.trackTitle;
    $('#dock-album').textContent = `${ch} · ${track.year}`;

    // Liner notes & verified track ledger
    const tagsEl = $('#liner-tags');
    tagsEl.innerHTML = '';
    [ch, album?.releaseDate || String(track.year), album?.eraTag || track.releaseType, `${displayRate.toFixed(1)}kHz ${audioExt}`]
      .forEach((t) => tagsEl.appendChild(el('span', 'liner-tag', t)));

    $('#liner-title').textContent = album?.title || track.albumTitle;
    $('#liner-en').textContent = album?.titleEn || '';
    $('#liner-concept').textContent = album?.conceptNote || '';
    $('#liner-cover-note').textContent = album?.coverArtNote || '';
    $('#liner-sonic-note').textContent = album?.sonicTag || '';
    $('#liner-label-note').textContent = album?.label || '';

    const linksEl = $('#liner-links');
    linksEl.innerHTML = '';
    [
      ['Apple Music · 崔健 ↗', bandData.links?.appleMusicArtist],
      ['Bilibili · 崔健现场检索 ↗', bandData.links?.bilibiliSearch],
    ].forEach(([lbl, href]) => {
      if (!href) return;
      const a = el('a', 'rack-switch', lbl);
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      linksEl.appendChild(a);
    });

    const tl = album?.tracklist || [];
    $('#ledger-count').textContent = `${String(tl.length).padStart(2, '0')} TRACKS`;
    const listEl = $('#ledger-list');
    listEl.innerHTML = '';

    const localByTitle = new Map(sibs.map((st) => [st.trackTitle, st]));
    tl.forEach((title, i) => {
      const matched = localByTitle.get(title);
      const li = el('li', matched ? 'is-playable' : '');
      const left = el('div', 'lg-left');
      left.appendChild(el('span', 'lg-num', String(i + 1).padStart(2, '0')));
      left.appendChild(el('span', 'lg-title', title));
      li.appendChild(left);

      if (matched) {
        const isNow = matched.id === track.id && playing;
        const btn = el('button', `lg-play-btn${isNow ? ' is-now' : ''}`, isNow ? '❚❚ 监听中' : '▶ 监听');
        btn.type = 'button';
        btn.dataset.localTrackId = matched.id;
        btn.addEventListener('click', () => {
          if (isVideoOpen) closeVideoPlayer();
          if (engine.currentTrack.id === matched.id) engine.togglePlay();
          else engine.loadTrackById(matched.id, true);
        });
        li.appendChild(btn);
      }
      listEl.appendChild(li);
    });

    const credUl = $('#ledger-credits-list');
    credUl.innerHTML = '';
    const creds = track.credits?.length ? track.credits : ['词曲与制作：崔健'];
    creds.forEach((c) => credUl.appendChild(el('li', '', c)));

    syncPlayButtons(track, playing);
  }

  function syncPlayButtons(track, playing) {
    const title = track?.trackTitle || '一无所有';
    $('#nav-play-glyph').textContent = playing ? '❚❚' : '▶';
    $('#nav-track-label').textContent = title;
    $('#hero-play-glyph').textContent = playing ? '❚❚' : '▶';
    $('#hero-play-title').textContent = playing ? `正在监听 · 《${title}》` : `推起推子 · 播放《${title}》`;
    $('#hero-play-meta').textContent = playing
      ? `CH.0${track?.albumIndex || 1} · ${track?.year || 1989} · ${track?.bpm || 127} BPM · 点击暂停监听`
      : `CH.0${track?.albumIndex || 1} · ${track?.year || 1989} · ${track?.bpm || 127} BPM · 开启模拟示波与声墙联动`;
    $('#deck-play-glyph').textContent = playing ? '❚❚' : '▶';
    $('#dock-play').textContent = playing ? '❚❚' : '▶';

    $$('#ledger-list .lg-play-btn').forEach((btn) => {
      const isNow = btn.dataset.localTrackId === track?.id && playing;
      btn.classList.toggle('is-now', isNow);
      btn.textContent = isNow ? '❚❚ 监听中' : '▶ 监听';
    });
  }

  function syncLyricsUI(track, { prev, current, next }) {
    const first = track.lyrics?.[0]?.text || '';
    const second = track.lyrics?.[1]?.text || '';
    const displayCur = current || (engine.isPlaying ? `// ${track.trackTitle} — 器乐段落 //` : first || '推起推子播放，启动同步提词');
    const displayNext = current ? next : (next && next !== displayCur ? next : second);

    $('#lyric-prev').textContent = prev || '\u00A0';
    const curEl = $('#lyric-cur');
    curEl.textContent = displayCur;
    curEl.classList.remove('is-fresh');
    void curEl.offsetWidth;
    curEl.classList.add('is-fresh');
    $('#lyric-next').textContent = displayNext || '\u00A0';

    const compact = current || first || track.trackTitle;
    $('#hero-lyric-ticker').textContent = compact;
    $('#dock-lyric').textContent = compact;
  }

  function updateTimeAndDock(state) {
    const str = `${formatTime(state.currentTime)} / ${formatTime(state.duration)}`;
    const dt = $('#deck-timecode');
    const mt = $('#dock-time');
    if (dt && dt.textContent !== str) dt.textContent = str;
    if (mt && mt.textContent !== str) mt.textContent = str;

    const pct = `${(state.progress * 100).toFixed(2)}%`;
    const fill = $('#dock-progress-fill');
    if (fill) fill.style.width = pct;
    const prog = $('#dock-progress');
    if (prog) prog.setAttribute('aria-valuenow', String(Math.round(state.progress * 100)));
  }
}

/* ==========================================================================
   Section Renderers
   ========================================================================== */
function renderHeroChannels(albums) {
  const wrap = $('#hero-channels');
  wrap.innerHTML = '';
  albums.forEach((alb) => {
    const btn = el('button', `ch-btn${alb.id === 'changzheng' ? ' is-active' : ''}`, `${alb.channel} ${alb.year}`);
    btn.type = 'button';
    btn.dataset.albumId = alb.id;
    btn.title = `${alb.year} · ${alb.title}`;
    wrap.appendChild(btn);
  });
}

function renderTapeRack(albums, tracksByAlbum) {
  const rack = $('#tape-rack');
  rack.innerHTML = '';
  albums.forEach((alb) => {
    const localTracks = tracksByAlbum.get(alb.id) || [];
    const btn = el('button', `tape-slot${alb.id === 'changzheng' ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.role = 'tab';
    btn.dataset.albumId = alb.id;
    btn.setAttribute('aria-selected', String(alb.id === 'changzheng'));

    const top = el('div', 'tape-slot-top');
    top.appendChild(el('span', '', alb.channel));
    top.appendChild(el('span', '', String(alb.year)));
    btn.appendChild(top);

    const img = document.createElement('img');
    img.src = alb.coverPath;
    img.alt = `${alb.title} 封面`;
    img.loading = 'lazy';
    btn.appendChild(img);

    btn.appendChild(el('span', 'tape-slot-title', alb.title));
    btn.appendChild(el('span', 'tape-slot-count', `${localTracks.length} TRACKS`));
    rack.appendChild(btn);
  });
}

function renderEnsembleSection(bandData, metersOut) {
  $('#artist-ethos').textContent = bandData.artist?.ethos || '';

  const dip = $('#stage-diptych');
  dip.innerHTML = '';
  (bandData.stagePhotos || []).forEach((ph) => {
    const fig = el('figure', 'stage-plate');
    const img = document.createElement('img');
    img.src = ph.path;
    img.alt = ph.caption;
    img.loading = 'lazy';
    fig.appendChild(img);

    const cap = document.createElement('figcaption');
    cap.appendChild(el('strong', '', ph.caption));
    cap.appendChild(el('span', '', ph.credit));
    fig.appendChild(cap);
    dip.appendChild(fig);
  });

  const rack = $('#ensemble-rack');
  rack.innerHTML = '';
  (bandData.ensemble || []).forEach((m) => {
    const card = el('article', 'mixer-strip');
    const head = el('div', 'mixer-head');
    head.appendChild(el('span', 'mixer-ch', m.channel));
    head.appendChild(el('span', 'mono-dim', m.bandKey.toUpperCase()));
    card.appendChild(head);

    card.appendChild(el('h3', 'mixer-name', m.name));
    card.appendChild(el('span', 'mixer-en', m.nameEn));
    card.appendChild(el('span', 'mixer-role', m.role));

    const mWrap = el('div', 'led-meter-wrap');
    const bar = el('div', 'led-meter-bar');
    bar.setAttribute('aria-hidden', 'true');
    const segs = [];
    for (let i = 0; i < 16; i++) {
      const seg = el('span', `led-seg${i >= 12 ? ' is-hot' : ''}`);
      bar.appendChild(seg);
      segs.push(seg);
    }
    mWrap.appendChild(bar);
    mWrap.appendChild(el('span', 'led-meter-label', m.meterLabel));
    card.appendChild(mWrap);
    metersOut.push({ bandKey: m.bandKey, segs });

    card.appendChild(el('p', 'mixer-bio', m.bio));
    rack.appendChild(card);
  });

  const bioWrap = $('#artist-bio-paras');
  bioWrap.innerHTML = '';
  (bandData.artist?.bio || []).forEach((p) => bioWrap.appendChild(el('p', '', p)));
  $('#ensemble-footnote').textContent = bandData.ensembleNote || '';

  const qWrap = $('#artist-quotes');
  qWrap.innerHTML = '';
  (bandData.artist?.quotes || []).forEach((q) => {
    const bq = el('blockquote', 'signal-quote');
    bq.appendChild(el('p', '', `「${q.text}」`));
    bq.appendChild(el('footer', '', `—— 崔健 · ${q.context}`));
    qWrap.appendChild(bq);
  });
}

function updateEnsembleMeters(state, meters) {
  const idle = state.isPlaying ? 0 : 0.14;
  for (const m of meters) {
    let level = idle;
    if (state.isPlaying) {
      if (m.bandKey === 'kick') level = Math.max(state.kickPulse, state.bass * 0.85);
      else if (m.bandKey === 'bass') level = state.bass;
      else if (m.bandKey === 'mid') level = state.mid;
      else if (m.bandKey === 'highMid') level = state.highMid;
      else level = state.high;
    }
    const litCount = Math.round(Math.max(0, Math.min(1, level * 1.15)) * 16);
    for (let i = 0; i < m.segs.length; i++) {
      m.segs[i].classList.toggle('is-lit', i < litCount);
    }
  }
}

function renderManifestoTabs(bandData) {
  const wrap = $('#manifesto-tabs');
  wrap.innerHTML = '';
  const swatches = { red: '#DC1F26', blue: '#2E67C8', gold: '#D8A236' };
  (bandData.manifestoChannels || []).forEach((ch, i) => {
    const btn = el('button', `mf-tab${i === 0 ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.role = 'tab';
    btn.dataset.idx = String(i);
    btn.setAttribute('aria-selected', String(i === 0));
    btn.style.setProperty('--tab-swatch', swatches[ch.colorKey] || '#DC1F26');
    btn.appendChild(el('span', 'mf-tab-code', ch.code));
    btn.appendChild(el('span', 'mf-tab-title', ch.tabTitle));
    wrap.appendChild(btn);
  });
}

function renderFootageAndChronology(bandData, albumById) {
  const strip = $('#contact-strip');
  strip.innerHTML = '';
  (bandData.videos || []).forEach((v, i) => {
    const btn = el('button', `strip-frame${i === 0 ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.dataset.idx = String(i);

    const img = document.createElement('img');
    img.src = v.thumbPath;
    img.alt = v.title;
    img.loading = 'lazy';
    btn.appendChild(img);

    btn.appendChild(el('span', 'strip-code', `${v.frameNo} · ${v.year}`));
    btn.appendChild(el('span', 'strip-name', v.title));
    strip.appendChild(btn);
  });

  const list = $('#chrono-list');
  list.innerHTML = '';
  (bandData.timeline || []).forEach((item) => {
    const li = el('li', 'chrono-item');
    li.appendChild(el('span', 'chrono-date', item.date));
    li.appendChild(el('h4', 'chrono-title', item.title));
    li.appendChild(el('p', 'chrono-desc', item.description));
    if (item.albumId && albumById.has(item.albumId)) {
      const btn = el('button', 'rack-switch rack-switch-sm', '切至该盘 →');
      btn.type = 'button';
      btn.dataset.jumpAlbum = item.albumId;
      li.appendChild(btn);
    }
    list.appendChild(li);
  });
}

function renderFooter(bandData) {
  const ul = $('#footer-links');
  ul.innerHTML = '';
  [
    ['Apple Music · 崔健艺人主页', bandData.links?.appleMusicArtist],
    ['Bilibili · 崔健高清现场检索', bandData.links?.bilibiliSearch],
    ['Wikimedia Commons · 崔健开源摄影图库', bandData.links?.wikimediaCategory],
  ].forEach(([lbl, href]) => {
    if (!href) return;
    const li = document.createElement('li');
    const a = el('a', '', `${lbl} ↗`);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    li.appendChild(a);
    ul.appendChild(li);
  });
}

init().catch((err) => {
  console.error('Failed to initialize Cui Jian Soundwall Archive:', err);
});
