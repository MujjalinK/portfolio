(() => {
  /* ========================================================================
     1. Shared Utilities
     ======================================================================== */

  /** Clamp a numeric value cleanly inside [min, max]. */
  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

  /** Attempt muted autoplay safely without throwing on restricted browsers. */
  const playMuted = (media) => {
    if (!media) return;
    media.muted = true;
    media.play().catch(() => {});
  };

  /**
   * Observe a list of DOM elements with IntersectionObserver and invoke
   * onEntry(entry, observer) for each state change.
   */
  const observeElements = (elements, onEntry, options) => {
    const list = elements instanceof Element ? [elements] : Array.from(elements || []);
    if (!list.length) return null;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => onEntry(entry, observer));
    }, options);

    list.forEach((el) => observer.observe(el));
    return observer;
  };

  /**
   * Copy text to the clipboard using the async Clipboard API, falling back
   * to a temporary textarea selection for restricted origins (e.g., file://).
   */
  const copyToClipboard = async (text) => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to execCommand fallback below.
      }
    }

    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();

    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }

    document.body.removeChild(helper);
    return copied;
  };

  /* ========================================================================
     2. Feature Initializers
     ======================================================================== */

  /** Run the opening loader sequence until fonts/video settle, then reveal hero. */
  function initIntroLoader(heroVideo, prefersReducedMotion) {
    const root = document.documentElement;
    const siteLoader = document.querySelector('.site-loader');
    const loaderPercent = document.getElementById('loader-percent');
    const loaderFill = document.getElementById('loader-fill');
    const hasDeepLink = Boolean(window.location.hash && window.location.hash !== '#home');

    if (prefersReducedMotion || hasDeepLink || !root.classList.contains('is-loading') || !siteLoader) {
      root.classList.remove('is-loading');
      siteLoader?.classList.remove('is-active');
      return;
    }

    siteLoader.classList.add('is-active');

    const MIN_DURATION = 1600;
    const MAX_WAIT = 3400;
    const startTime = performance.now();

    const fontsReady = document.fonts ? document.fonts.ready.catch(() => {}) : Promise.resolve();
    const videoReady = new Promise((resolve) => {
      if (!heroVideo || heroVideo.readyState >= 2) {
        playMuted(heroVideo);
        resolve();
        return;
      }

      const done = () => {
        ['canplay', 'loadeddata', 'error'].forEach((evt) => heroVideo.removeEventListener(evt, done));
        resolve();
      };

      ['canplay', 'loadeddata', 'error'].forEach((evt) => heroVideo.addEventListener(evt, done, { once: true }));
      playMuted(heroVideo);
    });

    let assetsReady = false;
    Promise.all([fontsReady, videoReady]).then(() => {
      assetsReady = true;
    });

    let currentProgress = 0;
    let finishing = false;

    const renderLoader = (progress) => {
      const value = clamp(progress);
      if (loaderPercent) loaderPercent.textContent = `${String(Math.round(value * 100)).padStart(2, '0')}%`;
      if (loaderFill) loaderFill.style.transform = `scaleX(${value.toFixed(4)})`;
    };

    const completeLoader = () => {
      if (finishing) return;
      finishing = true;
      renderLoader(1);

      window.setTimeout(() => {
        siteLoader.classList.add('is-exiting');
        root.classList.remove('is-loading');
        root.classList.add('is-loaded');

        window.setTimeout(() => {
          siteLoader.classList.remove('is-active', 'is-exiting');
        }, 500);
      }, 140);
    };

    const tick = (now) => {
      const elapsed = now - startTime;

      if ((assetsReady && elapsed >= MIN_DURATION) || elapsed >= MAX_WAIT) {
        currentProgress += (1 - currentProgress) * 0.24;
        if (currentProgress >= 0.995) {
          completeLoader();
          return;
        }
        renderLoader(currentProgress);
        window.requestAnimationFrame(tick);
        return;
      }

      const easedMin = 1 - Math.pow(1 - clamp(elapsed / MIN_DURATION), 2.2);
      currentProgress = Math.max(currentProgress, easedMin * 0.94);
      renderLoader(currentProgress);
      window.requestAnimationFrame(tick);
    };

    window.requestAnimationFrame(tick);
  }

  /** Sync active navigation links with scroll position, clicks, and sections. */
  function initNavigation() {
    const navWrapper = document.querySelector('.nav-wrapper');
    const navTargets = document.querySelectorAll('.nav-link[data-section], .nav-cta[data-section]');
    const sections = document.querySelectorAll('main section[id]');

    const setActiveNav = (sectionId) => {
      navTargets.forEach((item) => {
        const isMatch = item.dataset.section === sectionId;
        item.classList.toggle('is-active', isMatch);
        if (isMatch) {
          item.setAttribute('aria-current', 'location');
        } else {
          item.removeAttribute('aria-current');
        }
      });
    };

    const updateNavOnScroll = () => {
      navWrapper?.classList.toggle('is-scrolled', window.scrollY > 56);

      if (window.scrollY < 80) {
        setActiveNav('home');
      } else if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48) {
        setActiveNav('contact');
      }
    };

    navTargets.forEach((item) => {
      item.addEventListener('click', () => {
        if (item.dataset.section) setActiveNav(item.dataset.section);
      });
    });

    if (navTargets.length) {
      observeElements(
        sections,
        (entry) => {
          if (entry.isIntersecting) setActiveNav(entry.target.id);
        },
        { rootMargin: '-38% 0px -48% 0px', threshold: 0 }
      );
    }

    updateNavOnScroll();
    return updateNavOnScroll;
  }

  /** Reveal below-the-fold elements smoothly when they enter the viewport. */
  function initScrollReveal(prefersReducedMotion) {
    const revealElements = document.querySelectorAll('.reveal');
    if (!revealElements.length) return;

    if (prefersReducedMotion) {
      revealElements.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    observeElements(
      revealElements,
      (entry, observer) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
  }

  /** Return a rAF-safe parallax updater for the hero backdrop, if enabled. */
  function initHeroParallax(prefersReducedMotion) {
    const heroBackdrop = document.querySelector('.hero-backdrop');
    if (!heroBackdrop || prefersReducedMotion) return null;

    return () => {
      const offset = clamp(window.scrollY, 0, window.innerHeight * 1.2) * 0.12;
      heroBackdrop.style.setProperty('--parallax-y', `${offset.toFixed(2)}px`);
    };
  }

  /** Batch all scroll-driven updates into one passive rAF-throttled listener. */
  function initScrollCoordinator(handlers) {
    const activeHandlers = handlers.filter(Boolean);
    if (!activeHandlers.length) return;

    let ticking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(() => {
          activeHandlers.forEach((fn) => fn());
          ticking = false;
        });
      },
      { passive: true }
    );
  }

  /** Pause the hero background video offscreen and resume it when visible. */
  function initHeroVideo(heroVideo, prefersReducedMotion) {
    if (!heroVideo) return;
    if (prefersReducedMotion) {
      heroVideo.pause();
      return;
    }

    playMuted(heroVideo);
    observeElements(
      document.querySelector('.hero'),
      (entry) => {
        if (entry.isIntersecting) {
          playMuted(heroVideo);
        } else {
          heroVideo.pause();
        }
      },
      { threshold: 0 }
    );
  }

  /** Wire the one-click email copy button with temporary confirmation feedback. */
  function initCopyEmail() {
    const copyBtn = document.getElementById('copy-email-btn');
    if (!copyBtn) return;

    let resetTimer;
    const defaultLabel = copyBtn.textContent.trim();

    copyBtn.addEventListener('click', async () => {
      const email = copyBtn.dataset.email || 'Mujjalin.K@gmail.com';
      if (!(await copyToClipboard(email))) return;

      copyBtn.textContent = 'Email copied';
      copyBtn.classList.add('is-copied');
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        copyBtn.textContent = defaultLabel;
        copyBtn.classList.remove('is-copied');
      }, 2200);
    });
  }

  /** Initialize looping ambient audio with fade-in/out and autoplay unlock. */
  function initAmbientAudio() {
    const bgMusic = document.getElementById('bg-music');
    const audioToggle = document.getElementById('audio-toggle');
    const audioLabel = document.getElementById('audio-toggle-label');
    if (!bgMusic || !audioToggle) return;

    const TARGET_VOLUME = 0.35;
    const FADE_IN_MS = 3500;
    const FADE_OUT_MS = 320;
    const UNLOCK_EVENTS = ['pointerdown', 'click', 'keydown'];
    const AUDIO_STATES = {
      playing: { ariaLabel: 'Mute background music', label: 'Sound', pressed: true },
      waiting: { ariaLabel: 'Start background music', label: 'Play sound', pressed: false },
      muted: { ariaLabel: 'Unmute background music', label: 'Muted', pressed: false },
    };

    let fadeFrameId = null;
    let userMuted = false;

    const fadeVolume = (from, to, durationMs, onComplete) => {
      if (fadeFrameId !== null) window.cancelAnimationFrame(fadeFrameId);

      const start = performance.now();
      bgMusic.volume = from;

      const step = (now) => {
        const t = clamp((now - start) / durationMs);
        const eased = from < to ? Math.pow(t, 2.2) : 1 - Math.pow(1 - t, 2);
        bgMusic.volume = clamp(from + (to - from) * eased);

        if (t < 1) {
          fadeFrameId = window.requestAnimationFrame(step);
        } else {
          fadeFrameId = null;
          onComplete?.();
        }
      };

      fadeFrameId = window.requestAnimationFrame(step);
    };

    const updateAudioUI = (state) => {
      const config = AUDIO_STATES[state] || AUDIO_STATES.muted;
      audioToggle.classList.toggle('is-playing', state === 'playing');
      audioToggle.classList.toggle('is-waiting', state === 'waiting');
      audioToggle.setAttribute('aria-pressed', String(config.pressed));
      audioToggle.setAttribute('aria-label', config.ariaLabel);
      if (audioLabel) audioLabel.textContent = config.label;
    };

    const handleFirstInteraction = (event) => {
      if (userMuted || audioToggle.contains(event.target)) return;
      setUnlockListeners(false);
      startMusicWithFade();
    };

    const setUnlockListeners = (enabled) => {
      const method = enabled ? 'addEventListener' : 'removeEventListener';
      UNLOCK_EVENTS.forEach((evt) => {
        document[method](evt, handleFirstInteraction, enabled ? { passive: true } : undefined);
      });
    };

    const startMusicWithFade = async () => {
      bgMusic.muted = false;
      const startVol = bgMusic.paused ? 0 : bgMusic.volume;
      bgMusic.volume = startVol;

      try {
        await bgMusic.play();
        updateAudioUI('playing');
        fadeVolume(startVol, TARGET_VOLUME, FADE_IN_MS);
        return true;
      } catch {
        updateAudioUI(userMuted ? 'muted' : 'waiting');
        return false;
      }
    };

    const muteMusicWithFade = () => {
      userMuted = true;
      setUnlockListeners(false);
      updateAudioUI('muted');
      if (!bgMusic.paused) {
        fadeVolume(bgMusic.volume, 0, FADE_OUT_MS, () => bgMusic.pause());
      }
    };

    audioToggle.addEventListener('click', () => {
      const isPlaying = audioToggle.classList.contains('is-playing') && !bgMusic.paused;
      if (isPlaying) {
        muteMusicWithFade();
      } else {
        userMuted = false;
        setUnlockListeners(false);
        startMusicWithFade();
      }
    });

    if (bgMusic.readyState < 2) {
      bgMusic.addEventListener('canplay', () => !userMuted && bgMusic.paused && startMusicWithFade(), { once: true });
    }

    startMusicWithFade().then((started) => {
      if (!started && !userMuted) setUnlockListeners(true);
    });
  }

  /* ========================================================================
     3. Bootstrap
     ======================================================================== */
  function init() {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const heroVideo = document.querySelector('.hero-bg-video');

    initIntroLoader(heroVideo, prefersReducedMotion);
    const updateNavOnScroll = initNavigation();
    const updateParallax = initHeroParallax(prefersReducedMotion);
    initScrollCoordinator([updateNavOnScroll, updateParallax]);
    initScrollReveal(prefersReducedMotion);
    initHeroVideo(heroVideo, prefersReducedMotion);
    initCopyEmail();
    initAmbientAudio();
  }

  init();
})();
