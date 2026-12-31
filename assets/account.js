/* 삶이 있는 신앙 — /account/ : my info, new password (also the landing of e-mail links), logout, delete account. */
(function () {
  'use strict';
  var A = window.FWLAuth, box = document.getElementById('acct'); if (!A || !box) return;
  var h = A.h;
  function say(el, t, err) { el.textContent = t; el.className = err ? 'out err' : 'out'; }

  // every file in the member's own folder of the 「이 과 수업 나눔」 bucket (supabase/007_lesson_shares.sql)
  var SHARES = 'lesson-shares';
  function listShareFiles(uid) {
    var all = [];
    function page(off) {
      return A.api('POST', '/storage/v1/object/list/' + SHARES, { prefix: uid, limit: 1000, offset: off }).then(function (rows) {
        (rows || []).forEach(function (r) { if (r && r.name && r.id) all.push(uid + '/' + r.name); });   // folders have no id
        return rows && rows.length === 1000 ? page(off + 1000) : all;
      });
    }
    return page(0).catch(function (er) {
      var s = String((er && (er.message || er.error)) || '');
      if (/bucket not found/i.test(s)) return [];   // 007 not installed yet: nothing to delete
      throw er;
    });
  }
  // posts first: files of a pending or approved post are locked in Storage until the post is gone (007)
  function deleteSharePosts(uid) {
    return A.api('DELETE', '/rest/v1/lesson_shares?user_id=eq.' + uid).catch(function (er) {
      if (er && (er.code === 'PGRST205' || /Could not find the table/.test(er.message || ''))) return;   // 007 not installed yet: no posts
      throw er;
    });
  }
  function deleteShareFiles(uid) {
    return deleteSharePosts(uid).then(function () { return listShareFiles(uid); }).then(function (names) {
      var chunks = []; for (var i = 0; i < names.length; i += 100) chunks.push(names.slice(i, i + 100));
      return chunks.reduce(function (pr, c) { return pr.then(function () { return A.api('DELETE', '/storage/v1/object/' + SHARES, { prefixes: c }); }); }, Promise.resolve())
        .then(function () { return names.length ? listShareFiles(uid) : []; })
        .then(function (left) { if (left.length) throw { message: 'files_left' }; });
    });
  }

  function paint() {
    box.textContent = '';
    if (!A.configured) { box.appendChild(h('p', { class: 'wait', text: '회원 기능은 아직 준비 중입니다. 설정이 끝나면 이곳에서 가입과 로그인을 합니다.' })); return; }
    var u = A.user(), p = A.profile();
    if (!u) {
      box.appendChild(h('p', null, '로그인하지 않았습니다.'));
      box.appendChild(h('p', null, h('button', { class: 'btn', type: 'button', text: '로그인', onclick: function () { A.openModal(); } }),
        h('button', { class: 'btn ghost', type: 'button', text: '회원가입', onclick: function () { A.openModal('', 'signup'); } })));
      return;
    }
    var landing = A.landing();
    if (landing === 'signup') box.appendChild(h('p', { class: 'ok', text: '가입 확인이 끝났습니다. 환영합니다.' }));
    if (p && p.status === 'pending') box.appendChild(h('p', { class: 'flag', text: '회원 승인을 기다리는 중입니다. 승인되면 교사용 자료와 「꿈꾸는 교리문답」, 글쓰기를 쓸 수 있습니다.' }));
    if (p && p.status === 'suspended') box.appendChild(h('p', { class: 'flag', text: '이용이 멈춘 계정입니다. 문의 메일로 연락 주세요.' }));

    // new password first when the user came from the reset mail
    var pwSec = h('section', { class: 'sec', id: 'pw' }, h('h2', { text: landing === 'recovery' ? '새 비밀번호 정하기' : '비밀번호 바꾸기' }));
    var pw = h('input', { type: 'password', id: 'a-pw', autocomplete: 'new-password', minlength: '8' }), o1 = h('p', { class: 'out', role: 'status' });
    pwSec.appendChild(h('form', { onsubmit: function (e) {
      e.preventDefault(); if (pw.value.length < 8) { say(o1, '8자 이상으로 정해 주세요.', true); return; }
      A.api('PUT', '/auth/v1/user', { password: pw.value }).then(function () { pw.value = ''; say(o1, '바꿨습니다. 다음부터 새 비밀번호로 로그인하세요.'); }, function (er) { say(o1, A.msg(er), true); });
    } }, h('label', { for: 'a-pw', text: '새 비밀번호 (8자 이상)' }), pw, h('button', { class: 'btn', type: 'submit', text: '저장' }), o1));

    var info = h('section', { class: 'sec' }, h('h2', { text: '내 정보' }), h('p', { class: 'meta', text: '이메일 ' + (u.email || '') }));
    var nm = h('input', { type: 'text', id: 'a-nm', maxlength: '30' }), ch = h('input', { type: 'text', id: 'a-ch', maxlength: '60' }), dp = h('select', { id: 'a-dp' });
    ['유년부', '초등부', '중등부', '고등부', '학부모', '기타'].forEach(function (d) { dp.appendChild(h('option', { value: d, text: d })); });
    if (p) { nm.value = p.display_name; ch.value = p.church; dp.value = p.dept; }
    var o2 = h('p', { class: 'out', role: 'status' });
    info.appendChild(h('form', { onsubmit: function (e) {
      e.preventDefault();
      A.api('PATCH', '/rest/v1/profiles?select=id&id=eq.' + u.id, { display_name: nm.value.trim(), church: ch.value.trim(), dept: dp.value }, { Prefer: 'return=representation' })
        .then(function (r) { if (!Array.isArray(r) || r.length !== 1) throw { message: 'not_allowed' }; })
        .then(function () { say(o2, '저장했습니다. (이미 쓴 글의 이름은 바뀌지 않습니다)'); A.reloadProfile(); }, function (er) { say(o2, A.msg(er), true); });
    } }, h('label', { for: 'a-nm', text: '이름' }), nm, h('label', { for: 'a-ch', text: '교회' }), ch, h('label', { for: 'a-dp', text: '섬기는 부서 · 구분' }), dp,
      h('button', { class: 'btn', type: 'submit', text: '저장' }), o2));

    var out = h('section', { class: 'sec' }, h('h2', { text: '로그아웃' }),
      h('button', { class: 'btn ghost', type: 'button', text: '이 기기에서 로그아웃', onclick: function () { A.logout(); } }));

    var del = h('section', { class: 'sec' }, h('h2', { text: '회원 탈퇴' }),
      h('p', null, '탈퇴하면 계정, 회원 정보(이름·교회·부서·이메일), 내가 쓴 글(「이 과 수업 나눔」의 글과 사진 포함)과 신고 기록, 출석 기록이 바로 지워지며 되돌릴 수 없습니다.'));
    var cf = h('input', { type: 'text', id: 'a-del', autocomplete: 'off' }), o3 = h('p', { class: 'out', role: 'status' });
    del.appendChild(h('form', { onsubmit: function (e) {
      e.preventDefault(); if (cf.value.trim() !== '탈퇴') { say(o3, '확인 칸에 「탈퇴」 두 글자를 적어 주세요.', true); return; }
      say(o3, '지우는 중…');
      // 「이 과 수업 나눔」 photos first (Storage files are not removed by the database): stop if any is left
      deleteShareFiles(u.id).then(function () { return A.api('POST', '/rest/v1/rpc/delete_my_account', {}); }, function (er) {
        throw { message: (er && er.message === 'network' ? '연결이 원활하지 않아' : '수업 나눔 글과 사진을 다 지우지 못해') + ' 탈퇴를 멈췄습니다. 잠시 뒤에 다시 해 주세요. 계속되면 문의 메일로 알려 주세요.', keep: true };
      }).then(function (r) {
        if (r && r.ok) { A.save(null); box.textContent = ''; box.appendChild(h('p', { class: 'ok', text: '탈퇴했습니다. 그동안 함께해 주셔서 고맙습니다.' })); }
        else say(o3, A.msg(r), true);
      }, function (er) { say(o3, er && er.keep ? er.message : A.msg(er), true); });
    } }, h('label', { for: 'a-del', text: '확인을 위해 「탈퇴」라고 적어 주세요' }), cf, h('button', { class: 'btn danger', type: 'submit', text: '탈퇴하기' }), o3));

    if (landing === 'recovery') box.appendChild(pwSec);
    box.appendChild(info);
    if (landing !== 'recovery') box.appendChild(pwSec);
    box.appendChild(out); box.appendChild(del);
    if (landing === 'recovery') pw.focus();
  }
  A.ready.then(paint); A.onChange(paint);
})();
