/* ==========================================================================
   THE UNKNOWN MESSAGE - script.js
   State machine:
   BOOT -> INTRO -> ENVELOPE -> ENVELOPE_FADE -> PAPER_FADE -> MIRROR_SLIDE ->
   OPENING_TYPE -> ADULT_REVEAL -> SECOND_TYPE -> LOOK_CLOSER ->
   (MEMORY -> LOOK_CLOSER) x3 -> MEMORY -> FINAL_MIRROR -> FINAL_TYPE ->
   RESETTING -> INTRO ...
   ========================================================================== */
(() => {
    'use strict';

    /* ----------------------------------------------------------------------
       Helpers
       ---------------------------------------------------------------------- */
    const $ = (sel, root = document) => root.querySelector(sel);
    const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
    const nextFrame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const pad2 = (n) => (n < 10 ? '0' + n : '' + n);
    const fmtTime = (t) => {
        if (!isFinite(t) || t < 0) t = 0;
        return Math.floor(t / 60) + ':' + pad2(Math.floor(t % 60));
    };
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let embersStarted = false;

    /* ----------------------------------------------------------------------
       Element references
       ---------------------------------------------------------------------- */
    const el = {};
    [
        'stage', 'soundToggle',
        'intro', 'introLine1', 'introLine2',
        'envelopeScene', 'envelopeWrap', 'envelope', 'sealBurst', 'sealBtn', 'envelopeHint',
        'letterScene', 'paperStage', 'paper', 'paperContent', 'mirrorStatic', 'mirrorSurface', 'mirrorImage',
        'letterRight', 'letterCopy', 'typedText', 'lookDock', 'lookBtn', 'lookHint',
        'finalQuoteScene', 'finalQuoteText',
        'portal', 'portalShade', 'cinema', 'cinemaStage', 'cinemaVideo', 'cinemaCanvas', 'cinemaHead', 'cinemaTitle', 'cinemaLoader',
        'cinemaTap', 'cinemaMissing', 'missingTitle', 'missingFile', 'missingContinue', 'cinemaBar',
        'cinemaPlay', 'cinemaCur', 'cinemaSeek', 'cinemaDur', 'cinemaMute', 'skipMemory', 'embers'
    ].forEach((id) => { el[id] = document.getElementById(id); });

    /* ----------------------------------------------------------------------
       Content - original English copy.
       Intro: the two original typed lines only (no image/portrait).
       Letter: all story messages type beside the mirror in #typedText.
       Memories: 1.mp4, 2.mp4, 3.mp4, 4.mp4, 5.mp4 in that order.
       Final: Young Itachi + the final two-part message, then everything on
       the paper evaporates, the paper evaporates, a bold closing line is
       shown centered on the page, and the experience resets to the intro.
       ---------------------------------------------------------------------- */
    const LINE_1 = 'A message has been sent...';
    const LINE_2 = 'There is a memory you tried to forget...';
    const LEAD_IN = 'Some memories are hidden beneath the surface.';
    const FIRST_HINT = 'Step through the mirror';

    const ADULT_SRC = 'photo/Itachi.png';
    const YOUNG_SRC = 'photo/YOUNG ITATCHI.png';

    const SCENES = [
        {
            file: 'video/1.mp4',
            numeral: 'I',
            title: 'Brothers',
            caption: 'Before he became a name feared by many, he was simply an older brother.',
            nextHint: 'Look closer \u2014 enter the Uchiha Clan'
        },
        {
            file: 'video/2.mp4',
            numeral: 'II',
            title: 'The Sacrifice',
            caption: 'A clan carries its name like a blade. When duty and love pull in opposite directions, silence becomes the heaviest duty. That night everything he loved became a memory.',
            nextHint: 'Look closer \u2014 face the enemy'
        },
        {
            file: 'video/3.mp4',
            numeral: 'III',
            title: 'The pain',
            caption: 'To Sasuke he was no longer his brother, he was the enemy.',
            nextHint: ''
        },
        {
            file: 'video/4.mp4',
            numeral: 'IV',
            title: 'The regret',
            caption: 'The truth does not arrive gently. It waits until everything you believed has fallen quiet, then asks you to look again. It changed the way Sasuke remembered everything.',
            nextHint: 'Look closer \u2014 uncover the truth'
        },
        {
            file: 'video/5.mp4',
            numeral: 'V',
            title: 'The realization',
            caption: [
                'For the first time, Sasuke saw his brother for who he truly was...',
                'not a monster, but a hero...',
                'who had silently carried the weight of the world.'
            ],
            nextHint: 'Look closer \u2014 uncover the truth'
        },
        {
            caption: [
                'Before the choice, before the pain...',
                'He was just a child...',
                'who wanted to protect the people he loved.'
            ],
            nextHint: ''
        },
    ];
/*المفروض ال5 سطور الجايين يظهروا زي اول حاجة اللي هي في الانترو*/
    const QUOTE = {
        main: 'Sometimes, to understand a person, it is not enough to see what they did;',
        accent: ' you must look at what they hid behind it.'
    };
    const QUOTE_TEXT = QUOTE.main + QUOTE.accent;

    /* ----------------------------------------------------------------------
       Procedural sound: ambient drone + SFX + keyboard-style typing clicks
       (Web Audio, no audio files). Nothing is created until the first user
       gesture (seal click / key / tap).
       ---------------------------------------------------------------------- */
    const Sound = (() => {
        let ctx = null;
        let master = null;
        let muted = false;
        let noiseBuffer = null;
        let tickLast = 0;
        let ambientOn = false;

        function makeNoise() {
            const len = Math.floor(ctx.sampleRate * 2.5);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const d = buf.getChannelData(0);
            let last = 0;
            for (let i = 0; i < len; i++) {
                const white = Math.random() * 2 - 1;
                last = (last + 0.02 * white) / 1.02;
                d[i] = (white * 0.5 + last * 2.4) * 0.35;
            }
            return buf;
        }

        function startAmbient() {
            const t = ctx.currentTime;

            // deep crimson drone
            const droneGain = ctx.createGain();
            droneGain.gain.value = 0.0001;
            droneGain.gain.setTargetAtTime(0.085, t + 0.1, 1.6);
            droneGain.connect(master);
            const droneLp = ctx.createBiquadFilter();
            droneLp.type = 'lowpass';
            droneLp.frequency.value = 190;
            droneLp.Q.value = 0.7;
            droneLp.connect(droneGain);
            [55, 55.35, 82.41].forEach((f, idx) => {
                const o = ctx.createOscillator();
                o.type = idx === 2 ? 'sine' : 'sawtooth';
                o.frequency.value = f;
                const g = ctx.createGain();
                g.gain.value = idx === 2 ? 0.5 : 0.22;
                o.connect(g);
                g.connect(droneLp);
                o.start(t);
            });
            const lfo = ctx.createOscillator();
            lfo.frequency.value = 0.06;
            const lfoG = ctx.createGain();
            lfoG.gain.value = 70;
            lfo.connect(lfoG);
            lfoG.connect(droneLp.frequency);
            lfo.start(t);

            // melancholic A-minor pad
            const padGain = ctx.createGain();
            padGain.gain.value = 0.0001;
            padGain.gain.setTargetAtTime(0.05, t + 0.3, 2.4);
            padGain.connect(master);
            const padLp = ctx.createBiquadFilter();
            padLp.type = 'lowpass';
            padLp.frequency.value = 520;
            padLp.Q.value = 0.5;
            padLp.connect(padGain);
            [164.81, 220.0, 261.63, 329.63].forEach((f, idx) => {
                const o = ctx.createOscillator();
                o.type = 'triangle';
                o.frequency.value = f;
                o.detune.value = idx % 2 ? 5 : -5;
                const g = ctx.createGain();
                g.gain.value = [0.34, 0.26, 0.17, 0.1][idx];
                o.connect(g);
                g.connect(padLp);
                o.start(t);
            });
            const lfo2 = ctx.createOscillator();
            lfo2.frequency.value = 0.045;
            const lfo2G = ctx.createGain();
            lfo2G.gain.value = 150;
            lfo2.connect(lfo2G);
            lfo2G.connect(padLp.frequency);
            lfo2.start(t);

            // distant wind
            const wind = ctx.createBufferSource();
            wind.buffer = noiseBuffer;
            wind.loop = true;
            const bp = ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 380;
            bp.Q.value = 0.55;
            const wg = ctx.createGain();
            wg.gain.value = 0.035;
            wind.connect(bp);
            bp.connect(wg);
            wg.connect(master);
            wind.start(t);
            const lfo3 = ctx.createOscillator();
            lfo3.frequency.value = 0.05;
            const lfo3G = ctx.createGain();
            lfo3G.gain.value = 0.018;
            lfo3.connect(lfo3G);
            lfo3G.connect(wg.gain);
            lfo3.start(t);
        }

        function ensure() {
            if (ctx) {
                if (ctx.state === 'suspended') ctx.resume().catch(() => {});
                return true;
            }
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return false;
            try { ctx = new AC(); } catch (e) { ctx = null; return false; }
            master = ctx.createGain();
            master.gain.value = muted ? 0.0001 : 1;
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -18;
            comp.ratio.value = 4;
            master.connect(comp);
            comp.connect(ctx.destination);
            noiseBuffer = makeNoise();
            if (!ambientOn) {
                ambientOn = true;
                startAmbient();
            }
            return true;
        }

        function tone(o) {
            if (!ensure()) return;
            const { freq = 220, freqEnd = null, type = 'sine', dur = 0.5, gain = 0.1, attack = 0.012, delay = 0, lowpass = null } = o;
            const t0 = ctx.currentTime + delay;
            const osc = ctx.createOscillator();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, t0);
            if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            let node = osc;
            if (lowpass) {
                const f = ctx.createBiquadFilter();
                f.type = 'lowpass';
                f.frequency.value = lowpass;
                node.connect(f);
                node = f;
            }
            node.connect(g);
            g.connect(master);
            osc.start(t0);
            osc.stop(t0 + dur + 0.06);
        }

        function noise(o) {
            if (!ensure()) return;
            const { dur = 0.5, gain = 0.1, f0 = 800, f1 = null, q = 0.8, type = 'bandpass', attack = 0.02, delay = 0 } = o;
            const t0 = ctx.currentTime + delay;
            const src = ctx.createBufferSource();
            src.buffer = noiseBuffer;
            src.loop = true;
            const f = ctx.createBiquadFilter();
            f.type = type;
            f.frequency.setValueAtTime(f0, t0);
            f.Q.value = q;
            if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            src.connect(f);
            f.connect(g);
            g.connect(master);
            src.start(t0, Math.random() * 1.5);
            src.stop(t0 + dur + 0.06);
        }

        return {
            ensure,
            isMuted: () => muted,
            setMuted(m) {
                muted = !!m;
                if (master && ctx) master.gain.setTargetAtTime(muted ? 0.0001 : 1, ctx.currentTime, 0.08);
            },
            /* Keyboard key click: short sharp noise tick + plastic tap + a low
               thock. Every typed character gets its own slightly randomised
               click (soft = quieter, used for the final message and quote). */
            tick(soft) {
                if (!ctx || ctx.state !== 'running' || muted) return;
                const now = performance.now();
                if (now - tickLast < 20) return;
                tickLast = now;
                const g = soft ? 0.66 : 1;
                const hi = 3000 + Math.random() * 2100;
                noise({ dur: 0.024 + Math.random() * 0.012, gain: 0.085 * g, f0: hi, f1: hi * 0.52, type: 'bandpass', q: 2.4, attack: 0.001 });
                tone({ freq: 860 + Math.random() * 520, freqEnd: 300 + Math.random() * 140, type: 'triangle', dur: 0.028, gain: 0.032 * g, attack: 0.001 });
                if (Math.random() < 0.55) {
                    tone({ freq: 140 + Math.random() * 70, freqEnd: 68, type: 'sine', dur: 0.055, gain: 0.055 * g, attack: 0.002 });
                }
            },
            press() {
                tone({ freq: 170, freqEnd: 90, type: 'triangle', dur: 0.14, gain: 0.16, attack: 0.003 });
                noise({ dur: 0.09, gain: 0.05, f0: 1400, type: 'highpass', attack: 0.002 });
            },
            seal() {
                tone({ freq: 78, freqEnd: 38, type: 'sine', dur: 0.85, gain: 0.5, attack: 0.006 });
                noise({ dur: 0.35, gain: 0.22, f0: 420, f1: 120, type: 'lowpass', q: 0.8 });
                [659.25, 880, 1318.5].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 2.2, gain: 0.055 / (i + 1), attack: 0.02, delay: 0.05 + i * 0.07 }));
            },
            rise() {
                noise({ dur: 1.7, gain: 0.11, f0: 260, f1: 1500, q: 1.1, attack: 0.6 });
                tone({ freq: 110, freqEnd: 196, type: 'sine', dur: 1.6, gain: 0.07, attack: 0.5 });
            },
            unfold() {
                noise({ dur: 0.9, gain: 0.12, f0: 1700, f1: 520, q: 0.9, attack: 0.05 });
                noise({ dur: 0.5, gain: 0.07, f0: 3200, f1: 1400, q: 1.4, attack: 0.03, delay: 0.25 });
            },
            mirror() {
                noise({ dur: 1.6, gain: 0.08, f0: 600, f1: 3600, q: 1.2, attack: 0.5 });
                [523.25, 783.99, 1046.5, 1567.98].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 2.8, gain: 0.06 / (1 + i * 0.35), attack: 0.04, delay: i * 0.09 }));
            },
            whooshUp() {
                noise({ dur: 2.3, gain: 0.13, f0: 180, f1: 2600, q: 0.7, attack: 0.9 });
                tone({ freq: 82, freqEnd: 164, type: 'sawtooth', dur: 2.2, gain: 0.05, attack: 0.8, lowpass: 420 });
            },
            whooshDown() {
                noise({ dur: 2.1, gain: 0.12, f0: 2400, f1: 160, q: 0.7, attack: 0.2 });
                tone({ freq: 164, freqEnd: 72, type: 'sawtooth', dur: 2.2, gain: 0.05, attack: 0.2, lowpass: 420 });
            },
            paper() {
                noise({ dur: 0.75, gain: 0.14, f0: 1500, f1: 420, q: 0.8, attack: 0.04 });
                noise({ dur: 0.4, gain: 0.07, f0: 4200, f1: 2200, q: 1.6, attack: 0.02, delay: 0.18 });
            },
            paperLow() {
                noise({ dur: 1.1, gain: 0.1, f0: 520, f1: 170, q: 0.8, attack: 0.25 });
                tone({ freq: 98, freqEnd: 55, type: 'sine', dur: 1.2, gain: 0.16, attack: 0.05, delay: 0.5 });
            },
            chime() {
                [659.25, 987.77, 1318.51, 1975.53].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 3, gain: 0.055 / (1 + i * 0.3), attack: 0.03, delay: i * 0.13 }));
            },
            finale() {
                [110, 164.81, 220, 261.63, 329.63, 440].forEach((f, i) => tone({ freq: f, type: i < 2 ? 'triangle' : 'sine', dur: 7.5, gain: 0.075 / (1 + i * 0.25), attack: 1.4, delay: i * 0.12 }));
                noise({ dur: 3.2, gain: 0.045, f0: 500, f1: 2400, q: 0.8, attack: 1.2 });
            }
        };
    })();

    /* ----------------------------------------------------------------------
       State
       ---------------------------------------------------------------------- */
    let state = 'BOOT';
    function setState(s) {
        state = s;
        el.stage.dataset.state = s;
    }

    let nextScene = 0;        // which story scene LOOK CLOSER will handle next
    let currentScene = 0;     // memory currently loaded in the viewer
    let revealPending = true; // first LOOK CLOSER reveals Adult Itachi + caption 0
    let memBusy = false;
    let lookBusy = false;
    let sealing = false;
    let finishing = false;
    let endingRunning = false;
    let introSkip = false;
    let introActive = false;
    let videoMissing = false;
    let videoEnded = false;
    let seeking = false;
    let memToken = 0;

    /* ----------------------------------------------------------------------
       Sound toggle (always reachable)
       ---------------------------------------------------------------------- */
    function syncSoundUI() {
        const m = Sound.isMuted();
        el.soundToggle.setAttribute('aria-pressed', m ? 'true' : 'false');
        el.soundToggle.setAttribute('aria-label', m ? 'Unmute sound' : 'Mute sound');
        el.soundToggle.title = m ? 'Sound off - click to unmute' : 'Sound on - click to mute';
        el.cinemaMute.classList.toggle('is-muted', m);
        el.cinemaMute.setAttribute('aria-label', m ? 'Unmute sound' : 'Mute sound');
        el.cinemaVideo.muted = m;
    }
    function toggleSound() {
        Sound.ensure();
        Sound.setMuted(!Sound.isMuted());
        syncSoundUI();
        try { el.cinemaVideo.muted = Sound.isMuted(); } catch (e) {}
    }
    el.soundToggle.addEventListener('click', toggleSound);
    el.cinemaMute.addEventListener('click', toggleSound);

    /* ----------------------------------------------------------------------
       Embers canvas
       ---------------------------------------------------------------------- */
    function initEmbers() {
        if (embersStarted) return;
        embersStarted = true;
        const c = el.embers;
        if (!c) return;
        const g = c.getContext('2d');
        if (!g) return;
        let w = 0, h = 0, parts = [], rafId = 0, running = false, last = 0;

        function spawn(init) {
            return {
                x: Math.random() * w,
                y: init ? Math.random() * h : h + 10 + Math.random() * 40,
                r: 0.7 + Math.random() * 2.1,
                vy: 14 + Math.random() * 30,
                vx: -10 + Math.random() * 20,
                a: 0.12 + Math.random() * 0.5,
                ph: Math.random() * Math.PI * 2,
                sp: 0.4 + Math.random() * 1.2,
                hue: Math.random() < 0.68 ? '201,163,106' : '196,52,44'
            };
        }
        function populate() {
            const n = reduceMotion ? 14 : Math.round(clamp((w * h) / 42000, 18, 56));
            parts = [];
            for (let i = 0; i < n; i++) parts.push(spawn(true));
        }
        function size() {
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            w = c.clientWidth || window.innerWidth;
            h = c.clientHeight || window.innerHeight;
            c.width = Math.max(1, Math.floor(w * dpr));
            c.height = Math.max(1, Math.floor(h * dpr));
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        function frame(ts) {
            if (!running) return;
            const dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
            last = ts;
            g.clearRect(0, 0, w, h);
            for (const p of parts) {
                p.ph += dt * p.sp;
                p.y -= p.vy * dt;
                p.x += (p.vx + Math.sin(p.ph) * 12) * dt;
                if (p.y < -14 || p.x < -24 || p.x > w + 24) Object.assign(p, spawn(false));
                const flick = 0.55 + 0.45 * Math.sin(p.ph * 2.3);
                const rad = p.r * 5;
                const grad = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
                grad.addColorStop(0, 'rgba(' + p.hue + ',' + (p.a * flick).toFixed(3) + ')');
                grad.addColorStop(0.42, 'rgba(' + p.hue + ',' + (p.a * flick * 0.32).toFixed(3) + ')');
                grad.addColorStop(1, 'rgba(' + p.hue + ',0)');
                g.fillStyle = grad;
                g.beginPath();
                g.arc(p.x, p.y, rad, 0, Math.PI * 2);
                g.fill();
            }
            rafId = requestAnimationFrame(frame);
        }
        function start() {
            if (running) return;
            running = true;
            last = performance.now();
            rafId = requestAnimationFrame(frame);
        }
        function stop() {
            running = false;
            cancelAnimationFrame(rafId);
        }
        window.addEventListener('resize', () => { size(); populate(); });
        document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
        size();
        populate();
        start();
    }

    /* ----------------------------------------------------------------------
       Typewriter
       ---------------------------------------------------------------------- */
    async function typeText(node, text, opts = {}) {
        const { cps = 30, jitter = 0.3, shouldSkip = null, onChar = null, append = false } = opts;
        if (!append) node.textContent = '';
        let i = 0;
        while (i < text.length) {
            if (shouldSkip && shouldSkip()) {
                node.textContent = (append ? node.textContent : '') + text;
                if (onChar) onChar(true);
                return true;
            }
            const ch = text[i];
            node.textContent += ch;
            i++;
            if (onChar) onChar(false);
            let mul = 1 + (Math.random() - 0.5) * jitter * 2;
            if ('.!?'.indexOf(ch) !== -1) mul = 6.5;
            else if (',;:'.indexOf(ch) !== -1) mul = 3.4;
            else if (ch === '\u2014') mul = 2.6;
            else if (ch === ' ') mul = 0.5;
            await sleep(Math.max(6, (1000 / cps) * mul));
        }
        return true;
    }

    /* Each entry in SCENES[i].caption may be one string or an array of lines.
       Arrays are typed one line at a time with a short pause between them,
       and each line is written on its own line (never beside the previous one). */
    function captionLines(scene) {
        const c = scene && scene.caption;
        if (Array.isArray(c)) return c.filter((line) => typeof line === 'string' && line.length);
        return c ? [String(c)] : [];
    }

    async function typeCaptionLines(node, lines, opts = {}) {
        const { cps = 30, jitter = 0.25, linePause = 750, onChar = null } = opts;
        for (let i = 0; i < lines.length; i++) {
            if (i > 0) {
                node.textContent += '\n';
                await sleep(linePause);
            }
            await typeText(node, lines[i], { cps, jitter, append: i > 0, onChar });
        }
    }

    function waitForAssets() {
        return new Promise((resolve) => {
            let done = false;
            const finish = () => { if (!done) { done = true; resolve(); } };
            if (document.readyState === 'complete') finish();
            else window.addEventListener('load', finish, { once: true });
            const fonts = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
            fonts.then(() => sleep(80)).then(finish).catch(finish);
            setTimeout(finish, 3200);
        });
    }

    /* ----------------------------------------------------------------------
       Intro - the two exact opening lines, typed, centered, held, faded.
       Original text, background, timing, transitions and click/key skip.
       No image or portrait is shown in the intro.
       ---------------------------------------------------------------------- */
    function resetIntroUI() {
        el.intro.classList.remove('is-active');
        el.introLine1.classList.remove('is-showing', 'is-typing');
        el.introLine2.classList.remove('is-showing', 'is-typing');
        el.introLine1.textContent = '';
        el.introLine2.textContent = '';
        introSkip = false;
        introActive = false;
    }

    async function introHold(ms) {
        const t0 = performance.now();
        while (performance.now() - t0 < ms) {
            if (introSkip) return;
            await sleep(40);
        }
    }

    function skipIntro() {
        if (!introActive) return;
        introSkip = true;
        Sound.ensure(); // a real gesture - ambience may begin now
    }
    el.intro.addEventListener('pointerdown', skipIntro);

    async function runIntro() {
        setState('BOOT');
        initEmbers();
        resetIntroUI();
        await waitForAssets();
        await sleep(280);

        // Original intro opening beat, kept at the same timing (no portrait)
        el.intro.classList.add('is-active');
        await sleep(950);

        setState('INTRO');
        introActive = true;

        // Line 1 - "A message has been sent..."
        introSkip = false;
        el.introLine1.textContent = '';
        el.introLine1.classList.add('is-showing', 'is-typing');
        await typeText(el.introLine1, LINE_1, { cps: 14, jitter: 0.12, shouldSkip: () => introSkip, onChar: (skipped) => { if (!skipped) Sound.tick(); } });
        el.introLine1.classList.remove('is-typing');
        await introHold(1800);
        el.introLine1.classList.remove('is-showing');
        await sleep(introSkip ? 320 : 1200);
        el.introLine1.textContent = '';

        // Line 2 - "There is a memory you tried to forget."
        introSkip = false;
        el.introLine2.textContent = '';
        el.introLine2.classList.add('is-showing', 'is-typing');
        await typeText(el.introLine2, LINE_2, { cps: 17, jitter: 0.12, shouldSkip: () => introSkip, onChar: (skipped) => { if (!skipped) Sound.tick(); } });
        el.introLine2.classList.remove('is-typing');
        await introHold(2100);
        el.introLine2.classList.remove('is-showing');
        await sleep(introSkip ? 320 : 1100);
        el.introLine2.textContent = '';

        introActive = false;
        introSkip = false;

        // Intro leaves; the sealed envelope takes the stage. The original
        // 600ms + 750ms exit beats are kept unchanged so intro length and
        // transitions stay exactly the same without the removed portrait.
        await sleep(600);
        el.intro.classList.remove('is-active');
        await sleep(750);

        setState('ENVELOPE');
        el.envelopeScene.classList.add('is-active');
        await nextFrame();
        try { el.sealBtn.focus({ preventScroll: true }); } catch (e) { /* noop */ }
    }

    /* ----------------------------------------------------------------------
       Mirror portrait controls
       The portrait is clipped to the mirror's exact oval; the mirror frame,
       size and position never change.
       ---------------------------------------------------------------------- */
    function setMirrorPortrait(src, alt, isYoung) {
        if (el.mirrorImage.getAttribute('src') !== src) el.mirrorImage.setAttribute('src', src);
        el.mirrorImage.alt = alt;
        el.mirrorSurface.classList.toggle('is-young', !!isYoung);
        el.mirrorSurface.classList.add('is-visible');
    }

    function showAdultInMirror() {
        setMirrorPortrait(ADULT_SRC, 'Adult Itachi reflected in the mirror', false);
    }

    function clearMirrorPortrait() {
        el.mirrorSurface.classList.remove('is-visible', 'is-young');
        el.mirrorImage.setAttribute('src', ADULT_SRC);
        el.mirrorImage.alt = '';
    }

    /* ----------------------------------------------------------------------
       LOOK CLOSER helpers
       ---------------------------------------------------------------------- */
    function showLook(hint) {
        setState('LOOK_CLOSER');
        el.lookHint.textContent = hint;
        el.lookBtn.tabIndex = 0;
        el.lookDock.classList.add('is-visible');
        lookBusy = false;
        memBusy = false;
    }

    function hideLook() {
        el.lookBtn.tabIndex = -1;
        el.lookDock.classList.remove('is-visible');
    }

    /* ----------------------------------------------------------------------
       Envelope -> envelope fades out -> paper fades in ->
       EMPTY mirror glides in from the right -> first message beside the
       mirror -> LOOK CLOSER.
       The mirror is completely empty and text-free during this stage.
       ---------------------------------------------------------------------- */
    async function onSealClick() {
        if (sealing || state !== 'ENVELOPE') return;
        sealing = true;
        lookBusy = true;
        memBusy = true;
        Sound.ensure();
        Sound.press();
        Sound.seal();

        // Break the wax seal (purely visual burst; the round button fades)
        el.sealBurst.classList.add('is-bursting');
        el.sealBtn.classList.add('is-broken');
        el.sealBtn.setAttribute('aria-disabled', 'true');
        el.sealBtn.tabIndex = -1;
        await sleep(380);

        // 1. ENVELOPE_FADE - the sealed envelope fades away gradually; the
        //    paper does not appear until the envelope has completely gone.
        setState('ENVELOPE_FADE');
        el.envelopeScene.classList.add('is-opening');
        await sleep(1380);
        el.envelopeScene.classList.remove('is-active', 'is-opening');
        await sleep(150);

        // 2. PAPER_FADE - the sheet fades in gradually on its own, already
        //    unfolded and centered, with nothing on it yet.
        setState('PAPER_FADE');
        Sound.rise();
        el.letterScene.classList.add('is-active');
        await nextFrame();
        el.paperStage.classList.add('is-appearing');
        await sleep(1750);

        // 3. MIRROR_SLIDE - the mirror (still completely EMPTY, no portrait)
        //    glides in from the right edge of the paper and settles home.
        setState('MIRROR_SLIDE');
        clearMirrorPortrait();
        Sound.mirror();
        el.mirrorStatic.classList.add('is-sliding');
        await sleep(1850);

        // 4. Opening message beside the mirror. The mirror stays empty for the
        // entire typing animation; LOOK CLOSER appears only after it finishes.
        setState('OPENING_TYPE');
        el.typedText.classList.remove('is-final', 'is-dissolving', 'is-lines');
        el.typedText.textContent = '';
        void el.typedText.offsetWidth;
        el.typedText.classList.add('is-typing');
        await sleep(260);
        await typeText(el.typedText, LEAD_IN, {
            cps: 28,
            jitter: 0.22,
            onChar: (skipped) => { if (!skipped) Sound.tick(); }
        });
        el.typedText.classList.remove('is-typing');
        await sleep(420);

        sealing = false;
        revealPending = true;
        nextScene = 0;
        showLook(FIRST_HINT);
    }
    el.sealBtn.addEventListener('click', onSealClick);

    /* ----------------------------------------------------------------------
       Compact memory viewer (separate from the mirror)
       ---------------------------------------------------------------------- */
    const cv = el.cinemaVideo;

    /* Mirror every decoded frame onto a 2D canvas. Some browsers/GPUs tint
       video that goes straight to a hardware overlay (the "red memory" look);
       the canvas draws frames in plain sRGB, so colours match the source clip
       on every screen. The <video> stays underneath and still handles sound,
       timing, seeking and play/pause - the canvas only paints the picture. */
    const frameCanvas = el.cinemaCanvas;
    const frameCtx = frameCanvas ? frameCanvas.getContext('2d') : null;
    let frameLoop = 0;
    let frameBroken = false;

    function clearVideoFrame() {
        if (!frameCtx) return;
        try {
            frameCtx.fillStyle = '#000';
            frameCtx.fillRect(0, 0, frameCanvas.width || 1, frameCanvas.height || 1);
        } catch (e) {}
    }

    function drawVideoFrame() {
        if (!frameCtx || frameBroken) return;
        if (cv.readyState < 2 || !cv.videoWidth || !cv.videoHeight) return;
        try {
            if (frameCanvas.width !== cv.videoWidth || frameCanvas.height !== cv.videoHeight) {
                frameCanvas.width = cv.videoWidth;
                frameCanvas.height = cv.videoHeight;
            }
            frameCtx.drawImage(cv, 0, 0, frameCanvas.width, frameCanvas.height);
        } catch (e) {
            // If drawing is ever blocked, fall back to the raw video element.
            frameBroken = true;
            frameCanvas.style.display = 'none';
        }
    }

    function pumpFrames() {
        if (frameLoop || !frameCtx || frameBroken) return;
        const step = () => {
            frameLoop = 0;
            if (!el.cinema.classList.contains('is-live')) return;
            drawVideoFrame();
            if (!cv.paused && !cv.ended) frameLoop = requestAnimationFrame(step);
        };
        frameLoop = requestAnimationFrame(step);
    }

    function showTap() {
        if (state !== 'VIDEO' || !el.cinemaMissing.hidden) return;
        el.cinemaLoader.classList.add('is-off');
        el.cinemaTap.hidden = false;
    }

    function tryPlay(v) {
        try { v.muted = Sound.isMuted(); } catch (e) {}
        let p;
        try { p = v.play(); } catch (e) { showTap(); return; }
        if (p && p.catch) {
            p.catch((err) => {
                if (err && err.name === 'NotAllowedError') {
                    // Start muted if autoplay with sound is refused; unmuting is
                    // one click away on the compact player's sound button.
                    try {
                        v.muted = true;
                        const p2 = v.play();
                        if (p2 && p2.catch) p2.catch(() => { if (state === 'VIDEO') showTap(); });
                    } catch (e2) { showTap(); }
                } else if (err && err.name !== 'AbortError' && state === 'VIDEO' && el.cinema.classList.contains('is-live') && v.error) {
                    onVideoError();
                }
            });
        }
    }

    function onVideoError() {
        if (videoMissing) return;
        videoMissing = true;
        el.cinemaLoader.classList.add('is-off');
        el.cinemaTap.hidden = true;
        el.missingFile.textContent = SCENES[currentScene].file;
        el.missingTitle.textContent = 'This memory is missing its film.';
        el.cinemaMissing.hidden = false;
        try { el.missingContinue.focus({ preventScroll: true }); } catch (e) {}
    }

    function resetCinemaUI(scene) {
        videoMissing = false;
        videoEnded = false;
        seeking = false;
        el.cinemaTitle.textContent = scene.title;
        el.cinemaMissing.hidden = true;
        el.cinemaTap.hidden = true;
        el.cinemaLoader.classList.remove('is-off');
        el.cinemaPlay.classList.remove('is-playing');
        el.cinemaPlay.setAttribute('aria-label', 'Pause');
        el.cinemaCur.textContent = '0:00';
        el.cinemaDur.textContent = '0:00';
        el.cinemaSeek.value = '0';
        el.cinemaSeek.style.setProperty('--p', '0%');
        clearVideoFrame();
    }

    function syncSeek() {
        const d = cv.duration;
        if (isFinite(d) && d > 0) {
            const p = clamp(cv.currentTime / d, 0, 1);
            el.cinemaSeek.value = String(Math.round(p * 1000));
            el.cinemaSeek.style.setProperty('--p', (p * 100).toFixed(2) + '%');
            el.cinemaDur.textContent = fmtTime(d);
        }
        el.cinemaCur.textContent = fmtTime(cv.currentTime);
    }

    function syncSeekReset() {
        el.cinemaSeek.value = '0';
        el.cinemaSeek.style.setProperty('--p', '0%');
        el.cinemaCur.textContent = '0:00';
    }

    cv.addEventListener('loadedmetadata', () => { el.cinemaDur.textContent = fmtTime(cv.duration); });
    cv.addEventListener('durationchange', () => { el.cinemaDur.textContent = fmtTime(cv.duration); });
    cv.addEventListener('play', () => {
        videoEnded = false;
        el.cinemaPlay.classList.add('is-playing');
        el.cinemaPlay.setAttribute('aria-label', 'Pause');
        el.cinemaTap.hidden = true;
    });
    cv.addEventListener('playing', () => {
        el.cinemaLoader.classList.add('is-off');
        el.cinemaPlay.classList.add('is-playing');
        el.cinemaPlay.setAttribute('aria-label', 'Pause');
        el.cinemaTap.hidden = true;
    });
    cv.addEventListener('waiting', () => {
        if (state === 'VIDEO' && !videoMissing && !videoEnded) el.cinemaLoader.classList.remove('is-off');
    });
    cv.addEventListener('pause', () => {
        el.cinemaPlay.classList.remove('is-playing');
        el.cinemaPlay.setAttribute('aria-label', 'Play');
        if (state === 'VIDEO' && el.cinema.classList.contains('is-live') && !videoEnded && !videoMissing && !finishing) showTap();
    });
    cv.addEventListener('ended', () => {
        videoEnded = true;
        el.cinemaTap.hidden = true;
        if (state === 'VIDEO' && !finishing) finishMemory();
    });
    cv.addEventListener('error', () => {
        if (state === 'VIDEO' && el.cinema.classList.contains('is-live')) onVideoError();
    });
    cv.addEventListener('timeupdate', () => { if (!seeking) syncSeek(); });

    /* Keep the canvas picture in sync with the video (playing, paused, seeked) */
    ['loadeddata', 'canplay', 'seeked', 'timeupdate'].forEach((ev) => {
        cv.addEventListener(ev, drawVideoFrame);
    });
    ['play', 'playing'].forEach((ev) => {
        cv.addEventListener(ev, () => { drawVideoFrame(); pumpFrames(); });
    });
    cv.addEventListener('pause', drawVideoFrame);
    cv.addEventListener('ended', drawVideoFrame);

    /* --- viewer controls --- */
    function togglePlay() {
        if (state !== 'VIDEO' || videoMissing) return;
        Sound.ensure();
        if (cv.paused) tryPlay(cv); else cv.pause();
    }
    el.cinemaPlay.addEventListener('click', togglePlay);
    el.cinemaTap.addEventListener('click', () => { if (state === 'VIDEO') { Sound.ensure(); tryPlay(cv); } });
    el.cinemaStage.addEventListener('click', togglePlay);
    el.skipMemory.addEventListener('click', () => { if (state === 'VIDEO' && !finishing) finishMemory(); });
    el.missingContinue.addEventListener('click', () => {
        if (state !== 'VIDEO') return;
        el.cinemaMissing.hidden = true;
        finishMemory();
    });
    el.cinemaSeek.addEventListener('pointerdown', () => { seeking = true; });
    el.cinemaSeek.addEventListener('input', () => {
        const d = cv.duration;
        if (!isFinite(d) || d <= 0) return;
        const p = Number(el.cinemaSeek.value) / 1000;
        el.cinemaSeek.style.setProperty('--p', (p * 100).toFixed(2) + '%');
        el.cinemaCur.textContent = fmtTime(p * d);
    });
    function commitSeek() {
        const d = cv.duration;
        if (isFinite(d) && d > 0) {
            try { cv.currentTime = (Number(el.cinemaSeek.value) / 1000) * d; } catch (e) {}
        }
    }
    el.cinemaSeek.addEventListener('change', () => { seeking = false; commitSeek(); });
    window.addEventListener('pointerup', () => {
        if (!seeking) return;
        seeking = false;
        commitSeek();
    });

    /* ----------------------------------------------------------------------
       Story text typed beside the mirror (the only text area; the mirror
       itself never contains text, portraits or videos except the portrait).
       ---------------------------------------------------------------------- */
    async function typeMemoryText(i) {
        const scene = SCENES[i];
        const lines = captionLines(scene);
        setState('TYPE_TEXT');
        el.typedText.classList.remove('is-typing', 'is-final', 'is-dissolving', 'is-lines');
        el.typedText.classList.toggle('is-lines', lines.length > 1);
        el.typedText.textContent = '';
        void el.typedText.offsetWidth;
        el.typedText.classList.add('is-typing');
        await sleep(250);
        await typeCaptionLines(el.typedText, lines, {
            cps: 30,
            jitter: 0.25,
            linePause: 750,
            onChar: (skipped) => { if (!skipped) Sound.tick(); }
        });
        el.typedText.classList.remove('is-typing');
        await sleep(420);
    }

    /* ----------------------------------------------------------------------
       Final message: typed line by line (each caption array entry on its own
       line) with a short reading pause between the lines.
       ---------------------------------------------------------------------- */
    async function typeFinalMessage(lines) {
        for (let p = 0; p < lines.length; p++) {
            if (p > 0) {
                el.typedText.textContent += '\n';
                await sleep(1100);
            }
            await typeText(el.typedText, lines[p], {
                cps: 29,
                jitter: 0.16,
                append: p > 0,
                onChar: (skipped) => { if (!skipped) Sound.tick(true); }
            });
        }
    }

    /* ----------------------------------------------------------------------
       First LOOK CLOSER: reveal Adult Itachi inside the mirror, then type
       the next story message beside the mirror, then show LOOK CLOSER again.
       ---------------------------------------------------------------------- */
    async function revealFirstScene() {
        if (memBusy) return;
        memBusy = true;
        lookBusy = true;
        setState('ADULT_REVEAL');
        showAdultInMirror();
        Sound.mirror();
        await sleep(reduceMotion ? 120 : 900);
        await typeMemoryText(0);
        if (state === 'TYPE_TEXT') showLook(SCENES[0].nextHint || 'Look closer');
    }

    /* ----------------------------------------------------------------------
       Start / finish one memory
       ---------------------------------------------------------------------- */
    async function startMemory(i) {
        if (memBusy || i < 0 || i >= SCENES.length) return;
        const scene = SCENES[i];
        if (!scene || !scene.file) return;
        memBusy = true;
        lookBusy = true;
        currentScene = i;
        const token = ++memToken;

        setState('MEMORY_OPENING');
        hideLook();
        Sound.ensure();
        Sound.press();
        Sound.whooshUp();

        // Hide the entire letter temporarily while the separate viewer is open
        // (the original cinema covered the whole letter in the same way), so
        // the viewer can never cover or sit inside the mirror.
        el.stage.classList.add('is-watching');

        resetCinemaUI(scene);
        cv.pause();
        try { cv.removeAttribute('src'); cv.load(); } catch (e) {}
        // The ?v= tag forces the browser to read the current clip from disk
        // instead of reusing a stale cached copy of the same filename.
        cv.src = scene.file + '?v=2';
        cv.load();

        el.portal.classList.add('is-active');
        el.portal.setAttribute('aria-hidden', 'false');
        el.cinema.classList.remove('is-live');
        await nextFrame();
        if (token !== memToken) return;
        // Wait for the letter to finish fading out before the viewer and the
        // video become visible, so the letter is never seen during playback.
        await sleep(reduceMotion ? 40 : 520);
        if (token !== memToken) return;

        el.cinema.classList.add('is-live');
        setState('VIDEO');
        tryPlay(cv);

        // Safety net if the clip failed before the error listener was live
        setTimeout(() => {
            if (state === 'VIDEO' && token === memToken && el.cinema.classList.contains('is-live') && cv.error) onVideoError();
        }, 1300);
    }

    async function finishMemory() {
        if (finishing || state !== 'VIDEO') return;
        finishing = true;
        const token = memToken;
        const endedScene = currentScene;

        el.cinemaTap.hidden = true;
        el.cinemaLoader.classList.add('is-off');
        el.cinemaMissing.hidden = true;

        // Hide the compact viewer
        setState('MEMORY_CLOSING');
        el.cinema.classList.remove('is-live');
        el.portal.classList.remove('is-active');
        el.portal.setAttribute('aria-hidden', 'true');
        cv.pause();
        Sound.whooshDown();
        await sleep(reduceMotion ? 180 : 620);
        if (token !== memToken) { finishing = false; return; }

        try { cv.pause(); cv.removeAttribute('src'); cv.load(); } catch (e) {}
        videoMissing = false;
        videoEnded = false;
        el.cinemaMissing.hidden = true;
        el.cinemaTap.hidden = true;
        el.cinemaLoader.classList.remove('is-off');
        syncSeekReset();
        finishing = false;

        const next = endedScene + 1;
        nextScene = next;
        const nextSceneDef = SCENES[next];

        // After the fifth video: Young Itachi + the final two-part message.
        // No LOOK CLOSER button is shown; the experience then auto-resets.
        if (!nextSceneDef || !nextSceneDef.file) {
            clearMirrorPortrait();
            el.stage.classList.remove('is-watching');
            runFinale(next).catch((err) => { console.error('[The Unknown Message]', err); });
            return;
        }

        // Adult Itachi always appears in the mirror after every memory.
        showAdultInMirror();

        el.stage.classList.remove('is-watching');
        await typeMemoryText(next);
        if (token !== memToken) return;
        showLook(nextSceneDef.nextHint || 'Look closer');
    }

    /* ----------------------------------------------------------------------
       LOOK CLOSER - advances exactly one step, only after a click.
       ---------------------------------------------------------------------- */
    function onLookClick() {
        if (lookBusy || memBusy || state !== 'LOOK_CLOSER') return;
        if (nextScene < 0 || nextScene >= SCENES.length) return;
        lookBusy = true;
        Sound.ensure();
        Sound.press();
        hideLook();
        try { el.lookBtn.blur(); } catch (e) {}
        if (revealPending) {
            revealPending = false;
            revealFirstScene().catch((err) => { console.error('[The Unknown Message]', err); });
        } else {
            startMemory(nextScene).catch((err) => { console.error('[The Unknown Message]', err); });
        }
    }
    el.lookBtn.addEventListener('click', onLookClick);

    /* ----------------------------------------------------------------------
       Final scene: Young Itachi in the mirror + final two-part message typed
       beside him on the letter, no LOOK CLOSER, then dissolve and auto-reset.
       ---------------------------------------------------------------------- */
    async function runFinale(sceneIndex) {
        if (endingRunning) return;
        endingRunning = true;
        memBusy = true;
        lookBusy = true;

        setState('FINAL_MIRROR');
        hideLook();
        el.typedText.textContent = '';
        el.typedText.classList.remove('is-typing', 'is-final', 'is-dissolving', 'is-lines');

        // Young Itachi fades into the same mirror glass
        el.mirrorSurface.classList.remove('is-visible');
        await sleep(reduceMotion ? 80 : 360);
        setMirrorPortrait(YOUNG_SRC, 'Young Itachi reflected in the mirror', true);
        Sound.finale();
        await sleep(reduceMotion ? 200 : 1100);

        // Final message typed line by line beside Young Itachi; no LOOK CLOSER.
        const finalScene = SCENES[sceneIndex] || SCENES[SCENES.length - 1];
        let finalLines = captionLines(finalScene);
        if (!finalLines.length) finalLines = [QUOTE_TEXT];
        setState('FINAL_TYPE');
        el.typedText.classList.add('is-final');
        if (finalLines.length > 1) el.typedText.classList.add('is-lines');
        el.typedText.classList.add('is-typing');
        await sleep(240);
        await typeFinalMessage(finalLines);
        el.typedText.classList.remove('is-typing');
        Sound.chime();

        // Let the finished message sit on the letter before dissolving it
        await sleep(reduceMotion ? 600 : 2600);
        await resetExperience();
    }

    /* ----------------------------------------------------------------------
       Automatic reset:
       1. Everything on the paper (portrait, text, mirror, button) evaporates.
       2. The paper itself evaporates.
       3. The closing line appears centered on the page in bold type.
       4. It stays for a few seconds so the viewer can read it, then fades and
          the experience restarts from the intro.
       ---------------------------------------------------------------------- */
    async function resetExperience() {
        if (state === 'RESETTING') return;
        setState('RESETTING');
        lookBusy = true;
        memBusy = true;
        hideLook();

        // 1. Everything on the paper evaporates gradually
        Sound.paper();
        el.typedText.classList.remove('is-typing');
        el.paperStage.classList.add('is-evaporating');
        await sleep(reduceMotion ? 250 : 1650);

        // 2. The paper itself evaporates
        Sound.paperLow();
        el.paperStage.classList.add('is-vanishing');
        await sleep(reduceMotion ? 300 : 1900);

        // 3. The letter is gone; show the closing line centered on the page
        el.letterScene.classList.remove('is-active');
        clearMirrorPortrait();
        setState('FINAL_QUOTE');
        el.finalQuoteText.textContent = '';
        el.finalQuoteText.classList.remove('is-typing', 'is-leaving');
        el.finalQuoteScene.classList.add('is-active');
        await sleep(reduceMotion ? 120 : 650);

        el.finalQuoteText.classList.add('is-typing');
        await sleep(180);
        await typeText(el.finalQuoteText, QUOTE_TEXT, {
            cps: 29,
            jitter: 0.12,
            onChar: (skipped) => { if (!skipped) Sound.tick(true); }
        });
        el.finalQuoteText.classList.remove('is-typing');
        Sound.chime();

        // 4. Hold it for a few seconds so it can be read, then fade and reset
        await sleep(reduceMotion ? 1400 : 5200);
        el.finalQuoteText.classList.add('is-leaving');
        await sleep(reduceMotion ? 250 : 1200);

        el.finalQuoteScene.classList.remove('is-active');
        el.finalQuoteText.classList.remove('is-leaving');
        el.finalQuoteText.textContent = '';
        await sleep(reduceMotion ? 150 : 750);

        // Clean slate, then the original intro plays again from the beginning
        // before the sealed envelope waits for a new cycle.
        resetElements();
        await runIntro();
    }

    function resetElements() {
        memToken++;
        // Letter / paper / mirror
        el.letterScene.classList.remove('is-active');
        el.paperStage.classList.remove('is-appearing', 'is-folding', 'is-entering', 'is-evaporating', 'is-vanishing');
        el.mirrorStatic.classList.remove('is-sliding');
        clearMirrorPortrait();
        el.typedText.classList.remove('is-typing', 'is-final', 'is-dissolving', 'is-lines');
        el.typedText.textContent = '';
        hideLook();
        el.lookHint.textContent = FIRST_HINT;
        el.stage.classList.remove('is-watching');

        // Closing quote line
        el.finalQuoteScene.classList.remove('is-active');
        el.finalQuoteText.classList.remove('is-typing', 'is-leaving');
        el.finalQuoteText.textContent = '';

        // Seal + envelope
        el.sealBurst.classList.remove('is-bursting');
        el.sealBtn.classList.remove('is-broken');
        el.sealBtn.removeAttribute('aria-disabled');
        el.sealBtn.tabIndex = 0;
        el.envelopeScene.classList.remove('is-active', 'is-opening');
        resetIntroUI();

        // Viewer
        el.cinema.classList.remove('is-live');
        el.portal.classList.remove('is-active');
        el.portal.setAttribute('aria-hidden', 'true');
        el.cinemaTap.hidden = true;
        el.cinemaMissing.hidden = true;
        el.cinemaLoader.classList.remove('is-off');
        syncSeekReset();
        try { cv.pause(); cv.removeAttribute('src'); cv.load(); } catch (e) {}

        // State
        nextScene = 0;
        revealPending = true;
        currentScene = 0;
        memBusy = false;
        lookBusy = false;
        sealing = false;
        finishing = false;
        endingRunning = false;
        videoMissing = false;
        videoEnded = false;
        seeking = false;
    }

    /* ----------------------------------------------------------------------
       Keyboard support
       ---------------------------------------------------------------------- */
    window.addEventListener('keydown', (e) => {
        const key = e.key;
        const t = e.target || {};
        const tag = (t.tagName || '').toLowerCase();
        const interactive = tag === 'button' || tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'a';

        if (key === 'Escape' || key === 'Esc') {
            if (state === 'VIDEO' && !finishing) { e.preventDefault(); finishMemory(); }
            return;
        }
        if (state === 'INTRO') {
            if ((key === 'Enter' || key === ' ') && !interactive) { e.preventDefault(); skipIntro(); }
            return;
        }
        if (state === 'ENVELOPE') {
            if ((key === 'Enter' || key === ' ') && !interactive) { e.preventDefault(); onSealClick(); }
            return;
        }
        if (state === 'LOOK_CLOSER') {
            if ((key === 'Enter' || key === ' ') && !interactive) { e.preventDefault(); onLookClick(); }
            return;
        }
        if (state === 'VIDEO') {
            if (key === ' ' && !interactive) { e.preventDefault(); togglePlay(); }
            else if (key === 'ArrowRight' && tag !== 'input') {
                e.preventDefault();
                try { cv.currentTime = Math.min((cv.duration || 0) - 0.05, cv.currentTime + 5); } catch (err) {}
            } else if (key === 'ArrowLeft' && tag !== 'input') {
                e.preventDefault();
                try { cv.currentTime = Math.max(0, cv.currentTime - 5); } catch (err) {}
            }
        }
    });

    /* ----------------------------------------------------------------------
       Boot
       ---------------------------------------------------------------------- */
    syncSoundUI();
    syncSeekReset();
    runIntro().catch((err) => {
        if (window.console && console.error) console.error('[The Unknown Message]', err);
    });

})();
