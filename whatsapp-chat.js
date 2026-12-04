/* Floating "Chat on WhatsApp" control for public marketing pages.
   The marketing site is static HTML (there is no Next.js page source in this
   repo). Pages that already load meta-pixel.js load this file beside it.
   Staff, CRM, API, fact-find and other private routes hide the control even
   if the file is present. Contact is sent through PosfinMeta.trackContact,
   which follows the same marketing-consent gate as the pixel. */
(function () {
  var WA_URL = "https://wa.me/447398554584?text=Hi%20Posfin%2C%20I%20have%20an%20enquiry";
  var LINE = "WhatsApp: +44 7398 554584";
  var LABEL = "Chat on WhatsApp";
  var BUTTON_ID = "posfin-whatsapp-chat";
  var watching = false;

  function normalPath() {
    var path = "/";
    try { path = String(location.pathname || "/"); } catch (e) { path = "/"; }
    path = path.split("?")[0].split("#")[0];
    if (path.length > 1) path = path.replace(/\/+$/, "");
    path = path.replace(/\.html$/i, "");
    return path || "/";
  }

  function hidden() {
    var page = "";
    try { page = document.documentElement.getAttribute("data-posfin-page") || ""; } catch (e) { page = ""; }
    if (page === "fact-find") return true;
    var path = normalPath();
    if (/\/fact-find(?:-demo)?$/i.test(path)) return true;
    if (/^\/f\//i.test(path)) return true;
    return /^\/(staff|api|admin|engine|case|works|al|remortgage|lender|kpc|smartlink|wirral-waters-response)(\/|$)/i.test(path);
  }

  function ensureStyle() {
    if (document.getElementById("posfin-whatsapp-style")) return;
    var style = document.createElement("style");
    style.id = "posfin-whatsapp-style";
    style.textContent = ""
      + "#" + BUTTON_ID + "{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));z-index:900;display:inline-flex;align-items:center;gap:8px;background:#01BAB5;color:#fff;text-decoration:none;font:600 15px/1 \"DM Sans\",-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;padding:14px 18px;border-radius:999px;box-shadow:0 8px 22px rgba(1,186,181,.35);max-width:calc(100vw - 32px)}"
      + "#" + BUTTON_ID + " span{color:#fff}"
      + "#" + BUTTON_ID + " svg{width:18px;height:18px;fill:#fff;flex:none}"
      + "@media (max-width:480px){#" + BUTTON_ID + "{font-size:14px;padding:12px 14px}}"
      + ".posfin-whatsapp-line{margin:10px 0 14px}"
      + ".posfin-whatsapp-line a{text-underline-offset:2px}";
    (document.head || document.documentElement).appendChild(style);
  }

  function onClick() {
    var meta = window.PosfinMeta;
    if (meta && typeof meta.trackContact === "function") {
      meta.trackContact({ content_name: "WhatsApp", content_category: "contact" });
    }
  }

  function ensureButton() {
    if (document.getElementById(BUTTON_ID)) return;
    var link = document.createElement("a");
    link.id = BUTTON_ID;
    link.href = WA_URL;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", LABEL);
    link.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M16 0C7.16 0 0 7.16 0 16c0 2.83.74 5.58 2.14 8.01L0 32l8.19-2.15A15.89 15.89 0 0016 32c8.84 0 16-7.16 16-16S24.84 0 16 0zm7.27 19.32c-.4-.2-2.36-1.16-2.72-1.3-.37-.13-.63-.2-.9.2s-1.03 1.3-1.27 1.56c-.23.27-.47.3-.87.1-.4-.2-1.68-.62-3.2-1.98-1.18-1.05-1.98-2.35-2.21-2.75-.23-.4-.02-.61.18-.81.18-.18.4-.47.6-.7.2-.23.27-.4.4-.67.13-.27.07-.5-.03-.7-.1-.2-.9-2.17-1.23-2.97-.33-.78-.66-.67-.9-.69-.23-.01-.5-.01-.77-.01-.27 0-.7.1-1.07.5-.37.4-1.4 1.37-1.4 3.33s1.43 3.87 1.63 4.13c.2.27 2.82 4.3 6.83 6.03.96.41 1.7.66 2.28.84.96.3 1.83.26 2.52.16.77-.12 2.36-.96 2.69-1.89.33-.93.33-1.73.23-1.89-.1-.17-.37-.27-.77-.47z"/></svg><span>' + LABEL + "</span>";
    link.addEventListener("click", onClick);
    document.body.appendChild(link);
  }

  function lineLink() {
    var link = document.createElement("a");
    link.href = "/whatsapp";
    link.textContent = LINE;
    return link;
  }

  function columnFor(footer) {
    var nodes = footer.querySelectorAll("h2, h3, h4, div, p");
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.children && node.children.length) continue;
      var text = String(node.textContent || "").replace(/\s+/g, " ").trim();
      if (/^(office|contact)$/i.test(text) && node.parentElement) return node.parentElement;
    }
    return null;
  }

  function addToColumn(column) {
    if (column.querySelector('a[href="/whatsapp"]')) return;
    var list = column.querySelector("ul");
    if (list) {
      var item = document.createElement("li");
      item.appendChild(lineLink());
      list.appendChild(item);
      return;
    }
    var sample = column.querySelector("p");
    var paragraph = document.createElement("p");
    if (sample) {
      paragraph.className = sample.className || "";
      if (sample.getAttribute && sample.getAttribute("style")) paragraph.setAttribute("style", sample.getAttribute("style"));
    } else {
      paragraph.className = "posfin-whatsapp-line";
    }
    var link = lineLink();
    if (sample && sample.getAttribute && sample.getAttribute("style")) link.style.color = "inherit";
    paragraph.appendChild(link);
    column.appendChild(paragraph);
  }

  function addToFooter(footer) {
    if (!footer || footer.querySelector('a[href="/whatsapp"]')) return;
    var column = columnFor(footer);
    if (column) {
      addToColumn(column);
      return;
    }
    var paragraph = document.createElement("p");
    paragraph.className = "posfin-whatsapp-line";
    paragraph.appendChild(lineLink());
    var disclosure = footer.querySelector(".posfin-nacfb-disclosure");
    if (disclosure) footer.insertBefore(paragraph, disclosure);
    else footer.appendChild(paragraph);
  }

  function addToContact(block) {
    if (!block || block.querySelector('a[href="/whatsapp"]')) return;
    if (block.closest && block.closest("footer")) return;
    var paragraph = document.createElement("p");
    paragraph.appendChild(lineLink());
    block.appendChild(paragraph);
  }

  function ensureContact() {
    var footers = document.querySelectorAll("footer");
    for (var i = 0; i < footers.length; i++) addToFooter(footers[i]);
    var blocks = document.querySelectorAll(".contact-box, .contact-line");
    for (var j = 0; j < blocks.length; j++) addToContact(blocks[j]);
  }

  function kindOf(node) {
    var id = String(node.id || "");
    var cls = "";
    try { cls = String(node.className || ""); } catch (e) { cls = ""; }
    var token = id + " " + cls;
    if (/cookie|onetrust|cookiebot|usercentrics|consent/i.test(token)) return "cookie";
    if (node.matches && node.matches("button[type='submit'], input[type='submit'], #next, #submit")) return "submit";
    var href = "";
    try { href = String(node.getAttribute && node.getAttribute("href") || ""); } catch (e) { href = ""; }
    if (/wa\.me/i.test(href)) return "whatsapp";
    return "";
  }

  function blocksButton(node, buttonRect) {
    if (!node || node.id === BUTTON_ID) return false;
    if (node.closest && node.closest("#" + BUTTON_ID)) return false;
    var style;
    try { style = window.getComputedStyle(node); } catch (e) { return false; }
    if (!style || style.display === "none" || style.visibility === "hidden") return false;
    var fixed = style.position === "fixed" || style.position === "sticky";
    var kind = kindOf(node);
    if (!fixed && kind !== "submit" && kind !== "cookie") return false;
    var rect;
    try { rect = node.getBoundingClientRect(); } catch (e) { return false; }
    if (!rect || rect.width < 8 || rect.height < 8) return false;
    if (!fixed && rect.height > 180) return false;
    var overlaps = rect.left < buttonRect.right && rect.right > buttonRect.left && rect.top < buttonRect.bottom && rect.bottom > buttonRect.top;
    return overlaps;
  }

  function pinToVisibleScreen(button) {
    var vv = window.visualViewport;
    var layoutWidth = window.innerWidth || document.documentElement.clientWidth || 0;
    var layoutHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    var visibleWidth = vv && vv.width ? vv.width : (document.documentElement.clientWidth || layoutWidth);
    var visibleHeight = vv && vv.height ? vv.height : (document.documentElement.clientHeight || layoutHeight);
    var offsetLeft = vv ? vv.offsetLeft || 0 : 0;
    var offsetTop = vv ? vv.offsetTop || 0 : 0;
    var right = Math.round(layoutWidth - (offsetLeft + visibleWidth) + 16);
    var bottom = Math.round(layoutHeight - (offsetTop + visibleHeight) + 16);
    if (right < 16) right = 16;
    if (bottom < 16) bottom = 16;
    button.style.right = right + "px";
    button.style.bottom = bottom + "px";
    return bottom;
  }

  function place() {
    var button = document.getElementById(BUTTON_ID);
    if (!button || typeof window.getComputedStyle !== "function") return;
    var bottom = pinToVisibleScreen(button);
    var nodes = [];
    try {
      nodes = document.querySelectorAll("button, input, a, [id*='cookie' i], [class*='cookie' i], [id*='consent' i], [class*='consent' i], [id*='onetrust' i]");
    } catch (e) {
      try { nodes = document.querySelectorAll("button, input, a"); } catch (err) { nodes = []; }
    }
    var guard = 0;
    while (guard < 6) {
      var rect = button.getBoundingClientRect();
      var top = null;
      for (var i = 0; i < nodes.length; i++) {
        if (!blocksButton(nodes[i], rect)) continue;
        var obstacle = nodes[i].getBoundingClientRect();
        if (top === null || obstacle.top < top) top = obstacle.top;
      }
      if (top === null) return;
      var next = Math.round((window.innerHeight || 0) - top + 12);
      var cap = Math.round((window.innerHeight || 0) * 0.55);
      if (cap > 16 && next > cap) next = cap;
      if (next < bottom) next = bottom;
      if (button.style.bottom === next + "px") return;
      button.style.bottom = next + "px";
      guard += 1;
    }
  }

  function watch() {
    if (watching || hidden()) return;
    watching = true;
    var timer = 0;
    function later() {
      if (timer) return;
      timer = window.setTimeout(function () {
        timer = 0;
        if (hidden()) return;
        ensureButton();
        ensureContact();
        ensureBlogNav();
        place();
      }, 80);
    }
    window.addEventListener("resize", later);
    window.addEventListener("scroll", later, true);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", later);
      window.visualViewport.addEventListener("scroll", later);
    }
    if (typeof window.MutationObserver === "function" && document.body) {
      new window.MutationObserver(later).observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "hidden", "open"],
      });
    }
  }

  function ensureBlogNav() {
    if (hidden()) return;
    var path = normalPath();
    if (/^\/(apply|fact-find)(\/|$)/i.test(path)) return;
    var marketing = path === "/blog" || path.indexOf("/blog/") === 0;
    var find = document && typeof document.querySelector === "function" ? function (sel) { return document.querySelector(sel); } : function () { return null; };
    if (!marketing && find(".nav-links, .footer-links")) marketing = true;
    if (!marketing) {
      var top = "";
      try { top = (document.body && document.body.innerText || "").slice(0, 700); } catch (e) { top = ""; }
      if (/bridging finance specialists/i.test(top)) marketing = true;
    }
    if (!marketing) return;
    if (!document.getElementById("posfin-blog-nav-style")) {
      var style = document.createElement("style");
      style.id = "posfin-blog-nav-style";
      style.textContent = "a[data-posfin-blog-nav='header']{white-space:nowrap}a[data-posfin-blog-nav='header']:hover,a[data-posfin-blog-nav='footer']:hover{color:#D4A853 !important}";
      (document.head || document.documentElement).appendChild(style);
    }
    var nodes = document.querySelectorAll(".nav-links");
    for (var n = 0; n < nodes.length; n++) {
      var nav = nodes[n];
      if (nav.querySelector('a[href="/blog"]')) continue;
      var link = document.createElement("a");
      link.href = "/blog";
      link.textContent = "Blog";
      link.setAttribute("data-posfin-blog-nav", "nav");
      var cta = nav.querySelector("a.cta, a.nav-btn");
      if (cta) nav.insertBefore(link, cta);
      else nav.appendChild(link);
    }
    var footLinks = document.querySelectorAll(".footer-links");
    for (var f = 0; f < footLinks.length; f++) {
      var box = footLinks[f];
      if (box.querySelector('a[href="/blog"]')) continue;
      var footLink = document.createElement("a");
      footLink.href = "/blog";
      footLink.textContent = "Blog";
      footLink.setAttribute("data-posfin-blog-nav", "nav");
      box.appendChild(footLink);
    }
    var phones = document.querySelectorAll('a[href="tel:+447365587773"]');
    for (var p = 0; p < phones.length; p++) {
      var tel = phones[p];
      var parent = tel.parentElement;
      if (!parent || parent.querySelector('a[href="/blog"]')) continue;
      var rowText = parent.textContent || "";
      if (rowText.length > 400) continue;
      var brand = parent.querySelector("img[alt='Posfin Capital']") || /Posfin Capital/i.test(rowText);
      if (!brand) continue;
      var headerLink = document.createElement("a");
      headerLink.href = "/blog";
      headerLink.textContent = "Blog";
      headerLink.setAttribute("data-posfin-blog-nav", "header");
      headerLink.className = "text-[12px] uppercase";
      headerLink.style.letterSpacing = "0.18em";
      headerLink.style.color = "rgba(255,255,255,0.78)";
      headerLink.style.textDecoration = "none";
      headerLink.style.fontWeight = "500";
      headerLink.style.marginLeft = "auto";
      headerLink.style.marginRight = "22px";
      parent.insertBefore(headerLink, tel);
    }
    var footers = document.querySelectorAll("footer");
    for (var i = 0; i < footers.length; i++) {
      var footer = footers[i];
      if (footer.querySelector('a[href="/blog"]')) continue;
      var rows = footer.querySelectorAll("div");
      for (var r = 0; r < rows.length; r++) {
        var row = rows[r];
        var kids = row.children;
        if (!kids || kids.length < 2) continue;
        var copy = null;
        var warning = null;
        for (var c = 0; c < kids.length; c++) {
          var kidText = kids[c].textContent || "";
          if (kidText.indexOf("All rights reserved") !== -1 && kidText.length < 80) copy = kids[c];
          if (kidText.indexOf("repossessed") !== -1 && kidText.length < 180) warning = kids[c];
        }
        if (!copy || !warning) continue;
        var footerLink = document.createElement("a");
        footerLink.href = "/blog";
        footerLink.textContent = "Blog";
        footerLink.setAttribute("data-posfin-blog-nav", "footer");
        footerLink.style.color = "rgba(255,255,255,0.7)";
        footerLink.style.textDecoration = "none";
        footerLink.style.fontSize = "12px";
        footerLink.style.letterSpacing = "0.14em";
        footerLink.style.textTransform = "uppercase";
        row.insertBefore(footerLink, warning);
        break;
      }
    }
  }

  function boot() {
    if (hidden()) return;
    ensureStyle();
    ensureButton();
    ensureContact();
    ensureBlogNav();
    place();
    watch();
  }

  window.PosfinWhatsApp = {
    url: WA_URL,
    line: LINE,
    label: LABEL,
    hidden: hidden,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  window.addEventListener("load", boot);
})();
