(() => {
  "use strict";

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  /* ---------------------------------------------------------------------
   * File-system state
   * ------------------------------------------------------------------- */

  let rootHandle = null;
  let dataDir = null;
  let audioBeatsDir = null;
  let coversDir = null;

  let genres = [];
  let beats = [];
  let samples = [];
  let site = null;

  let activeTab = "beats";
  let editing = null; // { type: 'beat'|'sample', id: string|null }

  const DEFAULT_SITE = {
    brandPart1: "VOLOSH", brandPart2: "BEATS",
    meta: { title: "", description: "" },
    hero: { eyebrow: "", titleLine1: "", titleLine2: "", subtitle: "", ctaPrimary: "", ctaSecondary: "" },
    about: { title: "", bio1: "", bio2: "", stats: [{ num: "", label: "" }, { num: "", label: "" }, { num: "", label: "" }] },
    licensing: {
      title: "", subtitle: "",
      tiers: [
        { key: "mp3", label: "", price: 0, featured: false, features: [] },
        { key: "wav", label: "", price: 0, featured: true, features: [] },
        { key: "exclusive", label: "", price: 0, featured: false, features: [] },
      ],
    },
    contact: { title: "", subtitle: "", email: "", instagram: "", youtube: "", soundcloud: "" },
    footer: { note: "" },
  };

  /* ---------------------------------------------------------------------
   * IndexedDB — remember the picked folder handle between visits
   * ------------------------------------------------------------------- */

  function idbOpen() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("voloshbeats-admin", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("handles");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbGet(key) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("handles", "readonly");
      const req = tx.objectStore("handles").get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }
  async function idbSet(key, val) {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("handles", "readwrite");
      tx.objectStore("handles").put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ---------------------------------------------------------------------
   * File helpers
   * ------------------------------------------------------------------- */

  async function readJSON(dir, name, fallback) {
    try {
      const fh = await dir.getFileHandle(name);
      const file = await fh.getFile();
      return JSON.parse(await file.text());
    } catch (e) {
      return fallback;
    }
  }

  async function writeJSON(dir, name, data) {
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(data, null, 2) + "\n");
    await w.close();
  }

  async function saveFile(dir, filename, file) {
    const fh = await dir.getFileHandle(filename, { create: true });
    const w = await fh.createWritable();
    await w.write(file);
    await w.close();
    return filename;
  }

  function slugify(str) {
    return (
      str
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || "item"
    );
  }

  function uniqueId(base, existingIds) {
    let id = base;
    let n = 2;
    while (existingIds.includes(id)) id = `${base}-${n++}`;
    return id;
  }

  function extOf(filename) {
    const parts = filename.split(".");
    return parts.length > 1 ? parts.pop().toLowerCase() : "bin";
  }

  /* ---------------------------------------------------------------------
   * Connect flow
   * ------------------------------------------------------------------- */

  const connectScreen = $("#connectScreen");
  const managerScreen = $("#managerScreen");
  const connectBtn = $("#connectBtn");
  const reconnectBtn = $("#reconnectBtn");
  const connectError = $("#connectError");
  const unsupportedNote = $("#unsupportedNote");
  const connStatus = $("#connStatus");

  function showError(msg) {
    connectError.textContent = msg;
    connectError.hidden = false;
  }

  async function connectRoot(handle) {
    dataDir = await handle.getDirectoryHandle("data");
    const audioRoot = await handle.getDirectoryHandle("audio", { create: true });
    audioBeatsDir = await audioRoot.getDirectoryHandle("beats", { create: true });
    const imagesRoot = await handle.getDirectoryHandle("images", { create: true });
    coversDir = await imagesRoot.getDirectoryHandle("covers", { create: true });

    rootHandle = handle;
    genres = (await readJSON(dataDir, "genres.json", [])) || [];
    beats = (await readJSON(dataDir, "beats.json", [])) || [];
    samples = (await readJSON(dataDir, "samples.json", [])) || [];
    site = (await readJSON(dataDir, "site.json", null)) || DEFAULT_SITE;

    connectScreen.hidden = true;
    managerScreen.hidden = false;
    connStatus.hidden = false;
    connStatus.textContent = "● Подключено";
    renderGenreOptions();
    renderGrids();
    populateSiteForm();
  }

  async function pickFolder() {
    connectError.hidden = true;
    try {
      const handle = await window.showDirectoryPicker();
      await handle.getDirectoryHandle("data");
      await idbSet("root", handle);
      await connectRoot(handle);
    } catch (e) {
      if (e.name === "AbortError") return;
      showError(
        "Не получилось подключить эту папку. Убедись, что выбрал папку «my beats» " +
        "(там, где лежит index.html и папка data) — не саму data, не диск целиком."
      );
    }
  }

  connectBtn.addEventListener("click", pickFolder);
  reconnectBtn.addEventListener("click", async () => {
    const stored = await idbGet("root");
    if (!stored) return pickFolder();
    try {
      if ((await stored.requestPermission({ mode: "readwrite" })) === "granted") {
        await connectRoot(stored);
      } else {
        showError("Доступ не выдан — попробуй ещё раз или выбери папку заново.");
      }
    } catch (e) {
      pickFolder();
    }
  });

  async function init() {
    if (!window.showDirectoryPicker) {
      unsupportedNote.hidden = false;
      connectBtn.hidden = true;
      return;
    }
    const stored = await idbGet("root");
    if (!stored) return;
    try {
      const perm = await stored.queryPermission({ mode: "readwrite" });
      if (perm === "granted") {
        await connectRoot(stored);
      } else {
        reconnectBtn.hidden = false;
      }
    } catch (e) {
      /* stored handle no longer valid — fall back to manual connect */
    }
  }

  /* ---------------------------------------------------------------------
   * Rendering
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
  function genreLabel(key) {
    const g = genres.find((g) => g.key === key);
    return g ? g.label : key;
  }

  const editIcon = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const trashIcon = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>';

  function itemCardHTML(item, type) {
    const meta = type === "beat" ? `${genreLabel(item.genre)} · ${item.bpm} BPM · ${item.key}` : item.tag;
    return `
      <article class="beat-card" data-id="${item.id}" data-type="${type}">
        <div class="beat-cover" style="${coverStyle(item)}">
          ${item.cover ? "" : `<span class="monogram">${monogram(item.title)}</span>`}
        </div>
        <div class="beat-info">
          <p class="beat-title">${item.title}</p>
          <p class="beat-meta">${meta}</p>
        </div>
        <div class="beat-footer">
          <span class="beat-price">$${Number(item.price).toFixed(2)}</span>
          <div class="admin-card-actions">
            <button class="icon-btn" data-action="edit" aria-label="Edit ${item.title}">${editIcon}</button>
            <button class="icon-btn" data-action="delete" aria-label="Delete ${item.title}">${trashIcon}</button>
          </div>
        </div>
      </article>
    `;
  }

  function addCardHTML(type) {
    const label = type === "beat" ? "Добавить бит" : "Добавить сэмпл";
    return `<button type="button" class="beat-card admin-add-card" data-action="add" data-type="${type}"><span class="admin-plus">+</span><span>${label}</span></button>`;
  }

  function renderGrids() {
    $("#adminBeatGrid").innerHTML = addCardHTML("beat") + beats.map((b) => itemCardHTML(b, "beat")).join("");
    $("#adminSampleGrid").innerHTML = addCardHTML("sample") + samples.map((s) => itemCardHTML(s, "sample")).join("");
  }

  function renderGenreOptions() {
    const select = $("#fGenre");
    select.innerHTML = genres.map((g) => `<option value="${g.key}">${g.label}</option>`).join("");
  }

  /* ---------------------------------------------------------------------
   * Tabs
   * ------------------------------------------------------------------- */

  $$(".admin-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeTab = tab.dataset.tab;
      $$(".admin-tab").forEach((t) => {
        t.classList.toggle("is-active", t === tab);
        t.setAttribute("aria-selected", String(t === tab));
      });
      $("#beatsPanel").hidden = activeTab !== "beats";
      $("#samplesPanel").hidden = activeTab !== "samples";
      $("#sitePanel").hidden = activeTab !== "site";
    });
  });

  /* ---------------------------------------------------------------------
   * Modal / form
   * ------------------------------------------------------------------- */

  const itemModal = $("#itemModal");
  const itemForm = $("#itemForm");
  const formError = $("#formError");
  const newGenreField = $("#newGenreField");

  let formDirty = false;
  itemForm.addEventListener("input", () => { formDirty = true; });
  $("#siteForm").addEventListener("input", () => { formDirty = true; });
  window.addEventListener("beforeunload", (e) => {
    if (!formDirty) return;
    e.preventDefault();
    e.returnValue = "";
  });

  function openForm(type, item) {
    editing = { type, id: item ? item.id : null };
    formDirty = false;
    itemForm.reset();
    formError.hidden = true;
    newGenreField.hidden = true;
    $("#fCoverHint").textContent = item && item.cover ? `Сейчас: ${item.cover}` : "";
    $("#fAudioHint").textContent = item && item.audio ? `Сейчас: ${item.audio}` : "";

    const isBeat = type === "beat";
    $("#beatOnlyFields").hidden = !isBeat;
    $("#beatOnlyFields2").hidden = !isBeat;
    $("#audioField").hidden = !isBeat;
    $("#sampleTagField").hidden = isBeat;
    $("#sampleFilesField").hidden = isBeat;

    $("#itemModalEyebrow").textContent = isBeat ? "БИТ" : "СЭМПЛ-ПАК";
    $("#itemModalTitle").textContent = item ? `Редактировать: ${item.title}` : isBeat ? "Добавить бит" : "Добавить сэмпл";

    if (item) {
      $("#fTitle").value = item.title;
      $("#fPrice").value = item.price;
      if (isBeat) {
        $("#fGenre").value = item.genre;
        $("#fBpm").value = item.bpm;
        $("#fKey").value = item.key;
      } else {
        $("#fTag").value = item.tag;
        $("#fFiles").value = item.files;
      }
    }

    itemModal.hidden = false;
  }

  function closeForm() {
    itemModal.hidden = true;
    editing = null;
  }

  $("#itemModalClose").addEventListener("click", closeForm);
  itemModal.addEventListener("click", (e) => { if (e.target === itemModal) closeForm(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !itemModal.hidden) closeForm(); });

  $("#addGenreBtn").addEventListener("click", () => {
    newGenreField.hidden = !newGenreField.hidden;
    if (!newGenreField.hidden) $("#fNewGenre").focus();
  });

  $("#adminBeatGrid").addEventListener("click", (e) => handleGridClick(e, "beat", beats));
  $("#adminSampleGrid").addEventListener("click", (e) => handleGridClick(e, "sample", samples));

  function handleGridClick(e, type, list) {
    const addBtn = e.target.closest('[data-action="add"]');
    if (addBtn) return openForm(type);

    const card = e.target.closest(".beat-card[data-id]");
    if (!card) return;
    const item = list.find((i) => i.id === card.dataset.id);
    if (!item) return;

    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "edit") openForm(type, item);
    else if (action === "delete") deleteItem(type, item.id);
  }

  async function deleteItem(type, id) {
    const list = type === "beat" ? beats : samples;
    const item = list.find((i) => i.id === id);
    if (!item) return;
    if (!confirm(`Удалить «${item.title}»? Файлы обложки/аудио останутся на диске, но пропадут из каталога сайта.`)) return;

    if (type === "beat") {
      beats = beats.filter((b) => b.id !== id);
      await writeJSON(dataDir, "beats.json", beats);
    } else {
      samples = samples.filter((s) => s.id !== id);
      await writeJSON(dataDir, "samples.json", samples);
    }
    renderGrids();
    toast("Удалено");
  }

  itemForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    formError.hidden = true;
    const submitBtn = itemForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "Сохраняю…";

    try {
      await saveItem();
      closeForm();
    } catch (err) {
      formError.textContent = "Не получилось сохранить: " + err.message;
      formError.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Сохранить";
    }
  });

  async function saveItem() {
    const { type, id: editingId } = editing;
    const title = $("#fTitle").value.trim();
    const price = parseFloat($("#fPrice").value);
    if (!title) throw new Error("укажи название");
    if (Number.isNaN(price)) throw new Error("укажи цену");

    const isBeat = type === "beat";
    const list = isBeat ? beats : samples;
    const existing = editingId ? list.find((i) => i.id === editingId) : null;

    let id = existing ? existing.id : uniqueId(slugify(title), list.map((i) => i.id));

    let genreKey = null;
    if (isBeat) {
      const newGenreName = $("#fNewGenre").value.trim();
      if (newGenreName) {
        const key = uniqueId(slugify(newGenreName), genres.map((g) => g.key));
        genres.push({ key, label: newGenreName });
        await writeJSON(dataDir, "genres.json", genres);
        renderGenreOptions();
        genreKey = key;
      } else {
        genreKey = $("#fGenre").value;
      }
    }

    let coverPath = existing ? existing.cover || "" : "";
    const coverFile = $("#fCover").files[0];
    if (coverFile) {
      const filename = `${id}.${extOf(coverFile.name)}`;
      await saveFile(coversDir, filename, coverFile);
      coverPath = `images/covers/${filename}`;
    }

    let audioPath = existing && isBeat ? existing.audio || "" : "";
    if (isBeat) {
      const audioFile = $("#fAudio").files[0];
      if (audioFile) {
        const filename = `${id}.${extOf(audioFile.name)}`;
        await saveFile(audioBeatsDir, filename, audioFile);
        audioPath = `audio/beats/${filename}`;
      }
    }

    const base = { id, title, price, cover: coverPath, hue: existing ? existing.hue : hashHue(id), addedAt: existing ? existing.addedAt : new Date().toISOString() };
    const item = isBeat
      ? { ...base, genre: genreKey, bpm: parseInt($("#fBpm").value, 10) || 0, key: $("#fKey").value.trim() || "—", audio: audioPath }
      : { ...base, tag: $("#fTag").value.trim() || "Sample Pack", files: $("#fFiles").value.trim() || "—" };

    if (existing) {
      const idx = list.findIndex((i) => i.id === existing.id);
      list[idx] = item;
    } else {
      list.push(item);
    }

    if (isBeat) {
      beats = list;
      await writeJSON(dataDir, "beats.json", beats);
    } else {
      samples = list;
      await writeJSON(dataDir, "samples.json", samples);
    }

    renderGrids();
    formDirty = false;
    toast(existing ? "Изменения сохранены" : "Добавлено на сайт");
  }

  /* ---------------------------------------------------------------------
   * Site settings form
   * ------------------------------------------------------------------- */

  function populateSiteForm() {
    const s = site;
    $("#sBrandPart1").value = s.brandPart1;
    $("#sBrandPart2").value = s.brandPart2;
    $("#sMetaTitle").value = s.meta.title;
    $("#sMetaDesc").value = s.meta.description;

    $("#sHeroEyebrow").value = s.hero.eyebrow;
    $("#sHeroLine1").value = s.hero.titleLine1;
    $("#sHeroLine2").value = s.hero.titleLine2;
    $("#sHeroSub").value = s.hero.subtitle;
    $("#sHeroCta1").value = s.hero.ctaPrimary;
    $("#sHeroCta2").value = s.hero.ctaSecondary;

    $("#sAboutTitle").value = s.about.title;
    $("#sAboutBio1").value = s.about.bio1;
    $("#sAboutBio2").value = s.about.bio2;
    [0, 1, 2].forEach((i) => {
      $(`#sStat${i + 1}Num`).value = s.about.stats[i]?.num || "";
      $(`#sStat${i + 1}Label`).value = s.about.stats[i]?.label || "";
    });

    $("#sLicTitle").value = s.licensing.title;
    $("#sLicSub").value = s.licensing.subtitle;
    s.licensing.tiers.forEach((tier, i) => {
      $(`#sTier${i}Label`).value = tier.label;
      $(`#sTier${i}Price`).value = tier.price;
      $(`#sTier${i}Features`).value = (tier.features || []).join("\n");
    });
    const featuredIdx = s.licensing.tiers.findIndex((t) => t.featured);
    $("#sFeaturedTier").value = String(featuredIdx >= 0 ? featuredIdx : 1);

    $("#sContactTitle").value = s.contact.title;
    $("#sContactSub").value = s.contact.subtitle;
    $("#sContactEmail").value = s.contact.email;
    $("#sInstagram").value = s.contact.instagram === "#" ? "" : s.contact.instagram;
    $("#sYoutube").value = s.contact.youtube === "#" ? "" : s.contact.youtube;
    $("#sSoundcloud").value = s.contact.soundcloud === "#" ? "" : s.contact.soundcloud;

    $("#sFooterNote").value = s.footer.note;
  }

  $("#siteForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = $("#siteFormError");
    errorEl.hidden = true;
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "Сохраняю…";

    try {
      const featuredIdx = parseInt($("#sFeaturedTier").value, 10);
      const tierKeys = ["mp3", "wav", "exclusive"];
      site = {
        brandPart1: $("#sBrandPart1").value.trim(),
        brandPart2: $("#sBrandPart2").value.trim(),
        meta: { title: $("#sMetaTitle").value.trim(), description: $("#sMetaDesc").value.trim() },
        hero: {
          eyebrow: $("#sHeroEyebrow").value.trim(),
          titleLine1: $("#sHeroLine1").value.trim(),
          titleLine2: $("#sHeroLine2").value.trim(),
          subtitle: $("#sHeroSub").value.trim(),
          ctaPrimary: $("#sHeroCta1").value.trim(),
          ctaSecondary: $("#sHeroCta2").value.trim(),
        },
        about: {
          title: $("#sAboutTitle").value.trim(),
          bio1: $("#sAboutBio1").value.trim(),
          bio2: $("#sAboutBio2").value.trim(),
          stats: [0, 1, 2].map((i) => ({ num: $(`#sStat${i + 1}Num`).value.trim(), label: $(`#sStat${i + 1}Label`).value.trim() })),
        },
        licensing: {
          title: $("#sLicTitle").value.trim(),
          subtitle: $("#sLicSub").value.trim(),
          tiers: [0, 1, 2].map((i) => ({
            key: tierKeys[i],
            label: $(`#sTier${i}Label`).value.trim(),
            price: parseFloat($(`#sTier${i}Price`).value) || 0,
            featured: i === featuredIdx,
            features: $(`#sTier${i}Features`).value.split("\n").map((f) => f.trim()).filter(Boolean),
          })),
        },
        contact: {
          title: $("#sContactTitle").value.trim(),
          subtitle: $("#sContactSub").value.trim(),
          email: $("#sContactEmail").value.trim(),
          instagram: $("#sInstagram").value.trim(),
          youtube: $("#sYoutube").value.trim(),
          soundcloud: $("#sSoundcloud").value.trim(),
        },
        footer: { note: $("#sFooterNote").value.trim() },
      };
      await writeJSON(dataDir, "site.json", site);
      formDirty = false;
      toast("Настройки сайта сохранены");
    } catch (err) {
      errorEl.textContent = "Не получилось сохранить: " + err.message;
      errorEl.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Сохранить настройки сайта";
    }
  });

  /* ---------------------------------------------------------------------
   * Toast
   * ------------------------------------------------------------------- */

  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  init();
})();
