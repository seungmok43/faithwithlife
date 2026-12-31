/* 삶이 있는 신앙 — login / signup / session, members-only PDF links, notices.
 * Talks to Supabase with plain fetch (no library, no CDN). Needs assets/config.js first.
 * Session lives in localStorage 'fwl_session'. User text is always set with textContent.
 * Exposes window.FWLAuth = { ready, user, profile, api, openModal, onChange, logout, configured }.
 */
(function () {
  'use strict';
  var CFG = window.FWL_CONFIG || {};
  var ON = !!(CFG.url && CFG.anonKey);
  var BASE = (CFG.url || '').replace(/\/$/, '');
  var KEY = 'fwl_session';
  var ROOT = ((document.currentScript && document.currentScript.src) || '').replace(/assets\/auth\.js.*$/, '');
  var listeners = [];
  var state = { session: null, profile: null };

  // ---------- tiny DOM helper (text only, never innerHTML with data)
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i]; if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }

  var MSG = {
    'Invalid login credentials': '이메일 또는 비밀번호가 맞지 않습니다.',
    'Email not confirmed': '메일함의 가입 확인 메일에서 「가입 확인」을 먼저 눌러 주세요.',
    'User already registered': '이미 가입된 이메일입니다. 로그인하시거나 비밀번호 찾기를 써 주세요.',
    'Password should be at least': '비밀번호는 8자 이상으로 정해 주세요.',
    'consent_required': '개인정보 수집·이용에 동의해 주셔야 가입할 수 있습니다.',
    'rate_limited': '짧은 시간에 글이 많이 올라왔습니다. 잠시 뒤에 다시 써 주세요.',
    'not_member': '회원 승인 뒤에 쓸 수 있습니다. 승인을 기다려 주세요.',
    'not_allowed': '이 글은 고칠 수 없습니다.',
    'dept_locked': '「학부모」에서 다른 부서로 바꾸시려면 문의 메일로 알려 주세요. 관리자가 확인한 뒤 바꿔 드립니다.',
    'email rate limit exceeded': '메일을 너무 자주 보냈습니다. 한 시간쯤 뒤에 다시 해 주세요.',
    'stale': '로그인 상태가 바뀌었습니다. 다시 해 주세요.',
    'network': '연결이 원활하지 않습니다. 잠시 뒤에 다시 해 주세요.'
  };
  function msg(e) {
    var s = (e && (e.msg || e.message || e.error_description || e.error)) || String(e || '');
    for (var k in MSG) if (s.indexOf(k) >= 0) return MSG[k];
    return '처리하지 못했습니다. (' + s.slice(0, 80) + ')';
  }

  // ---------- HTTP
  function req(method, path, body, token, extra) {
    var hd = { apikey: CFG.anonKey };
    // new sb_publishable_ keys go on apikey only; Bearer carries the member's token (or a legacy JWT anon key)
    var bearer = token || (/^eyJ/.test(CFG.anonKey) ? CFG.anonKey : '');
    if (bearer) hd.Authorization = 'Bearer ' + bearer;
    if (body !== undefined) hd['Content-Type'] = 'application/json';
    if (extra) for (var k in extra) hd[k] = extra[k];
    return fetch(BASE + path, { method: method, headers: hd, body: body === undefined ? undefined : JSON.stringify(body) })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = { message: t }; }
          if (!r.ok) throw (j || { message: 'http ' + r.status });
          return j;
        });
      }, function () { throw { message: 'network' }; });
  }

  // auth generation: goes up whenever the signed-in person changes (login, logout, another account).
  // Every authed response from an older generation is dropped, so nothing of the last person is shown or saved.
  var gen = 0, refreshing = null;
  function uidOf(x) { return (x && x.user && x.user.id) || ''; }
  function save(s) {
    var before = state.session ? (uidOf(state.session) || '?') : '';
    var after = s && s.access_token ? (uidOf(s) || '?') : '';
    if (before !== after) { gen++; state.profile = null; refreshing = null; }
    if (s && s.access_token) {
      s.expires_at = s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600);
      localStorage.setItem(KEY, JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, user: s.user }));
      state.session = JSON.parse(localStorage.getItem(KEY));
    } else { localStorage.removeItem(KEY); state.session = null; state.profile = null; }
  }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }

  // valid access token (refreshes when it is about to expire)
  function token() {
    var s = state.session; if (!s) return Promise.resolve(null);
    if (s.expires_at - 60 > Date.now() / 1000) return Promise.resolve(s.access_token);
    if (refreshing) return refreshing;   // one refresh at a time; every caller waits for the same one
    var g = gen, rt = s.refresh_token;
    var mine = refreshing = req('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: rt })
      .then(function (n) { if (refreshing === mine) refreshing = null; if (g !== gen) return null; save(n); return n.access_token; },
            function () {
              if (refreshing === mine) refreshing = null;
              // log out only if this failed refresh still belongs to the current session (not replaced in the meantime)
              if (g !== gen || !state.session || state.session.refresh_token !== rt) return state.session && g === gen ? state.session.access_token : null;
              save(null); emit(); return null;
            });
    return mine;
  }
  // authed REST call; a response that arrives after the person changed is thrown away ('stale')
  function api(method, path, body, extra) {
    var g = gen;
    return token().then(function (t) {
      if (g !== gen) throw { message: 'stale' };
      if (!t) throw { message: 'login_required' };
      return req(method, path, body, t, extra).then(function (r) { if (g !== gen) throw { message: 'stale' }; return r; },
        function (e) { if (g !== gen) throw { message: 'stale' }; throw e; });
    });
  }
  function loadProfile() {
    if (!state.session) return Promise.resolve(null);
    var g = gen;
    return api('GET', '/rest/v1/profiles?select=id,display_name,church,dept,role,status&id=eq.' + state.session.user.id)
      .then(function (rows) { if (g !== gen) return state.profile; state.profile = rows && rows[0] || null; return state.profile; }, function () { return g === gen ? null : state.profile; });
  }
  function emit() { listeners.forEach(function (f) { try { f(state); } catch (e) {} }); paintHeader(); }

  // ---------- e-mail link landings: #access_token=…&type=signup|recovery|magiclink
  function fromHash() {
    if (!/access_token=/.test(location.hash)) return null;
    var p = {}; location.hash.slice(1).split('&').forEach(function (kv) { var a = kv.split('='); p[a[0]] = decodeURIComponent(a[1] || ''); });
    history.replaceState(null, '', location.pathname + location.search);
    return p;
  }

  // ---------- header button (every page has <a class="loginbtn" href=".../account/">)
  function paintHeader() {
    var nm = state.profile ? state.profile.display_name : '';
    document.querySelectorAll('.loginbtn').forEach(function (a) {
      a.textContent = state.session ? (nm ? nm + ' 님' : '내 정보') : '로그인';
      if (!state.session) a.onclick = function (e) { if (!ON) return; e.preventDefault(); openModal(); };
      else a.onclick = null;
    });
    paintAdmin();
  }
  // administrators get a 「회원 승인」 button with the number of people waiting, on every page
  function paintAdmin() {
    var isAdmin = !!(state.session && state.profile && state.profile.role === 'admin' && state.profile.status === 'approved');
    document.querySelectorAll('.adminbtn').forEach(function (b) { if (!isAdmin) b.remove(); });
    if (!isAdmin) return;
    document.querySelectorAll('.loginbtn').forEach(function (a) {
      if (!a.previousElementSibling || !a.previousElementSibling.classList.contains('adminbtn'))
        a.parentNode.insertBefore(h('a', { class: 'adminbtn', href: ROOT + 'admin/', text: '회원 승인' }), a);
    });
    api('GET', '/rest/v1/profiles?select=id&status=eq.pending').then(function (rows) {
      document.querySelectorAll('.adminbtn:not(.talkbtn):not(.sharebtn)').forEach(function (b) { b.textContent = '회원 승인' + (rows.length ? ' ' + rows.length : ''); b.classList.toggle('has', rows.length > 0); });
    }, function () {});
    // 「강의 신청 N」 appears only while new requests wait
    api('GET', '/rest/v1/talk_requests?select=id&status=eq.new').then(function (rows) {
      document.querySelectorAll('.talkbtn').forEach(function (b) { b.remove(); });
      if (rows.length) document.querySelectorAll('.adminbtn').forEach(function (b) { b.parentNode.insertBefore(h('a', { class: 'adminbtn talkbtn has', href: ROOT + 'admin/?t#talks', text: '강의 신청 ' + rows.length }), b); });
    }, function () {});
    // 「수업 나눔 N」 appears only while posts wait for review (supabase/007_lesson_shares.sql)
    api('GET', '/rest/v1/lesson_shares?select=id&status=eq.pending').then(function (rows) {
      document.querySelectorAll('.sharebtn').forEach(function (b) { b.remove(); });
      // phones: no room in the header row (it would overflow); the 「수업 나눔 N」 tab of /admin/ carries the count there
      if (rows.length && !(window.matchMedia && matchMedia('(max-width: 600px)').matches)) document.querySelectorAll('.loginbtn').forEach(function (a) { a.parentNode.insertBefore(h('a', { class: 'adminbtn sharebtn has', href: ROOT + 'admin/#shares', text: '수업 나눔 ' + rows.length }), a.previousElementSibling || a); });
    }, function () {});
  }

  // ---------- modal
  var css = '.fwl-ov{position:fixed;inset:0;background:rgba(28,43,24,.55);z-index:50;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px}' +
    '.fwl-md{background:#FFFDF6;color:#1C2B18;border:3px solid #1C2B18;border-radius:2px;width:100%;max-width:440px;margin-top:4vh;padding:18px 18px 20px;font:17px/1.6 "Apple SD Gothic Neo","Noto Sans KR",sans-serif;word-break:keep-all}' +
    '.fwl-md h2{font-size:21px;margin:0 0 6px}.fwl-md p{margin:6px 0}.fwl-md .why{background:#EFEBDD;padding:8px 10px}' +
    '.fwl-tabs{display:flex;gap:6px;margin:8px 0 12px}.fwl-tabs button{flex:1;font:inherit;font-weight:800;font-size:16px;padding:9px 4px;border:2px solid #1C2B18;background:#fff;color:#1C2B18;border-radius:2px}' +
    '.fwl-tabs button[aria-selected=true]{background:#1C2B18;color:#fff}' +
    '.fwl-md label{display:block;font-weight:700;margin:10px 0 4px}.fwl-md input[type=email],.fwl-md input[type=password],.fwl-md input[type=text],.fwl-md select{width:100%;box-sizing:border-box;font:inherit;font-size:18px;padding:10px;border:2px solid #1C2B18;border-radius:2px;background:#fff;color:#1C2B18}' +
    '.fwl-md .ck{display:flex;gap:8px;align-items:flex-start;font-weight:400;font-size:15.5px}.fwl-md .ck input{width:22px;height:22px;margin-top:2px;flex:none}' +
    '.fwl-md .go{display:block;width:100%;margin-top:14px;font:inherit;font-weight:800;font-size:19px;padding:12px;background:#1C2B18;color:#fff;border:2px solid #1C2B18;border-radius:2px;cursor:pointer}' +
    '.fwl-md .x{float:right;font:inherit;font-size:15px;font-weight:700;background:#fff;border:2px solid #1C2B18;border-radius:2px;padding:4px 10px;cursor:pointer;color:#1C2B18}' +
    '.fwl-md .out{margin-top:10px;font-weight:700;min-height:1.4em}.fwl-md .out.err{color:#96270B}.fwl-md .small{font-size:14.5px;color:#3d4a39}' +
    '.fwl-md a{color:#1C2B18}';
  function injectCss() { if (document.getElementById('fwl-auth-css')) return; var s = h('style', { id: 'fwl-auth-css' }); s.textContent = css; document.head.appendChild(s); }


  // auth attempt id: a login/signup answer is used only while its attempt is still the current one
  // (a new attempt, switching tabs, closing the modal and logging out all end the old attempt)
  var attempt = 0;
  function openModal(why, tab) {
    if (!ON) { alert('회원 기능은 아직 준비 중입니다.'); return; }
    injectCss(); attempt++;
    var old = document.querySelector('.fwl-ov'); if (old) old.remove();
    var out = h('p', { class: 'out', role: 'status', 'aria-live': 'polite' });
    function say(t, err) { out.textContent = t; out.className = 'out' + (err ? ' err' : ''); }
    var body = h('div');
    var tabs = {};
    function show(name) {
      attempt++;
      for (var k in tabs) tabs[k].setAttribute('aria-selected', k === name ? 'true' : 'false');
      body.textContent = ''; say('');
      body.appendChild(forms[name]());
      var f = body.querySelector('input'); if (f) f.focus();
    }
    var forms = {
      login: function () {
        var em = h('input', { type: 'email', id: 'fwl-em', autocomplete: 'email', required: true });
        var pw = h('input', { type: 'password', id: 'fwl-pw', autocomplete: 'current-password', required: true });
        return h('form', { onsubmit: function (e) {
          e.preventDefault(); say('확인하는 중…');
          var a = ++attempt, cur = function () { return a === attempt; };
          req('POST', '/auth/v1/token?grant_type=password', { email: em.value.trim(), password: pw.value })
            // save and announce in one step (never saved-but-silent); the profile follows and is announced again
            .then(function (s) { if (!cur()) return false; save(s); emit(); var g = gen; return loadProfile().then(function () { if (g !== gen) return false; emit(); return true; }); })
            .then(function (mine) {
              if (!mine || !cur()) return;
              close();
              if (state.profile && state.profile.role === 'admin' && !/\/(view|admin)\//.test(location.pathname)) location.href = ROOT + 'admin/';   // administrators land on the approval screen
            }, function (er) { if (cur()) say(msg(er), true); });
        } }, h('label', { for: 'fwl-em', text: '이메일' }), em, h('label', { for: 'fwl-pw', text: '비밀번호' }), pw,
          h('button', { class: 'go', type: 'submit', text: '로그인' }),
          h('p', { class: 'small' }, '비밀번호가 생각나지 않으면 위의 「비밀번호 찾기」를 누르세요.'));
      },
      signup: function () {
        var nm = h('input', { type: 'text', id: 'fwl-nm', autocomplete: 'name', maxlength: '30', required: true });
        var ch = h('input', { type: 'text', id: 'fwl-ch', maxlength: '60', required: true });
        var dp = h('select', { id: 'fwl-dp' }); ['유년부', '초등부', '중등부', '고등부', '학부모', '기타'].forEach(function (d) { dp.appendChild(h('option', { value: d, text: d })); });
        var em = h('input', { type: 'email', id: 'fwl-em2', autocomplete: 'email', required: true });
        var pw = h('input', { type: 'password', id: 'fwl-pw2', autocomplete: 'new-password', minlength: '8', required: true });
        var ok = h('input', { type: 'checkbox', id: 'fwl-ok', required: true });
        return h('form', { onsubmit: function (e) {
          e.preventDefault();
          if (!ok.checked) { say(MSG.consent_required, true); return; }
          if (pw.value.length < 8) { say('비밀번호는 8자 이상으로 정해 주세요.', true); return; }
          say('가입하는 중…');
          var a = ++attempt, cur = function () { return a === attempt; };
          req('POST', '/auth/v1/signup?redirect_to=' + encodeURIComponent(CFG.siteUrl + '/account/'),
            { email: em.value.trim(), password: pw.value, data: { display_name: nm.value.trim(), church: ch.value.trim(), dept: dp.value, consent: 'yes' } })
            .then(function (r) {
              if (!cur()) return;
              if (r && r.access_token) {
                save(r); emit();   // saved and announced together
                var g = gen;
                return loadProfile().then(function () {
                  if (g !== gen) return;   // another person by now: their own flow announces them
                  emit();
                  if (!cur()) return;
                  body.textContent = ''; say('');
                  var wait = !state.profile || state.profile.status !== 'approved';
                  body.appendChild(h('div', null, h('p', { class: 'why' }, '가입 신청이 되었습니다.'),
                    h('p', null, wait ? '관리자가 승인하면 교사용 자료와 「꿈꾸는 교리문답」을 쓰실 수 있습니다. 승인된 뒤 이 이메일과 비밀번호로 로그인해 주세요.' : '이제 교사용 자료와 「꿈꾸는 교리문답」을 쓰실 수 있습니다.'),
                    h('button', { class: 'go', type: 'button', text: '확인', onclick: function () { close(); } })));
                });
              }
              body.textContent = '';
              body.appendChild(h('div', null, h('p', { class: 'why' }, em.value.trim() + ' 으로 확인 메일을 보냈습니다.'),
                h('p', null, '메일함에서 「삶이 있는 신앙 가입 확인」 메일을 열고 버튼을 누르시면 가입이 끝납니다. 몇 분이 지나도 없으면 스팸함을 보세요.')));
              say('');
            }, function (er) { if (cur()) say(msg(er), true); });
        } },
          h('label', { for: 'fwl-nm', text: '이름' }), nm,
          h('label', { for: 'fwl-ch', text: '교회' }), ch,
          h('label', { for: 'fwl-dp', text: '섬기는 부서 · 구분' }), dp,
          h('label', { for: 'fwl-em2', text: '이메일' }), em,
          h('label', { for: 'fwl-pw2', text: '비밀번호 (8자 이상)' }), pw,
          h('label', { class: 'ck', for: 'fwl-ok' }, ok, h('span', null, '(필수) 만 14세 이상이며, 이름·교회·부서(구분)·이메일을 회원 관리와 자료 제공에 쓰고 미국 회사 Supabase의 서버(서울)에 보관하는 데 동의합니다. ',
            h('a', { href: ROOT + 'privacy/', target: '_blank', text: '개인정보처리방침 보기' }))),
          h('button', { class: 'go', type: 'submit', text: '가입하기' }));
      },
      reset: function () {
        if (!CFG.mailReady) return h('div', null, h('p', null, '비밀번호를 잊으셨으면 문의 페이지의 이메일로 알려 주세요. 다시 정하실 수 있게 도와 드리겠습니다.'),
          h('p', null, h('a', { href: ROOT + 'contact/', text: '문의 페이지로 가기' })));
        var em = h('input', { type: 'email', id: 'fwl-em3', autocomplete: 'email', required: true });
        return h('form', { onsubmit: function (e) {
          e.preventDefault(); say('보내는 중…');
          req('POST', '/auth/v1/recover?redirect_to=' + encodeURIComponent(CFG.siteUrl + '/account/'), { email: em.value.trim() })
            .then(function () { say('메일을 보냈습니다. 메일 속 버튼을 누르면 새 비밀번호를 정하는 화면이 열립니다.'); }, function (er) { say(msg(er), true); });
        } }, h('p', null, '가입한 이메일을 적으면, 새 비밀번호를 정하는 링크를 보내 드립니다.'),
          h('label', { for: 'fwl-em3', text: '이메일' }), em, h('button', { class: 'go', type: 'submit', text: '메일 보내기' }));
      }
    };
    var tabbar = h('div', { class: 'fwl-tabs', role: 'tablist' });
    [['login', '로그인'], ['signup', '회원가입'], ['reset', '비밀번호 찾기']].forEach(function (t) {
      tabs[t[0]] = h('button', { type: 'button', role: 'tab', text: t[1], onclick: function () { show(t[0]); } });
      tabbar.appendChild(tabs[t[0]]);
    });
    var md = h('div', { class: 'fwl-md', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fwl-t' },
      h('button', { class: 'x', type: 'button', text: '닫기', onclick: function () { close(); } }),
      h('h2', { id: 'fwl-t', text: '삶이 있는 신앙 회원' }),
      why ? h('p', { class: 'why', text: why }) : null,
      tabbar, body, out);
    var ov = h('div', { class: 'fwl-ov', onclick: function (e) { if (e.target === ov) close(); } }, md);
    function close() { attempt++; ov.remove(); document.removeEventListener('keydown', esc); }
    function esc(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', esc);
    document.body.appendChild(ov);
    show(tab || 'login');
  }

  function logout() {
    var t = state.session && state.session.access_token;
    attempt++; save(null); emit();
    if (t) req('POST', '/auth/v1/logout', {}, t).catch(function () {});
  }

  // ---------- members-only PDF buttons: <a data-pdf="y3/high/q1/l05/teacher-a5.pdf" data-name="…">
  // data-mode="view" opens the reading page of this site (/view/); without it the file is downloaded
  function wirePdf() {
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[data-pdf]'); if (!a || !ON) return;   // no backend yet: the link goes to the account page, which explains
      e.preventDefault();
      if (!state.session) { openModal(a.getAttribute('data-why') || '교사용 PDF는 로그인한 회원만 보고 내려받을 수 있습니다. 로그인하거나 가입해 주세요.'); return; }
      if (a.getAttribute('data-mode') === 'view') { location.href = ROOT + 'view/?f=' + encodeURIComponent(a.getAttribute('data-pdf')); return; }
      var old = a.getAttribute('data-label') || a.textContent; a.setAttribute('data-label', old);
      a.textContent = '받는 중…';
      api('POST', '/storage/v1/object/sign/' + CFG.pdfBucket + '/' + a.getAttribute('data-pdf'), { expiresIn: CFG.signedUrlSeconds || 300 })
        .then(function (r) {
          var u = r.signedURL || r.signedUrl; if (!u) throw r;
          location.href = BASE + '/storage/v1' + u + (u.indexOf('?') >= 0 ? '&' : '?') + 'download=' + encodeURIComponent(a.getAttribute('data-name') || '');
          a.textContent = old; track('dl:' + a.getAttribute('data-pdf'));
        }, function (er) {
          a.textContent = old;
          var s = (er && (er.message || er.error)) || '';
          alert(state.profile && state.profile.status !== 'approved' ? '관리자가 승인하면 보고 내려받으실 수 있습니다. 조금만 기다려 주세요.' : (/not found/i.test(s) ? '이 파일은 아직 올라오지 않았습니다.' : msg(er)));
        });
    });
  }

  // ---------- published notices on the home page: <div id="notices">
  function notices() {
    var box = document.getElementById('notices'); if (!box || !ON) return;
    req('GET', '/rest/v1/notices?select=title,body,created_at,pinned&published=eq.true&order=pinned.desc,created_at.desc&limit=3')
      .then(function (rows) {
        if (!rows || !rows.length) return;
        box.hidden = false;
        rows.forEach(function (n) {
          var d = new Date(n.created_at);
          box.appendChild(h('article', { class: 'notice' }, h('h3', { text: n.title }),
            h('p', { class: 'meta', text: d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate() }), h('p', { class: 'nb', text: n.body })));
        });
      }, function () {});
  }

  // ---------- visit counts: numbers per page only, never who read what (supabase/003_visits.sql)
  var LIVE = location.protocol === 'https:' && (CFG.siteUrl || '').indexOf(location.host) >= 0;
  function track(path) {
    if (!ON || !LIVE) return;
    var fresh = false, day = new Date().toDateString();
    try { fresh = path.charAt(0) === '/' && localStorage.getItem('fwl_day') !== day; if (fresh) localStorage.setItem('fwl_day', day); } catch (e) {}
    token().then(function (t) { return req('POST', '/rest/v1/rpc/track', { p_path: path, p_new: fresh }, t); }).catch(function () {});
  }
  function trackPage() {
    var base = new URL(ROOT).pathname, p = location.pathname;
    if (p.indexOf(base) !== 0 || /^페이지 없음/.test(document.title)) return;
    p = '/' + p.slice(base.length).replace(/index\.html$/, '');
    if (!/^\/(admin|account)\//.test(p)) track(p); else if (state.session) track('');   // '' = last-visit day only
  }

  // ---------- start
  var ready = Promise.resolve().then(function () {
    if (!ON) { document.documentElement.classList.add('fwl-off'); return; }
    document.documentElement.classList.add('fwl-on');
    var p = fromHash();
    if (p && p.access_token) {
      save({ access_token: p.access_token, refresh_token: p.refresh_token, expires_in: +p.expires_in || 3600, user: null });
      var g0 = gen, tok = p.access_token;
      var same = function () { return g0 === gen && state.session && state.session.access_token === tok; };   // still the session this link made
      return req('GET', '/auth/v1/user', undefined, tok).then(function (u) {
        if (!same()) return;
        save({ access_token: tok, refresh_token: state.session.refresh_token, expires_at: state.session.expires_at, user: u }); state.landing = p.type || '';
      }, function () { if (same()) save(null); });
    }
    state.session = load();
  }).then(function () { return loadProfile(); }).then(function () { emit(); });
  ready.then(trackPage);

  window.FWLAuth = { repaintAdmin: paintAdmin, track: track, token: token, base: BASE,
    configured: ON, root: ROOT, ready: ready, api: api, req: req, h: h, msg: msg, openModal: openModal, logout: logout, save: save,
    user: function () { return state.session && state.session.user; },
    profile: function () { return state.profile; },
    landing: function () { return state.landing || ''; },
    gen: function () { return gen; },
    reloadProfile: function () { return loadProfile().then(function () { emit(); }); },
    onChange: function (f) { listeners.push(f); }
  };
  function init() { paintHeader(); wirePdf(); notices(); }   // once only
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
