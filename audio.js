/* ==========================================================================
   Hybrid Web Audio Engine — procedural synth + CC0 field recordings
   (light switches, fluorescent flicker/hum, power failures, doors, elevator)
   ========================================================================== */
(() => {
  'use strict';

  const STORAGE_KEY = 'blacksite-sound';
  let ctx = null;
  let noiseBuf = null;
  let enabled = true;
  let radioMuted = false;
  let sfxBus = null;
  const sfxBuffers = Object.create(null);
  const fieldBuffers = Object.create(null);
  const voiceBuffers = Object.create(null);
  const voiceCooldowns = Object.create(null);
  let activeVoiceNode = null;
  let voiceGen = 0;
  let flickerLoop = null;
  let humLoop = null;
  let humTarget = 0;

  const SFX_FILES = {
    carbine: 'assets/audio/sfx/carbine.mp3?v=2',
    smg: 'assets/audio/sfx/smg.mp3?v=2',
    shotgun: 'assets/audio/sfx/shotgun.mp3?v=2',
    sniper: 'assets/audio/sfx/sniper.mp3?v=2',
    enemy_shot: 'assets/audio/sfx/enemy_shot.mp3?v=2'
  };

  // CC0 1.0 field recordings (Freesound + Kenney RPG Audio), trimmed / mixed to mono
  const FIELD_FILES = {
    light_switch_1: 'assets/audio/sfx/light_switch_1.mp3?v=1',
    light_switch_2: 'assets/audio/sfx/light_switch_2.mp3?v=1',
    light_switch_3: 'assets/audio/sfx/light_switch_3.mp3?v=1',
    light_flicker: 'assets/audio/sfx/light_flicker.mp3?v=1',
    light_buzz_loop: 'assets/audio/sfx/light_buzz_loop.mp3?v=1',
    power_down: 'assets/audio/sfx/power_down.mp3?v=1',
    power_restore: 'assets/audio/sfx/power_restore.mp3?v=1',
    electric_zap: 'assets/audio/sfx/electric_zap.mp3?v=1',
    blast_door_open: 'assets/audio/sfx/blast_door_open.mp3?v=1',
    blast_door_close: 'assets/audio/sfx/blast_door_close.mp3?v=1',
    elevator_open: 'assets/audio/sfx/elevator_open.mp3?v=1',
    elevator_close: 'assets/audio/sfx/elevator_close.mp3?v=1',
    hum_loop: 'assets/audio/amb/fluorescent_hum_loop.mp3?v=1'
  };

  const VOICE_FILES = {
    start: 'assets/audio/voices/start.mp3?v=3',
    kestrel_intro: 'assets/audio/voices/kestrel_intro.mp3?v=3',
    contact: 'assets/audio/voices/contact.mp3?v=3',
    reloading: 'assets/audio/voices/reloading.mp3?v=3',
    kill: 'assets/audio/voices/kill.mp3?v=3',
    kill_2: 'assets/audio/voices/kill_2.mp3?v=1',
    kill_3: 'assets/audio/voices/kill_3.mp3?v=1',
    kill_4: 'assets/audio/voices/kill_4.mp3?v=1',
    near_death: 'assets/audio/voices/near_death.mp3?v=1',
    player_down_1: 'assets/audio/voices/player_down_1.mp3?v=1',
    player_down_2: 'assets/audio/voices/player_down_2.mp3?v=1',
    player_down_3: 'assets/audio/voices/player_down_3.mp3?v=1',
    player_down_4: 'assets/audio/voices/player_down_4.mp3?v=1',
    room_clear: 'assets/audio/voices/room_clear.mp3?v=3',
    taking_fire: 'assets/audio/voices/taking_fire.mp3?v=3',
    enemy_spot: 'assets/audio/voices/enemy_spot.mp3?v=3',
    victory: 'assets/audio/voices/victory.mp3?v=3'
  };

  function getSfxBus(c) {
    if (!sfxBus) {
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -8;
      comp.knee.value = 6;
      comp.ratio.value = 5;
      comp.attack.value = 0.002;
      comp.release.value = 0.09;
      comp.connect(c.destination);
      sfxBus = comp;
    }
    return sfxBus;
  }

  // ---------------------------------------------------------------------
  // On-demand recordings: each clip is fetched + decoded only the first
  // time that sound is actually triggered, one decode at a time. Nothing
  // is bulk-downloaded during boot or while the player is moving around,
  // and every call site keeps its procedural synth fallback for the first
  // trigger (the real recording plays on the next one).
  // ---------------------------------------------------------------------
  const SAMPLE_MAPS = { sfx: SFX_FILES, fld: FIELD_FILES, vox: VOICE_FILES };
  const SAMPLE_BUFS = { sfx: sfxBuffers, fld: fieldBuffers, vox: voiceBuffers };
  const samplePending = Object.create(null);
  const decodeQueue = [];
  let decodesActive = 0;

  function pumpDecodeQueue() {
    while (decodesActive < 1 && decodeQueue.length) {
      const job = decodeQueue.shift();
      decodesActive++;
      job();
    }
  }
  function decodeLimited(c, buf) {
    return new Promise((resolve) => {
      decodeQueue.push(() => {
        const done = (out) => {
          decodesActive--;
          pumpDecodeQueue();
          resolve(out);
        };
        try {
          const p = c.decodeAudioData(buf);
          if (p && typeof p.then === 'function') p.then(done, () => done(null));
          else done(null);
        } catch (_) {
          done(null);
        }
      });
      pumpDecodeQueue();
    });
  }
  function ensureSample(kind, key, c) {
    const target = SAMPLE_BUFS[kind];
    if (!target) return Promise.resolve(null);
    if (target[key]) return Promise.resolve(target[key]);
    const url = SAMPLE_MAPS[kind] && SAMPLE_MAPS[kind][key];
    if (!url || !enabled) return Promise.resolve(null);
    const pk = kind + ':' + key;
    if (samplePending[pk]) return samplePending[pk];
    const audioCtx = c || ctx || ensureCtx();
    if (!audioCtx) return Promise.resolve(null);
    samplePending[pk] = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buf) => (buf ? decodeLimited(audioCtx, buf) : null))
      .then((decoded) => {
        delete samplePending[pk];
        if (decoded) {
          target[key] = decoded;
          if (kind === 'fld' && key === 'hum_loop' && humTarget > 0 && enabled) Sound.setHum(humTarget);
        }
        return decoded;
      })
      .catch(() => {
        delete samplePending[pk];
        return null;
      });
    return samplePending[pk];
  }

  // Decoded CC0 one-shot; returns true when the recording was started (false → caller falls back to synth)
  function playField(c, key, opts = {}) {
    const buf = fieldBuffers[key];
    if (!buf) {
      ensureSample('fld', key, c);
      return false;
    }
    const t = (opts.when !== undefined ? opts.when : c.currentTime);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate !== undefined ? opts.rate : 1;
    const g = c.createGain();
    const vol = opts.vol !== undefined ? opts.vol : 0.85;
    g.gain.setValueAtTime(Math.max(0.0001, vol), t);
    src.connect(g);
    g.connect(opts.bus || c.destination);
    src.start(t);
    return true;
  }

  function radioSquelch(c, startT, vol = 0.08) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1480, startT);
    o.frequency.setValueAtTime(1120, startT + 0.025);
    o.connect(gainAt(c, vol, startT, startT + 0.055));
    o.start(startT);
    o.stop(startT + 0.06);
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'off') enabled = false;
  } catch (_) {}

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const len = ctx.sampleRate * 0.5;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function gainAt(c, val, t, endT, exp = true) {
    const g = c.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, val), t);
    if (exp) g.gain.exponentialRampToValueAtTime(0.0001, endT);
    else g.gain.linearRampToValueAtTime(0.0001, endT);
    g.connect(c.destination);
    return g;
  }

  const Sound = {
    get enabled() {
      return enabled;
    },
    setEnabled(val) {
      enabled = !!val;
      try {
        localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
      } catch (_) {}
      if (enabled) {
        ensureCtx();
        if (humTarget > 0) Sound.setHum(humTarget);
      } else {
        Sound.stopFlicker();
        if (humLoop && ctx) {
          const t = ctx.currentTime;
          humLoop.g.gain.cancelScheduledValues(t);
          humLoop.g.gain.setTargetAtTime(0.0001, t, 0.08);
        }
      }
    },
    unlock() {
      ensureCtx();
    },
    shoot(profile = 'carbine') {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;

      // Prefer real CC0 firearm recording when decoded, layered with crisp mechanical action
      if (!sfxBuffers[profile]) ensureSample('sfx', profile, c);
      const sfxKey = sfxBuffers[profile] ? profile : 'carbine';
      const sample = sfxBuffers[sfxKey];
      if (sample) {
        const src = c.createBufferSource();
        src.buffer = sample;
        src.playbackRate.value = 0.96 + Math.random() * 0.08;
        const g = c.createGain();
        const peak = profile === 'shotgun' ? 1.35 : profile === 'sniper' ? 1.28 : profile === 'smg' ? 0.92 : 1.15;
        g.gain.setValueAtTime(peak, t);
        src.connect(g);
        g.connect(getSfxBus(c));
        src.start(t);

        // Layer tactile mechanical foley (pump rack / bolt cycle)
        if (profile === 'shotgun') {
          [0.24, 0.34].forEach((off, idx) => {
            const p = c.createOscillator();
            p.type = 'square';
            p.frequency.setValueAtTime(idx ? 640 : 480, t + off);
            p.frequency.exponentialRampToValueAtTime(240, t + off + 0.04);
            p.connect(gainAt(c, 0.12, t + off, t + off + 0.045));
            p.start(t + off);
            p.stop(t + off + 0.05);
          });
        } else if (profile === 'sniper') {
          const bolt = c.createOscillator();
          bolt.type = 'triangle';
          bolt.frequency.setValueAtTime(1150, t + 0.34);
          bolt.frequency.exponentialRampToValueAtTime(520, t + 0.42);
          bolt.connect(gainAt(c, 0.13, t + 0.34, t + 0.43));
          bolt.start(t + 0.34);
          bolt.stop(t + 0.44);
        }
        return;
      }

      const n = c.createBufferSource();
      n.buffer = noiseBuf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';

      if (profile === 'smg') {
        bp.frequency.setValueAtTime(2400, t);
        bp.frequency.exponentialRampToValueAtTime(620, t + 0.06);
        bp.Q.value = 1.4;
        n.connect(bp);
        bp.connect(gainAt(c, 0.24, t, t + 0.068));
        n.start(t);
        n.stop(t + 0.075);

        const osc = c.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, t);
        osc.frequency.exponentialRampToValueAtTime(68, t + 0.05);
        osc.connect(gainAt(c, 0.26, t, t + 0.055));
        osc.start(t);
        osc.stop(t + 0.06);
      } else if (profile === 'shotgun') {
        bp.frequency.setValueAtTime(950, t);
        bp.frequency.exponentialRampToValueAtTime(160, t + 0.24);
        bp.Q.value = 0.7;
        n.connect(bp);
        bp.connect(gainAt(c, 0.56, t, t + 0.26));
        n.start(t);
        n.stop(t + 0.28);

        const osc = c.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(125, t);
        osc.frequency.exponentialRampToValueAtTime(28, t + 0.22);
        osc.connect(gainAt(c, 0.48, t, t + 0.23));
        osc.start(t);
        osc.stop(t + 0.24);

        // Pump action rack click
        [0.24, 0.34].forEach((off, idx) => {
          const p = c.createOscillator();
          p.type = 'square';
          p.frequency.setValueAtTime(idx ? 640 : 480, t + off);
          p.frequency.exponentialRampToValueAtTime(240, t + off + 0.04);
          p.connect(gainAt(c, 0.08, t + off, t + off + 0.045));
          p.start(t + off);
          p.stop(t + off + 0.05);
        });
      } else if (profile === 'sniper') {
        bp.frequency.setValueAtTime(2800, t);
        bp.frequency.exponentialRampToValueAtTime(190, t + 0.26);
        bp.Q.value = 0.9;
        n.connect(bp);
        bp.connect(gainAt(c, 0.5, t, t + 0.28));
        n.start(t);
        n.stop(t + 0.30);

        const osc = c.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(150, t);
        osc.frequency.exponentialRampToValueAtTime(32, t + 0.24);
        osc.connect(gainAt(c, 0.46, t, t + 0.25));
        osc.start(t);
        osc.stop(t + 0.26);

        const bolt = c.createOscillator();
        bolt.type = 'triangle';
        bolt.frequency.setValueAtTime(1150, t + 0.32);
        bolt.frequency.exponentialRampToValueAtTime(520, t + 0.39);
        bolt.connect(gainAt(c, 0.09, t + 0.32, t + 0.4));
        bolt.start(t + 0.32);
        bolt.stop(t + 0.41);
      } else {
        // Suppressed MK-18 Carbine
        bp.frequency.setValueAtTime(1600, t);
        bp.frequency.exponentialRampToValueAtTime(380, t + 0.09);
        bp.Q.value = 1.1;
        n.connect(bp);
        bp.connect(gainAt(c, 0.34, t, t + 0.11));
        n.start(t);
        n.stop(t + 0.12);

        const osc = c.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(165, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.085);
        osc.connect(gainAt(c, 0.36, t, t + 0.09));
        osc.start(t);
        osc.stop(t + 0.095);

        const bolt = c.createOscillator();
        bolt.type = 'square';
        bolt.frequency.setValueAtTime(920, t + 0.025);
        bolt.frequency.exponentialRampToValueAtTime(340, t + 0.055);
        bolt.connect(gainAt(c, 0.06, t + 0.025, t + 0.06));
        bolt.start(t + 0.025);
        bolt.stop(t + 0.065);
      }
    },

    enemyShoot(dist = 6) {
      const c = ensureCtx();
      if (!c) return;
      const att = Math.min(1, 1 / (1 + dist * 0.14));
      if (att < 0.06) return;
      const t = c.currentTime;

      if (!sfxBuffers.enemy_shot) ensureSample('sfx', 'enemy_shot', c);
      const sample = sfxBuffers.enemy_shot || sfxBuffers.carbine;
      if (sample) {
        const src = c.createBufferSource();
        src.buffer = sample;
        src.playbackRate.value = 0.9 + Math.random() * 0.14;
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = Math.max(1050, 5200 - dist * 160);
        const g = c.createGain();
        g.gain.setValueAtTime(0.76 * att, t);
        src.connect(lp);
        lp.connect(g);
        g.connect(getSfxBus(c));
        src.start(t);
        return;
      }

      const n = c.createBufferSource();
      n.buffer = noiseBuf;
      const hp = c.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2200, t);
      hp.frequency.exponentialRampToValueAtTime(520, t + 0.1);
      n.connect(hp);
      hp.connect(gainAt(c, 0.28 * att, t, t + 0.12));
      n.start(t);
      n.stop(t + 0.13);

      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(195, t);
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.09);
      osc.connect(gainAt(c, 0.22 * att, t, t + 0.095));
      osc.start(t);
      osc.stop(t + 0.1);
    },

    hitmarker(crit = false) {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(crit ? 1950 : 1420, t);
      o.frequency.exponentialRampToValueAtTime(crit ? 2600 : 980, t + 0.045);
      o.connect(gainAt(c, crit ? 0.18 : 0.13, t, t + 0.055));
      o.start(t);
      o.stop(t + 0.06);
    },

    reload() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      [0, 0.42, 0.72].forEach((offset, i) => {
        const osc = c.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(i === 2 ? 780 : 460 + i * 110, t + offset);
        osc.frequency.exponentialRampToValueAtTime(210, t + offset + 0.055);
        osc.connect(gainAt(c, 0.12, t + offset, t + offset + 0.065));
        osc.start(t + offset);
        osc.stop(t + offset + 0.07);
      });
    },

    dryFire() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const osc = c.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(620, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.03);
      osc.connect(gainAt(c, 0.07, t, t + 0.035));
      osc.start(t);
      osc.stop(t + 0.04);
    },

    flashlight() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1120, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.025);
      osc.connect(gainAt(c, 0.08, t, t + 0.03));
      osc.start(t);
      osc.stop(t + 0.032);
    },

    step(surface = 'concrete') {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const n = c.createBufferSource();
      n.buffer = noiseBuf;
      const filt = c.createBiquadFilter();
      if (surface === 'water') {
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(1150 + Math.random() * 280, t);
        filt.Q.value = 1.4;
        n.connect(filt);
        filt.connect(gainAt(c, 0.085, t, t + 0.11));
        n.start(t);
        n.stop(t + 0.12);
      } else if (surface === 'wood') {
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(420 + Math.random() * 80, t);
        filt.Q.value = 2.2;
        n.connect(filt);
        filt.connect(gainAt(c, 0.08, t, t + 0.07));
        n.start(t);
        n.stop(t + 0.08);
      } else {
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(260 + Math.random() * 60, t);
        n.connect(filt);
        filt.connect(gainAt(c, 0.065, t, t + 0.055));
        n.start(t);
        n.stop(t + 0.06);
      }
    },

    shellClink() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(4200 + Math.random() * 650, t);
      osc.frequency.exponentialRampToValueAtTime(2900, t + 0.04);
      osc.connect(gainAt(c, 0.025, t, t + 0.045));
      osc.start(t);
      osc.stop(t + 0.05);
    },

    reverbTail(strength = 0.08) {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const n = c.createBufferSource();
      n.buffer = noiseBuf;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(720, t);
      lp.frequency.exponentialRampToValueAtTime(160, t + 0.42);
      n.connect(lp);
      lp.connect(gainAt(c, strength, t + 0.03, t + 0.46));
      n.start(t + 0.03);
      n.stop(t + 0.48);
    },

    // 3-layer adaptive cinematic score (calm pad, tension drone, action pulse) with automatic ducking
    duck(dur = 0.28) {
      if (!Sound._drone || !ctx) return;
      const now = ctx.currentTime;
      Sound._drone.duckG.gain.cancelScheduledValues(now);
      Sound._drone.duckG.gain.setTargetAtTime(0.32, now, 0.025);
      Sound._drone.duckG.gain.setTargetAtTime(1.0, now + dur, 0.35);
    },

    setTension(level = 0) {
      if (!enabled || !ctx) return;
      if (!Sound._drone) {
        const duckG = ctx.createGain();
        duckG.gain.value = 1.0;
        duckG.connect(ctx.destination);

        const g = ctx.createGain();
        g.gain.value = 0.0001;
        g.connect(duckG);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 175;
        lp.connect(g);

        const o1 = ctx.createOscillator(); // Calm/tension A1 string drone
        o1.type = 'sawtooth';
        o1.frequency.value = 55;
        const o2 = ctx.createOscillator(); // E2 fifth harmony
        o2.type = 'triangle';
        o2.frequency.value = 82.41;

        const actionG = ctx.createGain(); // Action layer rhythmic sub pulse
        actionG.gain.value = 0.0001;
        actionG.connect(duckG);
        const pulse = ctx.createOscillator();
        pulse.type = 'sine';
        pulse.frequency.value = 46;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 2.6;
        const lfoAmt = ctx.createGain();
        lfoAmt.gain.value = 0.018;
        lfo.connect(lfoAmt);
        lfoAmt.connect(actionG.gain);

        o1.connect(lp);
        o2.connect(lp);
        pulse.connect(actionG);
        o1.start();
        o2.start();
        pulse.start();
        lfo.start();
        Sound._drone = { duckG, g, lp, actionG };
      }
      const lv = Math.max(0, Math.min(1, level));
      const now = ctx.currentTime;
      Sound._drone.g.gain.setTargetAtTime(0.012 + lv * 0.024, now, 0.55);
      Sound._drone.lp.frequency.setTargetAtTime(145 + lv * 240, now, 0.55);
      Sound._drone.actionG.gain.setTargetAtTime(lv > 0.7 ? 0.026 : 0.0001, now, 0.35);
    },

    alert(dist = 10) {
      const c = ensureCtx();
      if (!c) return;
      const att = Math.min(1, 1 / (1 + dist * 0.08));
      const t = c.currentTime;
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(840, t);
      osc.frequency.setValueAtTime(1180, t + 0.055);
      osc.connect(gainAt(c, 0.1 * att, t, t + 0.12));
      osc.start(t);
      osc.stop(t + 0.125);
    },

    hurt() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(130, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      osc.connect(gainAt(c, 0.25, t, t + 0.17));
      osc.start(t);
      osc.stop(t + 0.18);
    },

    unlockTerminal() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + i * 0.055);
        osc.connect(gainAt(c, 0.11, t + i * 0.055, t + i * 0.055 + 0.22));
        osc.start(t + i * 0.055);
        osc.stop(t + i * 0.055 + 0.23);
      });
    },

    tap() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.04);
      osc.connect(gainAt(c, 0.07, t, t + 0.045));
      osc.start(t);
      osc.stop(t + 0.05);
    },

    drip() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const base = 950 + Math.random() * 550;
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.48, t + 0.045);
      osc.connect(gainAt(c, 0.035, t, t + 0.065));
      osc.start(t);
      osc.stop(t + 0.07);
    },

    stopFlicker() {
      if (!flickerLoop || !ctx) {
        flickerLoop = null;
        return;
      }
      const { src, g } = flickerLoop;
      flickerLoop = null;
      const t = ctx.currentTime;
      try {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        src.stop(t + 0.2);
      } catch (_) {}
    },

    // Chaotic dying-ballast sequence during the grid flicker phase: strike burst + looping buzz bed
    lightFlicker() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const started = playField(c, 'light_flicker', { vol: 0.95, rate: 0.95 + Math.random() * 0.1 });
      if (!started && noiseBuf) {
        // Procedural fallback: stuttering arc snap + ballast tick
        for (let i = 0; i < 5; i++) {
          const off = i * 0.07 + Math.random() * 0.03;
          const n = c.createBufferSource();
          n.buffer = noiseBuf;
          const bp = c.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2400 + Math.random() * 900, t + off);
          bp.Q.value = 3;
          n.connect(bp);
          bp.connect(gainAt(c, 0.12, t + off, t + off + 0.045));
          n.start(t + off);
          n.stop(t + off + 0.05);
        }
      }
      const buzzBuf = fieldBuffers.light_buzz_loop;
      if (!buzzBuf) ensureSample('fld', 'light_buzz_loop', c);
      if (buzzBuf && !flickerLoop) {
        const src = c.createBufferSource();
        src.buffer = buzzBuf;
        src.loop = true;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.5, t + 0.09);
        src.connect(g);
        g.connect(c.destination);
        src.start(t);
        flickerLoop = { src, g };
      }
    },

    // Continuous in-building fluorescent hum bed (0 = dead-blackout silence, 1 = full grid)
    setHum(level = 1) {
      const lv = Math.max(0, Math.min(1.2, level));
      humTarget = lv;
      if (!enabled) return;
      const c = ctx || ensureCtx();
      if (!c) return;
      const buf = fieldBuffers.hum_loop;
      if (!buf) {
        // Fetched on demand (only 48 KB); ensureSample re-enters setHum once decoded
        if (lv > 0) ensureSample('fld', 'hum_loop', c);
        return;
      }
      const t = c.currentTime;
      if (!humLoop) {
        const src = c.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2400;
        const g = c.createGain();
        g.gain.value = 0.0001;
        src.connect(lp);
        lp.connect(g);
        g.connect(c.destination);
        src.start(t);
        humLoop = { src, g, lp };
      }
      humLoop.g.gain.cancelScheduledValues(t);
      humLoop.g.gain.setTargetAtTime(0.0001 + lv * 0.55, t, 0.3);
    },

    powerOutage() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      Sound.stopFlicker();
      Sound.setHum(0);
      if (playField(c, 'power_down', { vol: 0.95 })) {
        // Sub-bass thud under the recording for physical weight
        const sub = c.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(72, t + 0.05);
        sub.frequency.exponentialRampToValueAtTime(30, t + 0.5);
        sub.connect(gainAt(c, 0.2, t + 0.05, t + 0.55));
        sub.start(t + 0.05);
        sub.stop(t + 0.58);
        return;
      }
      // Procedural fallback: heavy relay drop + descending transformer turbine hum + arc snap
      const clunk = c.createOscillator();
      clunk.type = 'triangle';
      clunk.frequency.setValueAtTime(160, t);
      clunk.frequency.exponentialRampToValueAtTime(34, t + 0.18);
      clunk.connect(gainAt(c, 0.36, t, t + 0.2));
      clunk.start(t);
      clunk.stop(t + 0.22);

      const hum = c.createOscillator();
      hum.type = 'sawtooth';
      hum.frequency.setValueAtTime(185, t + 0.04);
      hum.frequency.exponentialRampToValueAtTime(32, t + 0.92);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, t);
      hum.connect(lp);
      lp.connect(gainAt(c, 0.22, t + 0.04, t + 0.96));
      hum.start(t + 0.04);
      hum.stop(t + 0.98);

      if (noiseBuf) {
        const n = c.createBufferSource();
        n.buffer = noiseBuf;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2200, t);
        n.connect(bp);
        bp.connect(gainAt(c, 0.22, t, t + 0.14));
        n.start(t);
        n.stop(t + 0.16);
      }
    },

    powerRestore() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      Sound.stopFlicker();
      Sound.setHum(1);
      const chime = (at) => {
        [440, 587.33, 880].forEach((f, idx) => {
          const ch = c.createOscillator();
          ch.type = 'sine';
          ch.frequency.setValueAtTime(f, at + idx * 0.07);
          ch.connect(gainAt(c, 0.065, at + idx * 0.07, at + 0.27 + idx * 0.07));
          ch.start(at + idx * 0.07);
          ch.stop(at + 0.31 + idx * 0.07);
        });
      };
      if (playField(c, 'power_restore', { vol: 0.95 })) {
        // Ballast stabilise chime layered over the breaker throw + power-on recording
        chime(t + 0.35);
        return;
      }
      // Procedural fallback: heavy breaker throw + ascending turbine spool + ballast chime
      const snap = c.createOscillator();
      snap.type = 'square';
      snap.frequency.setValueAtTime(220, t);
      snap.frequency.exponentialRampToValueAtTime(95, t + 0.09);
      snap.connect(gainAt(c, 0.22, t, t + 0.1));
      snap.start(t);
      snap.stop(t + 0.11);

      const spool = c.createOscillator();
      spool.type = 'sawtooth';
      spool.frequency.setValueAtTime(58, t + 0.06);
      spool.frequency.exponentialRampToValueAtTime(240, t + 0.65);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(560, t + 0.06);
      spool.connect(lp);
      lp.connect(gainAt(c, 0.18, t + 0.06, t + 0.7));
      spool.start(t + 0.06);
      spool.stop(t + 0.72);

      chime(t + 0.22);
    },

    fusePickup() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      [680, 1020].forEach((f, idx) => {
        const osc = c.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + idx * 0.05);
        osc.connect(gainAt(c, 0.13, t + idx * 0.05, t + 0.15 + idx * 0.05));
        osc.start(t + idx * 0.05);
        osc.stop(t + 0.18 + idx * 0.05);
      });
    },

    switchFlip() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      const keys = ['light_switch_1', 'light_switch_2', 'light_switch_3'];
      const pick = keys[(Math.random() * keys.length) | 0];
      if (playField(c, pick, { vol: 0.92, rate: 0.94 + Math.random() * 0.12 })) return;
      const osc = c.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.05);
      osc.connect(gainAt(c, 0.14, t, t + 0.055));
      osc.start(t);
      osc.stop(t + 0.06);
    },

    // Switchboard EM surge arc (short-circuit crackle)
    electricZap() {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      if (playField(c, 'electric_zap', { vol: 0.8, rate: 0.95 + Math.random() * 0.1 })) return;
      if (noiseBuf) {
        const n = c.createBufferSource();
        n.buffer = noiseBuf;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1800, t);
        bp.Q.value = 1.2;
        n.connect(bp);
        bp.connect(gainAt(c, 0.2, t, t + 0.28));
        n.start(t);
        n.stop(t + 0.3);
      }
    },

    // Floor-2 riveted sliding blast doors
    blastDoor(open = true) {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      if (playField(c, open ? 'blast_door_open' : 'blast_door_close', { vol: 0.72, rate: 0.96 + Math.random() * 0.08 })) return;
      if (noiseBuf) {
        const n = c.createBufferSource();
        n.buffer = noiseBuf;
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(open ? 900 : 500, t);
        n.connect(lp);
        lp.connect(gainAt(c, 0.16, t, t + (open ? 0.4 : 0.26)));
        n.start(t);
        n.stop(t + 0.42);
      }
    },

    // Elevator cab doors (closing rattle / opening iron gate)
    elevatorDoor(open = true) {
      const c = ensureCtx();
      if (!c) return;
      const t = c.currentTime;
      if (playField(c, open ? 'elevator_open' : 'elevator_close', { vol: 0.78, rate: 0.97 + Math.random() * 0.06 })) return;
      if (noiseBuf) {
        const n = c.createBufferSource();
        n.buffer = noiseBuf;
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(open ? 700 : 420, t);
        n.connect(lp);
        lp.connect(gainAt(c, 0.15, t, t + (open ? 0.45 : 0.32)));
        n.start(t);
        n.stop(t + 0.47);
      }
    },

    get radioMuted() {
      return radioMuted;
    },
    get isVoicePlaying() {
      return !!activeVoiceNode;
    },
    setRadioMuted(val) {
      radioMuted = !!val;
      if (radioMuted) this.stopVoice();
    },

    stopVoice() {
      voiceGen += 1;
      if (activeVoiceNode) {
        try { activeVoiceNode.stop(); } catch (_) {}
        activeVoiceNode = null;
      }
    },

    voice(id, opts = {}) {
      if (radioMuted && !opts.ignoreMute) return false;
      const c = ensureCtx();
      if (!c) return false;
      const myGen = opts._gen !== undefined ? opts._gen : voiceGen;
      if (myGen !== voiceGen) return false;
      const nowMs = performance.now();
      const cooldownMs = (opts.cooldown !== undefined ? opts.cooldown : 4.5) * 1000;
      if (!opts.force && voiceCooldowns[id] && nowMs - voiceCooldowns[id] < cooldownMs) return false;
      const buf = voiceBuffers[id];
      if (!buf) {
        // Fetch + decode this single line on first cue, retrying briefly while it loads
        ensureSample('vox', id, c);
        const retries = opts._retries !== undefined ? opts._retries : 10;
        if (retries > 0) {
          setTimeout(() => Sound.voice(id, { ...opts, _retries: retries - 1, _gen: myGen }), 250);
        }
        return false;
      }
      if (activeVoiceNode && !opts.force) return false;
      this.stopVoice();
      voiceCooldowns[id] = nowMs;

      const t = c.currentTime;
      // Analog PTT click, breaths, carrier hiss, and squelch tail are baked directly into the .mp3
      const src = c.createBufferSource();
      src.buffer = buf;
      const g = c.createGain();
      g.gain.setValueAtTime(opts.vol !== undefined ? opts.vol : 0.96, t);
      src.connect(g);
      g.connect(c.destination);
      activeVoiceNode = src;
      src.onended = () => {
        if (activeVoiceNode === src) activeVoiceNode = null;
        if (typeof opts.onDone === 'function') opts.onDone();
      };
      src.start(t);
      this.duck(Math.min(7.5, buf.duration + 0.3));
      return true;
    }
  };

  window.Sound = Sound;
})();
