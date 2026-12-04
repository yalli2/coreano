# Hablemos Coreano (www.hablemoscoreano.com) 설치 안내

스페인어권 학습자에게 「Coreano Básico」 16강을 판매하는 사이트입니다.
**결제(PayPal) → 자동 수강권 부여 → 바로 강의실 입장**까지 사람 손 없이 돌아갑니다.

```
고객 ──▶ hablemoscoreano.com (소개·결제 페이지)
          │ ① Google/이메일 계정 만들기
          │ ② PayPal(카드 또는 PayPal 계정)로 결제
          ▼
   Cloudflare Worker (worker/)  ── PayPal에 결제 확정·금액 확인
          │ ③ Firestore(dainedu-sites) users/{이메일}에
          │    sites += coreano_basico, expiresAt = 오늘+90/365일
          ▼
   /aula/ 강의실 (16강 영상 + 진도)  ─▶ /curso/ 인터랙티브 학습 사이트(coreano_basico)
```

- 회원·권한은 **기존 site_main_control(관리 콘솔)과 같은 데이터**를 씁니다. 결제한 고객은 관리 콘솔 [회원]에 자동으로 나타납니다(출처 `buyer.source = hablemoscoreano`).
- 같은 사람이 다시 사면 남은 기간에 이어서 연장됩니다. 이미 기한 없이 다른 사이트를 쓰던 회원(국제학교 학생 등)은 기한을 새로 걸지 않습니다.
- 처음에는 **데모 모드**(결제 없음)로 열립니다. 아래 1~6단계를 마치면 실제 결제가 됩니다.

---

## 0. 도메인 없이 먼저 열기 (지금 바로)

1. 저장소 **Settings → Pages → Source: GitHub Actions**
2. **Actions → Deploy hablemoscoreano.com → Run workflow**
3. 몇 분 뒤 **https://yalli2.github.io/coreano/** 에서 사이트·강의실·결제(데모)가 모두 동작합니다.
   - yalli2.github.io는 이미 Firebase 허용 도메인이라 로그인도 됩니다.
   - 도메인을 사서 아래 1단계를 하면 같은 사이트가 www.hablemoscoreano.com 으로 옮겨집니다(코드 수정 없음).

## 1. 도메인 구입·연결 (GitHub Pages)

1. 도메인 업체(가비아, Cloudflare, Namecheap 등)에서 `hablemoscoreano.com` 구입
2. 이 폴더를 GitHub `yalli2/coreano` 저장소에 올리기 (공개 저장소)
3. 저장소 **Settings → Pages → Source: GitHub Actions** 선택
4. (도메인 구입 후) **Settings → Pages → Custom domain**: `www.hablemoscoreano.com` 입력 → 저장, *Enforce HTTPS* 체크
5. 도메인 업체 DNS 설정
   | 종류 | 이름 | 값 |
   |---|---|---|
   | CNAME | www | yalli2.github.io |
   | A | @ | 185.199.108.153 / 185.199.109.153 / 185.199.110.153 / 185.199.111.153 (4개) |
6. **Actions 탭 → Deploy hablemoscoreano.com → Run workflow** 실행 (이후엔 push·매일 새벽 3시에 자동)
   - 이때 `yalli2/coreano_basico` 전체가 `/curso/`로 함께 복사됩니다. 강의를 고치면 다음 배포에 자동 반영돼요.

> ⚠️ `yalli2.github.io` 저장소(사용자 사이트)에는 커스텀 도메인을 걸지 마세요. 다른 모든 사이트 주소가 바뀝니다. 이 저장소에만 거는 방식은 안전합니다.

## 2. Firebase에 새 도메인 허용

Firebase 콘솔 → 프로젝트 **dainedu-sites** → Authentication → Settings → **Authorized domains** → 추가
- `www.hablemoscoreano.com`
- `hablemoscoreano.com`

(안 하면 Google 로그인 때 "dominio no autorizado" 오류가 납니다.)

## 3. coreano_basico를 '지정 회원만'으로

관리 콘솔(yalli2.github.io/site_main_control) → 사이트 → **coreano_basico** 모드를 **🔒 지정 회원만(private)** 으로.
- 그래야 돈을 낸 사람(그리고 권한을 준 회원·그룹)만 학습 사이트에 들어갑니다.
- ClassIn "Clase de español" 수강생도 쓰고 있다면, 그 학생들을 그룹으로 묶어 coreano_basico 권한을 주세요.

## 4. PayPal 비즈니스 계정·앱

1. paypal.com에서 **비즈니스 계정**(한국 사업자 가능) 개설·인증
2. developer.paypal.com → **Apps & Credentials** → *Create App*
   - **Sandbox** 탭: 테스트용 Client ID / Secret
   - **Live** 탭: 실결제용 Client ID / Secret
