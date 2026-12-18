/**
 * Yorushika Literary Monograph Application Controller
 * Coordinates 8 concept albums, 14 lossless/MP3 tracks, vertical/horizontal calligraphy lyrics,
 * interactive string-tied letter envelopes, n-buna × suis silk ribbons, and 6 Bilibili MVs.
 */

import { LanternAudioEngine, formatTime } from './audio-engine.js';
import {
  PreludeCanvas,
  SalonVisuals,
  SilkWaveRenderer,
  CreatorRibbonRenderer,
} from './lantern-visuals.js';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

const SALON_MOTIFS = {
  natsukusa: 'SUMMER HAZE & PETALS // 夏草与花影',
  makeinu: 'IRIS PUPIL RIPPLES // 瞳孔残响',
  dakaboku: 'STOCKHOLM CHALK // 旧城白垩',
  elma: 'CAFÉ WINDOW RAIN // 窗玻璃雨滴',
  tousaku: 'CYANOTYPE STAVE // 蓝晒五线谱',
  sousaku: 'SAKURA & CRESCENT // 落樱与弦月',
  gentou: 'LANTERN & EMBER // 煤油幻灯',
  ninishou: 'SECOND PERSON WIND // 书简与晴风',
};

const MOTION_CYCLE = [
  { mode: 'poetic', label: '光影: 诗意' },
  { mode: 'gentle', label: '光影: 轻柔' },
  { mode: 'still', label: '光影: 静止' },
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

function cleanCueLabel(rawLabel, idx) {
  if (!rawLabel) return ['序章展开', '副歌高潮', '终章回声'][idx] || `节点 ${idx + 1}`;
  const stripped = rawLabel.replace(/^Chorus:\s*/i, '').trim();
  if (stripped.length > 14) return `${stripped.slice(0, 14)}…`;
  return stripped;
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
  for (const t of tracks) {
    if (!tracksByAlbum.has(t.albumId)) tracksByAlbum.set(t.albumId, []);
    tracksByAlbum.get(t.albumId).push(t);
  }

  // Visual engines
  const preludeCanvas = new PreludeCanvas($('#prelude-canvas'));
  const salonVisuals = new SalonVisuals($('#salon-canvas'));
  const silkWave = new SilkWaveRenderer($('#silk-wave-canvas'));
  const creatorRibbons = [];

  const salonEl = $('#lantern-salon');
  let climaxTimer = 0;
  let activeVideoIndex = 0;
  let isVideoOpen = false;
  let lyricVertical = false;

  // Render static/editorial chapters
  renderPreludeConstellation(albums);
  renderAlbumShelf(albums, tracksByAlbum);
  renderCreators(bandData, creatorRibbons);
  renderLetters(bandData, albumById);
  renderCinemaAndChronology(bandData, albumById);
  renderFooter(bandData);

  // Hoisted helpers (declared BEFORE engine initialization to prevent any TDZ issues)
  function closeVideoPlayer() {
    isVideoOpen = false;
    const wrap = $('#mv-iframe-wrap');
    if (wrap) {
      wrap.innerHTML = '';
      wrap.hidden = true;
    }
    const playBtn = $('#mv-play-btn');
    const closeBtn = $('#mv-close-btn');
    if (playBtn) playBtn.hidden = false;
    if (closeBtn) closeBtn.hidden = true;
  }

  function handlePlayToggle() {
    if (isVideoOpen) closeVideoPlayer();
    engine.togglePlay();
  }

  function applyMotionMode(entry) {
    engine.setMotionMode(entry.mode);
    const btn = $('#motion-toggle');
    if (btn) btn.textContent = entry.label;
  }

  function toggleLyricOrientation() {
    lyricVertical = !lyricVertical;
    const box = $('#salon-lyric-box');
    const btn = $('#lyric-orient-toggle');
    if (box) box.dataset.orient = lyricVertical ? 'vertical' : 'horizontal';
    if (btn) btn.textContent = lyricVertical ? '竖排歌词' : '横排歌词';
  }

  // Initialize LanternAudioEngine
  const engine = new LanternAudioEngine(tracks, {
    onTrackChange: (track) => {
      salonVisuals.setAlbum(track.albumId);
      silkWave.setTrack(track);
      syncTrackAndAlbumUI(track, albumById.get(track.albumId), engine.isPlaying);
    },
    onPlayStateChange: (playing) => {
      syncPlayButtons(engine.currentTrack, playing);
    },
    onBeat: (beat) => {
      if (engine.motionMode === 'still') return;
      salonVisuals.onBeat(beat);
    },
    onClimax: () => {
      if (engine.motionMode === 'still' || !salonEl) return;
      salonEl.classList.add('is-climax-bloom');
      clearTimeout(climaxTimer);
      climaxTimer = setTimeout(() => salonEl.classList.remove('is-climax-bloom'), 800);
    },
    onLyricChange: (lrc) => {
      syncLyricsUI(engine.currentTrack, lrc);
    },
    onFrame: (state) => {
      preludeCanvas.render(state, engine.motionMode);
      salonVisuals.render(state, engine.motionMode);
      silkWave.render(state.progress, state.kickPulse);
      for (const rib of creatorRibbons) rib.render(state, engine.motionMode);
      updateTimeAndBookmark(state);
    },
  });

  // Respect prefers-reduced-motion
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let motionIdx = prefersReduced ? 1 : 0;
  applyMotionMode(MOTION_CYCLE[motionIdx]);

  // Default opening volume: VII · 幻燈 (`matasaburo`) to open in luminous Prussian twilight
  const defaultIdx = Math.max(0, tracks.findIndex((t) => t.albumId === 'gentou'));
  engine.loadTrack(defaultIdx, false);

  // Show slim frosted bookmark dock ONLY after scrolling past Chapter I Prelude
  // Deterministic scroll + resize check (always accurate on mobile & desktop!)
  const preludeEl = $('#prelude');
  function updateBookmarkVisibility() {
    if (!preludeEl) {
      document.body.classList.add('show-bookmark');
      return;
    }
    const rect = preludeEl.getBoundingClientRect();
    const pastPrelude = rect.bottom <= 150;
    document.body.classList.toggle('show-bookmark', pastPrelude);
  }
  window.addEventListener('scroll', updateBookmarkVisibility, { passive: true });
  window.addEventListener('resize', updateBookmarkVisibility, { passive: true });
  updateBookmarkVisibility();

  // ------------------------------------------------------------------------
  // Interactive Event Wiring
  // ------------------------------------------------------------------------
  $('#motion-toggle')?.addEventListener('click', () => {
    motionIdx = (motionIdx + 1) % MOTION_CYCLE.length;
    applyMotionMode(MOTION_CYCLE[motionIdx]);
  });

  $('#lyric-orient-toggle')?.addEventListener('click', toggleLyricOrientation);
  $('#nav-lantern-btn')?.addEventListener('click', handlePlayToggle);
  $('#btn-play-salon')?.addEventListener('click', handlePlayToggle);
  $('#bm-play')?.addEventListener('click', handlePlayToggle);

  $('#prelude-ignite-btn')?.addEventListener('click', () => {
    if (isVideoOpen) closeVideoPlayer();
    engine.togglePlay();
  });

  $('#btn-prev-track')?.addEventListener('click', () => engine.prevTrack(true));
  $('#bm-prev')?.addEventListener('click', () => engine.prevTrack(true));
  $('#btn-next-track')?.addEventListener('click', () => engine.nextTrack(true));
  $('#bm-next')?.addEventListener('click', () => engine.nextTrack(true));
  $('#bm-cue-btn')?.addEventListener('click', () => {
    if (isVideoOpen) closeVideoPlayer();
    engine.jumpToNextClimax();
  });

  // Prelude 8-volume constellation quick switcher
  $('#prelude-constellation')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.const-btn');
    if (!btn) return;
    if (isVideoOpen) closeVideoPlayer();
    engine.loadAlbumById(btn.dataset.albumId, engine.isPlaying);
  });

  // 8-Volume Library Shelf switcher
  $('#album-shelf')?.addEventListener('click', (ev) => {
    const book = ev.target.closest('.shelf-book');
    if (!book) return;
    if (isVideoOpen) closeVideoPlayer();
    const shouldPlay = engine.isPlaying || book.dataset.albumId === engine.currentTrack.albumId;
    engine.loadAlbumById(book.dataset.albumId, shouldPlay);
  });

  // Colophon "翻阅下一卷唱片"
  $('#colophon-next-btn')?.addEventListener('click', () => {
    if (isVideoOpen) closeVideoPlayer();
    const curAlbIdx = albums.findIndex((a) => a.id === engine.currentTrack.albumId);
    const nextAlb = albums[(curAlbIdx + 1) % albums.length];
    if (nextAlb) {
      engine.loadAlbumById(nextAlb.id, true);
      $('#gallery')?.scrollIntoView({ behavior: 'smooth' });
    }
  });

  // Volume synchronization
  const syncVol = (val) => {
    engine.setVolume(val);
    const sv = $('#salon-volume');
    const bv = $('#bm-volume');
    if (sv) sv.value = val;
    if (bv) bv.value = val;
  };
  $('#salon-volume')?.addEventListener('input', (e) => syncVol(e.target.value));
  $('#bm-volume')?.addEventListener('input', (e) => syncVol(e.target.value));

  // Bookmark collapse toggle
  $('#bm-collapse')?.addEventListener('click', () => {
    const dock = $('#bookmark-dock');
    const collapsed = dock.classList.toggle('is-collapsed');
    $('#bm-collapse').textContent = collapsed ? '▴' : '▾';
  });

  // Silk-line waveform scrubbing (preview on drag, commit seek ONCE on release!)
  const waveWrap = $('#silk-wave-wrap');
  const waveTip = $('#silk-wave-tip');
  if (waveWrap) {
    let dragging = false;
    let ratio = 0;
    const calcRatio = (ev) => {
      const r = waveWrap.getBoundingClientRect();
      return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    };
    waveWrap.addEventListener('pointerdown', (ev) => {
      dragging = true;
      ratio = calcRatio(ev);
      waveWrap.setPointerCapture(ev.pointerId);
      engine.setPreviewProgress(ratio);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      if (waveTip) {
        waveTip.style.left = `${ratio * 100}%`;
        waveTip.textContent = formatTime(ratio * dur);
      }
    });
    waveWrap.addEventListener('pointermove', (ev) => {
      const r = calcRatio(ev);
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
    const commitWave = () => {
      if (!dragging) return;
      dragging = false;
      engine.setPreviewProgress(null);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      engine.seekTo(ratio * dur, engine.isPlaying);
    };
    waveWrap.addEventListener('pointerup', commitWave);
    waveWrap.addEventListener('pointercancel', () => {
      dragging = false;
      engine.setPreviewProgress(null);
    });
  }

  // Bookmark progress bar drag/click seek
  const bmProg = $('#bm-progress');
  if (bmProg) {
    let bmDrag = false;
    let bmRatio = 0;
    const calcBm = (ev) => {
      const r = bmProg.getBoundingClientRect();
      return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    };
    bmProg.addEventListener('pointerdown', (ev) => {
      bmDrag = true;
      bmRatio = calcBm(ev);
      bmProg.setPointerCapture(ev.pointerId);
      engine.setPreviewProgress(bmRatio);
    });
    bmProg.addEventListener('pointermove', (ev) => {
      if (!bmDrag) return;
      bmRatio = calcBm(ev);
      engine.setPreviewProgress(bmRatio);
    });
    bmProg.addEventListener('pointerup', () => {
      if (!bmDrag) return;
      bmDrag = false;
      engine.setPreviewProgress(null);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      engine.seekTo(bmRatio * dur, engine.isPlaying);
    });
    bmProg.addEventListener('pointercancel', () => {
      bmDrag = false;
      engine.setPreviewProgress(null);
    });
  }

  // Interactive String-Tied Letter Envelopes
  const arcs = bandData.literaryArcs || [];
  function openLetter(idx) {
    const arc = arcs[idx];
    if (!arc) return;
    $$('#envelope-row .envelope-card').forEach((c, i) => {
      c.classList.toggle('is-active', i === idx);
      c.setAttribute('aria-selected', String(i === idx));
    });

    const sheet = $('.letter-sheet');
    if (sheet) {
      sheet.classList.remove('is-unfolding');
      void sheet.offsetWidth;
      sheet.classList.add('is-unfolding');
    }

    $('#letter-seal-code').textContent = arc.sealCode;
    $('#letter-title').textContent = arc.title;
    $('#letter-subtitle').textContent = arc.subtitle;
    $('#letter-excerpt').textContent = arc.excerpt;
    $('#letter-summary').textContent = arc.summary;

    const motifWrap = $('#letter-motifs');
    motifWrap.innerHTML = '';
    (arc.motifs || []).forEach((m) => motifWrap.appendChild(el('span', 'motif-chip', m)));

    const jumps = $('#letter-album-jumps');
    jumps.innerHTML = '';
    (arc.relatedAlbumIds || []).forEach((albId) => {
      const alb = albumById.get(albId);
      if (!alb) return;
      const btn = el('button', 'btn-hairline', `聆听《${alb.title}》 (${alb.year}) →`);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (isVideoOpen) closeVideoPlayer();
        engine.loadAlbumById(albId, true);
        $('#gallery')?.scrollIntoView({ behavior: 'smooth' });
      });
      jumps.appendChild(btn);
    });
  }

  $('#envelope-row')?.addEventListener('click', (ev) => {
    const card = ev.target.closest('.envelope-card');
    if (!card) return;
    openLetter(Number(card.dataset.arcIndex));
  });
  if (arcs.length) openLetter(0);

  // Museum Screening Room (Bilibili Official/Authorized MVs)
  const videos = bandData.videos || [];
  function selectVideo(idx) {
    const v = videos[idx];
    if (!v) return;
    activeVideoIndex = idx;
    closeVideoPlayer();
    $('#mv-poster').src = v.thumbPath;
    $('#mv-poster').alt = v.titleCn || v.title;
    $('#mv-meta-tag').textContent = `PLATE 0${idx + 1} · ${v.year} · BILIBILI (${v.uploader})`;
    $('#mv-title').textContent = v.titleCn || v.title;
    $('#mv-desc').textContent = v.description;
    $('#mv-ext-link').href = v.bilibiliUrl;

    $$('#mv-filmstrip .mv-strip-item').forEach((item, i) => {
      item.classList.toggle('is-active', i === idx);
    });
  }

  function openVideoPlayer() {
    const v = videos[activeVideoIndex];
    if (!v) return;
    engine.pause();
    isVideoOpen = true;
    const wrap = $('#mv-iframe-wrap');
    wrap.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.src = `https://player.bilibili.com/player.html?isOutside=true&bvid=${encodeURIComponent(v.bvid)}&p=1&high_quality=1&danmaku=0&autoplay=1`;
    iframe.title = v.titleCn || v.title;
    iframe.setAttribute('scrolling', 'no');
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('border', '0');
    iframe.setAttribute('framespacing', '0');
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.allow = 'autoplay; fullscreen; encrypted-media';
    wrap.appendChild(iframe);
    wrap.hidden = false;
    $('#mv-play-btn').hidden = true;
    $('#mv-close-btn').hidden = false;
  }

  $('#mv-play-btn')?.addEventListener('click', openVideoPlayer);
  $('#mv-close-btn')?.addEventListener('click', closeVideoPlayer);
  $('#mv-filmstrip')?.addEventListener('click', (ev) => {
    const item = ev.target.closest('.mv-strip-item');
    if (!item) return;
    selectVideo(Number(item.dataset.videoIdx));
  });
  if (videos.length) selectVideo(0);

  // Chronology jump buttons -> load album & scroll to gallery
  $('#chronology-list')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-jump-album]');
    if (!btn) return;
    if (isVideoOpen) closeVideoPlayer();
    engine.loadAlbumById(btn.dataset.jumpAlbum, true);
    $('#gallery')?.scrollIntoView({ behavior: 'smooth' });
  });

  // Active nav indicator via IntersectionObserver
  const navSections = ['prelude', 'gallery', 'creators', 'letters', 'cinema']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if ('IntersectionObserver' in window && navSections.length) {
    const navObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            $$('.index-nav a').forEach((a) => {
              a.classList.toggle('is-active', a.dataset.nav === id);
            });
          }
        }
      },
      { rootMargin: '-36% 0px -50% 0px' }
    );
    navSections.forEach((sec) => navObs.observe(sec));
  }

  // Keyboard shortcuts
  window.addEventListener('keydown', (ev) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (ev.code === 'Space') {
      ev.preventDefault();
      handlePlayToggle();
    } else if (ev.key >= '1' && ev.key <= '8') {
      const alb = albums[Number(ev.key) - 1];
      if (alb) {
        if (isVideoOpen) closeVideoPlayer();
        engine.loadAlbumById(alb.id, true);
      }
    } else if (ev.key === 'v' || ev.key === 'V') {
      toggleLyricOrientation();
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
  // UI Sync Functions
  // ------------------------------------------------------------------------
  function syncTrackAndAlbumUI(track, album, playing) {
    const roman = ROMAN[(track.albumIndex || 1) - 1] || 'I';

    // Update Prelude triptych centerpiece & constellation dots
    $('#prelude-active-cover').src = track.coverPath;
    $('#prelude-active-cover').alt = `${track.albumTitle} 专辑封面`;
    $('#prelude-active-caption').textContent = `${roman} · ${track.albumTitle}（${track.year}）`;
    $('#whisper-meta').textContent = `${roman} · ${track.albumTitle} — ${track.trackTitle}`;

    $$('#prelude-constellation .const-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.albumId === track.albumId);
    });

    // Update 8-volume shelf highlight
    $$('#album-shelf .shelf-book').forEach((b) => {
      const act = b.dataset.albumId === track.albumId;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-selected', String(act));
    });

    // Update Salon header, cover & track pills
    $('#salon-vol-tag').textContent = `VOL. ${roman} · ${track.year}`;
    $('#salon-bpm-tag').textContent = `${track.bpm} BPM`;
    $('#salon-motif-tag').textContent = SALON_MOTIFS[track.albumId] || 'MAGIC LANTERN';
    $('#salon-cover').src = track.coverPath;
    $('#salon-cover').alt = `${track.albumTitle} 封面`;
    $('#salon-track-title').textContent = track.trackTitle;
    $('#salon-album-sub').textContent = `${track.albumTitle} · ${track.releaseType} (${track.year})`;

    // Album internal track switcher pills (1 or 2 local tracks per album!)
    const pillsWrap = $('#album-track-pills');
    pillsWrap.innerHTML = '';
    const siblingTracks = tracksByAlbum.get(track.albumId) || [track];
    siblingTracks.forEach((st) => {
      const btn = el(
        'button',
        `track-pill-btn${st.id === track.id ? ' is-active' : ''}`,
        `${st.id === track.id ? '♪ ' : ''}${st.trackTitle}`
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (isVideoOpen) closeVideoPlayer();
        engine.loadTrackById(st.id, true);
      });
      pillsWrap.appendChild(btn);
    });

    // Chapter Cues (3 per track) & Bookmark cue dots
    const cuesWrap = $('#salon-cues');
    const bmDots = $('#bm-cue-dots');
    cuesWrap.innerHTML = '';
    bmDots.innerHTML = '';
    (track.climaxPoints || []).forEach((pt, idx) => {
      const btn = el('button', 'cue-btn', `${formatTime(pt.t)} ${cleanCueLabel(pt.label, idx)}`);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (isVideoOpen) closeVideoPlayer();
        engine.jumpToClimax(idx, true);
      });
      cuesWrap.appendChild(btn);

      const dot = el('span', 'bm-cue-dot');
      dot.style.left = `${(pt.t / track.durationSec) * 100}%`;
      bmDots.appendChild(dot);
    });

    // Update Bookmark Ribbon artwork & titles
    $('#bm-cover').src = track.coverPath;
    $('#bm-track').textContent = track.trackTitle;
    $('#bm-album').textContent = `${roman} · ${track.albumTitle}`;

    // Update Curatorial Catalog Plaque below Salon
    const audioExt = (track.audioPath.split('.').pop() || 'AUDIO').toUpperCase();
    const displayRate = audioExt === 'MP3' && track.sampleRate > 48000 ? 48 : track.sampleRate / 1000;
    const badgesEl = $('#catalog-badges');
    badgesEl.innerHTML = '';
    [
      `VOL. ${roman}`,
      album?.releaseDate || String(track.year),
      album?.arcTag || track.releaseType,
      `${displayRate.toFixed(1)}kHz ${audioExt}`,
    ].forEach((txt) => badgesEl.appendChild(el('span', 'cat-badge', txt)));

    $('#catalog-title').textContent = album?.title || track.albumTitle;
    $('#catalog-reading').textContent = `${album?.titleReading || ''} · ${album?.titleCn || ''}`;
    $('#catalog-concept').textContent = album?.conceptNote || '';
    $('#catalog-cover-note').textContent = album?.coverArtNote || '';
    $('#catalog-motif-note').textContent = album?.literaryMotif || '';

    // Catalog external links (Apple Music + Official Site + Bilibili Official Label)
    const linksEl = $('#catalog-links');
    linksEl.innerHTML = '';
    const linkPairs = [
      ['Apple Music ↗', album?.appleMusicUrl],
      ['ヨルシカ公式サイト ↗', bandData.links?.officialSite],
      ['环球音乐 B站合集 ↗', bandData.links?.bilibiliLabel],
    ];
    linkPairs.forEach(([label, href]) => {
      if (!href) return;
      const a = el('a', 'btn-hairline', label);
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      linksEl.appendChild(a);
    });

    // Full Verified Tracklist with 1-click Play buttons on local tracks!
    const tl = album?.tracklist || [];
    $('#catalog-track-count').textContent = `${tl.length} TRACKS`;
    const listEl = $('#catalog-tracklist');
    listEl.innerHTML = '';

    const localByTitle = new Map(siblingTracks.map((st) => [st.trackTitle, st]));
    tl.forEach((title, i) => {
      const matched = localByTitle.get(title);
      const li = el('li', matched ? 'is-playable' : '');
      const left = el('div', 'bt-left');
      left.appendChild(el('span', 'bt-num', String(i + 1).padStart(2, '0')));
      left.appendChild(el('span', 'bt-name', title));
      li.appendChild(left);

      if (matched) {
        const isCurrent = matched.id === track.id;
        const btn = el(
          'button',
          `bt-play-btn${isCurrent && playing ? ' is-now' : ''}`,
          isCurrent && playing ? '❚❚ 聆听中' : '▶ 试听'
        );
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

    // Credits
    const credUl = $('#catalog-credits-list');
    credUl.innerHTML = '';
    (track.credits || []).forEach((c) => credUl.appendChild(el('li', '', c)));

    syncPlayButtons(track, playing);
  }

  function syncPlayButtons(track, playing) {
    const title = track?.trackTitle || '又三郎';
    const navBtn = $('#nav-lantern-btn');
    if (navBtn) {
      navBtn.querySelector('.lantern-glyph').textContent = playing ? '❚❚' : '▶';
      $('#nav-track-label').textContent = title;
    }
    $('#prelude-ignite-main').textContent = playing ? `聆听中 · ${title}` : '灯りを点す';
    $('#prelude-ignite-sub').textContent = playing
      ? `${Math.round(track?.bpm || 100)} BPM · 点击暂停幻灯`
      : '点亮幻灯 · 开启音画同步';
    $('#salon-play-glyph').textContent = playing ? '❚❚' : '▶';
    $('#bm-play').textContent = playing ? '❚❚' : '▶';

    $$('#catalog-tracklist .bt-play-btn').forEach((btn) => {
      const isNow = btn.dataset.localTrackId === track?.id && playing;
      btn.classList.toggle('is-now', isNow);
      btn.textContent = isNow ? '❚❚ 聆听中' : '▶ 试听';
    });
  }

  function syncLyricsUI(track, { prev, current, next }) {
    const first = track.lyrics?.[0]?.text || '';
    const second = track.lyrics?.[1]?.text || '';
    const displayCur = current || (engine.isPlaying ? `♪ ${track.trackTitle} — 器乐间奏 ♪` : first || '点击灯火播放，展开同步歌词');
    const displayNext = current
      ? next
      : (next && next !== displayCur ? next : second);

    $('#salon-lyric-prev').textContent = prev || '\u00A0';
    const curEl = $('#salon-lyric-current');
    curEl.textContent = displayCur;
    curEl.classList.remove('is-fresh');
    void curEl.offsetWidth;
    curEl.classList.add('is-fresh');
    $('#salon-lyric-next').textContent = displayNext || '\u00A0';

    const compact = current || first || track.trackTitle;
    $('#whisper-lyric').textContent = compact;
    $('#bm-lyric').textContent = compact;
  }

  function updateTimeAndBookmark(state) {
    const str = `${formatTime(state.currentTime)} / ${formatTime(state.duration)}`;
    const st = $('#salon-timecode');
    const bt = $('#bm-time');
    if (st && st.textContent !== str) st.textContent = str;
    if (bt && bt.textContent !== str) bt.textContent = str;

    const pct = `${(state.progress * 100).toFixed(2)}%`;
    const fill = $('#bm-progress-fill');
    if (fill) fill.style.width = pct;
    const prog = $('#bm-progress');
    if (prog) prog.setAttribute('aria-valuenow', String(Math.round(state.progress * 100)));
  }
}

/* ==========================================================================
   Section Renderers
   ========================================================================== */
function renderPreludeConstellation(albums) {
  const wrap = $('#prelude-constellation');
  wrap.innerHTML = '';
  albums.forEach((alb, i) => {
    const btn = el('button', `const-btn${alb.id === 'gentou' ? ' is-active' : ''}`, ROMAN[i]);
    btn.type = 'button';
    btn.dataset.albumId = alb.id;
    btn.title = `${alb.year} · ${alb.title}（${alb.titleCn}）`;
    wrap.appendChild(btn);
  });
}

function renderAlbumShelf(albums, tracksByAlbum) {
  const shelf = $('#album-shelf');
  shelf.innerHTML = '';
  albums.forEach((alb, i) => {
    const localTracks = tracksByAlbum.get(alb.id) || [];
    const coverPath = localTracks[0]?.coverPath || `assets/covers/0${i + 1}-${alb.id}.jpg`;

    const btn = el('button', `shelf-book${alb.id === 'gentou' ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.role = 'tab';
    btn.dataset.albumId = alb.id;
    btn.setAttribute('aria-selected', String(alb.id === 'gentou'));

    const head = el('div', 'shelf-book-head');
    head.appendChild(el('span', '', ROMAN[i]));
    head.appendChild(el('span', '', String(alb.year)));
    btn.appendChild(head);

    const img = document.createElement('img');
    img.src = coverPath;
    img.alt = `${alb.title} 封面`;
    img.loading = 'lazy';
    btn.appendChild(img);

    btn.appendChild(el('span', 'shelf-book-title', alb.title));
    btn.appendChild(el('span', 'shelf-book-sub', `${localTracks.length} 曲试听`));
    shelf.appendChild(btn);
  });
}

function renderCreators(bandData, ribbonsOut) {
  $('#creators-philosophy').textContent = bandData.band.philosophy || '';

  const grid = $('#creators-grid');
  grid.innerHTML = '';
  (bandData.creators || []).forEach((c) => {
    const card = el('article', 'creator-monograph');
    const head = el('div', 'creator-head');
    head.appendChild(el('h3', '', c.name));
    head.appendChild(el('span', 'creator-ja', c.nameJa || c.name));
    card.appendChild(head);
    card.appendChild(el('span', 'creator-role', c.role));

    const rWrap = el('div', 'creator-ribbon-wrap');
    const canvas = document.createElement('canvas');
    canvas.className = 'creator-ribbon-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    rWrap.appendChild(canvas);
    rWrap.appendChild(
      el(
        'span',
        'ribbon-tag',
        c.acousticRole === 'harmonic' ? 'HARMONIC · 吉他与钢琴高频响应' : 'VOCAL BREATH · 人声中频呼吸响应'
      )
    );
    card.appendChild(rWrap);
    ribbonsOut.push(new CreatorRibbonRenderer(canvas, c.acousticRole));

    card.appendChild(el('p', 'creator-bio', c.bio));
    grid.appendChild(card);
  });

  $('#band-name-origin').textContent = bandData.band.nameOrigin || '';
  const bioWrap = $('#band-bio-paras');
  bioWrap.innerHTML = '';
  (bandData.band.bio || []).forEach((p) => bioWrap.appendChild(el('p', '', p)));

  const qWrap = $('#band-quotes-list');
  qWrap.innerHTML = '';
  (bandData.band.quotes || []).forEach((q) => {
    const bq = el('blockquote', 'poetic-quote');
    bq.appendChild(el('p', '', `「${q.text}」`));
    bq.appendChild(el('footer', '', `—— ${q.speaker}（${q.role}）· ${q.context}`));
    qWrap.appendChild(bq);
  });

  $('#support-band-note').textContent = bandData.supportBand || '';
}

function renderLetters(bandData) {
  const row = $('#envelope-row');
  row.innerHTML = '';
  (bandData.literaryArcs || []).forEach((arc, i) => {
    const btn = el('button', `envelope-card${i === 0 ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.role = 'tab';
    btn.dataset.arcIndex = String(i);
    btn.setAttribute('aria-selected', String(i === 0));

    btn.appendChild(el('span', 'env-button-seal', `0${i + 1}`));
    btn.appendChild(el('span', 'env-code', arc.sealCode));
    btn.appendChild(el('span', 'env-title', arc.title));
    btn.appendChild(el('span', 'env-hint', '点击拆封书简'));
    row.appendChild(btn);
  });
}

function renderCinemaAndChronology(bandData, albumById) {
  const strip = $('#mv-filmstrip');
  strip.innerHTML = '';
  (bandData.videos || []).forEach((v, i) => {
    const btn = el('button', `mv-strip-item${i === 0 ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.dataset.videoIdx = String(i);

    const img = document.createElement('img');
    img.src = v.thumbPath;
    img.alt = v.titleCn || v.title;
    img.loading = 'lazy';
    btn.appendChild(img);

    btn.appendChild(el('span', 'mv-strip-year', `0${i + 1} · ${v.year}`));
    btn.appendChild(el('span', 'mv-strip-name', v.titleCn || v.title));
    strip.appendChild(btn);
  });

  const list = $('#chronology-list');
  list.innerHTML = '';
  (bandData.timeline || []).forEach((item) => {
    const li = el('li', 'chrono-row');
    li.appendChild(el('span', 'chrono-date', item.date));
    li.appendChild(el('h4', 'chrono-title', item.title));
    li.appendChild(el('p', 'chrono-desc', item.description));

    const firstAlb = item.relatedAlbumIds?.[0];
    if (firstAlb && albumById.has(firstAlb)) {
      const btn = el('button', 'btn-hairline btn-sm', '聆听此卷 →');
      btn.type = 'button';
      btn.dataset.jumpAlbum = firstAlb;
      li.appendChild(btn);
    }
    list.appendChild(li);
  });
}

function renderFooter(bandData) {
  const ul = $('#footer-official-links');
  ul.innerHTML = '';
  const links = [
    ['ヨルシカ 公式サイト (yorushika.com)', bandData.links?.officialSite],
    ['Universal Music Japan 官方页', bandData.links?.universalMusic],
    ['Bilibili · 环球音乐中国官方合集', bandData.links?.bilibiliLabel],
    ['Apple Music · ヨルシカ 艺人主页', bandData.links?.appleMusicArtist],
    ['YouTube · ヨルシカ / n-buna Official', bandData.links?.youtubeOfficial],
  ];
  links.forEach(([label, href]) => {
    if (!href) return;
    const li = document.createElement('li');
    const a = el('a', '', `${label} ↗`);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    li.appendChild(a);
    ul.appendChild(li);
  });
}

init().catch((err) => {
  console.error('Failed to initialize Yorushika Monograph:', err);
});
