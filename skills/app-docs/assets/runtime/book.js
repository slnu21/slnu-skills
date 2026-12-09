/* app-docs 웹북 런타임. 본문은 빌더가 미리 만들어 둠(SSR) — 여기서는 이동 · 강조 · 검색 같은 상호작용만.
   앞쪽에 shared/hangul.mjs 함수(matches · indexKey …)가 함께 들어감. */
(function () {
  "use strict";
  var D = JSON.parse(document.getElementById("book-data").textContent);
  var S = D.strings;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return k in v ? v[k] : m; }); }

  var params = new URLSearchParams(location.search);
  if (params.get("embed") === "1") document.documentElement.classList.add("embed");
  var root = document.documentElement;
  var themeParam = params.get("theme");
  try {
    var saved = themeParam || localStorage.getItem("app-docs-theme");
    if (saved === "dark" || saved === "light") root.dataset.theme = saved;
    else if (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches) root.dataset.theme = "dark";
  } catch (e) {}

  var pages = {};
  $$("article.page").forEach(function (a) { pages[a.dataset.page] = a; });
  var current = null;

  // ── 그림(화면 · 도식) ↔ 설명 목록 ↔ 본문 번호 참조 연결 ──
  function bindFigure(fig) {
    var id = fig.id, ol = $('ol.anno-list[data-fig="' + id + '"]');
    var targets = $$(".anno .box, .dg [data-step]", fig);
    function set(n) {
      fig.classList.toggle("has-on", n != null);
      targets.forEach(function (b) { b.classList.toggle("on", n != null && b.getAttribute("data-step") == n); });
      if (ol) $$(":scope > li", ol).forEach(function (l) { l.classList.toggle("on", l.dataset.n == n); });
    }
    fig._set = set;
    targets.forEach(function (b) {
      var n = b.getAttribute("data-step");
      b.addEventListener("mouseenter", function () { set(n); });
      b.addEventListener("mouseleave", function () { set(null); });
      b.addEventListener("focus", function () { set(n); });
      b.addEventListener("blur", function () { set(null); });
      if (b.classList.contains("box")) {
        var go = function (e) {
          e.stopPropagation();
          var li = ol && ol.querySelector(':scope > li[data-n="' + n + '"]');
          if (li) li.scrollIntoView({ behavior: "smooth", block: "center" });
        };
        b.addEventListener("click", go);
        b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(e); } });
      }
    });
    if (ol) $$(":scope > li", ol).forEach(function (l) {
      l.addEventListener("mouseenter", function () { set(l.dataset.n); });
      l.addEventListener("mouseleave", function () { set(null); });
    });
    var shot = $(".shot", fig), dg = $("svg.dg", fig);
    if (shot) shot.addEventListener("click", function () {
      var lb = $("#lightbox"); lb.innerHTML = ""; lb.appendChild(shot.cloneNode(true)); lb.hidden = false;
    });
    // 도식도 눌러서 크게 보기 (도식 안 링크는 그대로 이동)
    if (dg) fig.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest("a")) return;
      var lb = $("#lightbox"); lb.innerHTML = ""; lb.appendChild(dg.cloneNode(true)); lb.hidden = false;
    });
  }
  $$("figure.screen, figure.diagram").forEach(bindFigure);
  $$(".n-ref[data-fig]").forEach(function (r) {
    var fig = document.getElementById(r.dataset.fig); if (!fig || !fig._set) return;
    r.addEventListener("mouseenter", function () { fig._set(r.dataset.n); });
    r.addEventListener("mouseleave", function () { fig._set(null); });
  });
  $("#lightbox").addEventListener("click", function () { this.hidden = true; });

  // ── 왼쪽 트리: 현재 위치 · 섹션 펼침 ──
  var openSec = {};
  function syncSidebar(p) {
    $$("#sidebar a[data-id]").forEach(function (a) {
      var id = a.dataset.id;
      a.classList.toggle("on", id === p);
      a.classList.toggle("anc", D.secOf[p] === id);
      if (id === p) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    $$("#sidebar .sec").forEach(function (s) {
      var open = !!openSec[s.dataset.sec];
      s.classList.toggle("open", open);
      $(".tog", s).setAttribute("aria-expanded", open);
    });
    var on = $("#sidebar a.on");
    if (on && on.scrollIntoView) { var r = on.getBoundingClientRect(), sb = $("#sidebar").getBoundingClientRect(); if (r.top < sb.top || r.bottom > sb.bottom) on.scrollIntoView({ block: "nearest" }); }
  }
  $("#sidebar").addEventListener("click", function (e) {
    var t = e.target.closest(".tog"); if (!t) return;
    var sec = t.closest(".sec"), id = sec.dataset.sec;
    openSec[id] = !openSec[id];
    sec.classList.toggle("open", openSec[id]);
    t.setAttribute("aria-expanded", openSec[id]);
  });

  // ── 오른쪽: 이 페이지 목차 ──
  function renderToc(art) {
    var isGl = art.hasAttribute("data-glossary");
    $("#pagetoc").classList.toggle("letters", isGl);
    $("#tocTitle").textContent = isGl ? S.indexTitle : S.onThisPage;
    var hs = $$(isGl ? "h2.gl-letter" : "h2[data-sid], h3[data-sid]", art);
    $("#tocList").innerHTML = hs.map(function (h) {
      var label = h.dataset.label || h.firstChild.textContent;
      return '<li class="l' + h.tagName.charAt(1) + '"><a href="#/' + art.dataset.page + "/" + h.dataset.sid + '" data-target="' + h.id + '">' + esc(label.trim()) + "</a></li>";
    }).join("");
    $("#pagetoc").hidden = !hs.length;
  }
  function spy() {
    if (!current) return;
    var links = $$("#tocList a"); if (!links.length) return;
    var cur = null;
    links.forEach(function (a) { var h = document.getElementById(a.dataset.target); if (h && h.offsetParent && h.getBoundingClientRect().top < 200) cur = a; });
    if (!cur) cur = links[0];
    if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) cur = links[links.length - 1];
    links.forEach(function (a) { a.classList.toggle("on", a === cur); });
  }
  window.addEventListener("scroll", spy, { passive: true });

  // ── 이동: #/페이지/제목 — 앱 도움말 버튼이 이 주소로 바로 열 수 있음 ──
  function route() {
    var raw = decodeURIComponent(location.hash.replace(/^#\/?/, "")), parts = raw.split("/"), p = parts[0], sec = parts.slice(1).join("/");
    if (!pages[p]) p = D.home;
    var art = pages[p];
    Object.keys(pages).forEach(function (k) { pages[k].hidden = pages[k] !== art; });
    current = art;
    if (D.sections[p]) openSec[p] = true;
    if (D.secOf[p]) openSec[D.secOf[p]] = true;
    syncSidebar(p); renderToc(art);
    document.title = D.titles[p] + " — " + D.product + " " + D.kindTitle;
    $("#sidebar").classList.remove("open");
    var el = sec && document.getElementById(p + "--" + sec);
    if (el) {
      if (el.classList.contains("gl-row") && el.hidden) { var q = $("#glq"); if (q) { q.value = ""; q.dispatchEvent(new Event("input")); } }
      el.scrollIntoView();
      if (el.classList.contains("gl-row")) { el.classList.add("flash"); setTimeout(function () { el.classList.remove("flash"); }, 1600); }
    } else window.scrollTo(0, 0);
    spy();
  }
  window.addEventListener("hashchange", route);
  $("#toTop").addEventListener("click", function (e) { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); });

  // ── 용어 툴팁 ──
  var G = {}; D.glossary.forEach(function (g) { G[g.id] = g; });
  var tip = $("#tip");
  function showTip(a) {
    var g = G[a.dataset.term]; if (!g) return;
    tip.innerHTML = '<span class="aud">' + esc(S.aud[g.aud] || "") + "</span><b>" + esc(g.term) + "</b>" + (g.alt ? '<span class="en">' + esc(g.alt) + "</span>" : "") + "<p>" + esc(g.def) + "</p><small>" + esc(S.termClick) + "</small>";
    tip.hidden = false;
    var r = a.getBoundingClientRect(), w = tip.offsetWidth;
    var left = Math.min(r.left + window.scrollX, window.scrollX + document.documentElement.clientWidth - w - 12);
    tip.style.left = Math.max(8, left) + "px";
    tip.style.top = (r.bottom + window.scrollY + 8) + "px";
  }
  document.addEventListener("mouseover", function (e) { var a = e.target.closest && e.target.closest("a.term"); if (a) showTip(a); });
  document.addEventListener("mouseout", function (e) { if (e.target.closest && e.target.closest("a.term")) tip.hidden = true; });
  document.addEventListener("focusin", function (e) { if (e.target.matches && e.target.matches("a.term")) showTip(e.target); });
  document.addEventListener("focusout", function (e) { if (e.target.matches && e.target.matches("a.term")) tip.hidden = true; });

  // ── 용어 사전: 바로 거르기 · 대상 ──
  $$("article[data-glossary]").forEach(function (art) {
    var input = $("#glq", art); if (!input) return;
    var audSel = "";
    function apply() {
      var q = input.value.trim(), n = 0;
      $$(".gl-row", art).forEach(function (r) {
        var ok = (!q || matches(q, r.dataset.text)) && (!audSel || r.dataset.aud === audSel);
        r.hidden = !ok; if (ok) n++;
      });
      $$(".gl-group", art).forEach(function (s) { s.hidden = !$$(".gl-row", s).some(function (r) { return !r.hidden; }); });
      $("#glCount", art).textContent = fmt(S.termCount, { n: n });
      $("#glEmpty", art).hidden = n > 0;
    }
    input.addEventListener("input", apply);
    $$(".gl-aud button", art).forEach(function (b) {
      b.addEventListener("click", function () {
        audSel = b.dataset.aud;
        $$(".gl-aud button", art).forEach(function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
        apply();
      });
    });
    apply();
  });

  // ── 검색: 페이지 제목 · 소제목 · 용어 · 본문 (초성 검색 가능) ──
  var IDX = [];
  Object.keys(pages).forEach(function (p) {
    var a = pages[p];
    IDX.push({ p: p, t: D.titles[p], c: D.crumbs[p], k: 3 });
    $$("h2[data-sid], h3[data-sid]", a).forEach(function (h) { if (!h.classList.contains("gl-letter")) IDX.push({ p: p, sec: h.dataset.sid, t: h.dataset.label || h.firstChild.textContent, c: D.titles[p], k: 2 }); });
  });
  var TEXT = {};
  Object.keys(pages).forEach(function (p) { TEXT[p] = pages[p].textContent.replace(/\s+/g, " "); });
  var sel = 0;
  function doSearch() {
    var q = $("#q").value.trim(), ul = $("#results"), hits = [], seen = {};
    if (!q) { ul.innerHTML = '<li class="empty">' + esc(S.searchHint) + "</li>"; return; }
    IDX.forEach(function (it) { if (matches(q, it.t)) { hits.push(it); seen[it.p + "/" + (it.sec || "")] = 1; } });
    D.glossary.forEach(function (g) {
      if (matches(q, g.term + " " + (g.alt || ""))) hits.push({ p: D.glossaryPage, sec: "g-" + g.id, t: g.term, c: S.glossary + " · " + g.def.slice(0, 48) + "…", k: 2.5 });
    });
    var ql = q.toLowerCase();
    Object.keys(pages).forEach(function (p) {
      var txt = TEXT[p], i = txt.toLowerCase().indexOf(ql);
      if (i >= 0 && !hits.some(function (h) { return h.p === p; }))
        hits.push({ p: p, t: D.titles[p], c: "…" + txt.slice(Math.max(0, i - 24), i + 40) + "…", k: 1 });
    });
    hits.sort(function (x, y) { return y.k - x.k; });
    sel = 0;
    ul.innerHTML = hits.slice(0, 14).map(function (h, i) {
      return "<li" + (i ? "" : ' class="sel"') + '><a href="#/' + h.p + (h.sec ? "/" + h.sec : "") + '"><span class="r-t">' + esc(h.t) + '</span><span class="r-c">' + esc(h.c || "") + "</span></a></li>";
    }).join("") || '<li class="empty">' + esc(S.noResults) + "</li>";
  }
  var lastFocus = null;
  function openSearch() { lastFocus = document.activeElement; $("#search").hidden = false; $("#q").value = ""; doSearch(); $("#q").focus(); }
  function closeSearch() { if ($("#search").hidden) return; $("#search").hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  $("#searchBtn").addEventListener("click", openSearch);
  $("#q").addEventListener("input", doSearch);
  $("#search").addEventListener("click", function (e) { if (e.target === this || e.target.closest("#results a")) closeSearch(); });
  $("#q").addEventListener("keydown", function (e) {
    var items = $$("#results li a");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); if (!items.length) return;
      sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      $$("#results li").forEach(function (l, i) { l.classList.toggle("sel", i === sel); });
      items[sel].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && items[sel]) { location.hash = items[sel].getAttribute("href"); closeSearch(); }
  });
  document.addEventListener("keydown", function (e) {
    var typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); }
    else if (e.key === "/" && !typing) { e.preventDefault(); openSearch(); }
    else if (e.key === "Escape") { closeSearch(); $("#lightbox").hidden = true; $("#sidebar").classList.remove("open"); }
  });

  $("#themeBtn").addEventListener("click", function () {
    var t = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = t;
    try { localStorage.setItem("app-docs-theme", t); } catch (e) {}
  });
  $("#menuBtn").addEventListener("click", function () { $("#sidebar").classList.toggle("open"); });

  route();
  root.classList.add("ready");
})();
