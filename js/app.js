(() => {
  "use strict";

  /* ---------------------------------------------------------------------
   * Data — loaded from /data/*.json at startup so beats and samples can be
   * added without touching this file. These consts are the fallback used
   * only if the JSON can't be fetched (e.g. opened via file:// with no
   * local server) so the page never renders empty.
   * ------------------------------------------------------------------- */

  const DEFAULT_GENRES = [
    { key: "trap", label: "Trap" }, { key: "drill", label: "Drill" },
    { key: "boom-bap", label: "Boom Bap" }, { key: "rnb", label: "R&B" }, { key: "lofi", label: "Lo-Fi" },
  ];

  const DEFAULT_BEATS = [
    { id: "night-drive",    title: "Night Drive",     genre: "trap",     bpm: 140, key: "C Min",  price: 29.99, hue: 28  },
    { id: "concrete-bloom", title: "Concrete Bloom",  genre: "drill",    bpm: 142, key: "F Min",  price: 34.99, hue: 340 },
    { id: "rewind",         title: "Rewind",          genre: "boom-bap", bpm: 92,  key: "G Maj",  price: 24.99, hue: 40  },
  ];

  const DEFAULT_SAMPLES = [
    { id: "midnight-drums", title: "Midnight Drums", tag: "Drum Kit", files: "45 one-shots", price: 14.99, hue: 20 },
  ];

  const DEFAULT_SITE = {
    brandPart1: "VOLOSH", brandPart2: "BEATS",
    meta: {
      title: "VOLOSHBEATS — Beats & Instrumentals for Your Next Record",
      description: "Trap, drill, boom bap, R&B and lo-fi instrumentals by Voloshbeats.",
    },
    hero: {
      eyebrow: "PRODUCER · BEATMAKER", titleLine1: "BEATS BUILT TO", titleLine2: "CARRY YOUR VOICE",
      subtitle: "Trap, drill, boom bap and R&B instrumentals — mixed, mastered and ready to license today.",
      ctaPrimary: "Browse the Catalog", ctaSecondary: "Play the Reel",
    },
    about: {
      title: "Voloshbeats",
      bio1: "Dark, melodic instrumentals for artists who want their voice to hit as hard as the low end.",
      bio2: "Send a topline over any beat before you buy.",
      stats: [{ num: "—", label: "Beats Produced" }, { num: "—", label: "Genres" }, { num: "—", label: "Avg. Turnaround" }],
    },
    licensing: {
      title: "Ownership Made Simple",
      subtitle: "Every beat is available under three straightforward licenses.",
      tiers: [
        { key: "mp3", label: "MP3 Lease", price: 29.99, featured: false, features: ["Untagged MP3 file"] },
        { key: "wav", label: "WAV + Trackout", price: 79.99, featured: true, features: ["WAV file + individual stems"] },
        { key: "exclusive", label: "Exclusive Rights", price: 299.99, featured: false, features: ["Full ownership transfer"] },
      ],
    },
    contact: { title: "Let’s Make Something", subtitle: "Reach out.", email: "hello@example.com", instagram: "#", youtube: "#", soundcloud: "#" },
    footer: { note: "All beats previewed on this site are for evaluation only." },
  };

  let GENRES = DEFAULT_GENRES;
  let GENRE_LABELS = Object.fromEntries(GENRES.map((g) => [g.key, g.label]));
  let BEATS = DEFAULT_BEATS;
  let SAMPLES = DEFAULT_SAMPLES;
  let SITE = DEFAULT_SITE;
  let TIERS = Object.fromEntries(SITE.licensing.tiers.map((t) => [t.key, t]));

  async function loadContent() {
    try {
      const [genres, beats, samples, site] = await Promise.all([
        fetch("data/genres.json").then((r) => (r.ok ? r.json() : Promise.reject())),
        fetch("data/beats.json").then((r) => (r.ok ? r.json() : Promise.reject())),
        fetch("data/samples.json").then((r) => (r.ok ? r.json() : Promise.reject())),
        fetch("data/site.json").then((r) => (r.ok ? r.json() : Promise.reject())),
      ]);
      GENRES = genres;
      GENRE_LABELS = Object.fromEntries(GENRES.map((g) => [g.key, g.label]));
      BEATS = beats;
      SAMPLES = samples;
      SITE = site;
      TIERS = Object.fromEntries(SITE.licensing.tiers.map((t) => [t.key, t]));
    } catch (e) {
      console.warn(
        "Voloshbeats: could not load data/*.json (this happens when the page is opened directly as a file:// URL). " +
        "Showing built-in demo content instead — run a local server (see README.md) to see your own beats/samples/site text.",
        e
      );
    }
  }

  /* ---------------------------------------------------------------------
   * DOM refs
   * ------------------------------------------------------------------- */

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const beatGrid = $("#beatGrid");
  const sampleGrid = $("#sampleGrid");
  const filterPills = $("#filterPills");
  const searchInput = $("#searchInput");
  const sortSelect = $("#sortSelect");

  const playerBar = $("#playerBar");
  const playerTitle = $("#playerTitle");
  const playerGenre = $("#playerGenre");
  const playerBpm = $("#playerBpm");
  const playerKey = $("#playerKey");
  const playerArt = $("#playerArt");
  const playerPlay = $("#playerPlay");
  const playerPlayIcon = $("#playerPlayIcon");
  const playerTime = $("#playerTime");
  const playerCanvas = $("#playerCanvas");
  const heroCanvas = $("#heroCanvas");
  const volumeSlider = $("#volumeSlider");

  /* ---------------------------------------------------------------------
   * State
   * ------------------------------------------------------------------- */

  const params = new URLSearchParams(location.search);
  const state = {
    filter: params.get("genre") || "all",
    search: params.get("q") || "",
    sort: params.get("sort") || "newest",
    currentId: null,
    isPlaying: false,
    cart: [],
  };

  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  function moneyParts(price) {
    const parts = money.formatToParts(price);
    const currency = parts.filter((p) => p.type === "currency").map((p) => p.value).join("");
    const integer = parts.filter((p) => p.type === "integer" || p.type === "group").map((p) => p.value).join("");
    const fraction = parts.find((p) => p.type === "fraction")?.value || "00";
    return { currency, integer, fraction };
  }

  const FAVORITES_KEY = "voloshbeats_favorites";
  function loadFavorites() {
    try { return new Set(JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]")); }
    catch (e) { return new Set(); }
  }
  const favorites = loadFavorites();
  function saveFavorites() {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
  }
  function toggleFavorite(id) {
    const wasFavorite = favorites.has(id);
    if (wasFavorite) favorites.delete(id); else favorites.add(id);
    saveFavorites();
    toast(wasFavorite ? "Removed from favorites" : "Added to favorites");
    return !wasFavorite;
  }

  function syncURL() {
    const p = new URLSearchParams();
    if (state.filter !== "all") p.set("genre", state.filter);
    if (state.search.trim()) p.set("q", state.search.trim());
    if (state.sort !== "newest") p.set("sort", state.sort);
    const qs = p.toString();
    history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
  }

  /* ---------------------------------------------------------------------
   * Audio engine — procedurally generated preview loops via Web Audio API
   * ------------------------------------------------------------------- */

  const AudioEngine = (() => {
    let ctx = null;
    let masterGain = null;
    let analyser = null;
    let currentSource = null;
    let startedAt = 0;
    const bufferCache = new Map();

    function ensureContext() {
      if (ctx) return;
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = ctx.createGain();
      masterGain.gain.value = parseFloat(volumeSlider.value);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);
    }

    const NOTE_MIDI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    function keyToFreq(keyStr, octave = 2) {
      const m = keyStr.match(/^([A-G])(b|#)?/);
      if (!m) return 55;
      let semitone = NOTE_MIDI[m[1]];
      if (m[2] === "b") semitone -= 1;
      if (m[2] === "#") semitone += 1;
      const midi = 12 * (octave + 1) + semitone;
      return 440 * Math.pow(2, (midi - 69) / 12);
    }

    function renderNoiseInto(actx, buffer) {
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      return buffer;
    }

    function scheduleKick(actx, dest, time) {
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(150, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
      gain.gain.setValueAtTime(0.9, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.32);
      osc.connect(gain).connect(dest);
      osc.start(time);
      osc.stop(time + 0.34);
    }

    function scheduleSnare(actx, dest, time) {
      const noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.2, actx.sampleRate);
      renderNoiseInto(actx, noiseBuf);
      const noise = actx.createBufferSource();
      noise.buffer = noiseBuf;
      const bp = actx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1800;
      const ng = actx.createGain();
      ng.gain.setValueAtTime(0.55, time);
      ng.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
      noise.connect(bp).connect(ng).connect(dest);
      noise.start(time);

      const osc = actx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = 190;
      const og = actx.createGain();
      og.gain.setValueAtTime(0.35, time);
      og.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
      osc.connect(og).connect(dest);
      osc.start(time);
      osc.stop(time + 0.12);
    }

    function scheduleHat(actx, dest, time, open) {
      const dur = open ? 0.22 : 0.055;
      const noiseBuf = actx.createBuffer(1, actx.sampleRate * dur, actx.sampleRate);
      renderNoiseInto(actx, noiseBuf);
      const noise = actx.createBufferSource();
      noise.buffer = noiseBuf;
      const hp = actx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 7000;
      const g = actx.createGain();
      g.gain.setValueAtTime(0.28, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + dur);
      noise.connect(hp).connect(g).connect(dest);
      noise.start(time);
    }

    function scheduleBass(actx, dest, time, freq, dur) {
      const osc = actx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = freq;
      const lp = actx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 500;
      const g = actx.createGain();
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(0.5, time + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(lp).connect(g).connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.05);
    }

    const GENRE_PATTERNS = {
      trap:      { kick: [0, 10, 16, 24, 26], snare: [4, 12, 20, 28], hat: (s) => s % 2 === 0, hatOpen: [14, 30], swing: 0 },
      drill:     { kick: [0, 9, 16, 23, 26], snare: [4, 12, 20, 28], hat: (s) => true, hatOpen: [7, 15, 23, 31], swing: 0.08 },
      "boom-bap":{ kick: [0, 10, 16], snare: [4, 12, 20, 28], hat: (s) => s % 2 === 0, hatOpen: [], swing: 0.14 },
      rnb:       { kick: [0, 14, 16], snare: [4, 20], hat: (s) => s % 4 === 0, hatOpen: [12, 28], swing: 0.1 },
      lofi:      { kick: [0, 16], snare: [4, 20], hat: (s) => s % 4 === 2, hatOpen: [], swing: 0.12 },
    };

    async function renderBeatBuffer(beat) {
      if (bufferCache.has(beat.id)) return bufferCache.get(beat.id);

      const bars = 2;
      const steps = bars * 16;
      const stepDur = 60 / beat.bpm / 4;
      const totalDur = steps * stepDur + 0.4;
      const sampleRate = 44100;
      const offline = new OfflineAudioContext(2, Math.ceil(totalDur * sampleRate), sampleRate);
      const dest = offline.createGain();
      dest.gain.value = 1;
      dest.connect(offline.destination);

      const pattern = GENRE_PATTERNS[beat.genre] || GENRE_PATTERNS.trap;
      const rootFreq = keyToFreq(beat.key, 2);

      for (let s = 0; s < steps; s++) {
        let t = s * stepDur;
        if (s % 2 === 1) t += stepDur * pattern.swing;

        if (pattern.kick.includes(s)) scheduleKick(offline, dest, t);
        if (pattern.snare.includes(s)) scheduleSnare(offline, dest, t);
        if (pattern.hatOpen.includes(s)) scheduleHat(offline, dest, t, true);
        else if (pattern.hat(s)) scheduleHat(offline, dest, t, false);
      }

      scheduleBass(offline, dest, 0, rootFreq, bars === 2 ? steps * stepDur * 0.48 : steps * stepDur * 0.9);
      scheduleBass(offline, dest, steps * stepDur * 0.5, rootFreq * Math.pow(2, 3 / 12), steps * stepDur * 0.46);

      const rendered = await offline.startRendering();
      bufferCache.set(beat.id, rendered);
      return rendered;
    }

    async function loadRealBuffer(beat) {
      if (bufferCache.has(beat.id)) return bufferCache.get(beat.id);
      const res = await fetch(beat.audio);
      const arrayBuffer = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      bufferCache.set(beat.id, decoded);
      return decoded;
    }

    async function play(beat) {
      ensureContext();
      if (ctx.state === "suspended") await ctx.resume();
      stop();

      const buffer = beat.audio ? await loadRealBuffer(beat) : await renderBeatBuffer(beat);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(masterGain);
      source.start();
      currentSource = source;
      startedAt = ctx.currentTime;
    }

    function stop() {
      if (currentSource) {
        try { currentSource.stop(); } catch (e) { /* already stopped */ }
        currentSource.disconnect();
        currentSource = null;
      }
    }

    function setVolume(v) {
      if (masterGain) masterGain.gain.value = v;
    }

    function getAnalyser() {
      ensureContext();
      return analyser;
    }

    function elapsed() {
      return ctx ? ctx.currentTime - startedAt : 0;
    }

    return { play, stop, setVolume, getAnalyser, elapsed };
  })();

  /* ---------------------------------------------------------------------
   * Visualizer — shared analyser drawn on hero + player canvases
   * ------------------------------------------------------------------- */

  function setupVisualizer(canvas, { barCount = 48, color = "#3fe1c4", idleColor = "rgba(243,239,231,0.25)" } = {}) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let ctx2d = canvas.getContext("2d");
    let w, h;

    function resize() {
      w = canvas.clientWidth || canvas.offsetWidth || 300;
      h = canvas.clientHeight || canvas.offsetHeight || 100;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    let dataArray = null;
    let t = 0;

    function draw() {
      requestAnimationFrame(draw);
      ctx2d.clearRect(0, 0, w, h);
      const barWidth = w / barCount;

      if (state.isPlaying) {
        const analyser = AudioEngine.getAnalyser();
        if (!dataArray) dataArray = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(dataArray);
        ctx2d.fillStyle = color;
        for (let i = 0; i < barCount; i++) {
          const idx = Math.floor((i / barCount) * dataArray.length);
          const v = dataArray[idx] / 255;
          const barH = Math.max(3, v * h);
          ctx2d.globalAlpha = 0.55 + v * 0.45;
          ctx2d.fillRect(i * barWidth, h - barH, barWidth * 0.6, barH);
        }
        ctx2d.globalAlpha = 1;
      } else {
        t += 0.02;
        ctx2d.fillStyle = idleColor;
        for (let i = 0; i < barCount; i++) {
          const v = (Math.sin(t + i * 0.4) + 1) / 2;
          const barH = 4 + v * h * 0.35;
          ctx2d.fillRect(i * barWidth, h - barH, barWidth * 0.6, barH);
        }
      }
    }
    requestAnimationFrame(draw);
  }

  /* ---------------------------------------------------------------------
   * Catalog rendering
   * ------------------------------------------------------------------- */

  function coverGradient(hue) {
    return `linear-gradient(135deg, hsl(${hue} 70% 22%) 0%, hsl(${(hue + 40) % 360} 65% 12%) 100%)`;
  }

  function hashHue(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
    return h;
  }

  function coverStyle(item) {
    if (item.cover) return `background-image:url('${item.cover}'); background-size:cover; background-position:center;`;
    const hue = typeof item.hue === "number" ? item.hue : hashHue(item.id || item.title);
    return `background:${coverGradient(hue)};`;
  }

  function monogram(title) {
    return title.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  }

  const NEW_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
  function isNew(item) {
    return !!item.addedAt && Date.now() - new Date(item.addedAt).getTime() < NEW_WINDOW_MS;
  }

  function getFilteredBeats() {
    let list = state.filter === "favorites"
      ? BEATS.filter((b) => favorites.has(b.id))
      : BEATS.filter((b) => state.filter === "all" || b.genre === state.filter);
    if (state.search.trim()) {
      const q = state.search.trim().toLowerCase();
      list = list.filter((b) => b.title.toLowerCase().includes(q) || GENRE_LABELS[b.genre].toLowerCase().includes(q));
    }
    switch (state.sort) {
      case "price-asc": list = [...list].sort((a, b) => a.price - b.price); break;
      case "price-desc": list = [...list].sort((a, b) => b.price - a.price); break;
      case "bpm": list = [...list].sort((a, b) => a.bpm - b.bpm); break;
      default: list = [...list].sort((a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0)); break;
    }
    return list;
  }

  function heartIcon(filled) {
    return filled
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-10.2-9.3C.2 8.7 1.6 5 5.2 4.3c2.1-.4 4 .6 5 2.3 1-1.7 2.9-2.7 5-2.3 3.6.7 5 4.4 3.4 7.4C19.5 16.4 12 21 12 21z"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 21s-7.5-4.6-10.2-9.3C.2 8.7 1.6 5 5.2 4.3c2.1-.4 4 .6 5 2.3 1-1.7 2.9-2.7 5-2.3 3.6.7 5 4.4 3.4 7.4C19.5 16.4 12 21 12 21z"/></svg>';
  }

  function beatCardHTML(beat) {
    const bars = Array.from({ length: 14 }, () => 6 + Math.round(Math.random() * 16));
    const isFav = favorites.has(beat.id);
    return `
      <article class="beat-card${beat.id === state.currentId && state.isPlaying ? " is-playing" : ""}" data-id="${beat.id}" style="view-transition-name: card-${beat.id}">
        <div class="beat-cover"${beat.cover ? "" : ` style="${coverStyle(beat)}"`}>
          ${beat.cover
            ? `<img class="beat-cover-img" src="${beat.cover}" alt="${beat.title} cover art" width="400" height="400" loading="lazy">`
            : `<span class="monogram">${monogram(beat.title)}</span>`}
          ${isNew(beat) ? '<span class="new-badge">New</span>' : ""}
          <button class="icon-btn beat-fav${isFav ? " is-active" : ""}" data-action="favorite" aria-label="${isFav ? "Remove " + beat.title + " from favorites" : "Add " + beat.title + " to favorites"}" aria-pressed="${isFav}">
            ${heartIcon(isFav)}
          </button>
          <button class="beat-play${beat.id === state.currentId && state.isPlaying ? " is-playing" : ""}" data-action="play" aria-label="Play ${beat.title}">
            ${beat.id === state.currentId && state.isPlaying
              ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>'
              : '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'}
          </button>
        </div>
        <div class="beat-info">
          <p class="beat-title">${beat.title}</p>
          <div class="beat-tags">
            <span class="beat-tag">${GENRE_LABELS[beat.genre]}</span>
          </div>
          <p class="beat-meta">${beat.bpm}&nbsp;BPM · ${beat.key}</p>
          <div class="mini-wave" aria-hidden="true">${bars.map((b) => `<span style="height:${b}px"></span>`).join("")}</div>
        </div>
        <div class="beat-footer">
          <span class="beat-price">${money.format(beat.price)}</span>
          <button class="btn btn-outline beat-license-btn" data-action="license">License</button>
        </div>
      </article>
    `;
  }

  function skeletonHTML(count) {
    return Array.from({ length: count }, () => `
      <article class="beat-card beat-skeleton" aria-hidden="true">
        <div class="beat-cover"></div>
        <div class="beat-info">
          <p class="skel-line skel-line-title"></p>
          <p class="skel-line skel-line-tag"></p>
          <p class="skel-line skel-line-meta"></p>
        </div>
      </article>
    `).join("");
  }

  function renderCatalog() {
    const list = getFilteredBeats();
    if (list.length) {
      beatGrid.innerHTML = list.map(beatCardHTML).join("");
    } else if (state.filter === "favorites") {
      beatGrid.innerHTML = `<p class="cart-empty">No favorites yet — tap the heart on any beat to save it here.</p>`;
    } else {
      beatGrid.innerHTML = `<p class="cart-empty">No beats match your search — try a different filter.</p>`;
    }
  }

  function renderCatalogTransition() {
    if (document.startViewTransition) {
      document.startViewTransition(() => renderCatalog());
    } else {
      renderCatalog();
    }
  }

  function samplePackHTML(pack) {
    const isFav = favorites.has(pack.id);
    return `
      <article class="beat-card" data-id="${pack.id}">
        <div class="beat-cover"${pack.cover ? "" : ` style="${coverStyle(pack)}"`}>
          ${pack.cover
            ? `<img class="beat-cover-img" src="${pack.cover}" alt="${pack.title} cover art" width="400" height="400" loading="lazy">`
            : `<span class="monogram">${monogram(pack.title)}</span>`}
          ${isNew(pack) ? '<span class="new-badge">New</span>' : ""}
          <button class="icon-btn beat-fav${isFav ? " is-active" : ""}" data-action="favorite" aria-label="${isFav ? "Remove " + pack.title + " from favorites" : "Add " + pack.title + " to favorites"}" aria-pressed="${isFav}">
            ${heartIcon(isFav)}
          </button>
        </div>
        <div class="beat-info">
          <p class="beat-title">${pack.title}</p>
          <div class="beat-tags">
            <span class="beat-tag">${pack.tag}</span>
          </div>
          <p class="beat-meta">${pack.files}</p>
        </div>
        <div class="beat-footer">
          <span class="beat-price">${money.format(pack.price)}</span>
          <button class="btn btn-outline beat-license-btn" data-action="add-sample">Add to Cart</button>
        </div>
      </article>
    `;
  }

  function renderSamples() {
    sampleGrid.innerHTML = SAMPLES.map(samplePackHTML).join("");
  }

  function tierCardHTML(tier) {
    const { currency, integer, fraction } = moneyParts(tier.price);
    return `
      <article class="tier-card${tier.featured ? " is-featured" : ""}">
        ${tier.featured ? '<p class="tier-badge">Most Popular</p>' : ""}
        <h3>${tier.label}</h3>
        <p class="tier-price"><span>${currency}${integer}</span>.${fraction}</p>
        <ul class="tier-features">${(tier.features || []).map((f) => `<li>${f}</li>`).join("")}</ul>
        <button class="btn ${tier.featured ? "btn-primary" : "btn-outline"} tier-select" data-tier="${tier.key}">Select ${tier.label}</button>
      </article>
    `;
  }

  function setupSocialLink(sel, url) {
    const el = $(sel);
    if (!url) { el.hidden = true; return; }
    el.hidden = false;
    el.href = url;
  }

  function renderSiteContent() {
    document.title = SITE.meta.title;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.content = SITE.meta.description;

    const logoLink = $("#logoLink");
    logoLink.childNodes[0].textContent = SITE.brandPart1;
    $("#logoPart2").textContent = SITE.brandPart2;

    $("#heroEyebrow").textContent = SITE.hero.eyebrow;
    $("#heroTitle").innerHTML = `${SITE.hero.titleLine1}<br>${SITE.hero.titleLine2}`;
    $("#heroSub").textContent = SITE.hero.subtitle;
    $("#heroCtaPrimary").textContent = SITE.hero.ctaPrimary;
    $("#heroCtaSecondary").textContent = SITE.hero.ctaSecondary;

    $("#aboutTitle").textContent = SITE.about.title;
    $("#aboutBio1").textContent = SITE.about.bio1;
    $("#aboutBio2").textContent = SITE.about.bio2;
    $("#statsRow").innerHTML = SITE.about.stats.map((s) => `<div class="stat"><span class="stat-num">${s.num}</span><span class="stat-label">${s.label}</span></div>`).join("");

    $("#licensingTitle").textContent = SITE.licensing.title;
    $("#licensingSub").textContent = SITE.licensing.subtitle;
    $("#tierGrid").innerHTML = SITE.licensing.tiers.map(tierCardHTML).join("");

    $("#contactTitle").textContent = SITE.contact.title;
    $("#contactSub").textContent = SITE.contact.subtitle;
    $("#contactEmail").textContent = SITE.contact.email;
    $("#contactEmail").href = `mailto:${SITE.contact.email}`;
    setupSocialLink("#socialInstagram", SITE.contact.instagram);
    setupSocialLink("#socialYoutube", SITE.contact.youtube);
    setupSocialLink("#socialSoundcloud", SITE.contact.soundcloud);

    $("#footerBrand").textContent = SITE.about.title;
    $("#footerNote").textContent = SITE.footer.note;
  }

  function renderFilterPills() {
    const allPill = filterPills.querySelector('[data-genre="all"]');
    filterPills.innerHTML = "";
    filterPills.appendChild(allPill);
    GENRES.forEach((g) => {
      const btn = document.createElement("button");
      btn.className = "pill";
      btn.dataset.genre = g.key;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", "false");
      btn.textContent = g.label;
      filterPills.appendChild(btn);
    });
    const favPill = document.createElement("button");
    favPill.className = "pill pill-fav";
    favPill.dataset.genre = "favorites";
    favPill.setAttribute("role", "tab");
    favPill.setAttribute("aria-selected", "false");
    favPill.innerHTML = `${heartIcon(true)}<span>Favorites</span>`;
    filterPills.appendChild(favPill);
    syncActivePill();
  }

  function syncActivePill() {
    $$(".pill", filterPills).forEach((p) => {
      const active = p.dataset.genre === state.filter;
      p.classList.toggle("is-active", active);
      p.setAttribute("aria-selected", String(active));
    });
  }

  /* ---------------------------------------------------------------------
   * Player bar
   * ------------------------------------------------------------------- */

  async function playBeat(id) {
    const beat = BEATS.find((b) => b.id === id);
    if (!beat) return;

    state.currentId = id;
    state.isPlaying = true;

    playerTitle.textContent = beat.title;
    playerGenre.textContent = GENRE_LABELS[beat.genre];
    playerBpm.textContent = beat.bpm;
    playerKey.textContent = beat.key;
    playerArt.setAttribute("style", coverStyle(beat));
    playerPlayIcon.innerHTML = '<rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/>';
    playerBar.hidden = false;
    requestAnimationFrame(() => playerBar.classList.add("is-open"));

    renderCatalog();
    await AudioEngine.play(beat);
  }

  function stopPlayback() {
    AudioEngine.stop();
    state.isPlaying = false;
    playerPlayIcon.innerHTML = '<path d="M8 5v14l11-7z"/>';
    renderCatalog();
  }

  function togglePlayPause() {
    if (!state.currentId) return;
    if (state.isPlaying) {
      stopPlayback();
    } else {
      playBeat(state.currentId);
    }
  }

  function stepTrack(dir) {
    const list = getFilteredBeats().length ? getFilteredBeats() : BEATS;
    const idx = list.findIndex((b) => b.id === state.currentId);
    const next = list[(idx + dir + list.length) % list.length] || list[0];
    if (next) playBeat(next.id);
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  setInterval(() => {
    if (state.isPlaying) playerTime.textContent = formatTime(AudioEngine.elapsed());
  }, 500);

  /* ---------------------------------------------------------------------
   * Cart + licensing
   * ------------------------------------------------------------------- */

  const cartCount = $("#cartCount");
  const cartItems = $("#cartItems");
  const cartSubtotal = $("#cartSubtotal");
  const checkoutBtn = $("#checkoutBtn");
  const cartDrawer = $("#cartDrawer");
  const overlay = $("#overlay");
  const licenseModal = $("#licenseModal");
  const modalBeatTitle = $("#modalBeatTitle");
  const modalBeatMeta = $("#modalBeatMeta");
  const modalTiers = $("#modalTiers");
  const checkoutModal = $("#checkoutModal");
  const checkoutSummary = $("#checkoutSummary");
  const checkoutMailto = $("#checkoutMailto");

  let modalBeatId = null;

  function openLicenseModal(beatId) {
    const beat = BEATS.find((b) => b.id === beatId);
    if (!beat) return;
    modalBeatId = beatId;
    modalBeatTitle.textContent = beat.title;
    modalBeatMeta.textContent = `${GENRE_LABELS[beat.genre]} · ${beat.bpm} BPM · ${beat.key}`;
    modalTiers.innerHTML = Object.entries(TIERS).map(([key, tier]) => `
      <button class="modal-tier-btn" data-tier="${key}">
        <span>${tier.label}</span>
        <strong>${money.format(tier.price)}</strong>
      </button>
    `).join("");
    showModal(licenseModal);
  }

  function addToCart(beatId, tierKey) {
    const beat = BEATS.find((b) => b.id === beatId);
    const tier = TIERS[tierKey];
    if (!beat || !tier) return;
    state.cart.push({ cartId: `${beatId}-${tierKey}-${Date.now()}`, beatId, title: beat.title, tierKey, tierLabel: tier.label, price: tier.price });
    updateCartUI();
    closeModal(licenseModal);
    openCart();
  }

  function addSampleToCart(sampleId) {
    const pack = SAMPLES.find((s) => s.id === sampleId);
    if (!pack) return;
    state.cart.push({ cartId: `${sampleId}-${Date.now()}`, beatId: sampleId, title: pack.title, tierKey: "sample", tierLabel: pack.tag, price: pack.price });
    updateCartUI();
    openCart();
  }

  function removeFromCart(cartId) {
    state.cart = state.cart.filter((item) => item.cartId !== cartId);
    updateCartUI();
  }

  function updateCartUI() {
    const count = state.cart.length;
    cartCount.hidden = count === 0;
    cartCount.textContent = count;

    cartItems.innerHTML = count
      ? state.cart.map((item) => `
          <div class="cart-item" data-cart-id="${item.cartId}">
            <div class="cart-item-info">
              <p class="cart-item-title">${item.title}</p>
              <p class="cart-item-tier">${item.tierLabel}</p>
              <button class="cart-item-remove" data-action="remove">Remove</button>
            </div>
            <span class="cart-item-price">${money.format(item.price)}</span>
          </div>
        `).join("")
      : `<p class="cart-empty">Your cart is empty. Browse the catalog and license a beat to get started.</p>`;

    const subtotal = state.cart.reduce((sum, item) => sum + item.price, 0);
    cartSubtotal.textContent = money.format(subtotal);
    checkoutBtn.disabled = count === 0;
  }

  function openCart() {
    cartDrawer.classList.add("is-open");
    cartDrawer.setAttribute("aria-hidden", "false");
    overlay.hidden = false;
    $("#cartToggle").setAttribute("aria-expanded", "true");
  }
  function closeCart() {
    cartDrawer.classList.remove("is-open");
    cartDrawer.setAttribute("aria-hidden", "true");
    overlay.hidden = true;
    $("#cartToggle").setAttribute("aria-expanded", "false");
  }

  function showModal(modal) {
    modal.hidden = false;
    overlay.hidden = false;
  }
  function closeModal(modal) {
    modal.hidden = true;
    if (cartDrawer && !cartDrawer.classList.contains("is-open")) overlay.hidden = true;
  }

  function openCheckout() {
    if (!state.cart.length) return;
    checkoutSummary.innerHTML = state.cart.map((item) => `
      <div class="modal-order-row"><span>${item.title} — ${item.tierLabel}</span><span>${money.format(item.price)}</span></div>
    `).join("") + `<div class="modal-order-row modal-order-total"><span>Total</span><span>${money.format(state.cart.reduce((s, i) => s + i.price, 0))}</span></div>`;

    const body = state.cart.map((i) => `${i.title} (${i.tierLabel}) - ${money.format(i.price)}`).join("%0D%0A");
    checkoutMailto.href = `mailto:${SITE.contact.email}?subject=${encodeURIComponent(`Beat order — ${SITE.about.title}`)}&body=${encodeURIComponent("I'd like to license:")}%0D%0A${body}`;

    closeCart();
    showModal(checkoutModal);
  }

  /* ---------------------------------------------------------------------
   * Event wiring
   * ------------------------------------------------------------------- */

  beatGrid.addEventListener("click", (e) => {
    const card = e.target.closest(".beat-card");
    if (!card) return;
    const id = card.dataset.id;
    const action = e.target.closest("[data-action]")?.dataset.action;

    if (action === "play") {
      if (state.currentId === id && state.isPlaying) stopPlayback();
      else playBeat(id);
    } else if (action === "license") {
      openLicenseModal(id);
    } else if (action === "favorite") {
      toggleFavorite(id);
      if (state.filter === "favorites") renderCatalogTransition(); else renderCatalog();
    }
  });

  sampleGrid.addEventListener("click", (e) => {
    const card = e.target.closest(".beat-card");
    if (!card) return;
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "add-sample") {
      addSampleToCart(card.dataset.id);
    } else if (action === "favorite") {
      toggleFavorite(card.dataset.id);
      renderSamples();
    }
  });

  filterPills.addEventListener("click", (e) => {
    const pill = e.target.closest(".pill");
    if (!pill) return;
    state.filter = pill.dataset.genre;
    syncActivePill();
    syncURL();
    renderCatalogTransition();
  });

  searchInput.addEventListener("input", (e) => {
    state.search = e.target.value;
    syncURL();
    renderCatalogTransition();
  });

  sortSelect.addEventListener("change", (e) => {
    state.sort = e.target.value;
    syncURL();
    renderCatalogTransition();
  });

  $("#playerPlay").addEventListener("click", togglePlayPause);
  $("#playerPrev").addEventListener("click", () => stepTrack(-1));
  $("#playerNext").addEventListener("click", () => stepTrack(1));
  $("#playerClose").addEventListener("click", () => {
    stopPlayback();
    playerBar.classList.remove("is-open");
    setTimeout(() => { playerBar.hidden = true; }, 400);
    state.currentId = null;
  });
  $("#playerLicense").addEventListener("click", () => { if (state.currentId) openLicenseModal(state.currentId); });
  volumeSlider.addEventListener("input", (e) => AudioEngine.setVolume(parseFloat(e.target.value)));

  $("#playReel").addEventListener("click", () => {
    document.querySelector("#catalog").scrollIntoView({ behavior: "smooth" });
    playBeat(BEATS[0].id);
  });

  $("#cartToggle").addEventListener("click", () => {
    if (cartDrawer.classList.contains("is-open")) closeCart(); else openCart();
  });
  $("#cartClose").addEventListener("click", closeCart);
  overlay.addEventListener("click", () => { closeCart(); closeModal(licenseModal); closeModal(checkoutModal); });

  cartItems.addEventListener("click", (e) => {
    if (e.target.dataset.action === "remove") {
      const cartId = e.target.closest("[data-cart-id]").dataset.cartId;
      removeFromCart(cartId);
    }
  });

  modalTiers.addEventListener("click", (e) => {
    const btn = e.target.closest(".modal-tier-btn");
    if (btn && modalBeatId) addToCart(modalBeatId, btn.dataset.tier);
  });

  $("#modalClose").addEventListener("click", () => closeModal(licenseModal));
  $("#checkoutModalClose").addEventListener("click", () => closeModal(checkoutModal));
  checkoutBtn.addEventListener("click", openCheckout);

  $("#tierGrid").addEventListener("click", (e) => {
    if (e.target.closest(".tier-select")) {
      document.querySelector("#catalog").scrollIntoView({ behavior: "smooth" });
    }
  });

  $("#newsletterForm").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#newsletterNote").hidden = false;
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeCart();
      closeModal(licenseModal);
      closeModal(checkoutModal);
      return;
    }

    const tag = document.activeElement?.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable;
    if (typing || !state.currentId) return;

    if (e.code === "Space") {
      e.preventDefault();
      togglePlayPause();
    } else if (e.code === "ArrowRight") {
      stepTrack(1);
    } else if (e.code === "ArrowLeft") {
      stepTrack(-1);
    }
  });

  const navBurger = $("#navBurger");
  const navLinks = $("#navLinks");
  navBurger.addEventListener("click", () => {
    const isOpen = navLinks.classList.toggle("is-open");
    navBurger.setAttribute("aria-expanded", String(isOpen));
  });
  $$("#navLinks a").forEach((a) => a.addEventListener("click", () => {
    navLinks.classList.remove("is-open");
    navBurger.setAttribute("aria-expanded", "false");
  }));

  window.addEventListener("scroll", () => {
    $("#nav").classList.toggle("is-scrolled", window.scrollY > 12);
  }, { passive: true });

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });
  $$(".reveal").forEach((el) => io.observe(el));

  /* ---------------------------------------------------------------------
   * Init
   * ------------------------------------------------------------------- */

  (async () => {
    $("#year").textContent = new Date().getFullYear();
    searchInput.value = state.search;
    sortSelect.value = state.sort;
    beatGrid.innerHTML = skeletonHTML(6);
    sampleGrid.innerHTML = skeletonHTML(6);

    await loadContent();
    renderSiteContent();
    renderFilterPills();
    renderCatalog();
    renderSamples();
    updateCartUI();
    setupVisualizer(heroCanvas, { barCount: 64, color: "#e8a33d", idleColor: "rgba(232,163,61,0.18)" });
    setupVisualizer(playerCanvas, { barCount: 40, color: "#3fe1c4", idleColor: "rgba(63,225,196,0.12)" });
  })();
})();
