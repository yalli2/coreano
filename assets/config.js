/* ============================================================
   Hablemos Coreano — 사이트 설정 파일 (여기만 고치면 됩니다)
   ============================================================ */
window.HC_CONFIG = {
  brand: "Hablemos Coreano",
  domain: "www.hablemoscoreano.com",

  /* ① 결제 서버(Cloudflare Worker) 주소 — SETUP.md 3단계에서 받은 주소를 넣으세요.
        비워 두면 '결제 준비 중' 데모 모드로 동작합니다(실제 결제 없음). */
  workerUrl: "",

  /* ② PayPal Client ID (공개값) — PayPal 개발자 대시보드 > Apps & Credentials.
        sandbox(테스트)용과 live(실결제)용이 다릅니다. Worker 설정과 같은 환경이어야 해요. */
  paypalClientId: "",
  currency: "USD",

  /* ③ 요금제 — 화면 표시용. 실제 결제 금액은 Worker(worker/src/index.js의 PLANS)가 결정합니다.
        workerUrl이 설정되면 Worker의 요금제를 자동으로 불러와 이 값을 덮어씁니다. */
  plans: [
    { id: "m3",  name: "3 meses",  price: "5.90", days: 90,
      note: "Ideal para probar y terminar el curso con calma." },
    { id: "m12", name: "12 meses", price: "9.90", days: 365, popular: true,
      note: "Repite las lecciones todo el año. El mejor precio por mes." }
  ],

  /* ④ 접속 관리(site_main_control)와 연결 — 바꾸지 마세요 */
  siteId: "coreano_basico",
  smcConfigUrl: "https://yalli2.github.io/site_main_control/config.js",
  firebaseVersion: "10.12.2",

  /* ⑤ 강의 파일 위치 — GitHub Actions가 coreano_basico를 /curso/ 에 복사해 함께 배포합니다.
        나중에 영상을 Cloudflare R2 등으로 옮기면 videoBase만 바꾸세요. */
  /*    root는 사이트 첫 주소를 자동으로 찾습니다 — yalli2.github.io/coreano/ 와 www.hablemoscoreano.com/ 둘 다 동작 */
  courseBase: "curso/",
  videoBase: "curso/video/",

  /* ⑥ 판매자 정보 (전자상거래법 표시 — 빈 칸은 화면에 표시되지 않습니다) */
  seller: {
    name: "다인원격평생교육직업학원 (DAINEDU)",
    ceo: "황부연",
    bizNo: "",          // 사업자등록번호 예: 123-45-67890
    mailOrderNo: "",    // 통신판매업 신고번호 예: 제2026-경기안양-0000호
    address: "",        // 사업장 주소
    phone: "+82-31-429-0701",
    email: "admin@dainedu.net"
  },

  /* ⑦ 환불 규정(약관·FAQ에 자동 반영) */
  refundDays: 7,
  refundMaxLessons: 3
};

/* 사이트 루트 자동 계산: assets/config.js 위치에서 두 단계 위 = 사이트 첫 주소 */
(function () {
  var C = window.HC_CONFIG, s = document.currentScript;
  var root = s && s.src ? s.src.replace(/assets\/config\.js.*$/, "") : "/";
  C.root = root;
  if (!/^(https?:)?\/\//.test(C.courseBase)) C.courseBase = root + C.courseBase;
  if (!/^(https?:)?\/\//.test(C.videoBase)) C.videoBase = root + C.videoBase;
})();
