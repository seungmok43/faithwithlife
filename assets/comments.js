/* 삶이 있는 신앙 — members' threads.
 *  - whole lesson:  <section data-comments data-resource="/teachers/high/y3/q1/l05/">
 *  - per question:  any element with data-q-id="l05-3" inside a teacher guide; the resource comes from
 *                   <meta name="fwl-resource" content="/teachers/high/y3/q1/l05/"> in that page.
 * One request loads every comment of the resource; threads are grouped by q_id (null = whole lesson).
 * Reading and writing need a logged-in, approved member (RLS enforces it on the server).
 * Text is always inserted with textContent / text nodes — never as HTML.
 */
(function () {
  'use strict';
  var A = window.FWLAuth; if (!A) return;
  var h = A.h;
  var meta = document.querySelector('meta[name="fwl-resource"]');
  var whole = document.querySelector('[data-comments]');
  var RES = (whole && whole.getAttribute('data-resource')) || (meta && meta.getAttribute('content')) || '';
  var qBlocks = Array.prototype.slice.call(document.querySelectorAll('[data-q-id]'));
  if (!RES || (!whole && !qBlocks.length)) return;

  var css = '.fwl-th{font:16px/1.65 "Apple SD Gothic Neo","Noto Sans KR",sans-serif;color:#1C2B18;word-break:keep-all}' +
    '.fwl-th .it{border-top:1px solid #EFEBDD;padding:10px 2px}.fwl-th .mt{font-size:14px;color:#3d4a39;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}' +
    '.fwl-th .mt b{color:#1C2B18}.fwl-th .bd{margin-top:2px;white-space:pre-wrap;overflow-wrap:anywhere}.fwl-th .hid{background:#F7F4EA;opacity:.75}' +
    '.fwl-th .tag{font-size:12.5px;font-weight:800;color:#96270B;border:1px solid #96270B;padding:0 5px;border-radius:2px}' +
    '.fwl-th .lk{font:inherit;font-size:14px;background:none;border:none;color:#1C2B18;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:2px}' +
    '.fwl-th textarea{width:100%;box-sizing:border-box;min-height:84px;font:inherit;font-size:17px;padding:10px;border:2px solid #1C2B18;border-radius:2px;background:#fff;color:#1C2B18;resize:vertical}' +
    '.fwl-th .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px}.fwl-th .cnt{font-size:13px;color:#3d4a39}' +
    '.fwl-th .go{font:inherit;font-weight:800;font-size:16px;padding:9px 16px;background:#1C2B18;color:#fff;border:2px solid #1C2B18;border-radius:2px;cursor:pointer}' +
    '.fwl-th .gh{font:inherit;font-weight:700;font-size:15px;padding:7px 12px;background:#fff;color:#1C2B18;border:2px solid #1C2B18;border-radius:2px;cursor:pointer}' +
    '.fwl-th .em{color:#3d4a39;font-size:15px;padding:6px 2px}.fwl-th .err{color:#96270B;font-weight:700}' +
    '.fwl-q{margin:10px 0 4px;border:2px dashed #B6AE8B;border-radius:2px;padding:8px 10px;background:#FFFDF6}' +
    '.fwl-q>.gh{width:100%;text-align:left}';
  if (!document.getElementById('fwl-cm-css')) { var st = h('style', { id: 'fwl-cm-css' }); st.textContent = css; document.head.appendChild(st); }

  function fmt(iso) { var d = new Date(iso); if (isNaN(d)) return ''; return d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate(); }
  var all = []; var mounts = [];   // {qid, box, open}

  function threadOf(qid) { return all.filter(function (c) { return (c.q_id || null) === qid; }); }

  function render(m) {
    var box = m.box; box.textContent = '';
    var me = A.user(); var pf = A.profile(); var admin = pf && pf.role === 'admin';
    var list = threadOf(m.qid);
    if (m.qid && !m.open) {   // per-question: collapsed button
      box.appendChild(h('button', { class: 'gh', type: 'button', onclick: function () { m.open = true; render(m); } },
        '우리 반에서 나온 말 · 선생님들의 글 ' + (me ? list.length + '개' : '(회원)')));
      return;
    }
    if (!A.configured) { box.appendChild(h('p', { class: 'em', text: '회원 글쓰기는 준비 중입니다.' })); return; }
    if (!me) {
      box.appendChild(h('p', { class: 'em' }, '회원 선생님들만 읽고 쓸 수 있습니다. ',
        h('button', { class: 'gh', type: 'button', text: '로그인 · 회원가입', onclick: function () { A.openModal('이 자료의 글은 회원 선생님들만 읽고 쓸 수 있습니다.'); } })));
      return;
    }
    if (pf && pf.status !== 'approved') { box.appendChild(h('p', { class: 'em', text: '회원 승인을 기다리는 중입니다. 승인되면 글을 읽고 쓸 수 있습니다.' })); return; }
    if (!list.length) box.appendChild(h('p', { class: 'em', text: m.qid ? '아직 글이 없습니다. 우리 반에서 나온 말을 처음으로 남겨 주세요.' : '아직 글이 없습니다. 이 과를 가르치며 얻은 것을 나눠 주세요.' }));
    list.forEach(function (c) { box.appendChild(item(c, me, admin, m)); });
    box.appendChild(form(m));
  }

  function item(c, me, admin, m) {
    var mine = me && c.user_id === me.id;
    var acts = h('span');
    if (mine) {
      acts.appendChild(h('button', { class: 'lk', type: 'button', text: '고치기', onclick: function () { edit(c, el, m); } }));
      acts.appendChild(h('button', { class: 'lk', type: 'button', text: '지우기', onclick: function () {
        if (!confirm('이 글을 지울까요? 되돌릴 수 없습니다.')) return;
        A.api('DELETE', '/rest/v1/comments?id=eq.' + c.id).then(function () { all = all.filter(function (x) { return x.id !== c.id; }); render(m); }, fail);
      } }));
    } else {
      acts.appendChild(h('button', { class: 'lk', type: 'button', text: '신고', onclick: function () {
        var why = prompt('신고하는 까닭을 짧게 적어 주세요. (3명이 신고하면 관리자가 볼 때까지 가려집니다)'); if (why === null) return;
        A.api('POST', '/rest/v1/rpc/report_comment', { p_id: c.id, p_reason: why }).then(function () { alert('신고했습니다. 고맙습니다.'); }, fail);
      } }));
    }
    if (admin) acts.appendChild(h('button', { class: 'lk', type: 'button', text: c.hidden ? '다시 보이기' : '숨기기', onclick: function () {
      A.api('PATCH', '/rest/v1/comments?id=eq.' + c.id, { hidden: !c.hidden }, { Prefer: 'return=representation' })
        .then(function (r) { if (r && r[0]) { Object.assign(c, r[0]); render(m); } }, fail);
    } }));
    var el = h('div', { class: 'it' + (c.hidden ? ' hid' : '') },
      h('p', { class: 'mt' }, h('b', { text: c.author_name }), c.author_church ? h('span', { text: c.author_church }) : null,
        h('span', { text: fmt(c.created_at) + (c.updated_at ? ' · 고침' : '') }), c.hidden ? h('span', { class: 'tag', text: '가려짐' }) : null, acts),
      h('p', { class: 'bd', text: c.body }));
    return el;
  }

  function edit(c, el, m) {
    var ta = h('textarea', { maxlength: '1000' }); ta.value = c.body;
    el.replaceChild(h('div', null, ta, h('div', { class: 'row' },
      h('button', { class: 'go', type: 'button', text: '고친 글 올리기', onclick: function () {
        var b = ta.value.trim(); if (!b) return;
        A.api('PATCH', '/rest/v1/comments?id=eq.' + c.id, { body: b }, { Prefer: 'return=representation' })
          .then(function (r) { if (r && r[0]) Object.assign(c, r[0]); render(m); }, fail);
      } }),
      h('button', { class: 'gh', type: 'button', text: '그만두기', onclick: function () { render(m); } }))), el.lastChild);
    ta.focus();
  }

  function form(m) {
    var ta = h('textarea', { maxlength: '1000', placeholder: m.qid ? '이 질문에 우리 반에서 나온 말, 잘 통한 진행 팁' : '이 과를 가르친 경험, 보탤 자료, 고칠 점' , 'aria-label': '글 쓰기' });
    var cnt = h('span', { class: 'cnt', text: '0 / 1000' });
    var out = h('span', { class: 'err', role: 'status' });
    ta.addEventListener('input', function () { cnt.textContent = ta.value.length + ' / 1000'; });
    return h('form', { onsubmit: function (e) {
      e.preventDefault(); var b = ta.value.trim(); if (!b) return; out.textContent = '';
      A.api('POST', '/rest/v1/comments', { resource_path: RES, q_id: m.qid, body: b }, { Prefer: 'return=representation' })
        .then(function (r) { if (r && r[0]) all.push(r[0]); render(m); }, function (er) { out.textContent = A.msg(er); });
    } }, ta, h('div', { class: 'row' }, h('button', { class: 'go', type: 'submit', text: '올리기' }), cnt, out),
      h('p', { class: 'cnt', text: '이름과 교회가 함께 보입니다. 학생 실명과 개인 사정은 적지 말아 주세요.' }));
  }

  function fail(er) { alert(A.msg(er)); }

  function load() {
    if (!A.configured || !A.user()) { all = []; mounts.forEach(render); return; }
    A.api('GET', '/rest/v1/comments?select=id,q_id,user_id,author_name,author_church,body,created_at,updated_at,hidden&resource_path=eq.' + encodeURIComponent(RES) + '&order=created_at.asc&limit=1000')
      .then(function (rows) { all = rows || []; mounts.forEach(render); }, function (e) { if (e && e.message === 'stale') return; all = []; mounts.forEach(render); });
  }

  if (whole) { var b = h('div', { class: 'fwl-th' }); whole.appendChild(b); mounts.push({ qid: null, box: b, open: true }); }
  qBlocks.forEach(function (el) {
    var qid = el.getAttribute('data-q-id'); if (!/^[A-Za-z0-9_-]{1,40}$/.test(qid)) return;
    var b = h('div', { class: 'fwl-th fwl-q' }); el.appendChild(b); mounts.push({ qid: qid, box: b, open: false });
  });
  mounts.forEach(render);
  A.ready.then(load);
  A.onChange(load);
})();
