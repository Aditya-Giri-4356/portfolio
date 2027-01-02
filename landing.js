/* ==========================================================================
   Portfolio Landing — dependency-free shell for the editorial portfolio page.
   Renders project / certification / dossier lists, runs the controls
   walkthrough, project preview dialogs and the phone notice, and lazy-loads
   the 3D game only when a visitor actually asks to enter the building.
   ========================================================================== */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const QUERY = new URLSearchParams(window.location.search);
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const IS_COARSE = window.matchMedia('(pointer: coarse)').matches;

  // Phones / small touch screens: the 3D FPS is desktop-first, so we show a
  // "not optimized for phones yet" notice instead of launching the game.
  // Override with ?mobile=1 (force notice) or ?desktop=1 (bypass) for testing.
  const PHONE_UA = /Android.+Mobile|iPhone|iPod|Windows Phone|Mobile Safari/i.test(navigator.userAgent || '');
  const IS_PHONE = !QUERY.has('desktop') && !QUERY.has('shot') && (
    QUERY.get('mobile') === '1'
    || PHONE_UA
    || (IS_COARSE && Math.min(window.screen.width, window.screen.height) <= 900)
  );
  let phoneBypass = false;
  if (IS_PHONE) document.documentElement.classList.add('is-phone-device');

  // Shared with app.js once the game boots, so phone/motion policy lives in one place.
  window.BlacksiteEnv = {
    REDUCED,
    IS_COARSE,
    IS_PHONE,
    isPhone: () => IS_PHONE && !phoneBypass
  };

  const SHOT_PARAM = Number(QUERY.get('shot') || 0);

  const els = {
    landing: $('#portfolioLanding'),
    progressBar: $('#portfolioProgressBar'),
    hero: $('#portfolioHero'),
    seed: $('#landingSeed'),
    projectsList: $('#starterProjectsList'),
    certificationsList: $('#certificationsList'),
    linkedInCards: $('#starterLinkedInCards'),
    controlsStage: $('#controlsStage'),
    stageCounter: $('#stageCounter'),
    stageTag: $('#stageTag'),
    stageCaption: $('#stageCaption'),
    copyStatusText: $('#copyStatusText'),
    launchBtn: $('#landingEnterGameBtn'),
    rerollBtn: $('#landingRerollBtn'),
    caseDialog: $('#caseDialog'),
    caseBar: $('#caseBar'),
    caseStatus: $('#caseStatus'),
    caseBody: $('#caseBody'),
    phoneNotice: $('#phoneNotice'),
    phoneNoticeBrowse: $('#phoneNoticeBrowse'),
    phoneNoticeContinue: $('#phoneNoticeContinue'),
    loader: $('#launchLoader'),
    loaderLabel: $('#launchLoaderLabel'),
    loaderPct: $('#launchLoaderPct'),
    loaderBar: $('#launchLoaderBar')
  };

  /* ------------------------------------------------------------------------
     Tiny UI tap (same 660→420 Hz sine blip as the in-game UI; zero fetches)
     ------------------------------------------------------------------------ */
  let audioCtx = null;
  function soundMuted() {
    try { return localStorage.getItem('blacksite-sound') === 'off'; } catch (_) { return false; }
  }
  function tap() {
    if (soundMuted()) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const t = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.04);
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    } catch (_) {}
  }

  /* ------------------------------------------------------------------------
     Top-layer dialog helpers (mirrors app.js so closing motion is identical)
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

  for (const d of [els.caseDialog, els.phoneNotice]) {
    if (!d) continue;
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      closeTopLayer(d);
    });
  }
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    const id = btn.getAttribute('data-close-dialog');
    if (id !== 'caseDialog' && id !== 'phoneNotice') return;
    btn.addEventListener('click', () => closeTopLayer(document.getElementById(id)));
  });

  /* ------------------------------------------------------------------------
     Landing rendering (projects, certifications, LinkedIn dossiers)
     ------------------------------------------------------------------------ */
  function openPreviewCase(projectId) {
    const D = window.Dungeon || {};
    const projects = D.PROJECTS || [];
    const p = projects.find((item) => item.id === projectId)
      || (D.FLOOR2_DOSSIERS || []).find((item) => item.id === projectId);
    if (!p || !els.caseDialog) return;
    tap();
    els.caseDialog.style.setProperty('--case-accent', p.accent);
    els.caseBar.style.setProperty('--case-accent', p.accent);
    els.caseStatus.textContent = p.status;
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
        <button class="btn btn--ink" type="button" id="resumeFromCaseBtn">Back to portfolio</button>
      </div>
    `;
    const resumeBtn = $('#resumeFromCaseBtn', els.caseBody);
    if (resumeBtn) resumeBtn.addEventListener('click', () => closeTopLayer(els.caseDialog));
    els.caseDialog.showModal();
  }

  function setActiveControlStep(stepNum) {
    const idxStr = String(stepNum);
    if (els.controlsStage) els.controlsStage.dataset.activeStep = idxStr;
    if (els.landing && els.landing.classList.contains('is-in-controls')) {
      els.landing.dataset.stepTheme = idxStr;
    } else if (els.landing) {
      delete els.landing.dataset.stepTheme;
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

  function renderLanding() {
    const D = window.Dungeon || {};
    const projects = D.PROJECTS || [];
    if (els.projectsList && projects.length) {
      els.projectsList.innerHTML = projects.map((p) => {
        const primaryLink = p.links[0];
        const topStack = p.stack.slice(0, 3).join(', ');
        return `
          <li class="p-proj-row">
            <div class="p-proj-row__main">
              <div class="p-proj-row__top">
                <span class="p-proj-row__dot" style="background:${p.accent}"></span>
                <span class="p-proj-row__title">${p.name}</span>
                <span class="p-proj-row__stack">${topStack}</span>
              </div>
              <p class="p-proj-row__sub">${p.tagline}</p>
            </div>
            <div class="p-proj-row__actions">
              ${primaryLink ? `<a class="p-flow-cta" href="${primaryLink.href}" target="_blank" rel="noopener noreferrer">Open</a>` : ''}
              <button class="p-flow-cta p-flow-cta--amber" type="button" data-preview-id="${p.id}">Inspect</button>
            </div>
          </li>
        `;
      }).join('');
      els.projectsList.querySelectorAll('[data-preview-id]').forEach((btn) => {
        btn.addEventListener('click', () => openPreviewCase(btn.getAttribute('data-preview-id')));
      });
    }

    document.querySelectorAll('[data-preview-security]').forEach((btn) => {
      btn.addEventListener('click', () => openPreviewCase(btn.getAttribute('data-preview-security')));
    });

    if (els.certificationsList && D.CERTIFICATIONS) {
      els.certificationsList.innerHTML = D.CERTIFICATIONS.map((c) => `
        <li class="p-cert-row">
          <div class="p-cert-row__main">
            <div class="p-cert-row__top">
              <span class="p-cert-row__title">${c.title}</span>
              <span class="p-cert-row__issuer">${c.issuer}</span>
            </div>
            <p class="p-cert-row__meta">${c.date} · Credential ID ${c.credentialId}${c.skills && c.skills.length ? ` · Skills: ${c.skills.join(', ')}` : ''}</p>
          </div>
          <div class="p-cert-row__action">
            ${c.url ? `<a class="p-flow-cta p-flow-cta--amber" href="${c.url}" target="_blank" rel="noopener noreferrer">Show credential</a>` : `<span class="p-cert-row__verified">Verified ID</span>`}
          </div>
        </li>
      `).join('');
    }

    if (els.linkedInCards && D.FLOOR2_DOSSIERS) {
      els.linkedInCards.innerHTML = D.FLOOR2_DOSSIERS.slice(0, 4).map((d) => {
        const lk = d.links[0];
        return `
          <article class="p-dossier-entry">
            <div class="p-dossier-entry__head">
              <span class="p-dossier-entry__title">${d.name}</span>
              <span class="p-dossier-entry__status">${d.sub}</span>
            </div>
            <p>${d.tagline}</p>
            <div class="p-dossier-entry__foot">
              <span class="p-proj-row__stack">${d.stack.slice(0, 3).join(', ')}</span>
              ${lk ? `<a class="p-panel-link" href="${lk.href}" target="_blank" rel="noopener noreferrer">LinkedIn</a>` : ''}
            </div>
          </article>
        `;
      }).join('');
    }

    // One-by-one control step reveal observer inside scrollable #portfolioLanding
    const steps = [...document.querySelectorAll('#controlsStepsList .control-step')];
    if (els.landing && steps.length && 'IntersectionObserver' in window) {
      const obs = new IntersectionObserver((entries) => {
        let best = null;
        for (const en of entries) {
          if (en.isIntersecting && (!best || en.intersectionRatio > best.intersectionRatio)) best = en;
        }
        if (best) setActiveControlStep(best.target.dataset.step || '1');
      }, {
        root: els.landing,
        rootMargin: '-28% 0px -36% 0px',
        threshold: [0.15, 0.45, 0.75]
      });
      steps.forEach((st) => obs.observe(st));
    }

    document.querySelectorAll('[data-jump-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tap();
        const n = btn.getAttribute('data-jump-step') || '1';
        setActiveControlStep(n);
        const target = document.querySelector(`.control-step[data-step="${n}"]`);
        if (target) target.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'center' });
      });
    });

    // Scroll progress bar fallback + isolate navbar away when inside dedicated Controls viewports
    const controlsSec = $('#controlsSection');
    const syncScrollState = () => {
      if (!els.landing) return;
      if (els.progressBar && (!CSS.supports || !CSS.supports('animation-timeline: scroll()'))) {
        const max = Math.max(1, els.landing.scrollHeight - els.landing.clientHeight);
        const pct = clamp(els.landing.scrollTop / max, 0, 1);
        els.progressBar.style.transform = `scaleX(${pct})`;
      }
      if (controlsSec) {
        const r = controlsSec.getBoundingClientRect();
        const inControls = r.top <= window.innerHeight * 0.28 && r.bottom >= window.innerHeight * 0.55;
        els.landing.classList.toggle('is-in-controls', inControls);
        if (inControls && els.controlsStage) {
          els.landing.dataset.stepTheme = els.controlsStage.dataset.activeStep || '1';
        } else {
          delete els.landing.dataset.stepTheme;
        }
      }
    };
    if (els.landing) {
      els.landing.addEventListener('scroll', syncScrollState, { passive: true });
      syncScrollState();
    }

    // One-click clipboard contact helpers
    document.querySelectorAll('[data-copy-text]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        tap();
        const text = btn.getAttribute('data-copy-text') || '';
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
          }
          if (els.copyStatusText) els.copyStatusText.textContent = `Copied: ${text}`;
        } catch (_) {
          if (els.copyStatusText) els.copyStatusText.textContent = text;
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
     Phone notice
     ------------------------------------------------------------------------ */
  function openPhoneNotice() {
    if (!els.phoneNotice) return;
    tap();
    if (!els.phoneNotice.open) els.phoneNotice.showModal();
    if (els.phoneNoticeBrowse) els.phoneNoticeBrowse.focus({ preventScroll: true });
  }

  if (els.phoneNoticeBrowse) {
    els.phoneNoticeBrowse.addEventListener('click', () => {
      tap();
      if (els.phoneNotice) els.phoneNotice.close();
      const target = document.getElementById('starterProjects');
      if (!target) return;
      // Wait a frame so the dialog's focus-return to the launch button can't yank the scroll back
      requestAnimationFrame(() => {
        // 'instant' (not 'auto'): CSS scroll-behavior is smooth here, and a smooth scroll
        // across the whole landing takes seconds and gets interrupted by focus restoration
        target.scrollIntoView({ behavior: 'instant', block: 'start' });
        const heading = document.getElementById('starterProjectsTitle');
        if (heading) {
          heading.setAttribute('tabindex', '-1');
          heading.focus({ preventScroll: true });
        }
      });
    });
  }
  if (els.phoneNoticeContinue) {
    els.phoneNoticeContinue.addEventListener('click', () => {
      tap();
      phoneBypass = true;
      if (els.phoneNotice) els.phoneNotice.close();
      launchGame();
    });
  }

  /* ------------------------------------------------------------------------
     Seed shown on the landing (passed to the game on launch)
     ------------------------------------------------------------------------ */
  let landingSeed = (Math.floor(Math.random() * 0xffff) + 0x1000) & 0xffff;
  function paintSeed() {
    if (els.seed) els.seed.textContent = `FL1 #${landingSeed.toString(16).toUpperCase().padStart(4, '0')}`;
    window.BlacksiteEnv.landingSeed = landingSeed;
  }
  paintSeed();

  if (els.rerollBtn) {
    els.rerollBtn.addEventListener('click', () => {
      // Once the game is loaded it owns the button and rebuilds the real floorplan.
      if (window.BlacksiteGame) return;
      tap();
      landingSeed = (Math.floor(Math.random() * 0xffff) + 0x1000) & 0xffff;
      paintSeed();
    });
  }

  /* ------------------------------------------------------------------------
     On-demand game boot + loading state
     ------------------------------------------------------------------------ */
  let gameLaunching = false;
  let launchUiActive = false;
  let launchScript = null;
  let bootPromise = null;
  let shownPct = 0;
  let launchLabel = 'Launching building';

  function setLaunchProgress(pct, label) {
    if (!els.loader) return;
    shownPct = Math.max(shownPct, clamp(Math.round(pct), 0, 100));
    els.loader.hidden = false;
    els.loader.classList.remove('is-error');
    if (els.loaderBar) els.loaderBar.style.transform = `scaleX(${shownPct / 100})`;
    if (els.loaderPct) els.loaderPct.textContent = `${shownPct}%`;
    if (label) {
      launchLabel = label;
      if (els.loaderLabel) els.loaderLabel.textContent = label;
    }
  }

  function resetLaunchUi() {
    launchUiActive = false;
    shownPct = 0;
    if (els.loader) els.loader.hidden = true;
    if (els.launchBtn) {
      els.launchBtn.disabled = false;
      els.launchBtn.removeAttribute('aria-busy');
      els.launchBtn.textContent = 'Launch interactive building';
    }
  }

  function loadGameScript() {
    if (window.BlacksiteGame) return Promise.resolve(window.BlacksiteGame);
    if (bootPromise) return bootPromise;
    bootPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.type = 'module';
      s.src = 'vendor/three-esm/boot.js?v=6';
      launchScript = s;
      s.onload = () => {
        Promise.resolve(window.BlacksiteBoot).then((api) => {
          if (api) resolve(api);
          else reject(new Error('Game boot did not finish'));
        }, reject);
      };
      s.onerror = () => reject(new Error('Could not load the game engine'));
      document.head.appendChild(s);
    }).catch((err) => {
      bootPromise = null;
      if (launchScript && launchScript.parentNode) launchScript.parentNode.removeChild(launchScript);
      launchScript = null;
      throw err;
    });
    return bootPromise;
  }

  async function launchGame() {
    if (gameLaunching) return;
    if (window.BlacksiteGame) {
      if (SHOT_PARAM >= 1 && SHOT_PARAM <= 6) return;
      window.BlacksiteGame.enterFromLanding();
      return;
    }
    gameLaunching = true;
    launchUiActive = true;
    shownPct = 0;
    setLaunchProgress(bootState.pct || 8, bootState.label || 'Loading engine');
    if (els.launchBtn) {
      els.launchBtn.disabled = true;
      els.launchBtn.setAttribute('aria-busy', 'true');
      els.launchBtn.textContent = 'Loading building…';
    }
    try {
      const game = await loadGameScript();
      if (SHOT_PARAM >= 1 && SHOT_PARAM <= 6) {
        gameLaunching = false;
        resetLaunchUi();
        return;
      }
      if (game.setLaunchSeed) game.setLaunchSeed(landingSeed);
      setLaunchProgress(100, 'Opening the doors');
      game.enterFromLanding();
      setTimeout(resetLaunchUi, 1100);
      gameLaunching = false;
    } catch (err) {
      console.warn('[portfolio] Game launch failed:', err);
      gameLaunching = false;
      launchUiActive = false;
      if (els.loader) {
        els.loader.hidden = false;
        els.loader.classList.add('is-error');
      }
      if (els.loaderLabel) els.loaderLabel.textContent = 'The building failed to load. Check your connection and try again.';
      if (els.launchBtn) {
        els.launchBtn.disabled = false;
        els.launchBtn.removeAttribute('aria-busy');
        els.launchBtn.textContent = 'Try launching again';
      }
    }
  }

  if (els.launchBtn) {
    els.launchBtn.addEventListener('click', () => {
      tap();
      if (IS_PHONE && !phoneBypass) {
        openPhoneNotice();
        return;
      }
      launchGame();
    });
  }

  const bootState = { pct: 0, label: '' };
  window.addEventListener('blacksite:boot', (e) => {
    const d = e.detail || {};
    if (typeof d.pct === 'number') bootState.pct = Math.max(bootState.pct, d.pct);
    if (d.label) bootState.label = d.label;
    if (!launchUiActive) return;
    setLaunchProgress(bootState.pct || shownPct, bootState.label);
  });

  // Warm the engine only when a desktop visitor shows clear intent (short hover dwell / keyboard focus)
  let hoverTimer = 0;
  function warmOnIntent() {
    if (IS_PHONE && !phoneBypass) return;
    if (window.BlacksiteGame || bootPromise) return;
    loadGameScript().catch(() => {});
  }
  if (els.launchBtn) {
    els.launchBtn.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(warmOnIntent, 140);
    });
    els.launchBtn.addEventListener('pointerleave', () => clearTimeout(hoverTimer));
    els.launchBtn.addEventListener('focus', warmOnIntent);
  }

  // Cache static assets for near-instant repeat visits (GitHub Pages ships only max-age=600)
  if ('serviceWorker' in navigator) {
    const registerSw = () => {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
    };
    if (document.readyState === 'complete') registerSw();
    else window.addEventListener('load', registerSw, { once: true });
  }

  renderLanding();

  // Dev bookmark shots (?shot=1..6) need the game straight away
  if (SHOT_PARAM >= 1 && SHOT_PARAM <= 6) launchGame();
})();
