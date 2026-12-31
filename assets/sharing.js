/* 삶이 있는 신앙 — 「이 과 수업 나눔」 (supabase/007_lesson_shares.sql).
 *  - lesson page: <section data-sharing data-resource="/teachers/high/y3/q1/l05/">
 *  - admin page:  window.FWLSharing.adminPane(pane) — the 「수업 나눔」 tab of /admin/ (admin.js)
 * Teachers (approved members, not 학부모) read approved posts + their own; new posts wait for an administrator.
 * Photos are resized and re-encoded to JPEG in the browser (this also drops GPS and other EXIF data).
 * Files go to the private bucket 'lesson-shares' under <user id>/; they are shown with signed links only.
 * Every user text is set with textContent / text nodes — never as HTML. No service key: RLS and Storage policies decide.
 */
(function () {
  'use strict';
  var A = window.FWLAuth; if (!A) return;
  var h = A.h, CFG = window.FWL_CONFIG || {};
  var BUCKET = 'lesson-shares';
  var LIM = { body: 800, photos: 5, photoIn: 25 * 1048576, photoOut: 1.5 * 1048576, edge: 1600, video: 30 * 1048576, seconds: 60 };
  var PHOTO_IN = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
  var VIDEO_EXT = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
  var DEPT = { child: '유년부', elementary: '초등부', middle: '중등부', high: '고등부' };
  var VIDEO_ON = CFG.sharingVideo === true;   // owner 12-31: photos only at launch; video waits for a plan decision
  var MEDIA = VIDEO_ON ? '사진·영상' : '사진';
  var SIGN_SECONDS = 3600;   // long enough to watch a short video without the link running out

  var css = '.fwl-sh{font:16px/1.65 "Apple SD Gothic Neo","Noto Sans KR",sans-serif;color:#1C2B18;word-break:keep-all;overflow-wrap:break-word}' +
    '.fwl-sh .em{color:#3d4a39;font-size:15px;padding:6px 2px;margin:0}.fwl-sh .err{color:#96270B;font-weight:700}.fwl-sh .okm{font-weight:800;background:#EFEBDD;padding:8px 10px}' +
    '.fwl-sh .it{border-top:1px solid #EFEBDD;padding:12px 2px}.fwl-sh .mt{font-size:14px;color:#3d4a39;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;margin:0}' +
    '.fwl-sh .mt b{color:#1C2B18}.fwl-sh .bd{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}' +
    '.fwl-sh .tag{font-size:12.5px;font-weight:800;color:#96270B;border:1px solid #96270B;padding:0 5px;border-radius:2px}' +
    '.fwl-sh .tag.wait{color:#1C2B18;border-color:#B6AE8B;background:#EFEBDD}' +
    '.fwl-sh .strip{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;margin-top:8px;padding-bottom:4px}' +
    '.fwl-sh .strip a{flex:0 0 78%;max-width:280px;scroll-snap-align:start}.fwl-sh .strip img{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;background:#EFEBDD;border:1px solid #B6AE8B}' +
    '.fwl-sh video{display:block;width:100%;max-width:420px;max-height:70vh;margin-top:8px;background:#1C2B18}' +
    '.fwl-sh .lk{font:inherit;font-size:14px;background:none;border:none;color:#1C2B18;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:2px}' +
    '.fwl-sh .go{font:inherit;font-weight:800;font-size:16px;padding:10px 18px;background:#1C2B18;color:#fff;border:2px solid #1C2B18;border-radius:2px;cursor:pointer}' +
    '.fwl-sh .go[disabled]{opacity:.5;cursor:default}' +
    '.fwl-sh .gh{font:inherit;font-weight:700;font-size:15px;padding:8px 14px;background:#fff;color:#1C2B18;border:2px solid #1C2B18;border-radius:2px;cursor:pointer}' +
    '.fwl-sh form{border:2px solid #1C2B18;border-radius:2px;padding:12px;margin-top:10px;background:#FFFDF6}' +
    '.fwl-sh label.f{display:block;font-weight:700;margin:12px 0 4px}.fwl-sh .cnt{font-size:13px;color:#3d4a39;margin:4px 0 0}' +
    '.fwl-sh textarea{width:100%;box-sizing:border-box;min-height:96px;font:inherit;font-size:17px;padding:10px;border:2px solid #1C2B18;border-radius:2px;background:#fff;color:#1C2B18;resize:vertical}' +
    '.fwl-sh input[type=file]{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:15px;padding:8px;border:1.5px dashed #B6AE8B;background:#fff}' +
    '.fwl-sh .pv{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.fwl-sh .pv img{width:64px;height:64px;object-fit:cover;border:1px solid #B6AE8B}' +
    '.fwl-sh .ck{display:flex;gap:8px;align-items:flex-start;font-weight:700;margin-top:14px}.fwl-sh .ck input{width:22px;height:22px;margin-top:2px;flex:none}' +
    '.fwl-sh .note{font-size:14px;color:#3d4a39;background:#EFEBDD;padding:8px 10px;margin:10px 0 0}' +
    '.fwl-sh .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}.fwl-sh progress{width:100%;height:10px;margin-top:8px}' +
    '.fwl-sh .acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}';
  function injectCss() { if (document.getElementById('fwl-sh-css')) return; var st = h('style', { id: 'fwl-sh-css' }); st.textContent = css; document.head.appendChild(st); }

  var MSG = {
    consent_faces_required: '「얼굴이 나온 아이는 보호자 동의를 받았습니다」에 표시해 주세요.',
    rate_limited: '하루에 세 번까지 올릴 수 있습니다. 내일 다시 올려 주세요.',
    not_member: '승인된 교사 회원만 올릴 수 있습니다.',
    media_missing: '이 글의 사진 파일 가운데 없는 것이 있어 실을 수 없습니다. 「싣지 않기」를 눌러 다시 올려 달라고 안내해 주세요.',
    bad_media: (VIDEO_ON ? '사진이나 영상 파일' : '사진 파일') + '을 확인하지 못했습니다. 다시 골라 올려 주세요.',
    'exceeded the maximum': VIDEO_ON ? '파일이 너무 큽니다. 영상은 30MB까지 올릴 수 있습니다.' : '파일이 너무 큽니다.',
    'Payload too large': VIDEO_ON ? '파일이 너무 큽니다. 영상은 30MB까지 올릴 수 있습니다.' : '파일이 너무 큽니다.',
    'mime type': '올릴 수 없는 파일 형식입니다.'
  };
  function msg(e) {
    var s = (e && (e.msg || e.message || e.error || e.code)) || String(e || '');
    for (var k in MSG) if (s.indexOf(k) >= 0) return MSG[k];
    return A.msg(e);
  }
  function fmt(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate(); }
  function mb(b) { return (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + 'MB'; }
  function lessonName(p) {
    var m = /^\/teachers\/(child|elementary|middle|high)\/y(\d)\/q(\d)\/l(\d\d)\/$/.exec(p || '');
    return m ? DEPT[m[1]] + ' ' + m[2] + '년차 ' + m[3] + '분기 ' + (+m[4]) + '과' : p;
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var x = Array.prototype.map.call(b, function (n) { return (n + 256).toString(16).slice(1); }).join('');
    return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
  }
  function canUse() {
    var p = A.profile();
    return !!(p && p.status === 'approved' && (p.dept !== '학부모' || p.role === 'admin'));
  }

  // ---------- Storage
  function signAll(paths) {   // -> { path: url }
    var out = {}; paths = paths.filter(Boolean);
    if (!paths.length) return Promise.resolve(out);
    return A.api('POST', '/storage/v1/object/sign/' + BUCKET, { expiresIn: SIGN_SECONDS, paths: paths }).then(function (rows) {
      (rows || []).forEach(function (r) { var u = r.signedURL || r.signedUrl; if (u && !r.error) out[r.path] = A.base + '/storage/v1' + u; });
      return out;
    }, function () { return out; });
  }
  function upload(path, blob, type, onProgress) {
    return A.token().then(function (t) {
      if (!t) throw { message: 'login_required' };
      return new Promise(function (ok, bad) {
        var x = new XMLHttpRequest();
        x.open('POST', A.base + '/storage/v1/object/' + BUCKET + '/' + path);
        x.setRequestHeader('apikey', CFG.anonKey); x.setRequestHeader('Authorization', 'Bearer ' + t);
        x.setRequestHeader('Content-Type', type); x.setRequestHeader('x-upsert', 'false'); x.setRequestHeader('cache-control', '3600');
        if (x.upload && onProgress) x.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(e.loaded); };
        x.onload = function () {
          if (x.status >= 200 && x.status < 300) return ok(path);
          var j = null; try { j = JSON.parse(x.responseText); } catch (e) {}
          bad(j || { message: 'http ' + x.status });
        };
        x.onerror = function () { bad({ message: 'network' }); };
        x.send(blob);
      });
    });
  }
  function removeFiles(paths) {
    paths = paths.filter(Boolean); if (!paths.length) return Promise.resolve();
    return A.api('DELETE', '/storage/v1/object/' + BUCKET, { prefixes: paths }).catch(function () {});
  }

  // ---------- files: checks and photo resizing
  function photoOk(f) { return PHOTO_IN.indexOf(f.type) >= 0 || (!f.type && /\.(heic|heif)$/i.test(f.name)); }
  function sniffVideo(f) {   // container check from the first bytes (the browser's file.type is only a hint)
    return f.slice(0, 12).arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf), tag = String.fromCharCode(b[4], b[5], b[6], b[7]);
      if (f.type === 'video/webm') return b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3;
      return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].indexOf(tag) >= 0;
    }, function () { return false; });
  }
  function videoSeconds(f) {   // null when this browser cannot read the length (size cap still applies)
    return new Promise(function (ok) {
      var v = document.createElement('video'), u = URL.createObjectURL(f), done = false;
      function end(s) { if (done) return; done = true; URL.revokeObjectURL(u); ok(s); }
      v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = function () { end(isFinite(v.duration) ? v.duration : null); };
      v.onerror = function () { end(null); };
      setTimeout(function () { end(null); }, 5000);
      v.src = u;
    });
  }
  function decode(f) {
    if (window.createImageBitmap) return createImageBitmap(f, { imageOrientation: 'from-image' }).catch(function () { return viaImg(f); });
    return viaImg(f);
  }
  function viaImg(f) {
    return new Promise(function (ok, bad) {
      var i = new Image(), u = URL.createObjectURL(f);
      i.onload = function () { URL.revokeObjectURL(u); ok(i); };
      i.onerror = function () { URL.revokeObjectURL(u); bad({ message: 'decode' }); };
      i.src = u;
    });
  }
  function toJpeg(img, edge, q) {
    var w = img.width, ht = img.height, k = Math.min(1, edge / Math.max(w, ht));
    var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(ht * k);
    var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', q); });
  }
  function shrink(f) {   // -> JPEG blob ≤ 1.5 MB, long edge ≤ 1600 px
    return decode(f).then(function (img) {
      var tries = [[LIM.edge, 0.82], [LIM.edge, 0.7], [1280, 0.7], [1024, 0.65]];
      function next(i) {
        return toJpeg(img, tries[i][0], tries[i][1]).then(function (b) {
          if (b && b.size <= LIM.photoOut) return b;
          if (i + 1 < tries.length) return next(i + 1);
          throw { message: 'too_big' };
        });
      }
      return next(0);
    }, function () { throw { message: 'decode' }; });
  }

  // ---------- one post
  function item(s, urls, opts) {
    var me = A.user();
    var mine = me && s.user_id === me.id;
    var tag = s.status === 'pending' ? h('span', { class: 'tag wait', text: '확인 중' }) : s.status === 'rejected' ? h('span', { class: 'tag', text: '싣지 않음' }) : null;
    var el = h('div', { class: 'it' },
      opts && opts.lesson ? h('p', { class: 'mt' }, h('a', { href: A.root + s.resource_path.slice(1), text: lessonName(s.resource_path) })) : null,
      h('p', { class: 'mt' }, h('b', { text: s.author_name }), s.author_church ? h('span', { text: s.author_church }) : null, h('span', { text: fmt(s.created_at) }), tag),
      h('p', { class: 'bd', text: s.body }));
    if (mine && s.status === 'pending' && !(opts && opts.admin)) el.appendChild(h('p', { class: 'cnt', text: '관리자가 확인한 뒤 다른 선생님들께 보입니다. 지금은 나에게만 보입니다.' }));
    if (s.status === 'rejected' && s.review_note) el.appendChild(h('p', { class: 'cnt', text: '관리자 메모 · ' + s.review_note }));
    var pics = (s.photos || []).filter(function (p) { return urls[p]; });
    if (pics.length) {
      var strip = h('div', { class: 'strip' });
      pics.forEach(function (p, i) {
        strip.appendChild(h('a', { href: urls[p], target: '_blank', rel: 'noopener' }, h('img', { src: urls[p], alt: (s.author_name || '') + ' 선생님 수업 사진 ' + (i + 1), loading: 'lazy', decoding: 'async' })));
      });
      el.appendChild(strip);
    }
    if (s.video && urls[s.video]) el.appendChild(h('video', { src: urls[s.video], controls: true, preload: 'metadata', playsinline: true }));
    if ((s.photos || []).length + (s.video ? 1 : 0) > pics.length + (s.video && urls[s.video] ? 1 : 0))
      el.appendChild(h('p', { class: 'cnt', text: MEDIA + ' 일부는 지워졌거나 열 수 없습니다.' }));
    return el;
  }
  function deletePost(s) {
    return A.api('DELETE', '/rest/v1/lesson_shares?id=eq.' + s.id, undefined, { Prefer: 'return=representation' }).then(function (r) {
      if (!r || !r.length) throw { message: 'not_allowed' };
      return removeFiles((s.photos || []).concat([s.video]));
    });
  }

  // ---------- lesson page box
  function mountLesson(sec) {
    var RES = sec.getAttribute('data-resource') || '';
    if (!/^\/teachers\/(child|elementary|middle|high)\/y[1-3]\/q[1-4]\/l[0-9]{2}\/$/.test(RES)) return;
    injectCss();
    var box = h('div', { class: 'fwl-sh' }); sec.appendChild(box);
    var formOpen = false, thanks = '', seq = 0;

    function paint() {
      var my = ++seq;
      box.textContent = '';
      if (!A.configured) { box.appendChild(h('p', { class: 'em', text: '수업 나눔은 준비 중입니다.' })); return; }
      if (!A.user()) {
        box.appendChild(h('p', { class: 'em' }, '로그인한 선생님들만 보고 올릴 수 있습니다. ',
          h('button', { class: 'lk', type: 'button', text: '로그인', onclick: function () { A.openModal('「이 과 수업 나눔」은 로그인한 선생님들만 보고 올릴 수 있습니다.'); } })));
        return;
      }
      var p = A.profile();
      if (!p) { box.appendChild(h('p', { class: 'em', text: '회원 정보를 불러오는 중입니다.' })); return; }
      if (p.status !== 'approved') { box.appendChild(h('p', { class: 'em', text: '회원 승인을 기다리는 중입니다. 승인되면 보고 올리실 수 있습니다.' })); return; }
      if (!canUse()) { box.appendChild(h('p', { class: 'em', text: '수업 나눔은 교사 회원만 볼 수 있습니다.' })); return; }
      var list = h('div', null, h('p', { class: 'em', text: '불러오는 중입니다.' }));
      box.appendChild(list);
      if (thanks) box.appendChild(h('p', { class: 'okm', role: 'status', text: thanks }));
      box.appendChild(formOpen ? form() : h('div', { class: 'row' }, h('button', { class: 'go', type: 'button', text: '수업 나눔 올리기', onclick: function () { formOpen = true; thanks = ''; paint(); } })));
      A.api('GET', '/rest/v1/lesson_shares?select=id,user_id,resource_path,author_name,author_church,body,photos,video,status,review_note,created_at&resource_path=eq.' +
            encodeURIComponent(RES) + '&order=created_at.desc&limit=50')
        .then(function (rows) {
          return signAll([].concat.apply([], rows.map(function (s) { return (s.photos || []).concat([s.video]); }))).then(function (urls) { return [rows, urls]; });
        })
        .then(function (two) {
          if (my !== seq) return;
          var rows = two[0], urls = two[1], me = A.user();
          list.textContent = '';
          if (!rows.length) { list.appendChild(h('p', { class: 'em', text: '아직 올라온 나눔이 없습니다. 이 과를 가르친 소감과 사진을 처음으로 나눠 주세요.' })); return; }
          rows.forEach(function (s) {
            var el = item(s, urls);
            if (me && s.user_id === me.id) el.appendChild(h('div', { class: 'acts' }, h('button', { class: 'lk', type: 'button', text: '지우기', onclick: function () {
              if (!confirm('이 나눔과 ' + MEDIA + '을 지울까요? 되돌릴 수 없습니다.')) return;
              deletePost(s).then(paint, function (e) { alert(msg(e)); });
            } })));
            list.appendChild(el);
          });
        }, function (e) {
          if (my !== seq || (e && e.message === 'stale')) return;
          list.textContent = ''; list.appendChild(h('p', { class: 'em err', text: msg(e) }));
        });
    }

    function form() {
      var ta = h('textarea', { id: 'sh-bd', maxlength: String(LIM.body), required: true, placeholder: '이 과를 가르치며 아이들에게서 나온 말, 잘 통한 진행, 기억에 남는 장면' });
      var cnt = h('p', { class: 'cnt', text: '0 / ' + LIM.body });
      ta.addEventListener('input', function () { cnt.textContent = ta.value.length + ' / ' + LIM.body; });
      var ph = h('input', { type: 'file', id: 'sh-ph', accept: PHOTO_IN.join(','), multiple: true });
      var pv = h('div', { class: 'pv' });
      var vd = h('input', { type: 'file', id: 'sh-vd', accept: Object.keys(VIDEO_EXT).join(',') });
      var vinfo = h('p', { class: 'cnt' });
      var ok = h('input', { type: 'checkbox', id: 'sh-ok', required: true });
      var out = h('p', { class: 'err', role: 'status', 'aria-live': 'polite' });
      var bar = h('progress', { max: '100', value: '0', hidden: true });
      var go = h('button', { class: 'go', type: 'submit', text: '올리기' });
      var photos = [], video = null, vsecs = null;

      ph.addEventListener('change', function () {
        out.textContent = ''; pv.textContent = '';
        var fs = Array.prototype.slice.call(ph.files || []);
        if (fs.length > LIM.photos) { out.textContent = '사진은 ' + LIM.photos + '장까지 올릴 수 있습니다.'; ph.value = ''; photos = []; return; }
        var bad = fs.filter(function (f) { return !photoOk(f) || f.size > LIM.photoIn; });
        if (bad.length) { out.textContent = '사진 파일(JPG·PNG·HEIC, 한 장 25MB 이하)만 고를 수 있습니다.'; ph.value = ''; photos = []; return; }
        photos = fs;
        fs.forEach(function (f) { var u = URL.createObjectURL(f); pv.appendChild(h('img', { src: u, alt: '', onload: function () { URL.revokeObjectURL(u); }, onerror: function () { URL.revokeObjectURL(u); } })); });
      });
      vd.addEventListener('change', function () {
        out.textContent = ''; vinfo.textContent = ''; video = null; vsecs = null;
        var f = vd.files && vd.files[0]; if (!f) return;
        if (!VIDEO_EXT[f.type]) { out.textContent = '영상은 MP4·MOV·WEBM 파일만 올릴 수 있습니다.'; vd.value = ''; return; }
        if (f.size > LIM.video) { out.textContent = '영상이 ' + mb(f.size) + '입니다. 30MB까지 올릴 수 있습니다. 휴대전화에서 짧게 잘라 주세요.'; vd.value = ''; return; }
        Promise.all([sniffVideo(f), videoSeconds(f)]).then(function (r) {
          if (vd.files[0] !== f) return;
          if (!r[0]) { out.textContent = '영상 파일을 확인하지 못했습니다. 다른 파일을 골라 주세요.'; vd.value = ''; return; }
          if (r[1] != null && r[1] > LIM.seconds + 5) { out.textContent = '영상이 ' + Math.round(r[1]) + '초입니다. 1분 이내로 잘라 올려 주세요.'; vd.value = ''; return; }
          video = f; vsecs = r[1];
          vinfo.textContent = mb(f.size) + (vsecs != null ? ' · ' + Math.round(vsecs) + '초' : '');
        });
      });

      return h('form', { onsubmit: function (e) {
        e.preventDefault(); out.textContent = '';
        var body = ta.value.trim();
        if (!body) { out.textContent = '소감을 적어 주세요.'; return; }
        if (!ok.checked) { out.textContent = MSG.consent_faces_required; return; }
        if (!VIDEO_ON) video = null;
        if (VIDEO_ON && vd.files && vd.files[0] && !video) { out.textContent = '영상을 확인하는 중입니다. 잠시 뒤에 다시 눌러 주세요.'; return; }
        var me = A.user(); if (!me) return;
        var g = A.gen();
        go.disabled = true; go.textContent = '사진을 줄이는 중…';
        var done = [], jobs = [];
        Promise.all(photos.map(shrink)).then(function (blobs) {
          blobs.forEach(function (b) { jobs.push({ path: me.id + '/' + uuid() + '.jpg', blob: b, type: 'image/jpeg' }); });
          if (video) jobs.push({ path: me.id + '/' + uuid() + '.' + VIDEO_EXT[video.type], blob: video, type: video.type, video: true });
          var total = jobs.reduce(function (n, j) { return n + j.blob.size; }, 0), sent = 0;
          if (jobs.length) { bar.hidden = false; go.textContent = '올리는 중…'; }
          return jobs.reduce(function (pr, j) {
            return pr.then(function () {
              if (A.gen() !== g) throw { message: 'stale' };
              return upload(j.path, j.blob, j.type, function (n) { bar.value = Math.round((sent + n) / total * 100); })
                .then(function () { done.push(j.path); sent += j.blob.size; bar.value = Math.round(sent / total * 100); });
            });
          }, Promise.resolve());
        }).then(function () {
          go.textContent = '저장하는 중…';
          var v = jobs.filter(function (j) { return j.video; })[0];
          return A.api('POST', '/rest/v1/lesson_shares', {
            resource_path: RES, body: body, consent_faces: true,
            photos: jobs.filter(function (j) { return !j.video; }).map(function (j) { return j.path; }), video: v ? v.path : null
          }, { Prefer: 'return=minimal' });
        }).then(function () {
          formOpen = false; thanks = '올려 주셔서 감사합니다. 관리자가 확인한 뒤 다른 선생님들께 보입니다.'; paint();
        }, function (er) {
          removeFiles(done);   // nothing half-saved stays in Storage
          go.disabled = false; go.textContent = '올리기'; bar.hidden = true;
          if (er && er.message === 'decode') out.textContent = '열 수 없는 사진이 있습니다. JPG로 바꿔 다시 골라 주세요.';
          else if (er && er.message === 'too_big') out.textContent = '너무 큰 사진이 있습니다. 다른 사진을 골라 주세요.';
          else if (er && er.message !== 'stale') out.textContent = msg(er);
        });
      } },
        h('label', { class: 'f', for: 'sh-bd', text: '소감' }), ta, cnt,
        h('label', { class: 'f', for: 'sh-ph', text: '사진 (' + LIM.photos + '장까지, 선택)' }), ph, pv,
        VIDEO_ON ? h('label', { class: 'f', for: 'sh-vd', text: '짧은 영상 (1분 이내 · 30MB까지 · 1개, 선택)' }) : null, VIDEO_ON ? vd : null, VIDEO_ON ? vinfo : null,
        h('p', { class: 'note', text: '얼굴이 나온 ' + MEDIA + '은 흐리게 처리하거나 싣지 않을 수 있습니다. 학생 실명과 개인 사정은 적지 말아 주세요. 올린 글은 관리자가 확인한 뒤 로그인한 선생님들께만 보입니다.' }),
        h('label', { class: 'ck', for: 'sh-ok' }, ok, h('span', { text: '얼굴이 나온 아이는 보호자 동의를 받았습니다' })),
        bar, out,
        h('div', { class: 'row' }, go, h('button', { class: 'gh', type: 'button', text: '그만두기', onclick: function () { formOpen = false; paint(); } })));
    }

    paint();
    A.ready.then(paint);
    A.onChange(paint);
  }

  // ---------- admin tab (admin.js calls this; the database refuses non-admins anyway)
  function adminPane(pane) {
    injectCss();
    var wrap = h('div', { class: 'fwl-sh' }); pane.appendChild(wrap);
    var only = h('select', null, h('option', { value: 'pending', text: '확인 대기' }), h('option', { value: 'approved', text: '실은 글' }), h('option', { value: 'rejected', text: '싣지 않은 글' }));
    var use = h('p', { class: 'meta' }), list = h('div');
    wrap.appendChild(h('p', null, '선생님들이 올린 「이 과 수업 나눔」입니다. 「싣기」를 누르면 그 과 페이지에서 로그인한 선생님들께 보입니다. 「싣지 않기」를 누르면 ' + MEDIA + ' 파일도 함께 지워집니다. 실은 글을 내리려면 「지우기」를 누릅니다.'));
    wrap.appendChild(h('p', { class: 'meta', text: '얼굴이 또렷한 아이 사진은 싣지 않거나, 흐리게 처리한 사진을 받아 다시 올리도록 안내해 주세요.' }));
    wrap.appendChild(use); wrap.appendChild(h('label', null, '보기 ', only)); wrap.appendChild(list);
    function usage() {
      A.api('POST', '/rest/v1/rpc/admin_share_usage', {}).then(function (u) {
        use.textContent = '저장 공간 · 수업 나눔 ' + mb(+u.shares_bytes) + ' (파일 ' + u.shares_files + '개) · 전체 ' + mb(+u.all_bytes) + ' / 무료 요금제 1GB';
      }, function () { use.textContent = ''; });
    }
    function review(s, status, note) {
      var patch = { status: status }; if (note != null) patch.review_note = note.slice(0, 200);
      return A.api('PATCH', '/rest/v1/lesson_shares?id=eq.' + s.id, patch, { Prefer: 'return=representation' }).then(function (r) {
        if (!r || !r.length) throw { message: 'not_allowed' };
        if (status === 'rejected') return removeFiles((s.photos || []).concat([s.video]));
      });
    }
    function load() {
      list.textContent = ''; list.appendChild(h('p', { class: 'em', text: '불러오는 중입니다.' }));
      A.api('GET', '/rest/v1/lesson_shares?select=*&status=eq.' + only.value + '&order=created_at.' + (only.value === 'pending' ? 'asc' : 'desc') + '&limit=100')
        .then(function (rows) {
          return signAll([].concat.apply([], rows.map(function (s) { return (s.photos || []).concat([s.video]); }))).then(function (urls) { return [rows, urls]; });
        })
        .then(function (two) {
          var rows = two[0], urls = two[1];
          list.textContent = ''; if (A.repaintAdmin) A.repaintAdmin();
          if (!rows.length) { list.appendChild(h('p', { class: 'em', text: '해당하는 나눔이 없습니다.' })); return; }
          rows.forEach(function (s) {
            var el = item(s, urls, { lesson: true, admin: true }), acts = h('div', { class: 'acts' });
            // only a pending post is decided, once (007): an approved post comes down by 「지우기」, a rejected one is sent again as new
            if (s.status === 'pending') acts.appendChild(h('button', { class: 'btn', type: 'button', text: '싣기', onclick: function () {
              review(s, 'approved').then(load, fail);
            } }));
            if (s.status === 'pending') acts.appendChild(h('button', { class: 'btn ghost', type: 'button', text: '싣지 않기', onclick: function () {
              var note = prompt('싣지 않는 까닭을 짧게 적어 주세요. 올린 선생님께만 보입니다. (비워 두어도 됩니다)', '얼굴이 나온 사진이 있어 싣지 않았습니다.');
              if (note === null) return;
              review(s, 'rejected', note).then(load, fail);
            } }));
            acts.appendChild(h('button', { class: 'btn ghost', type: 'button', text: '지우기', onclick: function () {
              if (!confirm(s.author_name + ' 님의 나눔과 ' + MEDIA + '을 지울까요? 되돌릴 수 없습니다.')) return;
              deletePost(s).then(load, fail);
            } }));
            el.appendChild(acts); list.appendChild(el);
          });
          usage();
        }, fail);
    }
    function fail(er) { alert(msg(er)); }
    only.addEventListener('change', load);
    load();
  }

  window.FWLSharing = { adminPane: adminPane };
  Array.prototype.forEach.call(document.querySelectorAll('[data-sharing]'), mountLesson);
})();
