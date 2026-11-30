(function () {
  "use strict";

  const cfg = window.CAPTEN_SITE_CONFIG || {};
  const i18n = window.CAPTEN_TRANSLATIONS || {};
  const DEFAULT_WA = cfg.whatsappNumber || "919693063267";
  const PAGE_SIZE = Number(cfg.itemsPerPage) || 24;
  const VALID_IMG_RE = /\.(jpe?g|png|webp|avif|gif)$/i;

  let categoryMeta = {
    "bags": { code: "BG", order: 1, en: "Ladies Bags & Clutches", hi: "लेडीज बैग और क्लच", bn: "লেডিস ব্যাগ ও ক্লাচ" },
    "dulhan-churi": { code: "DC", order: 2, en: "Dulhan Churi & Bangles", hi: "दुल्हन चूड़ी और कंगन", bn: "দুলহন চুড়ি ও বালা" },
    "dulhan-makeup-boxes": { code: "MB", order: 3, en: "Dulhan Makeup Boxes", hi: "दुल्हन मेकअप बॉक्स", bn: "দুলহন মেকআপ বক্স" },
    "gale-ka-set": { code: "GS", order: 4, en: "Bridal Gale Ka Set", hi: "गले का सेट (ब्राइडल हार)", bn: "গলার সেট (ব্রাইডাল হার)" },
    "ear-rings": { code: "ER", order: 5, en: "Earrings & Jhumkas", hi: "इयररिंग्स और झुमका", bn: "কানের দুল ও ঝুমকা" },
    "mangtikka": { code: "MT", order: 6, en: "Mangtikka & Matha Patti", hi: "मांगटीका और माथा पट्टी", bn: "মাংটিকা ও মাথাপট্টি" },
    "payal": { code: "PY", order: 7, en: "Payal & Anklets", hi: "पायल और एंकलेट", bn: "পায়েল ও নূপুর" },
    "rings": { code: "RG", order: 8, en: "Rings & Finger Sets", hi: "अंगूठी (रिंग्स)", bn: "আংটি (রিং সেট)" },
    "watches": { code: "WT", order: 9, en: "Watches & Bracelet Sets", hi: "घड़ियाँ और ब्रेसलेट सेट", bn: "ঘড়ি ও ব্রেসলেট সেট" },
    "lipstick": { code: "LP", order: 10, en: "Lipsticks & Lip Care", hi: "लिपस्टिक और लिप केयर", bn: "লিপস্টিক ও লিপ কেয়ার" },
    "makeup-brush": { code: "BR", order: 11, en: "Makeup Brushes & Kits", hi: "मेकअप ब्रश और किट", bn: "মেকআপ ব্রাশ ও কিট" },
    "makeup-powder": { code: "MP", order: 12, en: "Compact & Bridal Palettes", hi: "मेकअप पाउडर और पैलेट", bn: "মেকআপ পাউডার ও প্যালেট" },
    "nail-polish": { code: "NP", order: 13, en: "Nail Polish & Nail Art", hi: "नेल पॉलिश", bn: "নেল পলিশ" },
    "other-products": { code: "OT", order: 99, en: "Other Wholesale Items", hi: "अन्य थोक सामान", bn: "অন্যান্য পাইকারি পণ্য" }
  };

  const state = {
    lang: loadSavedLang(),
    categories: [],
    items: [],
    filteredItems: [],
    activeCategory: getInitialCategory(),
    visibleLimit: PAGE_SIZE,
    shortlist: loadShortlist(),
    lightboxIndex: -1
  };

  const els = {};

  function loadSavedLang() {
    try {
      const saved = localStorage.getItem("capten_lang");
      if (saved && i18n[saved]) return saved;
    } catch (_) {}
    return "en";
  }

  function loadShortlist() {
    try {
      const raw = localStorage.getItem("capten_shortlist");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveShortlist() {
    try {
      localStorage.setItem("capten_shortlist", JSON.stringify(state.shortlist));
    } catch (_) {}
  }

  function getInitialCategory() {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get("category") || "all";
    } catch (_) {
      return "all";
    }
  }

  function t(key) {
    const pack = i18n[state.lang] || i18n.en || {};
    return pack[key] || (i18n.en && i18n.en[key]) || key;
  }

  function trackEvent(name, params) {
    try {
      if (typeof window.gtag === "function") {
        window.gtag("event", name, params || {});
      }
    } catch (_) {}
  }

  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add("is-visible");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      els.toast.classList.remove("is-visible");
    }, 2200);
  }

  function getCategoryInfo(folderName) {
    const key = String(folderName || "").trim().toLowerCase();
    const m = categoryMeta[key];
    if (m) {
      return {
        id: folderName,
        code: m.code,
        order: Number(m.order) || 50,
        names: { en: m.en, hi: m.hi, bn: m.bn }
      };
    }
    const clean = folderName.replace(/[-_]+/g, " ").replace(/'/g, "").trim();
    const titled = clean.replace(/\b\w/g, (c) => c.toUpperCase()) || folderName;
    const words = titled.split(/\s+/).filter(Boolean);
    const code = words.length >= 2
      ? (words[0][0] + words[1][0]).toUpperCase()
      : titled.slice(0, 2).toUpperCase() || "PR";
    return {
      id: folderName,
      code,
      order: 50,
      names: { en: titled, hi: titled, bn: titled }
    };
  }

  function getCategoryLabel(catId) {
    const found = state.categories.find((c) => c.id === catId);
    if (found && found.names) {
      return found.names[state.lang] || found.names.en || catId;
    }
    const fallback = getCategoryInfo(catId);
    return fallback.names[state.lang] || fallback.names.en;
  }

  function cleanProductTitle(filename, catLabelEn, sku) {
    const stem = filename.replace(/\.[^.]+$/, "");
    let s = stem.replace(/^[\s\-_.]+|[\s\-_.]+$/g, "");
    s = s.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "");
    s = s.replace(/-(?:resized-)?original-ima[ehf][a-z0-9]+.*$/i, "");
    s = s.replace(/_[A-Z]{2}_[A-Z0-9_]+$/, "");
    s = s.replace(/\b[a-z0-9]{5,}_512\b/gi, "");
    s = s.replace(/_[0-9]+x[0-9]+px\b/gi, "");
    s = s.replace(/[_-]+/g, " ");
    s = s.replace(/[^\x20-\x7E]+/g, " ");
    s = s.replace(/\b(download|image|img|photo|pic|whatsapp image)\b/gi, "");
    s = s.replace(/\(\s*\d+\s*\)/g, "");
    s = s.replace(/\s+/g, " ").replace(/^[\s\-_.,:;!?|/]+|[\s\-_.,:;!?|/]+$/g, "");

    const words = (s.match(/[A-Za-z]{2,}/g) || []).filter((w) => !/^[0-9a-f]{5,}$/i.test(w));
    if (s.length < 4 || words.length === 0) {
      const shortCat = catLabelEn.split("&")[0].trim();
      return `${shortCat} - Design ${sku}`;
    }
    if (s.length > 64) {
      const sub = s.slice(0, 64);
      const idx = sub.lastIndexOf(" ");
      s = idx >= 12 ? sub.slice(0, idx).replace(/[\s\-_.,:;|/]+$/, "") : sub.trim();
    }
    if (s === s.toLowerCase() || s === s.toUpperCase()) {
      s = s.split(" ").map((w) => (w.length > 3 || w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w)).join(" ");
    }
    return s;
  }

  function buildCatalogFromRawPaths(rawEntries) {
    const byCat = new Map();
    for (const relPath of rawEntries) {
      const parts = relPath.split("/");
      if (parts.length !== 3 || parts[0] !== "raw_data") continue;
      const folder = parts[1];
      const file = parts[2];
      if (!file || file.startsWith(".") || !VALID_IMG_RE.test(file)) continue;
      if (!byCat.has(folder)) byCat.set(folder, []);
      byCat.get(folder).push(file);
    }

    const categories = [];
    const items = [];
    for (const [folder, files] of Array.from(byCat.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
      const info = getCategoryInfo(folder);
      const sortedFiles = files.sort((a, b) => a.localeCompare(b));
      sortedFiles.forEach((file, i) => {
        const sku = `CE-${info.code}-${String(i + 1).padStart(3, "0")}`;
        items.push({
          id: `${folder}/${file}`,
          sku,
          category: folder,
          categoryCode: info.code,
          title: cleanProductTitle(file, info.names.en, sku),
          image: `raw_data/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`,
          rawPath: `raw_data/${folder}/${file}`
        });
      });
      if (sortedFiles.length > 0) {
        categories.push({
          id: folder,
          code: info.code,
          order: info.order,
          names: info.names
        });
      }
    }
    categories.sort((a, b) => (a.order - b.order) || a.names.en.localeCompare(b.names.en));
    return { categories, items };
  }

  function applyCatalog(data) {
    if (!data || !Array.isArray(data.items)) return;
    state.categories = Array.isArray(data.categories) ? data.categories : [];
    state.items = data.items;
    if (state.activeCategory !== "all" && !state.categories.some((c) => c.id === state.activeCategory)) {
      state.activeCategory = "all";
    }
    renderCategories();
    renderFooterCategories();
    applyFilterAndRender(true);
    updateShortlistIndicators();
  }

  function detectRepoSlug() {
    if (cfg.githubRepoOverride) return cfg.githubRepoOverride.trim();
    const host = (window.location.hostname || "").toLowerCase();
    if (!host.endsWith(".github.io")) return "";
    const owner = host.replace(/\.github\.io$/, "");
    const segs = (window.location.pathname || "/").split("/").filter(Boolean);
    const repo = segs.length > 0 ? segs[0] : `${owner}.github.io`;
    return `${owner}/${repo}`;
  }

  async function syncLiveFromRepoIfHosted() {
    const slug = detectRepoSlug();
    if (!slug) return;

    const cacheKey = `capten_tree_${slug}`;
    let treeData = null;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && Date.now() - parsed.ts < 120000 && Array.isArray(parsed.paths)) {
          treeData = parsed.paths;
        }
      }
    } catch (_) {}

    if (!treeData) {
      try {
        const res = await fetch(`https://api.github.com/repos/${slug}/git/trees/HEAD?recursive=1`, {
          headers: { Accept: "application/vnd.github+json" }
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!json || !Array.isArray(json.tree)) return;
        treeData = json.tree
          .filter((node) => node.type === "blob" && typeof node.path === "string" && node.path.startsWith("raw_data/") && VALID_IMG_RE.test(node.path))
          .map((node) => node.path);
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), paths: treeData }));
        } catch (_) {}
      } catch (_) {
        return;
      }
    }

    if (!treeData || treeData.length === 0) return;

    const currentSig = state.items.map((x) => x.rawPath).sort().join("|");
    const liveSig = treeData.slice().sort().join("|");
    if (currentSig !== liveSig) {
      const rebuilt = buildCatalogFromRawPaths(treeData);
      if (rebuilt.items.length > 0) {
        applyCatalog(rebuilt);
      }
    }
  }

  async function loadCatalogData() {
    // 1. Instant paint from bundled fallback (works even on file://)
    if (window.CAPTEN_CATALOG) {
      applyCatalog(window.CAPTEN_CATALOG);
    }

    // 2. Refresh category metadata & catalog.json over HTTP(S)
    if (window.location.protocol !== "file:") {
      try {
        const metaRes = await fetch(`data/category-meta.json?v=${Date.now()}`, { cache: "no-store" });
        if (metaRes.ok) {
          const metaJson = await metaRes.json();
          if (metaJson && typeof metaJson === "object") {
            categoryMeta = metaJson;
          }
        }
      } catch (_) {}

      try {
        const res = await fetch(`data/catalog.json?v=${Date.now()}`, { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          if (json && Array.isArray(json.items)) {
            applyCatalog(json);
          }
        }
      } catch (_) {}

      // 3. Silent live folder check in case stock photos were just uploaded/deleted on GitHub
      syncLiveFromRepoIfHosted();
    }
  }

  function applyTranslations() {
    document.documentElement.lang = state.lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key) el.textContent = t(key);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.getAttribute("data-i18n-placeholder");
      if (key) el.setAttribute("placeholder", t(key));
    });
    document.querySelectorAll("[data-lang-btn]").forEach((btn) => {
      const isMatch = btn.getAttribute("data-lang-btn") === state.lang;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-pressed", String(isMatch));
    });
    if (els.heroWhatsappBtn) {
      els.heroWhatsappBtn.href = buildGeneralWhatsappUrl();
    }
    if (els.mobileDockWa) {
      els.mobileDockWa.href = buildGeneralWhatsappUrl();
    }
    if (els.headerWaCta) {
      els.headerWaCta.href = buildGeneralWhatsappUrl();
    }
    if (els.contactWaBtn) {
      els.contactWaBtn.href = buildGeneralWhatsappUrl();
    }
    if (els.aboutWaBtn) {
      els.aboutWaBtn.href = buildGeneralWhatsappUrl();
    }
    renderCategories();
    renderFooterCategories();
    applyFilterAndRender(false);
    renderShortlistDrawer();
    if (state.lightboxIndex >= 0) {
      renderLightboxContent();
    }
  }

  function setLanguage(lang) {
    if (!i18n[lang]) return;
    state.lang = lang;
    try {
      localStorage.setItem("capten_lang", lang);
    } catch (_) {}
    applyTranslations();
  }

  function buildWhatsappUrl(message) {
    return `https://wa.me/${DEFAULT_WA}?text=${encodeURIComponent(message)}`;
  }

  function buildGeneralWhatsappUrl() {
    return buildWhatsappUrl(t("waGeneralTemplate"));
  }

  function getAbsoluteImageUrl(relPath) {
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      try {
        return new URL(relPath, window.location.href).href;
      } catch (_) {}
    }
    return "";
  }

  function buildSingleItemWhatsappUrl(item) {
    const catName = getCategoryLabel(item.category);
    let msg = t("waSingleTemplate")
      .replace("{title}", item.title)
      .replace("{category}", catName)
      .replace("{sku}", item.sku);
    const fullImg = getAbsoluteImageUrl(item.image);
    if (fullImg) {
      msg += `\n• Photo: ${fullImg}`;
    }
    return buildWhatsappUrl(msg);
  }

  function renderCategories() {
    if (!els.categoryStrip) return;
    els.categoryStrip.innerHTML = "";

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = `cat-chip${state.activeCategory === "all" ? " is-active" : ""}`;
    allBtn.textContent = t("catAll");
    allBtn.addEventListener("click", () => selectCategory("all"));
    els.categoryStrip.appendChild(allBtn);

    state.categories.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `cat-chip${state.activeCategory === cat.id ? " is-active" : ""}`;
      btn.textContent = (cat.names && (cat.names[state.lang] || cat.names.en)) || cat.id;
      btn.addEventListener("click", () => selectCategory(cat.id));
      els.categoryStrip.appendChild(btn);
    });
  }

  function renderFooterCategories() {
    if (!els.footerCatList) return;
    els.footerCatList.innerHTML = "";
    state.categories.slice(0, 7).forEach((cat) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "footer-link-btn";
      btn.textContent = (cat.names && (cat.names[state.lang] || cat.names.en)) || cat.id;
      btn.addEventListener("click", () => {
        selectCategory(cat.id);
        document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
      });
      li.appendChild(btn);
      els.footerCatList.appendChild(li);
    });
  }

  function selectCategory(catId) {
    state.activeCategory = catId;
    state.visibleLimit = PAGE_SIZE;
    try {
      const url = new URL(window.location.href);
      if (catId === "all") url.searchParams.delete("category");
      else url.searchParams.set("category", catId);
      window.history.replaceState({}, "", url.toString());
    } catch (_) {}
    renderCategories();
    applyFilterAndRender(true);
    trackEvent("view_category", { category: catId });
  }

  let revealObserver = null;
  function setupRevealObserver() {
    if (revealObserver) revealObserver.disconnect();
    if (!("IntersectionObserver" in window)) {
      document.querySelectorAll(".product-card").forEach((c) => c.classList.add("is-visible"));
      return;
    }
    revealObserver = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          obs.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px 40px 0px", threshold: 0.04 });
  }

  function applyFilterAndRender(resetLimit) {
    if (resetLimit) state.visibleLimit = PAGE_SIZE;
    state.filteredItems = state.items.filter((item) => {
      return state.activeCategory === "all" || item.category === state.activeCategory;
    });

    if (els.filterStatusText) {
      const isFiltered = state.activeCategory !== "all";
      const catPart = state.activeCategory === "all" ? t("catAll") : getCategoryLabel(state.activeCategory);
      els.filterStatusText.textContent = isFiltered
        ? `${t("searchResultFiltered")}: ${catPart}`
        : t("searchResultAll");
    }

    renderProductGrid();
  }

  function renderProductGrid() {
    if (!els.productGrid) return;
    els.productGrid.innerHTML = "";
    setupRevealObserver();

    const slice = state.filteredItems.slice(0, state.visibleLimit);
    if (slice.length === 0) {
      els.emptyState?.removeAttribute("hidden");
      els.loadMoreWrap?.setAttribute("hidden", "");
      return;
    }
    els.emptyState?.setAttribute("hidden", "");

    const frag = document.createDocumentFragment();
    slice.forEach((item, idx) => {
      const card = document.createElement("article");
      card.className = "product-card";
      card.style.transitionDelay = `${Math.min(idx % 6, 5) * 30}ms`;

      const media = document.createElement("div");
      media.className = "product-media is-loading";
      media.setAttribute("role", "button");
      media.setAttribute("tabindex", "0");
      media.setAttribute("aria-label", `${item.title} (${item.sku})`);
      media.addEventListener("click", () => openLightbox(idx));
      media.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openLightbox(idx);
        }
      });

      const img = document.createElement("img");
      img.className = "product-img";
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = `${item.title} - ${getCategoryLabel(item.category)} Wholesale`;
      img.src = item.image;
      img.addEventListener("load", () => media.classList.remove("is-loading"));
      img.addEventListener("error", () => media.classList.remove("is-loading"));

      const b2bBadge = document.createElement("span");
      b2bBadge.className = "card-badge-b2b";
      b2bBadge.textContent = t("badgeWholesale");

      const zoomBtn = document.createElement("button");
      zoomBtn.type = "button";
      zoomBtn.className = "card-zoom-btn";
      zoomBtn.setAttribute("aria-label", item.title);
      zoomBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6M8 11h6"/></svg>';
      zoomBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openLightbox(idx);
      });

      media.appendChild(img);
      media.appendChild(b2bBadge);
      media.appendChild(zoomBtn);

      const body = document.createElement("div");
      body.className = "product-body";

      const metaRow = document.createElement("div");
      metaRow.className = "product-meta-row";

      const catTag = document.createElement("span");
      catTag.className = "product-cat-tag";
      catTag.textContent = getCategoryLabel(item.category);

      const skuTag = document.createElement("span");
      skuTag.className = "product-sku";
      skuTag.textContent = `${t("codePrefix")}: ${item.sku}`;

      metaRow.appendChild(catTag);
      metaRow.appendChild(skuTag);

      const title = document.createElement("h3");
      title.className = "product-title";
      title.textContent = item.title;

      const actions = document.createElement("div");
      actions.className = "product-actions";

      const waLink = document.createElement("a");
      waLink.className = "btn-wa-card";
      waLink.href = buildSingleItemWhatsappUrl(item);
      waLink.target = "_blank";
      waLink.rel = "noopener noreferrer";
      waLink.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.47 0 .12 5.35.12 11.94c0 2.1.55 4.16 1.6 5.97L0 24l6.27-1.64a11.9 11.9 0 0 0 5.79 1.48h.01c6.59 0 11.94-5.35 11.94-11.94a11.86 11.86 0 0 0-3.49-8.42ZM12.07 21.8a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.72.97.99-3.63-.24-.37a9.85 9.85 0 0 1-1.51-5.24c0-5.45 4.43-9.88 9.88-9.88 2.64 0 5.12 1.03 6.98 2.9a9.82 9.82 0 0 1 2.9 6.98c0 5.45-4.43 9.88-9.88 9.88Zm5.42-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z"/></svg><span>${t("btnWhatsappRate")}</span>`;
      waLink.addEventListener("click", () => {
        trackEvent("whatsapp_inquiry", { sku: item.sku, category: item.category });
      });

      const isSaved = state.shortlist.includes(item.id);
      const shortBtn = document.createElement("button");
      shortBtn.type = "button";
      shortBtn.className = `btn-shortlist-card${isSaved ? " is-added" : ""}`;
      shortBtn.textContent = isSaved ? t("btnAddedShortlist") : `+ ${t("btnAddShortlist")}`;
      shortBtn.addEventListener("click", () => toggleShortlist(item.id, shortBtn));

      actions.appendChild(waLink);
      actions.appendChild(shortBtn);

      body.appendChild(metaRow);
      body.appendChild(title);
      body.appendChild(actions);

      card.appendChild(media);
      card.appendChild(body);
      frag.appendChild(card);

      if (revealObserver) revealObserver.observe(card);
    });

    els.productGrid.appendChild(frag);

    if (state.filteredItems.length > state.visibleLimit) {
      els.loadMoreWrap?.removeAttribute("hidden");
    } else {
      els.loadMoreWrap?.setAttribute("hidden", "");
    }
  }

  function toggleShortlist(itemId, btnEl) {
    const idx = state.shortlist.indexOf(itemId);
    if (idx === -1) {
      state.shortlist.push(itemId);
      showToast(t("toastAdded"));
      trackEvent("add_to_shortlist", { item_id: itemId });
    } else {
      state.shortlist.splice(idx, 1);
      showToast(t("toastRemoved"));
    }
    saveShortlist();
    if (btnEl) {
      const added = state.shortlist.includes(itemId);
      btnEl.classList.toggle("is-added", added);
      btnEl.textContent = added ? t("btnAddedShortlist") : `+ ${t("btnAddShortlist")}`;
    } else {
      renderProductGrid();
    }
    updateShortlistIndicators();
    renderShortlistDrawer();
    if (state.lightboxIndex >= 0) renderLightboxContent();
  }

  function updateShortlistIndicators() {
    const hasItems = state.shortlist.length > 0;
    document.querySelectorAll(".shortlist-dot").forEach((dot) => {
      dot.classList.toggle("is-active", hasItems);
    });
  }

  function renderShortlistDrawer() {
    if (!els.drawerBody) return;
    els.drawerBody.innerHTML = "";
    const selectedItems = state.shortlist
      .map((id) => state.items.find((it) => it.id === id))
      .filter(Boolean);

    if (selectedItems.length === 0) {
      const emptyP = document.createElement("p");
      emptyP.style.margin = "16px 0";
      emptyP.style.fontSize = "13.5px";
      emptyP.style.color = "var(--text-muted)";
      emptyP.textContent = t("drawerEmpty");
      els.drawerBody.appendChild(emptyP);
      if (els.drawerSendBtn) els.drawerSendBtn.disabled = true;
      if (els.drawerSendBtn) els.drawerSendBtn.style.opacity = "0.55";
      return;
    }

    if (els.drawerSendBtn) {
      els.drawerSendBtn.disabled = false;
      els.drawerSendBtn.style.opacity = "1";
    }

    selectedItems.forEach((item) => {
      const row = document.createElement("div");
      row.className = "shortlist-item";

      const img = document.createElement("img");
      img.src = item.image;
      img.alt = item.title;

      const info = document.createElement("div");
      info.className = "shortlist-item-info";
      const strong = document.createElement("strong");
      strong.textContent = item.title;
      const span = document.createElement("span");
      span.textContent = `${getCategoryLabel(item.category)} • ${item.sku}`;
      info.appendChild(strong);
      info.appendChild(span);

      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "shortlist-remove";
      rm.setAttribute("aria-label", "Remove");
      rm.textContent = "×";
      rm.addEventListener("click", () => {
        toggleShortlist(item.id, null);
        renderProductGrid();
      });

      row.appendChild(img);
      row.appendChild(info);
      row.appendChild(rm);
      els.drawerBody.appendChild(row);
    });
  }

  function openShortlistDrawer() {
    renderShortlistDrawer();
    els.drawerBackdrop?.classList.add("is-open");
    els.drawerBackdrop?.setAttribute("aria-hidden", "false");
  }

  function closeShortlistDrawer() {
    els.drawerBackdrop?.classList.remove("is-open");
    els.drawerBackdrop?.setAttribute("aria-hidden", "true");
  }

  function sendShortlistWhatsapp() {
    const selectedItems = state.shortlist
      .map((id) => state.items.find((it) => it.id === id))
      .filter(Boolean);
    if (selectedItems.length === 0) return;

    const shopName = (els.drawerShopInput?.value || "").trim();
    const lines = [t("waMultiTemplate")];
    if (shopName) {
      lines.push(`Shop / Town: ${shopName}`);
    }
    selectedItems.forEach((item, i) => {
      lines.push(`${i + 1}. ${item.title} (${item.sku} - ${getCategoryLabel(item.category)})`);
    });
    const url = buildWhatsappUrl(lines.join("\n"));
    trackEvent("whatsapp_shortlist_send", { items_selected: selectedItems.length });
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function openLightbox(index) {
    if (index < 0 || index >= state.filteredItems.length) return;
    els.toast?.classList.remove("is-visible");
    state.lightboxIndex = index;
    renderLightboxContent();
    els.lightboxBackdrop?.classList.add("is-open");
    els.lightboxBackdrop?.setAttribute("aria-hidden", "false");
  }

  function closeLightbox() {
    state.lightboxIndex = -1;
    els.lightboxBackdrop?.classList.remove("is-open");
    els.lightboxBackdrop?.setAttribute("aria-hidden", "true");
  }

  function stepLightbox(delta) {
    if (state.filteredItems.length === 0) return;
    state.lightboxIndex = (state.lightboxIndex + delta + state.filteredItems.length) % state.filteredItems.length;
    renderLightboxContent();
  }

  function renderLightboxContent() {
    const item = state.filteredItems[state.lightboxIndex];
    if (!item) return;
    if (els.lightboxImg) {
      els.lightboxImg.src = item.image;
      els.lightboxImg.alt = item.title;
    }
    if (els.lightboxCategory) els.lightboxCategory.textContent = getCategoryLabel(item.category);
    if (els.lightboxSku) els.lightboxSku.textContent = `${t("codePrefix")}: ${item.sku}`;
    if (els.lightboxTitle) els.lightboxTitle.textContent = item.title;
    if (els.lightboxWaBtn) els.lightboxWaBtn.href = buildSingleItemWhatsappUrl(item);
    if (els.lightboxShortlistBtn) {
      const saved = state.shortlist.includes(item.id);
      els.lightboxShortlistBtn.classList.toggle("is-added", saved);
      els.lightboxShortlistBtn.textContent = saved ? t("btnAddedShortlist") : `+ ${t("btnAddShortlist")}`;
    }
  }

  function openAboutModal() {
    els.toast?.classList.remove("is-visible");
    els.aboutBackdrop?.classList.add("is-open");
    els.aboutBackdrop?.setAttribute("aria-hidden", "false");
  }

  function closeAboutModal() {
    els.aboutBackdrop?.classList.remove("is-open");
    els.aboutBackdrop?.setAttribute("aria-hidden", "true");
  }

  function initDomRefs() {
    els.categoryStrip = document.getElementById("category-strip");
    els.filterStatusText = document.getElementById("filter-status-text");
    els.productGrid = document.getElementById("product-grid");
    els.emptyState = document.getElementById("empty-state");
    els.loadMoreWrap = document.getElementById("load-more-wrap");
    els.loadMoreBtn = document.getElementById("load-more-btn");
    els.showAllBtn = document.getElementById("show-all-btn");
    els.footerCatList = document.getElementById("footer-cat-list");
    els.heroWhatsappBtn = document.getElementById("hero-whatsapp-btn");
    els.headerWaCta = document.getElementById("header-wa-cta");
    els.contactWaBtn = document.getElementById("contact-wa-btn");
    els.aboutWaBtn = document.getElementById("about-wa-btn");
    els.mobileDockWa = document.getElementById("mobile-dock-wa");
    els.toast = document.getElementById("toast-msg");

    els.aboutBackdrop = document.getElementById("about-backdrop");

    els.lightboxBackdrop = document.getElementById("lightbox-backdrop");
    els.lightboxImg = document.getElementById("lightbox-img");
    els.lightboxCategory = document.getElementById("lightbox-category");
    els.lightboxSku = document.getElementById("lightbox-sku");
    els.lightboxTitle = document.getElementById("lightbox-title");
    els.lightboxWaBtn = document.getElementById("lightbox-wa-btn");
    els.lightboxShortlistBtn = document.getElementById("lightbox-shortlist-btn");

    els.drawerBackdrop = document.getElementById("drawer-backdrop");
    els.drawerBody = document.getElementById("drawer-body");
    els.drawerShopInput = document.getElementById("drawer-shop-input");
    els.drawerSendBtn = document.getElementById("drawer-send-btn");
  }

  function bindEvents() {
    document.querySelectorAll("[data-lang-btn]").forEach((btn) => {
      btn.addEventListener("click", () => setLanguage(btn.getAttribute("data-lang-btn")));
    });

    document.getElementById("header-about-btn")?.addEventListener("click", openAboutModal);
    document.getElementById("about-close-btn")?.addEventListener("click", closeAboutModal);
    els.aboutBackdrop?.addEventListener("click", (e) => {
      if (e.target === els.aboutBackdrop) closeAboutModal();
    });

    els.loadMoreBtn?.addEventListener("click", () => {
      state.visibleLimit += PAGE_SIZE;
      renderProductGrid();
    });

    els.showAllBtn?.addEventListener("click", () => {
      selectCategory("all");
    });

    document.getElementById("header-shortlist-btn")?.addEventListener("click", openShortlistDrawer);
    document.getElementById("mobile-dock-list")?.addEventListener("click", openShortlistDrawer);
    document.getElementById("drawer-close-btn")?.addEventListener("click", closeShortlistDrawer);
    document.getElementById("drawer-clear-btn")?.addEventListener("click", () => {
      state.shortlist = [];
      saveShortlist();
      updateShortlistIndicators();
      renderShortlistDrawer();
      renderProductGrid();
    });
    els.drawerSendBtn?.addEventListener("click", sendShortlistWhatsapp);
    els.drawerBackdrop?.addEventListener("click", (e) => {
      if (e.target === els.drawerBackdrop) closeShortlistDrawer();
    });

    document.getElementById("lightbox-close-btn")?.addEventListener("click", closeLightbox);
    document.getElementById("lightbox-prev")?.addEventListener("click", () => stepLightbox(-1));
    document.getElementById("lightbox-next")?.addEventListener("click", () => stepLightbox(1));
    els.lightboxShortlistBtn?.addEventListener("click", () => {
      const item = state.filteredItems[state.lightboxIndex];
      if (item) {
        toggleShortlist(item.id, null);
        renderProductGrid();
      }
    });
    els.lightboxBackdrop?.addEventListener("click", (e) => {
      if (e.target === els.lightboxBackdrop) closeLightbox();
    });

    // Touch swipe inside lightbox for smartphone users
    let touchStartX = 0;
    const stage = document.getElementById("lightbox-stage");
    stage?.addEventListener("touchstart", (e) => {
      touchStartX = e.changedTouches[0]?.screenX || 0;
    }, { passive: true });
    stage?.addEventListener("touchend", (e) => {
      const diff = (e.changedTouches[0]?.screenX || 0) - touchStartX;
      if (Math.abs(diff) > 45) {
        stepLightbox(diff > 0 ? -1 : 1);
      }
    }, { passive: true });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeLightbox();
        closeShortlistDrawer();
        closeAboutModal();
      } else if (state.lightboxIndex >= 0 && e.key === "ArrowLeft") {
        stepLightbox(-1);
      } else if (state.lightboxIndex >= 0 && e.key === "ArrowRight") {
        stepLightbox(1);
      }
    });
  }

  let hasBooted = false;
  function boot() {
    if (hasBooted) return;
    hasBooted = true;
    initDomRefs();
    bindEvents();
    applyTranslations();
    loadCatalogData();
  }

  if (document.readyState !== "loading" || document.getElementById("product-grid")) {
    boot();
  } else {
    document.addEventListener("DOMContentLoaded", boot);
  }
})();
