/* 삶이 있는 신앙 — /publisher/ news and store list from publisher_posts (anyone can read).
 * A member the administrator marked 「출판사」 (or an administrator) sees a writing box and edit/delete buttons.
 * Hiding the box is NOT the security: the database refuses everyone else (RLS + is_publisher()).
 * If the database cannot be read, the lists built into the page stay as they are. */
(function () {
  'use strict';
  var A = window.FWLAuth, news = document.getElementById('pubnews'), stores = document.getElementById('pubstores'), edit = document.getElementById('pubedit');
  if (!A || !news || !stores || !edit) return;
  var h = A.h, rows = [], loaded = false, canWrite = false, editing = null;
  var Q = '/rest/v1/publisher_posts?select=id,kind,body,url,created_at&order=created_at.desc&limit=200';
  function day(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.'; }
  function safeUrl(u) { return typeof u === 'string' && u.length <= 500 && /^(https:\/\/[^\s<>"\\]+|\/([A-Za-z0-9_.#-][A-Za-z0-9/_.#-]*)?)$/.test(u); }
  function link(r, kids) { return safeUrl(r.url) ? h('a', { href: r.url }, kids) : kids; }
  var ONE = { Prefer: 'return=representation' };
  function one(res) { if (!Array.isArray(res) || res.length !== 1) throw { message: '글이 없거나 쓸 권한이 없습니다.' }; return res; }

  function paint() {
    if (!loaded) return;   // keep the lists built into the page
    news.textContent = ''; stores.textContent = '';
    rows.forEach(function (r) {
      var tools = canWrite ? h('span', { class: 'ptools' },
        h('button', { class: 'btn ghost', type: 'button', text: '고치기', onclick: function () { start(r); } }),
        h('button', { class: 'btn ghost', type: 'button', text: '지우기', onclick: function () { drop(r); } })) : null;
      if (r.kind === 'news') news.appendChild(h('li', null, h('time', { datetime: r.created_at, text: day(r.created_at) }), ' ', link(r, h('span', { text: r.body })), tools));
      else stores.appendChild(h('li', null, link(r, h('b', { text: r.body })), tools));
    });
    if (!news.firstChild) news.appendChild(h('li', { text: '아직 소식이 없습니다.' }));
    if (!stores.firstChild) stores.appendChild(h('li', { text: '「교재 구입」 쪽을 보아 주십시오.' }));
  }
  function load() {
    var g = A.gen ? A.gen() : 0;
    return A.req('GET', Q).then(function (r) {
      if (g !== (A.gen ? A.gen() : 0)) throw { message: 'stale' };   // the person changed while loading: keep what the newer load shows
      rows = r || []; loaded = true; paint();
    });
  }

  // ---- writing box (only for the publisher)
  var kind = h('select', { name: 'kind' }, h('option', { value: 'news', text: '보급 · 판매 소식' }), h('option', { value: 'store', text: '판매처' }));
  var body = h('textarea', { name: 'body', maxlength: '600' });
  var url = h('input', { type: 'text', name: 'url', placeholder: 'https://' });
  var say = h('p', { class: 'say' });
  var go = h('button', { class: 'btn', type: 'submit', text: '올리기' });
  var stop = h('button', { class: 'btn ghost', type: 'button', text: '그만 고치기', hidden: true, onclick: function () { reset(); } });
  var form = h('form', { id: 'pubform' },
    h('label', null, '어디에 올릴까요', kind),
    h('label', null, '내용', body),
    h('label', null, '링크 (판매처 주소 등, 없으면 비워 두십시오)', url),
    go, stop, say);
  function reset() { editing = null; form.reset(); go.textContent = '올리기'; stop.hidden = true; }
  function start(r) { editing = r; kind.value = r.kind; body.value = r.body; url.value = r.url; go.textContent = '고친 내용 올리기'; stop.hidden = false; form.scrollIntoView({ behavior: 'smooth' }); body.focus(); }
  // auth generation: write continuations of an earlier signed-in person do nothing
  function G() { return A.gen ? A.gen() : 0; }
  function same(g) { return function (x) { if (g !== G()) throw { message: 'stale' }; return x; }; }
  function stale(e, g) { return g !== G() || (e && e.message === 'stale'); }
  function drop(r) {
    if (!confirm('이 글을 지울까요? 되돌릴 수 없습니다.\n\n' + r.body)) return;
    var g = G();
    A.api('DELETE', '/rest/v1/publisher_posts?select=id&id=eq.' + r.id, undefined, ONE).then(one).then(same(g)).then(load).then(same(g))
      .then(function () { say.textContent = '지웠습니다.'; }, function (e) { if (!stale(e, g)) say.textContent = A.msg(e); });
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = { kind: kind.value, body: body.value.trim(), url: url.value.trim() };
    if (!v.body) { body.focus(); return; }
    if (v.url && !safeUrl(v.url)) { say.textContent = '링크는 https:// 로 시작하는 주소만 올릴 수 있습니다.'; url.focus(); return; }
    go.disabled = true; say.textContent = '올리는 중입니다…';
    var g = G();
    (editing ? A.api('PATCH', '/rest/v1/publisher_posts?select=id&id=eq.' + editing.id, v, ONE) : A.api('POST', '/rest/v1/publisher_posts?select=id', v, ONE))
      .then(one).then(same(g)).then(load).then(same(g))
      .then(function () { reset(); say.textContent = '올렸습니다. 이 쪽에 바로 보입니다.'; }, function (er) { if (!stale(er, g)) say.textContent = A.msg(er); })
      .then(function () { if (g === G()) go.disabled = false; });
  });

  var seenGen = G();
  function check() {
    if (seenGen !== G()) {   // another person (or nobody) now: clear the draft, the editing target and the message
      seenGen = G(); reset(); say.textContent = ''; go.disabled = false; canWrite = false; edit.hidden = true; paint();
      load().catch(function () {});   // a load started for the earlier person was dropped: read the list again
    }
    if (!A.user()) { canWrite = false; edit.hidden = true; paint(); return; }
    var g = G();
    A.api('POST', '/rest/v1/rpc/is_publisher', {}).then(function (ok) {
      if (g !== G()) return;
      canWrite = ok === true; edit.hidden = !canWrite;
      if (canWrite && !form.parentNode) edit.appendChild(form);
      paint();
    }, function (e) { if (e && e.message === 'stale') return; canWrite = false; edit.hidden = true; paint(); });
  }
  load().then(function () { return A.ready; }, function () { return A.ready; }).then(check);
  A.onChange(check);
})();
