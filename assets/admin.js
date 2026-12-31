/* 삶이 있는 신앙 — /admin/ (관리자만). Tabs: 회원 승인 (first) · 강의 신청 · 수업 나눔 (sharing.js) · 방문·조회 · 글 관리 · 꿈꾸답 출석 · 명단 내려받기 · 공지.
 * The page itself is public, but every call is checked on the server (RLS + is_admin()).
 * Hiding the menu is NOT the security; the database refuses non-admins. */
(function () {
  'use strict';
  var A = window.FWLAuth, box = document.getElementById('admin'); if (!A || !box) return;
  var h = A.h;
  function fmt(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate(); }
  function fail(er) { alert(A.msg(er)); }

  function csv(name, rows, cols) {
    var esc = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var text = '﻿' + [cols.map(function (c) { return c[1]; }).join(',')].concat(rows.map(function (r) { return cols.map(function (c) { return esc(r[c[0]]); }).join(','); })).join('\r\n');
    var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }

  var DEPT = { child: '유년부', elementary: '초등부', middle: '중등부', high: '고등부' };
  var NAMES = { '/': '처음 화면', '/teachers/': '교사 자료', '/about/': '교재 소개', '/training/': '교사 교육', '/resources/': '세계관 자료', '/faq/': '자주 묻는 질문', '/buy/': '교재 구입', '/contact/': '문의', '/privacy/': '개인정보처리방침', '/worldview-test/': '세계관 자가진단', '/view/': '교사용 자료 보기 화면', '/about/authors.html': '집필진' };
  function pageName(p) {
    var m = /^\/teachers\/(child|elementary|middle|high)\/(?:y(\d)\/q(\d)\/l(\d\d)\/)?$/.exec(p);
    return NAMES[p] || (m ? '교사 자료 · ' + DEPT[m[1]] + (m[2] ? ' ' + m[2] + '년차 ' + m[3] + '분기 ' + (+m[4]) + '과' : '') : p);
  }
  function fileName(f) {
    var m = /^(?:old\/)?y(\d)\/(\w+)\/q(\d)\/l(\d\d)\/teacher-(\w+)\.pdf$/.exec(f);
    return m ? DEPT[m[2]] + ' ' + m[1] + '년차 ' + m[3] + '분기 ' + (+m[4]) + '과' + (m[5] === 'aids' ? ' 활동 자료' : m[5] === 'sermon' ? ' 설교문' : '') : f;
  }

  var TABS = [
    ['members', '회원 승인', function (pane) {
      var list = h('div');
      function load() {
        Promise.all([A.api('POST', '/rest/v1/rpc/admin_members', {}), A.api('POST', '/rest/v1/rpc/admin_seen', {}).catch(function () { return []; }),
                     A.api('GET', '/rest/v1/profiles?select=id,can_publish&can_publish=is.true').catch(function () { return null; })]).then(function (two) {
          var rows = two[0], seen = {}, pub = {}; (two[1] || []).forEach(function (x) { seen[x.id] = x.last_seen_at; });
          (two[2] || []).forEach(function (x) { pub[x.id] = true; });
          list.textContent = '';
          list.appendChild(h('p', { class: 'meta', text: '회원 ' + rows.length + '명 · 승인 대기 ' + rows.filter(function (r) { return r.status === 'pending'; }).length + '명' }));
          var rank = { pending: 0, approved: 1, suspended: 2 };
          rows.sort(function (a, b) { return rank[a.status] - rank[b.status] || (a.created_at < b.created_at ? 1 : -1); });
          if (A.repaintAdmin) A.repaintAdmin();
          rows.forEach(function (m) {
            var st = { approved: '이용 중', pending: '승인 대기', suspended: '정지' }[m.status];
            var acts = h('span');
            if (m.status !== 'approved') acts.appendChild(h('button', { class: 'btn', type: 'button', text: '승인', onclick: function () { set(m.id, 'approved'); } }));
            if (m.status !== 'suspended' && m.role !== 'admin') acts.appendChild(h('button', { class: 'btn ghost', type: 'button', text: '정지', onclick: function () { if (confirm(m.display_name + ' 님 이용을 멈출까요?')) set(m.id, 'suspended'); } }));
            if (two[2] && m.role !== 'admin' && (m.status === 'approved' || pub[m.id])) acts.appendChild(h('button', { class: 'btn ghost', type: 'button', text: pub[m.id] ? '출판사 권한 거두기' : '출판사 권한 주기', onclick: function () {
              if (confirm(pub[m.id] ? m.display_name + ' 님의 출판사 글쓰기 권한을 거둘까요?' : m.display_name + ' 님이 「출판사」 쪽에 소식과 판매처를 바로 올릴 수 있게 할까요?')) A.api('POST', '/rest/v1/rpc/admin_set_publisher', { p_id: m.id, p_on: !pub[m.id] }).then(function (r) { if (!r || !r.ok) throw { message: (r && r.error) || 'not_allowed' }; }).then(load, fail); } }));
            list.appendChild(h('div', { class: 'arow' + (m.status === 'pending' ? ' wait1' : '') }, h('p', null, h('b', { text: m.display_name }), ' · ' + m.church + ' · ' + m.dept + (m.role === 'admin' ? ' · 관리자' : '') + (pub[m.id] ? ' · 출판사' : '')),
              h('p', { class: 'seen', text: '마지막으로 들어온 날 · ' + (fmt(seen[m.id] || m.last_sign_in_at || '') || '아직 없음') }),
              h('p', { class: 'meta', text: m.email + ' · 가입 ' + fmt(m.created_at) + ' · 글 ' + m.comment_count + ' · ' + st }), acts));
          });
        }, fail);
      }
      function set(id, s) { A.api('POST', '/rest/v1/rpc/admin_set_status', { p_id: id, p_status: s }).then(load, fail); }
      pane.appendChild(h('p', null, '「승인」을 누르면 그 회원이 바로 교사용 PDF를 보고 내려받고, 「꿈꾸는 교리문답」을 쓸 수 있습니다. 학부모 회원도 이곳에서 승인합니다.'));
      pane.appendChild(list); load();
    }],
    ['talks', '강의 신청', function (pane) {
      var list = h('div');
      function load() {
        A.api('GET', '/rest/v1/talk_requests?select=*&order=created_at.desc&limit=300').then(function (rows) {
          list.textContent = ''; if (A.repaintAdmin) A.repaintAdmin();
          var fresh = rows.filter(function (r) { return r.status === 'new'; }).length;
          list.appendChild(h('p', { class: 'meta', text: rows.length ? '신청 ' + rows.length + '건 · 새 신청 ' + fresh + '건' : '아직 들어온 신청이 없습니다.' }));
          rows.sort(function (x, y) { return (x.status === 'done') - (y.status === 'done') || (x.created_at < y.created_at ? 1 : -1); });
          rows.forEach(function (r) {
            var info = [['듣는 사람', r.audience], ['희망하는 때', r.wish_date], ['장소', r.place]].filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ': ' + x[1]; }).join(' · ');
            list.appendChild(h('div', { class: 'arow' + (r.status === 'new' ? ' wait1' : '') },
              h('p', null, h('b', { text: r.name }), ' · ' + r.church + ' · ' + r.topic),
              h('p', null, h('a', { href: 'tel:' + r.phone.replace(/[^0-9+]/g, ''), text: r.phone }), r.email ? ' · ' : '', r.email ? h('a', { href: 'mailto:' + r.email, text: r.email }) : null),
              info ? h('p', { text: info }) : null, r.note ? h('p', { class: 'bd', text: r.note }) : null,
              h('p', { class: 'meta', text: fmt(r.created_at) + ' 신청 · ' + (r.status === 'new' ? '새 신청' : '연락함') }),
              h('button', { class: 'btn' + (r.status === 'new' ? '' : ' ghost'), type: 'button', text: r.status === 'new' ? '연락했음' : '새 신청으로 되돌리기', onclick: function () { A.api('PATCH', '/rest/v1/talk_requests?id=eq.' + r.id, { status: r.status === 'new' ? 'done' : 'new' }).then(load, fail); } }),
              h('button', { class: 'btn ghost', type: 'button', text: '지우기', onclick: function () { if (confirm(r.name + ' 님의 신청을 지울까요? 되돌릴 수 없습니다.')) A.api('DELETE', '/rest/v1/talk_requests?id=eq.' + r.id).then(load, fail); } })));
          });
        }, fail);
      }
      pane.appendChild(h('p', null, '「교사 교육」 화면에서 들어온 세미나 · 강의 신청입니다. 연락을 마치면 「연락했음」을 누르고, 일이 끝나면 지워 주세요(보관은 길어도 1년).'));
      pane.appendChild(list); load();
    }],
    ['shares', '수업 나눔', function (pane) {
      if (window.FWLSharing) window.FWLSharing.adminPane(pane);
      else pane.appendChild(h('p', { class: 'wait', text: '수업 나눔 화면을 불러오지 못했습니다. 새로 고침해 주세요.' }));
    }],
    ['visits', '방문·조회', function (pane) {
      A.api('POST', '/rest/v1/rpc/admin_stats', {}).then(function (s) {
        function n(v) { return Number(v || 0).toLocaleString('ko-KR'); }
        function table(head, rows) {
          return h('div', { class: 'vt' }, h('table', null, h('thead', null, tr('th', head)), (function () { var b = h('tbody'); rows.forEach(function (r) { b.appendChild(tr('td', r)); }); return b; })()));
          function tr(tag, cells) { var t = h('tr'); cells.forEach(function (c) { t.appendChild(h(tag, { text: String(c) })); }); return t; }
        }
        if (!s.since) pane.appendChild(h('p', { text: '아직 쌓인 기록이 없습니다. 방문이 생기면 이곳에 숫자가 나타납니다.' }));
        else pane.appendChild(h('p', { class: 'meta', text: fmt(s.since + 'T00:00:00') + '부터 셌습니다. 관리자가 들어온 것은 세지 않습니다.' }));
        pane.appendChild(table(['', '방문', '본 페이지'], [['오늘', n(s.today.visits), n(s.today.views)], ['최근 7일', n(s.week.visits), n(s.week.views)], ['전체', n(s.total.visits), n(s.total.views)]]));
        pane.appendChild(h('p', { class: 'meta', text: '「방문」은 한 기기를 하루에 한 번만 셉니다. 사람 수와는 조금 다를 수 있습니다.' }));
        if (!s.since) return;
        pane.appendChild(h('h3', { text: '날짜별 방문 (최근 2주)' }));
        pane.appendChild(table(['날짜', '방문'], s.days.slice().reverse().map(function (d) { return [fmt(d.day + 'T00:00:00'), n(d.visits)]; })));
        pane.appendChild(h('h3', { text: '많이 본 페이지 (최근 30일)' }));
        pane.appendChild(s.pages.length ? table(['페이지', '조회'], s.pages.map(function (p) { return [pageName(p.path), n(p.views)]; })) : h('p', { text: '아직 없습니다.' }));
        pane.appendChild(h('h3', { text: '많이 연 교사용 자료 (전체 기간)' }));
        var by = {}, list = [];
        s.files.forEach(function (f) { var k = fileName(f.file); if (!by[k]) { by[k] = [k, 0, 0]; list.push(by[k]); } by[k][1] += +f.opened; by[k][2] += +f.saved; });
        list.sort(function (a, b) { return b[1] + b[2] - a[1] - a[2]; });
        pane.appendChild(list.length ? table(['자료', '보기', '내려받기'], list.slice(0, 30).map(function (r) { return [r[0], n(r[1]), n(r[2])]; })) : h('p', { text: '아직 없습니다.' }));
        pane.appendChild(h('p', { class: 'meta', text: '누가 무엇을 보았는지는 저장하지 않습니다.' }));
      }, fail);
    }],
    ['comments', '글 관리', function (pane) {
      var only = h('select', null, h('option', { value: 'all', text: '최근 글 전체' }), h('option', { value: 'rep', text: '신고된 글' }), h('option', { value: 'hid', text: '가려진 글' }));
      var list = h('div');
      function load() {
        var q = '/rest/v1/comments?select=id,resource_path,q_id,author_name,author_church,body,created_at,hidden,report_count&order=created_at.desc&limit=200';
        if (only.value === 'rep') q += '&report_count=gt.0'; if (only.value === 'hid') q += '&hidden=is.true';
        A.api('GET', q).then(function (rows) {
          list.textContent = '';
          if (!rows.length) list.appendChild(h('p', { class: 'wait', text: '해당하는 글이 없습니다.' }));
          rows.forEach(function (c) {
            var btn = h('button', { class: 'btn' + (c.hidden ? '' : ' ghost'), type: 'button', text: c.hidden ? '다시 보이기' : '숨기기', onclick: function () {
              A.api('PATCH', '/rest/v1/comments?id=eq.' + c.id, { hidden: !c.hidden }).then(load, fail);
            } });
            list.appendChild(h('div', { class: 'arow' + (c.hidden ? ' hid' : '') },
              h('p', { class: 'meta' }, h('b', { text: c.author_name }), ' ' + c.author_church + ' · ' + fmt(c.created_at) + (c.report_count ? ' · 신고 ' + c.report_count : '') + (c.hidden ? ' · 가려짐' : '')),
              h('p', { class: 'meta' }, h('a', { href: '..' + c.resource_path, text: c.resource_path }), c.q_id ? ' · 질문 ' + c.q_id : ''),
              h('p', { class: 'bd', text: c.body }), btn));
          });
        }, fail);
      }
      only.addEventListener('change', load);
      pane.appendChild(h('p', null, '숨긴 글은 지워지지 않습니다. 「다시 보이기」로 되돌릴 수 있습니다. 신고가 3건 모이면 자동으로 가려집니다.'));
      pane.appendChild(h('label', null, '보기 ', only)); pane.appendChild(list); load();
    }],
    ['kkd', '꿈꾸답 출석', function (pane) {
      var list = h('div');
      function load() {
        A.api('POST', '/rest/v1/rpc/admin_parent_progress', { p_program: 'kkumkkudap' }).then(function (rows) {
          list.textContent = '';
          var fin = rows.filter(function (r) { return r.finished; }).length;
          list.appendChild(h('p', { class: 'meta', text: rows.length ? '출석한 회원 · 학부모 회원 ' + rows.length + '명 · 20일 완주 ' + fin + '명' : '아직 출석한 회원이 없습니다.' }));
          rows.forEach(function (r) {
            list.appendChild(h('div', { class: 'arow' },
              h('p', null, h('b', { text: r.display_name }), ' · ' + r.church + ' · ' + r.dept + (r.status !== 'approved' ? ' · ' + ({ pending: '승인 대기', suspended: '정지' }[r.status] || r.status) : '')),
              h('p', { class: 'meta', text: '출석 ' + r.checked + ' / 20 · 마지막 체크 ' + (r.last_date ? r.last_date.replace(/-/g, '.') : '없음') + ' · 완주 ' + (r.finished ? '예' : '아니오') }),
              r.checked ? h('button', { class: 'btn ghost', type: 'button', text: '출석 처음부터', onclick: function () {
                if (!confirm(r.display_name + ' 님의 꿈꾸답 출석 ' + r.checked + '일을 모두 지우고 처음부터 시작하게 할까요? 되돌릴 수 없습니다.')) return;
                A.api('POST', '/rest/v1/rpc/admin_reset_parent_progress', { p_id: r.id, p_program: 'kkumkkudap' })
                  .then(function (x) { if (!x || !x.ok) throw { message: (x && x.error) || 'not_allowed' }; }).then(load, fail);
              } }) : null));
          });
        }, fail);
      }
      pane.appendChild(h('p', null, '꿈꾸는 교리문답 20일 「오늘 읽었어요 ✓」 기록입니다. 회원은 하루에 한 날씩 차례로 체크하고, 스스로 되돌릴 수 없습니다.'));
      pane.appendChild(list); load();
    }],
    ['csv', '명단 내려받기', function (pane) {
      pane.appendChild(h('p', null, '엑셀에서 바로 열리는 CSV 파일입니다(한글 깨짐 방지 처리). 회원 명단에는 개인정보가 있으니 보관에 주의해 주세요.'));
      pane.appendChild(h('button', { class: 'btn', type: 'button', text: '회원 명단 CSV', onclick: function () {
        A.api('POST', '/rest/v1/rpc/admin_members', {}).then(function (rows) {
          csv('회원명단.csv', rows, [['display_name', '이름'], ['church', '교회'], ['dept', '부서'], ['email', '이메일'], ['status', '상태'], ['role', '역할'], ['created_at', '가입일'], ['comment_count', '글 수']]);
        }, fail);
      } }));
      pane.appendChild(h('button', { class: 'btn ghost', type: 'button', text: '글 전체 CSV', onclick: function () {
        A.api('GET', '/rest/v1/comments?select=created_at,author_name,author_church,resource_path,q_id,body,hidden,report_count&order=created_at.asc&limit=10000').then(function (rows) {
          csv('글전체.csv', rows, [['created_at', '쓴 때'], ['author_name', '이름'], ['author_church', '교회'], ['resource_path', '자료'], ['q_id', '질문'], ['body', '글'], ['hidden', '가려짐'], ['report_count', '신고']]);
        }, fail);
      } }));
    }],
    ['notices', '공지', function (pane) {
      var t = h('input', { type: 'text', maxlength: '80', id: 'n-t' }), b = h('textarea', { maxlength: '2000', id: 'n-b' }), pin = h('input', { type: 'checkbox', id: 'n-p' });
      var list = h('div');
      function load() {
        A.api('GET', '/rest/v1/notices?select=*&order=created_at.desc').then(function (rows) {
          list.textContent = '';
          rows.forEach(function (n) {
            list.appendChild(h('div', { class: 'arow' }, h('p', null, h('b', { text: n.title }), ' · ' + fmt(n.created_at) + (n.pinned ? ' · 고정' : '') + (n.published ? ' · 게시 중' : ' · 내림')),
              h('p', { class: 'bd', text: n.body }),
              h('button', { class: 'btn ghost', type: 'button', text: n.published ? '내리기' : '다시 게시', onclick: function () { A.api('PATCH', '/rest/v1/notices?id=eq.' + n.id, { published: !n.published }).then(load, fail); } }),
              h('button', { class: 'btn ghost', type: 'button', text: '지우기', onclick: function () { if (confirm('지울까요?')) A.api('DELETE', '/rest/v1/notices?id=eq.' + n.id).then(load, fail); } })));
          });
        }, fail);
      }
      pane.appendChild(h('form', { onsubmit: function (e) {
        e.preventDefault(); if (!t.value.trim()) return;
        A.api('POST', '/rest/v1/notices', { title: t.value.trim(), body: b.value.trim(), pinned: pin.checked, published: true }).then(function () { t.value = ''; b.value = ''; pin.checked = false; load(); }, fail);
      } }, h('label', { for: 'n-t', text: '제목' }), t, h('label', { for: 'n-b', text: '내용' }), b,
        h('label', { class: 'ck', for: 'n-p' }, pin, ' 맨 위에 고정'), h('button', { class: 'btn', type: 'submit', text: '공지 올리기' })));
      pane.appendChild(h('p', { class: 'meta', text: '올린 공지는 처음 화면 「알림」 칸에 바로 보입니다(사이트를 다시 만들 필요 없음).' }));
      pane.appendChild(list); load();
    }]
  ];

  function paint() {
    box.textContent = '';
    if (!A.configured) { box.appendChild(h('p', { class: 'wait', text: '회원 기능 설정 전입니다. 설정이 끝나면 관리자 계정으로 이곳을 씁니다.' })); return; }
    var p = A.profile();
    if (!A.user()) { box.appendChild(h('button', { class: 'btn', type: 'button', text: '관리자 로그인', onclick: function () { A.openModal(); } })); return; }
    if (!p || p.role !== 'admin') { box.appendChild(h('p', { class: 'flag', text: '관리자만 쓸 수 있는 화면입니다.' })); return; }
    var bar = h('div', { class: 'subnav', role: 'tablist' }), pane = h('div', { class: 'apane' });
    TABS.forEach(function (t, i) {
      var b = h('button', { class: 'tabbtn', type: 'button', role: 'tab', text: t[1], onclick: function () { open(i); } });
      bar.appendChild(b);
    });
    function open(i) {
      Array.prototype.forEach.call(bar.children, function (b, j) { b.setAttribute('aria-selected', i === j ? 'true' : 'false'); });
      pane.textContent = ''; TABS[i][2](pane);
    }
    A.api('GET', '/rest/v1/lesson_shares?select=id&status=eq.pending').then(function (rows) {   // 「수업 나눔 N」 while posts wait
      if (rows.length && bar.children[2]) bar.children[2].textContent = '수업 나눔 ' + rows.length;
    }, function () {});
    box.appendChild(bar); box.appendChild(pane); open(location.hash === '#talks' ? 1 : location.hash === '#shares' ? 2 : 0);
  }
  A.ready.then(paint); A.onChange(paint);
})();