3. 처음엔 Sandbox로 끝까지 테스트한 뒤 Live로 바꿉니다.

## 5. Firebase 서비스 계정 키 (Worker가 수강권을 기록할 때 사용)

Firebase 콘솔 → ⚙ 프로젝트 설정 → **서비스 계정** → *새 비공개 키 생성* → JSON 파일 다운로드
- 이 파일은 비밀번호와 같습니다. GitHub에 절대 올리지 마세요.

## 6. Cloudflare Worker 배포 (무료)

1. dash.cloudflare.com 가입 → **Workers & Pages → Create → Worker** → 이름 `hablemoscoreano-pay`
2. *Edit code* → `worker/src/index.js` 내용을 통째로 붙여넣고 **Deploy**
3. Worker → **Settings → Variables and Secrets** 에 추가
   | 이름 | 종류 | 값 |
   |---|---|---|
   | `PAYPAL_ENV` | Text | `sandbox` (테스트 끝나면 `live`) |
   | `PAYPAL_CLIENT_ID` | Text | 4단계 Client ID |
   | `PAYPAL_SECRET` | **Secret** | 4단계 Secret |
   | `GCP_SA_JSON` | **Secret** | 5단계 JSON 파일 내용 전체 붙여넣기 |
   | `ALLOWED_ORIGINS` | Text | `https://yalli2.github.io,https://www.hablemoscoreano.com,https://hablemoscoreano.com` |
4. Worker 주소(예: `https://hablemoscoreano-pay.아이디.workers.dev`)를 브라우저로 열어 `{"ok":true,...}`가 나오면 성공

## 7. 사이트 설정 마무리 — `assets/config.js`

```js
workerUrl: "https://hablemoscoreano-pay.아이디.workers.dev",
paypalClientId: "4단계 Client ID (Worker와 같은 sandbox/live)",
seller: { bizNo: "사업자등록번호", mailOrderNo: "통신판매업 신고번호", address: "사업장 주소", ... }
```
저장 후 push → 자동 배포. 이제 '데모' 대신 PayPal 버튼이 나옵니다.

## 8. 테스트 순서 (Sandbox)

1. developer.paypal.com → Sandbox accounts에서 **Personal(구매자) 테스트 계정** 확인
2. 사이트에서 Empezar → Google 로그인 → PayPal 버튼 → 테스트 구매자로 결제
3. gracias 페이지 → **Entrar al aula** → 영상 재생, "Practicar esta lección" → /curso/ 학습 페이지 열림 확인
4. 관리 콘솔 [회원]에 그 이메일이 coreano_basico 권한 + 만료일로 들어왔는지 확인
5. 모두 OK면 Worker `PAYPAL_ENV=live`, `PAYPAL_CLIENT_ID/SECRET`을 Live 값으로, `config.js`의 `paypalClientId`도 Live 값으로 교체

---

## 가격 바꾸기

두 곳을 같이 바꿉니다.
- `worker/src/index.js` 맨 위 `PLANS` ← **실제 결제 금액** (여기가 기준)
- `assets/config.js`의 `plans` ← 화면 표시 (Worker가 연결되면 자동으로 Worker 값을 따라감)

## 환불 처리

PayPal 활동 내역에서 해당 거래 → *Refund*. 그다음 관리 콘솔에서 그 회원의 coreano_basico 권한을 빼거나 정지하세요.
결제 기록은 Firestore `orders/{주문번호}` 문서에 남습니다.

## 알아 두면 좋은 점

- **영상 트래픽**: GitHub Pages는 월 100GB 정도가 권장 한도입니다. 영상 16개 ≈ 220MB라서, 한 달에 수강생 약 400명이 전 강의를 다 보면 한도에 닿습니다. 판매가 늘면 영상을 **Cloudflare R2**(전송료 무료)로 옮기고 `config.js`의 `videoBase`만 바꾸면 됩니다.
- **영상 보호 수준**: 강의실·학습 사이트는 로그인·권한으로 막지만, 영상 파일 주소 자체는 공개 저장소에 있으므로 주소를 아는 사람은 열 수 있습니다(저가 대량 판매에선 일반적인 수준). 더 막으려면 R2 + Worker 서명 URL 방식으로 바꿀 수 있습니다.
- **PayPal 수수료**: 해외 결제 기준 대략 거래액의 4~5% + 고정 수수료. $5.90 상품이면 약 $0.6~0.7.
- 결제 중 브라우저를 닫아 승인만 되고 확정이 안 된 주문은 돈이 빠져나가지 않고 자동 만료됩니다.
