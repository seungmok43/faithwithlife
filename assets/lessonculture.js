/* 삶이 있는 신앙 — 「이번 과 시대 읽기」 · 「이번 과 문화 자료」 · 공과별 index, members only (2026-12-31). Needs auth.js.
 *  - <div data-lc data-program data-day>   text from table parent_texts (supabase/006 + 008 seed), shown after an approved member logs in
 * The public page holds only the section title and a login note. Hiding is NOT the security: the database refuses
 * anyone but approved members (RLS is_active_member, the same gate as the teacher PDFs).
 * The text (written by the site, not by members) goes through an allowlist rebuild before it touches the page.
 */
(function () {
  'use strict';
  var A = window.FWLAuth; if (!A) return;
  var h = A.h;
  function state() {   // 'off' | 'out' | 'wait' | 'member'
    if (!A.configured) return 'off';
    if (!A.user()) return 'out';
    var p = A.profile(); return p && p.status === 'approved' ? 'member' : 'wait';
  }
  function stamper() { var n = 0; return function () { var t = ++n, g = A.gen ? A.gen() : 0; return function () { return t === n && g === (A.gen ? A.gen() : 0); }; }; }
  var TAGS = { P: 1, DIV: 1, H3: 1, B: 1, U: 1, BR: 1, UL: 1, LI: 1, SPAN: 1, SMALL: 1, A: 1 };
  var CLS = { 'lc-note': 1, 'lc-grid': 1, 'lc-b': 1, 'lc-list': 1, 'lc-idx': 1, kind: 1 };
  function rebuild(src, dst) {   // copy only allowed elements, a few allowed classes, lesson-page links, and text
    for (var n = src.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1) continue;
      var tag = n.tagName.toUpperCase();
      if (!TAGS[tag]) { rebuild(n, dst); continue; }
      var el = document.createElement(tag.toLowerCase());
      var c = n.getAttribute('class') || ''; if (CLS[c]) el.className = c;
      if (tag === 'A') { var hr = n.getAttribute('href') || ''; if (/^\.\.\/teachers\/[a-z0-9-]+\/y3\/q[12]\/l\d{2}\/#lc$/.test(hr)) el.setAttribute('href', hr); }
      rebuild(n, el); dst.appendChild(el);
    }
  }
  function box(b) {
    var prog = b.getAttribute('data-program'), day = b.getAttribute('data-day');
    if (!/^[a-z][a-z0-9_-]{1,30}$/.test(prog) || !/^\d{1,2}$/.test(day)) return;
    var keep = Array.prototype.slice.call(b.childNodes), stamp = stamper();
    function note(t) { b.textContent = ''; b.appendChild(h('p', { class: 'lc-note', text: t })); }
    function paint() {
      var ok = stamp(), s = state();
      if (s === 'off') { note('회원 기능을 준비하고 있습니다.'); return; }
      if (s === 'wait') { note('관리자가 승인하면 볼 수 있습니다. 조금만 기다려 주십시오.'); return; }
      if (s === 'out') {
        b.textContent = ''; keep.forEach(function (k) { b.appendChild(k); });
        var a = b.querySelector('a'); if (a) a.onclick = function (e) { e.preventDefault(); A.openModal('시대 읽기 · 문화 자료는 승인된 회원만 볼 수 있습니다. 로그인하거나 가입해 주십시오.'); };
        return;
      }
      note('여는 중입니다…');
      A.api('GET', '/rest/v1/parent_texts?select=body_html&program=eq.' + prog + '&day=eq.' + day).then(function (rows) {
        if (!ok() || state() !== 'member') return;
        if (!rows || !rows.length) { note('준비하고 있습니다.'); return; }
        var t = document.createElement('template'); t.innerHTML = String(rows[0].body_html || '');   // inert: nothing runs or loads inside a template
        var frag = document.createDocumentFragment(); rebuild(t.content, frag);
        b.textContent = ''; b.appendChild(frag);
      }, function () { if (ok()) note('열지 못했습니다. 새로고침해 주십시오.'); });
    }
    A.ready.then(paint); A.onChange(paint);
  }
  document.querySelectorAll('[data-lc]').forEach(box);
})();
