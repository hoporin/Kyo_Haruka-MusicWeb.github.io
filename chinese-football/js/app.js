/**
 * Main Application Controller for Chinese Football Interactive Editorial Showcase
 * Wires band-data.json, audio-analysis.json, media-manifest.json,
 * BeatAudioEngine, 4-era StageVisuals, member instrument VU meters, and VHS video cinema.
 */

import { BeatAudioEngine, formatTime } from './audio-engine.js';
import { HeroBeatCanvas, StageVisuals, WaveformRenderer } from './stage-visuals.js';

const CHOREO_LABELS = {
  'chinese-football': 'PITCH & SONAR // 球场与声呐',
  'new-challenger': 'SNARE SPIROGRAPH // 旋转军鼓',
  continue: 'STORM & HORIZON // 暴雨漂流',
  'win-and-lose': 'SPLIT DUALITY // 世界裂变',
};

const CLIMAX_CN_LABELS = {
  'chinese-football': ['前奏落拍 · 序幕', '下潜海底 · 中段副歌', '造梦崩塌 · 终章音墙'],
  'new-challenger': ['无休止旋转 · 首次副歌', '透明与熄灭 · 桥段转折', '跟地球转 · 终极卡点'],
  continue: ['登船起航 · 首次爆发', '一人扬帆 · 全力副歌', '在人间漂流 · 尾声狂飙'],
  'win-and-lose': ['黑白对立 · 主歌律动', '世界裂变 · 首次高潮', '终极呼喊 · 最终副歌'],
};

const BAND_LABELS = {
  mid: 'VOCAL & MID GUITAR',
  high: 'TWINKLE HIGH GUITAR',
  bass: 'SUB-BASS GROOVE',
  kick: 'KICK & SNARE ENGINE',
};

const FX_CYCLE = [
  { mode: 'full', label: '卡点: 强' },
  { mode: 'subtle', label: '卡点: 轻' },
  { mode: 'off', label: '卡点: 关' },
];

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

