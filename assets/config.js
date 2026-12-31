/* 삶이 있는 신앙 — 회원 기능 설정 (이 파일 하나만 고칩니다)
 * Supabase 대시보드 → Project Settings → API 에서 두 값을 복사해 따옴표 안에 붙여 넣으세요.
 *   url      : Project URL            (예: https://abcdefghijkl.supabase.co)
 *   anonKey  : anon public 키 (또는 publishable 키). 공개되어도 되는 키입니다.
 * ⚠ service_role(secret) 키는 절대 여기에 넣지 마세요. 그 키는 모든 보안 규칙을 건너뜁니다.
 * 두 값이 비어 있으면 회원 기능은 「준비 중」으로 보이고, 사이트 읽기는 그대로 됩니다.
 */
window.FWL_CONFIG = {
  url: 'https://zbatkuoctpgnhfkulkbq.supabase.co',
  anonKey: 'sb_publishable_MD_OxwRsNogd76jhsp04Pw_20ZMsYUx',
  siteUrl: 'https://www.faithwithlife.com',   // 메일 속 링크가 돌아올 주소
  mailReady: false,                           // 메일 발송(SMTP)을 연결하면 true → 비밀번호 찾기 메일이 열림
  pdfBucket: 'teacher-pdfs',
  signedUrlSeconds: 300,                      // 내려받기 링크 유효 시간(초)
  sharingVideo: false                         // 「이 과 수업 나눔」 짧은 영상 올리기 (요금제를 정한 뒤 true)
};
