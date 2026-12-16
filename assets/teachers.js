/* 교사 자료: 부서 → 연차 → 분기를 누르면 그 분기의 과만 보인다. 찾기 칸은 모든 과에서 찾는다.
 * 목록은 모두 HTML에 들어 있고(자바스크립트가 없어도 읽힘), 여기서는 보이고 감추기만 한다. */
(function () {
  'use strict';
  var root = document.getElementById('find'); if (!root) return;
  var sets = [].slice.call(document.querySelectorAll('.tset')), q = document.getElementById('q'), n = document.getElementById('q-n');
  var KEY = 'fwl_find', st = { d: 'child', y: '3', q: '1' };
  function ok(s) { return !!(s && document.getElementById('s-' + s.d + '-' + s.y + '-' + s.q)); }
  function parse(s) { var m = /^#?([a-z]+)-([1-3])-([1-4])$/.exec(s || ''); return m ? { d: m[1], y: m[2], q: m[3] } : null; }
  var first = parse(location.hash); if (!ok(first)) { try { first = parse(localStorage.getItem(KEY)); } catch (e) { first = null; } }
  if (ok(first)) st = first;
  function norm(s) { return (s || '').replace(/\s+/g, '').toLowerCase(); }
  function paint() {
    var v = norm(q.value), hits = 0;
    root.classList.toggle('searching', !!v);
    root.querySelectorAll('button[data-k]').forEach(function (b) {
      b.setAttribute('aria-pressed', !v && st[b.getAttribute('data-k')] === b.getAttribute('data-v') ? 'true' : 'false');
      if (b.getAttribute('data-k') === 'q') b.querySelector('small').textContent = b.getAttribute('data-y' + st.y);
    });
    sets.forEach(function (s) {
      var here = 0;
      s.querySelectorAll('li[data-t]').forEach(function (li) {
        var show = !v || norm(li.getAttribute('data-t')).indexOf(v) >= 0; li.hidden = !show; if (show) here++;
      });
      if (v) { s.hidden = !here; hits += here; } else s.hidden = s.id !== 's-' + st.d + '-' + st.y + '-' + st.q;
    });
    n.textContent = v ? (hits ? hits + '과를 찾았습니다.' : '찾는 과가 없습니다. 낱말을 줄여 보세요.') : '';
  }
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-k]'); if (!b) return;
    st[b.getAttribute('data-k')] = b.getAttribute('data-v'); q.value = '';
    var s = st.d + '-' + st.y + '-' + st.q;
    try { localStorage.setItem(KEY, s); } catch (err) {}
    history.replaceState(null, '', '#' + s); paint();
  });
  q.addEventListener('input', paint);
  window.addEventListener('hashchange', function () {
    if (location.hash === '#q') { q.focus(); return; }
    var h = parse(location.hash); if (ok(h)) { st = h; q.value = ''; paint(); }
  });
  paint();
  if (location.hash === '#q') q.focus();
})();
