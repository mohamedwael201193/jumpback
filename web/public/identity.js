/* ==========================================================================
   Jumpback /app  -  identity.js
   Motion and touch for the press-room skin. No figures, no copy, no fetches.

   - lifts the live price out of its chip so it can lead the screen
   - strikes the price (and the print head) every time the number changes
   - reveals the sheets as they come up the page
   - lets a rung and its legend key light each other
   - opens the hand-check explanation in place when a rung is tapped

   The price is never moved or replaced: the app keeps its own text node and
   keeps writing to it, and this only reads that text into a display element
   appended beside it. If the app re-renders the chip from scratch, the next
   mutation puts the display back. Reduced motion turns all of it off.
   ========================================================================== */
(function () {
  'use strict';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var docEl = document.documentElement;
  var PRICE_RE = /(\$?\d[\d,]*(?:\.\d+)?)/;

  /* a chip can opt out: it keeps the app's own type and the decorator never
     appends a second copy of the price into it. */
  function chip() { return document.querySelector('.jb-chip--live:not([data-jb-no-live])'); }

  /* the app's own words in the chip: its text nodes, not ours */
  function rawText(c) {
    var out = '';
    for (var i = 0; i < c.childNodes.length; i++) {
      var n = c.childNodes[i];
      if (n.nodeType === 3) out += n.nodeValue;
    }
    return out.replace(/\s+/g, ' ').trim();
  }

  function ensure(c) {
    var price = c.querySelector('.jb-price');
    if (price) return price;
    var tag = document.createElement('span');
    tag.className = 'jb-price__tag';
    var head = document.createElement('i');
    head.className = 'jb-strike-head';
    head.setAttribute('aria-hidden', 'true');
    var b = document.createElement('b');
    b.className = 'jb-price';
    /* the app's own text is the accessible one; this is the same number drawn
       larger, so a screen reader must not read it twice */
    b.setAttribute('aria-hidden', 'true');
    c.appendChild(tag);
    c.appendChild(head);
    c.appendChild(b);
    return b;
  }

  function paint(c, b) {
    var text = rawText(c);
    var m = text.match(PRICE_RE);
    if (!m) return false;
    var tag = text.slice(0, m.index).replace(/[·:•\-\s]+$/, '').trim();
    var value = m[1];
    var t = c.querySelector('.jb-price__tag');
    if (t && t.textContent !== tag) t.textContent = tag;
    var changed = b.textContent !== value;
    if (changed) b.textContent = value;
    /* only now may the skin hide the app's own text: the display is painted.
       If this line never runs, the chip keeps its own type and the price
       stays on the page. */
    if (b.textContent) docEl.classList.add('jb-price-ready');
    return changed;
  }

  function strike(el) {
    if (!el || reduced) return;
    el.classList.remove('is-strike');
    void el.offsetWidth;                    /* restart the animation */
    el.classList.add('is-strike');
    setTimeout(function () { el.classList.remove('is-strike'); }, 700);
  }

  function watchPrice() {
    var c = chip();
    if (!c) { docEl.classList.remove('jb-price-ready'); return; }
    var b = ensure(c);
    paint(c, b);
    if (c.getAttribute('data-jb-watched')) return;
    c.setAttribute('data-jb-watched', '1');

    var queued = false;
    var mo = new MutationObserver(function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () {
        queued = false;
        var cc = chip();
        if (!cc) { docEl.classList.remove('jb-price-ready'); return; }
        var bb = ensure(cc);
        if (paint(cc, bb)) strike(bb);
      });
    });
    mo.observe(c, { childList: true, subtree: true, characterData: true });
  }

  /* ---------- the sheets come up --------------------------------------- */
  function reveal() {
    var cards = [].slice.call(document.querySelectorAll('.jb-card'));
    if (!cards.length) return;
    if (reduced || !('IntersectionObserver' in window)) {
      cards.forEach(function (n) { n.classList.add('is-in'); });
      return;
    }
    docEl.classList.add('jb-motion');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    cards.forEach(function (n) { if (!n.classList.contains('is-in')) io.observe(n); });
  }

  /* ---------- a rung and its key light each other ---------------------- */
  function keyOf(node) {
    var k = node.querySelector('.jb-row__key');
    return ((k ? k.textContent : node.textContent) || '').trim().replace(/\s+/g, ' ');
  }

  function linkRungs() {
    if (document.documentElement.getAttribute('data-jb-bound')) return;
    document.documentElement.setAttribute('data-jb-bound', '1');

    function setLit(text, on) {
      [].forEach.call(document.querySelectorAll('.jb-chart__key'), function (k) {
        if (keyOf(k) === text) k.classList.toggle('is-lit', on);
      });
      [].forEach.call(document.querySelectorAll('.jb-row'), function (r) {
        if (keyOf(r) === text) r.classList.toggle('is-lit', on);
      });
    }

    /* delegated: the app re-renders these rows as the quote refreshes, so the
       handlers live on the document, not on the nodes */
    document.addEventListener('pointerover', function (e) {
      var n = e.target.closest && e.target.closest('.jb-row, .jb-chart__key');
      if (n) setLit(keyOf(n), true);
    });
    document.addEventListener('pointerout', function (e) {
      var n = e.target.closest && e.target.closest('.jb-row, .jb-chart__key');
      if (n) setLit(keyOf(n), false);
    });
    document.addEventListener('focusin', function (e) {
      var n = e.target.closest && e.target.closest('.jb-row, .jb-chart__key');
      if (n) setLit(keyOf(n), true);
    });
    document.addEventListener('focusout', function (e) {
      var n = e.target.closest && e.target.closest('.jb-row, .jb-chart__key');
      if (n) setLit(keyOf(n), false);
    });
    document.addEventListener('click', function (e) {
      var n = e.target.closest && e.target.closest('.jb-row, .jb-chart__key');
      if (!n) return;
      var t = keyOf(n);
      /* a tap reveals, it does not toggle: the pointer has usually already lit
         the row on the way in, and toggling would switch it straight back off */
      setLit(t, true);
      var check = document.querySelector('details.jb-tiny');
      if (check && n.classList.contains('jb-row') && !check.open) {
        check.open = true;
        if (!reduced && check.scrollIntoView) check.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var n = e.target.closest && e.target.closest('.jb-row, .jb-chart__key');
      if (!n) return;
      e.preventDefault();
      setLit(keyOf(n), !n.classList.contains('is-lit'));
    });

    /* the rows and keys are reachable without a pointer */
    [].forEach.call(document.querySelectorAll('.jb-chart__key, .jb-row'), function (n) {
      n.setAttribute('tabindex', '0');
      if (n.classList.contains('jb-chart__key')) n.setAttribute('role', 'button');
    });
  }

  /* ---------- boot, and boot again if the app remounts ----------------- */
  function boot() {
    try { watchPrice(); } catch (e) {}
    try { reveal(); } catch (e) {}
    try { linkRungs(); } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 1200);
  setTimeout(boot, 4000);
  window.addEventListener('jb:reboot', boot);
})();
