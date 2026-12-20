/* 삶이 있는 신앙 — /view/?f=y3/high/q1/l05/teacher-a5.pdf : read a members-only PDF inside the site.
 * Needs auth.js. Pages are drawn one by one as they come near the screen and released when far away (phone memory). */
import * as pdfjs from './pdfjs/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const $ = id => document.getElementById(id), A = window.FWLAuth, CFG = window.FWL_CONFIG || {};
const DEPT = { child: '유년부', elementary: '초등부', middle: '중등부', high: '고등부' };
const key = new URLSearchParams(location.search).get('f') || '';
const m = /^(?:old\/)?y([123])\/(child|elementary|middle|high)\/q([1-4])\/l(0[1-9]|1[01])\/teacher-(a5|aids|old|sermon)\.pdf$/.exec(key);
const say = t => { $('v-msg').textContent = t; $('v-msg').hidden = !t; };
let doc = null, zoom = 1, seen = null;

if (!m) { say('자료를 찾지 못했습니다. 교사 자료에서 다시 골라 주세요.'); $('v-dl').hidden = true; }
else {
  const [, y, dept, q, l, kind] = m, aids = kind === 'aids', sermon = kind === 'sermon', old = kind === 'old';
  const g = +l + (q === '2' ? 11 : 0), name = `${DEPT[dept]} ${y}년차 ${q}분기 ${+l}과`;
  $('v-t').textContent = name + (aids ? ' 활동 자료' : sermon ? ' 설교문' : ' 교사용'); document.title = $('v-t').textContent + ' · 삶이 있는 신앙';
  $('v-back').href = `../teachers/#${dept}-${y}-${q}`;
  $('v-dl').setAttribute('data-pdf', kind === 'a5' ? key.replace('a5', 'a4') : key);
  $('v-dl').setAttribute('data-name', old ? `${DEPT[dept]}_${y}년차_${q}분기_${+l}과_교사용.pdf` : `${DEPT[dept]}_3년차_${g}과_` + (aids ? '수업자료.pdf' : sermon ? '설교문.pdf' : '교사용_A4.pdf'));
  A.ready.then(open);
  let was = !!A.user(); A.onChange(() => { if (!doc && !!A.user() !== was) { was = !!A.user(); open(); } });
}

async function open() {
  if (!A.configured) { say('회원 기능을 준비하고 있습니다.'); return; }
  if (!A.user()) { say('로그인하시면 여기에서 바로 보실 수 있습니다.'); A.openModal('교사용 자료는 로그인한 회원만 볼 수 있습니다.'); return; }
  const p = A.profile();
  if (p && p.status !== 'approved') { say('관리자가 승인하면 보실 수 있습니다. 조금만 기다려 주세요.'); return; }
  say('여는 중…');
  try {
    const r = await A.api('POST', `/storage/v1/object/sign/${CFG.pdfBucket}/${key}`, { expiresIn: CFG.signedUrlSeconds || 300 });
    const u = r.signedURL || r.signedUrl;
    const task = pdfjs.getDocument({ url: CFG.url.replace(/\/$/, '') + '/storage/v1' + u, isEvalSupported: false, disableRange: true });   // whole file once: the signed link expires while reading
    task.onProgress = e => { if (e.total) say('여는 중… ' + Math.min(100, Math.round(e.loaded / e.total * 100)) + '%'); };
    doc = await task.promise;
    await layout(); say(''); if (A.track) A.track('pdf:' + key);
  } catch (e) {
    const s = String((e && (e.message || e.error)) || '');
    say(/not.?found/i.test(s) ? '이 자료는 아직 올라오지 않았습니다.' : '열지 못했습니다. 연결을 확인하고 새로고침해 주세요.');
  }
}

async function layout() {
  const box = $('v-pages'); box.textContent = ''; if (seen) seen.disconnect();
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  for (let i = 1; i <= doc.numPages; i++) {
    const d = document.createElement('div'); d.className = 'vp'; d.dataset.n = i; d.setAttribute('role', 'img'); d.setAttribute('aria-label', i + '쪽');
    d.style.aspectRatio = first.width + ' / ' + first.height; box.appendChild(d);
  }
  size();
  seen = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? draw(e.target) : drop(e.target)), { rootMargin: '1200px 0px' });
  box.querySelectorAll('.vp').forEach(d => seen.observe(d));
  count();
}
function size() { $('v-pages').style.width = zoom * 100 + '%'; }
async function draw(d) {
  if (d.dataset.on) return; d.dataset.on = '1';
  const pg = await doc.getPage(+d.dataset.n), v1 = pg.getViewport({ scale: 1 });
  d.style.aspectRatio = v1.width + ' / ' + v1.height;
  const w = Math.min(d.clientWidth * Math.min(window.devicePixelRatio || 1, 2.5), 2200), v = pg.getViewport({ scale: w / v1.width });
  const c = document.createElement('canvas'); c.width = Math.floor(v.width); c.height = Math.floor(v.height);
  const t = pg.render({ canvasContext: c.getContext('2d'), viewport: v }); d._t = t;
  try { await t.promise; if (d.dataset.on) d.replaceChildren(c); } catch (e) { /* cancelled while scrolling past */ }
}
function drop(d) {
  if (!d.dataset.on) return; delete d.dataset.on; if (d._t) d._t.cancel();
  const c = d.querySelector('canvas'); if (c) { c.width = c.height = 0; c.remove(); }
}
function count() {
  if (!doc) return; const y = innerHeight / 2; let n = 1;
  for (const d of document.querySelectorAll('.vp')) if (d.getBoundingClientRect().top <= y) n = +d.dataset.n; else break;
  $('v-n').textContent = n + ' / ' + doc.numPages; return n;
}
function setZoom(z) {
  if (!doc) return; const n = count(); zoom = Math.max(1, Math.min(3, z)); size();
  document.querySelectorAll('.vp').forEach(drop);
  document.querySelectorAll('.vp')[n - 1].scrollIntoView({ block: 'start' });
  document.querySelectorAll('.vp').forEach(d => { seen.unobserve(d); seen.observe(d); });
}
$('v-in').onclick = () => setZoom(zoom + .5); $('v-out').onclick = () => setZoom(zoom - .5);
addEventListener('scroll', count, { passive: true });
