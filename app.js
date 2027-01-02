/* ==========================================================================
   BLACKSITE PORTFOLIO FPS — Main Engine, FPS Physics, Combat AI & HUD
   ========================================================================== */
(() => {
  'use strict';

  const T = window.THREE;
  const { PROJECTS, generateBuilding, CELL, WALL_H, COLS, ROWS } = window.Dungeon;
  const Sound = window.Sound;
  const World = window.World;
  const WEAPONS = World.WEAPONS;

  const $ = (sel, root = document) => root.querySelector(sel);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  // Phone/motion policy is owned by landing.js so the landing page and the game agree.
  const ENV = window.BlacksiteEnv || {};
  const REDUCED = ENV.REDUCED !== undefined ? ENV.REDUCED : window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const IS_COARSE = ENV.IS_COARSE !== undefined ? ENV.IS_COARSE : window.matchMedia('(pointer: coarse)').matches;

  const els = {
    canvas: $('#scene'),
    damageVig: $('#damageVignette'),
    flashVig: $('#flashVignette'),
    sectorLabel: $('#sectorLabel'),
    pips: $('#pips'),
    roomCount: $('#roomCount'),
    enemyCount: $('#enemyCount'),
    waypoint: $('#waypoint'),
    waypointArrow: $('#waypointArrow'),
    waypointStatus: $('#waypointStatus'),
    waypointIcon: $('#waypointIcon'),
    waypointName: $('#waypointName'),
    waypointDist: $('#waypointDist'),
    cycleTargetBtn: $('#cycleTargetBtn'),
    rerollBtn: $('#rerollBtn'),
    openDirectoryBtn: $('#openDirectoryBtn'),
    openAboutBtn: $('#openAboutBtn'),
    openCreditsBtn: $('#openCreditsBtn'),
    photoBtn: $('#photoBtn'),
    photoBar: $('#photoBar'),
    photoFov: $('#photoFov'),
    photoExp: $('#photoExp'),
    photoHideHud: $('#photoHideHud'),
    photoExit: $('#photoExit'),
    qualityBtn: $('#qualityBtn'),
    qualityLabel: $('#qualityLabel'),
    timerText: $('#timerText'),
    accText: $('#accText'),
    gridPill: $('#gridPill'),
    gridLabel: $('#gridLabel'),
    perfOverlay: $('#perfOverlay'),
    soundBtn: $('#soundBtn'),
    soundIcon: $('#soundIcon'),
    reticle: $('#reticle'),
    hitmarker: $('#hitmarker'),
    interactPrompt: $('#interactPrompt'),
    interactKey: $('#interactKey'),
    interactText: $('#interactText'),
    feed: $('#feed'),
    alertBadge: $('#alertBadge'),
    hpArc: $('#hpArc'),
    armorArc: $('#armorArc'),
    ammoPips: $('#ammoPips'),
    weaponSilhouette: $('#weaponSilhouette'),
    hpText: $('#hpText'),
    hpBar: $('#hpBar'),
    armorText: $('#armorText'),
    armorBar: $('#armorBar'),
    minimap: $('#minimap'),
    lightPill: $('#lightPill'),
    weaponName: $('#weaponName'),
    weaponSlots: $('#weaponSlots'),
    ammoMag: $('#ammoMag'),
    ammoMax: $('#ammoMax'),
    reloadTag: $('#reloadTag'),
    briefing: $('#briefing'),
    briefingStatus: $('#briefingStatus'),
    briefingSeed: $('#briefingSeed'),
    briefingProgress: $('#briefingProgress'),
    briefingEnemies: $('#briefingEnemies'),
    briefingNote: $('#briefingNote'),
    enterBtn: $('#enterBtn'),
    briefingRerollBtn: $('#briefingRerollBtn'),
    briefingDirBtn: $('#briefingDirBtn'),
    briefingPortfolioBtn: $('#briefingPortfolioBtn'),
    hudPortfolioBtn: $('#hudPortfolioBtn'),
    portfolioLanding: $('#portfolioLanding'),
    portfolioHero: $('#portfolioHero'),
    landingSeed: $('#landingSeed'),
    landingRerollBtn: $('#landingRerollBtn'),
    downOverlay: $('#downOverlay'),
    respawnBtn: $('#respawnBtn'),
    downRerollBtn: $('#downRerollBtn'),
    victoryBanner: $('#victoryBanner'),
    victoryRerollBtn: $('#victoryRerollBtn'),
    victoryProfileBtn: $('#victoryProfileBtn'),
    caseDialog: $('#caseDialog'),
    caseBar: $('#caseBar'),
    caseStatus: $('#caseStatus'),
    caseBody: $('#caseBody'),
    aboutDialog: $('#aboutDialog'),
    directoryDialog: $('#directoryDialog'),
    infoReaderDialog: $('#infoReaderDialog'),
    infoReaderBar: $('#infoReaderBar'),
    infoReaderBadge: $('#infoReaderBadge'),
    infoReaderTabs: $('#infoReaderTabs'),
    infoReaderBody: $('#infoReaderBody'),
    infoScrollUp: $('#infoScrollUp'),
    infoScrollDown: $('#infoScrollDown'),
    infoReaderResume: $('#infoReaderResume'),
    creditsDialog: $('#creditsDialog'),
    chapterSelect: $('#chapterSelect'),
    zoneFastTravel: $('#zoneFastTravel'),
    letterbox: $('#letterbox'),
    subtitleBar: $('#subtitleBar'),
    subtitleSpeaker: $('#subtitleSpeaker'),
    subtitleText: $('#subtitleText'),
    subtitleSkipBtn: $('#subtitleSkipBtn'),
    victoryStats: $('#victoryStats'),
    directoryList: $('#directoryList'),
    touchUi: $('#touchUi'),
    movePad: $('#movePad'),
    moveKnob: $('#moveKnob'),
    touchInteract: $('#touchInteract'),
    touchSwitch: $('#touchSwitch'),
    touchFlash: $('#touchFlash'),
    touchReload: $('#touchReload'),
    touchFire: $('#touchFire')
  };

  /* ------------------------------------------------------------------------
     Top-layer dialog helpers (from modern-web-guidance)
     ------------------------------------------------------------------------ */
  let supportsDisplayTrans;
  function canTransitionDisplay() {
    if (supportsDisplayTrans !== undefined) return supportsDisplayTrans;
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
      supportsDisplayTrans = false;
      return false;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    supportsDisplayTrans = getComputedStyle(probe).display === 'block';
    probe.remove();
    return supportsDisplayTrans;
  }

  function supportsTopLayerExit() {
    return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
  }

  async function closeTopLayer(dialog) {
    if (!dialog || !dialog.open) return;
    if (!supportsTopLayerExit()) {
      dialog.setAttribute('data-closing', '');
      const anims = dialog.getAnimations({ subtree: true });
      if (anims.length > 0) {
        await Promise.race([
          Promise.allSettled(anims.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 400))
        ]);
      }
      if (!dialog.hasAttribute('data-closing')) return;
      dialog.removeAttribute('data-closing');
    }
    dialog.close();
  }

  // Polyfill light-dismiss for Safari/older browsers when closedby="any" isn't supported
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, d) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const d of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOut = false;
      d.addEventListener('pointerdown', (e) => { pressedOut = outside(e, d); });
      d.addEventListener('pointerup', (e) => { if (pressedOut && outside(e, d)) closeTopLayer(d); });
    }
  }

  for (const d of document.querySelectorAll('dialog.dossier')) {
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      closeTopLayer(d);
    });
  }

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeTopLayer(document.getElementById(btn.getAttribute('data-close-dialog')));
    });
  });

  /* ------------------------------------------------------------------------
     Engine & Gameplay State
     ------------------------------------------------------------------------ */
  const PLAYER_EYE = 1.65;
  const CROUCH_EYE = 1.08;
  const PLAYER_RADIUS = 0.42;
  const QUALITY_KEY = 'blacksite-quality';
  const STORY_KEY = 'blacksite-story-v1';

  const CHAPTERS = [
    {
      id: 1, title: 'Pass the Range Test', zoneId: 'shoot-house',
      goalRooms: 1,
      lines: [
        { speaker: 'HANDLER', text: 'Hey— eyes up, recruit... Weapons hot. Beat Kestrel’s clock and clear those rooms.', voice: 'start', durMs: 7000 },
        { speaker: 'KESTREL', text: 'Hey, don’t rush the range... Accuracy counts way more than ego.', voice: 'kestrel_intro', durMs: 6900 }
      ]
    },
    {
      id: 2, title: 'Clear the Shoot House', zoneId: 'corridor-range',
      goalRooms: 2,
      lines: [
        { speaker: 'HANDLER', text: 'Corridors are live. Watch wet corners and check the waypoint arrow.' }
      ]
    },
    {
      id: 3, title: 'Night Training', zoneId: 'night-training',
      goalRooms: 3,
      lines: [
        { speaker: 'HANDLER', text: 'Lights killed inside the bays. Sweep dark rooms with your flashlight.' },
        { speaker: 'KESTREL', text: 'Still upright? Cute. Watch your six in the dark.' }
      ]
    },
    {
      id: 4, title: 'Team Exercise in the Village', zoneId: 'urban-village',
      goalRooms: 5,
      lines: [
        { speaker: 'HANDLER', text: 'Five vaults close. Keep moving, flank the patrols.' }
      ]
    },
    {
      id: 5, title: 'Final Exam', zoneId: 'final-vault',
      goalRooms: 7,
      lines: [
        { speaker: 'HANDLER', text: 'Final exam. Last vaults ahead. Finish it clean.' }
      ]
    }
  ];

  function loadStorySave() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORY_KEY) || '{}');
      if (raw && raw.version === 1) {
        return {
          version: 1,
          chapter: clamp(Number(raw.chapter) || 1, 1, 5),
          completed: Array.isArray(raw.completed) ? raw.completed : [],
          bestTime: typeof raw.bestTime === 'number' ? raw.bestTime : null
        };
      }
    } catch (_) {}
    return { version: 1, chapter: 1, completed: [], bestTime: null };
  }

  function saveStoryState() {
    try { localStorage.setItem(STORY_KEY, JSON.stringify(state.story)); } catch (_) {}
  }

  // URL flags: ?perf=1 for live benchmark overlay, ?shot=1..6 for frozen bookmark shots
  const URL_PARAMS = new URLSearchParams(window.location.search);
  const SHOW_PERF = URL_PARAMS.get('perf') === '1';
  const SHOT_PARAM = Number(URL_PARAMS.get('shot') || 0);

  // Adaptive render tiers used by "Auto". Each step trades resolution, ray-traced shader
  // detail, the planar mirror pass, lights/particles and shadow refresh rate so weaker
  // integrated GPUs stay smooth. `detail` maps onto the world shader's uDetail thresholds:
  //   > 0.6 : full RT soft shadows + 2-ray reflections + RT GI
  //   <= 0.6: single-ray reflections, 9-step shadows, analytic AO (uDetail <= 0.6)
  //   < 0.35: no RT soft shadows;  <= 0.25: no RT reflections at all
  const AUTO_TIERS = [
    { dpr: 1.15, fps: 60, planarOn: true, planarScale: 0.34, detail: 1.0, spill: true, particles: 1.0, shadowEvery: 1 },
    { dpr: 1.0, fps: 60, planarOn: true, planarScale: 0.28, detail: 0.6, spill: true, particles: 1.0, shadowEvery: 2 },
    { dpr: 0.82, fps: 60, planarOn: false, planarScale: 0.3, detail: 0.3, spill: false, particles: 0.65, shadowEvery: 5 },
    { dpr: 0.7, fps: 60, planarOn: false, planarScale: 0.3, detail: 0.2, spill: false, particles: 0.4, shadowEvery: 12 },
    { dpr: 0.58, fps: 30, planarOn: false, planarScale: 0.3, detail: 0.2, spill: false, particles: 0.3, shadowEvery: 24 }
  ];

  const QUALITY_PROFILES = {
    low: { label: 'Low', tier: 4, maxDpr: 0.62, fps: 30 },
    eco: { label: 'Low', tier: 3, maxDpr: 0.7, fps: 60 },
    medium: { label: 'Medium', tier: 1, maxDpr: 1.0, fps: 60 },
    auto: { label: 'Auto', tier: null, maxDpr: IS_COARSE ? 1.0 : 1.15, fps: 60 },
    high: { label: 'High', tier: 0, maxDpr: IS_COARSE ? 1.25 : 1.5, fps: 60 },
    ultra: { label: 'Ultra', tier: 0, maxDpr: Math.min(2.0, window.devicePixelRatio || 1.5), fps: 60 }
  };
  let savedQuality = 'auto';
  try {
    const q = localStorage.getItem(QUALITY_KEY);
    if (q && QUALITY_PROFILES[q]) savedQuality = q;
  } catch (_) {}

  const DEFAULT_RENDER = {
    tier: 0, dpr: 1, fps: 60, planarOn: true, planarScale: 0.34, detail: 1.0, spill: true, particles: 1.0, shadowEvery: 1
  };

  const state = {
    webgl: false,
    quality: savedQuality,
    render: { ...DEFAULT_RENDER },
    effectiveFps: QUALITY_PROFILES[savedQuality].fps,
    effectiveDpr: QUALITY_PROFILES[savedQuality].maxDpr,
    autoTier: 0,
    autoStartTier: 0,
    autoFailed: new Set(),
    autoUpgradeAfter: 0,
    gpu: null,
    autoThrottled: false,
    frameCostAvg: 0,
    started: false,
    locked: false,
    down: false,
    spawnGrace: 0,
    victoryShown: false,
    bld: null,
    world: null,
    trackedProjectIdx: 0,
    visitedCells: new Set(),
    minimapDirty: true,
    clearedIds: new Set(),
    gridPower: true,
    gridPhase: 'online',
    gridTimer: 0,
    gridFlickerT: 0,
    gridLightLevel: 1,
    blackoutTriggered: false,
    fusesHeld: 0,
    radarPingT: 0,
    nearSwitchboard: null,
    nearDisplay: null,
    nearSideDisplay: null,
    nearFuse: null,

    player: {
      x: 0,
      y: PLAYER_EYE,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      grounded: true,
      hp: 100,
      maxHp: 100,
      armor: 50,
      maxArmor: 50,
      flashlight: true,
      ads: false,
      weaponIdx: 0,
      ammoByWeapon: WEAPONS.map((w) => w.magSize),
      ammo: WEAPONS[0].magSize,
      reloading: false,
      reloadT: 0,
      switchT: 0,
      fireCooldown: 0,
      semiFired: false,
      bobPhase: 0,
      stepDist: 0,
      crouch: 0,
      lean: 0,
      recoilKick: 0,
      recoilPitch: 0,
      muzzleT: 0,
      hurtT: 0
    },

    clearTime: 0,
    shotsFired: 0,
    shotsHit: 0,
    photoMode: false,
    photoFov: 65,
    photoExp: 1.15,
    swayX: 0,
    swayY: 0,
    shakeTrauma: 0,
    landKick: 0,
    curExposure: 1.15,
    activeZoneId: 'shoot-house',
    discoveredZones: new Set(['shoot-house']),
    intelCount: 0,
    story: loadStorySave(),
    introPlayed: false,
    subtitleQueue: [],
    subtitleTimer: 0,
    zoneFogTarget: { r: 0.031, g: 0.043, b: 0.071, near: 8, far: 36 },
    frameSamples: [],
    lastPerfDraw: 0,
    shells: [],
    dustPuffs: [],
    decals: [],
    footprints: [],
    wetStepT: 0,

    keys: Object.create(null),
    mouseDown: false,
    dragLooking: false,
    lastPointer: { x: 0, y: 0 },
    touchMove: { x: 0, y: 0 },
    nearTerminal: null,

    tracers: [],
    enemyShots: [],
    sparks: [],
    splashes: [],
    bloodDrops: [],
    bloodPools: [],
    bloodDecals: [],
    dripTimer: 2.5,
    hitTimer: 0
  };

  let renderer = null;
  let scene = null;
  let camera = null;
  let planarRT = null;
  let mirrorCam = null;
  let weapon = null;
  let worldUniforms = null;
  let dirLight = null;
  let hemiLight = null;
  let ambLight = null;
  let torchHitLight = null;
  let torchSpillLight = null;
  let muzzleLight = null;
  let corridorPool = [];
  let termGlowLight = null;
  let emergencyLight = null;
  let fxGroup = null;
  let tmpDir = null;
  let tmpVec = null;
  let sharedFx = null;
  let rafId = 0;
  let lastLightSync = 0;
  let lastMinimapDraw = 0;
  const minimapCtx = els.minimap ? els.minimap.getContext('2d') : null;
  const minimapCache = document.createElement('canvas');
  minimapCache.width = 144;
  minimapCache.height = 144;
  const minimapCacheCtx = minimapCache.getContext('2d');

  /* ------------------------------------------------------------------------
     HUD Helpers & Notifications
     ------------------------------------------------------------------------ */
  function pushFeed(text, color) {
    const item = document.createElement('div');
    item.className = 'feed__item';
    if (color) item.style.borderLeftColor = color;
    item.textContent = text;
    els.feed.appendChild(item);
    while (els.feed.children.length > 4) els.feed.firstChild.remove();
    setTimeout(() => {
      item.classList.add('is-fading');
      setTimeout(() => item.remove(), 230);
    }, 2800);
  }

  function refreshSoundUI() {
    const on = Sound.enabled;
    els.soundBtn.setAttribute('aria-pressed', String(on));
    els.soundBtn.setAttribute('aria-label', on ? 'Mute sound' : 'Unmute sound');
    els.soundIcon.setAttribute('href', on ? '#i-sound' : '#i-mute');
  }

  function updateHudStats() {
    const bld = state.bld;
    if (!bld) return;
    const cleared = state.clearedIds.size;
    const alive = state.world ? state.world.enemies.filter((e) => e.alive).length : 0;

    els.sectorLabel.textContent = `Sector ${bld.seedLabel}`;
    els.roomCount.textContent = `${cleared}/${PROJECTS.length}`;
    els.enemyCount.textContent = String(alive).padStart(2, '0');

    els.briefingSeed.textContent = bld.seedLabel;
    els.briefingProgress.textContent = `${cleared} / ${PROJECTS.length}`;
    els.briefingEnemies.textContent = String(alive);
    if (els.landingSeed) els.landingSeed.textContent = bld.seedLabel;

    // Pips
    if (els.pips.children.length !== PROJECTS.length) {
      els.pips.innerHTML = PROJECTS.map((p) => `<span class="pip" style="--pip-color:${p.accent}"></span>`).join('');
    }
    [...els.pips.children].forEach((pip, i) => {
      pip.classList.toggle('is-cleared', state.clearedIds.has(PROJECTS[i].id));
    });

    // Vitals
    const p = state.player;
    els.hpText.textContent = String(Math.max(0, Math.ceil(p.hp)));
    const hpRatio = clamp(p.hp / p.maxHp, 0, 1);
    const armRatio = clamp(p.armor / p.maxArmor, 0, 1);
    els.hpBar.style.transform = `scaleX(${hpRatio})`;
    els.armorText.textContent = String(Math.max(0, Math.ceil(p.armor)));
    els.armorBar.style.transform = `scaleX(${armRatio})`;
    if (els.hpArc) els.hpArc.style.strokeDashoffset = String((116 * (1 - hpRatio)).toFixed(1));
    if (els.armorArc) els.armorArc.style.strokeDashoffset = String((58 * (1 - armRatio)).toFixed(1));

    // Weapon
    const curW = WEAPONS[p.weaponIdx] || WEAPONS[0];
    if (els.weaponName) els.weaponName.textContent = curW.name;
    if (els.weaponSlots) {
      [...els.weaponSlots.children].forEach((btn, idx) => {
        btn.classList.toggle('is-active', idx === p.weaponIdx);
      });
    }
    if (els.weaponSilhouette) {
      const shapes = [
        'M4 11h16l4-3h24l4 2h28v4H54l-2 2H42l-4 9h-6l2-9H22l-5 8H9l3-9H4z',
        'M12 10h12l4-4h34l4 4h14v5H62l-3 5H42l-2 6h-7l2-6H22l-4 6h-7l3-9H12z',
        'M2 12h22l5-3h52v4H46l-3 4H28l-6 8H10l4-9H2z',
        'M2 12h18l4-3h18l4-4h16l2 4h22v3H64l-4 3H44l-3 9h-7l2-9H22l-5 8H8l3-8H2z'
      ];
      els.weaponSilhouette.innerHTML = `<path d="${shapes[p.weaponIdx] || shapes[0]}"/>`;
    }
    if (els.ammoPips) {
      const pipCount = Math.min(8, curW.magSize);
      const litCount = Math.ceil((p.ammo / Math.max(1, curW.magSize)) * pipCount);
      let html = '';
      for (let i = 0; i < pipCount; i++) {
        html += `<span class="ammo-pip${i < litCount ? '' : ' is-spent'}"></span>`;
      }
      els.ammoPips.innerHTML = html;
    }
    els.ammoMag.textContent = String(p.ammo).padStart(2, '0');
    els.ammoMax.textContent = String(curW.magSize).padStart(2, '0');
    els.reloadTag.hidden = !p.reloading;
    els.lightPill.setAttribute('data-on', String(p.flashlight));
    els.lightPill.querySelector('span').textContent = p.flashlight ? 'Light on' : 'Light off';

    if (cleared >= PROJECTS.length && !state.victoryShown) {
      state.victoryShown = true;
      const tot = Math.floor(state.clearTime);
      const tStr = `${String(Math.floor(tot / 60)).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`;
      const acc = state.shotsFired > 0 ? Math.round((state.shotsHit / state.shotsFired) * 100) : 100;
      if (!state.story.completed.includes(5)) state.story.completed.push(5);
      if (state.story.bestTime === null || tot < state.story.bestTime) state.story.bestTime = tot;
      saveStoryState();
      if (els.victoryStats) els.victoryStats.textContent = `Top of the class · Time ${tStr} · Accuracy ${acc}%`;
      els.victoryBanner.hidden = false;
      showSubtitleQueue([{ speaker: 'HANDLER', text: 'Kestrel’s record just fell. Top of the class, recruit.' }], true);
      Sound.voice('victory', { force: true, cooldown: 0, vol: 0.9 });
      Sound.unlockTerminal();
      Sound.setTension(0.18);
      pushFeed('Top of the class! All 7 vaults cleared.', '#6fe7dd');
    } else if (cleared > 0) {
      Sound.voice('room_clear', { cooldown: 4.0, vol: 0.8 });
      checkStoryProgress(cleared);
    }
  }

  function showSubtitleQueue(lines, useLetterbox = false) {
    if (!els.subtitleBar || !lines || !lines.length) return;
    state.subtitleQueue = lines.slice();
    clearTimeout(state.subtitleTimer);
    if (useLetterbox && els.letterbox) els.letterbox.classList.add('is-active');
    advanceSubtitle();
  }

  function advanceSubtitle() {
    clearTimeout(state.subtitleTimer);
    const next = state.subtitleQueue.shift();
    if (!next) {
      if (els.subtitleBar) els.subtitleBar.hidden = true;
      if (els.letterbox) els.letterbox.classList.remove('is-active');
      return;
    }
    if (els.subtitleSpeaker) els.subtitleSpeaker.textContent = next.speaker;
    if (els.subtitleText) els.subtitleText.textContent = next.text;
    if (els.subtitleBar) els.subtitleBar.hidden = false;

    const voiceId = next.voice
      || (next.speaker === 'KESTREL' && /accuracy/i.test(next.text) ? 'kestrel_intro' : null)
      || (next.speaker === 'HANDLER' && /weapons hot/i.test(next.text) ? 'start' : null)
      || (next.speaker === 'HANDLER' && /record just fell/i.test(next.text) ? 'victory' : null);

    let holdMs = next.durMs || 4200;
    if (voiceId) {
      Sound.voice(voiceId, { force: true, cooldown: 0, vol: 0.96, ignoreMute: false });
      holdMs = Math.max(holdMs, 6800);
    }
    state.subtitleTimer = setTimeout(advanceSubtitle, holdMs);
  }

  function skipSubtitles() {
    state.subtitleQueue.length = 0;
    if (Sound.stopVoice) Sound.stopVoice();
    advanceSubtitle();
  }

  function checkStoryProgress(cleared) {
    const ch = CHAPTERS.find((c) => c.id === state.story.chapter);
    if (!ch || cleared < ch.goalRooms) return;
    if (!state.story.completed.includes(ch.id)) state.story.completed.push(ch.id);
    if (ch.id < 5) {
      state.story.chapter = ch.id + 1;
      state.player.armor = Math.min(state.player.maxArmor, state.player.armor + 25);
      saveStoryState();
      const nextCh = CHAPTERS.find((c) => c.id === state.story.chapter);
      if (nextCh) {
        pushFeed(`Chapter ${nextCh.id}: ${nextCh.title}`, '#f5a623');
        showSubtitleQueue(nextCh.lines, false);
      }
    } else {
      saveStoryState();
    }
  }

  function showHitmarker(crit) {
    els.hitmarker.classList.toggle('is-crit', !!crit);
    els.hitmarker.classList.add('is-show');
    clearTimeout(state.hitTimer);
    state.hitTimer = setTimeout(() => els.hitmarker.classList.remove('is-show'), 115);
  }

  /* ------------------------------------------------------------------------
     Dialogs: Project Dossier, Operator Profile, Project Directory
     ------------------------------------------------------------------------ */
  function openModal(dialog) {
    if (document.pointerLockElement) document.exitPointerLock();
    state.mouseDown = false;
    state.dragLooking = false;
    dialog.showModal();
    stopLoop();
  }

  function anyModalOpen() {
    return els.caseDialog.open || els.aboutDialog.open || els.directoryDialog.open || (els.creditsDialog && els.creditsDialog.open) || (els.infoReaderDialog && els.infoReaderDialog.open);
  }

  function getActiveFloorItems() {
    return (state.floor === 2 && window.Dungeon && window.Dungeon.FLOOR2_DOSSIERS)
      ? window.Dungeon.FLOOR2_DOSSIERS
      : PROJECTS;
  }

  function openCase(projectId, opts = {}) {
    const p = getActiveFloorItems().find((item) => item.id === projectId)
      || PROJECTS.find((item) => item.id === projectId)
      || (window.Dungeon.FLOOR2_DOSSIERS || []).find((item) => item.id === projectId);
    if (!p) return;

    const previewOnly = !!opts.previewOnly;
    const firstTime = !previewOnly && !state.clearedIds.has(p.id);
    if (firstTime && !state.gridPower) {
      Sound.hitmarker(false);
      pushFeed('Terminal offline — grab 60A Fuse & repair Switchboard!', '#ef4444');
      updateWaypointArrow();
      return;
    }
    if (firstTime) {
      state.clearedIds.add(p.id);
      if (state.world) {
        const term = state.world.terminals.find((t) => t.id === p.id);
        if (term) term.refreshScreen(true, state.gridPower);
      }
      Sound.unlockTerminal();
      pushFeed(`Breached ${p.name}`, p.accent);
      // Auto-advance waypoint arrow to next unvisited project room
      autoSelectNearestProject();
    } else {
      Sound.tap();
    }
    updateHudStats();

    els.caseDialog.style.setProperty('--case-accent', p.accent);
    els.caseBar.style.setProperty('--case-accent', p.accent);
    els.caseStatus.textContent = p.status;
    const resumeLabel = state.started ? 'Resume mission' : 'Back to portfolio';
    els.caseBody.innerHTML = `
      <h1 class="dossier__title" id="caseTitle">${p.name}</h1>
      <p class="dossier__tagline">${p.tagline}</p>
      <p class="dossier__desc">${p.desc}</p>
      <ul class="dossier__list">${p.features.map((f) => `<li>${f}</li>`).join('')}</ul>
      <div class="tag-row">${p.stack.map((s) => `<span class="tag">${s}</span>`).join('')}</div>
      <div class="dossier__actions">
        ${p.links.map((lk) => `
          <a class="btn ${lk.primary ? 'btn--primary' : 'btn--ink'}" href="${lk.href}" target="_blank" rel="noopener noreferrer">
            <svg class="icon ${lk.icon === 'i-github' ? 'icon--solid' : 'icon--fill-none'}" aria-hidden="true"><use href="#${lk.icon}"/></svg>
            ${lk.label}
          </a>
        `).join('')}
        <button class="btn btn--ink" type="button" id="resumeFromCaseBtn">${resumeLabel}</button>
      </div>
    `;
    $('#resumeFromCaseBtn', els.caseBody).addEventListener('click', async () => {
      await closeTopLayer(els.caseDialog);
      if (state.started && !state.down) requestLockSafe();
    });
    openModal(els.caseDialog);
  }

  function renderDirectory() {
    const list = getActiveFloorItems();
    els.directoryList.innerHTML = list.map((p, idx) => {
      const cleared = state.clearedIds.has(p.id);
      return `
        <li class="dir-item">
          <div class="dir-item__info">
            <div class="dir-item__head">
              <span class="dir-item__dot" style="background:${p.accent}"></span>
              <span class="dir-item__title">${p.name}</span>
              <span class="dir-item__status">${cleared ? 'BREACHED' : p.status}</span>
            </div>
            <p class="dir-item__sub">${p.tagline}</p>
          </div>
          <div class="dir-item__btns">
            <button class="btn btn--small btn--ink" type="button" data-track-idx="${idx}">Point arrow</button>
            <button class="btn btn--small btn--primary" type="button" data-open-id="${p.id}">Inspect</button>
          </div>
        </li>
      `;
    }).join('');

    els.directoryList.querySelectorAll('[data-open-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-open-id');
        await closeTopLayer(els.directoryDialog);
        openCase(id);
      });
    });

    els.directoryList.querySelectorAll('[data-track-idx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.trackedProjectIdx = Number(btn.getAttribute('data-track-idx'));
        const proj = getActiveFloorItems()[state.trackedProjectIdx] || PROJECTS[0];
        pushFeed(`Arrow locked onto ${proj.name}`, proj.accent);
        await closeTopLayer(els.directoryDialog);
        if (state.started && !state.down) requestLockSafe();
      });
    });

    // Story Chapter Select (unlocked after completing or reaching each beat)
    if (els.chapterSelect) {
      const maxCh = Math.max(state.story.chapter, ...(state.story.completed.length ? state.story.completed : [1]));
      const nextFl = (state.floor || 1) === 1 ? 2 : 1;
      const flLabel = nextFl === 2 ? '▲ Go to Floor 2 — LinkedIn & Dossiers' : '▼ Return to Floor 1 — Projects';
      els.chapterSelect.innerHTML =
        `<div class="dir-actions-row"><button class="btn btn--small btn--primary" id="switchFloorBtn" type="button">${flLabel}</button></div>` +
        `<p class="tac-label">STORY CHAPTERS · ACTIVE CH.${state.story.chapter}/5</p>` +
        `<div class="dir-chip-row">` +
        CHAPTERS.map((ch) => {
          const unlocked = ch.id <= maxCh;
          const done = state.story.completed.includes(ch.id);
          return `<button class="btn btn--small ${unlocked ? (ch.id === state.story.chapter ? 'btn--primary' : 'btn--ink') : 'btn--locked'}" type="button" data-ch-id="${ch.id}" ${unlocked ? '' : 'disabled'}>${done ? '✓ ' : ''}Ch.${ch.id} ${ch.title}</button>`;
        }).join('') +
        `</div>`;
      const flBtn = els.chapterSelect.querySelector('#switchFloorBtn');
      if (flBtn) {
        flBtn.addEventListener('click', async () => {
          Sound.unlockTerminal();
          await closeTopLayer(els.directoryDialog);
          buildNewSector(state.baseSeed, (state.floor || 1) === 1 ? 2 : 1);
          pushFeed(state.floor === 2 ? 'Floor 2: Dossier & LinkedIn Wing' : 'Floor 1: Projects Wing', '#f5a623');
          if (state.started && !state.down) requestLockSafe();
        });
      }
      els.chapterSelect.querySelectorAll('[data-ch-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = Number(btn.getAttribute('data-ch-id'));
          const ch = CHAPTERS.find((c) => c.id === id);
          if (!ch) return;
          state.story.chapter = id;
          saveStoryState();
          const zone = state.world && state.world.zoneLandmarks ? state.world.zoneLandmarks.find((z) => z.id === ch.zoneId) : null;
          if (zone) {
            state.player.x = zone.x;
            state.player.z = zone.z;
            state.activeZoneId = zone.id;
          }
          showSubtitleQueue(ch.lines, false);
          pushFeed(`Loaded Ch.${ch.id}: ${ch.title}`, '#f5a623');
          Sound.tap();
          await closeTopLayer(els.directoryDialog);
          if (state.started && !state.down) requestLockSafe();
        });
      });
    }

    // Zone Checkpoints & Fast Travel landmarks bar
    if (els.zoneFastTravel && state.world && state.world.zoneLandmarks) {
      els.zoneFastTravel.innerHTML =
        `<p class="tac-label">CAMPUS ZONES · INTEL ${state.intelCount}/${state.world.intelPads.length}</p>` +
        `<div class="dir-chip-row">` +
        state.world.zoneLandmarks.map((z, idx) => {
          const seen = state.discoveredZones.has(z.id);
          return `<button class="btn btn--small ${seen ? 'btn--ink' : 'btn--locked'}" type="button" data-tp-zone="${idx}" ${seen ? '' : 'disabled'}>${seen ? '▸ ' : '○ '}${z.name}</button>`;
        }).join('') +
        `</div>`;
      els.zoneFastTravel.querySelectorAll('[data-tp-zone]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const z = state.world.zoneLandmarks[Number(btn.getAttribute('data-tp-zone'))];
          if (!z) return;
          state.player.x = z.x;
          state.player.z = z.z;
          state.player.vx = state.player.vz = 0;
          state.activeZoneId = z.id;
          state.minimapDirty = true;
          pushFeed(`Fast-traveled to ${z.name}`, '#6fe7dd');
          Sound.tap();
          await closeTopLayer(els.directoryDialog);
          if (state.started && !state.down) requestLockSafe();
        });
      });
    }
  }

  /* ------------------------------------------------------------------------
     Dynamic Varying Project Waypoint Arrow
     ------------------------------------------------------------------------ */
  function autoSelectNearestProject() {
    if (!state.bld) return;
    const list = getActiveFloorItems();
    const unvisited = list.map((p, idx) => ({ p, idx })).filter((x) => !state.clearedIds.has(x.p.id));
    if (!unvisited.length) return;

    let bestIdx = unvisited[0].idx;
    let bestSteps = Infinity;
    const cur = state.bld.worldToCell(state.player.x, state.player.z);
    for (const item of unvisited) {
      const term = state.bld.terminals.find((t) => t.id === item.p.id);
      if (!term) continue;
      const dist = state.bld.getDistField(term.room.cr, term.room.cc);
      const r = clamp(cur.r, 0, ROWS - 1);
      const c = clamp(cur.c, 0, COLS - 1);
      const steps = dist[r * COLS + c];
      if (steps >= 0 && steps < bestSteps) {
        bestSteps = steps;
        bestIdx = item.idx;
      }
    }
    state.trackedProjectIdx = bestIdx;
  }

  function cycleTargetProject() {
    const list = getActiveFloorItems();
    state.trackedProjectIdx = (state.trackedProjectIdx + 1) % list.length;
    const proj = list[state.trackedProjectIdx];
    Sound.tap();
    pushFeed(`Tracking ${proj.name}`, proj.accent);
    updateWaypointArrow();
  }

  function syncGridHud() {
    if (!els.gridPill || !els.gridLabel) return;
    if (!state.gridPower) {
      if (state.fusesHeld > 0) {
        els.gridPill.setAttribute('data-state', 'fuse');
        els.gridLabel.textContent = 'FIX BREAKER';
      } else {
        els.gridPill.setAttribute('data-state', 'offline');
        els.gridLabel.textContent = '0/1 FUSE';
      }
    } else if (state.gridPhase === 'flicker') {
      els.gridPill.setAttribute('data-state', 'flicker');
      els.gridLabel.textContent = 'SURGE WARN';
    } else if (state.radarPingT > 0) {
      els.gridPill.setAttribute('data-state', 'fuse');
      els.gridLabel.textContent = `SCAN ${Math.ceil(state.radarPingT)}s`;
    } else {
      els.gridPill.setAttribute('data-state', 'online');
      els.gridLabel.textContent = state.fusesHeld > 0 ? `GRID ON · ${state.fusesHeld}F` : 'GRID ON';
    }
  }

  function refreshWorldDisplays() {
    if (!state.world || !state.world.refreshDisplays) return;
    const alive = state.world.enemies.filter((e) => e.alive).length;
    state.world.refreshDisplays({
      gridOn: state.gridPower,
      scanActive: state.radarPingT > 0,
      hostiles: alive,
      fuses: state.fusesHeld
    });
  }

  function triggerBlackout() {
    if (!state.gridPower || !state.world) return;
    state.gridPower = false;
    state.gridPhase = 'offline';
    state.gridLightLevel = 0.0;
    state.blackoutTriggered = true;
    const mainSw = (state.world.switchboards || []).find((s) => s.isMain) || (state.world.switchboards || [])[0];
    if (mainSw) mainSw.setTripped(true);
    if (state.world.setGridPower) state.world.setGridPower(false, 0.0);
    if (hemiLight) hemiLight.intensity = 0.014;
    if (ambLight) ambLight.intensity = 0.004;
    if (dirLight) dirLight.intensity = 0.035;
    if (scene && 'environmentIntensity' in scene) scene.environmentIntensity = 0.14;
    if (!state.player.flashlight) {
      state.player.flashlight = true;
      updateHudStats();
    }
    state.shakeTrauma = Math.max(state.shakeTrauma || 0, 0.24);
    Sound.powerOutage();
    Sound.setTension(0.72);
    syncPooledLights(true);
    refreshWorldDisplays();
    syncGridHud();
    updateWaypointArrow();
    drawMinimap(true);
    pushFeed('POWER OFFLINE — Grab a 60A Fuse & repair the Tripped Switchboard!', '#ef4444');
    showSubtitleQueue([{ speaker: 'DISPATCH', text: 'Breaker tripped! Grab a spare 60A fuse and reset the switchboard.' }], false);
  }

  function collectFuse(fuse) {
    if (!fuse || fuse.collected) return;
    fuse.collected = true;
    fuse.group.visible = false;
    state.fusesHeld += 1;
    Sound.fusePickup();
    syncGridHud();
    refreshWorldDisplays();
    updateWaypointArrow();
    drawMinimap(true);
    pushFeed(
      !state.gridPower
        ? '60A Fuse acquired — head to the Tripped Switchboard!'
        : `Spare 60A Fuse collected (${state.fusesHeld})`,
      '#38bdf8'
    );
  }

  function interactSwitchboard(sw) {
    if (!sw) return;
    if (sw.tripped) {
      if (state.fusesHeld <= 0) {
        Sound.hitmarker(false);
        pushFeed('Switchboard burned out — find a glowing 60A Fuse first!', '#f59e0b');
        updateWaypointArrow();
        return;
      }
      state.fusesHeld -= 1;
      sw.setTripped(false);
      state.gridPower = true;
      state.gridPhase = 'online';
      state.gridLightLevel = 1.0;
      state.radarPingT = Math.max(state.radarPingT, 10.0);
      state.player.armor = Math.min(state.player.maxArmor, state.player.armor + 15);
      if (state.world && state.world.setGridPower) state.world.setGridPower(true, 1.0);
      if (hemiLight) hemiLight.intensity = 0.24;
      if (ambLight) ambLight.intensity = 0.045;
      if (dirLight) dirLight.intensity = 0.62;
      if (scene && 'environmentIntensity' in scene) scene.environmentIntensity = 0.78;
      if (emergencyLight) emergencyLight.intensity = 0;
      Sound.powerRestore();
      syncPooledLights(true);
      refreshWorldDisplays();
      updateHudStats();
      syncGridHud();
      updateWaypointArrow();
      drawMinimap(true);
      pushFeed('Grid Power Restored! Terminals online (+15 Armor + 10s Radar)', '#34d399');
      return;
    }
    if (sw.surgeCooldown > 0) {
      Sound.tap();
      pushFeed(`${sw.label} recharging (${Math.ceil(sw.surgeCooldown)}s)`, '#94a3b8');
      return;
    }
    // Interactive utility surge on healthy switchboards: discharges EM arc & runs sensor ping
    sw.surgeCooldown = 14.0;
    Sound.switchFlip();
    Sound.electricZap();
    state.radarPingT = Math.max(state.radarPingT, 10.0);
    let shocked = 0;
    if (state.world && state.world.enemies) {
      for (const en of state.world.enemies) {
        if (!en.alive) continue;
        if (Math.hypot(en.x - state.player.x, en.z - state.player.z) < 10.5) {
          en.hurtFlash = 0.55;
          en.aimCharge = 0;
          en.cooldown = 1.5;
          shocked++;
        }
      }
    }
    syncGridHud();
    refreshWorldDisplays();
    drawMinimap(true);
    pushFeed(
      shocked > 0
        ? `${sw.label}: EM surge staggered ${shocked} hostile(s) + 10s scan`
        : `${sw.label}: Circuit diagnostic complete — 10s radar sweep`,
      '#38bdf8'
    );
  }

  function interactDisplay(dp) {
    if (!dp) return;
    if (!state.gridPower && !dp.ups) {
      Sound.hitmarker(false);
      pushFeed('Display offline — restore building power or use Lobby UPS Desk!', '#f59e0b');
      return;
    }
    Sound.unlockTerminal();
    state.radarPingT = 15.0;
    refreshWorldDisplays();
    syncGridHud();
    drawMinimap(true);
    const alive = state.world ? state.world.enemies.filter((e) => e.alive).length : 0;
    pushFeed(
      !state.gridPower
        ? `UPS Telemetry: 60A Fuse & Switchboard pinged on Radar`
        : `Tactical Display: ${alive} hostile(s) & utility grid synced to Radar (15s)`,
      '#38bdf8'
    );
  }

  function scrollCompanionDisplay(sd, delta = 1) {
    if (!sd) return;
    if (!state.gridPower) {
      Sound.hitmarker(false);
      pushFeed('Side display offline — restore Main Switchboard first!', '#f59e0b');
      return;
    }
    sd.setPage(sd.page + delta, state.gridPower);
    Sound.switchFlip();
    const names = ['Build Architecture', 'About the Builder', 'Skills & Stack', 'Links & Connect'];
    pushFeed(`${sd.project.name} Display (${sd.page + 1}/4): ${names[sd.page]}`, sd.project.accent || '#6fe7dd');
    checkTerminalProximity();
  }

  function openSideDisplayReader(sd) {
    if (!sd) return;
    if (!state.gridPower) {
      Sound.hitmarker(false);
      pushFeed('Side display offline — grab a 60A Fuse & reset Switchboard!', '#ef4444');
      updateWaypointArrow();
      return;
    }
    const p = sd.project;
    state._activeSideDisplay = sd;
    Sound.unlockTerminal();
    if (els.infoReaderBar) els.infoReaderBar.style.setProperty('--case-accent', p.accent || '#6fe7dd');
    if (els.infoReaderDialog) els.infoReaderDialog.style.setProperty('--case-accent', p.accent || '#6fe7dd');
    if (els.infoReaderBadge) els.infoReaderBadge.textContent = `${p.name.toUpperCase()} // SIDE DISPLAY`;
    if (els.infoReaderBody) {
      els.infoReaderBody.innerHTML = `
        <section class="reader-section" data-sec="0">
          <p class="reader-section__kicker">01 / 04 · Project Deep-Dive</p>
          <h3 id="infoReaderTitle">${p.name} — ${p.sub || p.status}</h3>
          <p><strong>${p.tagline}</strong></p>
          <p>${p.desc}</p>
          <ul class="dossier__list">${(p.features || []).map((f) => `<li>${f}</li>`).join('')}</ul>
          <div class="tag-row">${(p.stack || []).map((s) => `<span class="tag">${s}</span>`).join('')}</div>
        </section>
        <section class="reader-section" data-sec="1">
          <p class="reader-section__kicker">02 / 04 · About the Builder</p>
          <h3>Systems &amp; Full-Stack Builder</h3>
          <p>Based in India (IST), I build high-craft developer software spanning low-level Rust encrypted networking, interactive Python terminal interfaces, SwiftUI iOS clients, AI-powered study tools, and self-hosted Debian Linux home-lab infrastructure.</p>
          <p>Outside software engineering, I shoot night/street photography and experiment with procedural 3D shaders and real-time audio synthesis—turning this portfolio itself into a playable stealth tactical experience.</p>
        </section>
        <section class="reader-section" data-sec="2">
          <p class="reader-section__kicker">03 / 04 · Core Skills &amp; Architecture</p>
          <h3>Technical Capabilities</h3>
          <ul class="dossier__list">
            <li><strong>Languages:</strong> Rust, Python, TypeScript, JavaScript, Swift, C, GLSL</li>
            <li><strong>Systems &amp; Crypto:</strong> Tokio async I/O, X25519 / XChaCha20-Poly1305 / Ed25519, UDP/BLE transports, Debian self-hosting</li>
            <li><strong>Frontend &amp; Graphics:</strong> Three.js, WebGL shaders, React 19, Textual/Rich TUIs, Web Audio DSP</li>
            <li><strong>AI &amp; Backend:</strong> FastAPI, Supabase, Gemini synthesis workflows, REST &amp; realtime collaboration</li>
          </ul>
        </section>
        <section class="reader-section" data-sec="3">
          <p class="reader-section__kicker">04 / 04 · Direct Links &amp; Channels</p>
          <h3>Explore &amp; Connect</h3>
          <div class="dossier__actions">
            ${(p.links || []).map((lk) => `
              <a class="btn ${lk.primary ? 'btn--primary' : 'btn--ink'}" href="${lk.href}" target="_blank" rel="noopener noreferrer">${lk.label}</a>
            `).join('')}
            <a class="btn btn--ink" href="https://www.linkedin.com/in/aditya-giri-794608360/" target="_blank" rel="noopener noreferrer">LinkedIn Profile</a>
            <a class="btn btn--ink" href="https://github.com/Aditya-Giri-4356" target="_blank" rel="noopener noreferrer">GitHub</a>
            <a class="btn btn--ink" href="https://aditya-giri-4356.github.io/Photography_portfoilo/" target="_blank" rel="noopener noreferrer">Photography</a>
          </div>
        </section>
      `;
    }
    const tabs = els.infoReaderTabs ? Array.from(els.infoReaderTabs.querySelectorAll('[data-reader-sec]')) : [];
    const setActiveTab = (idx) => {
      tabs.forEach((b, i) => b.classList.toggle('is-active', i === idx));
    };
    const jumpToSection = (idx) => {
      setActiveTab(idx);
      const sec = els.infoReaderBody ? els.infoReaderBody.querySelector(`[data-sec="${idx}"]`) : null;
      if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (state._activeSideDisplay) state._activeSideDisplay.setPage(idx, state.gridPower);
    };
    tabs.forEach((btn) => {
      btn.onclick = () => { Sound.tap(); jumpToSection(Number(btn.getAttribute('data-reader-sec'))); };
    });
    if (els.infoReaderBody) {
      els.infoReaderBody.onscroll = () => {
        const secs = Array.from(els.infoReaderBody.querySelectorAll('[data-sec]'));
        const top = els.infoReaderBody.scrollTop + 40;
        let cur = 0;
        secs.forEach((s, i) => { if (s.offsetTop <= top) cur = i; });
        setActiveTab(cur);
      };
    }
    openModal(els.infoReaderDialog);
    setTimeout(() => jumpToSection(sd.page || 0), 40);
  }

  function updateWaypointArrow() {
    if (!state.bld) return;
    const p = state.player;

    // Priority override during Building Blackout: point straight to 60A Fuse or Tripped Switchboard!
    if (!state.gridPower && state.world) {
      let target = null;
      let wpLabel = '';
      let wpStatus = '';
      let wpColor = '#f5a623';
      let wpIcon = 'i-wave';

      if (state.fusesHeld <= 0) {
        let bestD = Infinity;
        for (const f of state.world.fuses || []) {
          if (f.collected) continue;
          const d = Math.hypot(f.x - p.x, f.z - p.z);
          if (d < bestD) { bestD = d; target = f; }
        }
        wpLabel = '60A FUSE';
        wpStatus = 'Power out · Grab spare fuse';
        wpColor = '#f59e0b';
      } else {
        target = (state.world.switchboards || []).find((s) => s.tripped) || (state.world.switchboards || [])[0];
        wpLabel = 'SWITCHBOARD';
        wpStatus = 'Fuse ready · Reset main breaker';
        wpColor = '#38bdf8';
      }

      if (target) {
        const cell = state.bld.worldToCell(target.x, target.z);
        const guide = state.bld.getNextWaypoint(p.x, p.z, cell.r, cell.c);
        const directDist = Math.hypot(target.x - p.x, target.z - p.z);
        const pathMeters = Math.max(Math.round(directDist), Math.round(guide.steps * CELL));
        const aimPt = guide.steps <= 1 ? { x: target.x, z: target.z } : guide.wp;
        const dx = aimPt.x - p.x;
        const dz = aimPt.z - p.z;
        const sinY = Math.sin(p.yaw);
        const cosY = Math.cos(p.yaw);
        const deg = (Math.atan2(dx * cosY + dz * -sinY, dx * -sinY + dz * -cosY) * 180) / Math.PI;
        els.waypoint.style.setProperty('--wp-color', wpColor);
        els.waypointArrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
        els.waypointIcon.setAttribute('href', `#${wpIcon}`);
        els.waypointName.textContent = wpLabel;
        els.waypointDist.textContent = `${pathMeters}m`;
        els.waypointStatus.textContent = wpStatus;
        els.waypoint.setAttribute('data-near', String(directDist < 6));
        return;
      }
    }

    const list = getActiveFloorItems();
    const proj = list[state.trackedProjectIdx % list.length] || list[0];
    const term = state.bld.terminals.find((t) => t.id === proj.id);
    if (!term) return;

    const guide = state.bld.getNextWaypoint(p.x, p.z, term.room.cr, term.room.cc);
    const directDist = Math.hypot(term.x - p.x, term.z - p.z);
    const pathMeters = Math.max(Math.round(directDist), Math.round(guide.steps * CELL));

    const targetPos = guide.steps <= 1 ? { x: term.x, z: term.z } : guide.wp;
    const dx = targetPos.x - p.x;
    const dz = targetPos.z - p.z;

    // Camera forward = (-sin(yaw), -cos(yaw)); right = (cos(yaw), -sin(yaw))
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    const fwdDot = dx * -sinY + dz * -cosY;
    const rightDot = dx * cosY + dz * -sinY;
    const deg = (Math.atan2(rightDot, fwdDot) * 180) / Math.PI;

    els.waypoint.style.setProperty('--wp-color', proj.accent);
    els.waypointArrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    els.waypointIcon.setAttribute('href', `#${proj.icon}`);
    els.waypointName.textContent = proj.name;
    els.waypointDist.textContent = `${pathMeters}m`;

    const cleared = state.clearedIds.has(proj.id);
    if (directDist < 4.5) {
      els.waypointStatus.textContent = cleared ? 'Room breached · press Q' : 'Inside dark room · inspect terminal';
      els.waypoint.setAttribute('data-near', 'true');
    } else {
      els.waypointStatus.textContent = cleared ? 'Breached · press Q for next' : 'Dark room ahead';
      els.waypoint.setAttribute('data-near', String(pathMeters <= 10));
    }
  }

  /* ------------------------------------------------------------------------
     Collision & Analytic Raycasting (Walls, Props, Terminals, Enemies)
     ------------------------------------------------------------------------ */
  function isSolidCell(r, c) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return true;
    return state.bld.grid[r][c] === state.bld.WALL;
  }

  function collidesCircle(x, z, radius, isEnemy = false) {
    const minC = Math.floor((x - radius) / CELL + (COLS - 1) / 2 + 0.5);
    const maxC = Math.floor((x + radius) / CELL + (COLS - 1) / 2 + 0.5);
    const minR = Math.floor((z - radius) / CELL + (ROWS - 1) / 2 + 0.5);
    const maxR = Math.floor((z + radius) / CELL + (ROWS - 1) / 2 + 0.5);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (!isSolidCell(r, c)) continue;
        const center = state.bld.cellToWorld(r, c);
        const half = CELL * 0.5;
        const cx = clamp(x, center.x - half, center.x + half);
        const cz = clamp(z, center.z - half, center.z + half);
        if ((x - cx) ** 2 + (z - cz) ** 2 < radius * radius) return true;
      }
    }

    for (const pr of state.bld.props) {
      const hw = pr.w * 0.5;
      const hd = pr.d * 0.5;
      const cx = clamp(x, pr.x - hw, pr.x + hw);
      const cz = clamp(z, pr.z - hd, pr.z + hd);
      if ((x - cx) ** 2 + (z - cz) ** 2 < radius * radius) return true;
    }

    for (const tm of state.bld.terminals) {
      const pad = isEnemy ? 0.85 : 0.65;
      const padZ = isEnemy ? 0.72 : 0.52;
      const cx = clamp(x, tm.x - pad, tm.x + pad);
      const cz = clamp(z, tm.z - padZ, tm.z + padZ);
      if ((x - cx) ** 2 + (z - cz) ** 2 < radius * radius) return true;
    }

    // Closed physical doors block passage completely; fast squared-distance reject before AABB check
    if (state.world && state.world.doors) {
      for (const dr of state.world.doors) {
        if (dr.open || dr.slide > 0.72) continue;
        const ddx = x - dr.x, ddz = z - dr.z;
        if (ddx * ddx + ddz * ddz > 7.5) continue;
        const thickness = isEnemy ? 0.58 : 0.24;
        const hw = dr.axis === 'x' ? 1.82 : thickness;
        const hd = dr.axis === 'x' ? thickness : 1.82;
        const cx = clamp(x, dr.x - hw, dr.x + hw);
        const cz = clamp(z, dr.z - hd, dr.z + hd);
        if ((x - cx) ** 2 + (z - cz) ** 2 < radius * radius) return true;
      }
    }
    return false;
  }

  function moveWithSlide(entity, dx, dz, radius, isEnemy = false) {
    if (!collidesCircle(entity.x + dx, entity.z, radius, isEnemy)) entity.x += dx;
    if (!collidesCircle(entity.x, entity.z + dz, radius, isEnemy)) entity.z += dz;
  }

  function rayVsAABB(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
    let tmin = 0;
    let tmax = maxDist;

    const axes = [
      [ox, dx, minX, maxX],
      [oy, dy, minY, maxY],
      [oz, dz, minZ, maxZ]
    ];
    for (let i = 0; i < 3; i++) {
      const [o, d, b0, b1] = axes[i];
      if (Math.abs(d) < 1e-6) {
        if (o < b0 || o > b1) return null;
      } else {
        let t1 = (b0 - o) / d;
        let t2 = (b1 - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
    }
    return tmin > 0 ? tmin : null;
  }

  function rayVsSphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, maxDist) {
    const fx = ox - cx;
    const fy = oy - cy;
    const fz = oz - cz;
    const b = 2 * (fx * dx + fy * dy + fz * dz);
    const c = fx * fx + fy * fy + fz * fz - r * r;
    const disc = b * b - 4 * c;
    if (disc < 0) return null;
    const t = (-b - Math.sqrt(disc)) * 0.5;
    return t > 0 && t <= maxDist ? t : null;
  }

  function raycastEnvironment(ox, oy, oz, dx, dy, dz, maxDist = 28) {
    let bestT = maxDist;
    // Step along vertical floor/ceil bounds first
    if (dy > 0.0001) {
      const tCeil = (WALL_H - oy) / dy;
      if (tCeil > 0 && tCeil < bestT) bestT = tCeil;
    } else if (dy < -0.0001) {
      const tFloor = -oy / dy;
      if (tFloor > 0 && tFloor < bestT) bestT = tFloor;
    }

    // Solid concrete wall blocks along the ray bounding segment
    const endX = ox + dx * bestT;
    const endZ = oz + dz * bestT;
    const minC = Math.floor(Math.min(ox, endX) / CELL + (COLS - 1) / 2) - 1;
    const maxC = Math.ceil(Math.max(ox, endX) / CELL + (COLS - 1) / 2) + 1;
    const minR = Math.floor(Math.min(oz, endZ) / CELL + (ROWS - 1) / 2) - 1;
    const maxR = Math.ceil(Math.max(oz, endZ) / CELL + (ROWS - 1) / 2) + 1;

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (!isSolidCell(r, c)) continue;
        const p = state.bld.cellToWorld(r, c);
        const h = CELL * 0.5;
        const t = rayVsAABB(ox, oy, oz, dx, dy, dz, p.x - h, 0, p.z - h, p.x + h, WALL_H, p.z + h, bestT);
        if (t !== null && t < bestT) bestT = t;
      }
    }

    // Crates, racks & pillars
    for (const pr of state.bld.props) {
      const t = rayVsAABB(
        ox, oy, oz, dx, dy, dz,
        pr.x - pr.w * 0.5, 0, pr.z - pr.d * 0.5,
        pr.x + pr.w * 0.5, pr.h, pr.z + pr.d * 0.5,
        bestT
      );
      if (t !== null && t < bestT) bestT = t;
    }

        // Closed steel blast doors (stop bullets, enemy LOS & lasers dead!) with fast segment-distance check
    if (state.world && state.world.doors) {
      for (const dr of state.world.doors) {
        if (dr.open || dr.slide > 0.72) continue;
        const rdx = ox - dr.x, rdz = oz - dr.z;
        if (rdx * rdx + rdz * rdz > (bestT + 2.5) * (bestT + 2.5)) continue;
        const hw = dr.axis === 'x' ? 1.82 : 0.22;
        const hd = dr.axis === 'x' ? 0.22 : 1.82;
        const t = rayVsAABB(ox, oy, oz, dx, dy, dz, dr.x - hw, 0, dr.z - hd, dr.x + hw, WALL_H, dr.z + hd, bestT);
        if (t !== null && t < bestT) bestT = t;
      }
    }

    // Project / Dossier terminal kiosks & boards (solid cover — bullets and sightlines cannot pass through!)
    if (state.bld && state.bld.terminals) {
      for (const tm of state.bld.terminals) {
        const t = rayVsAABB(ox, oy, oz, dx, dy, dz, tm.x - 0.68, 0.0, tm.z - 0.56, tm.x + 0.68, 2.05, tm.z + 0.56, bestT);
        if (t !== null && t < bestT) bestT = t;
      }
    }

    return bestT;
  }

  function hasLOS(x1, z1, x2, z2) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return true;
    const hitT = raycastEnvironment(x1, 1.35, z1, dx / dist, 0, dz / dist, dist);
    return hitT >= dist - 0.15;
  }

  /* ------------------------------------------------------------------------
     Combat: Player Shooting, Tracers, Sparks & Enemy Fire (Shared FX Assets)
     ------------------------------------------------------------------------ */
  function initSharedFx() {
    if (sharedFx || !T) return;
    const tracerGeo = new T.CylinderGeometry(0.013, 0.013, 1, 5);
    tracerGeo.translate(0, 0.5, 0);
    tracerGeo.rotateX(Math.PI / 2);
    // Replace flat orange projectile sphere with sleek velocity-aligned glowing tracer bolt
    const shotGeo = new T.CylinderGeometry(0.016, 0.008, 0.68, 6);
    shotGeo.rotateX(Math.PI / 2);
    sharedFx = {
      tracerGeo,
      sparkGeo: new T.BoxGeometry(0.05, 0.05, 0.05),
      shellGeo: new T.CylinderGeometry(0.007, 0.007, 0.036, 6),
      shellMat: new T.MeshStandardMaterial({ color: 0xc8a448, metalness: 0.85, roughness: 0.28 }),
      sparkAmber: new T.MeshBasicMaterial({ color: 0xffc66d }),
      sparkRed: new T.MeshBasicMaterial({ color: 0xff5a36 }),
      sparkMint: new T.MeshBasicMaterial({ color: 0x6fe7dd }),
      shotGeo,
      shotMat: new T.MeshBasicMaterial({ color: 0xffa450, transparent: true, opacity: 0.92, blending: T.AdditiveBlending }),
      dustMat: new T.MeshBasicMaterial({ color: 0x9aa0a8, transparent: true, opacity: 0.34, depthWrite: false }),
      dustGeo: new T.PlaneGeometry(0.32, 0.32),
      decalGeo: new T.CircleGeometry(0.055, 7),
      decalMat: new T.MeshBasicMaterial({ color: 0x101318, transparent: true, opacity: 0.72, depthWrite: false }),
      bloodWallGeo: new T.PlaneGeometry(0.76, 0.76),
      bloodPoolGeo: new T.PlaneGeometry(1.05, 1.05),
      bloodDropGeo: new T.BoxGeometry(0.044, 0.044, 0.044),
      footGeo: new T.PlaneGeometry(0.16, 0.28),
      footMat: new T.MeshBasicMaterial({ color: 0x0a0e14, transparent: true, opacity: 0.36, depthWrite: false }),
      splashGeo: new T.RingGeometry(0.04, 0.065, 16)
    };
    // Procedural organic green toxic blood splatter texture (zero extra files)
    const bcv = document.createElement('canvas');
    bcv.width = bcv.height = 128;
    const bg = bcv.getContext('2d');
    const rg = bg.createRadialGradient(64, 64, 4, 64, 64, 52);
    rg.addColorStop(0, 'rgba(34, 240, 74, 0.96)');
    rg.addColorStop(0.38, 'rgba(18, 175, 48, 0.90)');
    rg.addColorStop(0.72, 'rgba(10, 95, 28, 0.65)');
    rg.addColorStop(1, 'rgba(6, 52, 16, 0)');
    bg.fillStyle = rg;
    bg.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = 24 + (i % 3 === 0 ? 18 : 6) + Math.sin(i * 2.7) * 9;
      const x = 64 + Math.cos(a) * r;
      const y = 64 + Math.sin(a) * r;
      if (i === 0) bg.moveTo(x, y);
      else bg.lineTo(x, y);
    }
    bg.closePath();
    bg.fill();
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 16 + Math.random() * 38;
      const sr = 2 + Math.random() * 6.5;
      bg.fillStyle = i % 2 ? 'rgba(32, 224, 68, 0.88)' : 'rgba(12, 128, 36, 0.85)';
      bg.beginPath();
      bg.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, sr, 0, Math.PI * 2);
      bg.fill();
    }
    const bloodTex = new T.CanvasTexture(bcv);
    bloodTex.colorSpace = T.SRGBColorSpace;
    sharedFx.bloodTex = bloodTex;
    sharedFx.bloodDecalMat = (World.createBloodWallShaderMaterial && worldUniforms)
      ? World.createBloodWallShaderMaterial(bloodTex, worldUniforms)
      : new T.MeshBasicMaterial({
          map: bloodTex,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          side: T.DoubleSide
        });
    sharedFx.bloodDropMat = new T.MeshStandardMaterial({
      color: 0x22d946,
      roughness: 0.06,
      metalness: 0.05
    });
    sharedFx.bloodPoolGeo.rotateX(-Math.PI / 2);
    sharedFx.footGeo.rotateX(-Math.PI / 2);
    sharedFx.splashGeo.rotateX(-Math.PI / 2);
  }

  function registerShaderBloodSpot(x, z, radius) {
    if (!worldUniforms || !worldUniforms.uBloodSpots) return;
    const spots = worldUniforms.uBloodSpots.value;
    const idx = state._bloodSpotCursor = ((state._bloodSpotCursor ?? -1) + 1) % spots.length;
    spots[idx].set(x, z, radius, worldUniforms.uTime.value);
  }

  function stampGreenBloodMark(x, y, z, nx, ny, nz, scale = 1.0) {
    if (!fxGroup || !sharedFx) return;
    // Floor splatters feed directly into the Ray-Traced Water-Mixing Floor Shader (Beer-Lambert + Fresnel + Shadows)!
    if (ny > 0.72 && y < 0.08) {
      registerShaderBloodSpot(x, z, 0.42 * scale);
      return;
    }
    let dec = state.bloodDecals.length >= 64 ? state.bloodDecals.shift() : null;
    if (!dec) {
      dec = new T.Mesh(sharedFx.bloodWallGeo, sharedFx.bloodDecalMat);
      fxGroup.add(dec);
    }
    dec.position.set(x + nx * 0.025, Math.max(0.06, y + ny * 0.025), z + nz * 0.025);
    dec.lookAt(x + nx * 2, y + ny * 2, z + nz * 2);
    dec.rotateZ(Math.random() * Math.PI * 2);
    dec.scale.setScalar(scale);
    state.bloodDecals.push(dec);
  }

  function spawnGreenBloodHit(hx, hy, hz, dx, dy, dz, enemy, lethal) {
    if (!fxGroup || !sharedFx) return;
    const dropCount = (REDUCED || state.render.particles < 0.7) ? (lethal ? 6 : 3) : (lethal ? 20 : 8);
    for (let i = 0; i < dropCount; i++) {
      if (state.bloodDrops.length > 48) {
        const old = state.bloodDrops.shift();
        if (old) fxGroup.remove(old.mesh);
      }
      const m = new T.Mesh(sharedFx.bloodDropGeo, sharedFx.bloodDropMat);
      m.position.set(hx, hy, hz);
      const s = 0.65 + Math.random() * 0.9;
      m.scale.setScalar(s);
      fxGroup.add(m);
      const spd = (lethal ? 3.2 : 1.8) + Math.random() * 3.8;
      state.bloodDrops.push({
        mesh: m,
        vx: dx * spd + (Math.random() - 0.5) * 3.4,
        vy: Math.random() * (lethal ? 2.6 : 1.5) + 0.5,
        vz: dz * spd + (Math.random() - 0.5) * 3.4,
        life: 0.75 + Math.random() * 0.45,
        splatted: false
      });
    }

    // Cast exit-cone splatter rays onto walls, crates, pillars & doors behind/around enemy
    const sprayRays = lethal ? 4 : 2;
    for (let r = 0; r < sprayRays; r++) {
      const ang = (Math.random() - 0.5) * 0.62;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const rdx = dx * ca - dz * sa;
      const rdz = dx * sa + dz * ca;
      const rdy = dy + (Math.random() - 0.5) * 0.25;
      const nLen = Math.hypot(rdx, rdy, rdz) || 1;
      const ux = rdx / nLen;
      const uy = rdy / nLen;
      const uz = rdz / nLen;
      const hitD = raycastEnvironment(hx, hy, hz, ux, uy, uz, 4.6);
      if (hitD < 4.55) {
        const wx = hx + ux * hitD;
        const wy = hy + uy * hitD;
        const wz = hz + uz * hitD;
        stampGreenBloodMark(wx, wy, wz, -ux, -uy, -uz, (lethal ? 0.72 : 0.42) + Math.random() * 0.58);
      }
    }

    // On lethal kill: register large ray-traced floor blood pool in GLSL shader (mixes into water + Fresnel + depth + shadows!)
    if (lethal && enemy) {
      registerShaderBloodSpot(enemy.x + dx * 0.35, enemy.z + dz * 0.35, 1.08 + Math.random() * 0.35);
      registerShaderBloodSpot(enemy.x + dx * 0.95, enemy.z + dz * 0.95, 0.58 + Math.random() * 0.25);
    }
  }

  function spawnSplashRing(x, z) {
    if (!fxGroup || !sharedFx || state.splashes.length >= 22 || REDUCED) return;
    const mat = new T.MeshBasicMaterial({
      color: 0xc2e2ff,
      transparent: true,
      opacity: 0.62,
      blending: T.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new T.Mesh(sharedFx.splashGeo, mat);
    mesh.position.set(x, 0.025, z);
    fxGroup.add(mesh);
    state.splashes.push({ mesh, mat, age: 0, max: 0.58 });
  }

  function spawnTracer(x1, y1, z1, x2, y2, z2, color = 0xffdca0, life = 0.09) {
    if (!fxGroup || !sharedFx) return;
    const len = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
    if (len < 0.05) return;

    const mat = new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: T.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new T.Mesh(sharedFx.tracerGeo, mat);
    mesh.position.set(x1, y1, z1);
    mesh.lookAt(x2, y2, z2);
    mesh.scale.set(1, 1, len);
    fxGroup.add(mesh);
    state.tracers.push({ mesh, mat, life, max: life });
  }

  function spawnImpactSparks(x, y, z, color = 0xffc66d, count = 6) {
    if (!fxGroup || !sharedFx || state.sparks.length > 24) return;
    const n = (REDUCED || state.render.particles < 0.7) ? 2 : count;
    const mat = color === 0xff4d4d || color === 0xff5a36 ? sharedFx.sparkRed :
      typeof color === 'string' ? sharedFx.sparkMint : sharedFx.sparkAmber;
    for (let i = 0; i < n; i++) {
      const mesh = new T.Mesh(sharedFx.sparkGeo, mat);
      mesh.position.set(x, y, z);
      fxGroup.add(mesh);
      const life = 0.22 + Math.random() * 0.16;
      state.sparks.push({
        mesh,
        vx: (Math.random() - 0.5) * 4.2,
        vy: Math.random() * 2.8 + 0.5,
        vz: (Math.random() - 0.5) * 4.2,
        life,
        max: life
      });
    }
  }

  function alertNearbyGuards(originX, originZ, radius = 22) {
    if (!state.world) return;
    for (const en of state.world.enemies) {
      if (!en.alive) continue;
      const d = Math.hypot(en.x - originX, en.z - originZ);
      if (d <= radius && en.aiState !== 'combat' && en.aiState !== 'aiming') {
        en.aiState = 'search';
        en.searchTarget = { x: originX, z: originZ };
        en.lastKnownTimer = 8;
      }
    }
  }

  function selectWeapon(idx) {
    const p = state.player;
    const n = WEAPONS.length;
    const nextIdx = ((idx % n) + n) % n;
    if (nextIdx === p.weaponIdx) return;
    p.ammoByWeapon[p.weaponIdx] = p.ammo;
    p.weaponIdx = nextIdx;
    p.ammo = p.ammoByWeapon[nextIdx];
    p.reloading = false;
    p.reloadT = 0;
    p.fireCooldown = 0.18;
    p.switchT = 1.0;
    p.muzzleT = 0;
    if (weapon && weapon.setWeapon) {
      weapon.setWeapon(nextIdx);
      updateFlashlight();
    }
    Sound.tap();
    updateHudStats();
  }

  function fireWeapon() {
    const p = state.player;
    const w = WEAPONS[p.weaponIdx] || WEAPONS[0];
    if (!state.started || state.down || anyModalOpen()) return;
    if (p.reloading || p.fireCooldown > 0) return;
    if (p.ammo <= 0) {
      Sound.dryFire();
      startReload();
      return;
    }

    p.ammo -= 1;
    p.ammoByWeapon[p.weaponIdx] = p.ammo;
    state.shotsFired += 1;
    p.fireCooldown = w.fireDelay;
    p.semiFired = true;
    p.recoilKick = w.recoilKick * (p.crouch > 0.5 ? 0.72 : 1.0);
    p.recoilPitch += w.recoilPitch * (p.ads ? 0.65 : 1.0) * (p.crouch > 0.5 ? 0.72 : 1.0);
    p.muzzleT = 0.068;
    state.shakeTrauma = Math.min(1, state.shakeTrauma + (w.sound === 'shotgun' || w.sound === 'sniper' ? 0.65 : 0.24));
    Sound.shoot(w.sound);
    Sound.duck(0.28);
    Sound.reverbTail(w.sound === 'shotgun' || w.sound === 'sniper' ? 0.14 : 0.07);
    // Eject spinning brass shell casing from right side of receiver
    if (fxGroup && sharedFx && state.shells.length < 18 && w.sound !== 'smg') {
      const sh = new T.Mesh(sharedFx.shellGeo, sharedFx.shellMat);
      const eject = tmpVec.set(0.18, -0.06, -0.18).applyEuler(camera.rotation).add(camera.position);
      sh.position.copy(eject);
      fxGroup.add(sh);
      const side = tmpDir.set(1, 0.65, 0.1).applyEuler(camera.rotation).normalize();
      state.shells.push({
        mesh: sh,
        vx: side.x * (1.8 + Math.random() * 0.8),
        vy: side.y * (1.6 + Math.random() * 0.6),
        vz: side.z * (1.8 + Math.random() * 0.8),
        life: 1.0,
        clinked: false
      });
    }
    els.flashVig.classList.add('is-active');
    setTimeout(() => els.flashVig.classList.remove('is-active'), 45);
    updateHudStats();

    const spreadRad = w.spread * (p.ads ? 0.42 : 1.0);
    const ox = camera.position.x;
    const oy = camera.position.y;
    const oz = camera.position.z;
    const baseDir = tmpDir.set(0, 0, -1).applyEuler(camera.rotation).normalize();
    const muzzleWorld = tmpVec.set(p.ads ? 0 : 0.18, -0.1, -0.65).applyEuler(camera.rotation).add(camera.position);

    let anyHit = false;
    let anyCrit = false;
    let triggeredTerm = null;
    const killedThisShot = new Set();

    for (let pel = 0; pel < w.pellets; pel++) {
      let dx = baseDir.x;
      let dy = baseDir.y;
      let dz = baseDir.z;
      if (spreadRad > 0.0005) {
        dx += (Math.random() - 0.5) * 2 * spreadRad;
        dy += (Math.random() - 0.5) * 2 * spreadRad;
        dz += (Math.random() - 0.5) * 2 * spreadRad;
        const nLen = Math.hypot(dx, dy, dz);
        dx /= nLen; dy /= nLen; dz /= nLen;
      }

      // Stop rays at nearest solid wall, prop, closed steel door, OR project board/terminal FIRST!
      const wallT = raycastEnvironment(ox, oy, oz, dx, dy, dz, 36);
      let hitEnemy = null;
      let hitT = wallT;
      let isHead = false;
      if (state.world) {
        for (const en of state.world.enemies) {
          if (!en.alive) continue;
          const headT = rayVsSphere(ox, oy, oz, dx, dy, dz, en.x, 1.66, en.z, 0.25, hitT);
          if (headT !== null && headT < hitT) {
            hitT = headT;
            hitEnemy = en;
            isHead = true;
          }
          const bodyT = rayVsAABB(
            ox, oy, oz, dx, dy, dzSafe(dz),
            en.x - 0.34, 0.1, en.z - 0.34,
            en.x + 0.34, 1.5, en.z + 0.34,
            hitT
          );
          if (bodyT !== null && bodyT < hitT) {
            hitT = bodyT;
            hitEnemy = en;
            isHead = false;
          }
        }
      }

      // Check if player shot directly onto a project terminal board (stopped at wallT, never through cover)
      let hitTerm = null;
      if (!hitEnemy && state.world) {
        for (const tm of state.world.terminals) {
          const t = rayVsAABB(ox, oy, oz, dx, dy, dz, tm.x - 0.72, 0.0, tm.z - 0.62, tm.x + 0.72, 2.08, tm.z + 0.62, wallT + 0.08);
          if (t !== null && t <= wallT + 0.08) {
            hitT = Math.min(hitT, t);
            hitTerm = tm;
          }
        }
      }

      // Closed steel doors are bulletproof — bullets spark & stop dead; press [E] to open/breach
      let hitDoor = null;
      if (!hitEnemy && !hitTerm && state.world && state.world.doors) {
        for (const dr of state.world.doors) {
          if (dr.open || dr.slide > 0.72) continue;
          const hw = dr.axis === 'x' ? 1.82 : 0.26;
          const hd = dr.axis === 'x' ? 0.26 : 1.82;
          const dt = rayVsAABB(ox, oy, oz, dx, dy, dz, dr.x - hw, 0.0, dr.z - hd, dr.x + hw, WALL_H, dr.z + hd, wallT + 0.08);
          if (dt !== null && dt <= wallT + 0.08) {
            hitT = Math.min(hitT, dt);
            hitDoor = dr;
          }
        }
      }

      const hx = ox + dx * hitT;
      const hy = oy + dy * hitT;
      const hz = oz + dz * hitT;
      spawnTracer(muzzleWorld.x, muzzleWorld.y, muzzleWorld.z, hx, hy, hz, w.muzzleColor, w.sound === 'sniper' ? 0.13 : 0.08);

      if (hitDoor) {
        spawnImpactSparks(hx, hy, hz, '#f5a623', 8);
      } else if (hitEnemy) {
        anyHit = true;
        if (isHead) anyCrit = true;
        hitEnemy.hp -= isHead ? w.headDamage : w.damage;
        hitEnemy.hurtFlash = 0.14;
        hitEnemy.aiState = 'combat';
        hitEnemy.searchTarget = { x: p.x, z: p.z };
        const willKill = hitEnemy.hp <= 0 && !killedThisShot.has(hitEnemy);
        if (pel < 3 || isHead || willKill) {
          spawnGreenBloodHit(hx, hy, hz, dx, dy, dz, hitEnemy, willKill);
        }
        if (willKill) {
          killedThisShot.add(hitEnemy);
          hitEnemy.alive = false;
          hitEnemy.laser.visible = false;
          hitEnemy.muzzle.visible = false;
          hitEnemy.visorMat.color.setHex(0x222222);
          if (window.RagdollSystem) {
            const kb = w.sound === 'sniper' ? 22 : w.sound === 'shotgun' ? 18 : w.sound === 'smg' ? 7.5 : 12;
            window.RagdollSystem.spawnFromEnemy(hitEnemy, {
              parentGroup: fxGroup,
              hitPoint: { x: hx, y: hy, z: hz },
              hitDir: { x: dx, y: dy, z: dz },
              isHead,
              knockback: kb,
              onGroundImpact: (gx, gz) => registerShaderBloodSpot(gx, gz, 0.92 + Math.random() * 0.25)
            });
          }
          p.hp = Math.min(p.maxHp, p.hp + 8);
          pushFeed(isHead ? 'Hostile neutralized (Headshot)' : 'Hostile neutralized', '#f5a623');
        }
      } else if (hitTerm && !triggeredTerm) {
        triggeredTerm = hitTerm;
        spawnImpactSparks(hx, hy, hz, hitTerm.project.accent, 8);
      } else if (hitT < 35.5 && pel < 4) {
        spawnImpactSparks(hx, hy, hz, w.muzzleColor, 4);
        // Pooled bullet-hole decal flush on impact point facing camera/wall
        if (fxGroup && sharedFx && pel === 0) {
          let dec = state.decals.length >= 32 ? state.decals.shift() : null;
          if (!dec) {
            dec = new T.Mesh(sharedFx.decalGeo, sharedFx.decalMat);
            fxGroup.add(dec);
          }
          dec.position.set(hx - dx * 0.03, hy - dy * 0.03, hz - dz * 0.03);
          dec.lookAt(hx - dx * 2, hy - dy * 2, hz - dz * 2);
          state.decals.push(dec);
        }
        if (fxGroup && sharedFx && state.dustPuffs.length < 18 && !REDUCED) {
          const dm = sharedFx.dustMat.clone();
          const puff = new T.Mesh(sharedFx.dustGeo, dm);
          puff.position.set(hx, hy, hz);
          puff.lookAt(camera.position);
          fxGroup.add(puff);
          state.dustPuffs.push({ mesh: puff, mat: dm, age: 0, max: 0.45 });
        }
      }
    }

    if (anyHit) {
      state.shotsHit += 1;
      showHitmarker(anyCrit);
      Sound.hitmarker(anyCrit);
      if (killedThisShot.size > 0) {
        updateHudStats();
        const killVoices = ['kill', 'kill_2', 'kill_3', 'kill_4'];
        const killPick = killVoices[Math.floor(Math.random() * killVoices.length)];
        Sound.voice(killPick, { cooldown: 5.5, vol: 0.82 });
      }
    } else if (triggeredTerm) {
      showHitmarker(false);
      Sound.hitmarker(false);
      openCase(triggeredTerm.id);
    }

    alertNearbyGuards(p.x, p.z, w.sound === 'sniper' || w.sound === 'shotgun' ? 28 : 22);
  }

  function dzSafe(v) {
    return v;
  }

  function startReload() {
    const p = state.player;
    const w = WEAPONS[p.weaponIdx] || WEAPONS[0];
    if (p.reloading || p.ammo >= w.magSize) return;
    p.reloading = true;
    p.reloadT = w.reloadTime;
    Sound.reload();
    if (Math.random() < 0.55) Sound.voice('reloading', { cooldown: 9.0, vol: 0.72 });
    updateHudStats();
  }

  function damagePlayer(amount) {
    const p = state.player;
    if (state.down) return;
    let rem = amount;
    if (p.armor > 0) {
      const absorbed = Math.min(p.armor, rem * 0.6);
      p.armor -= absorbed;
      rem -= absorbed;
    }
    p.hp -= rem;
    p.hurtT = 0.28;
    state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.55);
    Sound.hurt();
    Sound.duck(0.32);
    const PLAYER_DEATH_LINES = [
      { speaker: 'HANDLER', voice: 'player_down_1', text: 'Nomad! Nomad, do you copy?! Vitals flatlined in the dark sector — extracting rig!' },
      { speaker: 'DISPATCH', voice: 'player_down_2', text: 'Mayday, mayday! Lost Nomad’s heartbeat on Channel Four! Respawning suit in lobby!' },
      { speaker: 'OVERWATCH', voice: 'player_down_3', text: 'Operator down! Kestrel’s squad pinned you in crossfire — rebooting telemetry!' },
      { speaker: 'DISPATCH', voice: 'player_down_4', text: 'Critical armor breach! Signal lost inside the wing — stand by for recovery, recruit!' }
    ];
    if (p.hp > 0 && p.hp <= 26 && Math.random() < 0.7) {
      Sound.voice('near_death', { cooldown: 11.0, vol: 0.86 });
    } else if (p.hp < 70 && Math.random() < 0.45) {
      Sound.voice('taking_fire', { cooldown: 8.5, vol: 0.78 });
    }
    els.damageVig.classList.add('is-active');
    setTimeout(() => els.damageVig.classList.remove('is-active'), 200);
    updateHudStats();

    if (p.hp <= 0) {
      p.hp = 0;
      state.down = true;
      state.mouseDown = false;
      if (document.pointerLockElement) document.exitPointerLock();
      const idx = state._deathVoiceIdx = ((state._deathVoiceIdx ?? -1) + 1) % PLAYER_DEATH_LINES.length;
      const line = PLAYER_DEATH_LINES[idx];
      showSubtitleQueue([{ speaker: line.speaker, text: line.text, voice: line.voice, durMs: 5200 }], false);
      els.downOverlay.hidden = false;
      updateHudStats();
    }
  }

  /* ------------------------------------------------------------------------
     Enemy AI Update ("People searching for you" & Dark Room Ambushes)
     ------------------------------------------------------------------------ */
  function updateEnemies(dt) {
    if (!state.world || !state.bld || !state.started) return;
    const p = state.player;
    let anySearching = false;
    let anyCombat = false;

    for (const en of state.world.enemies) {
      if (!en.alive) {
        if (!en.ragdollActive && en.deathT < 1) {
          en.deathT = Math.min(1, en.deathT + dt * 4.5);
          en.root.rotation.x = -en.deathT * (Math.PI * 0.48);
          en.root.position.y = -en.deathT * 0.15;
        }
        continue;
      }

      if (en.hurtFlash > 0) {
        en.hurtFlash -= dt;
        const hex = en.hurtFlash > 0 ? 0x662211 : 0x000000;
        if (en.torsoMat.emissive) en.torsoMat.emissive.setHex(hex);
        else if (en.torsoMat.uniforms && en.torsoMat.uniforms.uEmissive) en.torsoMat.uniforms.uEmissive.value.setHex(hex);
      } else {
        if (en.torsoMat.emissive) en.torsoMat.emissive.setHex(0x000000);
        else if (en.torsoMat.uniforms && en.torsoMat.uniforms.uEmissive) en.torsoMat.uniforms.uEmissive.value.setHex(0x000000);
      }

      if (en.muzzleT > 0) {
        en.muzzleT -= dt;
        en.muzzle.visible = en.muzzleT > 0;
      }

      const dx = p.x - en.x;
      const dz = p.z - en.z;
      const distToPlayer = Math.hypot(dx, dz);

      // Performance culling: hide far hostiles & skip bone/animation churn so Floor 2 stays locked at 60 FPS
      en.root.visible = !en.ragdollActive && distToPlayer <= 34;
      if (distToPlayer > 28) continue;
      const pCell = state.bld.worldToCell(p.x, p.z);
      const playerInLobby = pCell.r >= state.bld.lobbyRoom.r0 && pCell.r <= state.bld.lobbyRoom.r1 &&
        pCell.c >= state.bld.lobbyRoom.c0 && pCell.c <= state.bld.lobbyRoom.c1;
      const sightRange = en.aiState === 'waiting' ? 11.5 : 16.5;

      // Throttle expensive LOS + laser wall-clipping raycasts (~12Hz per enemy)
      if (en._losT === undefined) en._losT = Math.random() * 0.08;
      en._losT -= dt;
      if (en._losT <= 0) {
        en._losT = 0.085;
        en._cachedSee = !state.down && state.spawnGrace <= 0 && !playerInLobby &&
          distToPlayer < sightRange && hasLOS(en.x, en.z, p.x, p.z);
        if (distToPlayer < 24) {
          const ldx = Math.sin(en.yaw);
          const ldz = Math.cos(en.yaw);
          en._laserLen = Math.max(0.5, raycastEnvironment(en.x + ldx * 0.5, 1.36, en.z + ldz * 0.5, ldx, 0, ldz, 16));
          en.laser.scale.set(1, 1, en._laserLen);
        }
      }
      const canSee = !!en._cachedSee;

      if (canSee) {
        en.searchTarget = { x: p.x, z: p.z };
        en.lastKnownTimer = 7;
        if (en.aiState === 'waiting' || en.aiState === 'patrol' || en.aiState === 'search') {
          en.aiState = 'aiming';
          en.aimCharge = 0;
          Sound.alert(distToPlayer);
          Sound.voice(Math.random() < 0.45 ? 'enemy_spot' : 'contact', { cooldown: 10.0, vol: 0.76 });
        }
      } else if (en.aiState === 'aiming' || en.aiState === 'combat') {
        en.aiState = 'search';
        en.aimCharge = 0;
      }

      let moveSpeed = 0;
      let targetYaw = en.yaw;

      if (en.aiState === 'waiting') {
        // Ambush guard inside dark room sweeps slowly toward doorway/room center
        targetYaw = en.yaw + Math.sin(performance.now() * 0.001 + en.walkPhase) * 0.012;
        en.aimRig.rotation.x = lerp(en.aimRig.rotation.x, -0.1, dt * 5);
        en.laserMat.opacity = 0.22;
      } else if (en.aiState === 'aiming') {
        anyCombat = true;
        targetYaw = Math.atan2(dx, dz);
        en.aimCharge += dt;
        en.aimRig.rotation.x = lerp(en.aimRig.rotation.x, 0, dt * 10);
        en.laserMat.opacity = 0.45 + en.aimCharge * 0.7;
        if (en.aimCharge >= 0.62) {
          en.aiState = 'combat';
          en.fireCooldown = 0.15;
          en.burstLeft = 3;
        }
      } else if (en.aiState === 'combat') {
        anyCombat = true;
        targetYaw = Math.atan2(dx, dz);
        en.aimRig.rotation.x = 0;
        en.laserMat.opacity = 0.85;

        // Run / close distance aggressively while keeping weapon pointed straight ahead
        if (distToPlayer > 6.5) moveSpeed = 2.75;
        en.fireCooldown -= dt;
        if (en.fireCooldown <= 0 && !state.down) {
          // Fire glowing tracer projectile toward player (dodgeable!)
          const spread = 0.045;
          const dirX = dx / distToPlayer + (Math.random() - 0.5) * spread;
          const dirY = (p.y - 0.15 - 1.38) / distToPlayer + (Math.random() - 0.5) * 0.025;
          const dirZ = dz / distToPlayer + (Math.random() - 0.5) * spread;
          const nLen = Math.hypot(dirX, dirY, dirZ);

          const shotMesh = new T.Mesh(sharedFx.shotGeo, sharedFx.shotMat);
          const sx = en.x + Math.sin(en.yaw) * 0.55;
          const sy = 1.38;
          const sz = en.z + Math.cos(en.yaw) * 0.55;
          shotMesh.position.set(sx, sy, sz);
          fxGroup.add(shotMesh);
          state.enemyShots.push({
            mesh: shotMesh,
            x: sx,
            y: sy,
            z: sz,
            vx: (dirX / nLen) * 23,
            vy: (dirY / nLen) * 23,
            vz: (dirZ / nLen) * 23,
            life: 1.5
          });

          en.muzzleT = 0.07;
          Sound.enemyShoot(distToPlayer);
          en.burstLeft -= 1;
          en.fireCooldown = en.burstLeft > 0 ? 0.18 : 0.85 + Math.random() * 0.35;
          if (en.burstLeft <= 0) en.burstLeft = 3;
        }
      } else if (en.aiState === 'search') {
        anySearching = true;
        en.laserMat.opacity = 0.42;
        en.aimRig.rotation.x = lerp(en.aimRig.rotation.x, 0, dt * 8);
        en.lastKnownTimer -= dt;
        if (!en.searchTarget || en.lastKnownTimer <= 0 || Math.hypot(en.searchTarget.x - en.x, en.searchTarget.z - en.z) < 1.2) {
          en.aiState = 'patrol';
          en.patrolTarget = null;
        } else {
          const tc = state.bld.worldToCell(en.searchTarget.x, en.searchTarget.z);
          const guide = state.bld.getNextWaypoint(en.x, en.z, clamp(tc.r, 0, ROWS - 1), clamp(tc.c, 0, COLS - 1));
          targetYaw = Math.atan2(guide.wp.x - en.x, guide.wp.z - en.z);
          moveSpeed = 3.55;
        }
      } else {
        // Patrol: actively run hallways & rooms with weapon raised and pointed forward
        anySearching = true;
        en.laserMat.opacity = 0.34;
        en.aimRig.rotation.x = lerp(en.aimRig.rotation.x, -0.02, dt * 6);
        if (!en.patrolTarget || Math.hypot(en.patrolTarget.x - en.x, en.patrolTarget.z - en.z) < 1.3) {
          const pts = state.bld.patrolPoints;
          en.patrolTarget = pts[Math.floor(Math.random() * pts.length)];
        }
        const guide = state.bld.getNextWaypoint(en.x, en.z, en.patrolTarget.r, en.patrolTarget.c);
        targetYaw = Math.atan2(guide.wp.x - en.x, guide.wp.z - en.z);
        moveSpeed = 2.65;
      }

      // Smooth turn
      let diff = targetYaw - en.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      en.yaw += diff * Math.min(1, dt * 8);
      en.root.rotation.y = en.yaw;

      if (moveSpeed > 0) {
        const step = moveSpeed * dt;
        const prevX = en.x;
        const prevZ = en.z;
        moveWithSlide(en, Math.sin(en.yaw) * step, Math.cos(en.yaw) * step, 0.42, true);
        en.vx = dt > 1e-4 ? (en.x - prevX) / dt : 0;
        en.vz = dt > 1e-4 ? (en.z - prevZ) / dt : 0;
        en.walkPhase += dt * (moveSpeed * 3.1 + 0.3) * (en.paceBias || 1.0);
        en.strideBlend = lerp(en.strideBlend || 0, 1, Math.min(1, dt * 8));
      } else {
        en.vx = 0;
        en.vz = 0;
        en.strideBlend = lerp(en.strideBlend || 0, 0, Math.min(1, dt * 9));
      }

      // Biomechanical articulated walk cycle (hip swing, double-peaked knee bend, ankle roll, hip drop, torso twist & rifle sway)
      const b = en.strideBlend || 0;
      const idleT = performance.now() * 0.0022 + (en.paceBias || 1) * 4.0;
      const phL = en.walkPhase;
      const phR = en.walkPhase + Math.PI;

      const hipL = (-Math.sin(phL) * 0.56 + 0.06) * b;
      const hipR = (-Math.sin(phR) * 0.56 + 0.06) * b;
      const kneeL = Math.max(0.08, (Math.max(0, Math.cos(phL)) * 0.88 + Math.max(0, -Math.sin(phL)) * 0.24) * b + 0.08);
      const kneeR = Math.max(0.08, (Math.max(0, Math.cos(phR)) * 0.88 + Math.max(0, -Math.sin(phR)) * 0.24) * b + 0.08);
      const footL = (Math.sin(phL) * 0.26 + Math.cos(phL) * 0.14) * b;
      const footR = (Math.sin(phR) * 0.26 + Math.cos(phR) * 0.14) * b;

      en.leftLeg.rotation.x = lerp(en.leftLeg.rotation.x, hipL, Math.min(1, dt * 14));
      en.rightLeg.rotation.x = lerp(en.rightLeg.rotation.x, hipR, Math.min(1, dt * 14));
      if (en.leftKnee) en.leftKnee.rotation.x = lerp(en.leftKnee.rotation.x, kneeL, Math.min(1, dt * 14));
      if (en.rightKnee) en.rightKnee.rotation.x = lerp(en.rightKnee.rotation.x, kneeR, Math.min(1, dt * 14));
      if (en.leftFoot) en.leftFoot.rotation.x = lerp(en.leftFoot.rotation.x, footL, Math.min(1, dt * 14));
      if (en.rightFoot) en.rightFoot.rotation.x = lerp(en.rightFoot.rotation.x, footR, Math.min(1, dt * 14));

      // Grounding hip drop at widest stride + subtle breathing when idle
      const hipDrop = -Math.pow(Math.sin(phL), 2) * 0.065 * b;
      const swayX = -Math.cos(phL) * 0.028 * b;
      const rollZ = Math.cos(phL) * 0.045 * b;
      const legBobY = 0.88 + hipDrop;
      en.leftLeg.position.y = legBobY;
      en.rightLeg.position.y = legBobY;
      if (en.pelvis) {
        en.pelvis.position.set(swayX, legBobY, 0);
        en.pelvis.rotation.z = rollZ;
        en.pelvis.rotation.y = -Math.sin(phL) * 0.08 * b;
      }

      // Upper torso lean, shoulder counter-twist & breathing
      const inCombat = en.aiState === 'aiming' || en.aiState === 'combat';
      const leanX = inCombat ? 0.08 : (moveSpeed > 2.2 ? 0.14 : b * 0.07 + 0.02);
      const twistY = (inCombat ? 0.03 : 0.13) * Math.sin(phL) * b;
      const breathe = Math.sin(idleT) * 0.012 * (1 - b * 0.5);
      en.upper.position.set(swayX * 0.85, 0.90 + hipDrop + Math.abs(Math.cos(phL)) * 0.03 * b + breathe, 0);
      en.upper.rotation.set(
        lerp(en.upper.rotation.x, leanX, Math.min(1, dt * 9)),
        lerp(en.upper.rotation.y, twistY, Math.min(1, dt * 10)),
        lerp(en.upper.rotation.z, -rollZ * 0.65, Math.min(1, dt * 10))
      );

      // Head stabilization + subtle corridor scanning when searching/patrolling
      if (en.head) {
        const scan = inCombat ? 0 : Math.sin(idleT * 0.55) * 0.20;
        en.head.rotation.y = lerp(en.head.rotation.y, -twistY * 0.7 + scan, Math.min(1, dt * 6));
      }

      // Rifle carry bob & recoil impulse (kept raised and pointed straight down aim direction)
      const recoil = en.muzzleT > 0 ? 0.06 : 0;
      en.aimRig.position.set(
        0.24 + Math.cos(phL) * 0.014 * b,
        0.48 + Math.sin(phL * 2) * 0.020 * b + breathe * 0.7,
        0.14 - recoil
      );
      en.aimRig.rotation.z = lerp(en.aimRig.rotation.z, Math.sin(phL) * 0.06 * b, Math.min(1, dt * 10));

      // Drive real skeletal THREE.AnimationMixer clip transitions (idle / walk / run / shoot)
      if (en.mixer && en.animActions) {
        const isCombatAim = en.aiState === 'combat' || en.aiState === 'aiming';
        const wantState = isCombatAim
          ? (moveSpeed > 1.2 ? 'run' : 'shoot')
          : moveSpeed > 3.0 ? 'run' : moveSpeed > 0.2 ? 'walk' : 'idle';
        if (wantState !== en.animState && en.animActions[wantState]) {
          const nextAct = en.animActions[wantState];
          if (en.activeAction) en.activeAction.fadeOut(0.18);
          nextAct.reset().fadeIn(0.18).play();
          en.activeAction = nextAct;
          en.animState = wantState;
        }
        if (en.activeAction) {
          en.activeAction.timeScale = wantState === 'walk' ? Math.max(0.75, Math.min(1.4, moveSpeed / 2.2)) : wantState === 'run' ? Math.max(0.85, Math.min(1.35, moveSpeed / 3.8)) : 1.0;
        }
        en.laser.visible = isCombatAim;
        en.mixer.update(dt);
      }

      // Hit reaction / brief suppression stagger on torso + expressive visor/head emotion state
      if (en.visorMat && en.visorMat.color) {
        if (en.hurtFlash > 0) en.visorMat.color.setHex(0xffffff);
        else if (en.aiState === 'combat' || en.aiState === 'aiming') en.visorMat.color.setHex(0xff2626);
        else if (en.aiState === 'search') en.visorMat.color.setHex(0xff842b);
        else en.visorMat.color.setHex(0xe5a93b);
      }
      if (en.hurtFlash > 0) {
        en.upper.rotation.x = lerp(en.upper.rotation.x, -0.26, Math.min(1, dt * 16));
        if (en.head) en.head.rotation.x = lerp(en.head.rotation.x, -0.32, Math.min(1, dt * 18));
      } else if (en.head) {
        const wantHeadX = (en.aiState === 'combat' || en.aiState === 'aiming') ? 0.12 : (en.aiState === 'search' ? 0.06 : 0);
        en.head.rotation.x = lerp(en.head.rotation.x, wantHeadX, Math.min(1, dt * 9));
      }

      en.root.position.set(en.x, 0, en.z);
    }

    // Orient velocity-aligned enemy tracer bolts & spawn tension sound
    Sound.setTension(anyCombat ? 1.0 : anySearching ? 0.42 : 0.08);

    // Update enemy projectiles
    for (let i = state.enemyShots.length - 1; i >= 0; i--) {
      const s = state.enemyShots[i];
      s.life -= dt;
      const nx = s.x + s.vx * dt;
      const ny = s.y + s.vy * dt;
      const nz = s.z + s.vz * dt;
      s.mesh.lookAt(nx + s.vx, ny + s.vy, nz + s.vz);

      // Swept raycast collision against walls, props, closed steel doors & project boards (zero tunneling!)
      const stepDx = nx - s.x;
      const stepDy = ny - s.y;
      const stepDz = nz - s.z;
      const stepLen = Math.hypot(stepDx, stepDy, stepDz);
      const envHitT = stepLen > 0.0001
        ? raycastEnvironment(s.x, s.y, s.z, stepDx / stepLen, stepDy / stepLen, stepDz / stepLen, stepLen)
        : stepLen;
      const cell = state.bld.worldToCell(nx, nz);
      const hitSolid = envHitT < stepLen - 0.001 || isSolidCell(cell.r, cell.c) || ny < 0.05 || ny > WALL_H;
      const distP = Math.hypot(nx - p.x, ny - (p.y - 0.35), nz - p.z);

      if (distP < 0.48 && !state.down && !hitSolid) {
        damagePlayer(14);
        fxGroup.remove(s.mesh);
        state.enemyShots.splice(i, 1);
      } else if (hitSolid || s.life <= 0) {
        if (hitSolid) {
          const hitFrac = stepLen > 0.0001 ? Math.min(1, envHitT / stepLen) : 0;
          spawnImpactSparks(s.x + stepDx * hitFrac, s.y + stepDy * hitFrac, s.z + stepDz * hitFrac, 0xff5a36, 4);
        }
        fxGroup.remove(s.mesh);
        state.enemyShots.splice(i, 1);
      } else {
        s.x = nx;
        s.y = ny;
        s.z = nz;
        s.mesh.position.set(nx, ny, nz);
      }
    }

    if (anyCombat) {
      els.alertBadge.setAttribute('data-state', 'combat');
      els.alertBadge.textContent = 'Under fire';
    } else if (anySearching) {
      els.alertBadge.setAttribute('data-state', 'searching');
      els.alertBadge.textContent = 'Guards searching';
    } else {
      els.alertBadge.setAttribute('data-state', 'clear');
      els.alertBadge.textContent = 'Area clear';
    }
  }

  /* ------------------------------------------------------------------------
     Minimap Radar (Cached offscreen grid + throttled live markers)
     ------------------------------------------------------------------------ */
  function rebuildMinimapCache() {
    if (!minimapCacheCtx || !state.bld) return;
    const ctx = minimapCacheCtx;
    const w = minimapCache.width;
    const h = minimapCache.height;
    const bld = state.bld;
    const cellPx = w / COLS;

    ctx.fillStyle = '#06090f';
    ctx.fillRect(0, 0, w, h);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = bld.grid[r][c];
        if (t === bld.WALL) continue;
        const visited = state.visitedCells.has(`${r},${c}`);
        if (t === bld.LOBBY) ctx.fillStyle = '#334056';
        else if (t === bld.PROJECT_ROOM) ctx.fillStyle = visited ? '#263448' : '#182130';
        else ctx.fillStyle = visited ? '#1e2736' : '#101520';
        ctx.fillRect(c * cellPx, r * cellPx, cellPx + 0.4, cellPx + 0.4);
      }
    }
    state.minimapDirty = false;
  }

  function drawMinimap(force = false) {
    if (!minimapCtx || !state.bld) return;
    const now = performance.now();
    if (!force && !state.minimapDirty && now - lastMinimapDraw < 55) return;
    lastMinimapDraw = now;

    if (state.minimapDirty) rebuildMinimapCache();
    const ctx = minimapCtx;
    const w = els.minimap.width;
    const bld = state.bld;
    const cellPx = w / COLS;

    ctx.drawImage(minimapCache, 0, 0);

    // Project room markers
    const trackedProj = PROJECTS[state.trackedProjectIdx];
    for (const tm of bld.terminals) {
      const mx = (tm.room.cc + 0.5) * cellPx;
      const mz = (tm.room.cr + 0.5) * cellPx;
      const isTracked = tm.id === trackedProj.id;
      ctx.fillStyle = tm.project.accent;
      ctx.beginPath();
      ctx.arc(mx, mz, isTracked ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fill();
      if (isTracked) {
        ctx.strokeStyle = tm.project.accent;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(mx, mz, 5.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Utility overlays on Floor Radar: Fuses & Tripped Switchboard (during blackout / ping), Live Hostiles (during Display Scan)
    if (state.world) {
      if (!state.gridPower || state.radarPingT > 0) {
        for (const f of state.world.fuses || []) {
          if (f.collected) continue;
          const fx = (f.x / CELL + (COLS - 1) / 2 + 0.5) * cellPx;
          const fz = (f.z / CELL + (ROWS - 1) / 2 + 0.5) * cellPx;
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(fx - 2.5, fz - 2.5, 5, 5);
        }
        for (const sw of state.world.switchboards || []) {
          if (!sw.tripped && state.radarPingT <= 0) continue;
          const sx = (sw.x / CELL + (COLS - 1) / 2 + 0.5) * cellPx;
          const sz = (sw.z / CELL + (ROWS - 1) / 2 + 0.5) * cellPx;
          ctx.fillStyle = sw.tripped ? '#ef4444' : '#38bdf8';
          ctx.fillRect(sx - 3, sz - 3, 6, 6);
        }
      }
      if (state.radarPingT > 0) {
        ctx.fillStyle = '#fb7185';
        for (const en of state.world.enemies || []) {
          if (!en.alive) continue;
          const ex = (en.x / CELL + (COLS - 1) / 2 + 0.5) * cellPx;
          const ez = (en.z / CELL + (ROWS - 1) / 2 + 0.5) * cellPx;
          ctx.beginPath();
          ctx.arc(ex, ez, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Player arrow
    const px = (state.player.x / CELL + (COLS - 1) / 2 + 0.5) * cellPx;
    const pz = (state.player.z / CELL + (ROWS - 1) / 2 + 0.5) * cellPx;
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-state.player.yaw);
    ctx.fillStyle = '#f5a623';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3.6, 3.8);
    ctx.lineTo(0, 1.8);
    ctx.lineTo(-3.6, 3.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     Building Generation & Reset (Properly disposes old GPU resources)
     ------------------------------------------------------------------------ */
  function buildNewSector(seed, floor = 1, duringRide = false) {
    if (Sound.stopFlicker) Sound.stopFlicker();
    const targetFloor = floor === 2 ? 2 : 1;
    state.floor = targetFloor;
    if (seed) state.baseSeed = seed;
    else if (!state.baseSeed) state.baseSeed = (Math.floor(Math.random() * 0xffff) + 0x1000) & 0xffff;
    if (state.world && scene) {
      scene.remove(state.world.group);
      World.disposeBuildingWorld(state.world);
    }
    if (fxGroup) {
      while (fxGroup.children.length) fxGroup.children.pop();
    }
    state.tracers.length = 0;
    state.enemyShots.length = 0;
    state.sparks.length = 0;
    for (const sp of state.splashes) sp.mat.dispose();
    state.splashes.length = 0;
    state.shells.length = 0;
    for (const dp of state.dustPuffs) dp.mat.dispose();
    state.dustPuffs.length = 0;
    state.decals.length = 0;
    state.bloodDrops.length = 0;
    state.bloodPools.length = 0;
    state.bloodDecals.length = 0;
    state.footprints.length = 0;
    state.discoveredZones = new Set(['shoot-house']);
    try {
      const saved = JSON.parse(localStorage.getItem('blacksite-zones') || '[]');
      if (Array.isArray(saved)) saved.forEach((id) => state.discoveredZones.add(id));
    } catch (_) {}
    state.intelCount = 0;
    state.activeZoneId = 'shoot-house';
    state.clearTime = 0;
    state.shotsFired = 0;
    state.shotsHit = 0;
    state.visitedCells.clear();
    state.minimapDirty = true;
    state.clearedIds.clear();
    state.gridPower = true;
    state.gridPhase = 'online';
    state.gridTimer = 0;
    state.gridFlickerT = 0;
    state.gridLightLevel = 1;
    state.blackoutTriggered = false;
    state.fusesHeld = 0;
    state.radarPingT = 0;
    state.nearSwitchboard = null;
    state.nearDisplay = null;
    state.nearSideDisplay = null;
    state.nearFuse = null;
    if (hemiLight) hemiLight.intensity = 0.24;
    if (ambLight) ambLight.intensity = 0.045;
    if (dirLight) dirLight.intensity = 0.62;
    if (scene && 'environmentIntensity' in scene) scene.environmentIntensity = 0.78;
    if (emergencyLight) emergencyLight.intensity = 0;
    if (worldUniforms) {
      worldUniforms.uGridPower.value = 1.0;
      worldUniforms.uEmergencyInt.value = 0.0;
      if (worldUniforms.uBloodSpots) {
        for (const v of worldUniforms.uBloodSpots.value) v.set(0, 0, 0, -999);
      }
    }
    state.victoryShown = false;
    state._ragEnvSynced = false;
    // Reset frame-cost & warmup counters so one-time floor generation / GPU uploads never register as lag
    state.frameCostAvg = 0;
    state._warmupFrames = 45;
    state.frameSamples.length = 0;
    resetAutoGovernor(performance.now());
    state._shadowDirty = true;
    els.victoryBanner.hidden = true;

    const bld = generateBuilding(seed || state.baseSeed, state.floor || 1);
    state.bld = bld;

    if (scene) {
      state.world = World.buildBuildingWorld(bld, worldUniforms);
      scene.add(state.world.group);
    }
    if (window.RagdollSystem) {
      window.RagdollSystem.clearAll();
      window.RagdollSystem.setSceneGroup(fxGroup);
      window.RagdollSystem.rebuildEnvironment(bld);
    }

    spawnPlayerInLobby();
    autoSelectNearestProject();
    renderDirectory();
    updateHudStats();
    syncGridHud();
    refreshWorldDisplays();
    updateWaypointArrow();
    syncPooledLights(true);
    drawMinimap(true);
    if (renderer && scene && camera) {
      // Pre-compile Floor 1 / Floor 2 shaders during load/elevator transition to eliminate post-arrival hitching
      try { renderer.compile(scene, camera); } catch (_) {}
    }
    if (!duringRide) {
      renderOnce();
      setTimeout(() => renderOnce(), 160);
      wakeLoop();
    }
  }

  function spawnPlayerInLobby() {
    const bld = state.bld;
    const pos = bld.cellToWorld(bld.lobbyRoom.cr, bld.lobbyRoom.cc);
    const p = state.player;
    p.x = pos.x;
    p.z = pos.z;
    p.y = PLAYER_EYE;
    p.vx = p.vy = p.vz = 0;
    p.grounded = true;
    p.hp = p.maxHp;
    p.armor = p.maxArmor;
    p.ammoByWeapon = WEAPONS.map((w) => w.magSize);
    p.ammo = p.ammoByWeapon[p.weaponIdx];
    p.reloading = false;
    p.hurtT = 0;
    p.recoilKick = 0;
    p.recoilPitch = 0;

    // Face toward the lobby's first doorway
    if (bld.lobbyRoom.doors.length > 0) {
      const d = bld.cellToWorld(bld.lobbyRoom.doors[0].r, bld.lobbyRoom.doors[0].c);
      p.yaw = Math.atan2(-(d.x - pos.x), -(d.z - pos.z));
    } else {
      p.yaw = 0;
    }
    p.pitch = 0;
    state.down = false;
    state.spawnGrace = 2.0;
    els.downOverlay.hidden = true;
    skipSubtitles();
    updateHudStats();
  }

  /* ------------------------------------------------------------------------
     Three.js Scene Initialization, Light Pooling & Quality Controls
     ------------------------------------------------------------------------ */
  /* ------------------------------------------------------------------------
     Render configuration, GPU tier detection & adaptive performance governor
     ------------------------------------------------------------------------ */
  function clampTier(tier) {
    tier = Number(tier);
    if (!Number.isFinite(tier)) return 0;
    return Math.max(0, Math.min(AUTO_TIERS.length - 1, Math.round(tier)));
  }

  function profileRenderConfig(mode, tierOverride) {
    const prof = QUALITY_PROFILES[mode] || QUALITY_PROFILES.auto;
    const tier = clampTier(tierOverride !== undefined ? tierOverride : (mode === 'auto' ? state.autoTier : prof.tier));
    const base = AUTO_TIERS[tier];
    const dprCap = mode === 'auto' ? base.dpr : prof.maxDpr;
    // Cap the rendered pixel count at 1920x1080 CSS pixels so 1440p/4K windows don't
    // multiply fragment-shader cost (all the ray marching is per-pixel).
    const cssPixels = Math.max(1, window.innerWidth * window.innerHeight);
    const pixelCap = Math.sqrt((1920 * 1080) / cssPixels);
    return {
      tier,
      dpr: Math.min(window.devicePixelRatio || 1, dprCap, pixelCap),
      fps: mode === 'auto' ? base.fps : prof.fps,
      planarOn: base.planarOn,
      planarScale: base.planarScale,
      detail: REDUCED ? Math.min(base.detail, 0.6) : base.detail,
      spill: base.spill,
      particles: base.particles,
      shadowEvery: base.shadowEvery
    };
  }

  // Reads the actual GPU behind the WebGL context so Auto can start at a sensible tier
  // instead of assuming every laptop has a fast discrete GPU.
  function detectGpuClass() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return { cls: 'integrated', name: '' };
      let name = '';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (!name) name = String(gl.getParameter(gl.RENDERER) || '');
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      const low = name.toLowerCase();
      if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|warp|offscreen/.test(low)) return { cls: 'software', name };
      if (/apple m\d|apple gpu|radeon pro|geforce|nvidia|rtx|gtx|quadro|rx \d|navi|arc a\d|titan/.test(low)) return { cls: 'discrete', name };
      return { cls: 'integrated', name };
    } catch (_) {
      return { cls: 'integrated', name: '' };
    }
  }

  function initialAutoTier(gpu) {
    const cores = navigator.hardwareConcurrency || 8;
    const mem = navigator.deviceMemory || 8;
    const lowCpu = cores <= 4 || mem <= 4;
    // ?tier=0..4 forces a starting Auto tier for testing the adaptive ladder.
    const tierParam = URL_PARAMS.get('tier');
    if (tierParam !== null && tierParam !== '' && Number.isFinite(Number(tierParam))) return clampTier(Number(tierParam));
    if (gpu.cls === 'software') return 4;
    // Start conservative (tier 2 or 3) even on fast discrete GPUs: a weak "NVIDIA" laptop
    // iGPU/dGPU no longer starts on maximum, and the governor climbs to tier 0 when smooth.
    if (gpu.cls === 'integrated' || lowCpu) return 3;
    return 2;
  }

  const AUTO_GOV = { lastRaf: 0, vsync: 16.7, ema: 16.7, windowStart: 0, samples: 0, slow: 0, fast: 0, settleUntil: 0 };

  function resetAutoGovernor(now) {
    const t = now || performance.now();
    const g = AUTO_GOV;
    g.lastRaf = 0;
    g.ema = g.vsync;
    g.windowStart = t;
    g.samples = 0;
    g.slow = 0;
    g.fast = 0;
    g.settleUntil = t + 1500;
  }

  function applyRenderConfig() {
    const cfg = state.render;
    state.effectiveDpr = cfg.dpr;
    state.effectiveFps = cfg.fps;
    state.autoThrottled = cfg.tier > 0;
    if (renderer) {
      renderer.setPixelRatio(cfg.dpr);
      renderer.setSize(window.innerWidth, window.innerHeight);
      if (renderer.shadowMap) {
        // Throttled shadow refresh: keep the shadow map & shader programs intact, just
        // re-render the depth pass every N frames instead of every single frame.
        renderer.shadowMap.autoUpdate = cfg.shadowEvery <= 1;
        if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = true;
      }
    }
    if (worldUniforms) worldUniforms.uDetail.value = cfg.detail;
    state._shadowDirty = true;
  }

  function setAutoTier(tier, failedTier) {
    tier = clampTier(tier);
    if (failedTier !== undefined) state.autoFailed.add(clampTier(failedTier));
    state.autoTier = tier;
    state.render = profileRenderConfig('auto', tier);
    applyRenderConfig();
    const g = AUTO_GOV;
    const now = performance.now();
    g.ema = g.vsync;
    g.samples = 0;
    g.slow = 0;
    g.fast = 0;
    g.windowStart = now;
    g.settleUntil = now + 450;
  }

  // Watches the browser's requestAnimationFrame cadence. When GPU or CPU can't keep up,
  // the compositor starts skipping vsyncs and the gap between rAF callbacks stretches —
  // unlike the old CPU-only timer around render(), which never saw GPU-bound lag.
  function feedAutoCadence(now) {
    if (state.quality !== 'auto') return;
    const g = AUTO_GOV;
    if (state._warmupFrames > 0) { g.lastRaf = now; g.windowStart = now; g.samples = 0; return; }
    if (!g.lastRaf) { g.lastRaf = now; g.windowStart = now; g.samples = 0; return; }
    const raw = now - g.lastRaf;
    g.lastRaf = now;
    if (raw <= 0 || raw > 200) { g.windowStart = now; g.samples = 0; return; }
    if (raw < g.vsync + 0.5) g.vsync = g.vsync * 0.82 + raw * 0.18;
    g.vsync = Math.max(5.5, Math.min(20, g.vsync));
    g.ema = g.ema * 0.9 + raw * 0.1;
    g.samples++;
    if (state.elevatorRide) { g.windowStart = now; g.samples = 0; return; }
    if (now < g.settleUntil) { g.windowStart = now; g.samples = 0; return; }
    if (g.samples < 18 || now - g.windowStart < 1000) return;
    g.windowStart = now;
    g.samples = 0;
    const cadence = g.ema / g.vsync;
    const tier = state.autoTier;
    if (cadence > 1.28) {
      g.slow++;
      g.fast = 0;
      if (g.slow >= 2 || cadence > 2.05) {
        if (tier < AUTO_TIERS.length - 1) {
          const jump = cadence > 3.0 ? 2 : 1;
          const next = clampTier(tier + jump);
          setAutoTier(next, tier);
          if (next > tier + 1) state.autoFailed.add(tier + 1);
        }
        g.slow = 0;
      }
    } else if (cadence < 1.07) {
      g.fast++;
      g.slow = 0;
      // Fast machines can climb all the way back to tier 0 once they prove they're smooth.
      const topTier = 0;
      if (g.fast >= 5 && tier > topTier && !state.autoFailed.has(tier - 1) && now >= state.autoUpgradeAfter) {
        setAutoTier(tier - 1);
        state.autoUpgradeAfter = now + 6000;
        g.fast = 0;
      }
    } else {
      g.slow = 0;
      g.fast = 0;
    }
  }

  function qualityModeText() {
    const lab = (QUALITY_PROFILES[state.quality] || QUALITY_PROFILES.auto).label;
    return state.quality === 'auto' ? `${lab}·T${state.render.tier}` : lab;
  }

  function applyQuality(mode, save = true) {
    if (!QUALITY_PROFILES[mode]) mode = 'auto';
    state.quality = mode;
    state.autoFailed = new Set();
    state.autoUpgradeAfter = 0;
    if (mode === 'auto') state.autoTier = clampTier(state.autoStartTier);
    state.render = profileRenderConfig(mode);
    state.autoTier = state.render.tier;
    if (els.qualityBtn && els.qualityLabel) {
      els.qualityBtn.setAttribute('data-mode', mode);
      els.qualityLabel.textContent = QUALITY_PROFILES[mode].label;
    }
    applyRenderConfig();
    resetAutoGovernor(performance.now());
    if (save) {
      try { localStorage.setItem(QUALITY_KEY, mode); } catch (_) {}
    }
    renderOnce();
  }

  function syncPooledLights(force = false) {
    if (!state.bld || !corridorPool.length) return;
    const now = performance.now();
    if (!force && now - lastLightSync < 140) return;
    lastLightSync = now;

    const px = state.player.x;
    const pz = state.player.z;

    if (dirLight) {
      const qx = Math.round(px * 0.5) * 2;
      const qz = Math.round(pz * 0.5) * 2;
      dirLight.target.position.set(qx, 0, qz);
      dirLight.position.set(qx + 5.5, 14, qz + 4.2);
      dirLight.target.updateMatrixWorld();
    }

    // Pick 2 closest corridor lights
    let best1 = null; let d1 = Infinity;
    let best2 = null; let d2 = Infinity;
    for (const cl of state.bld.corridorLights) {
      const d = (cl.x - px) ** 2 + (cl.z - pz) ** 2;
      if (d < d1) {
        d2 = d1; best2 = best1;
        d1 = d; best1 = cl;
      } else if (d < d2) {
        d2 = d; best2 = cl;
      }
    }
    [best1, best2].forEach((src, i) => {
      const pl = corridorPool[i];
      if (!src) {
        pl.intensity = 0;
        if (worldUniforms) {
          if (i === 0) worldUniforms.uCorridorInt1.value = 0;
          else worldUniforms.uCorridorInt2.value = 0;
        }
        return;
      }
      pl.position.set(src.x, WALL_H - 0.35, src.z);
      pl.color.setHex(src.color);
      const gl = state.gridLightLevel !== undefined ? state.gridLightLevel : 1;
      pl.intensity = src.intensity * gl;
      pl.distance = src.distance;
      if (worldUniforms) {
        if (i === 0) {
          worldUniforms.uCorridorPos1.value.set(src.x, WALL_H - 0.35, src.z);
          worldUniforms.uCorridorCol1.value.setHex(src.color);
          worldUniforms.uCorridorInt1.value = src.intensity * gl;
          worldUniforms.uCorridorDist1.value = src.distance;
        } else {
          worldUniforms.uCorridorPos2.value.set(src.x, WALL_H - 0.35, src.z);
          worldUniforms.uCorridorCol2.value.setHex(src.color);
          worldUniforms.uCorridorInt2.value = src.intensity * gl;
          worldUniforms.uCorridorDist2.value = src.distance;
        }
      }
    });

    // Pick 1 closest project terminal LED (only lights right around the terminal screen)
    let bestT = null;
    let dtMin = 196; // 14m squared
    for (const tm of state.bld.terminals) {
      const d = (tm.x - px) ** 2 + (tm.z - pz) ** 2;
      if (d < dtMin) {
        dtMin = d;
        bestT = tm;
      }
    }
    if (bestT && termGlowLight) {
      termGlowLight.position.set(bestT.x, 1.5, bestT.z);
      termGlowLight.color.set(bestT.project.accent);
      termGlowLight.intensity = bestT.unlocked ? 1.05 : 0.55;
      if (worldUniforms) {
        worldUniforms.uTermPos.value.set(bestT.x, 1.5, bestT.z);
        worldUniforms.uTermCol.value.set(bestT.project.accent);
        worldUniforms.uTermInt.value = termGlowLight.intensity;
      }
    } else if (termGlowLight) {
      termGlowLight.intensity = 0;
      if (worldUniforms) worldUniforms.uTermInt.value = 0;
    }
  }

  function initWebGL() {
    if (!T) return false;
    // Classify the GPU once, up front: Auto starts lighter on integrated / software renderers
    // and the adaptive governor takes it from there.
    const gpu = detectGpuClass();
    state.gpu = gpu;
    state.autoStartTier = initialAutoTier(gpu);
    state.autoTier = state.quality === 'auto' ? state.autoStartTier : (QUALITY_PROFILES[state.quality].tier ?? 0);
    state.render = profileRenderConfig(state.quality, state.quality === 'auto' ? state.autoStartTier : undefined);
    const cfg = state.render;
    // MSAA only on discrete GPUs at 1x pixel density; integrated GPUs spend that fill-rate elsewhere.
    const useAA = (window.devicePixelRatio || 1) < 1.5 && !IS_COARSE && gpu.cls === 'discrete';
    try {
      renderer = new T.WebGLRenderer({ canvas: els.canvas, antialias: useAA, powerPreference: 'high-performance' });
    } catch (_) {
      return false;
    }

    state.effectiveDpr = cfg.dpr;
    state.effectiveFps = cfg.fps;
    renderer.setPixelRatio(state.effectiveDpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = 4; // ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap !== undefined ? T.PCFShadowMap : T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = cfg.shadowEvery <= 1;

    scene = new T.Scene();
    scene.background = new T.Color(0x05070c);
    scene.fog = new T.Fog(0x05070c, 7, 34);
    // Baked indoor fluorescent corridor IBL so metals, gun barrels, scopes, crates & jambs reflect realistically instead of turning pitch black
    if (World.createEnvironmentMap) scene.environment = World.createEnvironmentMap();

    camera = new T.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 48);
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    tmpDir = new T.Vector3();
    tmpVec = new T.Vector3();
    worldUniforms = World.createWorldUniforms();
    initSharedFx();

    // Indoor sky/floor fill for MeshStandardMaterial weapons, crates, GLBs & trim (keeps dark rooms contrasted cleanly)
    hemiLight = new T.HemisphereLight(0x88a4c4, 0x161b24, 0.24);
    scene.add(hemiLight);
    ambLight = new T.AmbientLight(0x161e2e, 0.045);
    scene.add(ambLight);

    dirLight = new T.DirectionalLight(0x9ab4da, 0.62);
    dirLight.castShadow = true;
    // Shadow resolution is fixed up front per quality class (no recompile later):
    // 512 on integrated/software GPUs, 1024 default, 1536 for manual High/Ultra.
    const wantHighQ = state.quality === 'high' || state.quality === 'ultra';
    const sRes = cfg.tier >= 2 ? 512 : (wantHighQ ? 1536 : 1024);
    dirLight.shadow.mapSize.set(sRes, sRes);
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 30;
    dirLight.shadow.camera.left = -11;
    dirLight.shadow.camera.right = 11;
    dirLight.shadow.camera.top = 11;
    dirLight.shadow.camera.bottom = -11;
    dirLight.shadow.bias = -0.0004;
    dirLight.shadow.normalBias = 0.025;
    dirLight.shadow.radius = 2.2;
    scene.add(dirLight, dirLight.target);

    weapon = World.buildWeaponViewModel();
    camera.add(weapon.root);

    // Total pooled PointLights in scene: max 6 (vs 24+ unpooled!)
    torchHitLight = new T.PointLight(0xfff1d8, 7.2, 16.5, 1.45);
    scene.add(torchHitLight);

    torchSpillLight = new T.PointLight(0xffe7bd, 2.35, 8.5, 1.65);
    scene.add(torchSpillLight);

    muzzleLight = new T.PointLight(0xffcb77, 0, 10.5, 1.6);
    scene.add(muzzleLight);

    corridorPool = [
      new T.PointLight(0xffb347, 0, 12, 1.7),
      new T.PointLight(0x7aa2d8, 0, 9.5, 1.7)
    ];
    scene.add(corridorPool[0], corridorPool[1]);

    termGlowLight = new T.PointLight(0x6fe7dd, 0, 3.2, 2.0);
    scene.add(termGlowLight);

    emergencyLight = new T.PointLight(0xff1e1e, 0, 14.5, 1.55);
    scene.add(emergencyLight);

    // Weaker starting tiers drop 3 of the 7 PBR point lights (the world shaders keep their own
    // full light uniforms): props, weapons and enemies then evaluate 4 lights instead of 7.
    if (cfg.tier >= 2) {
      torchSpillLight.visible = false;
      corridorPool[1].visible = false;
      termGlowLight.visible = false;
    }

    fxGroup = new T.Group();
    scene.add(fxGroup);

    window.addEventListener('resize', () => {
      if (!renderer || !camera) return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      // Recompute the pixel-count cap for the new window size before re-applying DPR.
      state.render = profileRenderConfig(state.quality, state.quality === 'auto' ? state.autoTier : undefined);
      applyRenderConfig();
      renderOnce();
    }, { passive: true });

    return true;
  }

  function shouldLoopRun() {
    if (!state.webgl || !state.bld || document.hidden || anyModalOpen()) return false;
    if (SHOT_PARAM >= 1 && SHOT_PARAM <= 6) return false;
    const siteClosed = !els.portfolioLanding || els.portfolioLanding.classList.contains('is-entered');
    // Pause GPU loop while visitor reads the opaque portfolio page; spin up immediately on entry or Photo Mode
    return state.photoMode || (siteClosed && !state.started && !REDUCED) || (state.started && !state.down && els.briefing.classList.contains('is-hidden'));
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function wakeLoop() {
    if (!shouldLoopRun()) {
      renderOnce();
      return;
    }
    if (!rafId) {
      lastTime = performance.now();
      lastRender = lastTime;
      nextFrame = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  function renderSceneWithPlanar() {
    if (!renderer || !scene || !camera) return;
    const cfg = state.render;
    const planarActive = !!(
      worldUniforms &&
      state.world &&
      state.world.setPlanarPass &&
      !REDUCED &&
      cfg.planarOn
    );
    if (planarActive) {
      const ps = cfg.planarScale || 0.34;
      const pw = Math.max(256, Math.round(window.innerWidth * state.effectiveDpr * ps));
      const ph = Math.max(160, Math.round(window.innerHeight * state.effectiveDpr * ps));
      if (!planarRT || Math.abs(planarRT.width - pw) > 4 || Math.abs(planarRT.height - ph) > 4) {
        if (planarRT) planarRT.dispose();
        planarRT = new T.WebGLRenderTarget(pw, ph, {
          minFilter: T.LinearFilter,
          magFilter: T.LinearFilter,
          depthBuffer: true
        });
        planarRT.texture.generateMipmaps = false;
      }
      if (!mirrorCam) {
        mirrorCam = new T.PerspectiveCamera(camera.fov, camera.aspect, camera.near, camera.far);
        mirrorCam.rotation.order = 'YXZ';
      } else {
        if (Math.abs(mirrorCam.fov - camera.fov) > 0.05 || Math.abs(mirrorCam.aspect - camera.aspect) > 0.002) {
          mirrorCam.fov = camera.fov;
          mirrorCam.aspect = camera.aspect;
          mirrorCam.updateProjectionMatrix();
        }
      }
      mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
      mirrorCam.rotation.set(-camera.rotation.x, camera.rotation.y, -camera.rotation.z, 'YXZ');

      const wasWeaponVis = weapon ? weapon.root.visible : false;
      const wasCastShadow = dirLight ? dirLight.castShadow : false;
      if (weapon) weapon.root.visible = false;
      if (dirLight) dirLight.castShadow = false;
      state.world.setPlanarPass(true);
      worldUniforms.uHasPlanar.value = 0.0;

      renderer.setRenderTarget(planarRT);
      renderer.clear();
      renderer.render(scene, mirrorCam);
      renderer.setRenderTarget(null);

      if (dirLight) dirLight.castShadow = wasCastShadow;
      if (weapon) weapon.root.visible = wasWeaponVis;
      state.world.setPlanarPass(false);
      worldUniforms.uPlanarTex.value = planarRT.texture;
      worldUniforms.uHasPlanar.value = 1.0;
    } else if (worldUniforms) {
      worldUniforms.uHasPlanar.value = 0.0;
    }
    // Low tiers re-render the shadow depth map every N frames instead of every frame.
    if (renderer.shadowMap && !renderer.shadowMap.autoUpdate) {
      state._shadowFrame = (state._shadowFrame || 0) + 1;
      const every = Math.max(1, cfg.shadowEvery || 1);
      if (state._shadowFrame >= every || state._shadowDirty) {
        renderer.shadowMap.needsUpdate = true;
        state._shadowFrame = 0;
        state._shadowDirty = false;
      }
    }
    renderer.render(scene, camera);
  }

  function renderOnce() {
    if (!state.webgl || !state.bld || !renderer) return;
    const p = state.player;
    // Support reproducible ?shot=1..6 camera bookmarks for ART verification
    if (SHOT_PARAM >= 1 && SHOT_PARAM <= 6) {
      const lPos = state.bld.cellToWorld(state.bld.lobbyRoom.cr, state.bld.lobbyRoom.cc);
      const t0 = state.bld.terminals[0];
      const shots = [
        [lPos.x, 1.65, lPos.z + 1.8, 0, -0.05], // 1: Killhouse lobby + work light + sandbags + target
        [lPos.x + 2.2, 1.62, lPos.z - 2.0, 0.9, -0.08], // 2: Tripod work light & doorway framing
        [lPos.x - 1.8, 1.55, lPos.z + 2.2, -0.8, -0.1], // 3: Sandbag stack & shooting target
        [t0 ? t0.x - Math.sin(t0.yaw) * 4.5 : lPos.x, 1.65, t0 ? t0.z - Math.cos(t0.yaw) * 4.5 : lPos.z, t0 ? t0.yaw : 0, -0.08], // 4: Project room doorway
        [t0 ? t0.x - Math.sin(t0.yaw) * 2.2 : lPos.x, 1.48, t0 ? t0.z - Math.cos(t0.yaw) * 2.2 : lPos.z, t0 ? t0.yaw : 0, -0.04], // 5: Terminal close-up
        [lPos.x, 1.15, lPos.z + 0.5, 0.25, -0.22] // 6: Low puddle & tile reflection shot
      ];
      const s = shots[SHOT_PARAM - 1];
      p.x = s[0]; p.y = s[1]; p.z = s[2]; p.yaw = s[3]; p.pitch = s[4];
      els.briefing.classList.add('is-hidden');
      if (els.portfolioLanding) els.portfolioLanding.classList.add('is-entered');
      if (SHOW_PERF && els.perfOverlay) {
        els.perfOverlay.hidden = false;
        const info = renderer.info;
        els.perfOverlay.textContent =
          `SHOT #${SHOT_PARAM} (FROZEN)\nDRAW ${info.render.calls}  TRIS ${Math.round(info.render.triangles / 1000)}k\n` +
          `TEX  ${info.memory.textures}  MODE ${qualityModeText()}  ${state.gpu ? state.gpu.cls : ''}`;
      }
    }
    const curW = WEAPONS[p.weaponIdx] || WEAPONS[0];
    camera.position.set(p.x, p.y, p.z);
    camera.rotation.set(clamp(p.pitch, -1.35, 1.35), p.yaw, 0, 'YXZ');
    const posArr = p.ads ? curW.adsPos : curW.hipPos;
    weapon.root.position.set(posArr[0], posArr[1], posArr[2]);
    syncPooledLights(true);
    updateFlashlight();
    if (worldUniforms) {
      worldUniforms.uTime.value = performance.now() * 0.001;
      worldUniforms.uDetail.value = state.render.detail;
    }
    renderSceneWithPlanar();
  }

  let lastTime = performance.now();
  let lastRender = lastTime;
  // Anchored frame-cap schedule. Using `lastRender = now` skipped a whole vsync on high-refresh
  // displays (144 Hz rendered every 3rd frame = 48 fps; 75 Hz every 2nd = 37.5 fps). Advancing
  // a fixed schedule lets 60 fps land as a 2/3-rAF mix averaging exactly 60 fps.
  let nextFrame = 0;

  function tick(now) {
    rafId = 0;
    if (!shouldLoopRun()) return;
    rafId = requestAnimationFrame(tick);

    // Measured every animation frame (not just rendered ones) so skipped vsyncs are visible.
    if (state._warmupFrames > 0) state._warmupFrames--;
    feedAutoCadence(now);

    // Enforce target FPS cap (prevents high-refresh screens from running 2x hotter)
    const interval = 1000 / state.effectiveFps;
    if (nextFrame === 0) nextFrame = now;
    if (now < nextFrame - 1.2) return;
    nextFrame = Math.max(nextFrame + interval, now);
    lastRender = now;
    state._tickCount = (state._tickCount || 0) + 1;

    const frameStart = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    const p = state.player;

    // Title-screen spline flyover around Killhouse lobby before entering
    if (!state.started && !state.photoMode) {
      const lPos = state.bld.cellToWorld(state.bld.lobbyRoom.cr, state.bld.lobbyRoom.cc);
      const t = now * 0.00028;
      camera.position.set(lPos.x + Math.sin(t) * 2.8, 1.85 + Math.sin(t * 1.4) * 0.22, lPos.z + 1.4 + Math.cos(t) * 1.3);
      camera.lookAt(lPos.x + Math.sin(t * 0.7) * 0.6, 1.45, lPos.z - 4.5);
      weapon.root.visible = false;
      syncPooledLights(false);
      updateAtmosphere(dt, now);
      if (worldUniforms) worldUniforms.uTime.value = now * 0.001;
      renderSceneWithPlanar();
      return;
    }
    weapon.root.visible = !state.photoMode;

    // Photo Mode: free fly camera + live FOV/Exposure sliders, combat frozen
    if (state.photoMode) {
      let pf = (state.keys['KeyW'] || state.keys['ArrowUp'] ? 1 : 0) - (state.keys['KeyS'] || state.keys['ArrowDown'] ? 1 : 0);
      let ps = (state.keys['KeyD'] ? 1 : 0) - (state.keys['KeyA'] ? 1 : 0);
      const flySpd = (state.keys['ShiftLeft'] ? 8 : 4) * dt;
      const sy = Math.sin(p.yaw); const cy = Math.cos(p.yaw);
      moveWithSlide(p, (-sy * pf + cy * ps) * flySpd, (-cy * pf - sy * ps) * flySpd, 0.25);
      if (state.keys['KeyE']) p.y = Math.min(3.2, p.y + 2.5 * dt);
      if (state.keys['KeyC']) p.y = Math.max(0.5, p.y - 2.5 * dt);
      if (Math.abs(camera.fov - state.photoFov) > 0.2) {
        camera.fov = state.photoFov;
        camera.updateProjectionMatrix();
      }
      renderer.toneMappingExposure = state.photoExp;
      camera.position.set(p.x, p.y, p.z);
      camera.rotation.set(clamp(p.pitch, -1.35, 1.35), p.yaw, 0, 'YXZ');
      syncPooledLights(false);
      updateFlashlight();
      if (worldUniforms) worldUniforms.uTime.value = now * 0.001;
      renderSceneWithPlanar();
      return;
    }

    const curW = WEAPONS[p.weaponIdx] || WEAPONS[0];
    if (state.spawnGrace > 0) state.spawnGrace = Math.max(0, state.spawnGrace - dt);
    if (p.reloading) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) {
        p.reloading = false;
        p.ammo = curW.magSize;
        p.ammoByWeapon[p.weaponIdx] = p.ammo;
        updateHudStats();
      }
    }

    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    if (p.switchT > 0) p.switchT = Math.max(0, p.switchT - dt * 5.2);
    if (state.mouseDown && (curW.auto || !p.semiFired) && p.fireCooldown <= 0 && !p.reloading) {
      fireWeapon();
    }

    // Keyboard arrow turning support
    const turnSpeed = 2.1;
    if (state.keys['ArrowLeft']) p.yaw += turnSpeed * dt;
    if (state.keys['ArrowRight']) p.yaw -= turnSpeed * dt;

    // Movement vector
    let fwd = 0;
    let strafe = 0;
    if (state.keys['KeyW'] || state.keys['ArrowUp']) fwd += 1;
    if (state.keys['KeyS'] || state.keys['ArrowDown']) fwd -= 1;
    if (state.keys['KeyD']) strafe += 1;
    if (state.keys['KeyA']) strafe -= 1;
    if (Math.abs(state.touchMove.x) > 0.05 || Math.abs(state.touchMove.y) > 0.05) {
      strafe += state.touchMove.x;
      fwd -= state.touchMove.y;
    }

    const len = Math.hypot(fwd, strafe);
    if (len > 1) {
      fwd /= len;
      strafe /= len;
    }

    const crouchHeld = !!(state.keys['KeyC'] || state.keys['ControlLeft'] || state.keys['ControlRight']);
    p.crouch = lerp(p.crouch || 0, crouchHeld ? 1 : 0, Math.min(1, dt * 10));
    const leanWish = (state.keys['KeyX'] ? 1 : 0) - (state.keys['KeyZ'] ? 1 : 0);
    p.lean = lerp(p.lean || 0, leanWish, Math.min(1, dt * 10));

    // Gamepad API polling with gentle target aim-assist
    const pads = navigator.getGamepads ? navigator.getGamepads() : null;
    const pad = pads ? pads[0] : null;
    if (pad) {
      if (Math.abs(pad.axes[0]) > 0.14) strafe += pad.axes[0];
      if (Math.abs(pad.axes[1]) > 0.14) fwd -= pad.axes[1];
      const lookX = Math.abs(pad.axes[2]) > 0.14 ? pad.axes[2] : 0;
      const lookY = Math.abs(pad.axes[3]) > 0.14 ? pad.axes[3] : 0;
      p.yaw -= lookX * 2.4 * dt;
      p.pitch = clamp(p.pitch - lookY * 1.9 * dt, -1.35, 1.35);
      if (pad.buttons[7]?.pressed && (curW.auto || !p.semiFired) && p.fireCooldown <= 0 && !p.reloading) fireWeapon();
      if (!pad.buttons[7]?.pressed) p.semiFired = false;
      p.ads = !!pad.buttons[6]?.pressed;
    }

    const sprinting = (state.keys['ShiftLeft'] || state.keys['ShiftRight']) && fwd > 0 && !p.ads && !crouchHeld;
    const speed = p.ads ? 3.1 : crouchHeld ? 2.8 : sprinting ? 7.2 : 5.0;

    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    const wishX = (-sinY * fwd + cosY * strafe) * speed;
    const wishZ = (-cosY * fwd - sinY * strafe) * speed;

    const accel = Math.min(1, dt * 12);
    p.vx = lerp(p.vx, wishX, accel);
    p.vz = lerp(p.vz, wishZ, accel);
    moveWithSlide(p, p.vx * dt, p.vz * dt, PLAYER_RADIUS);

    // Jump / mantle boost & gravity + crouch eye height
    const eyeTarget = lerp(PLAYER_EYE, CROUCH_EYE, p.crouch);
    if (state.keys['Space'] && p.grounded) {
      const nearProp = state.bld.props.some((pr) => Math.hypot(pr.x - p.x, pr.z - p.z) < 1.65);
      p.vy = nearProp ? 6.2 : 5.4;
      p.grounded = false;
    }
    if (!p.grounded) {
      p.vy -= 15.5 * dt;
      p.y += p.vy * dt;
      if (p.y <= eyeTarget) {
        if (p.vy < -3.2) state.landKick = Math.min(0.18, -p.vy * 0.024);
        p.y = eyeTarget;
        p.vy = 0;
        p.grounded = true;
      }
    } else {
      p.y = lerp(p.y, eyeTarget, Math.min(1, dt * 12));
    }

    // Walk bob & surface-aware footsteps (concrete / puddle water / wood near targets)
    const horizSpeed = Math.hypot(p.vx, p.vz);
    if (horizSpeed > 0.6 && p.grounded && !REDUCED) {
      p.bobPhase += dt * (sprinting ? 13 : crouchHeld ? 7.2 : 9.5);
      p.stepDist += horizSpeed * dt;
      if (p.stepDist > (sprinting ? 2.4 : crouchHeld ? 1.85 : 2.1)) {
        p.stepDist = 0;
        const wetnessSample = Math.sin(p.x * 0.28) * Math.cos(p.z * 0.28);
        const surf = wetnessSample > 0.42 ? 'water' : Math.abs(Math.sin(p.x * 0.5)) > 0.9 ? 'wood' : 'concrete';
        Sound.step(surf);
        if (surf === 'water') state.wetStepT = 4.0;
        // Leave subtle pooled wet boot footprints right after stepping through puddles
        if (state.wetStepT > 0 && fxGroup && sharedFx) {
          state.wetStepT -= 0.7;
          let fp = state.footprints.length >= 24 ? state.footprints.shift() : null;
          if (!fp) {
            fp = new T.Mesh(sharedFx.footGeo, sharedFx.footMat);
            fxGroup.add(fp);
          }
          const side = (state.footprints.length % 2 === 0 ? 0.12 : -0.12);
          fp.position.set(p.x + Math.cos(p.yaw) * side, 0.016, p.z - Math.sin(p.yaw) * side);
          fp.rotation.y = p.yaw;
          state.footprints.push(fp);
        }
      }
    } else {
      p.bobPhase = lerp(p.bobPhase, 0, dt * 6);
    }

    // Room clear timer & accuracy HUD readout
    if (!state.victoryShown) state.clearTime += dt;
    if (els.timerText) {
      const tot = Math.floor(state.clearTime);
      els.timerText.textContent = `${String(Math.floor(tot / 60)).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`;
    }
    if (els.accText) {
      const acc = state.shotsFired > 0 ? Math.round((state.shotsHit / state.shotsFired) * 100) : 100;
      els.accText.textContent = `${acc}%`;
    }

    // Animate & distance-cull Floor 2 sliding blast doors (huge 60 FPS boost!)
    if (state.world && state.world.doors) {
      for (const dr of state.world.doors) {
        const d2 = (dr.x - p.x) * (dr.x - p.x) + (dr.z - p.z) * (dr.z - p.z);
        if (dr.group) dr.group.visible = d2 < 26 * 26;
        const target = dr.open ? 1 : 0;
        if (Math.abs(dr.slide - target) > 0.002) {
          dr.slide = lerp(dr.slide, target, Math.min(1, dt * 6.5));
          dr.leaf.position.x = dr.slide * 3.05;
        }
        const ledM = dr.open ? dr.ledOpenMat : dr.ledClosedMat;
        if (ledM && dr.ledF && dr.ledF.material !== ledM) {
          dr.ledF.material = ledM;
          if (dr.ledB) dr.ledB.material = ledM;
        }
      }
    }
    if (state.world && state.world.wallBoards) {
      for (const wb of state.world.wallBoards) {
        const d2 = (wb.x - p.x) * (wb.x - p.x) + (wb.z - p.z) * (wb.z - p.z);
        wb.mesh.visible = d2 < 24 * 24;
      }
    }

    // Keep the local ragdoll solver pointed at the active floorplan (zero downloads)
    if (window.RagdollSystem && state.bld && !state._ragEnvSynced) {
      window.RagdollSystem.setSceneGroup(fxGroup);
      window.RagdollSystem.rebuildEnvironment(state.bld);
      state._ragEnvSynced = true;
    }
    // Update articulated enemy ragdolls (fixed timestep + 8-body FIFO pool + 12s TTL)
    if (window.RagdollSystem) window.RagdollSystem.update(dt);

    // Update brass shell casings & concrete dust puffs
    for (let i = state.shells.length - 1; i >= 0; i--) {
      const sh = state.shells[i];
      sh.life -= dt;
      sh.vy -= 11.5 * dt;
      sh.mesh.position.x += sh.vx * dt;
      sh.mesh.position.y += sh.vy * dt;
      sh.mesh.position.z += sh.vz * dt;
      sh.mesh.rotation.x += dt * 14;
      sh.mesh.rotation.z += dt * 9;
      if (sh.mesh.position.y < 0.03) {
        sh.mesh.position.y = 0.03;
        sh.vy *= -0.35;
        sh.vx *= 0.6;
        sh.vz *= 0.6;
        if (!sh.clinked) { sh.clinked = true; Sound.shellClink(); }
      }
      if (sh.life <= 0) { fxGroup.remove(sh.mesh); state.shells.splice(i, 1); }
    }
    for (let i = state.dustPuffs.length - 1; i >= 0; i--) {
      const dp = state.dustPuffs[i];
      dp.age += dt;
      dp.mesh.position.y += dt * 0.45;
      const t = dp.age / dp.max;
      dp.mesh.scale.setScalar(1 + t * 2.1);
      dp.mat.opacity = Math.max(0, 0.34 * (1 - t));
      if (t >= 1) { fxGroup.remove(dp.mesh); dp.mat.dispose(); state.dustPuffs.splice(i, 1); }
    }
    for (let i = state.bloodDrops.length - 1; i >= 0; i--) {
      const bd = state.bloodDrops[i];
      bd.life -= dt;
      bd.vy -= 13.5 * dt;
      bd.mesh.position.x += bd.vx * dt;
      bd.mesh.position.y += bd.vy * dt;
      bd.mesh.position.z += bd.vz * dt;
      if (!bd.splatted && bd.mesh.position.y <= 0.024) {
        bd.splatted = true;
        bd.mesh.position.y = 0.024;
        bd.vx = bd.vy = bd.vz = 0;
        if (Math.random() < 0.45) stampGreenBloodMark(bd.mesh.position.x, 0.016, bd.mesh.position.z, 0, 1, 0, 0.25 + Math.random() * 0.32);
        bd.life = Math.min(bd.life, 0.12);
      }
      if (bd.life <= 0) {
        fxGroup.remove(bd.mesh);
        state.bloodDrops.splice(i, 1);
      }
    }
    for (const bp of state.bloodPools) {
      if (bp.scale < bp.target) {
        bp.scale = Math.min(bp.target, bp.scale + dt * 1.15);
        bp.mesh.scale.setScalar(bp.scale);
      }
    }

    // Track explored cells on radar
    const curCell = state.bld.worldToCell(p.x, p.z);
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const rr = curCell.r + dr;
        const cc = curCell.c + dc;
        if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) {
          const k = `${rr},${cc}`;
          if (!state.visitedCells.has(k)) {
            state.visitedCells.add(k);
            state.minimapDirty = true;
          }
        }
      }
    }

    updateEnemies(dt);
    updateWaypointArrow();
    checkTerminalProximity();
    syncPooledLights(false);
    updateAtmosphere(dt, now);

    // Zone detection, progressive lighting/fog transitions, intel pickup, beacons & streaming cull
    if (state.world && state.world.zoneLandmarks) {
      const px = p.x; const pz = p.z;
      let nearestZ = state.world.zoneLandmarks[0];
      let bestZD = Infinity;
      for (const z of state.world.zoneLandmarks) {
        const d = (z.x - px) ** 2 + (z.z - pz) ** 2;
        if (d < bestZD) { bestZD = d; nearestZ = z; }
      }
      if (nearestZ && nearestZ.id !== state.activeZoneId) {
        state.activeZoneId = nearestZ.id;
        if (!state.discoveredZones.has(nearestZ.id)) {
          state.discoveredZones.add(nearestZ.id);
          try { localStorage.setItem('blacksite-zones', JSON.stringify([...state.discoveredZones])); } catch (_) {}
          pushFeed(`Checkpoint: ${nearestZ.name}`, '#6fe7dd');
        }
      }
      if (nearestZ && worldUniforms && scene.fog) {
        const fc = nearestZ.fog;
        const tr = ((fc >> 16) & 255) / 255;
        const tg = ((fc >> 8) & 255) / 255;
        const tb = (fc & 255) / 255;
        const k = Math.min(1, dt * 1.6);
        scene.fog.color.r = lerp(scene.fog.color.r, tr, k);
        scene.fog.color.g = lerp(scene.fog.color.g, tg, k);
        scene.fog.color.b = lerp(scene.fog.color.b, tb, k);
        scene.fog.near = lerp(scene.fog.near, nearestZ.near, k);
        scene.fog.far = lerp(scene.fog.far, nearestZ.far, k);
        worldUniforms.uFogColor.value.copy(scene.fog.color);
        worldUniforms.uFogNear.value = scene.fog.near;
        worldUniforms.uFogFar.value = scene.fog.far;
      }

      // Spin & collect Intel Datapads (+25 Armor POI reward)
      if (state.world.intelPads) {
        for (const pad of state.world.intelPads) {
          if (pad.collected) continue;
          pad.mesh.rotation.y += dt * 1.6;
          pad.mesh.position.y = 0.92 + Math.sin(now * 0.003 + pad.x) * 0.08;
          if (Math.hypot(pad.x - px, pad.z - pz) < 1.65) {
            pad.collected = true;
            pad.mesh.visible = false;
            state.intelCount += 1;
            p.armor = Math.min(p.maxArmor, p.armor + 25);
            Sound.unlockTerminal();
            pushFeed(`Intel ${state.intelCount}/${state.world.intelPads.length}: ${pad.zoneName} (+25 Armor)`, '#6fe7dd');
            updateHudStats();
          }
        }
      }

      // Pulse Night Training Area strobing red doorway beacons
      if (state.world.nightBeacons) {
        for (const nb of state.world.nightBeacons) {
          nb.bloom.material.opacity = 0.16 + 0.34 * Math.max(0, Math.sin(now * 0.0045 + nb.phase));
        }
      }

      // Spin 60A Spare Fuses + auto-pickup on contact, cooldown sub-breakers, & trigger dynamic Building Blackout!
      if (state.radarPingT > 0) {
        const prevSec = Math.ceil(state.radarPingT);
        state.radarPingT = Math.max(0, state.radarPingT - dt);
        if (Math.ceil(state.radarPingT) !== prevSec) {
          syncGridHud();
          if (state.radarPingT === 0) refreshWorldDisplays();
        }
      }
      if (state.world.fuses) {
        for (const f of state.world.fuses) {
          if (f.collected) continue;
          f.spinner.rotation.y += dt * 1.9;
          f.spinner.position.y = 0.28 + Math.sin(now * 0.004 + f.x) * 0.04;
          if (Math.hypot(f.x - px, f.z - pz) < 1.38) collectFuse(f);
        }
      }
      if (state.world.switchboards) {
        for (const sw of state.world.switchboards) {
          if (sw.surgeCooldown > 0) sw.surgeCooldown = Math.max(0, sw.surgeCooldown - dt);
          if (sw.tripped && sw.ledBloom) {
            sw.ledBloom.material.opacity = 0.35 + 0.55 * Math.max(0, Math.sin(now * 0.009));
          }
        }
      }
      if (state.started && !state.down && !state.elevatorRide && (state.world.switchboards || []).length && (state.world.fuses || []).length) {
        if (state.gridPhase === 'online' && !state.blackoutTriggered) {
          state.gridTimer += dt;
          const breachedFirst = state.clearedIds.size >= 1 && state.gridTimer >= 6;
          if (state.gridTimer >= 16 || breachedFirst) {
            state.gridPhase = 'flicker';
            state.gridFlickerT = 2.8;
            syncGridHud();
            Sound.switchFlip();
            Sound.lightFlicker();
            pushFeed('Warning: Grid voltage unstable — surge imminent!', '#f59e0b');
          }
        } else if (state.gridPhase === 'flicker') {
          state.gridFlickerT -= dt;
          const rem = Math.max(0, state.gridFlickerT);
          // Dramatic chaotic ballast flicker curve: harsh arc spikes alternating with brief pitch-dark black-drops!
          const gate = Math.sin(now * 0.037) * Math.cos(now * 0.061) + Math.sin(now * 0.11) * 0.38;
          const dyingScale = Math.min(1.0, rem / 1.4 + 0.18);
          const pulse = gate > 0.12 ? Math.min(1.3, (0.45 + gate * 0.95) * dyingScale) : 0.0;
          state.gridLightLevel = pulse;
          if (state.world.setGridPower) state.world.setGridPower(false, pulse);
          if (hemiLight) hemiLight.intensity = 0.014 + 0.226 * Math.min(1, pulse);
          if (dirLight) dirLight.intensity = 0.035 + 0.585 * Math.min(1, pulse);
          if (scene && 'environmentIntensity' in scene) scene.environmentIntensity = 0.14 + 0.64 * Math.min(1, pulse);
          syncPooledLights(true);
          if (state.gridFlickerT <= 0) triggerBlackout();
        }
      }

      // Blinking Red Emergency Strobe Beacons & Dynamic Crimson PointLight during Surge/Blackout!
      if ((state.gridPhase === 'flicker' || !state.gridPower) && state.world.emergencyBeacons && state.world.emergencyBeacons.length) {
        let nearEb = null;
        let nearD2 = Infinity;
        let nearPulse = 0;
        for (const eb of state.world.emergencyBeacons) {
          const w = Math.sin(now * 0.0068 + eb.phase);
          const blink = w > 0.05 ? Math.pow(w, 1.8) : 0.0;
          const d2 = (eb.x - px) * (eb.x - px) + (eb.z - pz) * (eb.z - pz);
          eb.lensMat.color.setRGB(0.24 + blink * 0.76, blink * 0.06, blink * 0.06);
          eb.bloom.visible = blink > 0.04;
          eb.bloom.material.opacity = 0.85 * blink;
          if (d2 < nearD2) {
            nearD2 = d2;
            nearEb = eb;
            nearPulse = blink;
          }
        }
        if (nearEb) {
          const redInt = nearPulse * 3.8;
          if (emergencyLight) {
            emergencyLight.position.set(nearEb.x, nearEb.y, nearEb.z);
            emergencyLight.intensity = redInt;
          }
          if (worldUniforms) {
            worldUniforms.uEmergencyPos.value.set(nearEb.x, nearEb.y, nearEb.z);
            worldUniforms.uEmergencyInt.value = redInt;
          }
        }
      } else if (emergencyLight && emergencyLight.intensity > 0) {
        emergencyLight.intensity = 0;
        if (worldUniforms) worldUniforms.uEmergencyInt.value = 0;
      }

      // Lightweight chunk/distance cull for distant terminal blooms & enemies
      for (const tm of state.world.terminals) {
        if (tm.bloom) tm.bloom.visible = Math.hypot(tm.x - px, tm.z - pz) < 34;
      }
    }

    // Update FX tracers & sparks
    for (let i = state.tracers.length - 1; i >= 0; i--) {
      const tr = state.tracers[i];
      tr.life -= dt;
      tr.mat.opacity = Math.max(0, (tr.life / tr.max) * 0.85);
      if (tr.life <= 0) {
        fxGroup.remove(tr.mesh);
        tr.mat.dispose();
        state.tracers.splice(i, 1);
      }
    }
    for (let i = state.sparks.length - 1; i >= 0; i--) {
      const sp = state.sparks[i];
      sp.life -= dt;
      sp.vy -= 12 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y += sp.vy * dt;
      sp.mesh.position.z += sp.vz * dt;
      sp.mesh.scale.setScalar(Math.max(0.05, sp.life / sp.max));
      if (sp.life <= 0) {
        fxGroup.remove(sp.mesh);
        state.sparks.splice(i, 1);
      }
    }

    // Smooth spring camera & weapon viewmodel rig (speed FOV, land dip, trauma shake, sway lag, strafe roll, auto-exposure)
    const curWeaponSpec = WEAPONS[p.weaponIdx] || WEAPONS[0];
    p.recoilKick = lerp(p.recoilKick, 0, Math.min(1, dt * 14));
    p.recoilPitch = lerp(p.recoilPitch, 0, Math.min(1, dt * 10));
    state.landKick = lerp(state.landKick, 0, Math.min(1, dt * 11));
    state.shakeTrauma = Math.max(0, state.shakeTrauma - dt * 2.8);
    state.swayX = lerp(state.swayX, 0, Math.min(1, dt * 10));
    state.swayY = lerp(state.swayY, 0, Math.min(1, dt * 10));
    const shakeEnv = state.shakeTrauma * state.shakeTrauma;
    const shakeP = Math.sin(now * 0.048) * shakeEnv * 0.018;
    const shakeR = Math.cos(now * 0.056) * shakeEnv * 0.015;
    const bobY = REDUCED ? 0 : Math.sin(p.bobPhase) * 0.032;
    const bobX = REDUCED ? 0 : Math.cos(p.bobPhase * 0.5) * 0.022;

    const targetFov = p.ads ? curWeaponSpec.adsFov : (sprinting ? 77 : 72);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 11));
      camera.updateProjectionMatrix();
    }

    // Slow eye adaptation between lit Lobby/corridors and pitch-black rooms
    const inDarkRoom = curCell.r >= 0 && state.bld.grid[curCell.r][curCell.c] >= state.bld.PROJECT_ROOM;
    const targetExp = inDarkRoom ? 1.32 : 1.06;
    state.curExposure = lerp(state.curExposure, targetExp, Math.min(1, dt * 1.4));
    renderer.toneMappingExposure = state.curExposure;

    // Wall-collision-clamped tactical lean around corners
    const leanWishAmt = (p.lean || 0) * 0.40;
    let safeLean = leanWishAmt;
    if (Math.abs(leanWishAmt) > 0.01) {
      const ldirX = Math.cos(p.yaw) * Math.sign(leanWishAmt);
      const ldirZ = -Math.sin(p.yaw) * Math.sign(leanWishAmt);
      const hitLean = raycastEnvironment(p.x, p.y, p.z, ldirX, 0, ldirZ, Math.abs(leanWishAmt) + 0.16);
      safeLean = Math.sign(leanWishAmt) * Math.max(0, hitLean - 0.16);
    }
    const lx = Math.cos(p.yaw) * safeLean;
    const lz = -Math.sin(p.yaw) * safeLean;
    const strafeRoll = -strafe * 0.018;
    // Animated walk-in 3D elevator ride: doors close -> live shaft ribs streak past -> floor swaps invisibly -> doors open!
    if (!state.elevatorRide && state.elevatorCooldown > 0) {
      state.elevatorCooldown = Math.max(0, state.elevatorCooldown - dt);
    }
    let liftY = 0;
    if (state.elevatorRide) {
      const ride = state.elevatorRide;
      ride.t += dt;
      const cab = state.world && state.world.elevatorCab;

      if (ride.phase === 'closing') {
        const k = Math.min(1, ride.t / 0.52);
        const ease = k * k * (3 - 2 * k);
        if (cab) {
          cab.doorL.position.x = lerp(-1.12, -0.58, ease);
          cab.doorR.position.x = lerp(1.12, 0.58, ease);
        }
        p.x = lerp(p.x, ride.elX + 0.72, Math.min(1, dt * 8));
        p.z = lerp(p.z, ride.elZ, Math.min(1, dt * 8));
        if (k >= 1) {
          ride.phase = 'moving';
          ride.t = 0;
          if (cab) {
            cab.shaftRibs.visible = true;
            cab.updateFloorDisplay(ride.targetFloor === 2 ? '▲ 02' : '▼ 01', cab.accentHex);
          }
          pushFeed(ride.targetFloor === 2 ? '▲ Ascending to Floor 2...' : '▼ Descending to Floor 1...', ride.targetFloor === 2 ? '#f5a623' : '#6fe7dd');
        }
      } else if (ride.phase === 'moving') {
        const k = Math.min(1, ride.t / 1.85);
        const speed = Math.sin(k * Math.PI);
        state.shakeTrauma = Math.max(state.shakeTrauma, 0.14 * speed);
        // Visually scroll glowing vertical shaft ribs past the armored glass slits (NO black screen!)
        if (cab && cab.shaftRibs) {
          const dir = ride.targetFloor === 2 ? -1 : 1;
          for (const rib of cab.shaftRibs.children) {
            rib.position.y = ((rib.position.y + dir * dt * (4.2 + speed * 7.5)) % 3.9 + 3.9) % 3.9;
          }
        }
        // Subtle gentle vertical suspension float during acceleration & hydraulic stop
        liftY = Math.sin(k * Math.PI * 2) * 0.04;
        if (k >= 1) {
          // Swap floors cleanly while doors are still completely shut (skip redundant renderOnce mid-tick!)
          const nextFl = ride.targetFloor;
          buildNewSector(state.baseSeed, nextFl, true);
          lastTime = performance.now();
          lastRender = lastTime;
          nextFrame = 0;
          if (state.world && state.world.elevator) {
            p.x = state.world.elevator.x + 0.72;
            p.z = state.world.elevator.z;
            p.yaw = Math.PI * 0.5;
          }
          const newCab = state.world && state.world.elevatorCab;
          if (newCab) {
            newCab.doorL.position.x = -0.58;
            newCab.doorR.position.x = 0.58;
            newCab.shaftRibs.visible = false;
            newCab.updateFloorDisplay(nextFl === 2 ? 'FL 02' : 'FL 01', newCab.accentHex);
          }
          ride.phase = 'opening';
          ride.t = 0;
          Sound.unlockTerminal();
          Sound.elevatorDoor(true);
        }
      } else if (ride.phase === 'opening') {
        const k = Math.min(1, ride.t / 0.62);
        const ease = 1 - Math.pow(1 - k, 3);
        if (cab) {
          cab.doorL.position.x = lerp(-0.58, -1.12, ease);
          cab.doorR.position.x = lerp(0.58, 1.12, ease);
        }
        if (k >= 1) {
          const arrivedFl = state.floor;
          state.elevatorRide = null;
          state.elevatorCooldown = 3.2;
          pushFeed(arrivedFl === 2 ? 'Arrived: Floor 2 — Dossier & LinkedIn Wing' : 'Arrived: Floor 1 — Projects Wing', arrivedFl === 2 ? '#f5a623' : '#6fe7dd');
        }
      }
    }

    camera.position.set(p.x + lx, p.y + bobY - state.landKick + liftY, p.z + lz);
    camera.rotation.set(clamp(p.pitch + p.recoilPitch + shakeP, -1.35, 1.35), p.yaw, -(p.lean || 0) * 0.14 + strafeRoll + shakeR, 'YXZ');

    // Hanging overhead cables secondary sway motion
    if (state.world && state.world.swayCables) {
      for (const cab of state.world.swayCables) {
        cab.mesh.rotation.x = Math.sin(now * 0.0012 + cab.phase) * 0.08;
      }
    }

    const basePos = p.ads ? curWeaponSpec.adsPos : curWeaponSpec.hipPos;
    const swapDrop = p.switchT * 0.16;
    const targetGunX = p.ads ? basePos[0] + state.swayX * 0.25 : basePos[0] + bobX * 0.7 + state.swayX;
    const targetGunY = (p.ads ? basePos[1] + state.swayY * 0.2 : basePos[1] + bobY * 0.5 + state.swayY) - swapDrop - state.landKick * 0.35;
    const targetGunZ = basePos[2] + p.recoilKick * 0.065;
    weapon.root.position.x = lerp(weapon.root.position.x, targetGunX, Math.min(1, dt * 14));
    weapon.root.position.y = lerp(weapon.root.position.y, targetGunY, Math.min(1, dt * 14));
    weapon.root.position.z = lerp(weapon.root.position.z, targetGunZ, Math.min(1, dt * 18));

    const relProg = p.reloading ? Math.sin(Math.min(1, Math.max(0, 1 - p.reloadT / curWeaponSpec.reloadTime)) * Math.PI) : 0;
    weapon.gun.rotation.set(p.recoilKick * 0.13 - relProg * 0.48 - p.switchT * 0.35, 0, relProg * 0.52);
    weapon.bolt.position.z = weapon.boltBaseZ + Math.min(1.4, p.recoilKick) * 0.06;
    weapon.mag.position.y = weapon.magBaseY - relProg * 0.18;

    if (p.muzzleT > 0) {
      p.muzzleT -= dt;
      weapon.muzzleFlash.visible = p.muzzleT > 0;
      weapon.muzzleFlash.rotation.z += dt * 40;
      muzzleLight.intensity = 6.2;
      tmpVec.set(0, 0, -0.8).applyEuler(camera.rotation).add(camera.position);
      muzzleLight.position.copy(tmpVec);
    } else {
      weapon.muzzleFlash.visible = false;
      muzzleLight.intensity = lerp(muzzleLight.intensity, 0, Math.min(1, dt * 22));
    }

    updateFlashlight();
    if (worldUniforms) {
      worldUniforms.uTime.value = now * 0.001;
      worldUniforms.uMuzzlePos.value.copy(muzzleLight.position);
      worldUniforms.uMuzzleInt.value = muzzleLight.intensity;
      worldUniforms.uDetail.value = state.render.detail;
    }
    drawMinimap(false);
    renderSceneWithPlanar();

    // ?perf=1 telemetry overlay (fps, 1% low, draw calls, triangles, textures)
    const frameMs = performance.now() - frameStart;
    state.frameCostAvg = state.frameCostAvg ? state.frameCostAvg * 0.94 + Math.min(frameMs, 28) * 0.06 : Math.min(frameMs, 28);
    if (SHOW_PERF && els.perfOverlay) {
      els.perfOverlay.hidden = false;
      state.frameSamples.push(1000 / Math.max(4, now - (state._lastTick || (now - 16.6))));
      state._lastTick = now;
      if (state.frameSamples.length > 90) state.frameSamples.shift();
      if (now - state.lastPerfDraw > 250) {
        state.lastPerfDraw = now;
        const sorted = [...state.frameSamples].sort((a, b) => a - b);
        const avgFps = sorted.reduce((s, v) => s + v, 0) / Math.max(1, sorted.length);
        const low1 = sorted[Math.floor(sorted.length * 0.01)] || avgFps;
        const info = renderer.info;
        els.perfOverlay.textContent =
          `FPS  ${avgFps.toFixed(0)}  (1% low ${low1.toFixed(0)})\n` +
          `DRAW ${info.render.calls}  TRIS ${Math.round(info.render.triangles / 1000)}k\n` +
          `TEX  ${info.memory.textures}  GEO ${info.memory.geometries}\n` +
          `MODE ${qualityModeText()}  ${state.gpu ? state.gpu.cls : ''}  DPR ${state.effectiveDpr.toFixed(2)}`;
      }
    }
  }

  function updateAtmosphere(dt, now) {
    if (!state.world || !state.bld || REDUCED) return;
    const p = state.player;
    const wd = state.world.waterDrops;
    const dm = state.world.dustMotes;

    if (wd) {
      const activeCount = Math.max(1, Math.floor(wd.count * (state.render.particles || 1)));
      const arr = wd.positions;
      for (let i = 0; i < wd.count; i++) {
        const idx = i * 3;
        if (i >= activeCount) {
          arr[idx + 1] = -10;
          continue;
        }
        arr[idx + 1] -= wd.speeds[i] * dt;
        // Wrap horizontally around player within 22m window
        if (arr[idx] - p.x > 11) arr[idx] -= 22;
        else if (arr[idx] - p.x < -11) arr[idx] += 22;
        if (arr[idx + 2] - p.z > 11) arr[idx + 2] -= 22;
        else if (arr[idx + 2] - p.z < -11) arr[idx + 2] += 22;

        if (arr[idx + 1] <= 0.02) {
          if (Math.random() < 0.12 && (arr[idx] - p.x) ** 2 + (arr[idx + 2] - p.z) ** 2 < 64) {
            spawnSplashRing(arr[idx], arr[idx + 2]);
          }
          arr[idx] = p.x + (Math.random() - 0.5) * 20;
          arr[idx + 1] = WALL_H - 0.08;
          arr[idx + 2] = p.z + (Math.random() - 0.5) * 20;
        }
      }
      wd.attr.needsUpdate = true;
    }

    if (dm) {
      const arr = dm.positions;
      const t = now * 0.001;
      const dmActive = Math.max(1, Math.floor(dm.count * (state.render.particles || 1)));
      for (let i = 0; i < dm.count; i++) {
        const idx = i * 3;
        if (i >= dmActive) {
          arr[idx + 1] = -10;
          continue;
        }
        const ph = dm.phases[i];
        arr[idx] += Math.sin(t * 0.6 + ph) * 0.18 * dt;
        arr[idx + 1] += Math.cos(t * 0.45 + ph) * 0.08 * dt;
        arr[idx + 2] += Math.cos(t * 0.55 + ph) * 0.18 * dt;
        if (arr[idx] - p.x > 9) arr[idx] -= 18;
        else if (arr[idx] - p.x < -9) arr[idx] += 18;
        if (arr[idx + 2] - p.z > 9) arr[idx + 2] -= 18;
        else if (arr[idx + 2] - p.z < -9) arr[idx + 2] += 18;
      }
      dm.attr.needsUpdate = true;
    }

    for (let i = state.splashes.length - 1; i >= 0; i--) {
      const sp = state.splashes[i];
      sp.age += dt;
      const k = sp.age / sp.max;
      if (k >= 1) {
        fxGroup.remove(sp.mesh);
        sp.mat.dispose();
        state.splashes.splice(i, 1);
      } else {
        sp.mesh.scale.setScalar(1 + k * 4.2);
        sp.mat.opacity = 0.42 * (1 - k);
      }
    }

    if (state.world.radarDish && !REDUCED) {
      state.world.radarDish.rotation.y += dt * 0.65;
    }

    state.dripTimer -= dt;
    if (state.dripTimer <= 0) {
      state.dripTimer = 3.2 + Math.random() * 4.5;
      Sound.drip();
    }
  }

  function updateFlashlight() {
    const p = state.player;
    const on = p.flashlight;
    weapon.torchCone.visible = on;
    weapon.torchLens.material.color.setHex(on ? 0xfff3d4 : 0x1a1e26);

    const dir = tmpDir.set(0, 0, -1).applyEuler(camera.rotation).normalize();
    if (worldUniforms) {
      worldUniforms.uTorchOn.value = on ? 1 : 0;
      worldUniforms.uTorchPos.value.copy(camera.position);
      worldUniforms.uTorchDir.value.copy(dir);
    }

    if (!on) {
      torchHitLight.intensity = 0;
      torchSpillLight.intensity = 0;
      return;
    }

    const ox = camera.position.x;
    const oy = camera.position.y;
    const oz = camera.position.z;
    const hitT = raycastEnvironment(ox, oy, oz, dir.x, dir.y, dir.z, 26);
    const placeT = Math.max(0.4, hitT - 0.55);

    torchHitLight.position.set(ox + dir.x * placeT, oy + dir.y * placeT, oz + dir.z * placeT);
    torchHitLight.intensity = 7.2;

    const useSpill = state.render.spill && torchSpillLight.visible;
    if (useSpill) {
      const spillT = Math.min(2.3, Math.max(0.35, hitT * 0.55));
      torchSpillLight.position.set(ox + dir.x * spillT, oy + dir.y * spillT, oz + dir.z * spillT);
      torchSpillLight.intensity = 2.35;
    } else {
      torchSpillLight.intensity = 0;
    }
  }

  function startElevatorRide() {
    if (state.elevatorRide || !state.world || !state.world.elevator) return;
    const el = state.world.elevator;
    Sound.unlockTerminal();
    Sound.elevatorDoor(false);
    state.elevatorRide = {
      phase: 'closing',
      t: 0,
      targetFloor: el.targetFloor,
      elX: el.x,
      elZ: el.z
    };
  }

  function checkTerminalProximity() {
    if (!state.world) return;
    const px = state.player.x;
    const pz = state.player.z;

    // 1. Walk straight into the Elevator Cab to automatically ride up/down!
    state.nearElevator = false;
    if (state.world.elevator) {
      const elD = Math.hypot(state.world.elevator.x - px, state.world.elevator.z - pz);
      if (elD < 1.32 && !state.elevatorRide && (!state.elevatorCooldown || state.elevatorCooldown <= 0)) {
        startElevatorRide();
        return;
      }
      if (elD < 3.4) {
        state.nearElevator = true;
        state.nearDoor = null;
        state.nearTerminal = null;
        els.interactPrompt.hidden = false;
        els.interactText.textContent = state.world.elevator.targetFloor === 2
          ? 'Walk in or [E] — Ride to Floor 2'
          : 'Walk in or [E] — Ride to Floor 1';
        els.touchInteract.hidden = false;
        return;
      }
    }

    // 2. Interactive Floor 2 Room Doors
    let nearDoor = null;
    let bestDoorD = 3.2;
    if (state.world.doors) {
      for (const dr of state.world.doors) {
        const d = Math.hypot(dr.x - px, dr.z - pz);
        if (d < bestDoorD) { bestDoorD = d; nearDoor = dr; }
      }
    }
    state.nearDoor = nearDoor;

    // 2.5 Switchboards, 60A Spare Fuses & Tactical Displays
    let nearFuse = null;
    let bestFuseD = 2.65;
    for (const f of state.world.fuses || []) {
      if (f.collected) continue;
      const d = Math.hypot(f.x - px, f.z - pz);
      if (d < bestFuseD) { bestFuseD = d; nearFuse = f; }
    }
    state.nearFuse = nearFuse;

    let nearSwitchboard = null;
    let bestSwD = 2.95;
    for (const sw of state.world.switchboards || []) {
      const d = Math.hypot(sw.x - px, sw.z - pz);
      if (d < bestSwD) { bestSwD = d; nearSwitchboard = sw; }
    }
    state.nearSwitchboard = nearSwitchboard;

    let nearDisplay = null;
    let bestDispD = 3.0;
    for (const dp of state.world.displays || []) {
      const d = Math.hypot(dp.x - px, dp.z - pz);
      if (d < bestDispD) { bestDispD = d; nearDisplay = dp; }
    }
    state.nearDisplay = nearDisplay;

    // 3. Project / Dossier Terminals & Companion Side Displays next to every banner
    let found = null;
    let bestD = 3.25;
    for (const tm of state.world.terminals) {
      const d = Math.hypot(tm.x - px, tm.z - pz);
      if (d < bestD) { bestD = d; found = tm; }
    }
    let nearSide = null;
    let bestSideD = 3.1;
    for (const sd of state.world.sideDisplays || []) {
      const d = Math.hypot(sd.x - px, sd.z - pz);
      if (d < bestSideD) { bestSideD = d; nearSide = sd; }
    }
    // Prefer the companion side display whenever closer to it than the main banner
    if (nearSide && found && bestSideD < bestD - 0.15) found = null;
    state.nearTerminal = found;
    state.nearSideDisplay = nearSide;

    if (nearFuse) {
      els.interactPrompt.hidden = false;
      els.interactText.textContent = 'Pick up 60A Spare Fuse';
      els.touchInteract.hidden = false;
    } else if (nearSwitchboard) {
      els.interactPrompt.hidden = false;
      if (nearSwitchboard.tripped) {
        els.interactText.textContent = state.fusesHeld > 0
          ? 'Install 60A Fuse & Restore Power'
          : 'Tripped Switchboard — Need 60A Fuse';
      } else {
        els.interactText.textContent = `${nearSwitchboard.label} · Trigger EM Surge`;
      }
      els.touchInteract.hidden = false;
    } else if (nearSide && (!found || bestSideD <= bestD)) {
      els.interactPrompt.hidden = false;
      els.interactText.textContent = !state.gridPower
        ? `${nearSide.project.name} Display — Offline (Reset Switchboard)`
        : `${nearSide.project.name} Bio Display (${nearSide.page + 1}/4) · [Wheel/↑↓] Scroll · [E] Read`;
      els.touchInteract.hidden = false;
    } else if (found) {
      els.interactPrompt.hidden = false;
      els.interactText.textContent = (!state.gridPower && !state.clearedIds.has(found.id))
        ? `${found.project.name} — Offline (Restore Switchboard)`
        : `Inspect ${found.project.name}`;
      els.touchInteract.hidden = false;
    } else if (nearDisplay) {
      els.interactPrompt.hidden = false;
      els.interactText.textContent = !state.gridPower
        ? (nearDisplay.ups ? 'UPS Display — Locate 60A Fuse & Breaker' : 'Display Offline (Restore Switchboard)')
        : 'Tactical Display — Run Radar Scan (15s)';
      els.touchInteract.hidden = false;
    } else if (nearDoor) {
      els.interactPrompt.hidden = false;
      els.interactText.textContent = nearDoor.open ? 'Close Blast Door' : 'Open / Breach Door';
      els.touchInteract.hidden = false;
    } else {
      els.interactPrompt.hidden = true;
      els.touchInteract.hidden = true;
    }
  }

  /* ------------------------------------------------------------------------
     Input Handling & Initialization
     ------------------------------------------------------------------------ */
  function handlePrimaryInteract() {
    if (state.nearElevator && state.world && state.world.elevator) {
      startElevatorRide();
    } else if (state.nearFuse) {
      collectFuse(state.nearFuse);
    } else if (state.nearSwitchboard) {
      interactSwitchboard(state.nearSwitchboard);
    } else if (state.nearSideDisplay && !state.nearTerminal) {
      openSideDisplayReader(state.nearSideDisplay);
    } else if (state.nearTerminal) {
      openCase(state.nearTerminal.id);
    } else if (state.nearDisplay) {
      interactDisplay(state.nearDisplay);
    } else if (state.nearDoor) {
      state.nearDoor.open = !state.nearDoor.open;
      Sound.blastDoor(state.nearDoor.open);
      pushFeed(state.nearDoor.open ? 'Door breached' : 'Door sealed', '#6fe7dd');
    }
  }

  function requestLockSafe() {
    if (IS_COARSE) return;
    try {
      const res = els.canvas.requestPointerLock?.();
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch (_) {}
  }

  function setActiveControlStep(stepNum) {
    const idxStr = String(stepNum);
    if (els.controlsStage) els.controlsStage.dataset.activeStep = idxStr;
    if (els.portfolioLanding && els.portfolioLanding.classList.contains('is-in-controls')) {
      els.portfolioLanding.dataset.stepTheme = idxStr;
    } else if (els.portfolioLanding) {
      delete els.portfolioLanding.dataset.stepTheme;
    }
    const stepEl = document.querySelector(`.control-step[data-step="${idxStr}"]`);
    if (els.stageCounter) els.stageCounter.textContent = `CONTROL ${idxStr.padStart(2, '0')} / 06`;
    if (els.stageTag && stepEl) els.stageTag.textContent = stepEl.dataset.tag || 'Briefing';
    if (els.stageCaption && stepEl) els.stageCaption.textContent = stepEl.dataset.caption || '';
    document.querySelectorAll('.control-step').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.step === idxStr);
    });
    document.querySelectorAll('.stage-dot').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.jumpStep === idxStr);
    });
  }

  function enterFromLanding() {
    if (window.BlacksiteEnv && window.BlacksiteEnv.isPhone && window.BlacksiteEnv.isPhone()) return;
    if (!els.portfolioLanding) {
      enterBuilding();
      return;
    }
    Sound.unlock();
    if (Sound.switchFlip) Sound.switchFlip();
    const apply = () => {
      els.portfolioLanding.classList.add('is-entered');
      enterBuilding();
    };
    if (!REDUCED && typeof document.startViewTransition === 'function') {
      document.documentElement.dataset.vtDir = 'enter';
      const vt = document.startViewTransition(apply);
      vt.finished.finally(() => {
        delete document.documentElement.dataset.vtDir;
        if (els.canvas) {
          els.canvas.tabIndex = -1;
          els.canvas.focus({ preventScroll: true });
        }
      });
    } else {
      apply();
    }
  }

  function returnToPortfolioSite() {
    if (!els.portfolioLanding) return;
    Sound.tap();
    if (document.pointerLockElement) document.exitPointerLock();
    state.started = false;
    state.mouseDown = false;
    state.dragLooking = false;
    els.briefing.classList.add('is-hidden');
    const apply = () => {
      els.portfolioLanding.classList.remove('is-entered');
      if (els.portfolioLanding) els.portfolioLanding.scrollTop = 0;
    };
    if (!REDUCED && typeof document.startViewTransition === 'function') {
      document.documentElement.dataset.vtDir = 'exit';
      const vt = document.startViewTransition(apply);
      vt.finished.finally(() => {
        delete document.documentElement.dataset.vtDir;
        if (els.portfolioHero) els.portfolioHero.focus({ preventScroll: true });
      });
    } else {
      apply();
      if (els.portfolioHero) els.portfolioHero.focus({ preventScroll: true });
    }
    wakeLoop();
  }

  function enterBuilding() {
    Sound.unlock();
    Sound.setHum(1);
    state.started = true;
    state.spawnGrace = Math.max(state.spawnGrace, 1.6);
    els.briefing.classList.add('is-hidden');
    state._warmupFrames = Math.max(state._warmupFrames || 0, 24);
    resetAutoGovernor(performance.now());
    if (!state.introPlayed) {
      state.introPlayed = true;
      // Always play the full Chapter 1 Handler + Kestrel analog radio intro on fresh building entry
      showSubtitleQueue(CHAPTERS[0].lines, true);
    }
    requestLockSafe();
    wakeLoop();
  }

  function bindEvents() {
    if (els.subtitleSkipBtn) els.subtitleSkipBtn.addEventListener('click', () => { Sound.tap(); skipSubtitles(); });
    els.enterBtn.addEventListener('click', enterBuilding);
    if (els.briefingPortfolioBtn) els.briefingPortfolioBtn.addEventListener('click', returnToPortfolioSite);
    if (els.hudPortfolioBtn) els.hudPortfolioBtn.addEventListener('click', returnToPortfolioSite);
    if (els.landingRerollBtn) els.landingRerollBtn.addEventListener('click', () => { Sound.tap(); buildNewSector(); });
    els.briefingRerollBtn.addEventListener('click', () => { Sound.tap(); buildNewSector(); });
    els.rerollBtn.addEventListener('click', () => { Sound.tap(); buildNewSector(); });
    els.downRerollBtn.addEventListener('click', () => { Sound.tap(); buildNewSector(); enterBuilding(); });
    els.victoryRerollBtn.addEventListener('click', () => { Sound.tap(); buildNewSector(); });
    els.respawnBtn.addEventListener('click', () => { Sound.tap(); spawnPlayerInLobby(); requestLockSafe(); wakeLoop(); });

    els.openAboutBtn.addEventListener('click', () => { Sound.tap(); openModal(els.aboutDialog); });
    els.victoryProfileBtn.addEventListener('click', () => { Sound.tap(); openModal(els.aboutDialog); });
    els.openDirectoryBtn.addEventListener('click', () => { Sound.tap(); renderDirectory(); openModal(els.directoryDialog); });
    els.briefingDirBtn.addEventListener('click', () => { Sound.tap(); renderDirectory(); openModal(els.directoryDialog); });
    if (els.openCreditsBtn && els.creditsDialog) {
      els.openCreditsBtn.addEventListener('click', () => { Sound.tap(); openModal(els.creditsDialog); });
    }
    if (els.infoScrollUp && els.infoReaderBody) {
      els.infoScrollUp.addEventListener('click', () => { Sound.tap(); els.infoReaderBody.scrollBy({ top: -180, behavior: 'smooth' }); });
    }
    if (els.infoScrollDown && els.infoReaderBody) {
      els.infoScrollDown.addEventListener('click', () => { Sound.tap(); els.infoReaderBody.scrollBy({ top: 180, behavior: 'smooth' }); });
    }
    if (els.infoReaderResume && els.infoReaderDialog) {
      els.infoReaderResume.addEventListener('click', async () => {
        await closeTopLayer(els.infoReaderDialog);
        if (state.started && !state.down) requestLockSafe();
      });
    }

    const qOrder = ['auto', 'low', 'medium', 'high', 'ultra'];
    if (els.qualityBtn) {
      els.qualityBtn.addEventListener('click', () => {
        Sound.tap();
        const next = qOrder[(qOrder.indexOf(state.quality) + 1) % qOrder.length];
        applyQuality(next);
        pushFeed(`Graphics: ${QUALITY_PROFILES[next].label}`);
      });
    }

    for (const d of document.querySelectorAll('dialog.dossier')) {
      d.addEventListener('close', () => wakeLoop());
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop();
      else wakeLoop();
    });

    els.soundBtn.addEventListener('click', () => {
      Sound.setEnabled(!Sound.enabled);
      refreshSoundUI();
    });

    els.cycleTargetBtn.addEventListener('click', () => {
      cycleTargetProject();
      if (state.started && !anyModalOpen()) requestLockSafe();
    });

    function togglePhotoMode(forceVal) {
      state.photoMode = forceVal !== undefined ? forceVal : !state.photoMode;
      if (els.photoBar) els.photoBar.hidden = !state.photoMode;
      if (state.photoMode) {
        if (document.pointerLockElement) document.exitPointerLock();
        state.mouseDown = false;
        state.photoExp = state.curExposure;
        if (els.photoExp) els.photoExp.value = String(state.photoExp.toFixed(2));
        if (els.photoFov) els.photoFov.value = String(Math.round(state.photoFov));
      } else {
        document.body.classList.remove('is-photo-hidden');
        renderer.toneMappingExposure = state.curExposure;
      }
      wakeLoop();
    }

    if (els.photoBtn) els.photoBtn.addEventListener('click', () => { Sound.tap(); togglePhotoMode(); });
    if (els.photoExit) els.photoExit.addEventListener('click', () => { Sound.tap(); togglePhotoMode(false); });
    if (els.photoHideHud) els.photoHideHud.addEventListener('click', () => document.body.classList.toggle('is-photo-hidden'));
    if (els.photoFov) els.photoFov.addEventListener('input', (e) => { state.photoFov = Number(e.target.value); });
    if (els.photoExp) els.photoExp.addEventListener('input', (e) => { state.photoExp = Number(e.target.value); });

    document.addEventListener('pointerlockchange', () => {
      state.locked = document.pointerLockElement === els.canvas;
      if (!state.locked && state.started && !state.down && !state.photoMode && !anyModalOpen() && !IS_COARSE) {
        els.briefingStatus.textContent = 'Mission paused';
        els.enterBtn.textContent = 'Resume building';
        els.briefing.classList.remove('is-hidden');
        stopLoop();
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (anyModalOpen() || state.down || (!state.started && !state.photoMode)) return;
      if (state.locked) {
        const sens = state.player.ads ? 0.0014 : 0.0022;
        state.player.yaw -= e.movementX * sens;
        state.player.pitch = clamp(state.player.pitch - e.movementY * sens, -1.35, 1.35);
        state.swayX = clamp(state.swayX - e.movementX * 0.00045, -0.028, 0.028);
        state.swayY = clamp(state.swayY + e.movementY * 0.00045, -0.022, 0.022);
      } else if (state.dragLooking) {
        const dx = e.clientX - state.lastPointer.x;
        const dy = e.clientY - state.lastPointer.y;
        state.lastPointer.x = e.clientX;
        state.lastPointer.y = e.clientY;
        state.player.yaw -= dx * 0.004;
        state.player.pitch = clamp(state.player.pitch - dy * 0.004, -1.35, 1.35);
      }
    });

    els.canvas.addEventListener('mousedown', (e) => {
      Sound.unlock();
      if (anyModalOpen() || state.down || !state.started) return;
      if (e.button === 2) {
        state.player.ads = true;
        els.reticle.classList.add('is-ads');
        return;
      }
      if (!state.locked && !IS_COARSE) {
        requestLockSafe();
      }
      if (e.button === 0) {
        state.mouseDown = true;
        state.dragLooking = true;
        state.lastPointer.x = e.clientX;
        state.lastPointer.y = e.clientY;
        fireWeapon();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) {
        state.player.ads = false;
        els.reticle.classList.remove('is-ads');
      }
      if (e.button === 0) {
        state.mouseDown = false;
        state.dragLooking = false;
        state.player.semiFired = false;
      }
    });

    els.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      state.keys[e.code] = true;
      if (anyModalOpen()) return;
      if (e.code === 'KeyF') {
        state.player.flashlight = !state.player.flashlight;
        Sound.flashlight();
        updateHudStats();
      } else if (e.code === 'KeyR') {
        const p = state.player;
        const w = WEAPONS[p.weaponIdx] || WEAPONS[0];
        const radioActive = (Sound.isVoicePlaying || (els.subtitleBar && !els.subtitleBar.hidden));
        if (radioActive) {
          skipSubtitles();
          pushFeed('Radio silenced', '#9ca3af');
        } else if (p.ammo >= w.magSize && !p.reloading) {
          Sound.setRadioMuted(!Sound.radioMuted);
          Sound.tap();
          pushFeed(Sound.radioMuted ? 'Radio muted (R)' : 'Radio active (R)', Sound.radioMuted ? '#9ca3af' : '#6fe7dd');
        }
        if (p.ammo < w.magSize && !p.reloading) {
          startReload();
        }
      } else if (e.code === 'KeyQ' || e.code === 'Tab') {
        if (state.started) {
          e.preventDefault();
          cycleTargetProject();
        }
      } else if (e.code === 'KeyE') {
        handlePrimaryInteract();
      } else if (e.code === 'KeyN' && e.shiftKey) {
        buildNewSector();
      } else if (e.code === 'KeyP') {
        if (state.started) togglePhotoMode();
      } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
        selectWeapon(Number(e.code.slice(-1)) - 1);
      } else if (state.nearSideDisplay && (e.code === 'ArrowUp' || e.code === 'BracketLeft')) {
        e.preventDefault();
        scrollCompanionDisplay(state.nearSideDisplay, -1);
      } else if (state.nearSideDisplay && (e.code === 'ArrowDown' || e.code === 'BracketRight')) {
        e.preventDefault();
        scrollCompanionDisplay(state.nearSideDisplay, 1);
      }
    });

    window.addEventListener('wheel', (e) => {
      if (!state.started || state.down || anyModalOpen()) return;
      if (Math.abs(e.deltaY) < 4) return;
      if (state.nearSideDisplay && !state.player.ads) {
        scrollCompanionDisplay(state.nearSideDisplay, e.deltaY > 0 ? 1 : -1);
        return;
      }
      selectWeapon(state.player.weaponIdx + (e.deltaY > 0 ? 1 : -1));
    }, { passive: true });

    if (els.weaponSlots) {
      els.weaponSlots.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-slot]');
        if (!btn) return;
        selectWeapon(Number(btn.getAttribute('data-slot')));
        if (state.started && !anyModalOpen()) requestLockSafe();
      });
    }

    window.addEventListener('keyup', (e) => {
      state.keys[e.code] = false;
    });

    // Touch controls for coarse-pointer / phone
    if (IS_COARSE) {
      els.touchUi.hidden = false;
      let padId = null;
      let padCenter = { x: 0, y: 0 };

      els.movePad.addEventListener('touchstart', (e) => {
        const t = e.changedTouches[0];
        padId = t.identifier;
        const r = els.movePad.getBoundingClientRect();
        padCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, { passive: true });

      els.movePad.addEventListener('touchmove', (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier !== padId) continue;
          const dx = clamp((t.clientX - padCenter.x) / 38, -1, 1);
          const dy = clamp((t.clientY - padCenter.y) / 38, -1, 1);
          state.touchMove.x = dx;
          state.touchMove.y = dy;
          els.moveKnob.style.transform = `translate(${dx * 28}px, ${dy * 28}px)`;
        }
      }, { passive: true });

      const resetPad = () => {
        padId = null;
        state.touchMove.x = 0;
        state.touchMove.y = 0;
        els.moveKnob.style.transform = '';
      };
      els.movePad.addEventListener('touchend', resetPad);
      els.movePad.addEventListener('touchcancel', resetPad);

      let lookTouch = null;
      els.canvas.addEventListener('touchstart', (e) => {
        const t = e.changedTouches[0];
        lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
      }, { passive: true });
      els.canvas.addEventListener('touchmove', (e) => {
        if (!lookTouch) return;
        for (const t of e.changedTouches) {
          if (t.identifier !== lookTouch.id) continue;
          state.player.yaw -= (t.clientX - lookTouch.x) * 0.0055;
          state.player.pitch = clamp(state.player.pitch - (t.clientY - lookTouch.y) * 0.0045, -1.25, 1.25);
          lookTouch.x = t.clientX;
          lookTouch.y = t.clientY;
        }
      }, { passive: true });

      els.touchFire.addEventListener('click', () => fireWeapon());
      els.touchReload.addEventListener('click', () => startReload());
      if (els.touchSwitch) els.touchSwitch.addEventListener('click', () => selectWeapon(state.player.weaponIdx + 1));
      els.touchFlash.addEventListener('click', () => {
        state.player.flashlight = !state.player.flashlight;
        Sound.flashlight();
        updateHudStats();
      });
      els.touchInteract.addEventListener('click', () => {
        handlePrimaryInteract();
      });
    }
  }

  function init() {
    refreshSoundUI();
    bindEvents();
    if (SHOT_PARAM >= 1 && SHOT_PARAM <= 6 && els.portfolioLanding) {
      els.portfolioLanding.classList.add('is-entered');
    }
    // Adopt the floorplan seed that the landing page rolled (keeps the FL1 label in sync).
    const envSeed = Number(window.BlacksiteEnv && window.BlacksiteEnv.landingSeed);
    if (Number.isFinite(envSeed) && envSeed > 0) state.baseSeed = envSeed;

    state.webgl = initWebGL();
    applyQuality(state.quality, false);
    buildNewSector();
    if (SHOT_PARAM >= 1 && SHOT_PARAM <= 6) {
      renderOnce();
    }

    if (!state.webgl) {
      els.briefingStatus.textContent = 'WebGL unavailable — directory mode';
      els.briefingNote.textContent = 'Your browser could not create a 3D WebGL context. Use “Browse projects” to explore all 7 projects directly.';
      els.enterBtn.hidden = true;
    }

    renderOnce();
  }

  // Public API consumed by landing.js once the engine has finished booting.
  window.BlacksiteGame = {
    isLoaded: true,
    enterFromLanding,
    buildNewSector,
    setLaunchSeed(seed) {
      const n = Number(seed);
      if (!Number.isFinite(n) || n <= 0) return;
      if (n === state.baseSeed) return;
      state.baseSeed = n;
      if (state.webgl) buildNewSector(n, state.floor || 1);
      else if (els.landingSeed) els.landingSeed.textContent = `FL1 #${n.toString(16).toUpperCase().padStart(4, '0')}`;
    }
  };
  if (SHOW_PERF) {
    window.__blacksiteDebug = {
      state,
      applyQuality,
      setAutoTier,
      resetAutoGovernor,
      enterFromLanding,
      buildNewSector
    };
  }

  init();
})();
