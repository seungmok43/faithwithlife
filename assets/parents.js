/* 삶이 있는 신앙 — 부모 공간 (supabase/006_parents.sql). Needs auth.js.
 *  - <section data-kkd-full data-program data-day>   members-only book text (table parent_texts), shown after login
 *  - <div data-pboard data-program data-tags>          「고민 나누기」 board (parent_posts, read through rpc parent_board)
 *  - <div data-pthread data-program data-day>          「우리 집 이야기」 per day (parent_comments, rpc parent_thread)
 *  - <div data-kkd-check data-program data-day>        「오늘 읽었어요 ✓」 attendance button (parent_progress)
 *  - <div data-kkd-strip data-program>                 my 20-day attendance strip on the program page
 * Hiding buttons is NOT the security: the database refuses (RLS, column grants, triggers).
 * Member text is set with textContent only. The book text (written by the site, not by members) goes through
 * an allowlist rebuild before it touches the page.
 */
(function () {
  'use strict';
  var A = window.FWLAuth; if (!A) return;
  var h = A.h;
  var ONE = { Prefer: 'return=representation' };
  function one(res) { if (!Array.isArray(res) || res.length !== 1) throw { message: '글이 없거나 권한이 없습니다.' }; return res; }
  function fmt(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.'; }
  function state() {   // 'off' | 'out' | 'wait' | 'member'
    if (!A.configured) return 'off';
    if (!A.user()) return 'out';
    var p = A.profile(); return p && p.status === 'approved' ? 'member' : 'wait';
  }
  // a response is used only if it belongs to the latest request of this widget AND to the same signed-in person
  function stamper() { var n = 0; return function () { var t = ++n, g = A.gen ? A.gen() : 0; return function () { return t === n && g === (A.gen ? A.gen() : 0); }; }; }
  function isStale(e) { return !!(e && e.message === 'stale'); }
  function isAdmin() { var p = A.profile(); return !!(p && p.role === 'admin' && p.status === 'approved'); }
  function lockBox(what) {
    var s = state();
    if (s === 'off') return h('p', { class: 'wait', text: '회원 기능을 준비하고 있습니다.' });
    if (s === 'wait') return h('p', { class: 'wait', text: '관리자가 승인하면 ' + what + ' 수 있습니다. 조금만 기다려 주십시오.' });
    return h('div', { class: 'kd-lock' }, h('p', null, h('b', { text: '로그인하면 ' + what + ' 수 있습니다.' })),
      h('p', null, h('button', { class: 'btn', type: 'button', text: '로그인 · 회원가입', onclick: function () { A.openModal('부모 공간의 글은 승인된 회원만 읽고 쓸 수 있습니다.'); } })));
  }

  // ---------------------------------------------------------------- 1. members-only text
  var TAGS = { P: 1, H2: 1, H3: 1, H4: 1, H5: 1, BLOCKQUOTE: 1, STRONG: 1, EM: 1, BR: 1, UL: 1, OL: 1, LI: 1, HR: 1, SUP: 1, A: 1, SECTION: 1 };
  function rebuild(src, dst) {   // copy only allowed elements, the few allowed attributes, and text
    for (var n = src.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1) continue;
      var tag = n.tagName.toUpperCase();
      if (!TAGS[tag]) { rebuild(n, dst); continue; }   // unknown wrapper: keep its text only
      var el = document.createElement(tag.toLowerCase());
      if (tag === 'A') { var hr = n.getAttribute('href') || ''; if (/^#kd-n\d{1,3}$|^#kd-r\d{1,3}$/.test(hr)) el.setAttribute('href', hr); }
      var id = n.getAttribute('id') || ''; if (/^kd-[nr]\d{1,3}$/.test(id)) el.setAttribute('id', id);
      if (tag === 'SECTION' && n.getAttribute('class') === 'kd-notes') el.className = 'kd-notes';
      rebuild(n, el); dst.appendChild(el);
    }
  }
  function fullText(box) {
    var prog = box.getAttribute('data-program'), day = box.getAttribute('data-day');
    if (!/^[a-z][a-z0-9_-]{1,30}$/.test(prog) || !/^\d{1,2}$/.test(day)) return;
    var keep = box.querySelector('.kd-lock'), stamp = stamper();
    function paint() {
      var ok = stamp();
      if (state() !== 'member') { box.textContent = ''; box.appendChild(state() === 'out' && keep ? keep : lockBox('전문을 읽을')); return; }
      box.textContent = ''; box.appendChild(h('p', { class: 'wait', text: '전문을 여는 중입니다…' }));
      A.api('GET', '/rest/v1/parent_texts?select=title,body_html&program=eq.' + prog + '&day=eq.' + day).then(function (rows) {
        if (!ok() || state() !== 'member') return;
        box.textContent = '';
        if (!rows || !rows.length) { box.appendChild(h('p', { class: 'wait', text: '전문을 준비하고 있습니다.' })); return; }
        var t = document.createElement('template'); t.innerHTML = String(rows[0].body_html || '');   // inert: nothing runs or loads inside a template
        var frag = document.createDocumentFragment(); rebuild(t.content, frag); box.appendChild(frag);
      }, function () { if (!ok()) return; box.textContent = ''; box.appendChild(h('p', { class: 'wait', text: '전문을 열지 못했습니다. 새로고침해 주십시오.' })); });
    }
    A.ready.then(paint); A.onChange(paint);
  }

  // ---------------------------------------------------------------- 2·3. board and per-day thread
  function board(box, opt) {
    // opt: { table, rpc(args), args(), tags: [[day,label]] | null, program, day|null, paged }
    var rows = [], more = false, admin = false, stamp = stamper();
    function reset() { rows = []; more = false; box.textContent = ''; load(); }   // person changed: forget everything shown before
    function load(before) {
      var s = state(), ok = stamp(); admin = isAdmin();
      if (s !== 'member') { rows = []; more = false; paint(); return; }
      A.api('POST', '/rest/v1/rpc/' + opt.rpc, opt.args(before)).then(function (r) {
        if (!ok() || state() !== 'member') return;
        r = Array.isArray(r) ? r : [];
        var tops = r.filter(function (x) { return !x.reply_to; }).length;
        more = !!opt.paged && tops >= opt.pageSize;
        rows = before ? rows.concat(r) : r; paint();
      }, function (e) { if (!ok() || isStale(e)) return; box.textContent = ''; box.appendChild(h('p', { class: 'err', text: A.msg(e) })); });
    }
    function tagLabel(d) {
      if (!opt.tags || d == null) return '';
      for (var i = 0; i < opt.tags.length; i++) if (opt.tags[i][0] === d) return opt.tags[i][1];
      return '';
    }
    function paint() {
      box.textContent = '';
      var s = state();
      if (s !== 'member') { box.appendChild(lockBox('읽고 쓸')); return; }
      box.appendChild(form(null));
      var tops = rows.filter(function (x) { return !x.reply_to; });
      if (!tops.length) box.appendChild(h('p', { class: 'em', text: opt.empty }));
      tops.forEach(function (t) {
        var wrap = h('div', { class: 'pt-item' }); wrap.appendChild(item(t));
        rows.filter(function (x) { return x.reply_to === t.id; }).forEach(function (a) { wrap.appendChild(item(a)); });
        wrap.appendChild(h('button', { class: 'lk', type: 'button', text: admin ? '답하기' : '답글 달기', onclick: function () { this.replaceWith(form(t)); } }));
        box.appendChild(wrap);
      });
      if (more) box.appendChild(h('button', { class: 'btn ghost', type: 'button', text: '이전 글 더 보기', onclick: function () { load(tops[tops.length - 1].created_at); } }));
    }
    function item(c) {
      var acts = h('span', { class: 'acts' });
      if (c.mine) acts.appendChild(h('button', { class: 'lk', type: 'button', text: '고치기', onclick: function () { el.replaceWith(form(c.reply_to ? { id: c.reply_to } : null, c)); } }));
      if (c.mine || admin) acts.appendChild(h('button', { class: 'lk', type: 'button', text: '지우기', onclick: function () {
        if (!confirm('이 글을 지울까요? 되돌릴 수 없습니다.' + (c.reply_to ? '' : ' 달린 답도 함께 지워집니다.'))) return;
        A.api('DELETE', '/rest/v1/' + opt.table + '?select=id&id=eq.' + encodeURIComponent(c.id), undefined, ONE).then(one)
          .then(function () { load(); }, function (e) { alert(A.msg(e)); });
      } }));
      var who = c.is_answer ? h('span', null, h('span', { class: 'ans', text: '목사님 답' }), ' ', h('b', { text: c.author || '' })) : h('b', { text: c.author || '' });
      var tl = !c.reply_to ? tagLabel(c.day) : '';
      var el = h('div', { class: 'pt' + (c.is_answer ? ' answer' : '') },
        h('p', { class: 'mt' }, who,
          c.is_answer ? null : (c.church ? h('span', { text: c.church }) : null),
          c.hidden && admin ? h('span', { class: 'tag', text: '이름 숨김 · 관리자에게만 보임' }) : null,
          c.mine ? h('span', { class: 'tag', text: '내 글' + (c.hidden ? ' · 익명' : '') }) : null,
          h('span', { text: fmt(c.created_at) + (c.updated_at ? ' · 고침' : '') }), acts),
        tl ? h('p', { class: 'ptag' }, h('a', { href: A.root + 'parents/kkumkkudap/day' + ('0' + c.day).slice(-2) + '/', text: '꿈꾸는 교리문답 · ' + tl })) : null,
        h('p', { class: 'bd', text: c.body }));
      return el;
    }
    function form(parent, editing) {
      var answer = !!parent;   // a reply (one level deep)
      var pastor = editing ? !!editing.is_answer : (answer && admin);   // an administrator's reply = 「목사님 답」, always named
      var ta = h('textarea', { maxlength: '1000', 'aria-label': answer ? '답글 쓰기' : '글 쓰기', placeholder: pastor ? '목사님 답' : answer ? '답글' : opt.placeholder });
      if (editing) ta.value = editing.body;
      var cnt = h('span', { class: 'cnt', text: ta.value.length + ' / 1000' });
      ta.addEventListener('input', function () { cnt.textContent = ta.value.length + ' / 1000'; });
      var hide = h('input', { type: 'checkbox' }); if (editing && editing.hidden) hide.checked = true;
      var hideRow = pastor ? null : h('label', { class: 'ck' }, hide, h('span', { text: '이름 숨기기 — 다른 회원에게는 「익명의 부모」로 보입니다.' }));
      var tag = null;
      if (opt.tags && !answer && !editing) {
        tag = h('select', { 'aria-label': '꿈꾸는 교리문답 날짜' }, h('option', { value: '', text: '꿈꾸는 교리문답 날짜 (고르지 않아도 됩니다)' }));
        opt.tags.forEach(function (t) { tag.appendChild(h('option', { value: String(t[0]), text: t[1] })); });
      }
      var out = h('span', { class: 'err', role: 'status' });
      var go = h('button', { class: 'btn', type: 'submit', text: editing ? '고친 글 올리기' : pastor ? '답 올리기' : answer ? '답글 올리기' : '올리기' });
      var f = h('form', { class: 'pform' + (answer ? ' answerf' : ''), onsubmit: function (e) {
        e.preventDefault(); out.textContent = '';
        var b = ta.value.trim(); if (!b) { ta.focus(); return; }
        if (b.length > 1000) { out.textContent = '1000자까지 쓸 수 있습니다.'; return; }
        go.disabled = true;
        var p;
        if (editing) {
          var v = { body: b }; if (!editing.is_answer) v.hide_name = hide.checked;
          p = A.api('PATCH', '/rest/v1/' + opt.table + '?select=id&id=eq.' + encodeURIComponent(editing.id), v, ONE);
        } else {
          var v2 = { body: b, hide_name: pastor ? false : hide.checked, program: opt.program, day: opt.day };
          if (answer) v2.reply_to = parent.id;
          if (tag && tag.value !== '') v2.day = parseInt(tag.value, 10);
          if (opt.tags && v2.day == null) v2.program = null;   // board post without a tag
          p = A.api('POST', '/rest/v1/' + opt.table + '?select=id', v2, ONE);
        }
        p.then(one).then(function () { load(); }, function (er) { out.textContent = A.msg(er); go.disabled = false; });
      } }, ta, tag, hideRow, h('div', { class: 'row' }, go,
          editing || answer ? h('button', { class: 'btn ghost', type: 'button', text: '그만두기', onclick: function () { paint(); } }) : null, cnt, out),
        answer || editing ? null : h('p', { class: 'cnt', text: opt.note }));
      return f;
    }
    A.ready.then(function () { load(); }); A.onChange(reset);
  }

  // ---------------------------------------------------------------- 4. 출석 체크 (parent_progress): days 1–20 in order, one new day per Korean date
  var PROG_ERR = { already_today: '오늘은 이미 한 날을 체크했습니다. 내일 다음 날을 체크해 주십시오.', not_in_order: '앞의 날부터 차례로 체크합니다.' };
  function kstToday() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { var d = new Date(Date.now() + 9 * 3600e3); return d.toISOString().slice(0, 10); }
  }
  function myProgress(prog) {
    return A.api('GET', '/rest/v1/parent_progress?select=day,kst_date&program=eq.' + prog + '&order=day.asc').then(function (r) { return Array.isArray(r) ? r : []; });
  }
  function errText(e) { var s = (e && (e.message || e.msg)) || ''; for (var k in PROG_ERR) if (s.indexOf(k) >= 0) return PROG_ERR[k]; return A.msg(e); }
  function checkBox(box) {
    var prog = box.getAttribute('data-program'), day = parseInt(box.getAttribute('data-day'), 10);
    if (!/^[a-z][a-z0-9_-]{1,30}$/.test(prog) || !(day >= 1 && day <= 20)) return;
    function show(label, why, on) {
      box.textContent = '';
      var b = h('button', { class: 'btn', type: 'button', text: label, disabled: !on, onclick: on ? go : null });
      box.appendChild(h('div', { class: 'row' }, b, why ? h('span', { class: 'kwhy', text: why }) : null));
    }
    function go() {
      show('체크하는 중…', '', false);
      var g = A.gen();
      A.api('POST', '/rest/v1/parent_progress?select=day', { program: prog, day: day }, ONE).then(one).then(paint, function (e) {
        if (isStale(e)) return;
        paint().then(function () { if (g === A.gen() && state() === 'member') box.appendChild(h('p', { class: 'err', text: errText(e) })); });
      });
    }
    var stamp = stamper();
    function paint() {
      var s = state(), ok = stamp();
      box.textContent = '';
      if (s !== 'member') { show('오늘 읽었어요 ✓', s === 'wait' ? '회원 승인 뒤에 체크할 수 있습니다.' : s === 'off' ? '회원 기능을 준비하고 있습니다.' : '로그인한 회원만 체크할 수 있습니다.', false); return Promise.resolve(); }
      return myProgress(prog).then(function (rows) {
        if (!ok() || state() !== 'member') return;
        var mine = null; rows.forEach(function (r) { if (r.day === day) mine = r; });
        var next = rows.length + 1, today = rows.some(function (r) { return r.kst_date === kstToday(); });
        if (mine) show('읽었어요 ✓', mine.kst_date.replace(/-/g, '. ') + '. 체크 · ' + rows.length + ' / 20', false);
        else if (day !== next) show('오늘 읽었어요 ✓', next <= 20 ? next + '일차부터 차례로 체크합니다.' : '', false);
        else if (today) show('오늘 읽었어요 ✓', '오늘은 이미 한 날을 체크했습니다. 내일 체크할 수 있습니다.', false);
        else show('오늘 읽었어요 ✓', '하루에 한 날씩, 체크는 되돌릴 수 없습니다.', true);
      }, function () { if (ok()) show('오늘 읽었어요 ✓', '출석 기록을 불러오지 못했습니다.', false); });
    }
    A.ready.then(paint); A.onChange(paint);
  }
  function stripBox(box) {
    var prog = box.getAttribute('data-program'); if (!/^[a-z][a-z0-9_-]{1,30}$/.test(prog)) return;
    function cells(done) {
      var ol = h('ol', { class: 'kstrip', 'aria-label': '20일 출석' });
      for (var i = 1; i <= 20; i++) {
        var on = !!done[i];
        ol.appendChild(h('li', { class: on ? 'on' : '' }, h('a', { href: 'day' + ('0' + i).slice(-2) + '/', 'aria-label': i + '일차' + (on ? ' 읽음' : ''), text: String(i) })));
      }
      return ol;
    }
    var stamp = stamper();
    function paint() {
      box.textContent = '';
      var s = state(), ok = stamp();
      if (s !== 'member') { box.appendChild(cells({})); box.appendChild(h('p', { class: 'wait', text: s === 'wait' ? '회원 승인 뒤에 내 출석이 쌓입니다.' : '로그인하면 내 출석을 볼 수 있습니다. 날마다 한 날씩 「오늘 읽었어요 ✓」를 누릅니다.' })); return; }
      myProgress(prog).then(function (rows) {
        if (!ok() || state() !== 'member') return;
        var done = {}; rows.forEach(function (r) { done[r.day] = r.kst_date; });
        box.appendChild(h('p', { class: 'kcount' }, h('b', { text: rows.length + ' / 20' }), rows.length >= 20 ? h('span', { class: 'badge', text: '20일 완주' }) : null));
        box.appendChild(cells(done));
        if (rows.length && rows.length < 20) box.appendChild(h('p', { class: 'wait', text: '마지막 체크 ' + rows[rows.length - 1].kst_date.replace(/-/g, '. ') + '. · 다음은 ' + (rows.length + 1) + '일차입니다.' }));
      }, function () { if (ok()) box.appendChild(h('p', { class: 'wait', text: '출석 기록을 불러오지 못했습니다.' })); });
    }
    A.ready.then(paint); A.onChange(paint);
  }
  document.querySelectorAll('[data-kkd-check]').forEach(checkBox);
  document.querySelectorAll('[data-kkd-strip]').forEach(stripBox);

  document.querySelectorAll('[data-kkd-full]').forEach(fullText);
  document.querySelectorAll('[data-pboard]').forEach(function (box) {
    var tags = null; try { tags = JSON.parse(box.getAttribute('data-tags') || 'null'); } catch (e) {}
    var prog = box.getAttribute('data-program');
    board(box, { table: 'parent_posts', rpc: 'parent_board', tags: Array.isArray(tags) ? tags : null, program: prog, day: null, paged: true, pageSize: 30,
      args: function (before) { return { p_program: null, p_day: null, p_limit: 30, p_before: before || null }; },
      empty: '아직 글이 없습니다. 첫 고민을 나눠 주십시오.',
      placeholder: '자녀를 키우며 생긴 고민이나 질문',
      note: '「이름 숨기기」를 고르지 않으면 이름과 교회가 함께 보입니다. 자녀의 실명과 다른 사람의 사정은 적지 말아 주십시오.' });
  });
  document.querySelectorAll('[data-pthread]').forEach(function (box) {
    var prog = box.getAttribute('data-program'), day = parseInt(box.getAttribute('data-day'), 10);
    if (isNaN(day)) return;
    board(box, { table: 'parent_comments', rpc: 'parent_thread', tags: null, program: prog, day: day, paged: true, pageSize: 50,
      args: function (before) { return { p_program: prog, p_day: day, p_limit: 50, p_before: before || null }; },
      empty: '아직 글이 없습니다. 오늘 우리 집 이야기를 처음으로 남겨 주십시오.',
      placeholder: '오늘 자녀와 나눈 이야기, 아이의 질문, 함께 기도한 일',
      note: '「이름 숨기기」를 고르지 않으면 이름과 교회가 함께 보입니다. 자녀의 실명은 적지 말아 주십시오.' });
  });
})();
