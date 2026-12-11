(function () {
  var revealed = false;
  var unityBooted = false;
  var state = { current: "Loading", isMuted: false, isInterior: false, hasPavilion: false, openingCinematicRunning: false };
  var contentData = null;
  var planetById = {};
  var litPlanetSet = {};
  var toastTimer = null;
  var keyHintTimer = null;
  var currentPrompt = null;
  var pointerOverPrompt = false;
  var lastPromptKey = "";
  var timelineExpanded = false;

  // Cached StarMap DOM elements (NEVER rewrite innerHTML per frame -> reliable clicks & hovers!)
  var starPinNodes = {};
  var constellationTagNodes = {};

  var ICO = {
    volOn: '<svg class="fw-ico" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    volOff: '<svg class="fw-ico" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>',
    hand: '<svg class="fw-ico" viewBox="0 0 24 24"><path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>',
    image: '<svg class="fw-ico" style="width:40px;height:40px;opacity:0.65" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>',
    mail: '<svg class="fw-ico" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
    chat: '<svg class="fw-ico" viewBox="0 0 24 24"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>'
  };

  function report(msg) {
    if (location.hostname !== "localhost" && location.hostname !== "127.0.0.1") return;
    try {
      navigator.sendBeacon("/report", JSON.stringify({ page: location.pathname, msg: msg, t: Math.round(performance.now()) }));
    } catch (e) {}
  }
  window.__spikeReport = report;

  function sendUnity(method, arg) {
    try {
      if (window.__unityInstance) {
        window.__unityInstance.SendMessage("FrameworkHost", method, arg == null ? "" : String(arg));
      }
    } catch (e) {
      console.warn("SendUnity failed:", method, e);
    }
  }

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function isMobileDevice() {
    return /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 768;
  }

  function indexContent(data) {
    contentData = data;
    planetById = {};
    if (data && data.planets) {
      data.planets.forEach(function (p) { planetById[p.id] = p; });
    }
  }

  function showToast(text) {
    var el = $("fw-toast");
    if (!el || !text) return;
    // Hide StarMap tooltip briefly so Toast never covers tooltip text (M6)
    var tip = $("fw-star-tooltip");
    if (tip && state.current === "StarMap") tip.classList.add("hidden");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2800);
  }

  window.__setLoadingProgress = function (pct, label) {
    var f = $("fw-curtain-fill");
    var l = $("fw-curtain-label");
    var sub = $("fw-curtain-sub");
    var p = Math.max(8, Math.min(100, Math.round(pct)));
    if (f) f.style.width = p + "%";
    if (l && label) l.textContent = "✦ " + label + " ✦";
    if (sub) sub.textContent = p + "% · 正在预热星图与光影";
  };

  window.__showWebGPUFallback = function (reason) {
    var c = $("fw-curtain");
    var l = $("fw-curtain-label");
    var bar = $("fw-curtain-bar");
    var sub = $("fw-curtain-sub");
    if (c) { c.style.display = "flex"; c.classList.remove("ready"); }
    if (bar) bar.style.display = "none";
    if (l) l.textContent = "✦ 当前浏览器暂不支持 WebGPU ✦";
    if (sub) {
      sub.className = "fw-curtain-fallback-box";
      sub.innerHTML =
        '<div class="fw-curtain-fallback-msg">《子星的世界》3D 个人宇宙基于 WebGPU 渲染，请使用 <strong>桌面版 Chrome 或 Edge</strong> 浏览器打开以完整漫游。</div>' +
        '<div class="fw-curtain-fallback-actions">' +
          '<button id="fw-fallback-resume-btn" class="fw-primary-pill" type="button"><span class="star">✦</span> 查看纯文字简版简历</button>' +
        '</div>';
      var fbBtn = $("fw-fallback-resume-btn");
      if (fbBtn) {
        fbBtn.onclick = function (e) {
          e.stopPropagation();
          if (c) c.style.display = "none";
          toggleResume(true);
        };
      }
    }
    report("WEBGPU_UNSUPPORTED " + String(reason || ""));
  };

  window.__onPlanetReady = function () {
    if (revealed) return;
    revealed = true;
    window.__setLoadingProgress(100, "星球已点亮");
    var c = $("fw-curtain");
    if (c) {
      c.classList.add("ready");
      setTimeout(function () { c.style.display = "none"; }, 550);
    }
    report("PLANET_REVEALED ms=" + Math.round(performance.now()) + " size=" + innerWidth + "x" + innerHeight);
    sendUnity("OnCurtainRevealed", "");
  };

  var resumeData = null;
  var creditsData = null;
  var DEFAULT_CREDITS = {
    title: "致谢与第三方素材署名",
    subtitle: "感谢所有开源字体、图标与 3D 创作者，让这片小宇宙得以温暖呈现。",
    items: [
      {
        category: "3D 模型与星球素材",
        planet: "车库 / 星空穿越",
        work: "1990 Fatboy inspired Cruiser Motorcycle",
        author: "Alpha One (@alpha_0816)",
        sourceUrl: "https://sketchfab.com/3d-models/1990-fatboy-inspired-cruiser-motorcycle-a38557914e324e418a407071eaedf6ec",
        license: "CC BY 4.0",
        licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
        notes: "改编为「印第安侦察兵」主角摩托（重塑车架、前叉、油箱、贴花、清漆与玩偶摆件）。"
      },
      {
        category: "中文字体",
        planet: "全站共用",
        work: "霞鹜文楷（LXGW WenKai）",
        author: "LXGW（落霞孤鹜）",
        sourceUrl: "https://github.com/lxgw/LxgwWenKai",
        license: "SIL OFL 1.1",
        licenseUrl: "https://scripts.sil.org/OFL",
        notes: "全站绘本界面、物件卡片与简版简历所使用的手写楷体字库（含子集化 WOFF2）。"
      },
      {
        category: "界面图标",
        planet: "全站共用",
        work: "Lucide Icons",
        author: "Lucide Contributors",
        sourceUrl: "https://lucide.dev",
        license: "ISC License",
        licenseUrl: "https://github.com/lucide-icons/lucide/blob/main/LICENSE",
        notes: "HUD 导航、交互气泡、音量与简历联络方式所使用的线条图标。"
      }
    ]
  };

  function loadCreditsData(onReady) {
    if (creditsData) { onReady(creditsData); return; }
    fetch("FrameworkData/credits.json?v=" + Date.now())
      .then(function (r) { if (!r.ok) throw new Error("http"); return r.json(); })
      .then(function (d) { creditsData = d; onReady(d); })
      .catch(function () { creditsData = DEFAULT_CREDITS; onReady(DEFAULT_CREDITS); });
  }

  function renderCredits(data) {
    var list = $("fw-credits-list");
    if (!list) return;
    var items = (data && data.items && data.items.length) ? data.items : DEFAULT_CREDITS.items;
    list.innerHTML = items.map(function (c) {
      var workHtml = c.sourceUrl
        ? '<a class="fw-credit-link" href="' + esc(c.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(c.work) + ' ↗</a>'
        : '<span>' + esc(c.work) + '</span>';
      var licHtml = c.licenseUrl
        ? '<a class="fw-credit-lic" href="' + esc(c.licenseUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(c.license) + '</a>'
        : '<span class="fw-credit-lic">' + esc(c.license) + '</span>';
      return '<div class="fw-credit-card">' +
        '<div class="fw-credit-top">' +
          '<span class="fw-credit-cat">' + esc(c.category || "第三方素材") + (c.planet ? ' · ' + esc(c.planet) : '') + '</span>' +
          licHtml +
        '</div>' +
        '<div class="fw-credit-work">' + workHtml + '</div>' +
        '<div class="fw-credit-author">作者：<strong>' + esc(c.author || "") + '</strong></div>' +
        (c.notes ? '<div class="fw-credit-notes">' + esc(c.notes) + '</div>' : '') +
      '</div>';
    }).join("");
  }

  function toggleCredits(open) {
    var bd = $("fw-credits-backdrop");
    if (!bd) return;
    if (open) {
      bd.classList.remove("hidden");
      loadCreditsData(renderCredits);
      sendUnity("OnToggleResumeOverlay", "1");
    } else {
      bd.classList.add("hidden");
      sendUnity("OnHudClicked", "");
      var rv = $("fw-resume-view");
      if (!rv || rv.classList.contains("hidden")) sendUnity("OnToggleResumeOverlay", "0");
    }
  }

  function loadResumeData(onReady) {
    if (resumeData) { onReady(resumeData); return; }
    fetch("FrameworkData/resume.json?v=" + Date.now())
      .then(function (r) { return r.json(); })
      .then(function (d) { resumeData = d; onReady(d); })
      .catch(function () {
        if (contentData && contentData.resume) onReady(contentData.resume);
      });
  }

  function renderResume(resume) {
    if (!resume) return;
    var root = $("fw-resume-content");
    if (!root) return;
    var mobile = isMobileDevice() && !location.search.includes("force3d");

    var expHtml = (resume.experience || []).map(function (e) {
      var roleHtml = e.roleExplain ? '<div class="fw-exp-role">' + esc(e.roleExplain) + '</div>' : '';
      var bullets = (e.bullets || (e.text ? [e.text] : [])).map(function (b) {
        return '<li>' + esc(b) + '</li>';
      }).join("");
      return '<div class="fw-exp-block">' +
        '<div class="fw-exp-top"><h3 class="fw-exp-title">' + esc(e.title) + '</h3><span class="fw-exp-period">' + esc(e.period || "") + '</span></div>' +
        roleHtml +
        '<ul class="fw-exp-list">' + bullets + '</ul>' +
      '</div>';
    }).join("");

    var projHtml = (resume.projects || []).map(function (p) {
      return '<div class="fw-proj-item"><p><strong>' + esc(p.name) + '：</strong>' + esc(p.summary) + '</p></div>';
    }).join("");

    var strengthHtml = (resume.strengths || []).map(function (s) {
      return '<span class="fw-strength-tag">' + esc(s) + '</span>';
    }).join("");

    var mobBanner = $("fw-mobile-banner");
    if (mobBanner && resume.mobileBannerText) mobBanner.textContent = resume.mobileBannerText;

    var ctaLabel = mobile
      ? (resume.mobilePlanetCta || "在电脑上打开，逛逛我的星球 →")
      : (resume.desktopPlanetCta || "逛逛我的星球 →");

    root.innerHTML =
      '<div class="fw-resume-header-grid">' +
        '<div class="fw-resume-identity">' +
          '<div class="fw-resume-name-row">' +
            '<h1 class="fw-resume-name">' + esc(resume.name || "轩茂森（子星）") + '</h1>' +
            '<span class="fw-resume-meta">' + esc(mobile ? (resume.mobileMeta || resume.meta) : (resume.meta || "")) + '</span>' +
          '</div>' +
          '<p class="fw-resume-tagline">' + esc(resume.tagline || "") + '</p>' +
        '</div>' +
        '<div class="fw-resume-now-box">' +
          '<div class="fw-resume-now-label">' + esc(resume.currentTitle || "现在在做什么") + '</div>' +
          '<p class="fw-resume-now-text">' + esc(resume.currentText || "") + '</p>' +
          (resume.currentNote ? '<div class="fw-resume-subtle-note">' + esc(resume.currentNote) + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="fw-resume-cols">' +
        '<div class="fw-resume-col">' +
          '<div>' +
            '<div class="fw-sec-head"><h2 class="fw-sec-title"><span>✦</span>工作经历</h2></div>' +
            '<div class="fw-resume-box">' + expHtml + '</div>' +
          '</div>' +
          '<div>' +
            '<div class="fw-sec-head"><h2 class="fw-sec-title"><span>✦</span>擅长什么</h2></div>' +
            '<div class="fw-resume-box"><div class="fw-strength-tags">' + strengthHtml + '</div></div>' +
          '</div>' +
        '</div>' +
        '<div class="fw-resume-col">' +
          '<div style="display:flex;flex-direction:column;flex:1">' +
            '<div class="fw-sec-head"><h2 class="fw-sec-title"><span>✦</span>做过的项目</h2>' +
              (resume.projectsNote ? '<span class="fw-resume-subtle-note">' + esc(resume.projectsNote) + '</span>' : '') +
            '</div>' +
            '<div class="fw-resume-box">' + projHtml + '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="fw-resume-footer">' +
        '<div class="fw-contact-pills">' +
          '<span class="fw-contact-pill">' + ICO.mail + ' 邮箱：' + esc(resume.email || "xuanmaosen@gmail.com") + '</span>' +
          '<span class="fw-contact-pill">' + ICO.chat + ' 公众号：' + esc(resume.wechat || "子星的思绪") + '</span>' +
        '</div>' +
        '<div class="fw-resume-footer-actions">' +
          '<button id="fw-resume-credits-btn" class="fw-credits-footer-btn" type="button">✦ 致谢与素材署名（CC BY 4.0 / OFL / ISC）</button>' +
          '<button id="fw-resume-back" class="fw-planet-entry-btn fw-mobile-only-cta" type="button"><span style="color:var(--star-gold-deep)">✦</span> ' + esc(ctaLabel) + '</button>' +
        '</div>' +
      '</div>';

    var resCreditsBtn = $("fw-resume-credits-btn");
    if (resCreditsBtn) resCreditsBtn.onclick = function (e) { e.stopPropagation(); toggleCredits(true); };

    var topBar = $("fw-resume-topbar");
    if (topBar) topBar.style.display = mobile ? "none" : "flex";

    function handleReturnToPlanet() {
      if (mobile && !navigator.gpu) {
        showToast("请在电脑浏览器打开以体验 3D 个人星球");
        return;
      }
      toggleResume(false);
      if (!unityBooted && typeof window.__bootUnity3D === "function") {
        if (!navigator.gpu || typeof navigator.gpu.requestAdapter !== "function") {
          window.__showWebGPUFallback("navigator.gpu unavailable");
          return;
        }
        unityBooted = true;
        var c = $("fw-curtain");
        if (c) { c.style.display = "flex"; c.classList.remove("ready"); }
        window.__bootUnity3D();
      }
    }

    var backBtn = $("fw-resume-back");
    if (backBtn) backBtn.onclick = handleReturnToPlanet;
    var topBackBtn = $("fw-resume-top-back");
    if (topBackBtn) topBackBtn.onclick = handleReturnToPlanet;
  }

  function toggleResume(open) {
    var view = $("fw-resume-view");
    if (!view) return;
    if (open) {
      view.classList.remove("hidden");
      loadResumeData(renderResume);
      sendUnity("OnToggleResumeOverlay", "1");
    } else {
      view.classList.add("hidden");
      sendUnity("OnHudClicked", "");
      sendUnity("OnToggleResumeOverlay", "0");
    }
  }

  function updateStateUI(payload) {
    state.current = payload.state || "Opening";
    state.isMuted = !!payload.isMuted;
    state.isInterior = !!payload.isInterior;
    state.hasPavilion = !!payload.hasPavilion;
    if (state.current !== "Opening") state.openingCinematicRunning = false;

    var isDay = state.current === "OnPlanet" || state.current === "InInterior";
    document.body.classList.toggle("theme-day", isDay);
    document.body.classList.toggle("theme-dusk", !isDay);

    var muteBtn = $("fw-btn-mute");
    if (muteBtn) {
      muteBtn.innerHTML = state.isMuted ? ICO.volOff : ICO.volOn;
      muteBtn.classList.toggle("muted", state.isMuted);
      muteBtn.setAttribute("aria-label", state.isMuted ? "取消静音" : "静音");
    }

    var openUi = $("fw-opening-ui");
    if (openUi) {
      if (state.current === "Opening") {
        openUi.classList.remove("hidden");
        var greet = $("fw-opening-greeting");
        var startBtn = $("fw-opening-start");
        var cap = $("fw-opening-caption");
        if (greet) {
          greet.textContent = payload.openingGreeting || "嗨，我是子星";
          greet.style.display = payload.isReturningVisit ? "none" : "block";
        }
        if (startBtn) {
          startBtn.innerHTML = '<span class="star">✦</span> ' + esc(payload.openingButton || "开始");
          startBtn.style.display = payload.isReturningVisit ? "none" : "inline-flex";
        }
        if (cap) cap.style.display = payload.isReturningVisit ? "block" : "none";
      } else {
        openUi.classList.add("hidden");
      }
    }

    var smUi = $("fw-starmap-ui");
    var prog = $("fw-progress-badge");
    if (smUi) smUi.classList.toggle("hidden", state.current !== "StarMap");
    if (prog) prog.classList.toggle("hidden", state.current !== "StarMap");

    var warpUi = $("fw-warp-ui");
    if (warpUi) warpUi.classList.toggle("hidden", state.current !== "Warping");

    // §0: Top-left "星图 Esc" button available on Planet, Interior, AND during Warp!
    var starmapBtn = $("fw-btn-starmap");
    var exitIntBtn = $("fw-btn-exit-interior");
    var banner = $("fw-planet-banner");
    var showStarMapNav = isDay || state.current === "Warping";
    if (starmapBtn) starmapBtn.style.display = showStarMapNav ? "inline-flex" : "none";
    if (exitIntBtn) exitIntBtn.style.display = state.current === "InInterior" ? "inline-flex" : "none";
    if (banner) {
      if (isDay && payload.planetName) {
        $("fw-planet-title").textContent = payload.planetName;
        $("fw-planet-sub").textContent = payload.planetTagline || "";
        banner.classList.remove("hidden");
      } else {
        banner.classList.add("hidden");
      }
    }

    if (state.current === "StarMap") {
      var staleToast = $("fw-toast");
      if (staleToast) staleToast.classList.remove("show");
      clearTimeout(toastTimer);
    }

    if (!isDay) {
      var pr = $("fw-interact-prompt");
      if (pr) pr.classList.add("hidden");
      pointerOverPrompt = false;
      currentPrompt = null;
      lastPromptKey = "";
      sendUnity("OnSetPointerOverPrompt", "0");
    }
  }

  function showTooltipForPin(planetId, pinEl) {
    var tip = $("fw-star-tooltip");
    if (!tip) return;
    var p = planetById[planetId];
    if (!p) return;
    $("fw-star-tooltip-name").textContent = p.name || "";
    $("fw-star-tooltip-tag").textContent = (p.ready || p.isUnlitSpecial) ? (p.tagline || "") : "正在建设中，敬请期待";
    var isLit = p.isCenter || !!litPlanetSet[p.id];
    var statusText = p.isUnlitSpecial
      ? "还没点亮 · 正在生长"
      : (!p.ready ? "正在建设" : (isLit ? "已点亮 · 点击再次前往" : "点击骑摩托前往"));
    $("fw-star-tooltip-status").textContent = statusText;
    tip.classList.remove("hidden");
    var r = pinEl.getBoundingClientRect();
    var tipHalfW = Math.ceil((tip.offsetWidth || 300) * 0.5) + 14;
    var leftPx = Math.max(tipHalfW, Math.min(window.innerWidth - tipHalfW, r.left + r.width * 0.5));
    var topPx = Math.max(150, Math.min(window.innerHeight - 80, r.top - 12));
    tip.style.left = Math.round(leftPx) + "px";
    tip.style.top = Math.round(topPx) + "px";
  }

  // [B2 FIX] Reuse cached DOM elements instead of rewriting innerHTML every frame!
  // [S3 FIX] Clamp every constellation tag & planet pin inside [halfW + 14, innerWidth - halfW - 14]
  // using real measured offsetWidth so narrow viewports (e.g. 1165px) NEVER clip edge capsules!
  function renderStarMapLabels(data) {
    var layer = $("fw-starmap-labels");
    if (!layer || state.current !== "StarMap") return;
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 720;

    (data.constellations || []).forEach(function (c) {
      var el = constellationTagNodes[c.id];
      if (!el) {
        el = document.createElement("div");
        el.className = "fw-constellation-tag";
        el.innerHTML = '<span style="color:' + esc(c.colorHex || "#F7D482") + '">✦</span> ' + esc(c.name);
        layer.appendChild(el);
        constellationTagNodes[c.id] = el;
      }
      var halfW = Math.ceil((el.offsetWidth || 110) * 0.5) + 14;
      var l = Math.round(Math.max(halfW, Math.min(vw - halfW, c.nx * vw))) + "px";
      var t = Math.round(Math.max(76, Math.min(vh - 68, c.ny * vh))) + "px";
      if (el.style.left !== l) el.style.left = l;
      if (el.style.top !== t) el.style.top = t;
    });

    (data.planets || []).forEach(function (p) {
      if (p.lit) litPlanetSet[p.id] = true;
      var btn = starPinNodes[p.id];
      if (!btn) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("data-planet-id", p.id);
        btn.addEventListener("mouseenter", function () {
          sendUnity("OnSetPointerOverHud", "1");
          sendUnity("OnHoverPlanetPin", p.id);
          showTooltipForPin(p.id, btn);
        });
        btn.addEventListener("mouseleave", function () {
          sendUnity("OnSetPointerOverHud", "0");
          sendUnity("OnHoverPlanetPin", "");
          var tip = $("fw-star-tooltip");
          if (tip) tip.classList.add("hidden");
        });
        btn.addEventListener("pointerdown", function (e) {
          e.stopPropagation();
          sendUnity("OnHudClicked", "");
        });
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          sendUnity("OnHudClicked", "");
          sendUnity("OnClickSelectPlanet", p.id);
        });
        layer.appendChild(btn);
        starPinNodes[p.id] = btn;
      }
      var cls = "fw-star-pin fw-clickable" + (p.isCenter ? " center" : (p.lit ? " lit" : "")) + (!p.ready ? " unready" : "");
      var hasStarPrefix = p.name && (p.name.indexOf("✧") === 0 || p.name.indexOf("✦") === 0);
      var badge = p.isCenter ? "✦ " : (p.lit ? "✦ " : (hasStarPrefix ? "" : "○ "));
      var label = badge + (p.isCenter ? (p.name + " · 起点") : p.name);
      if (btn.className !== cls) btn.className = cls;
      if (btn.textContent !== label) btn.textContent = label;
      var halfW = Math.ceil((btn.offsetWidth || 104) * 0.5) + 14;
      var l = Math.round(Math.max(halfW, Math.min(vw - halfW, p.nx * vw))) + "px";
      var t = Math.round(Math.max(78, Math.min(vh - 66, p.ny * vh))) + "px";
      if (btn.style.left !== l) btn.style.left = l;
      if (btn.style.top !== t) btn.style.top = t;
    });
  }

  function openCard(item) {
    if (!item) return;
    timelineExpanded = false;
    $("fw-card-category").textContent = "✦ " + (item.category || "星球藏品");
    $("fw-card-title").textContent = item.title || "待补";
    $("fw-card-photo").innerHTML = ICO.image + '<div><strong>照片待补</strong></div><div>' + esc(item.imagePlaceholder || "实拍与绘本插画 · 4:3 比例") + '</div>';
    $("fw-card-photo-cap").textContent = item.title || "藏品实拍";
    $("fw-card-summary").textContent = item.summary || "";
    $("fw-card-body").innerHTML = (item.paragraphs || []).map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("");
    var tl = $("fw-card-timeline");
    if (item.timeline && item.timeline.length) {
      tl.style.display = "none";
      tl.innerHTML = item.timeline.map(function (t) {
        return '<div class="fw-tl-row"><span class="fw-tl-date">' + esc(t.date) + '</span><span>' + esc(t.text) + '</span></div>';
      }).join("");
      var btnMore = $("fw-card-btn-deep");
      if (btnMore) {
        btnMore.style.display = "inline-flex";
        btnMore.textContent = "✦ 深入查看作品与时间线 →";
      }
    } else {
      tl.style.display = "none";
      var btnMore2 = $("fw-card-btn-deep");
      if (btnMore2) btnMore2.style.display = "none";
    }
    var attrEl = $("fw-card-attribution");
    if (attrEl) {
      if (item.id === "garage_scout") {
        attrEl.innerHTML = '模型底模致谢：<a href="https://sketchfab.com/3d-models/1990-fatboy-inspired-cruiser-motorcycle-a38557914e324e418a407071eaedf6ec" target="_blank" rel="noopener noreferrer">1990 Fatboy inspired Cruiser Motorcycle</a> by <strong>Alpha One (@alpha_0816)</strong>（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>，已改编为印第安侦察兵）· <button type="button" class="fw-inline-credits-btn">查看全部致谢</button>';
        attrEl.classList.remove("hidden");
        var inlineBtn = attrEl.querySelector(".fw-inline-credits-btn");
        if (inlineBtn) inlineBtn.onclick = function (e) { e.stopPropagation(); toggleCredits(true); };
      } else {
        attrEl.innerHTML = "";
        attrEl.classList.add("hidden");
      }
    }
    $("fw-card-backdrop").classList.remove("hidden");
  }

  function closeCard() {
    var b = $("fw-card-backdrop");
    if (b) b.classList.add("hidden");
  }

  window.__onFrameworkEvent = function (evName, payloadJson) {
    var data = {};
    try { data = payloadJson ? JSON.parse(payloadJson) : {}; } catch (e) {}

    if (evName === "contentLoaded") {
      indexContent(data);
      loadResumeData(renderResume);
    } else if (evName === "state") {
      updateStateUI(data);
    } else if (evName === "progress") {
      var badge = $("fw-progress-badge");
      if (badge) badge.textContent = "✦ 已点亮 " + (data.litCount || 0) + " / " + (data.totalGoal || 13);
    } else if (evName === "openingPhase") {
      state.openingCinematicRunning = true;
      var startBtn = $("fw-opening-start");
      var greet = $("fw-opening-greeting");
      var cap = $("fw-opening-caption");
      if (startBtn) startBtn.style.display = "none";
      if (greet) greet.style.display = "none";
      if (cap) { cap.style.display = "block"; cap.textContent = data.caption || ""; }
    } else if (evName === "starMapLabels") {
      renderStarMapLabels(data);
    } else if (evName === "starHover") {
      var tip = $("fw-star-tooltip");
      if (!tip) return;
      if (!data.visible) {
        tip.classList.add("hidden");
      } else {
        $("fw-star-tooltip-name").textContent = data.name || "";
        $("fw-star-tooltip-tag").textContent = data.tagline || "";
        $("fw-star-tooltip-status").textContent = data.status || "";
        tip.classList.remove("hidden");
        var tipHalfW = Math.ceil((tip.offsetWidth || 300) * 0.5) + 14;
        var leftPx = Math.max(tipHalfW, Math.min(window.innerWidth - tipHalfW, data.nx * window.innerWidth));
        var topPx = Math.max(150, Math.min(window.innerHeight - 80, data.ny * window.innerHeight));
        tip.style.left = Math.round(leftPx) + "px";
        tip.style.top = Math.round(topPx) + "px";
      }
    } else if (evName === "warpProgress") {
      var we = $("fw-warp-eyebrow");
      var wt = $("fw-warp-title");
      var wtag = $("fw-warp-tagline");
      var wf = $("fw-warp-fill");
      var wp = $("fw-warp-pct");
      var ws = $("fw-warp-skip");
      var pct = Math.max(8, Math.min(100, Math.round((data.progress || 0) * 100)));
      if (we) we.textContent = data.waitingForBundle ? "✦ 正在下载星球分包 · 保持星空巡航" : "✦ 正在穿越星空 · 印第安侦察兵";
      if (wt) wt.textContent = data.targetName || "星球";
      if (wtag) wtag.textContent = data.tagline || "穿越温暖星海，准备落地";
      if (wf) wf.style.width = pct + "%";
      if (wp) wp.textContent = "星球载入中 " + pct + "%";
      if (ws) ws.style.display = data.canSkip ? "inline-flex" : "none";
    } else if (evName === "landingEffect") {
      var fl = $("fw-landing-flash");
      if (fl) {
        fl.classList.add("show");
        setTimeout(function () { fl.classList.remove("show"); }, 500);
      }
      var msg = "已抵达「" + (data.planetName || "") + "」· 换装：" + (data.outfitName || "青色夹克");
      if (data.newlyLit) msg += " · ✦ 星座已点亮！";
      showToast(msg);
    } else if (evName === "interactPrompt") {
      var pr = $("fw-interact-prompt");
      if (!pr) return;
      if (!data.visible) {
        if (pointerOverPrompt && currentPrompt) return;
        currentPrompt = null;
        lastPromptKey = "";
        pr.classList.add("hidden");
      } else {
        var nextKey = (data.kind || "") + "|" + (data.id || "") + "|" + (data.label || "") + "|" + (data.hint || "");
        var sameOwner = currentPrompt && currentPrompt.kind === data.kind && currentPrompt.id === data.id;
        currentPrompt = data;
        if (lastPromptKey !== nextKey) {
          lastPromptKey = nextKey;
          pr.innerHTML = ICO.hand + '<strong>' + esc(data.label) + '</strong><span class="hint">' + esc(data.hint || "点击查看") + '</span>';
        }
        pr.classList.remove("hidden");
        // Freeze position & DOM while pointer hovers the bubble itself so distant bubbles NEVER dodge or jitter!
        if (!(pointerOverPrompt && sameOwner)) {
          // [S7 FIX] Measure real single-line width (white-space: nowrap; width: max-content) before clamping,
          // and keep bubble strictly outside the top-right HUD buttons & top-left planet banner safe zones!
          var vw = window.innerWidth || 1280;
          var vh = window.innerHeight || 720;
          var w = pr.getBoundingClientRect().width || pr.offsetWidth || 320;
          var halfW = Math.ceil(w * 0.5) + 18;
          var pxX = Math.max(halfW, Math.min(vw - halfW, data.nx * vw));
          var pxY = Math.max(122, Math.min(vh - 94, data.ny * vh));
          if (pxX + halfW > vw - 420 && pxY < 142) pxY = 142;
          if (pxX - halfW < 360 && pxY < 216) pxY = 216;
          pr.style.left = Math.round(pxX) + "px";
          pr.style.top = Math.round(pxY) + "px";
        }
      }
    } else if (evName === "cardOpen") {
      openCard(data);
    } else if (evName === "cardClose") {
      closeCard();
    } else if (evName === "closeResume") {
      toggleResume(false);
    } else if (evName === "showKeyHints") {
      var kh = $("fw-key-hints");
      if (kh) {
        kh.classList.remove("hidden");
        clearTimeout(keyHintTimer);
        keyHintTimer = setTimeout(function () { kh.classList.add("hidden"); }, (data.durationSec || 5) * 1000);
      }
    } else if (evName === "fadeTransition") {
      var fc = $("fw-fade-curtain");
      if (fc) {
        fc.textContent = data.label || "";
        fc.classList.toggle("show", !!data.active);
      }
    } else if (evName === "toast") {
      showToast(data.text);
    }
  };

  function bindHudShield(el) {
    if (!el) return;
    el.addEventListener("pointerenter", function () { sendUnity("OnSetPointerOverHud", "1"); });
    el.addEventListener("pointerleave", function () { sendUnity("OnSetPointerOverHud", "0"); });
    el.addEventListener("pointerdown", function (e) { e.stopPropagation(); sendUnity("OnHudClicked", ""); });
  }

  function wireDom() {
    ["fw-top-right", "fw-top-left", "fw-warp-skip", "fw-opening-skip", "fw-opening-start", "fw-card-modal", "fw-credits-modal", "fw-resume-view"].forEach(function (id) {
      bindHudShield($(id));
    });

    // Dedicated stable hover handler for #fw-interact-prompt: NEVER triggers OnSetPointerOverHud
    // (which would cancel distant 3D hover & dodge away), while still blocking click-to-walk on pointerdown!
    var promptShieldEl = $("fw-interact-prompt");
    if (promptShieldEl) {
      promptShieldEl.addEventListener("pointerenter", function () {
        pointerOverPrompt = true;
        sendUnity("OnSetPointerOverPrompt", "1");
      });
      promptShieldEl.addEventListener("pointerleave", function () {
        pointerOverPrompt = false;
        sendUnity("OnSetPointerOverPrompt", "0");
      });
      promptShieldEl.addEventListener("pointerdown", function (e) {
        e.stopPropagation();
        sendUnity("OnHudClicked", "");
      });
    }

    var btnStart = $("fw-opening-start");
    if (btnStart) btnStart.onclick = function (e) { e.stopPropagation(); sendUnity("OnClickStartOpening", ""); };
    var btnSkipOpen = $("fw-opening-skip");
    if (btnSkipOpen) btnSkipOpen.onclick = function (e) { e.stopPropagation(); sendUnity("OnClickSkipOpening", ""); };
    var btnSkipWarp = $("fw-warp-skip");
    if (btnSkipWarp) btnSkipWarp.onclick = function (e) { e.stopPropagation(); sendUnity("OnClickSkipWarp", ""); };
    var btnStarMap = $("fw-btn-starmap");
    if (btnStarMap) btnStarMap.onclick = function (e) { e.stopPropagation(); sendUnity("OnClickGoStarMap", ""); };
    var btnExitInt = $("fw-btn-exit-interior");
    if (btnExitInt) btnExitInt.onclick = function (e) { e.stopPropagation(); sendUnity("OnClickExitInterior", ""); };
    var btnMute = $("fw-btn-mute");
    if (btnMute) btnMute.onclick = function (e) { e.stopPropagation(); sendUnity("OnClickToggleMute", ""); };
    var btnCredits = $("fw-btn-credits");
    if (btnCredits) btnCredits.onclick = function (e) { e.stopPropagation(); toggleCredits(true); };
    var btnCreditsClose = $("fw-credits-close");
    if (btnCreditsClose) btnCreditsClose.onclick = function (e) { e.stopPropagation(); toggleCredits(false); };
    var creditsBackdrop = $("fw-credits-backdrop");
    if (creditsBackdrop) creditsBackdrop.onclick = function (e) {
      if (e.target === creditsBackdrop) toggleCredits(false);
    };
    var btnResume = $("fw-btn-resume");
    if (btnResume) btnResume.onclick = function (e) { e.stopPropagation(); toggleResume(true); };
    var btnResumeTopBack = $("fw-resume-top-back");
    if (btnResumeTopBack) btnResumeTopBack.onclick = function (e) { e.stopPropagation(); toggleResume(false); };
    var btnCardClose = $("fw-card-close");
    if (btnCardClose) btnCardClose.onclick = function (e) { e.stopPropagation(); closeCard(); sendUnity("OnClickCloseCard", ""); };

    var btnDeep = $("fw-card-btn-deep");
    if (btnDeep) btnDeep.onclick = function (e) {
      e.stopPropagation();
      timelineExpanded = !timelineExpanded;
      var tl = $("fw-card-timeline");
      if (tl) tl.style.display = timelineExpanded ? "block" : "none";
      btnDeep.textContent = timelineExpanded ? "✦ 收起作品与时间线" : "✦ 深入查看作品与时间线 →";
      if (timelineExpanded) {
        var modal = $("fw-card-modal");
        if (modal) setTimeout(function () { modal.scrollTo({ top: modal.scrollHeight, behavior: "smooth" }); }, 40);
      }
    };
    var btnNext = $("fw-card-btn-next");
    if (btnNext) btnNext.onclick = function (e) {
      e.stopPropagation();
      sendUnity("OnClickNextCard", "");
    };

    var backdrop = $("fw-card-backdrop");
    if (backdrop) backdrop.onclick = function (e) {
      if (e.target === backdrop) { closeCard(); sendUnity("OnClickCloseCard", ""); }
    };

    // Click anywhere on canvas during Opening cinematic (after Start) skips cleanly (M4)
    var canvas = $("unity-canvas");
    if (canvas) canvas.addEventListener("click", function () {
      if (state.current === "Opening" && state.openingCinematicRunning) {
        sendUnity("OnClickSkipOpening", "");
      }
    });

    var promptEl = $("fw-interact-prompt");
    if (promptEl) promptEl.onclick = function (e) {
      e.stopPropagation();
      sendUnity("OnHudClicked", "");
      if (!currentPrompt) return;
      if (currentPrompt.kind === "item") sendUnity("OnClickOpenItemCard", currentPrompt.id);
      else if (currentPrompt.kind === "signpost") sendUnity("OnClickSelectPlanet", currentPrompt.id);
      else if (currentPrompt.kind === "enterDoor") sendUnity("OnClickEnterInterior", currentPrompt.id);
      else if (currentPrompt.kind === "exitDoor") sendUnity("OnClickExitInterior", "");
    };

    // [S4 FIX] Mobile enters pure-HTML Lite Resume WITHOUT downloading Unity WebGPU!
    var mobileLite = isMobileDevice() && !location.search.includes("force3d");
    if (mobileLite) {
      var cur = $("fw-curtain");
      if (cur) cur.style.display = "none";
      var mobBanner = $("fw-mobile-banner");
      if (mobBanner) mobBanner.classList.add("show");
      toggleResume(true);
      report("MOBILE_LITE_ONLY unitySkipped=true size=" + innerWidth + "x" + innerHeight);
    } else if (typeof window.__bootUnity3D === "function") {
      if (!navigator.gpu || typeof navigator.gpu.requestAdapter !== "function") {
        window.__showWebGPUFallback("navigator.gpu unavailable");
      } else {
        navigator.gpu.requestAdapter().then(function (adapter) {
          if (!adapter) {
            window.__showWebGPUFallback("no WebGPU adapter");
            return;
          }
          unityBooted = true;
          window.__bootUnity3D();
        }).catch(function (err) {
          window.__showWebGPUFallback(err && err.message ? err.message : "requestAdapter failed");
        });
      }
    }

    function syncSize() {
      var fc = $("unity-fullscreen-container");
      var cv = $("unity-canvas");
      if (fc) { fc.style.width = window.innerWidth + "px"; fc.style.height = window.innerHeight + "px"; }
      if (cv) { cv.style.width = "100%"; cv.style.height = "100%"; }
    }
    window.addEventListener("resize", syncSize);
    syncSize();

    // Global Esc & Space handlers (S1 & S3 & M4)
    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        var cr = $("fw-credits-backdrop");
        if (cr && !cr.classList.contains("hidden")) {
          e.preventDefault();
          e.stopPropagation();
          toggleCredits(false);
          return;
        }
        var rv = $("fw-resume-view");
        if (rv && !rv.classList.contains("hidden")) {
          e.preventDefault();
          e.stopPropagation();
          toggleResume(false);
          return;
        }
        var cb = $("fw-card-backdrop");
        if (cb && !cb.classList.contains("hidden")) {
          e.preventDefault();
          e.stopPropagation();
          closeCard();
          sendUnity("OnClickCloseCard", "");
          return;
        }
        if (state.current === "OnPlanet" || state.current === "InInterior" || state.current === "Warping") {
          e.preventDefault();
          sendUnity("OnClickGoStarMap", "");
        } else if (state.current === "Opening") {
          e.preventDefault();
          sendUnity("OnClickSkipOpening", "");
        }
      } else if (e.code === "Space" || e.key === " ") {
        var rv2 = $("fw-resume-view");
        var cb2 = $("fw-card-backdrop");
        if ((rv2 && !rv2.classList.contains("hidden")) || (cb2 && !cb2.classList.contains("hidden"))) return;
        if (state.current === "Warping") {
          e.preventDefault();
          sendUnity("OnClickSkipWarp", "");
        } else if (state.current === "Opening") {
          e.preventDefault();
          sendUnity("OnClickSkipOpening", "");
        }
      }
    }, true);
  }

  window.addEventListener("DOMContentLoaded", wireDom);
  report("PAGE_START gpu=" + (!!navigator.gpu) + " dpr=" + devicePixelRatio + " size=" + innerWidth + "x" + innerHeight);

  ["log", "warn", "error"].forEach(function (k) {
    var orig = console[k];
    console[k] = function () {
      var m = Array.prototype.join.call(arguments, " ");
      if (/SPIKE_|FRAMEWORK|error|Error|WebGPU|not supported/i.test(m)) report(k.toUpperCase() + " " + m.slice(0, 500));
      return orig.apply(console, arguments);
    };
  });
  window.addEventListener("error", function (e) { report("WINDOW_ERROR " + e.message); });
})();
