/* 삶이 있는 신앙 — seminar / lecture request form on /training/#apply. Sends to request_talk(); only the administrator can read it. */
(function () {
  'use strict';
  var A = window.FWLAuth, f = document.getElementById('talk'); if (!A || !f) return;
  var say = f.querySelector('.say'), btn = f.querySelector('button');
  var MSG = { talk_phone: '전화번호를 숫자로 적어 주세요. 예: 010-1234-5678', talk_email: '이메일 주소를 다시 확인해 주세요.', talk_long: '글이 너무 깁니다. 조금 줄여 주세요.',
    talk_busy: '지금은 신청이 많아 받지 못했습니다. 메일로 보내 주세요: faithwithlife@gmail.com', network: '연결이 원활하지 않습니다. 잠시 뒤에 다시 해 주세요.' };
  function tell(t, el) { say.textContent = t; say.className = 'say bad'; if (el) el.focus(); }
  f.addEventListener('submit', function (e) {
    e.preventDefault(); say.textContent = ''; say.className = 'say';
    var v = {}, need = [['name', '이름을 적어 주세요.'], ['church', '교회나 기관 이름을 적어 주세요.'], ['phone', '전화번호를 적어 주세요.'], ['topic', '원하는 내용을 골라 주세요.']];
    ['name', 'church', 'phone', 'email', 'topic', 'audience', 'wish_date', 'place', 'note'].forEach(function (k) { v[k] = f.elements[k].value.trim(); });
    for (var i = 0; i < need.length; i++) if (!v[need[i][0]]) return tell(need[i][1], f.elements[need[i][0]]);
    if (!/^[0-9+() -]{9,20}$/.test(v.phone)) return tell(MSG.talk_phone, f.elements.phone);
    if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return tell(MSG.talk_email, f.elements.email);
    if (!f.elements.consent.checked) return tell('개인정보 수집 · 이용에 동의해 주셔야 신청할 수 있습니다.', f.elements.consent);
    if (f.elements.site.value) return;   // only robots fill the hidden box
    v.consent = 'yes'; btn.disabled = true; btn.textContent = '보내는 중…';
    A.req('POST', '/rest/v1/rpc/request_talk', { p: v }).then(function () {
      var done = A.h('div', { class: 'talkok', tabindex: '-1' }, A.h('b', { text: '신청을 받았습니다.' }), A.h('p', { text: '적어 주신 전화나 메일로 연락드리겠습니다. 고맙습니다.' }));
      f.replaceWith(done); done.focus();
    }, function (er) {
      btn.disabled = false; btn.textContent = '신청하기';
      var s = String(er && er.message || ''), k = Object.keys(MSG).filter(function (x) { return s.indexOf(x) >= 0; })[0];
      tell(k ? MSG[k] : '보내지 못했습니다. 메일로 보내 주세요: faithwithlife@gmail.com');
    });
  });
})();