async function loadJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to fetch ${path}: ${res.status}`);
  return res.json();
}

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

async function init() {
  const [bandData, tracks, mediaManifest] = await Promise.all([
    loadJSON('data/band-data.json'),
    loadJSON('data/audio-analysis.json'),
    loadJSON('data/media-manifest.json'),
  ]);

  // Index discography metadata by album id
  const discoById = new Map(bandData.discography.map((d) => [d.id, d]));
  const videoThumbById = new Map(mediaManifest.videoThumbs.map((v) => [v.videoId, v.path]));

  // Enhance climax labels into crisp Chinese
  for (const t of tracks) {
    const custom = CLIMAX_CN_LABELS[t.id];
    if (custom && t.climaxPoints) {
      t.climaxPoints = t.climaxPoints.map((pt, i) => ({
        ...pt,
        labelCn: custom[i] || pt.label,
      }));
    }
  }

  // Visual engines
  const heroCanvas = new HeroBeatCanvas($('#hero-beat-canvas'));
  const stageVisuals = new StageVisuals($('#stage-canvas'));
  const waveformRenderer = new WaveformRenderer($('#waveform-canvas'));

  // DOM caches
  const stagePanel = $('#beat-stage-panel');
  const stageBeatBadge = $('#stage-beat-badge');
  const heroLyricStrip = $('#hero-lyric-strip');
  const memberCardsMeta = [];
  let hitTimeout = 0;
  let climaxTimeout = 0;
  let activeVideoIndex = 0;
  let isVideoPlaying = false;

  // Render static/editorial sections from verified JSON
  renderStory(bandData);
  renderAlbumTabs(tracks, discoById);
  renderMembers(bandData, mediaManifest, memberCardsMeta);
  renderArchive(bandData, videoThumbById);
  renderFooter(bandData);

  // BeatAudioEngine instance
  const engine = new BeatAudioEngine(tracks, {
    onTrackChange: (track) => {
      stageVisuals.setEra(track.id);
      waveformRenderer.setTrack(track);
      syncTrackUI(track, discoById.get(track.id), engine.isPlaying);
    },
    onPlayStateChange: (playing) => {
      syncPlayButtons(engine.currentTrack, playing);
    },
    onBeat: (beat) => {
      if (engine.fxMode === 'off') return;
      heroCanvas.onBeat(beat);
      stageVisuals.onBeat(beat);
      triggerBeatDOMFlash(beat);
    },
    onClimax: (pt) => {
      if (engine.fxMode === 'off') return;
      triggerClimaxFlash(pt);
    },
    onLyricChange: (lyricObj) => {
      syncLyricsUI(engine.currentTrack, lyricObj);
    },
    onFrame: (state) => {
      heroCanvas.render(state, engine.fxMode);
      stageVisuals.render(state, engine.fxMode);
      waveformRenderer.render(state.progress, state.kickPulse);
      updateTimeAndDock(state);
      updateMemberVUMeters(state, memberCardsMeta, engine.fxMode);
    },
  });

  // Respect prefers-reduced-motion automatically
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let fxIndex = prefersReduced ? 1 : 0;

  // Hoisted helpers referenced inside loadTrack / UI wiring
  function applyFxMode(entry) {
    engine.setFxMode(entry.mode);
    const btn = $('#fx-toggle');
    if (btn) btn.textContent = entry.label;
  }

  function closeVideoPlayer() {
    isVideoPlaying = false;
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
    if (isVideoPlaying) closeVideoPlayer();
    engine.togglePlay();
  }

  applyFxMode(FX_CYCLE[fxIndex]);

  // Initialize Track 01 without autoplay
  engine.loadTrack(0, false);

  // Show bottom floating dock only after scrolling past the Hero section
  const heroEl = $('#hero');
  if ('IntersectionObserver' in window && heroEl) {
    const dockObs = new IntersectionObserver(
      ([entry]) => {
        document.body.classList.toggle('show-dock', !entry.isIntersecting);
      },
      { threshold: 0.18 }
    );
    dockObs.observe(heroEl);
  } else {
    document.body.classList.add('show-dock');
  }

  // ------------------------------------------------------------------------
  // Interactive Event Wiring
  // ------------------------------------------------------------------------
  $('#fx-toggle')?.addEventListener('click', () => {
    fxIndex = (fxIndex + 1) % FX_CYCLE.length;
    applyFxMode(FX_CYCLE[fxIndex]);
  });

  $('#nav-play-btn')?.addEventListener('click', handlePlayToggle);
  $('#btn-play')?.addEventListener('click', handlePlayToggle);
  $('#dock-play')?.addEventListener('click', handlePlayToggle);

  $('#hero-start-btn')?.addEventListener('click', () => {
    if (isVideoPlaying) closeVideoPlayer();
    if (!engine.isPlaying) {
      engine.play();
    } else {
      $('#discography')?.scrollIntoView({ behavior: 'smooth' });
    }
  });

  $('#btn-prev')?.addEventListener('click', () => engine.prevTrack(true));
  $('#dock-prev')?.addEventListener('click', () => engine.prevTrack(true));
  $('#btn-next')?.addEventListener('click', () => engine.nextTrack(true));
  $('#dock-next')?.addEventListener('click', () => engine.nextTrack(true));
  $('#dock-climax-btn')?.addEventListener('click', () => {
    if (isVideoPlaying) closeVideoPlayer();
    engine.jumpToNextClimax();
  });

  // Hero 4-Album Quick Pills
  $$('#hero-era-pills .era-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isVideoPlaying) closeVideoPlayer();
      engine.loadTrackById(btn.dataset.trackId, true);
    });
  });

  // Album Cartridge Tabs
  $('#album-tabs')?.addEventListener('click', (e) => {
    const tab = e.target.closest('.album-tab');
    if (!tab) return;
    if (isVideoPlaying) closeVideoPlayer();
    const shouldPlay = engine.isPlaying || tab.dataset.trackId === engine.currentTrack.id;
    engine.loadTrackById(tab.dataset.trackId, shouldPlay);
  });

  // Footer INSERT COIN -> Cycle to next chapter & play
  $('#footer-insert-coin')?.addEventListener('click', () => {
    if (isVideoPlaying) closeVideoPlayer();
    engine.nextTrack(true);
    $('#discography')?.scrollIntoView({ behavior: 'smooth' });
  });

  // Volume sliders synced across Stage & Dock
  const syncVolume = (val) => {
    engine.setVolume(val);
    const sv = $('#stage-volume');
    const dv = $('#dock-volume');
    if (sv) sv.value = val;
    if (dv) dv.value = val;
  };
  $('#stage-volume')?.addEventListener('input', (e) => syncVolume(e.target.value));
  $('#dock-volume')?.addEventListener('input', (e) => syncVolume(e.target.value));

  // Dock collapse / expand toggle
  $('#dock-toggle')?.addEventListener('click', () => {
    const dock = $('#audio-dock');
    const collapsed = dock.classList.toggle('is-collapsed');
    $('#dock-toggle').textContent = collapsed ? '▴' : '▾';
  });

  // Interactive Waveform Scrubbing: preview smoothly while dragging, commit seek ONCE on release!
  const waveWrap = $('#waveform-wrap');
  const waveTooltip = $('#waveform-tooltip');
  if (waveWrap) {
    let dragging = false;
    let dragRatio = 0;
    const ratioFromEvent = (ev) => {
      const rect = waveWrap.getBoundingClientRect();
      return Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    };

    waveWrap.addEventListener('pointerdown', (ev) => {
      dragging = true;
      dragRatio = ratioFromEvent(ev);
      waveWrap.setPointerCapture(ev.pointerId);
      engine.setPreviewProgress(dragRatio);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      if (waveTooltip) {
        waveTooltip.style.left = `${dragRatio * 100}%`;
        waveTooltip.textContent = formatTime(dragRatio * dur);
      }
    });
    waveWrap.addEventListener('pointermove', (ev) => {
      const ratio = ratioFromEvent(ev);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      if (waveTooltip) {
        waveTooltip.style.left = `${ratio * 100}%`;
        waveTooltip.textContent = formatTime(ratio * dur);
      }
      if (dragging) {
        dragRatio = ratio;
        engine.setPreviewProgress(dragRatio);
      }
    });
    const commitWaveSeek = () => {
      if (!dragging) return;
      dragging = false;
      engine.setPreviewProgress(null);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      engine.seekTo(dragRatio * dur, engine.isPlaying);
    };
    waveWrap.addEventListener('pointerup', commitWaveSeek);
    waveWrap.addEventListener('pointercancel', () => {
      dragging = false;
      engine.setPreviewProgress(null);
    });
  }

  // Dock Progress Bar Click/Drag-to-Seek (same preview-then-commit pattern)
  const dockProg = $('#dock-progress');
  if (dockProg) {
    let dockDragging = false;
    let dockRatio = 0;
    const dockRatioFrom = (ev) => {
      const rect = dockProg.getBoundingClientRect();
      return Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    };
    dockProg.addEventListener('pointerdown', (ev) => {
      dockDragging = true;
      dockRatio = dockRatioFrom(ev);
      dockProg.setPointerCapture(ev.pointerId);
      engine.setPreviewProgress(dockRatio);
    });
    dockProg.addEventListener('pointermove', (ev) => {
      if (!dockDragging) return;
      dockRatio = dockRatioFrom(ev);
      engine.setPreviewProgress(dockRatio);
    });
    dockProg.addEventListener('pointerup', () => {
      if (!dockDragging) return;
      dockDragging = false;
      engine.setPreviewProgress(null);
      const dur = engine.state.duration || engine.currentTrack.durationSec;
      engine.seekTo(dockRatio * dur, engine.isPlaying);
    });
    dockProg.addEventListener('pointercancel', () => {
      dockDragging = false;
      engine.setPreviewProgress(null);
    });
  }

  // Broadcast CRT Video Monitor (Bilibili Official Embed + auto-pauses background music!)
  const videos = bandData.videos || [];
  function selectVideo(idx) {
    if (!videos[idx]) return;
    activeVideoIndex = idx;
    closeVideoPlayer();
    const v = videos[idx];
    const thumb = videoThumbById.get(v.youtubeId) || v.thumbnailUrl;
    $('#video-channel-label').textContent = `CH-0${idx + 1} // ${v.type} · ${v.year} · BILIBILI`;
    $('#video-poster').src = thumb;
    $('#video-poster').alt = v.titleCn || v.title;
    $('#video-title').textContent = v.titleCn || v.title;
    $('#video-desc').textContent = v.description;
    $('#video-ext-link').href = v.bilibiliUrl || v.youtubeUrl;

    $$('#video-playlist .video-tape-btn').forEach((el, i) => {
      el.classList.toggle('is-active', i === idx);
    });
  }

  function openVideoPlayer() {
    const v = videos[activeVideoIndex];
    if (!v) return;
    engine.pause();
    isVideoPlaying = true;
    const wrap = $('#video-iframe-wrap');
    wrap.innerHTML = '';
    const iframe = document.createElement('iframe');
    if (v.bvid) {
      iframe.src = `https://player.bilibili.com/player.html?isOutside=true&bvid=${encodeURIComponent(v.bvid)}&p=1&high_quality=1&danmaku=0&autoplay=1`;
    } else {
      iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.youtubeId)}?autoplay=1&rel=0`;
    }
    iframe.title = v.titleCn || v.title;
    iframe.setAttribute('scrolling', 'no');
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('border', '0');
    iframe.setAttribute('framespacing', '0');
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.allow = 'autoplay; fullscreen; encrypted-media';
    wrap.appendChild(iframe);
    wrap.hidden = false;
    $('#video-play-btn').hidden = true;
    $('#video-close-btn').hidden = false;
  }

  $('#video-play-btn')?.addEventListener('click', openVideoPlayer);
  $('#video-close-btn')?.addEventListener('click', closeVideoPlayer);
  $('#video-playlist')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.video-tape-btn');
    if (!btn) return;
    selectVideo(Number(btn.dataset.videoIndex));
  });
  if (videos.length) selectVideo(0);

  // Active Navigation Highlight via IntersectionObserver
  const sections = ['hero', 'story', 'discography', 'members', 'archive']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if ('IntersectionObserver' in window && sections.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            $$('.site-nav a').forEach((a) => {
              a.classList.toggle('is-active', a.dataset.nav === id);
            });
          }
        }
      },
      { rootMargin: '-38% 0px -48% 0px' }
    );
    sections.forEach((sec) => observer.observe(sec));
  }

  // Keyboard Shortcuts (Space, 1-4, C, Left/Right)
  window.addEventListener('keydown', (ev) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (ev.code === 'Space') {
      ev.preventDefault();
      handlePlayToggle();
    } else if (ev.key >= '1' && ev.key <= '4') {
      if (isVideoPlaying) closeVideoPlayer();
      engine.loadTrack(Number(ev.key) - 1, true);
    } else if (ev.key === 'c' || ev.key === 'C') {
      if (isVideoPlaying) closeVideoPlayer();
      engine.jumpToNextClimax();
    } else if (ev.key === 'ArrowRight') {
      engine.seekTo((engine.state.currentTime || 0) + 5, engine.isPlaying);
    } else if (ev.key === 'ArrowLeft') {
      engine.seekTo(Math.max(0, (engine.state.currentTime || 0) - 5), engine.isPlaying);
    }
  });

  // ------------------------------------------------------------------------
  // Live Beat DOM Helpers
  // ------------------------------------------------------------------------
  function triggerBeatDOMFlash(beat) {
    if (!stagePanel || !stageBeatBadge) return;
    const isKick = beat.b === 'kick' || beat.b === 'peak';
    stageBeatBadge.textContent = beat.b === 'peak' ? 'PEAK!' : beat.b === 'snare' ? 'SNARE!' : 'KICK!';
    stagePanel.classList.toggle('is-kick-hit', isKick);
    stagePanel.classList.toggle('is-snare-hit', beat.b === 'snare');
    if (heroLyricStrip && isKick && beat.s > 0.7) {
      heroLyricStrip.classList.add('is-beat-pulse');
    }
    clearTimeout(hitTimeout);
    hitTimeout = setTimeout(() => {
      stagePanel.classList.remove('is-kick-hit', 'is-snare-hit');
      heroLyricStrip?.classList.remove('is-beat-pulse');
    }, 150);
  }

  function triggerClimaxFlash(pt) {
    if (!stagePanel || !stageBeatBadge) return;
    stageBeatBadge.textContent = `CLIMAX // ${pt.labelCn || pt.label}`;
    stagePanel.classList.add('is-climax-hit', 'is-kick-hit');
    clearTimeout(climaxTimeout);
    climaxTimeout = setTimeout(() => {
      stagePanel.classList.remove('is-climax-hit', 'is-kick-hit');
    }, 650);
  }

  function syncTrackUI(track, disco, playing) {
    // Tabs & Hero Pills active states
    $$('#album-tabs .album-tab').forEach((el) => {
      const active = el.dataset.trackId === track.id;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-selected', String(active));
    });
    $$('#hero-era-pills .era-pill').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.trackId === track.id);
    });

    // Stage HUD & Artwork
    $('#stage-code').textContent = `${disco?.stageCode || 'STAGE'} · ${track.year} ${track.releaseType}`;
    $('#stage-bpm').textContent = `${track.bpm} BPM`;
    $('#stage-choreo-name').textContent = CHOREO_LABELS[track.id] || 'BEAT STAGE';
    $('#stage-cover').src = track.coverPath;
    $('#stage-cover').alt = `${track.albumTitle} 专辑封面`;

    // Dock artwork & titles
    $('#dock-cover').src = track.coverPath;
    $('#dock-track').textContent = track.trackTitle;
    $('#dock-stage').textContent = `0${track.index} · ${track.albumTitle}`;

    // Hero lyric strip meta
    $('#hero-lyric-meta').textContent = `LYRIC // 0${track.index} ${track.trackTitle} · ${Math.round(track.bpm)} BPM`;

    // Render Climax Cue Buttons & Dock Climax Dots
    const cuesWrap = $('#climax-cues');
    const dockDots = $('#dock-climax-dots');
    cuesWrap.innerHTML = '';
    dockDots.innerHTML = '';
    (track.climaxPoints || []).forEach((pt, idx) => {
      const btn = createEl('button', 'climax-cue-btn', `${formatTime(pt.t)} ${pt.labelCn || pt.label}`);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (isVideoPlaying) closeVideoPlayer();
        engine.jumpToClimax(idx, true);
      });
      cuesWrap.appendChild(btn);

      const dot = createEl('span', 'dock-climax-dot');
      dot.style.left = `${(pt.t / track.durationSec) * 100}%`;
      dockDots.appendChild(dot);
    });

    // Render Right Panel: Liner Notes & Full Verified Tracklist
    const metaEl = $('#album-meta');
    metaEl.innerHTML = '';
    const audioExt = (track.audioPath.split('.').pop() || 'AUDIO').toUpperCase();
    const badges = [
      disco?.stageCode || `0${track.index}`,
      disco?.releaseDate || String(track.year),
      track.releaseType,
      `${(track.sampleRate / 1000).toFixed(1)}kHz ${audioExt}`,
      `${track.beats.length} BEATS MAPPED`,
    ];
    badges.forEach((txt) => metaEl.appendChild(createEl('span', 'meta-badge', txt)));

    $('#album-title').textContent = disco?.title || track.albumTitle;
    $('#album-featured-sub').textContent = `代表作试听：《${track.trackTitle}》 (${disco?.featuredTrackEn || ''})`;
    $('#album-concept').textContent = disco?.conceptNote || '';

    const tl = disco?.tracklist || [];
    $('#tracklist-count').textContent = `${tl.length} TRACKS`;
    const listEl = $('#album-tracklist');
    listEl.innerHTML = '';
    tl.forEach((item) => {
      const li = document.createElement('li');
      const isFeat = item.title === track.trackTitle;
      if (isFeat) li.className = 'is-featured';

      const left = createEl('div', 'track-left');
      left.appendChild(createEl('span', 'track-no', String(item.no).padStart(2, '0')));
      left.appendChild(createEl('span', 'track-title-cn', item.title));
      if (item.titleEn) left.appendChild(createEl('span', 'track-title-en', item.titleEn));
      li.appendChild(left);

      if (isFeat) {
        const playTag = createEl('button', 'track-play-tag', playing ? '❚❚ 正在播放' : '▶ 试听代表作');
        playTag.type = 'button';
        playTag.addEventListener('click', handlePlayToggle);
        li.appendChild(playTag);
      }
      listEl.appendChild(li);
    });

    // Credits from .lrc metadata
    const creditsUl = $('#album-credits');
    creditsUl.innerHTML = '';
    (track.credits || []).forEach((line) => {
      creditsUl.appendChild(createEl('li', '', line));
    });

    // Release external links
    const linksWrap = $('#album-links');
    linksWrap.innerHTML = '';
    const neUrl = bandData.links?.neteaseMusic?.[track.id] || bandData.links?.neteaseArtist;
    const bcUrl = bandData.links?.bandcampReleases?.[track.id];
    const amUrl = bandData.links?.appleMusic?.[track.id];
    if (neUrl) {
      const a = createEl('a', 'btn-chip', '网易云音乐 ↗');
      a.href = neUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      linksWrap.appendChild(a);
    }
    if (bcUrl) {
      const a = createEl('a', 'btn-chip', 'Bandcamp ↗');
      a.href = bcUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      linksWrap.appendChild(a);
    }
    if (amUrl) {
      const a = createEl('a', 'btn-chip', 'Apple Music ↗');
      a.href = amUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      linksWrap.appendChild(a);
    }

    syncPlayButtons(track, playing);
  }

  function syncPlayButtons(track, playing) {
    const title = track?.trackTitle || '世界悲';
    const bpm = Math.round(track?.bpm || 120);

    const navBtn = $('#nav-play-btn');
    if (navBtn) {
      navBtn.querySelector('.play-glyph').textContent = playing ? '❚❚' : '▶';
      $('#nav-play-label').textContent = playing ? `${title} · ${bpm}` : `播放 · ${title}`;
    }

    const heroStart = $('#hero-start-btn');
    if (heroStart) {
      heroStart.querySelector('.btn-arcade-icon').textContent = playing ? '❚❚' : '▶';
      $('#hero-start-label').textContent = playing
        ? `PLAYING · ${title} (${bpm} BPM)`
        : 'PRESS START · 开启音画同步';
    }

    $('#btn-play-icon').textContent = playing ? '❚❚' : '▶';
    $('#btn-play-text').textContent = playing ? `暂停《${title}》` : `播放《${title}》`;
    $('#dock-play').textContent = playing ? '❚❚' : '▶';

    const featTag = $('#album-tracklist .track-play-tag');
    if (featTag) {
      featTag.textContent = playing ? '❚❚ 正在播放' : '▶ 试听代表作';
    }
  }

  function syncLyricsUI(track, { prev, current, next }) {
    const firstLine = track.lyrics?.[0]?.text || '';
    const displayCurrent = current || (engine.isPlaying ? `♪ ${track.trackTitle} — 器乐演奏中 ♪` : '点击播放，同步歌词与鼓点动效');
    const displayNext = next || (!current ? firstLine : '');

    $('#stage-lyric-prev').textContent = prev || '\u00A0';
    const curEl = $('#stage-lyric-current');
    curEl.textContent = displayCurrent;
    curEl.classList.remove('is-fresh');
    void curEl.offsetWidth;
    curEl.classList.add('is-fresh');
    $('#stage-lyric-next').textContent = displayNext || '\u00A0';

    const compactLine = current || `${track.trackTitle} · ${firstLine}`;
    $('#hero-lyric-text').textContent = compactLine;
    $('#dock-lyric').textContent = compactLine;
  }

  function updateTimeAndDock(state) {
    const timeStr = `${formatTime(state.currentTime)} / ${formatTime(state.duration)}`;
    const st = $('#stage-time');
    const dt = $('#dock-time');
    if (st && st.textContent !== timeStr) st.textContent = timeStr;
    if (dt && dt.textContent !== timeStr) dt.textContent = timeStr;

    const pct = `${(state.progress * 100).toFixed(2)}%`;
    const fill = $('#dock-progress-fill');
    if (fill) fill.style.width = pct;
    const slider = $('#dock-progress');
    if (slider) slider.setAttribute('aria-valuenow', String(Math.round(state.progress * 100)));
  }

  function updateMemberVUMeters(state, cards, fxMode) {
    const active = state.isPlaying && fxMode !== 'off';
    const scale = fxMode === 'subtle' ? 0.55 : 1;

    for (const item of cards) {
      let level = 0;
      if (active) {
        if (item.band === 'mid') level = state.mid * 0.85 + state.rms * 0.25;
        else if (item.band === 'high') level = state.high * 0.9 + state.snarePulse * 0.35;
        else if (item.band === 'bass') level = state.bass * 0.92 + state.kickPulse * 0.25;
        else level = Math.max(state.kickPulse, state.snarePulse * 0.85, state.bass * 0.5);
        level = Math.min(1, level * scale);
      }

      const litCount = Math.round(level * item.segs.length);
      for (let i = 0; i < item.segs.length; i++) {
        item.segs[i].classList.toggle('is-lit', i < litCount);
      }
      item.card.classList.toggle('is-band-active', active && level > 0.64);
    }
  }
}

/* ==========================================================================
   Section Renderers (Clean, Verified Data from band-data.json)
   ========================================================================== */
function renderStory(bandData) {
  const bioWrap = $('#story-bio');
  bioWrap.innerHTML = '';
  (bandData.band.bio || []).forEach((para) => {
    bioWrap.appendChild(createEl('p', '', para));
  });

  const originWrap = $('#story-name-origin');
  originWrap.innerHTML = '';
  originWrap.appendChild(createEl('strong', '', 'NAME ORIGIN // 为什么叫“Chinese Football”？'));
  originWrap.appendChild(createEl('span', '', bandData.band.nameOrigin || ''));
}

function renderAlbumTabs(tracks, discoById) {
  const wrap = $('#album-tabs');
  wrap.innerHTML = '';
  tracks.forEach((t, idx) => {
    const disco = discoById.get(t.id);
    const btn = createEl('button', `album-tab${idx === 0 ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.role = 'tab';
    btn.dataset.trackId = t.id;
    btn.setAttribute('aria-selected', String(idx === 0));

    const img = document.createElement('img');
    img.src = t.coverPath;
    img.alt = `${t.albumTitle} 封面缩略图`;
    btn.appendChild(img);

    const meta = createEl('div', 'album-tab-meta');
    meta.appendChild(createEl('span', 'album-tab-stage', `${disco?.stageCode || `0${t.index}`} · ${t.year} ${t.releaseType}`));
    meta.appendChild(createEl('span', 'album-tab-title', t.albumTitle));
    meta.appendChild(createEl('span', 'album-tab-track', `▶ ${t.trackTitle} · ${Math.round(t.bpm)} BPM`));
    btn.appendChild(meta);

    wrap.appendChild(btn);
  });
}

function renderMembers(bandData, mediaManifest, cardsOut) {
  const grid = $('#members-grid');
  grid.innerHTML = '';
  const portraitMap = {
    '01': mediaManifest.members?.xubo || 'assets/media/members/xubo.jpg',
    '02': mediaManifest.members?.wangbo || 'assets/media/members/wangbo.jpg',
    '03': mediaManifest.members?.lilixin || 'assets/media/members/lilixin.jpg',
    '04': mediaManifest.members?.zhengzili || 'assets/media/members/zhengzili.jpg',
  };

  (bandData.members || []).forEach((m) => {
    const card = createEl('article', 'member-card manga-panel');

    const top = createEl('div', 'member-card-top');
    top.appendChild(createEl('span', 'member-no', `NO. ${m.number}`));

    const vu = createEl('div', 'member-vu');
    vu.setAttribute('aria-label', `${m.name} 实时声部电平`);
    const segs = [];
    for (let i = 0; i < 8; i++) {
      const seg = createEl('span', 'member-vu-seg');
      vu.appendChild(seg);
      segs.push(seg);
    }
    top.appendChild(vu);
    card.appendChild(top);

    const pWrap = createEl('div', 'member-portrait-wrap');
    const img = document.createElement('img');
    img.src = portraitMap[m.number];
    img.alt = `${m.name} (${m.enName}) — ${m.role}`;
    img.loading = 'lazy';
    pWrap.appendChild(img);
    pWrap.appendChild(createEl('span', 'member-band-tag', BAND_LABELS[m.instrumentBand] || m.instrumentBand));
    card.appendChild(pWrap);

    const body = createEl('div', 'member-body');
    const nameRow = createEl('div', 'member-name-row');
    nameRow.appendChild(createEl('h3', '', m.name));
    nameRow.appendChild(createEl('span', 'member-en', m.enName));
    body.appendChild(nameRow);
    body.appendChild(createEl('span', 'member-role', `${m.role} · ${m.roleEn}`));
    body.appendChild(createEl('p', 'member-bio', m.bio));
    body.appendChild(createEl('div', 'member-sig', m.signatureDetail));
    card.appendChild(body);

    grid.appendChild(card);
    cardsOut.push({ card, segs, band: m.instrumentBand });
  });

  // Former teammates respectful note
  const formerWrap = $('#former-members-bar');
  formerWrap.innerHTML = '';
  formerWrap.appendChild(createEl('span', 'former-label', 'HISTORICAL SQUAD // 历任同行队员'));
  const names = (bandData.formerMembers || [])
    .map((f) => `${f.name}（${f.role}）`)
    .join(' · ');
  formerWrap.appendChild(createEl('span', '', `${names} — 共同见证了国足早期武汉排练室与首张专辑的起步阶段。`));
}

function renderArchive(bandData, videoThumbById) {
  const pl = $('#video-playlist');
  pl.innerHTML = '';
  (bandData.videos || []).forEach((v, idx) => {
    const btn = createEl('button', `video-tape-btn${idx === 0 ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.dataset.videoIndex = String(idx);

    const img = document.createElement('img');
    img.src = videoThumbById.get(v.youtubeId) || v.thumbnailUrl;
    img.alt = v.titleCn || v.title;
    img.loading = 'lazy';
    btn.appendChild(img);

    const meta = createEl('div', 'tape-meta');
    meta.appendChild(createEl('span', 'tape-tag', `CH-0${idx + 1} · ${v.type} · ${v.year}`));
    meta.appendChild(createEl('span', 'tape-title', v.titleCn || v.title));
    btn.appendChild(meta);

    pl.appendChild(btn);
  });

  // 2011-2025 Chronicle Timeline
  const tlGrid = $('#timeline-grid');
  tlGrid.innerHTML = '';
  const highlightYears = new Set(['2019-07', '2022-12-31', '2025-01-08']);
  (bandData.timeline || []).forEach((item) => {
    const li = createEl('li', `timeline-item${highlightYears.has(item.date) ? ' is-milestone' : ''}`);
    const top = createEl('div', 'timeline-top');
    top.appendChild(createEl('span', 'timeline-date', item.date));
    top.appendChild(createEl('span', 'timeline-en', item.titleEn || ''));
    li.appendChild(top);
    li.appendChild(createEl('h4', '', item.title));
    li.appendChild(createEl('p', '', item.text));
    tlGrid.appendChild(li);
  });
}

function renderFooter(bandData) {
  const linksUl = $('#footer-links-list');
  linksUl.innerHTML = '';
  const officialEntries = [
    ['网易云音乐 · Chinese Football 艺人主页', bandData.links?.neteaseArtist],
    ['Bilibili 官方频道 · ChineseFootball', bandData.links?.bilibili],
    ['Bandcamp 官方主页', bandData.links?.bandcamp],
    ['Apple Music · Win&Lose', bandData.links?.appleMusic?.['win-and-lose']],
    ['Apple Music · Audiotree Live EP', bandData.links?.appleMusic?.audiotreeLive],
    ['MusicBrainz 乐队词条', bandData.links?.musicbrainz],
    ['中文维基百科 · Chinese Football', bandData.links?.wikipediaZh],
  ];
  officialEntries.forEach(([label, href]) => {
    if (!href) return;
    const li = document.createElement('li');
    const a = createEl('a', '', `${label} ↗`);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    li.appendChild(a);
    linksUl.appendChild(li);
  });

  const pressUl = $('#footer-press-list');
  pressUl.innerHTML = '';
  (bandData.links?.press || []).slice(0, 4).forEach((p) => {
    const li = document.createElement('li');
    const a = createEl('a', '', `${p.name} ↗`);
    a.href = p.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    li.appendChild(a);
    pressUl.appendChild(li);
  });
}

init().catch((err) => {
  console.error('Failed to initialize Chinese Football site:', err);
});
