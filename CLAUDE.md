# 우리집 가계부 — CLAUDE.md

> **사용자에게 보이는 글은 전부 한국어로** — 최종 보고뿐 아니라 도구 호출 사이 한 줄 설명·질문·표까지. 코드 식별자·경로·명령어만 그대로 둔다. (폰·웹 클라우드 세션엔 PC의 공통 지침이 전달되지 않아 여기에 적는다)

## 프로젝트 개요

가족 공용 가계부 웹앱. 단일 HTML 파일(`public/index.html`)로 배포, Cloudflare Workers로 서빙, Supabase를 백엔드로 사용.
**가족 공용 계정 1개로 로그인해야 데이터가 보인다** (2026-08-07~). 세션이 없으면 앱은 한 행도 불러오지 않고, DB 쪽도 anon을 차단한다.

- **배포 URL**: `https://ourbudget.1226cjw.workers.dev/` (Cloudflare Workers)
- **GitHub**: `https://github.com/1226cjw-afk/Our_Budget`
- **로컬 경로**: `C:/Users/1226c/Projects/Our_Budget/` ← 여기서 작업

---

## 연결 정보

### Git
```
remote: https://github.com/1226cjw-afk/Our_Budget.git
branch: main
```
작업 후 항상 `git add public/index.html && git commit && git push` — Cloudflare Workers가 GitHub `main`을 감지해 자동 배포됨.
> Cloudflare가 GitHub 연결 시 자동 생성한 `cloudflare/workers-autoconfig` 원격 브랜치가 연동 증거. 배포 설정은 저장소가 아니라 Cloudflare 대시보드에 있음.

### Supabase MCP (SQL 직접 실행)
프로젝트 폴더의 `Our_Budget/.mcp.json`에 설정됨 (project 범위).
- ⚠️ **반드시 `Our_Budget` 폴더에서 claude를 열어야 연결됨.** 다른 폴더(예: 홈)에서 열면 MCP 안 붙음
- 바탕화면 "가계부 Claude" 바로가기 또는 PowerShell `budget` 명령으로 열면 자동 연결
- **연결 안 될 경우**: Claude Code 완전 재시작
- ⚠️ 토큰 만료 시 모든 `mcp__supabase__*`가 `Unauthorized`로 실패한다(재시작해도 안 됨).
  이때 REST가 폴백이지만 **anon key만으로는 더 이상 안 된다**(2026-08-07 RLS 축소로 전부 `401`).
  공용 계정 로그인으로 access_token을 받아야 한다 → `scripts/lib_auth.js`의 `login()` 재사용,
  비밀번호는 `BUDGET_PW` 환경변수로만 전달 — 전달법은 아래 '스크립트에 비밀번호 넘기기' 참조.
  단 **DDL은 불가** → 테이블 생성은 사용자에게 SQL을 주고 대시보드에서 실행 요청.
  REST가 `404`면 그 테이블이 없는 것(JS 클라이언트에선 `PGRST205`), `401`이면 **인증 문제**(테이블은 있을 수 있음) — 둘을 섞어 읽지 말 것.
- BOM 회피: PowerShell 대신 node `https.get`으로 받아 파일로 쓰면 `U+FEFF` 제거가 아예 불필요
  - ⚠️ 단 **응답을 문자열로 누적하지 말 것**(`let b=''; r.on('data',d=>b+=d)`). 청크 경계에서 한글 UTF-8 3바이트가 쪼개져 `U+FFFD`로 깨진다.
    `const bufs=[]; r.on('data',d=>bufs.push(d))` → `Buffer.concat(bufs).toString('utf8')` (또는 `r.setEncoding('utf8')`)로 받을 것.
    깨진 값은 `정우`→`정��`처럼 **일부 행만** 조용히 망가지고 매 요청마다 깨지는 행이 달라진다 →
    같은 DB인데 스냅샷마다 집계가 달라져 "DB가 실시간으로 변한다"고 오진하기 쉬움. 실제로 이번에 그렇게 헤맸다.
    검증법: 같은 쿼리를 2회 받아 파일이 바이트 동일한지 + `/�/` 미포함인지 확인.
- ⚠️ `.mcp.json`에 Supabase access token이 평문 저장됨 → git에 커밋 금지 (`.gitignore` 확인)
- 연결되면 `mcp__supabase__*` 도구로 SQL 직접 실행 가능 (Supabase 대시보드 불필요)

### Supabase 프로젝트
```
Project Ref : hqyvkyflakhuvethrstw
URL         : https://hqyvkyflakhuvethrstw.supabase.co
Anon Key    : sb_publishable_phZGH7odPTBoB4z8FQF_4A_mO2ltQ6J   # 공개돼도 무해 — RLS가 to authenticated
공용 계정   : 1226cjw@gmail.com  (비밀번호는 코드·문서·커밋 어디에도 두지 않는다)
```
이 Supabase 프로젝트는 2026-12-23까지 휴양림 앱과 공유했다. 휴양림 폐기 때 그쪽 표
(`forests`·`rules`·`favorites`·`policy_snapshots`)를 지워 지금 `public` 스키마엔 가계부 표만 있다.

---

## 파일 구조

```
Our_Budget/
├── public/
│   └── index.html       # 앱 전체 (HTML + CSS + JS 단일 파일) — 유일한 배포 산출물
├── wrangler.jsonc       # 배포 설정. assets.directory = "./public" ← 배포 범위를 이 폴더로 한정
├── scripts/             # 검증·운영 스크립트 (배포 안 됨)
│   ├── lib_auth.js      #   공용 계정 로그인 헬퍼 (BUDGET_PW 환경변수)
│   ├── dump.js          #   전량 덤프 → _backup/<날짜>.json
│   ├── verify_rls.js    #   anon이 막혔는가 (외부에서)
│   ├── verify_login.js  #   로그인 세션은 읽히는가 (반대편)
│   ├── check_assets.js  #   배포본에 앱 외 파일이 서빙되는가
│   ├── check_authgate.js#   로그인 게이트 배선이 소스에 들어갔는가
│   ├── check_live.js    #   배포본이 커밋한 것과 동일한가 (sha256)
│   ├── shot_auth.js     #   헤드리스 렌더 확인
│   ├── measure_load.js  #   초기 로딩 '구조' 회귀 검사 (폰트·바이트·라이브러리 수 — 아래 기준선 표를 재현)
│   ├── measure_timeline.js # 첫 화면까지를 구간 분해 (HTML→supabase-js→DCL→첫 DB 요청→응답→렌더)
│   ├── test_head.js     #   <head> 검사 — 태그 순서·폰트 비블로킹·CDN 버전 고정·바깥 라이브러리는 supabase-js 하나
│   ├── check_theme.js   #   디자인 계약 검사 (토큰·금지패턴·고아클래스·차트규칙) ← 아래 '디자인' 절
│   ├── shot_theme.js    #   라이트/다크 × 전 화면 렌더 캡처 + 대비 실측 (가짜 DB, 실서비스 안 건드림)
│   ├── lib_mock.js      #   가짜 supabase 클라이언트 + 합성 데이터(브라우저 검사용 — 쓰기는 메모리에만, 시트 백업 주소는 막는다), 가짜 <select>(단위테스트용)
│   ├── lib_app.js       #   앱 스크립트를 가짜 DB·DOM에 얹어 node에서 돌리는 도우미 (test_optimistic·test_ledger·test_home·test_analysis·test_report 등 공용)
│   ├── test_look.js     #   화면 색 — 브라우저가 강제로 어둡게 칠할 때도 우리 다크가 나오는가, 설정의 자동·밝게·어둡게
│   ├── test_date_field.js # 날짜 필드(투명 네이티브 입력 + 직접 그린 표시) 기능 검증
│   ├── test_boot_cache.js # 스냅샷 캐시 + 부분 로드 가드 (브라우저 불필요, ~1초)
│   ├── test_period.js   #   주기 판정 불변식 (멤버별 시작일·타임스탬프 판정 동치)
│   ├── test_net.js      #   순액 집계(한도 limitUsage · 분석 netSplit) 계약 — 순수익 불변식
│   ├── test_tax.js      #   연말정산 연환산(경과 일수)·총급여 추정·현금영수증 + 한도 초과 판정(limState)
│   ├── test_optimistic.js # 저장 직후 즉시 반영 — 왕복 1회·DB 정렬 일치·응답 역전·불필요 재렌더 + 저장하고 계속·복사·삭제
│   ├── test_ledger.js   #   내역·계좌 — 이동 짝 찾기·한 줄·수정, 삭제 되돌리기, 잔액 맞추기, 모든 집계에서 조정 제외
│   ├── test_input_habit.js # 입력 시트 — 자주 쓰는 순·미리 안 고름·단골 계좌·자주 쓰는 내역·입력칸 16px
│   ├── test_samepoint.js # '같은 시점' 비교 — 진행 중 주기를 다 찬 주기와 비교하지 않는가
│   ├── test_analysis.js #   분석·연말정산·설정 — 분석 숫자=홈 숫자, 비교 보류, 컸던 지출, 연말정산 상태별 결론, 설정 목록과 하위 화면
│   ├── test_report.js   #   월간 리포트 — 그림의 숫자=facts의 숫자, 긴 글 접기, 짚을 점·제안 행, 덜 적은 주기·큰 입금 안내
│   ├── test_home.js     #   홈·예산 — 누적 선=예산=분석 합계, 하루 금액, 챙길 것, 한도 제안·되돌리기, 돌아오면 자동 갱신
│   ├── test_fixed.js    #   고정 지출 — 나갈 날·기록 짝짓기·홈에서 미리 빼기·등록 후보·시트 저장과 되돌리기·표가 없을 때
│   ├── test_budget.js   #   부부 예산·기간별 예산 — 월/분기/반기/년 합산, 따로 정하기와 되돌리기, 공용비, 표가 없을 때
│   ├── test_limit_view.js # 예산 화면의 한도 — 오늘 눈금·속도 경고·접힌 입력칸 + 진입 모션 1회
│   ├── perf_logic.js    #   계산 성능 — 행 수를 늘려가며 집계·렌더 비용과 '차수'를 잰다
│   ├── audit_ux.js      #   UX 실측 — 실제 터치 영역·라벨·키보드 접근·글자 크기·요소 겹침 (가짜 DB)
│   ├── test_ui_flow.js  #   실제 좌표로 눌러보기 — 한도 펼쳐 저장·홈 선 짚기·한도 제안 끄기·고정 지출 기록과 추가·행 탭=수정·삭제→되돌리기·이동 수정·잔액 맞추기·이어 적기 3번·안내가 시트 위에·키보드·분석 줄과 달 누르기·결제수단 구분
│   ├── test_back_nav.js #   뒤로가기 = 이전 탭 · 레이어 먼저 닫기 · 설정 하위 화면 · 바닥 안내 · 로그인 게이트 (실브라우저, 가짜 DB)
│   ├── monthly_report.js #  월간 리포트 — due·facts·save·list (예약 작업용, docs/monthly-report.md)
│   └── poll_deploy.js   #   배포 반영 폴링
├── docs/superpowers/    # 스펙·플랜 (배포 안 됨)
├── backup_appscript.gs  # 구글 시트 백업용 GAS 코드 (참고용, 배포는 Apps Script에 수동 반영)
└── CLAUDE.md            # 이 파일
# (git 미추적: PROGRESS.md, insert_master.ps1, .mcp.json, _backup/ — 커밋 대상 아님)
```

⚠️ **배포되는 것은 `public/` 안뿐이다.** 예전엔 `assets.directory: "."`라 리포 루트가 통째로 서빙돼
`/CLAUDE.md`(anon key·GAS URL 포함)와 `/.git/**`이 공개돼 있었다(2026-08-07 차단).
새 파일을 추가할 땐 **공개돼도 되는가**를 먼저 판단하고, 앱 자산일 때만 `public/`에 둘 것.
검증: `node scripts/check_assets.js` — 앱 외 경로가 404인지, `/`가 200인지 함께 본다.

CSS · JS 모두 `public/index.html` 안에 인라인. 외부 의존성:
- ⚠️ **CDN 라이브러리는 정확한 버전으로 고정한다**(2026-10-05): 지금은 `supabase-js@2.117.2` 하나뿐이다.
  범위 URL(`@2`·무버전)은 jsdelivr 캐시가 **7일**이라 일주일마다 첫 화면 경로에서 다시 받고, 새 버전이 테스트 없이
  가족 폰에 자동 적용된다(당시 `@2`가 이미 2.117.2로 떠 있었다). 고정 URL은 **1년 `immutable`** — 바이트 동일함을 확인하고 바꿨다.
  올릴 땐 버전 문자열만 바꾸면 된다. `test_head.js`가 범위 버전으로 돌아가면 FAIL 한다
- `@supabase/supabase-js` — `<head>`에 `defer`. 파싱 비차단이고 `DOMContentLoaded` 이후에만 쓰므로 안전
  (`defer`는 명세상 DOMContentLoaded **직전**에 실행이 끝나 시작 시점에 `window.supabase`가 이미 있다)
- **차트 라이브러리는 없다**(2026-12-24 chart.js 제거) — 홈의 선, 분석의 막대, 연말정산의 월별 막대를 인라인 SVG로 그린다.
  색이 CSS 토큰이라 OS 테마를 바꾸면 그림도 같이 바뀐다(캔버스는 옛 색으로 남았다).
  ⚠️ 라이브러리를 다시 들이더라도 `<head>`에 두지 말 것: `defer`는 DOMContentLoaded를 **막는다**. 앱은 그 시점에 `getSession`→`loadAll`을 시작하므로,
  2026-08-24까지 분석 탭에서만 쓰던 72KB가 **첫 DB 요청 앞에 줄을 서 있었다**. 실측으로 DCL이 chart.js 실행 시점과
  **정확히 같았다**(4G+CPU4배: supabase-js 1,159ms / chart.js 1,375ms / DCL 1,375ms / 첫 쿼리 1,381ms).
  배포본 대조 결과 앱 시작·첫 쿼리가 **각각 −273ms**, 초기 전송이 −72KB.
  `measure_load.js`의 '초기 로딩의 라이브러리는 supabase-js 하나' 검사와 `test_head.js`가 재발을 잡는다.
- ⚠️ **`<head>`의 네트워크 태그(preconnect·폰트 `<link>`·`<script>`)는 `apple-touch-icon`보다 앞에 둘 것.**
  그 아이콘이 base64 **26KB짜리 한 줄**이라 뒤에 두면 preload 스캐너의 CDN 발견이 27,652바이트 뒤로 밀린다.
  `test_head.js`가 이 순서를 검사한다.
- **`preconnect`는 CDN과 DB 둘 다** (`cdn.jsdelivr.net`, `hqyvkyflakhuvethrstw.supabase.co`).
  첫 쿼리는 DCL 직후에 나가는데 그때 핸드셰이크를 처음부터 하면 실측 TCP 275ms·TLS 288ms를 그 자리에서 쓴다.
  적용 여부 판정법: 첫 supabase 요청의 `response.timing.connectStart`가 **`-1`이면 재사용(성공)**,
  실제 값이면 그 자리 핸드셰이크(실패) — preconnect 줄만 뺀 사본과 대조해 확인했다.
- 글꼴은 **Pretendard 하나**(가변 글꼴의 유니코드 조각 `pretendardvariable-dynamic-subset`, jsdelivr `<link>`, 정확한 버전). 제목과 본문을 다른 글꼴로 나누지 말 것 — 2026-12-26에 Black Han Sans + IBM Plex 로 배포했다가 "구닥다리 같다"는 말을 들었다
  - 마지막 줄에 한 낱말만 남지 않게 결론은 `text-wrap:balance`, 설명은 `pretty`
  - 굵기는 라이트 700까지, 다크 500까지. 가변 글꼴이라 600도 600으로 그려진다
  - ⚠️ CSS `@import`로 되돌리면 직렬·렌더블로킹이 됨(금지). Google Fonts `<link>`도 넣지 말 것(렌더블로킹 CSS가 커서 첫 화면이 늦어진다)
  - ⚠️ **`media="print" onload="this.media='all'"`를 지우고 `rel="stylesheet"` 단독으로 되돌리지 말 것**(2026-08-30).
    이 CSS는 렌더블로킹이라 **첫 픽셀이 jsdelivr 왕복 뒤로 밀려 있었다** — chart.js와 똑같은 모양의 문제였다
    (겉모습에만 쓰는 리소스가 첫 화면 앞에 줄을 선다). 교대 A/B N=6·4G+CPU4배 실측 **FCP −444ms · DCL −268ms**.
    시각적으로 잃는 게 없는 이유: 이 CSS의 `@font-face` **92개가 전부 `font-display:swap`**이라
    폴백으로 먼저 그렸다가 교체되는 깜빡임은 *지금도 이미* 일어난다. 바이트·요청 수도 동일(494KB/12개),
    폰트 92개 전부 로드됨을 실측 확인. `<noscript>` 폴백은 `onload`가 안 도는 환경용이니 같이 두 것.
    `test_head.js`가 두 조각(비블로킹 배선·noscript 폴백)을 각각 검사한다.
  - ✗ **반증된 대안**: supabase-js `<script>`를 폰트 `<link>` 앞으로 옮기는 것은 **효과가 없다**(같은 실험에서 +18ms).
    "보류 중인 스타일시트가 뒤따르는 스크립트를 막는다"는 그럴듯한 설명이지만 실측이 기각했다 — 다시 시도하지 말 것

**초기 로딩 기준선** — 재측정: `node scripts/measure_load.js [--4g]` (구조 검사) ·
`node scripts/measure_timeline.js [--4g]` (구간 분해)

> 💡 **배포 전에 재려면 URL 인자를 준다**: `measure_load.js`는 기본이 배포본이라 그냥 돌리면 *옛 버전*을
> 잰다. `public/`을 로컬 정적 서버로 띄우고 `node scripts/measure_load.js http://127.0.0.1:8787/`.
> 개편 전/후를 비교할 땐 `git show <커밋>:public/index.html`을 다른 포트에 띄워 **같은 방법으로** 잰다 —
> 2026-08-24에 "총 바이트가 왜 늘었지"를 이 방법으로 25KB짜리 폰트 서브셋 1개로 특정했다.
> ⚠️ 로컬 서버는 gzip을 안 하므로 **절대값이 배포본 표와 다르다**(로컬 ~500KB ↔ 배포 ~384KB).
> 로컬 수치는 *같은 방법끼리의 비교*에만 쓸 것. 디자인 전면 개편(2026-08-24)의 결과는
> 같은 방법 기준 **505KB → 491KB**(아이콘 −23KB, 주석 +9KB)로 늘지 않았다.
(2026-08-30 배포본 실측, 콜드 캐시, **N=5 교대 중앙값**. Edge 헤드리스+CDP 워터폴):

| | 앱 시작(DCL) | FCP | 총 바이트 |
|---|---|---|---|
| 데스크톱 | 477ms | 268ms | 369KB |
| 4G+CPU4배 | 781ms | 572ms | 369KB |

> 직전 기준선(2026-08-24)은 데스크톱 730/752ms · 4G 1,102/1,128ms · 384KB였다.
> FCP가 크게 내려온 것은 **폰트 CSS를 렌더 블로킹에서 뺀 것**이 원인이다(위 Pretendard 절).
> 인과 판정법(1회 측정으로도 가능): `measure_timeline.js`에서 **FCP가 폰트 조각 시작보다 앞**이면 적용된 것이다 —
> 고치기 전엔 FCP 1,268ms가 폰트 CSS 완료(1,174ms) *뒤*였고, 지금은 FCP 292ms가 폰트 조각 시작(448ms) *앞*이다.
> ⚠️ **개별 수치는 여전히 1회로 믿지 말 것** — 이 표를 낼 때도 같은 배포본에서 데스크톱 DCL이 351~1,595ms로 흔들렸다.
> 중앙값이라 표는 쓸 만하지만, `measure_load.js`의 시간 검사 FAIL은 한 번 더 돌려보고 판단할 것.

> ⚠️ **DCL을 기준선으로 삼는 것만으로는 부족하다.** 2026-08-15에 폰트 3.15MB→244KB, 시작점을 `load`→DCL로
> 옮겨 DCL을 크게 줄였는데 사용자 체감은 "그대로"였다. 사용자가 기다리는 건 **'앱이 시작한 시점'이 아니라
> '데이터가 보이는 시점'**이고, 그 사이에 세션 확인 → 6쿼리 → 렌더가 더 있기 때문이다.
> 그래서 `measure_timeline.js`가 생겼다 — HTML 도착 / supabase-js 실행 / DCL / FCP / **첫 DB 요청 발사** /
> DB 응답 완료 / 첫 렌더를 나눠 찍는다. 성능 얘기는 이 표로 할 것.
>
> **첫 화면까지의 크리티컬 패스는 서로 다른 3개 호스트로 가는 직렬 왕복이다:**
> `workers.dev`(HTML) → `cdn.jsdelivr.net`(supabase-js) → `supabase.co`(토큰 갱신 + 6쿼리).
> 하나라도 크리티컬 패스에 불필요하게 얹히면 그만큼 데이터가 늦는다(chart.js가 그랬다).
>
> - **`getSession()`은 토큰이 만료됐으면 갱신 왕복을 `await` 한다** (supabase-js `__loadSession` → `_callRefreshToken`).
>   액세스 토큰 기본 수명이 1시간이라 **하루 만에 처음 여는 경우는 거의 항상 여기에 걸린다.**
>   "처음엔 느리고 새로고침하면 빠르다"의 절반이 이것 — 나머지 절반은 HTML·CDN·폰트가 디스크 캐시에서 오는 것.
>   ⚠️ 이걸 우회하려고 인라인 스크립트에서 직접 refresh를 치지 말 것 — Supabase는 **refresh token을 회전**시키므로
>   supabase-js 바깥에서 갱신하고 저장 포맷을 어긋나게 쓰면 가족 전체가 로그아웃된다.
> - ⚠️ **이 표는 인도에서 잰 값이다. 가족이 쓰는 한국 경로가 아니다**(2026-09-01 판명).
>   `curl -s https://cloudflare.com/cdn-cgi/trace` → `loc=IN` / `colo=MAA`.
>   예전엔 이 MAA·LAX를 "Cloudflare가 한국 밖 PoP로 보낸다"고 적어놨는데 **오독이었다** —
>   PoP가 먼 게 아니라 **측정 PC가 인도**다(TCP 핸드셰이크 29ms로 확인. 한국→첸나이면 100ms 이상이어야 한다).
>   **성능 결론을 내기 전에 `loc=`부터 확인할 것.** 여기서 좋게 나오는 구간이 가족에겐 가장 비쌀 수 있다.
> - ⚠️ **Supabase 원본은 서울이 아니라 싱가포르(`ap-southeast-1`)다.**
>   판정법: `nslookup db.hqyvkyflakhuvethrstw.supabase.co` → `2406:da18:…` 를
>   AWS `ip-ranges.json`의 `ipv6_prefixes`와 대조. 옛 문서의 "ICN(서울)"은 **API 앞단 Cloudflare 엣지 코드**를
>   Postgres 리전으로 오독한 것이다 — `cf-ray` 접미사는 리전이 아니다.
>   인도→싱가포르는 가깝고 한국→싱가포르는 그 2배쯤이라, **DB 왕복이 가족 체감의 지배 항목**이다
>   (2026-08-31 사용자 보고: 한국에서 2~3초).
> - HTML은 브로틀리로 63KB까지 줄어 있고(`content-encoding: br`) `cache-control: max-age=0, must-revalidate`라 매번 재검증 왕복이 있다.
>   PoP는 고정이 아니다 — `curl -sI <배포URL> | grep -i cf-ray`로 그때그때 확인(콜드 TTFB 145~560ms).
>
> 회귀 의심 시: 총 바이트가 1MB를 넘거나 DCL이 load에 가까워지면 폰트/시작점을 먼저 볼 것.
> `measure_load.js`가 그 판정을 대신한다 — **시간이 아니라 구조를 검사**한다(총 바이트 1MB 미만 /
> Pretendard가 dynamic-subset인가 / Google Fonts가 되살아났는가 / 초기 로딩의 라이브러리가 supabase-js 하나인가).
> 시간은 환경 편차가 커서 기준선의 2배까지만 본다.
> 통제 실험은 `--block='<패턴>'`(그 리소스만 빼고 재측정). 회귀본에 대고 FAIL이 나는 것까지 확인해 뒀다.
> ⚠️ **개선 전/후 비교는 1회 측정으로 하지 말 것.** CDN 응답 편차만으로 같은 파일의 DCL이 217~1,166ms까지
> 흔들린다(실측). 두 버전을 **교대로** N회씩 돌려 중앙값으로 볼 것 — 한쪽을 몰아 돌리면 그 시간대의
> 네트워크 상태가 통째로 한쪽 편을 든다. 실제로 단일 런 비교에서 "1,419ms→304ms"라는 가짜 개선을 봤다.

**데이터가 늘 때** (2026-08-15 실측, 실제 DB 분포로 합성한 행 기준):
- **전송량은 문제가 아니다** — gzip이 11배 먹는다(카테고리·계좌가 반복되는 데이터라). 515건 10KB / 5,000건 92KB / 10,000건 183KB
- **집계 함수는 전부 O(n)** — 10,000건에서도 데스크톱 기준 주기 버킷팅 29ms, 분류 집계 0.8ms, 연말정산 0.4ms, 짝없는이동 1.6ms. 이차 복잡도 없음
- **급소는 내역 '전체'의 DOM 주입**이었다(행당 노드 16개). CPU 4배 스로틀 · 동일 시나리오 비교:

  | 표시 행 수 | 개선 전 | 개선 후 | 노드 수 |
  |---|---|---|---|
  | 379행 (오늘) | 1,406~1,468ms | 771~991ms | 6,300 → 2,521 |
  | 3,718행 | 11,692ms | 668ms | 61,493 → 2,521 |
  | 7,473행 | (추정 24초) | 647ms | → 2,521 |

  점진 렌더링이라 **첫 화면 비용이 행 수와 무관하게 고정**된다. 기본 화면(이번 주기, 28건)은 청크에 다 들어가
  감시자조차 안 생기므로 개선 전후가 완전히 동일하다(실측으로 확인).
- `cdn.jsdelivr.net`·`fonts.gstatic.com` `preconnect`로 연결 핸드셰이크 선점
- 숫자 포맷 `comma()`는 `Intl.NumberFormat` 인스턴스 1회 캐시 재사용(렌더당 수백 회 호출 — 매 호출 `toLocaleString` 금지)

**계산 성능 기준선** — 재측정: `node scripts/perf_logic.js [--max=40000] [--reps=7]`
(2026-09-01, 데스크톱 · 반복 중앙값 · ms. **폰은 대략 4배**. 절대값보다 **차수**를 볼 것)

| | 629행(오늘) | 10,000행 | 40,000행 | 차수 | (개선 전 40,000행) |
|---|---|---|---|---|---|
| `bucketByPeriod`(6주기) | 0.13 | 1.5 | 11 | O(n) | 247 |
| `scoped()`(이번주기·전체멤버) | 0.08 | 0.6 | 5.0 | O(n) | 45 |
| `viewAnalysis` | 0.74 | 1.3 | 10 | O(n) | 130 |
| `render(내역)` 기본 화면 | 0.14 | 0.6 | 5.6 | O(n) | 58 |
| `viewHome` · `viewBudget` (2026-12-23) | 1~2 | 3 | 25 | O(n) | — |
| `aggCat` · `taxCalc` · `orphanTransfers` | <0.2 | ~1 | ~4 | O(n) | 같음 |
| `listResultsHtml`(검색) | 1.3 | 8.2 | 35 | O(n) | 같음 |
| `saveSnapshot` / `readSnapshot` | 0.7 | 13 | 66 / — | O(n) | 같음 |

- **이차 복잡도는 없다**(629→40,000행 전 구간 확인). 40,000행에서도 폰 근사(×4)로 200ms를 넘는 항목이 없다.
- **2026-09-01 개선**: 주기 판정을 문자열 파싱에서 타임스탬프 비교로 바꿔 집계가 **11~22배** 빨라졌다.
  옛 `inPeriod(r.date, p)`는 행마다 주기 수만큼 `parseDate`(=`new Date(문자열)`)를 돌렸다 —
  40,000행·6주기면 14만 번. 지금은 `applyLoad`의 `stampRows()`가 행당 `_t`(숫자)를 한 번 심고
  `inPeriodRow(r,p)`가 `p.sT`·`p.eT`와 숫자로만 비교한다.
  - ⚠️ **`inPeriod(문자열, p)`로 되돌리지 말 것.** 결과는 같지만 비용이 돌아온다.
    문자열판은 `test_period.js`의 **참조 구현**으로만 남겨둔 것이다(둘이 같은 답을 내는지 대조).
  - ⚠️ `rowTime()`의 `_t` 폴백을 지우지 말 것 — 캐시 밖에서 만든 임시 행 객체가 조용히 전부 탈락한다
    (`test_period.js`가 이 변이로 6건 FAIL 한다).
  - ⚠️ `billingPeriod()`의 `sT`·`eT`는 `start`·`end`와 **같은 경계의 숫자판**이다. 한쪽만 고치면 갈린다.
- **스냅샷이 `SNAP_MAX`(2MB, ≈9,400행)를 넘으면** 포기하지 않고 **최근 70일(`RECENT_DAYS`)만 담고 `partial:true`**를 단다.
  `bootFromSnapshot`이 그 표시를 보고 `ROWS_PARTIAL`을 켜므로 `needsFullRows()` 가드가 그대로 걸린다 —
  잘린 데이터로 잔액·공제액이 계산되는 일은 없다.
  ⚠️ 예전엔 그냥 `return false`였는데, 그러면 한도를 넘는 날부터 첫 화면이 다시 2~3초로 돌아가면서
  **화면에도 로그에도 단서가 없다**. 조용한 퇴화가 제일 나쁘다.
- `saveSnapshot`은 **마지막 렌더 뒤 idle에서** 부른다(40,000행 직렬화 66ms이 렌더 앞에 끼면 안 된다).
- ⚠️ `perf_logic.js`는 케이스마다 화면 상태를 초기화한다. 안 하면 앞 케이스의 `memberFilter`가 남아
  다음 케이스가 절반의 행만 처리하고 **조용히 작게** 나온다(실제로 `viewAnalysis`가 자기 안의
  `bucketByPeriod`보다 싸게 나와서 발견했다 — 수치가 서로 모순되면 하네스를 먼저 의심할 것).

웹 아이콘도 인라인: `<head>`에 SVG 파비콘(data URI) + `apple-touch-icon`(120×120 PNG base64, 헤드리스 캔버스로 생성) + `theme-color`(라이트/다크 2개, `media` 속성으로 분기)·standalone 메타. 별도 이미지 파일 없음 — 아이콘 교체 시 data URI를 다시 생성해 갈아끼울 것.
현재 아이콘은 **잉크 배경 + 흰 ₩ 획**이라 2,113바이트다 — 옛 이모지 PNG는 26KB였다. 이모지를 아이콘으로 되돌리면 그 23KB가 돌아온다.
재생성법: canvas에 그린 뒤 `toDataURL()`을 `document.body.textContent`로 출력하는 임시 HTML을 Write 도구로 만들고 `chrome --headless=new --dump-dom --virtual-time-budget=4000 file:///<절대경로>`로 덤프해서 추출 (Node에 이미지 라이브러리 불필요).
크기 주의: 이모지 PNG는 180px ≈ 57KB로 큼 → 120px로 생성(≈26KB)해 iOS가 확대하게 두는 게 절충안. ₩ 글리프+그림자는 오히려 더 커짐(blur가 압축 방해).

---

## DB 스키마

**전체 정의(컬럼·제약, `app_settings` 키 목록, upsert 계약 표, RLS SQL, 삭제된 뷰 경위) → [`docs/schema.md`](docs/schema.md)**
스키마 실물은 `mcp__supabase__list_tables` 로 실측 가능 — 문서와 어긋나면 DB가 정답이다.

테이블 6개: `members` · `transactions` · `category_limits` · `master_data` · `tax_map` · `app_settings`
+ `fixed_expenses`(고정 지출, 2026-12-24 — 설치 SQL은 `FIXED_DDL`, `test_fixed.js`가 `docs/schema.md`와 대조한다)
+ `budgets`(부부 예산과 기간별 예산, 2026-12-26 — 설치 SQL은 `BUDGETS_DDL`, `test_budget.js`가 `docs/schema.md`와 대조한다. **표가 없어도 앱은 돈다**)
+ `monthly_reports`(월간 리포트, 2026-11-25 — 설치 SQL은 `REPORTS_DDL`, 아래 '월간 리포트' 절)

### 어기면 조용히 깨지는 것들 (여기 남긴 이유)
- ⚠️ `transactions.type` CHECK 에 **`'이동'` 은 없다** — `saveTransfer()` 가 `지출`+`입금` 2건으로 풀고
  `category='계좌간 이동'` 으로 구분한다. '이동' 을 type 으로 저장하게 '단순화' 하면 insert 가 통째로 실패한다.
- ⚠️ `transactions.category`·`account` 는 NOT NULL — `saveEntry()` 의 필수 검증을 없애면 토스트 대신 DB 오류가 뜬다(둘은 같이 움직인다).
- ⚠️ `category_limits` 에 **`UNIQUE(category)` 단독 제약을 다시 만들지 말 것** (멤버별 한도를 막던 버그, 2026-06 제거).
- ⚠️ `tax_map` 의 설치 SQL 은 **앱 안에도 있다**(`public/index.html` 의 `TAX_MAP_DDL`). 스키마·RLS 를 고치면 **그쪽도 같이** 고칠 것 —
  2026-08-07 에 앱 DDL 만 옛 정책으로 남아, 실행됐다면 방금 닫은 구멍을 앱이 스스로 다시 열 뻔했다.
- ⚠️ RLS 는 **정책 + `revoke` 두 짝**이다. `to authenticated` 로 좁히고 `revoke` 를 빠뜨리면 anon 에게 `200 []` 가 가고,
  차단된 것처럼 보이지만 테이블 존재와 컬럼 구조는 그대로 샌다.
- ⚠️ **새 뷰는 반드시 `security_invoker=on`.** 옛 뷰 3개(`v_account_balance`·`v_limit_usage`·`v_period_category`)는
  RLS 를 우회해 anon 에게 잔액이 새던 경로라 2026-08-14 에 삭제됐다 — 이제 **404 가 정상**이고 `verify_rls.js` 가 재생성을 감시한다.
- ⚠️ **주기 집계의 유일한 기준은 앱의 `bucketByPeriod`/`billingPeriod` 다.** DB 에 '편한 집계 뷰' 를 다시 만들면
  멤버별 시작일(`app_settings.billing_start_*`)을 놓쳐 같은 버그가 재생산된다.
- ⚠️ `upsert(..., {onConflict:"…"})` 는 **그 이름의 유니크 제약이 DB 에 실재해야** 동작한다. 없으면 저장이 `dbErr` 토스트 한 줄로 끝나
  원인이 안 보인다 (현재 4곳 전부 대응 확인 — 대조표는 `docs/schema.md`).

### 검증 짝 (둘 다 통과해야 끝난 것)
- `node scripts/verify_rls.js` — anon 이 막혔는가 (기대: 가계부 401, 삭제된 뷰 404)
- `node scripts/verify_login.js` (`BUDGET_PW` 필요) — 로그인 세션은 읽히는가 + 덤프 건수 대조

---

## 앱 구조 (JS)

### 전역 상태
```js
FAMILY_EMAIL   // (상수) 가족 공용 계정 이메일. 비밀번호는 앱 어디에도 없다 — 사용자가 입력해 Supabase가 검증
MEMBERS        // string[]  — DB에서 로드
ROWS           // 거래내역 전체
ROWS_PARTIAL   // ROWS가 최근 70일(RECENT_DAYS)치뿐인 상태(1차 로드). needsFullRows()가 창 밖 화면을 막는다
LIMITS         // { 멤버: { 카테고리: 금액 } } — 개인의 매달 예산(category_limits)
BUDGETS        // { '전체'|멤버: { 기간: { 카테고리: 금액 } } } — 기간 '' = 매달, m2026-12·q2026-4·h2026-2·y2026 = 그 기간만. budSet()으로만 바꾼다
BUD_STATE      // budgets 표: wait(아직 안 옴) | ready | missing(표 없음 → 설치 안내) | error
MASTER         // { 멤버: { categories, methods, accounts } }
BILLING_STARTS // { 멤버: 시작일 } — app_settings에서 로드
DEVICE_USER    // 이 기기의 기본 사용자 (localStorage, 없으면 null)
USER_ICONS     // { 카테고리: 이모지 } — app_settings의 cat_icon_* (icon() 헬퍼가 CAT_ICON보다 우선 사용)
WARN_TH        // 한도 경고 임계값 % (app_settings.warn_threshold, 기본 80)
AN_PERIODS     // (상수 3) 분석 화면이 보는 주기 수. 옛 설정값 app_settings.analysis_periods 는 DB에 남아 있어도 읽지 않는다
MTMAP          // { 멤버: { 결제수단: kind } } — tax_map(type='method')
CTMAP          // { 멤버: { 카테고리: kind } } — tax_map(type='category'), 소득 판정
TAX_READY      // tax_map 테이블 존재 여부. false면 연말정산이 설치 안내를 띄움
TY_SALARY      // { 멤버: 총급여 수동값 } — app_settings의 ty_salary_*
FIXED          // 고정 지출 행 — setFixed()로만 바꾼다. 
FIXED_READY    // 고정 지출을 받았는가. false면 그 시트만 설치 안내·재시도를 띄우고 홈은 그대로 돈다
fix            // 열려 있는 고정 지출 시트 {m, form, cands} (닫히면 null)
loadWarn       // string[] 부분 로드 실패 테이블 이름 — warnBanner()가 모든 탭 상단에 노출

tab          // 현재 화면: home | list | budget | analysis | acct (하단 탭) | master (헤더 오른쪽 버튼)
scope        // 'current' | 'all' | 'range'(예산의 분기·반기·년에서 넘어온 범위 — listRange {M0,N,label})
budUnit      // 예산의 기간 단위 m|q|h|y. 월은 periodOffset, 나머지는 budAt(0 이하)으로 옮긴다
homeView     // 홈: cal 달력 | list 목록. homeDay = 달력에서 고른 날(null = 오늘)
listBy       // 내역 묶기: day | category | method. listOpen = 펼친 묶음
periodOffset // 내역·예산 탭 주기 탐색: 0=이번 주기, -1=한 주기 전 … (◀▶로 이동, 0 초과 불가)
memberFilter // 홈·내역·예산·분석·계좌 공통 멤버 필터 ('전체' 포함)
searchQ      // 내역 탭 검색어 (메모·카테고리·계좌·결제수단·멤버 부분일치)
catBy        // 예산 탭 집계 기준: 'category' | 'method' — aggCat(rs, field)가 키 필드로 사용, 빈 결제수단은 '미지정'
budOpen      // 예산 탭에서 펼친 행(카테고리·결제수단 이름) — 한 번에 하나, null이면 다 접힘
masterMember // 설정의 카테고리·결제수단·계좌 화면이 보여주는 멤버
setView      // 설정의 하위 화면(SET_VIEWS 의 키), null이면 목록. 탭과 함께 goTab()·뒤로가기로만 바뀐다
_setUp       // 지금 하위 화면을 목록에서 열었는가 → '‹ 설정'이 뒤로가기와 같은 일을 할지 정한다
anView       // 분석 탭 세그먼트: 'spend'(지출) | 'tax'(연말정산) | 'report'(월간 리포트)
tyOpen       // 연말정산에서 펼친 칸 {how, mon, note} — 다시 그려도 펼쳐져 있게
tyMon        // 월별 막대에서 고른 달(0부터), null이면 이번 달. 사람을 바꾸면 초기화
tyMember     // 연말정산 전용 멤버 ('전체' 없음 — 각자 총급여·25% 문턱이 달라 합산이 무의미)
memberVal    // 입력 시트의 '누가' 선택값
```

### 기기별 기본 사용자 (DEVICE_USER)
기기마다 기본 사용자를 기억하는 방식. `localStorage["ourbudget.deviceUser"]`에 멤버명 저장.
> 로그인은 **가족 공용 계정 1개**라 '정우냐 지현이냐'를 인증이 구분해주지 않는다 —
> 앱 안의 사람 구분은 예전 그대로 이 값이 맡는다. 로그인 게이트와 서로 대체 관계가 아니다.
- 최초 접속 시 "이 폰은 누가 쓰나요?" 모달 1회 표시
- 설정 → 사용자에서 변경 (멤버 / 공용)
- 정해지면 입력 시트 '누가', `memberFilter`·`masterMember` 기본값이 그 사람으로 맞춰짐 (`defMember()`)
- '공용' 선택 시 기존처럼 `MEMBERS[0]` 기본 + `memberFilter='전체'`

### 로그인 게이트 (2026-08-07)
Supabase Auth 공유 계정 1개. Worker 프록시도, 자체 인증 코드도 만들지 않았다 —
`supabase-js`가 세션·토큰 갱신을, Supabase가 레이트리밋을 처리한다. `sb.from(...)` 호출부는 그대로다.

- **시작 흐름**: `DOMContentLoaded` 핸들러가 **저장된 세션이 있으면 캐시부터 그리고**(`hasStoredSession()`→`bootFromSnapshot()`,
  위 '첫 화면' 절), 그다음 `getSession()`으로 분기 → 세션 없으면 캐시를 지우고 `showAuth()`하고 **끝**
  (`loadAll()`을 호출하지 않는다), 있으면 `startApp()`이 기존 초기화(로드·렌더·기기사용자 모달)를 그대로 수행
  - ⚠️ 캐시 렌더는 **세션 '존재'만 보고** 그린다(유효성은 그 뒤 `getSession()`이 확인). 로그아웃 상태에선 안 그린다 —
    `check_authgate.js`가 `if(hasStoredSession()) bootFromSnapshot()` 형태를 강제한다
  - ⚠️ **`window.onload`로 되돌리지 말 것**(2026-08-15). `load`는 폰트·이미지까지 다 기다리므로 첫 DB 요청이
    폰트 다운로드 뒤에 줄을 선다 — 실측으로 앱 시작이 데스크톱 **+817ms**, 4G **+3,164ms** 늦었다.
    `check_authgate.js`가 `window.onload =` 대입을 금지 항목으로 잡는다(주석 속 언급은 오탐이라 `=`까지 봐야 한다)
- 세션은 `localStorage["ourbudget.auth"]`에 유지(`persistSession`·`autoRefreshToken`) → 한 번 로그인하면 다시 안 묻는다
- `onAuthStateChange`의 `SIGNED_OUT`에서 `showAuth()`로 복귀. **이게 없으면 세션 만료 시 빨간 '데이터 연결 오류' 카드가 떠서
  원인을 RLS 문제로 오도한다** — 인증 실패는 로드 실패와 다른 화면이어야 한다. 같은 이유로 `loadAll` 실패는 `isAuthErr(e)`로 갈라 처리
- 로그인 실패 문구는 뭉뚱그린다("비밀번호가 맞지 않아요"). Supabase가 계정 존재 여부를 구분해 알려주지 않는 것과 같은 이유
- 비밀번호 변경은 **설정 탭 안에서** 가능(`openPwChange`) — 대시보드에 갈 일이 없다.
  ⚠️ `updateUser` 전에 **현재 비밀번호를 `signInWithPassword`로 다시 확인**한다.
  세션만으로 바꾸게 두면 폰을 주운 사람이 비밀번호를 바꿔 **가족 전체를 잠가버린다** — 데이터 열람보다 나쁜 결과다. 이 확인을 제거하지 말 것
- 숨김 username input은 `display:none`이 아니라 화면 밖으로 보낸다 — `display:none`이면 비밀번호 관리자가 폼을 인식하지 못한다
- 배선 검증: `node scripts/check_authgate.js` (소스에 조각이 실제로 들어갔는지 정규식 대조)

### 첫 화면 — 스냅샷 캐시 + 2단 로드 (2026-09-01)

**왜**: 폰트·chart.js 최적화는 전부 *정적 자산* 구간이었다. 정작 사용자가 기다리는 건
`getSession()`(만료 시 갱신 왕복) → 6쿼리 → 렌더이고, 그게 한국에서 2~3초였다.
FCP만 1,000ms→114ms로 당겨진 탓에 **스피너를 더 오래 쳐다보게 돼 "개선했는데 더 느려졌다"**는 보고가 나왔다.

- **스냅샷 캐시**: 마지막 성공 로드를 `localStorage["ourbudget.snapshot"]`에 저장.
  다음 접속 때 `hasStoredSession()`이면 `bootFromSnapshot()`으로 **`getSession()` 앞에서** 즉시 렌더.
  실측 2,045ms → **32ms**(느린 DB 흉내: 세션 1,200ms + 쿼리 800ms).
  - ⚠️ **캐시에 담는 건 '파생된 전역'이 아니라 쿼리 8종의 원본 응답이다.** 복원도 `applyLoad`를 그대로 타므로
    파생이 한 벌이고 캐시 화면과 DB 화면이 어긋날 수 없다. 전역을 직렬화하면 파생이 두 벌이 된다 — 되돌리지 말 것.
    - ⚠️ 행의 `_t`(주기 판정용 숫자)도 파생값이다. `stampRows`가 **응답 객체에 직접** 심기 때문에 그대로 직렬화하면
      원칙이 조용히 깨진다(2026-10-25까지 실제로 그랬다) → `saveSnapshot`이 빼고 담는다. 남겨두면 기기 시간대가
      바뀐 뒤(여행) 옛 시간대 경계값이 복원돼 주기 첫날 거래가 이웃 주기로 밀린다. 크기도 8% 준다. `test_boot_cache.js`가 고정
  - ⚠️ **`bootFromSnapshot()`을 `await getSession()` 뒤로 옮기지 말 것.** 앱은 멀쩡히 동작하는데
    효과만 사라진다(화면으로는 안 보이는 회귀) — `test_boot_cache.js`가 소스 순서로 잡는다.
  - ⚠️ 세션을 잃으면 **`authLost()` 하나로** 간다(캐시 삭제 → 로그인 화면). 부르는 자리: `SIGNED_OUT` · `if(!session)` ·
    `startApp`·`syncInBackground`·`refreshData`·`retryLoad`·`reloadAndRender`의 `isAuthErr` 분기. 로그아웃은 `doLogout`이 signOut 전에 지운다.
    **`showAuth()`를 직접 부르지 말 것** — 2026-10-25까지 `refreshData`·`retryLoad`가 그래서 캐시가 남았다
    (세션 만료 뒤 다음 접속에 금액이 잠깐 다시 떴다). `check_authgate.js`가 `showAuth()` 직접 호출 수(=1, authLost 안)를 센다.
  - 설정 저장(`saveBillingStart`·`saveAppSetting`·`saveIcon`)도 끝에 `syncInBackground()`를 부른다 — 안 부르면 스냅샷에
    옛 값이 남아 다음 접속의 캐시 화면이 옛 시작일로 주기를 잘랐다가 최신 데이터가 올 때 숫자가 튄다.
  - ⚠️ 예외 하나: 고정 지출·예산 표가 **없다**는 오류(`noTable`)는 실패로 치지 않고 `fix:null`·`bud:null`로 담는다. 이걸로 저장을 막으면 첫 화면이 조용히 느려진다
  - 폴백이 섞인 응답(8종 중 하나라도 error)은 **저장하지 않는다** — 다음 접속에 폴백이 '사용자가 지운 설정'처럼 보인다.
  - 재방문 시 갱신 전까지 **지난 화면(최대 몇 초 전)**이 보인다. 신선한 데이터가 도착하면 제자리에서 바뀐다.

- **2단 로드**: `loadAll(onPartial)`이 작은 표 7개 + **최근 70일** + **전량**을 한꺼번에 던지고,
  최근분이 오면 1차 렌더(`ROWS_PARTIAL=true`), 전량이 오면 2차 렌더.
  `onPartial` 없이 부르면(CRUD 후 `reloadAndRender`·`retryLoad`·`refreshData`) 전량만 기다린다 — 기존 동작 그대로.
  - 70일인 이유: 결제 주기 최대 31일 × 2 + 여유 → **이번 주기와 지난 주기가 시작일과 무관하게 항상 덮인다**.
    2026-12-23에 45일에서 늘렸다 — 첫 화면인 홈이 지난 주기의 같은 시점과 비교한다. ⚠️ 62 아래로 줄이면 홈의 비교가 조용히 틀린다
  - ⚠️ **`ROWS_PARTIAL` 동안 창 밖 숫자를 그리면 안 된다.** `needsFullRows()`가 막는 화면:
    **분석**(최근 N주기·연말정산 역년·월간 리포트의 네 주기) · **계좌**(전기간 잔액) · **내역 '전체'** · 내역·예산의 **`periodOffset<0`**.
    화면 일부만 더 옛날 기록이 필요하면 그 자리에서 `ROWS_PARTIAL`을 본다(예산 펼친 행의 최근 3주기 · 한도 제안 · 홈의 '마지막 기록 N일 전').
    여기서 하나 빠지면 반쪽 데이터로 계산된 값이 오류도 배너도 없이 '그냥 좀 적은 숫자'로 나간다 —
    이 앱에서 가장 위험한 실패 방식이다. **새 화면을 만들면 이 목록을 같이 볼 것.**
  - 지금은 이득이 작다. 이 구조의 값은 **히스토리가 늘어도 첫 화면이 안 느려지는 것**이다.

- ⚠️ `scripts/lib_mock.js`의 가짜 빌더에 **`gte`가 있어야 한다**. 앱이 새 필터 메서드를 쓰기 시작했는데
  목에 없으면 TypeError로 앱이 통째로 죽고, 목을 쓰는 검사들이 "JSON parse 실패" 같은 **엉뚱한 오류**로 떨어진다
  (2026-09-01에 `test_date_field.js`가 실제로 그렇게 깨졌다).

### 결제 주기
멤버별 시작일 설정 (`BILLING_STARTS`, 기본 매월 25일~익월 24일). `billingPeriod(member, ref)`가 해당 멤버 주기 계산 — 종료일은 '다음 시작일 하루 전'으로 산출 (시작일=1이면 같은 달 말일. 과거엔 1일 설정 시 두 달짜리 주기가 되던 버그 → 2026-07 수정, 회귀 금지).
`viewedPeriod(member)`는 여기에 `periodOffset`을 반영한 '현재 조회 중인 주기' — `scoped()`가 사용.

⚠️ **멤버마다 시작일이 다르다** (실제로 정우 25일 / 지현 21일). 그래서 여러 멤버의 행을 주기로 나눌 땐
**행마다 그 멤버의 주기**로 판정해야 한다 — 한 사람 기준으로 자르면 다른 사람의 21~24일 거래가 이웃 주기로 밀린다.
- 내역 탭 `scoped()`는 원래부터 행별 판정이었지만, 분석·분류 탭은 `MEMBERS[0]` 주기로 전원을 잘랐다
  → 같은 '이번 주기'인데 두 탭 숫자가 달랐다(2026-08 기준 지현 **24건·293만원**이 엉뚱한 주기에 잡힘). 2026-08-14 수정.
- 이제 `bucketByPeriod(rows, n, refMember)`가 그 판정을 전담한다. **주기 버킷이 필요하면 이 함수를 쓸 것** —
  `periods.map(p => rows.filter(r => inPeriod(r.date, p)))` 패턴을 다시 쓰면 같은 버그가 돌아온다.
- 인덱스 `n-1`이 각 멤버의 '이번 주기'이고, 이는 `viewedPeriod(m)`(periodOffset=0)과 일치한다(테스트로 고정).
- 라벨은 기준 멤버 것이라 집계 기준과 어긋나 보일 수 있어, `mixedPeriods()`가 참이면 화면에 '각자 주기 기준'을 명시한다.

### 주요 함수
| 함수 | 역할 |
|------|------|
| `startApp()` | 세션 확보 뒤의 시작 절차 — `loadAll`·`renderMemberSeg`·`render`·기기사용자 모달. `DOMContentLoaded` 핸들러와 `doLogin` 양쪽에서 호출 |
| `authLost()` | 세션을 잃었을 때의 **유일한** 경로 — `clearSnapshot()` 후 `showAuth()`. ⚠️`showAuth()`를 직접 부르면 캐시가 남는다(위 '첫 화면' 절) |
| `showAuth() / hideAuth()` | 로그인 오버레이 토글. `.picker-ov`를 재사용하되 ESC 핸들러에 넣지 않아 **닫히지 않는다** |
| `doLogin(ev) / doLogout()` | 공용 계정 로그인 / 로그아웃(`signOut` 후 `location.reload()`로 전역 상태를 확실히 비움) |
| `openPwChange() / doPwChange(ev)` | 설정 탭 비밀번호 변경. **현재 비밀번호를 재확인한 뒤** `updateUser` (위 '로그인 게이트' 절의 이유) |
| `isAuthErr(e)` | 인증 실패를 일반 로드 오류와 구분 (`401`·`JWT`·`PGRST301`·`Invalid Refresh Token`) — 화면 분기의 기준 |
| `loadAll(onPartial?)` | 작은 표 7개 + **최근 70일 거래** + **전량 거래**를 한꺼번에 발사. `onPartial`을 주면 최근분이 오는 즉시 1차 렌더(`ROWS_PARTIAL=true`)하고 전량이 오면 2차 렌더 + 스냅샷 저장. 안 주면 전량만 기다리고 **최근분 쿼리 자체를 안 낸다**(CRUD·↻·재시도 경로). ⚠️1차를 `await`한 뒤 2차를 시작하지 말 것 — 싱가포르 왕복이 직렬로 쌓인다. ⚠️**더 나중에 시작된 `loadAll`이 있으면 결과를 버리고 `false`**(`_loadSeq`) — 저장 직후 동기화가 연달아 돌 때 먼저 출발한 응답이 늦게 오면 방금 저장한 행이 사라진다 |
| `patchRows(add, removeIds) / syncInBackground()` | **저장 직후 즉시 반영**(2026-10-05). `saveEntry`·`saveTransfer`·`delEntry`는 insert/update가 `.select("*")`로 돌려준 행을 `ROWS`에 바로 넣어 그리고, 전체 동기화는 뒤에서 돈다(`saveLimit`은 `LIMITS`를 직접 고친다). 예전엔 저장 → 전체 재로드가 끝나야 새 행이 보여 **왕복이 2회** 직렬이었다. ⚠️`patchRows`의 정렬(`rowOrder`: 날짜↓→id↑)은 `fetchTransactions`의 `order`와 같아야 한다 — 다르면 동기화가 끝날 때 같은 날 행들이 자리를 바꿔 튄다. ⚠️동기화 결과가 로컬과 같으면(`stateSig`) 다시 그리지 않고, 검색창 입력 중엔 `#main`을 갈아끼우지 않는다(한글 조합). `test_optimistic.js`가 셋 다 고정 |
| `applyLoad(res)` | 응답 8종(고정 지출 `fix`와 예산 `bud`는 없어도 된다 — 월간 리포트는 주지 않는다) → 전역(MEMBERS·ROWS·LIMITS·MASTER·MTMAP·CTMAP·BILLING_STARTS…). **순수 변환**이라 DB에서 왔든 캐시에서 왔든 결과가 같다 — 캐시 복원이 이 함수를 그대로 타는 것이 스냅샷 설계의 핵심 |
| `saveSnapshot/readSnapshot/clearSnapshot` | 원본 응답 8종을 `localStorage`에 저장·복원·삭제. 폴백이 섞였거나 2MB 초과면 저장 안 함. 버전(`SNAP_V`) 불일치·깨진 JSON은 `null`로 떨어진다(예외 아님) |
| `hasStoredSession() / bootFromSnapshot()` | 저장된 세션 '존재' 확인 / 캐시로 첫 화면 즉시 렌더. ⚠️`await getSession()` **앞에서** 불러야 의미가 있다 |
| `needsFullRows()` | `ROWS_PARTIAL`일 때 그리면 안 되는 화면 판정 — 분석·계좌·내역'전체'·`periodOffset<0`. ⚠️새 화면 추가 시 같이 볼 것 |
| `renderKeepScroll() / applyDeviceDefaults()` | 스크롤 유지 재렌더(캐시→최신 교체가 정상 경로라 필요) / 기기사용자 보정 + 필터 기본값(`memberFilter`는 **한 번만** 덮는다) |
| `fetchTransactions()` | 거래 전량 수신 — `count:"exact"`의 전체 행 수와 실수신 건수를 대조해 모자라면 `.range()`로 이어 받는다. PostgREST `max-rows` 상한에 걸리면 **에러 없이 잘려** 모든 집계가 조용히 틀어지므로 (515행/2026-08-15 기준 미도달, 실측 712건/년 페이스 → 1,000행 돌파는 2027년 중). ⚠️**남은 페이지는 `Promise.all`로 한 번에** — 첫 응답의 `count`로 개수를 이미 알므로 순차 `await`로 왕복을 쌓지 말 것(옛 방식은 1,000행마다 왕복 1회 직렬, 10,000행이면 +9회). ⚠️`.range`는 오프셋 기반이라 받는 도중 다른 기기가 입력하면 경계에서 행이 겹친다 → **id로 중복 제거**(1건만 겹쳐도 집계가 조용히 부푼다) |
| `warnBanner()` | 부분 로드 실패(`loadWarn`) 배너 — `render()`가 모든 탭 본문 앞에 붙임 |
| `transferPairs(rows) / transferMate(r) / mergeTransfers(rows)` | **이동의 짝을 찾는 유일한 길**(2026-12-23). 같은 멤버·날짜·금액의 반대 type끼리, `PAIR_BY` 순서로(만든 시각+메모 → 만든 시각 → 메모 → 아무거나) 잇는다 / 한 행의 짝 / 출금 행 **복사본**에 `to`(입금계좌)를 달아 한 줄로. ⚠️삭제·수정·경고가 각자 `find`로 짝을 찾게 되돌리지 말 것 — 같은 날 같은 금액의 이동이 두 쌍이면 서로 다른 쌍을 고친다 |
| `orphanTransfers() / orphanBanner()` | `transferPairs`에 안 잡힌 이동 / 계좌 탭 경고. 줄을 누르면 수정 시트가 열리고, 빠진 계좌를 골라 저장하면 짝이 생긴다 |
| `onVisible() / syncInBackground(auto?) / syncFailed()` | **앱으로 돌아오면 자동 갱신**(2026-12-23, 헤더 ↻ 버튼을 대신한다). `visibilitychange`에서 마지막 수신이 30초(`SYNC_GAP`)를 넘었을 때만 받는다. 입력 시트가 열려 있으면 `closeSheet`까지 미룬다(`_syncDue`). 켜 둔 채 날이 바뀌었으면 받기 전에 먼저 다시 그린다. 첫 실패는 조용히 한 번 더, 또 실패하면 `[다시 시도]` 안내. ⚠️ `#main` 안 입력칸에 적는 중(`typing()`)이면 갈아끼우지 않는다(한글 조합·적던 한도). ⚠️ 되돌리기 안내가 떠 있으면 실패 안내로 덮지 않는다 |
| `refreshData()` | 설정 탭 '최신 내역 받기' — 손으로 하는 재로드 |
| `setSearch(v)` / `listResultsHtml(all?)` | 내역 검색 — 200ms 디바운스 후 **`#listResults`만** 부분 갱신(`listResultsHtml`가 결과 목록 HTML만 반환). 이동을 **묶은 뒤** 거르므로 입금계좌 이름(`to`)으로도 찾힌다. ⚠️`render()`로 전체 재렌더하면 조합 중인 input 노드까지 교체돼 한글 IME가 자모로 flush된다('ㅇㅣㅂㄹㅕㄱ'). 모바일 IME는 compositionstart/end를 신뢰성 있게 쏘지 않아 조합 가드로는 못 막음 — **포커스·커서 복원 방식으로 되돌리지 말 것**. 목록을 주입한 뒤엔 **반드시 `armListMore()`** (아래) |
| `dayGroupHtml(date,rows)` / `listChunkHtml()` / `listMoreHtml()` | 내역 목록 점진 렌더링 — 날짜 그룹 1개 HTML / 다음 `LIST_CHUNK`(150)행어치를 **그룹 단위로** / 하단 감시자(`#listMore`). ⚠️자르는 단위는 '행'이 아니라 **'날짜 그룹'**이다 — 행으로 자르면 경계에서 같은 날짜 헤더가 두 번 나온다 |
| `growList()` / `armListMore()` | 감시자 위치에 다음 청크를 이어 붙임 / `IntersectionObserver` 장착. ⚠️**목록을 새로 주입한 곳마다 `armListMore()`를 불러야 한다**(`render()`의 `after` 훅 + `setSearch` 부분갱신). ⚠️청크를 넣어도 감시자가 화면 안이면 IntersectionObserver엔 '교차 변화'가 없어 다시 안 쏜다 → `growList`가 화면 찰 때까지 직접 이어 그린다(빼면 스크롤할 것도 없이 멈춰 보임). 재렌더마다 옛 observer를 `disconnect` — 안 하면 detached 노드를 잡고 샌다 |
| `setDeviceUser(name) / openDeviceUser()` | 기기 기본 사용자 설정·선택 모달 (설정 › 사용자) |
| `saveBillingStart(member)` | 멤버별 결제 주기 시작일 저장 |
| `saveAppSetting(key,elId,min,max,def,unit)` | 전역 앱 설정 upsert (지금은 warn_threshold 하나) |
| `openIconPicker(cat) / saveIcon(emo)` | 카테고리 이모지 설정 — pickerOv 재사용(이모지 그리드+직접입력), app_settings `cat_icon_*` upsert/삭제. 빈값=기본 복귀 |
| `esc(s) / jsq(s)` | HTML 이스케이프 / onclick 속성 내 JS 문자열 이스케이프 — **innerHTML에 넣는 사용자 문자열은 esc, onclick 인자는 jsq 필수** |
| `fmtNum(el)` | 숫자 입력 콤마 포맷 (금액·한도 등) |
| `saveEntry(more?) / submitSheet(more,query,msg)` | 거래 추가/수정 (구분이 '이동'이면 `saveTransfer()`로 위임). `more`=**저장하고 계속**: 시트를 닫지 않고 금액·메모·카테고리만 비운다(`clearForNext`). ⚠️비우기와 금액 칸 포커스는 **응답을 기다리지 않고 누른 즉시** 한다 — iOS는 누른 순간이 아니면 키보드를 안 띄운다. 실패하면 `restoreForm(snap)`으로 적던 내용을 되돌린다. ⚠️`saving` 잠금은 버튼 `disabled`와 별개로 필요하다(두 번 눌러 두 건). ⚠️비울 때 `refreshCatList()`를 부르지 말 것 — 방금 저장한 건 때문에 버튼 자리가 바뀐다 |
| `saveTransfer(amount, more?)` | 계좌간 이동 — 출금계좌 지출 + 입금계좌 입금 2건을 한 번에 insert (category='계좌간 이동'). 수정이면(`editLegs`) 두 행을 **한 요청의 `upsert`**로 보낸다 — 두 번에 나누면 하나만 성공했을 때 잔액이 틀어진다. 짝이 빠졌으면 그쪽 행을 새 id로 만든다 |
| `syncFoot() / sheetDoneText()` | 시트 바닥 버튼(새 입력: 저장하고 계속·저장 / 수정: 삭제·복사해서 추가·수정)과 제목 아래 `N건 저장, 합계 …`를 상태에 맞춘다. 건수 줄이 생겨도 제목줄 높이가 그대로여야 한다(아래 버튼이 밀리면 잘못 누른다) |
| `askFor(selId,msg)` | 빠진 필수 칸 하나를 알리고 그 자리로 데려간다(`.frow.miss`). 지출은 결제수단도 필수(`없음`은 고른 것) |
| `delFromSheet() / copyEntry()` | 수정 시트의 삭제(`delEntry`가 `true`일 때만 닫음) / 값은 그대로, 날짜만 오늘인 새 입력으로(이동 포함) |
| `delEntry(id) / restoreRows(rows, afterSent)` | 삭제는 **묻지 않고 지운 뒤 5초 동안 '되돌리기'**(2026-12-23, 확인 창을 대신한다). 되돌리면 같은 id로 `upsert`한다. ⚠️`_t`를 빼고 보낼 것 — 표에 없는 열이라 저장이 통째로 실패한다. ⚠️시트 백업은 삭제 전송이 끝난 뒤에 보낸다 — 순서가 뒤집히면 시트에서만 사라진다. 실패하면 '다시 시도' 버튼 |
| `toast(m) / toastUndo(msg,fn,label?)` | 안내 / 버튼 달린 안내(5초). ⚠️새 안내가 뜨면 되돌리기도 함께 사라져야 한다(`_undoFn=null`) — 안 보이는 버튼이 옛 일을 되돌린다 |
| `openBal(m,a) / balForm() / saveBal() / openAdjust(r)` | **잔액 맞추기** — 계좌 줄 바로 아래에 입력칸이 펼쳐진다(2026-12-26부터 시트가 아니다). 적던 값은 `bal.v`에 있어 다시 그려도 남는다. 실제 잔액을 적으면 차이만큼 `category=ADJUST_CAT('잔액 맞추기')` 한 건을 남긴다 / 저장 직전에 `loadAll()`로 최신을 받고, 보여준 잔액과 달라졌으면 저장하지 않고 다시 보여준다 / 맞춘 기록은 시트(`balOv`)로 안내와 삭제만 |
| `accountList() / drillAcct(a)` | 계좌별 잔액 목록 — 멤버별로 나누고(같은 이름이어도 다른 계좌다), 설정에 등록됐으면 내역이 없어도 0원으로 보인다(처음 잔액을 넣는 자리) / 그 계좌의 전체 기간 내역으로 |
| `stepDate(n)` | 날짜 하루씩(‹ ›). 앞으로는 오늘에서 멈춘다 — 미래는 달력으로 |
| `syncKb()` | 폰 키보드가 가린 높이를 `--kb`에 넣어 입력 시트를 줄인다 → 바닥 버튼이 키보드 위에 남는다(`visualViewport`. fixed 기준은 키보드가 떠도 안 줄어 CSS만으로는 못 한다) |
| `renderKeepScroll()` | 스크롤 유지 재렌더. **입력 시트가 열려 있으면 미뤘다가 `closeSheet`에서 한 번** 그린다 — 이어 적는 동안 뒤 화면을 그리면 폰에서 흔들린다 |
| `saveBase(cat) / saveOnly(cat, v?) / putBud(...)` | 예산 저장 — 매달(개인은 `saveLimit` → `category_limits`, 부부는 `budgets`의 기간 '') / 보고 있는 기간에만 / 한 칸 upsert, **0이면 delete**. ⚠️ 매달 저장은 보고 있던 달에 따로 정한 값도 지운다(`budSaved`) — 남기면 저장했는데 숫자가 그대로다 |
| `editEntry(id)` | 수정 시트 열기 — id로 ROWS 조회. 이동이면 두 leg를 `editLegs`에 담아 '이동 수정'으로, 잔액 맞추기면 `openAdjust`로 간다. ⚠️행 JSON을 onclick에 인라인 금지(메모 따옴표에 깨짐) |
| `addMember() / delMember()` | 멤버 DB CRUD. **거래가 1건이라도 있으면 delMember는 차단** — `transactions.member` FK가 cascade라 거래가 통째로 사라지는데 구글 시트 백업엔 그 삭제가 전파되지 않아 복구 근거가 없다 |
| `addMaster(key) / delMaster(key, val)` | 카테고리·결제수단·계좌 CRUD. 삭제는 **확인을 거친다**(2026-10-25까지 확인 없이 지우던 유일한 삭제였다 — 바로 옆이 연말정산 셀렉트라 잘못 누르기 쉽다). 이미 저장된 거래 값은 그대로 남는다 |
| `refreshCatList(keep?) / updateSelBtn(selId) / pickChip(selId,i)` | 입력 시트의 고르는 버튼. **값의 원본은 숨은 `<select>` 5개**(`SEL_IDS`)고 버튼 묶음(`#<id>Chips`)은 그걸 비춘 것. '아직 안 고름' = `selectedIndex -1`(결제수단 `없음`은 `value=""` 옵션이라 구별된다). 순서는 그 멤버의 최근 200건 사용 횟수순(카테고리·결제수단은 같은 구분끼리). 카테고리는 9개까지 전부, 넘으면 앞 6개 + `다른 …`(피커). `keep`이면 새 목록에 있는 값만 유지 |
| `oftenRows(m) / fillOften(i)` | 자주 쓰는 내역 — (메모·카테고리·결제수단)이 같은 지출 2회 이상, 6개. 금액은 **늘 같았을 때만** 채우고 이미 적은 금액은 안 덮는다. 메모가 같은 버튼끼리는 다른 점을 옆에 적는다 |
| `habitRows(m) / topAccountFor(m,cat) / autoAccount()` | 입력 습관(2026-10-05). 새 입력 시트는 **카테고리·결제수단을 미리 고르지 않는다**(어떤 규칙도 절반 안팎만 맞았고 틀린 값은 티 없이 저장된다 — 되살리지 말 것). 계좌만 고른 카테고리의 **단골 계좌를 미리 고른다**(실데이터 일치율 84.5%) — 라벨 옆 `#fAccountHint`로 자동 선택임을 밝힌다(틀린 계좌가 조용히 저장되면 잔액이 틀어진다). ⚠️사용자가 계좌를 직접 고르면(`acctAuto=false`) 이후 덮지 않는다. ⚠️설정에서 지운 계좌는 옵션에 없으면 고르지 않는다(되살리지 않음). ⚠️수정 시트는 저장된 계좌 그대로. `test_input_habit.js`가 고정 |
| `openPicker(sel,title) / pickOptIdx(i) / afterPick(selId)` | 커스텀 하단 시트 피커 열기·선택(`다른 …` 버튼에서 열린다) / 고른 뒤 처리(계좌 자동 선택 등) — 버튼과 피커가 같은 길을 탄다 |
| `viewAnalysis() / spendDiff() / diffList(x) / diffDrill(k)` | 분석 › 지출(2026-12-24 개편): 요약 문장 → 어디서 달라졌나 → 주기별 지출 → 평소보다 컸던 지출. `spendDiff`가 이번 주기와 **지난 주기의 같은 날까지**의 카테고리별 차이를 내고, 차이를 다 더하면 요약의 금액이자 홈의 '지난 주기 이맘때보다'와 같다. ⚠️**주기 1/4(`PACE_MIN`) 전엔 비교하지 않는다**('아직 비교하기 일러요') — 첫날 구독료 한 건이 비율을 다 정한다. ⚠️지난 주기에 기록이 없어도 비교하지 않는다. ⚠️차이에 빨강·초록을 쓰지 않는다(더 쓴 게 늘 나쁜 것은 아니다). 줄을 누르면 그 카테고리 내역(이번 주기에 없으면 지난 주기). `test_analysis.js` ①~③ |
| `bigSpends(rows, skip) / pairFixed(list, rows)` | 카테고리 중앙값의 2.5배 이상·3만원 이상·표본 3건 이상인 지출, 배수 큰 순 8건 / 고정 지출과 내역 짝짓기(`fixedOf`와 공용). ⚠️등록한 고정 지출은 **짝지어진 내역만** 뺀다 — 이름만 보고 빼면 비슷한 이름의 진짜 튄 지출이 숨는다 |
| `chartW() / colPath() / colChart(items)` | 화면 폭에 맞춘 SVG 폭 / 위만 둥근 막대 / 세로 막대 그림(금액을 막대 위에 적는다. 칸이 72px보다 좁으면 '만원'→'만'). 월간 리포트가 쓴다 |
| `weekBars(rows) / diffList(x) / dotMonths(x)` | 분석 › 지출의 그림 — 요일별 막대(고정비·경조사·고정 지출은 뺀다) / 이번 달·지난달 이맘때 두 줄 막대 / 석 달 점 달력(점의 넓이 = 그날 쓴 돈, 노랑이 이번 달) |
| `reportBody(r) / rpFacts(r) / rpOff(r)` | 월간 리포트 한 편(그림 사이에 저장된 글을 끼운다) / 그림의 숫자 — 저장된 시작일에서 한 달씩 물린 네 주기 / 몇 주기 전인가(시작일 설정을 바꿔 안 맞으면 null → 줄이 안 눌린다). 아래 '월간 리포트' 절 |
| `hasSpend(rs) / limDone(u,l)` | 쓴 돈을 적은 주기인가(리포트 평균에 넣을지, `facts`와 공용) / 끝난 주기의 한도 문구(예산의 지난 주기·리포트 공용) |
| `taxCalc(member, now?) / tyDeduct(credit,thirty,salary)` | 연말정산 집계(역년·연환산) / 소득공제액. ⚠️연환산은 **경과 일수**(`x/elapsed*yearDays`) — 옛 `x/m*12`는 현재 월을 다 지난 달로 쳐서 월초마다 ~9% 낮았고 12월엔 연환산을 안 했다. 총급여 추정은 **소득 입금이 있던 달의 평균×12**(급여일 전 과소추정 방지), 누락 경고는 끝난 달 기준(`missingMonths`). `now`를 받아 테스트가 날짜를 고정한다(`test_tax.js`) — **최저사용금액(총급여 25%)은 공제율 낮은 신용부터 소진**되므로 신용<문턱이면 초과분 전체가 30% |
| `tyAdvice(t) / tyBroken(t) / viewTaxYear() / tyHow(t,ready) / tyMore()` | 상태별 결론 `{t:제목, b:설명, go?:설정 하위 화면}` / 구분 안 한 돈이 더 많은가 / 화면(결론 → 공제를 얼마나 채웠나 → 남은 공제를 채우려면 → 총급여 → 접힌 계산 과정·월별·주의할 점) / 계산 과정 / 접는 칸 |
| `monthBars() / pickMonth(i) / monthLegend()` | 월별로 쓴 돈(수단별 쌓은 막대 + 공제가 시작되는 월 금액 점선) / 달을 누르면 **아래 금액 줄만** 바꾼다. ⚠️막대 위에 투명 버튼(`.mo button`)을 덮어 누른다 — SVG 조각은 작아서 못 누르고 키보드로도 못 간다 |
| `tyNeed(kind,C,D,salary)` | 공제 한도를 채우는 데 **앞으로 더 써야 할 금액**(수단별). 문턱·한도 경계에서 케이스가 갈려 닫힌 식은 틀리기 쉬움 → 단조 증가 함수 이분탐색으로 통일 |
| `tyItems(m,kind)` | 매핑 대상을 `{registered, unregistered}`로 분리 — 설정 등록분 / 거래에만 있는 값 |
| `tyAmounts(m,kind)` | 올해 금액 `{값: 금액}` (역년·이동 제외) — 설정의 카테고리·결제수단 화면이 쓴다 |
| `suggestKind(method) / suggestCatKind(cat)` | 이름 규칙 추천. `체크\|직불\|선불` → check를 `카드`보다 **먼저** 검사할 것 ('우리 체크카드'가 credit으로 새는 것 방지) |
| `openSet(k,m?) / setUp() / viewMaster() / viewSet() / viewItems(key)` | 설정 하위 화면 열기 / '‹ 설정' / 목록 / 하위 화면 / 카테고리·결제수단·계좌 화면. 목록에서 열었으면 `setUp`은 `history.back()`이고, 연말정산에서 바로 왔으면 그 자리를 목록으로 바꾼다(`replaceState`) — 새로 쌓으면 다음 뒤로가기가 방금 나온 화면으로 되돌아간다. ⚠️`back()`은 늦게 끝나므로 `_backing`으로 두 번 누름을 막는다. ⚠️카테고리·결제수단 화면은 올해 금액을 보여주므로 `needsFullRows` 대상 |
| `setTaxMap / applyTaxSuggest / saveTySalary / resetTySalary / copyTaxDDL` | 매핑 단건 저장(빈값=삭제) / 미분류 일괄 추천 / 총급여 수동값(0이면 삭제=추정 복귀) / 설치 SQL 복사 |
| `samePointBuckets(byPeriod,n,ref) / periodProgress(m)` | '같은 시점' 비교(2026-10-05). 지난 주기를 **이번 주기와 같은 경과일까지만** 자른다(홈의 비교 문장, 분석의 `spendDiff`) — 경과일은 행마다 **그 멤버의** 주기 기준. ⚠️다 찬 지난 주기와 그대로 비교하지 말 것: 주기 초반엔 늘 '덜 썼다'가 된다. `test_samepoint.js`·`test_analysis.js`가 고정 |
| `expOf(rs) / incOf(rs)` | 지출·수입 합계 헬퍼 (이동 제외) |
| `tyColor(kind)` | 연말정산 3색(신용 `--s2` / 체크 `--s1` / 현금영수증 `--s3`)을 `var(--sN)` 문자열로 준다. 앱에 남은 **유일한 계열 색**이고 카테고리는 색으로 구분하지 않는다. ⚠️네 번째 색을 늘리지 말 것 — 옛 노랑은 `--s2`와 한 막대에 있으면 정상 시력으로도 구분이 안 됐다. 라이트의 `--s3`은 배경 대비가 2.82라 이름·금액 글자를 늘 같이 둔다(`check_theme.js`가 3개뿐인지 센다) |
| `isTransfer(r) / isAdjust(r) / isNeutral(r)` | 계좌간 이동 / 잔액 맞추기 / **둘 중 하나 = 번 돈도 쓴 돈도 아님**. ⚠️집계에서 빼는 필터는 `isNeutral` — `isTransfer`만 쓰면 잔액을 맞춘 날 지출·수입이 부푼다. `isTransfer`는 짝을 다룰 때만. `test_ledger.js`가 집계마다 조정을 넣어 보고 그대로인지 본다 |
| `limPct(used,limit) / limState(used,limit)` | 한도 표시 %(내림) / 판정(`over`=금액이 한도 이상, `warn`=반올림 전 비율≥WARN_TH). 홈·예산 공용. ⚠️반올림한 %로 판정하지 말 것 — 99.6%가 '초과'·'-400원 초과'로 떴다(2026-11-01) |
| `catFlows(rows) / limitUsage(rows) / netSplit(rows)` | 카테고리별 돈 흐름. **같은 카테고리 입금 중 정산·환불 크기만 지출에서 뺀다**(2026-11-25): 멤버별로, 입금을 작은 것부터 남은 지출까지 상쇄하고 남은 지출보다 20%(`SETTLE_SLACK`) 넘게 큰 입금은 **수입**으로 센다. 홈·예산·분석 탭의 한도 판정은 `limitUsage`(= 지출 − 상쇄, 음수 없음), 분석 탭 차트·요약·진단은 `netSplit`(한 카테고리가 지출·수입 양쪽에 있을 수 있다). ⚠️옛 규칙(카테고리 순액 지출−입금)으로 되돌리지 말 것 — 진짜 수입이 지출 카테고리에 섞이면 **지출을 통째로 지웠다**(실측: 지현 생활비 '예금 해지' 1,057만이 생활비 57만을 0으로 · 정우 이자 '월세'가 이자 지출 87.6만을 0으로 · '전체' 필터에서 멤버를 넘어 상쇄). ⚠️분석 탭에 `type!=="입금"` 필터로 카테고리 합을 다시 쓰지 말 것 — 차트끼리 숫자가 갈린다. 순수익(`incTot−expTot`)은 총액 방식과 같다(`test_net.js`가 고정). 결제수단별(`aggCat(rs,"method")`)은 환불 입금에 결제수단이 없어 빼기 전 총액이고 화면에 그렇게 적는다, 연말정산은 매핑에 맡긴다 |
| `$(id) / parseDate(s) / todayStr() / amtVal(id)` | getElementById 축약 / 날짜 파싱(YYYY-MM-DD는 정오로 — 타임존 경계 안전) / 오늘 날짜 문자열 / 콤마 금액 input→숫자 |
| `mdLabel(s)` | 좁은 줄의 날짜 `12/24`(올해가 아니면 연도까지) |
| `comma(n) / wonMan(n) / dbErr(res,pre?)` | 콤마 숫자 포맷 / 훑어보는 금액 `35.2만원`(만원 미만은 원 단위) — ⚠️반올림한 값이라 판정·합산에 쓰지 말 것 / Supabase 응답 에러 공통 처리(에러면 토스트 후 true — `if(dbErr(res))return;` 패턴) |
| `segBtns(items,cur,fn) / seg(…,label) / segBar(…)` | 토글 버튼들 / 토글(.seg) / 화면 위쪽의 토글 — items는 문자열 또는 [값,라벨] 쌍 배열, jsq/esc 내장. 누구 것을 볼지는 헤더 왼쪽 메뉴(`drawHead`)가 맡고, 연말정산·리포트·계좌만 화면 안에 토글로 둔다 |
| `catsOf(m)` | 멤버 카테고리 목록 = master_data 설정 + 저장된 한도 카테고리 합집합 (예산 탭·한도 제안·입력 시트 공용) |
| `periodAt(m,off) / periodRows(off,rows?)` | 그 멤버의 off번째 주기(0=이번, -1=지난) / **행마다 그 멤버의 주기**로 거른 행. `viewedPeriod`·`scoped`도 이걸 쓴다 |
| `spendCurve(off)` | 홈의 누적 지출 선 `{from,end,v}`. **오늘을 0으로** 맞추고 `v[i]`는 `from+i`일까지의 `netSplit` 지출 합계. ⚠️ '전체'에서 가로축을 '각자 주기의 몇째 날'로 바꾸지 말 것 — 한 사람은 29일째, 다른 사람은 3일째인 자리가 겹친다. 오늘에 맞춰야 0의 값이 `samePointBuckets` 비교와 같다. 앞날 날짜로 미리 적은 지출은 오늘 값에 넣는다(안 넣으면 선의 끝과 합계가 어긋난다) |
| `monthOf(p) / curM(m) / nowM(f) / pkOf(u,M)` | 달을 정수(연*12+월)로 다룬다 — 주기의 이름은 **끝나는 달**(화면에서 지금 주기는 '이번 달') / 그 사람의 지금 달 / 부부는 더 늦은 쪽 / 기간 이름표(`q2026-4`) |
| `budMonth(f,M) / budFor(f,u,M0) / limitsAt(m,off)` | 그 달의 예산(매달 + 따로 정한 것) / 기간의 예산 `{lims,auto,own}` — 분기·반기·년은 달의 합이고 따로 정하면 그 기간에만 / 그 사람의 주기 예산. ⚠️ 판정에 `limitsOf`(매달 예산)를 직접 쓰지 말 것 — 이 달만 따로 정한 값이 빠진다 |
| `monthRows(f,M0,N,cal) / monthUse(f,months,by)` | N달의 내역을 달·사람별로. ⚠️ **분기·반기·년은 `cal=true`, 달력 그대로**(4분기 = 10/1~12/31, `calM`). 주기로 묶으면 12/26에 '2027년 1분기'로 넘어가 이틀 치만 보인다 / 그것의 쓴 돈. '전체'는 고정비·경조사를 `공용비`로 묶는다(`budKey`) |
| `budJudged() / budParts() / drawTip()` | 부부 예산 판정(홈 알림·'부부 예산은 …') / 한 묶음을 사람별로 나눈 값 / 적기 시트의 '이걸 쓰면 N원 남아요' |
| `budgetOf(m,off) / limitsOf(m)` | 한도를 정한 카테고리만의 합계 `{n,lim,used,rest,wait,free,days,daily}` — `rest`=한도−쓴 돈(예산 화면), `wait`=그 카테고리의 아직 안 나간 고정 지출, `free`=rest−wait(홈의 '더 쓸 수 있는 돈'). `daily`는 `free`를 오늘 포함 남은 날로 나눠 100원 단위 내림 / 0보다 큰 한도만 |
| `dueOf(f,p) / fixedOf(m,rows?)` | 주기 p 안에서 나가는 날(그 달에 없으면 말일) / 그 멤버의 고정 지출과 상태(`hit` 기록한 내역·`marked` 표시함·`wait` 안 나감·`left` 며칠). 기록 여부는 이번 주기 지출의 메모에 이름이 들어 있는지로 본다. ⚠️내역 한 건은 하나에만 붙인다 — `includes`만 쓰면 '자동차 보험'을 적은 순간 '보험' 알림이 사라진다 |
| `fixedCands(m)` | 등록 후보 — 지난 두 주기 연속, 주기마다 한 번, 메모·카테고리 같고 금액 10%·날짜 4일 이내. ⚠️후보일 뿐 자동 등록하지 않는다. 전량이 와야 계산한다(`ROWS_PARTIAL`이면 빈 배열) |
| `openFix(m) / drawFix() / openFixForm(id?) / fixBack() / fixList()` | 고정 지출 시트(`#fixOv`) — 목록과 입력 화면이 한 시트에서 바뀐다. 뒤로가기·ESC는 한 단계씩. ⚠️입력 화면일 때 다시 그리지 말 것(적던 칸이 사라진다) |
| `fixWrite(run,done)` | 고정 지출의 저장·삭제·표시가 모두 지나는 길 — 두 번 누름 방지, 다른 기기가 먼저 바꾼 경우(`23505` 이름 중복·`PGRST116` 이미 지움)를 한국어로 알리고 최신을 받는다. `saveFix`·`delFix`·`regFix`·`markFix`가 쓴다 |
| `recordFix(id)` | 저장하지 않고 입력 시트를 채워 연다(`openSheet(pre)`). 날짜는 나갈 날이 지났으면 그날, 아니면 오늘. 시트를 닫으면 고정 지출 목록으로 돌아온다(`_fixBack`). 결제수단이 null이면 '아직 안 고름'으로 둔다 |
| `limJudge(used,limit,m,x) / paceOf(m) / limBar(pct,st,pace)` | 예산 문구 한 벌(넘음·임박·속도·남음) — 홈 알림과 예산 행이 같은 말을 쓴다. `x.pub`(고정비·경조사·공용비)는 속도로 어림하지 않고 곧 나갈 고정 지출을 빼서 말한다 / 주기 경과율 / 막대 + 오늘 눈금 |
| `homeTodos()` | 챙길 것 — 넘은 한도 → 임박 → 이대로면 넘을 것 → 3일 안에 나가거나 지난 고정 지출(한 사람 3건을 넘으면 한 줄로 묶는다) → `GAP_DAYS`(4일) 넘게 안 적은 사람(이어 적을 날짜로 입력 시트를 연다). 잔액 맞추기·앞날 기록은 '적은 날'로 안 친다 |
| `homeChart() / pointChart(e) / chartTip(k)` | 홈의 선 — **인라인 SVG**(차트 라이브러리를 쓰지 않는다). 이번 주기 실선·지난 주기 점선. 이름표는 자리 후보(`spots`)를 차례로 대보고 선이나 다른 이름표에 닿지 않는 첫 자리에 놓는다(`test_home.js`가 3,000가지 선으로 확인) |
| `suggestLimits(m) / openSug / saveSug` | 한도 제안 — 지난 두 주기 평균(기록 없는 주기는 빼고)을 만원 단위로 올린 값. ⚠️ `ignoreDuplicates:true`를 지우지 말 것 — 다른 기기에서 방금 정한 한도를 덮는다. 되돌리기는 **새로 만든 행만** 지운다 |
| `budRow / budMore / openBudget(m,cat) / budDrill(k)` | 예산 행 / 펼친 내용(최근 3주기·한도 입력·내역 보기) / 홈에서 그 카테고리를 펼친 채 예산으로 / 주기·사람을 지킨 채 내역으로 |
| `reloadAndRender()` | `loadAll()+render()` — 드문 CRUD(멤버·마스터 추가·삭제) 후 마무리. 거래·한도·연말정산 매핑·총급여 저장은 이걸 쓰지 않는다(위 `patchRows`, 아래 `patchTaxMap`). ⚠️더 새 로드가 출발했으면(`loadAll`이 `false`) 그리지 않는다 — 연달아 누르면 먼저 끝난 쪽이 옛 상태로 화면을 되돌렸다. 실패는 `refreshData`와 같은 갈래(인증→`authLost`, 그 외→오류 카드) |
| `patchTaxMap(m,type,pairs)` | 연말정산 매핑 저장 직후 `MTMAP`/`CTMAP`에 바로 반영(applyLoad와 같은 규칙: 빈 문자열 키 허용, kind 빈값=해제) → `setTaxMap`·`applyTaxSuggest`가 왕복 1회로 끝난다. 총급여(`saveTySalary`·`resetTySalary`)는 `TY_SALARY`를 직접 고친다. 예전엔 셀렉트 하나마다 전체 재로드를 기다렸고, 연달아 바꾸면 방금 고른 셀렉트가 '미분류'로 잠깐 되돌아갔다. `test_optimistic.js` 7번 |
| `ymd(d) / DOW` | Date → 로컬 `YYYY-MM-DD`(`todayStr`·`recentCutoff` 공용 — `toISOString`은 UTC라 오전 9시 전엔 하루 어긋난다) / 요일 이름 배열(날짜 필드·내역 날짜 헤더 공용) |
| `movePeriod(d) / resetPeriod() / viewedPeriod(m)` | 내역·예산 탭 ◀▶ 주기 탐색 (periodOffset 0 클램프, 누르면 scope='current') |
| `bucketByPeriod(rows,n,ref)` / `mixedPeriods()` | 최근 n주기 버킷팅(**행마다 그 멤버 주기**, 인덱스 n-1=이번 주기) / 멤버 간 시작일이 갈리는 상태인지 — 위 '결제 주기' 절 참조 |
| `rowTime(r) / inPeriodRow(r,p) / stampRows(rows)` | 행 날짜의 숫자판(없으면 그 자리에서 채움) / 행 단위 주기 판정 — **집계의 안쪽 루프** / 로드 직후 일괄 심기. ⚠️`inPeriod(문자열,p)`로 되돌리면 행마다 `parseDate`가 주기 수만큼 돌아 40,000행에서 11ms→247ms가 된다. 문자열판은 `test_period.js`의 참조 구현 전용 |
| `myRows() / retryLoad() / recentPeriods(n,m)` | 멤버 필터 적용 행 / 로드 실패 후 재시도(배너·에러카드 버튼) / 최근 n주기 목록 |
| `taxSelect(member,kind,value,cur)` / `tyAmtLabel(a,isCat,cur)` | 연말정산 매핑 셀렉트·금액 캡션 공용 빌더 — 연말정산 화면·설정 탭 **4곳**이 같은 마크업을 쓴다. 인라인으로 복붙하지 말 것(옵션 하나 고칠 때 한 곳을 빠뜨린다) |
| `drillTo(q)` | 내역 탭 이동 + 검색어 세팅 (주기·멤버 필터 유지). 예산의 '내역 보기'·계좌 행이 쓴다 |
| `exportCSV()` | 설정 탭 — 전체 거래 CSV 다운로드 (UTF-8 BOM, 콤마·따옴표·개행 인용 처리) |
| `ensureOpt(selId,val)` | 수정 시트에서 마스터에 없는 기존 값을 select에 임시 옵션으로 추가 — 삭제된 카테고리·계좌가 첫 옵션으로 바뀌는 것 방지 |
| `applyLook(v) / setLook(v) / lookNow()` | 화면 색(아래 '디자인' 절). `applyLook`은 `<head>`에 있다 — 본문을 그리기 전에 정해야 밝은 화면이 번쩍하지 않는다 |
| `toggleSet()` | 헤더의 설정 버튼. 열려 있으면 `history.go(-n)`(`n`=`_setN`, 설정을 열기 전까지의 칸 수)으로 되돌아간다. ⚠️`goTab`으로 새로 쌓지 말 것 — 닫은 뒤 뒤로가기를 누르면 방금 닫은 설정이 다시 열린다. `test_back_nav.js` |
| `goTab(k, fromHistory?, sub?) / navState() / onNavBack(e) / closeTopLayer()` | **뒤로가기 = 이전 탭**(2026-11-26). 탭을 바꾸거나 설정 하위 화면(`sub`)을 열 때마다 `history.pushState({ob,tab,set?,up?,n?})`, 뒤로가기(`popstate`)가 오면 열린 레이어(피커→비번→기기사용자→잔액·한도 제안·고정 지출→입력 시트 순)를 먼저 닫고 방금 소비된 기록을 다시 쌓는다. 맨 앞엔 바닥 기록(`base`)을 깔아 거기 닿으면 "한 번 더 누르면 나가요" 토스트만 — 안 깔면 시트를 연 채 첫 화면에서 뒤로가기를 누를 때 popstate 없이 앱이 닫힌다. 바닥에 닿은 뒤 계속 쓰면 다음 누름에 현재 탭 기록을 다시 깐다(2026-12-24 — 없으면 그 뒤에 연 시트에서 뒤로가기가 앱을 닫는다). 로그인 게이트가 떠 있으면 아무것도 안 한다. ⚠️탭 전환은 **반드시 `goTab`** 경유(`drillTo`도) — `tab=`을 직접 대입하면 뒤로가기 기록이 빠진다. ⚠️레이어를 닫을 때 `history.back()`을 부르는 방식으로 바꾸지 말 것(비동기라 직후 pushState와 순서가 뒤집힌다). `test_back_nav.js` |
| `render()` | 현재 탭 전체 재렌더. 본문을 `body` 변수에 모아 `warnBanner()+body`로 **한 번에** 주입하고, 본문이 들어간 뒤에 할 일(목록 감시자 걸기·리포트 받기)은 `after`로 미룬다 — 탭별로 `m.innerHTML=`을 흩어 쓰면 공용 배너를 붙일 자리가 사라진다 |

### 탭 구성
| 탭 | 설명 |
|----|------|
| 홈 (home) | 결론(하루 N원씩 쓰면 딱 맞아요 / 넘었어요 / 둘이 합쳐 N 썼어요) → 알림 줄 `.al`(최대 3, 나머지는 '더 보기') → **달력/목록**(`homeCal`·`homeList`. 노란 막대의 길이 = 그날 쓴 돈, 빨간 막대 = 아직 안 나간 고정 지출, 날을 누르면 그날 내역) → 곧 나갈 돈 → 지난달과 비교한 선. 늘 이번 달만 본다(`periodOffset`과 무관) |
| 내역 (list) | 날짜별·카테고리별·결제수단별(`listBy`), 기간(‹ ›)과 '전체 기간', 검색(`searchQ`). '공용비'로 찾으면 고정비·경조사가 나온다. 이동은 `출금계좌 → 입금계좌` 한 줄. 날짜별은 **점진 렌더링**(150행씩) — 건수는 '그린 것'이 아니라 **걸린 것 전체**. 쓴 돈은 부호 없이 검정, 들어온 돈만 파랑 + |
| 예산 (budget) | **월·분기·반기·년**(`budUnit`). '전체'는 부부 예산, 사람을 고르면 그 사람의 예산. 막대는 사람별로 나눠 칠하고(정우 노랑·지현 파랑) **'오늘' 눈금**(`.l-pace`)이 있다. 1/4(`PACE_MIN`)이 지난 뒤 이 속도면 넘칠 때만 **속도 경고**. ⚠️1/4 전엔 어림하지 않는다(첫날 사용액×30이 늘 경고를 띄운다). 사용액은 **지출 − 정산·환불 입금**(`limitUsage`). 행을 누르면 사람별 금액·달별 금액·예산 입력·내역 보기가 펴진다(`budOpen`). 지난 기간은 '지금 정해 둔 예산과 비교했어요'라고 적는다. `test_budget.js`·`test_limit_view.js`·`test_home.js` |
| 분석 (analysis) | 상단 세그먼트 3개(`anView`, 세 번째 `report` = 월간 리포트) — **지출**: 가장 많이 쓴 요일 → 지난달 이맘때와 비교 → 평소보다 컸던 지출 → 석 달 점 달력. 금액은 정산·환불만 지출에서 뺀 값(`netSplit`) / **연말정산**: 아래 참조 / **월간 리포트**: 아래 '월간 리포트' 절 |
| 계좌 (acct) | 전체/사람 토글. 전체는 사람별로 묶고 소계를 적는다. 계좌를 누르면 그 계좌 내역, '맞추기'를 누르면 그 줄 아래에서 실제 잔액 입력 |
| 설정 (master) | 하단 탭이 아니라 **헤더 오른쪽 버튼**으로 연다. 목록 13줄에 지금 값이 보이고, 고치는 것은 하위 화면(`SET_VIEWS`: 화면 색·가족·결제 주기·카테고리·결제수단·계좌·예산 경고)에서 한다. 사용자·고정 지출·비밀번호는 시트로, 내보내기·다시 불러오기·로그아웃은 바로 실행. **연말정산 구분(신용·체크, 급여)을 고르는 곳은 여기뿐이다** |

> 헤더 왼쪽은 누구 것을 볼지 고르는 메뉴(`#hdWho`, 홈·내역·예산·분석›지출)나 화면 이름, 오른쪽은 설정(`#hdSet` → `toggleSet()`)이다. '적기'(`#hdAdd`)는 메뉴 옆에 떠 있는 노란 + 버튼(`.fab`)이다. 설정이 열려 있으면 버튼이 X(`.on`)가 되고, 누르면 설정을 열기 전 화면으로 **되돌아간다**(하위 화면에서도 한 번에). 메뉴는 뒤로가기·ESC·바깥 누르기로 닫힌다.

### 디자인 (2026-12-27 카드와 떠 있는 메뉴)

**기준은 `docs/superpowers/specs/2026-12-27-modern-mobile-design.md`와 아래 '부품' 표.** 되돌릴 옛 화면은 벽달력이 커밋 `4fbbb87`, 그 전이 브랜치 `before-wall-calendar`에 있다.
**검사 `node scripts/check_theme.js`** (규칙) + `node scripts/shot_theme.js` (실렌더·대비 실측)

> ⚠️ **화면마다 부품을 새로 만들지 말 것.** 2026-12의 개편을 화면별로 나눠 하면서 버튼·제목·숫자 크기가 제각각이 됐고,
> 사용자가 "짬뽕 같다"고 했다. 아래 '부품' 표에 있는 것만 쓰고, 시안에 없던 화면도 같은 부품으로 짠다.

**색은 검정·노랑·빨강·파랑뿐이다. 늘리지 말 것.**

| | 라이트 | 다크 | 뜻 |
|---|---|---|---|
| `--yel` | `#FFD033` | `#FFD447` | 적기·저장 버튼, 그날 쓴 돈의 막대, 정우의 막대, 그래프에서 지금 보는 것. **글자색 금지** |
| `--exp` | `#D3222E` | `#FF8078` | 일요일, 넘은 예산, 곧 나갈 고정 지출, 늘어난 돈 (4.68 / 7.86) |
| `--inc` | `#1F5FC4` | `#86B6FF` | 토요일, 들어온 돈, 지현의 막대, 줄어든 돈 (5.42 / 9.26) |
| `--gray` | `#C3C8D0` | `#5C636F` | 그래프에서 견줄 것(지난달·다른 요일). 금액을 늘 글자로 같이 적는다 |
| `--s1`…`--s3` 연말정산 결제수단 | `#2a78d6` `#eb6834` `#1baf7a` | `#3987e5` `#d95926` `#199e70` | 이름 글자를 늘 같이 둔다 |
| 글자 | `--ink` `#17191C` / `--ink-2` `#5A606A` / `--ink-3` `#646A74` | `#ECEEF1` / `#B0B6BF` / `#9BA2AC` | 바탕 위에서 15.86·5.70·4.91 / 16.49·9.39·7.44 |
| 면 | `--bg` `#F2F3F5` `--panel` `#FFFFFF` `--bar` `#FFFFFF` `--fill` `#EFF0F3` | `#0E0F12` `#1B1D22` `#2A2E36` `#2A2D34` | 바탕 / 카드·시트 / 떠 있는 메뉴 / 카드 안의 입력칸·버튼 |
| 선 | `--line` `#E9EAED` `--line-2` `#9097A1` | `#2E3139` `#7A818C` | 카드 안의 행 사이 / 그래프의 바닥선·점, 금액 입력의 밑줄 |
| `--dim` 글이 아닌 것 | `#B5B8BE` | `#6A717B` | 못 누르는 화살표·빈 금액 0 |

- ⚠️ **액센트(선택된 탭·필·버튼·포커스)는 `--ink`, 즉 무채색이다.** 파랑을 액센트로 쓰면
  '수입'과 '선택됨' 두 뜻이 겹쳐 분류 배지·한도 바가 무엇을 뜻하는지 알 수 없어진다.
  선택 상태는 **`--solid` 채움 · 굵기**로만 표시한다.
- **다크에서 금액은 굵은 흰색이 아니다**(2026-12-24). 어두운 바탕의 굵은 흰 글씨는 번져 보여 숫자를 읽기 어렵다는 말을 들었다.
  다크에서만 금액·결론 문장은 `--num`(`#DDE1E6`, 14.59:1)에 굵기 500, 나머지 흰 글씨도 500까지. 빨강·파랑 금액은 색은 그대로 두고 굵기만 뺀다.
  라이트는 그대로다. 규칙은 `<style>` 끝의 '다크의 굵은 글씨' 한 곳에 모여 있다 — 새로 굵은 글씨를 만들면 거기에도 넣을 것.
  `shot_theme.js`가 실제 화면에서 600 넘는 흰 글씨와 굵은 흰 금액을 찾아 FAIL 한다.
- `--ink-3`는 안 고른 탭과 입력 예시 글자용, 설명문은 `--ink-2`. `--dim`은 **글자에 쓰지 말 것**(라이트 2.03:1).
- 반투명이 필요하면 토큰을 늘리지 말고 `color-mix(in srgb, var(--ink) 8%, transparent)`.
  덕분에 셀렉터 안에 생 hex가 한 개도 없다(검사 항목).
  JS 템플릿의 인라인 `style`도 같다 — 색 있는 `rgba(…)`는 검사기가 잡는다(그림자용 검정 `rgba(0,0,0,a)`만 허용).
  2026-10-25까지 연말정산 설치 안내 테두리에 옛 팔레트 핑크 `rgba(240,84,112,.3)`가 남아 있었다.
  `check_theme.js`는 다른 검사기처럼 **대상 파일을 인자로 받는다** — 깨뜨린 사본에 대고 FAIL을 확인할 것.

**다크 색은 `@media (prefers-color-scheme: dark)` 안에 한 벌만.** 기본은 폰을 따라가고, 설정 › 화면 색에서 이 폰만 밝게·어둡게로 고정할 수 있다
(`localStorage["ourbudget.look"]`, `<head>`의 `applyLook`이 그 `@media`의 **조건만** 바꾼다). `data-theme` 같은 속성으로 가르지 말 것 — 다크 색이 두 벌이 된다.
- ⚠️ **"다크모드가 이상하다"는 말을 들으면 폰 브라우저부터 의심할 것**(2026-12-24). 삼성 인터넷은 폰이 다크여도 `prefers-color-scheme`을 light로 알리고
  라이트 화면을 제 방식대로 어둡게 칠한다. 다크 색을 두 번 고쳐 배포했는데 사용자 폰은 그대로였다 — 다크 규칙이 한 번도 쓰이지 않았다.
  구별법: 폰 화면 바탕이 `#0E0F12`가 아니라 `#141414`이고, 고른 필과 ＋ 버튼이 밝지 않고 어둡다.
- 그래서 `<meta name="color-scheme" content="light dark">`와 `:root`의 `color-scheme:light dark`로 자체 다크가 있다고 알리고(`light`만 적으면 없는 줄 안다),
  고른 뒤에는 `only dark`·`only light`를 쓴다. `only`를 빼면 크로뮴의 강제 다크가 밝은 버튼을 다시 칠한다. ⚠️ 삼성 인터넷은 `only`도 듣지 않는다 — 이미 어두운 화면의 바탕색까지 한 번 더 어둡게 칠한다(2026-12-26 '어둡게'로 바꿔도 노란 버튼은 갈색, 막대는 검정 그대로라고 했다).
- 그래서 '자동'이어도 `isRepainted()`(덧칠이 감지되거나 삼성 인터넷)면 `applyLook`이 '어둡게'와 똑같이 처리한다. 폰이 라이트인 삼성 인터넷도 어둡게 열린다 — 설정의 '밝게'로 바꾼다.
- ⚠️ **면은 `background:var(--p-…)`로 칠할 것**(2026-12-27). 덧칠은 바탕색만 바꾸고 그림은 건드리지 않는다. 그래서 `--p-*`는 다크에서만 같은 색의 그림(SVG 네모)을 바탕색 위에 깐다.
  `--p-*` 안의 색은 토큰과 같아야 하고, 그림은 커야 한다(작으면 크로뮴이 아이콘으로 보고 뒤집는다) — 셋 다 `check_theme.js`가 본다.
  **밝은 면 위의 어두운 글자는 덧칠에서 희게 바뀌어 사라진다.** 그래서 다크에서 고른 것·채운 버튼은 `--solid`(회색) 위의 밝은 글자이고, 노란 버튼·달력 금액의 글자만 `--i-on-yel` 그림으로 칠한다.
  삼성 인터넷 실물은 밝은 홈 화면만 확인했다(2026-12-28 사용자 화면 사진: 글꼴·색·막대 정상). 어두운 화면은 아직이다. `test_look.js`는 바탕색과 글자색을 통째로 빼앗고도 색이 남는지를 본다.
- 같은 사진에서 앱 글꼴도 쓰이지 않았다. 삼성 인터넷의 '기기 글꼴 사용'이 켜져 있었고, 끄니 앱 글꼴로 나왔다(2026-12-27 사용자 확인). 앱에서는 막을 수 없어서
  `checkFont()`가 글자 폭으로 알아채 설정 › 화면 색에 끄는 법을 적는다. 글꼴이 안 와도 어색하지 않은지 같이 볼 것.
- ⚠️ SVG 글자에 `paint-order`로 바탕색 테두리를 두르지 말 것 — 강제 다크에서 테두리만 하얗게 남아 글자가 안 읽힌다. 홈의 이름표는 선을 피해 놓는다(`homeChart`의 `spots`).
- 이 경우는 `shot_theme.js`(dark를 흉내 낸다)로는 안 보인다. `test_look.js`가 '라이트라고 알리면서 강제로 칠하는' 브라우저를 흉내 낸다.

**금지 패턴 (검사기가 0건을 강제)**: `backdrop-filter` · `background-clip:text`(노란 버튼의 글자 `--i-on-yel`만 예외) · `font-weight:900` ·
한글에 `text-transform:uppercase` · `linear-gradient` · `radial-gradient`.
⚠️ 이건 `<style>`뿐 아니라 **JS 템플릿의 인라인 style에도** 적용된다 — 옛 개편 때 `<style>`만 고치고
인라인 `var(--t3)` 57건을 놓친 적이 있다(정의가 사라져 색이 상속으로 조용히 떨어졌다).

**형태**: 카드 `20px`, 버튼·입력칸 `12~14px`, 알약(메뉴·토글)은 높이의 절반, 막대 `4px`. 카드에는 테두리도 그림자도 없다 — 바탕과의 밝기 차이로 나눈다. 그림자는 떠 있는 것(메뉴·적기 버튼·펼친 메뉴)에만.
행 사이는 `1px solid var(--line)`. **글자 크기는 여덟 단계뿐이다**(2026-12-27, 19가지가 섞여 있었다): 11 메뉴 이름 · 12 달력·그래프 안 · 14 설명·누르는 이름표 · 16 본문 · 18 구역 제목 · 22 화면 제목 · 28 결론 · 34 혼자 서는 금액. `check_theme.js`가 다른 크기를 잡는다.
굵기(라이트): 700 결론·화면 제목 · 600 구역 제목·금액 · 500 이름·버튼 · 400 설명. 행의 이름까지 600으로 올리면 금액이 묻힌다.
⚠️ **금액의 자간은 `-.01em`보다 좁히지 말 것**(2026-12-25). 목업의 `-.045em`은 숫자끼리 붙고 '원'과의 틈이 0.6px뿐이라 사용자가 지적했다.
큰 숫자 뒤의 '원'은 `.h-v small`의 `margin-left`로 띄운다. 더 좁혀도 되는 것은 금액이 안 들어가는 제목뿐이다(`check_theme.js`의 `TIGHT_OK`).

**문구**(2026-12-28, 화면 글 전체를 점검했다): 해요체 하나로 쓴다. `check_theme.js` 9번이 본다.
- 줄이지 말고 문장으로 쓴다. 홈의 '오늘 넣어 28일'은 무슨 뜻이냐는 질문을 받았다 → '오늘 포함 28일 동안 N원 쓸 수 있어요'.
- 홈 결론 아래는 **두 줄까지**다. 한 줄 늘리면 갤럭시(411×708)에서 달력 마지막 주가 메뉴에 가려진다.
- 이름 자리(`${…}`) 뒤에 '를·가·는·와'를 붙이지 않는다('결제수단를'이 있었다). '~ 항목', '~ 목록'을 넣어 피한다. 금액은 늘 '원'으로 끝나 '을·이·은·으로'가 맞다.
- 화면에서는 '멤버·거래·매핑'이 아니라 '가족·내역·구분'이라고 쓴다. '계좌간 이동'·'잔액 맞추기'는 **DB에 저장된 값**이라 띄어쓰기도 바꾸지 말 것.

**부품** — 새 화면은 이것만으로 짠다

| 부품 | 클래스 | 쓰는 곳 |
|---|---|---|
| 결론 문장 | `.big` + `.big-s`, 홈은 `.hm` > `.hm-h`. 달 이름은 그 아래 `.hm-t` 줄에 작게 — 쓴 돈이 먼저 보여야 한다 | 홈·내역·예산·분석 |
| 맨 위 숫자 | `.hero` + `.h-l` `.h-v`(34px) `.h-p` `.h-s` | 계좌·고정 지출·리포트 |
| 날짜 | `.num` + `.d0`(일) `.d6`(토), 날짜 묶음은 `.day` = `.day-l` `.day-r` | 내역·홈 목록·고정 지출 |
| 구역 제목 | `.sec-t` + 오른쪽 `small` 또는 밑줄 버튼 `.sec-a` | 전부 |
| 행 | `.item` = `.i-ic` `.i-t` `.i-sub` `.i-amt` / 한 줄짜리는 `.ln-r`(`lineHtml`) | 내역·고정 지출 / 홈·펼친 묶음 |
| 막대 있는 행 | `.b-w` > `.b-row` = `.i-ic` `.b-bd`(`.b-h` `.l-track` `.b-sub`), 펼치면 `.b-more` | 예산·내역 묶음·리포트 |
| 카드 | `.card`. **직접 쓰지 말 것** — `render()`가 다 그린 뒤 `groupCards()`가 구역 제목(`CARD_START`)부터 결론·토글(`CARD_END`) 앞까지를 묶는다. 새 구역은 `.sec-t`로 시작하면 저절로 카드가 된다 | 전부 |
| 달력 | `.cal` > `.cd` = `.cd-n` `.cd-a` `.cd-b`(막대). 동그라미는 오늘 하나뿐 | 홈 |
| 알림 줄 | `.al` | 홈 |
| 이름 : 값 | `.kv` / 누르는 것은 `.set-row` | 연말정산 / 설정 |
| 둘~넷 중 하나 | `.seg`(`seg`), 화면 위쪽이면 `segBar()` | 구분·누가·카테고리별·분석·고정 지출 |
| 누구 것을 볼지 | 헤더 메뉴 `.who` | 홈·내역·예산·분석 |
| 버튼 | 44px, 테두리 없이 `--fill`. 그 화면의 주 동작만 `--solid`(라이트 검정, 다크 회색)로 채운다(`.wc-btn`). 노랑은 적기·저장뿐(`.fab`·`.s-btn.main`) | 전부 |
| 권하는 상자 | `.nolim` | 한도 제안 |
| 금액 입력 | `.amtw` 밑줄 하나 + 34px | 입력 시트·잔액·고정 지출 |
| 금액 표기 | 행·내역·계좌는 `won`(원 단위), 훑어보는 문장·차트는 `wonMan`(35.2만원) | 전부 |

- **네비는 바닥에서 12px 띄운 알약**(`.nav`)과 그 옆의 적기 버튼(`.fab`). 둘 다 `position:fixed` + `env(safe-area-inset-bottom)`, z-index 30이라 입력 시트(z-50)·피커(z-60)가 위를 덮는다.
  메뉴 뒤로 글자가 비치지 않게 `.app::after`가 바닥을 바탕색으로 덮는다. **활성 탭은 `--bar-on` 알약과 `--ink` 아이콘**
- 토스트·`.app` padding-bottom은 하단 탭바 높이만큼 올려둠 — 탭바 높이를 바꾸면 둘 다 조정할 것
- 진입 모션(`riseIn`)은 **`#main.anim` 아래에서만** 돈다. `render()`가 탭(·분석 세그먼트)이 바뀐 렌더에만 `anim`을 붙인다(`_animView`).
  ⚠️ 셀렉터에서 `.anim`을 빼지 말 것 — 앱을 열 때 캐시→최근→전량으로 3번 그리므로 요약이 3번 깜빡이고,
  예산 행을 펼칠 때마다 화면 전체가 다시 떠오른다(2026-10-05 수정)
- **구조 아이콘은 인라인 SVG** (Lucide 스타일, stroke=currentColor): 탭 아이콘은 `TABS` 상수의 `NI()`,
  설정 버튼·셀렉트 화살표·주기 네비(.pnav)는 HTML에 직접.
  이모지를 구조 아이콘으로 되돌리지 말 것 — 단 **카테고리 이모지(`icon()`·`cat_icon_*`)는 사용자 설정 콘텐츠라 유지**
  - ⚠️ `₩` 글자를 화면에 쓰지 말 것 —
    조각 폰트라서 그 글리프 하나 때문에 서브셋 조각을 더 받는다(실측 **+25KB·요청 +1**).
- 섹션 제목(`.sec-t`)·빈 화면(`empty()`)에는 이모지를 넣지 않는다.
- 숫자 폭을 고정하는 것(`tabular-nums`)은 **세로로 줄을 맞추는 금액에만**. body 에 걸면 문장·제목·달력의 1 양옆이 비어 글자가 벌어져 보인다(2026-12-27). 전역 `:focus-visible`은 잉크 링

**UX 계약 (2026-10-25) — 검사 `node scripts/audit_ux.js`** (전 화면 실렌더, 가짜 DB. 고치기 전 69건 → 0건. 접힌 칸 안은 건너뛰므로 **펼친 화면을 SHOTS에 따로 넣을 것**)
- **터치 영역**: 누르는 영역은 `elementFromPoint`로 실측해 **24px 이상**(WCAG 2.5.8 AA, 미달이면 FAIL), 44px 권고.
  작은 컨트롤은 **보이는 크기를 바꾸지 말고 `::after`로 누르는 영역만** 넓힌다(설정 버튼·설정의 삭제와 아이콘·`.sec-a`).
  ⚠️ 가로 확장은 이웃과의 간격 절반 이하로 — 넘으면 옆 버튼을 누른 게 이쪽으로 간다
- **누를 수 있는 것은 `<button>`**: 필은 `pill()`이 `<button aria-pressed>`로 만든다(옛 `<span onclick>`은 키보드로 못 가고
  스크린리더가 버튼으로 안 읽었다). 버튼일 수 없는 div(피커 옵션·주기 라벨)는 `asBtn()`으로
  `role=button tabindex=0`을 달고, 전역 keydown 리스너가 Enter/Space를 클릭으로 바꾼다.
- **내역 행 = `<button class="item">` 하나**(`rowHtml`). 누르면 수정 시트가 열리고 삭제·복사는 그 안에 있다.
  행 안에 수정·삭제 버튼을 다시 넣지 말 것(2026-12-23 제거) — 버튼 안에 버튼이 되고, 스크롤하다 삭제를 누른다
- **입력칸엔 이름**: 보이는 라벨이 있으면 `<label for>`, 없으면 `aria-label`. placeholder만으로는 스크린리더가 이름을 못 읽는다
- **글자 하한**: 마이크로 라벨(탭 이름·지표 라벨·꼬리표 `.m-tag`)은 11px, **읽어야 하는 설명문·각주는 12px**(`.75rem`). 11px 미만 금지
- ⚠️ **음수 margin으로 밑줄 있는 앞 요소에 파고들지 말 것.** `.sec-t`·`.two`는 border-bottom이 있어서
  `margin:-6px`이면 그 선이 다음 줄 글자 윗부분을 긋는다(설정·분석·연말정산 3곳이 실제로 그랬다). 감사가 '앞 요소와 겹침'으로 잡는다

> ⚠️ 한도를 정할 수 있는 카테고리 목록(`catsOf`)은 `MASTER[멤버].categories`(master_data DB) 기준 + 기존 저장 한도. 지출 발생 카테고리(`spent`)로 만들면 '계좌간 이동'처럼 설정에 없는 항목까지 한도 UI가 떠서 안 됨.

---

## 연말정산 세그먼트 (분석 탭)

목적은 **세금 계산기가 아니라 "앞으로 신용/체크/현금 중 뭘 쓸까" 판단 도구**.
과세표준·근로소득공제표·한계세율·지방소득세·예상환급금은 **의도적으로 계산하지 않는다** — 부양가족·의료비 등을 모르면 구간이 어긋나는데, 그 부정확함이 판단에 필요하지도 않기 때문. `공제액`까지만 낸다.

**매핑 2종** (둘 다 `tax_map`, **설정에서만** 고른다 — 2026-12-24까지 두 곳에서 고쳤다. 설정에 등록 안 된 이름도 내역에 있으면 그 화면에 나온다):
1. **소득 매핑 = 카테고리 기준** — 어떤 입금을 총급여로 볼지. 설정 → 카테고리(돈이 들어온 카테고리에만 고르는 칸이 있다)
2. **지출 매핑 = 결제수단 기준** — 신용/체크/현금/제외. 설정 → 결제수단

- **기간은 역년(1/1~12/31)**. 결제주기(`billingPeriod`)와 무관 — 연말정산 자체가 역년 단위. 새 집계 추가 시 `inPeriod` 쓰지 말 것
- 연말 예측은 **경과 일수 비율**로 연환산(`x / 경과일 × 연일수`). ⚠️`x/현재월*12`로 되돌리지 말 것(2026-11-01 수정)
- 공제한도: 총급여 7천만 이하 300만 / 초과 250만 (`TY_LIMIT`)
- **최적 전략 = 신용으로 문턱(총급여 25%)까지만 채우고 나머지는 체크·현금.** 문턱 구간은 공제율과 무관하게 소진되므로 혜택 좋은 신용카드로 쓰는 게 이득
- `tyAdvice()` 분기 순서 주의: **테이블 미설치 → 지출 미분류 → 소득 미지정 → 계산 결과** 순. 전부 미분류일 때 '공제 0원'이라고 하면 덜 쓴 탓으로 오해함. 앞의 두 상태는 `go`로 해당 설정 화면 버튼을 붙이고 숫자를 감춘다. 구분 안 한 돈이 조금이면 결론은 그대로 두고 바로 아래에서 알린다
- 총급여 자동추정 = 소득 입금이 있던 달의 평균 × 12. **입금액은 실수령이라 세법상 총급여(세전)보다 낮다** → 자동 추정일 땐 화면 경고 + `tyNotes`가 15% 예시로 공제액 변화를 보여준다(15%는 예시일 뿐, 계산에 쓰지 말 것). 끝난 달 중 소득 기록이 없는 달이 있으면 그 사실도 알린다
- 결제수단 `cash` = **현금영수증**만(라벨도 '현금영수증'). 이름 추천에서 그냥 '현금'은 `none`. 이미 '현금'이 cash로 매핑돼 있으면 `tyNotes`가 경고한다
- **신용<문턱이면 신용·체크의 한계 공제율이 30%로 같다** (`(S-th)*30%` 구간이라 어디에 써도 S만 늘림). 시나리오 차이가 0일 때 사유를 '문턱 미달'로 뭉뚱그리면 틀린다 — 한도 도달 / 문턱 미달 / 신용이 문턱 아래 3가지를 구분할 것
- `tyNotes()`: '제외(none)' 금액이 커서 공제액을 좌우할 때 `dedIfNone`(제외를 30%로 봤을 때)과 대조해 보여준다. 정우 실데이터에서 이체·제일은행카드 3,039만이 제외라 공제액이 9.4만 → 대상으로 보면 250만(한도)

### '남은 공제를 채우려면' (2026-07 추가)
"연말에 얼마?"(예측)가 아니라 **"지금부터 뭘, 얼마나 더?"**(행동)에 답하는 칸. 이 탭의 실질적 결론.
- **문턱·한도는 연환산 총급여로 정하되, '앞으로 얼마'는 오늘까지의 실적(C·D·S)에서 잰다.** 여기에 연환산을 섞으면 "이미 쓴 셈 친 돈"만큼 필요액이 과소평가된다
- `tyNeed()`는 이분탐색 — 문턱·한도 경계에서 케이스가 갈려(신용이 문턱을 넘느냐, 30%로 채우다 한도에 걸리느냐) 닫힌 식으로 쓰면 한쪽 케이스가 조용히 틀린다
- **'한도 소진'과 '문턱 미달'은 조언이 정반대**다. 둘 다 한계 공제율은 0%지만 한도 소진은 "더 써도 소용없음", 문턱 미달은 "더 쓰면 곧 공제 시작". 뭉뚱그리지 말 것
- `tyAdvice()`는 `dedNow>=limit`(확정으로 한도 달성)과 `ded>=limit`(추세상 달성)을 분리한다 — 전자는 "이제 신용 혜택 챙기세요", 후자는 "체크·현금 N원만 더"
- ⚠️ **의도적으로 안 다루는 항목**이 있다: 전통시장·대중교통 추가공제(각 한도 100만, 공제율 40%↑)와 도서·공연 30%. 결제수단 축만으로는 분류가 불가능해서다. 실제 공제액은 이 앱 계산보다 클 수 있음

## 월간 리포트 (2026-11-25)

멤버별 결제 주기가 끝나고 **2일 뒤**, claude.ai 클라우드 예약 작업이 직전 주기를 분석해 `monthly_reports`에 쓰고
앱이 **분석 → 월간 리포트**에서 보여준다. 절차·형식·쓰는 규칙은 **[`docs/monthly-report.md`](docs/monthly-report.md)**.
- ⚠️ **리포트 본문·집계 JSON은 리포에 커밋하지 않는다**(public). DB에만 둔다.
- 집계는 `scripts/monthly_report.js`가 **앱 스크립트를 vm에서 그대로 돌려** 낸다(applyLoad·billingPeriod·netSplit…) — 리포트 숫자와
  분석 탭 숫자가 같아야 하므로 스크립트에 계산을 다시 짜지 말 것. 시간대는 `Asia/Seoul` 고정(컨테이너는 UTC).
- 클라우드 인증: 환경 `Our_Budget 월간 리포트`에 Supabase **secret key**가 네트워크 비밀값으로 있고 프록시가 `apikey` 헤더를 덮어쓴다
  (`BUDGET_AUTH=proxy`, `lib_auth.dbHeaders`). ⚠️ Node https는 기본으로 HTTPS_PROXY를 안 따라 주입이 안 된다 →
  스크립트가 `NODE_USE_ENV_PROXY=1`로 자기 자신을 다시 띄운다. PC에선 `BUDGET_PW`로 같은 스크립트가 돈다.
- 앱은 리포트를 `loadAll`·스냅샷에 넣지 않는다 — 세그먼트를 처음 열 때 `ensureReports()`가 한 번 받는다(첫 화면 비용 0).
  테이블이 없으면(PGRST205) 설치 SQL(`REPORTS_DDL`)을 띄운다. 본문은 `rpParts()`가 `##`로 나누고 `mdHtml()`·`rpPoints()`가 **전부 esc 후** `-`·`**`만 되살린다.
- **글은 DB, 숫자와 그림은 앱의 내역**(2026-12-26). 글만 길게 있어 읽기 어렵다는 말을 듣고 바꿨다. 순서: 쓴 돈 → 한눈에(글) → 지난 주기들과 비교 →
  어디에 썼나(막대 + 글) → 한도 → 일주일씩 → 가장 큰 지출 → 눈에 띈 것·제안(글). 그림 값을 DB에 저장하지 않으므로 옛 리포트에도 그림이 나온다.
  - ⚠️ 그림의 숫자는 `facts`와 같아야 한다 — `rpFacts`나 `monthly_report.js` 한쪽만 고치면 글과 그림이 다른 말을 한다. `test_report.js`가 대조한다.
  - ⚠️ 카테고리 막대에 바탕 칸을 깔지 말 것 — 예산의 한도 막대처럼 '전체 중 얼마'로 읽힌다. 세로선은 지난 주기 평균이다.
  - 기록한 날이 평균의 75%보다 적은데 덜 쓴 것으로 나오면 '빠진 내역이 있을 수 있다'고, 쓰는 카테고리로 큰돈이 들어왔으면 '수입이 아닐 수 있다'고 화면이 먼저 말한다.
  - 300자(`RP_LONG`)를 넘는 글은 접는다. 글의 분량과 모양은 `docs/monthly-report.md`가 정하고, 예약 작업은 **main의 그 문서를 읽고** 쓴다.
- 주기 시작일을 바꾸면 예약 작업 일정도 같이 바꿀 것.

## 구글 시트 백업 (단방향)

거래 저장/수정/삭제 시 Supabase와 함께 구글 시트에도 기록하는 백업.
- **기존 가계부 GAS 프로젝트**(구버전 앱을 `doGet`으로 서빙)에 `doPost` 백업 수신부만 추가하는 방식
- 코드: `backup_appscript.gs` (그 프로젝트 Code.gs 맨 끝에 추가하는 블록), 배포 방법 주석 참고
- 시트: `지출리스트` 탭 (1~7열 기존 형식 + 8열 user + 9열 id(uuid, 매칭용))
- 클라이언트: `backupToSheet(action, payload)` — `saveEntry()`·`saveTransfer()`(2건)·`delEntry()`(이동이면 짝 포함 2건)·`restoreRows()`·`saveBal()`에서 호출
- `GAS_BACKUP_URL` 비어있으면 자동 비활성 (앱 동작엔 영향 없음, fire-and-forget)
- 시트 행은 Supabase `id`(uuid)로 매칭 → 수정/삭제가 같은 행에 반영
- CORS: `mode:'no-cors'` + `Content-Type:text/plain` 으로 preflight 회피 (응답은 읽지 않음)
- ⚠️ Apps Script 코드 수정 후엔 "배포 관리 → 새 버전"으로 재배포해야 반영됨

---

## 자주 하는 작업

### DB 연계 점검 (코드가 DB에 대해 가정하는 것이 아직 참인가)
스크립트 검증(`verify_rls`·`verify_login`)은 **경계**만 본다. 스키마 계약이 어긋나면 저장이 토스트 한 줄로
조용히 실패하므로, 스키마를 건드렸거나 저장이 안 될 땐 아래를 MCP로 직접 확인한다 (전부 읽기 전용):

1. **upsert 대상**: `select conname, contype, pg_get_constraintdef(oid) from pg_constraint where conrelid='public.<표>'::regclass;`
   → 위 'upsert 계약' 표와 대조. `onConflict` 문자열과 제약이 어긋나면 그 저장 기능만 죽는다.
2. **컬럼·NOT NULL**: `information_schema.columns` → 앱의 필수값 검증(`saveEntry`의 카테고리·계좌)과 NOT NULL이 같이 움직이는지.
3. **정책·권한**: `pg_policies` + `has_table_privilege('anon'|'authenticated', …)`
   → 기대: anon 전부 false / authenticated SELECT·INSERT·UPDATE·DELETE 전부 true + policy `using(true) with check(true)`.
4. **어드바이저**: `mcp__supabase__get_advisors({type:"security"})` — ERROR 0건이어야 한다.
   현재 WARN 1건: **누출 비밀번호 보호 비활성**. (`billing_key` search_path WARN은 함수 삭제로 해소됨)
   ⚠️ 후자는 이 앱에선 예사롭지 않다 — 보안 경계 전체가 **공용 비밀번호 하나**다.
   Supabase 대시보드 → Authentication → Password Protection에서 켜두는 편이 낫다(HaveIBeenPwned 대조, 무료·설정 한 번).
5. ⚠️ 쿼리는 **가계부 테이블로 범위를 명시**할 것 (2026-12-23까지는 휴양림 표가 섞여 있었다 — 다른 앱이 다시 들어오면 같은 문제가 생긴다).

> 실제 REST 왕복(로그인 세션으로 전량이 오는가)은 `node scripts\verify_login.js`.
> 비밀번호가 없으면 여기까지는 확인할 수 없다 — MCP로는 서버 안쪽만 본다.

### 스크립트에 비밀번호 넘기기 (BUDGET_PW)
⚠️ **`$env:BUDGET_PW='비밀번호'`를 PowerShell에 직접 치지 말 것.** PSReadLine이 명령줄을 그대로
`%APPDATA%\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt`에 남겨 **평문으로 영구 보존**된다.
아래 방식은 입력이 화면에도 기록에도 남지 않는다:
```powershell
$s = Read-Host '가족 공용 비밀번호' -AsSecureString
$env:BUDGET_PW = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
node C:\Users\1226c\Projects\Our_Budget\scripts\verify_login.js
Remove-Item Env:\BUDGET_PW
```
- **스크립트는 전체 경로로 부를 것** — `__dirname` 기준으로 파일을 찾게 짜여 있어 어느 폴더에서 실행해도 동작한다
  (상대경로 `scripts\...`는 홈 폴더에서 치면 `MODULE_NOT_FOUND`로 떨어진다. 실제로 겪음)
- Read-Host는 **입력이 화면에 안 보이는 게 정상**(별표도 안 나옴)
- 사용자에게 실행을 부탁할 땐 Claude 세션의 `!` 명령이 아니라 **본인 터미널**로 안내할 것 —
  세션에서 돌리면 비밀번호가 대화에 남고, `Read-Host`는 비대화형이라 어차피 멈춘다
- 유출 점검: `ConsoleHost_history.txt`에서 `BUDGET_PW`를 세어 Read-Host/Remove-Item 형태로 전부 설명되는지 확인
  (값을 출력하지 말 것 — `grep -c`로 개수만)

### DB 스키마 변경이 필요할 때
Supabase MCP가 연결되어 있으면:
```
"~~ SQL 실행해줘" → mcp__supabase__ 도구로 직접 실행
```
연결 안 되어 있으면 사용자에게 Supabase 대시보드 → SQL Editor에서 실행 요청.
실행됐다고 하면 **말만 믿지 말고 검증**: `select` 200 확인 + 임시 행 insert→delete로 RLS 쓰기까지 확인
(정책을 빠뜨리면 읽기는 되고 저장만 조용히 실패한다).
앱은 새 테이블이 없어도 죽지 않게 짜되(`if(!res.error)`), **없는 상태를 화면에 명시**할 것 —
이번에 조용히 전 항목 0원으로 보여 사용자가 버그로 오인했다.
표면화 수단 2종: 테이블 단위 기능이면 `TAX_READY`처럼 전용 플래그로 화면을 갈아끼우고,
로드 실패가 폴백값으로 흡수되는 경우엔 `loadWarn.push("…")` → `warnBanner()`.
**폴백이 사용자 데이터와 구별되지 않는 게 진짜 위험** — 빈 한도·`DEFAULT_CATS`를 보고 다시 저장하면 원본을 덮어쓴다.

### 배포
```bash
git add public/index.html
git commit -m "..."
git push
# Cloudflare Workers 자동 배포 (1~2분 소요)
node scripts/poll_deploy.js "<이번 변경에만 있는 문자열>"   # 반영을 기다림 (인자: [최대라운드] [마커], 마커만 줘도 됨)
node scripts/check_live.js                              # 반영 확인 (배포본 sha256 == origin/main blob)
node scripts/check_theme.js                             # 디자인 계약 (토큰·금지패턴·고아클래스·차트규칙)
node scripts/measure_load.js                            # 로딩 '구조' 회귀 검사 (렌더·폰트·<head>를 건드렸다면)
node scripts/test_head.js                               # <head> 순서·폰트·라이브러리 (<head>를 건드렸다면, 1초)
node scripts/test_boot_cache.js                         # 스냅샷 캐시·부분 로드 가드 (첫 화면을 건드렸다면)
node scripts/test_period.js                             # 주기 판정 (집계·필터를 건드렸다면)
node scripts/test_net.js                                # 순액 집계 (한도·분석 금액을 건드렸다면)
node scripts/test_tax.js                                # 연말정산 계산·한도 판정 (연말정산·한도 판정을 건드렸다면)
node scripts/test_optimistic.js                         # 저장 직후 즉시 반영 (저장·삭제·로드를 건드렸다면)
node scripts/test_ledger.js                             # 이동·되돌리기·잔액 맞추기·집계 제외 (내역·계좌·집계를 건드렸다면)
node scripts/test_input_habit.js                        # 입력 시트 기본값·입력칸 16px (입력 시트·입력칸 CSS를 건드렸다면)
node scripts/test_samepoint.js                          # 같은 시점 비교 (비교·주기 자르기를 건드렸다면)
node scripts/test_analysis.js                           # 분석·연말정산·설정 화면 (이 셋을 건드렸다면)
node scripts/test_report.js                             # 월간 리포트 (리포트 화면·monthly_report.js·netSplit을 건드렸다면)
node scripts/test_home.js                               # 홈·예산·한도 제안·자동 갱신 (홈·예산·동기화를 건드렸다면)
node scripts/test_budget.js                             # 부부·기간별 예산 (예산 계산·저장·적기의 남은 돈을 건드렸다면)
node scripts/test_fixed.js                              # 고정 지출 (고정 지출·홈의 더 쓸 수 있는 돈·입력 시트 채우기를 건드렸다면)
node scripts/test_limit_view.js                         # 한도 막대·진입 모션 (예산 탭·render()를 건드렸다면)
node scripts/check_authgate.js                          # 로그인 게이트 + 캐시 삭제 4지점
node scripts/shot_theme.js                              # 라이트/다크 실렌더 + 대비 실측 (눈으로 볼 PNG를 남긴다). `--theme dark --part 1/3` 으로 나눠 동시에 돌리면 30초
node scripts/audit_ux.js                                # 터치 영역·라벨·키보드·겹침 (마크업·CSS를 건드렸다면, ~1분. `--part=1/3` 으로 나눌 수 있다)
node scripts/test_ui_flow.js                            # 내역 행·입력 시트를 실제로 눌러본다 (목록·시트를 건드렸다면)
node scripts/test_date_field.js                         # 날짜 필드 (입력 시트를 건드렸다면)
node scripts/test_look.js                               # 화면 색·강제 다크 (<head>·다크 색·SVG 글자를 건드렸다면)
node scripts/test_back_nav.js                           # 뒤로가기 = 이전 탭 (탭 전환·레이어·render()를 건드렸다면)
# 검사들은 포트·프로필이 서로 달라 한꺼번에 돌려도 된다. 단 test_optimistic.js·test_home.js(자동 갱신)는 시간을 재므로 브라우저 검사와 겹치면 거짓 FAIL 이 날 수 있다 → 단독으로 다시 돌려 볼 것
# test_ui_flow.js 는 날짜를 탄다 — 가짜 데이터가 오늘 기준이라 12/25·12/23·12/20 엔 중간에 멈추고 12/24·12/15 엔 끝까지 통과했다(2026-12-25). 멈추면 고치기 전 파일을 인자로 줘 같은 자리인지 대조할 것
# 브라우저 검사들은 BROWSER=<크로뮴 경로>로 다른 브라우저를 줄 수 있다(클라우드 리눅스: /opt/pw-browsers/chromium-1243/chrome-linux64/chrome)
node scripts/measure_timeline.js --4g                   # 어디서 시간이 가는지 구간 분해 (성능 얘기는 이걸로)
```
> GAS 백업 코드를 고쳤다면 `backup_appscript.gs`도 함께 커밋. (단 실제 반영은 Apps Script "새 버전" 재배포 필요)

⚠️ **배포 도착 판정을 상태코드로 하지 말 것.** 옛 버전도 `200`을 주므로 `200`은 "떠 있다"는 뜻일 뿐
"내 변경이 반영됐다"가 아니다. 마커 검사(`poll_deploy.js`)가 최소선이고, 확정 판정은 `check_live.js`의 해시 비교다 —
마커는 "그 문자열이 있다"까지만 보장하지만 해시는 한 바이트만 달라도 잡는다.
⚠️ 비교 대상은 **작업 사본이 아니라 커밋된 blob**(`git show origin/main:public/index.html`).
Windows 작업 사본은 CRLF, 리포 blob은 LF라 작업 사본과 비교하면 항상 불일치가 난다.

⚠️ **`poll_deploy.js` 직후 `check_live.js`가 해시 불일치로 한 번 실패할 수 있다.**
2026-08-24에 실제로 겪었다 — 코드 변경 없이 두 번째 실행에서 바로 `ALL PASS`가 됐다.
엣지 PoP 전파 지연으로 보인다(마커는 이미 보이는 노드와 옛 파일을 주는 노드가 잠시 공존).
**한 번 더 돌려보고 그래도 불일치면 그때 파헤칠 것.**

### JS 검증 (테스트 프레임워크 없음)
브라우저 없이 인라인 JS를 확인하는 법: 마지막 `<script>` 블록을 추출 → `new Function`/`Module._compile`에 stub(supabase·document·localStorage) 주입해 파싱/순수함수 단위테스트. `node`로 실행.
- 빠른 문법 검사(복붙용): `node -e "const fs=require('fs');const c=[...fs.readFileSync('public/index.html','utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];try{new Function(c);console.log('JS OK')}catch(e){console.error(e.message);process.exit(1)}"`
- 순수함수 단위테스트: 헬퍼를 **손으로 복사하지 말고** `public/index.html`에서 정규식으로 뽑아 `new Function(code+'return {…}')`으로 실행 — 복사본은 원본이 바뀌어도 옛 코드를 검증한다. 상태 매트릭스(경계값 9종)로 불변식을 돌리는 게 값 1~2개 대조보다 훨씬 잘 잡힌다(`tyNeed` 검증에 사용)
- 상태까지 바꾸려면 `new Function(code + 'return (expr)=>eval(expr)')` — 돌려받은 eval 훅으로 내부 스코프의 **전역 대입**이 된다(`sb`를 가짜로 갈아끼워 `fetchTransactions` 페이지네이션을 테스트했다). `return {…}`로는 함수만 꺼내져 상태를 못 바꾼다
- 가짜 `sb`는 **thenable + `.range()`** 형태여야 한다(supabase 빌더가 thenable). `then`에 지연을 넣으면 직렬/병렬을 **시간으로** 가를 수 있다 — "10,000행 10요청이 왕복 2회분(220ms)에 끝난다"가 병렬화의 증거
- 성능 개선은 **개선 전 파일로 같은 시나리오를 돌려 대조**할 것: `git show HEAD:public/index.html > old.html` 후 동일 하네스로 측정. 절대값만 보면 "빨라진 것 같다"에서 못 벗어난다(11,692ms → 668ms를 이렇게 확정)
- ⚠️ CPU 스로틀 측정은 **±20% 편차** — 1회로 결론내지 말 것(같은 조건에서 771ms/991ms가 나왔다)
- 검사 스크립트(`check_*.js`)를 고쳤으면 **일부러 깨서 FAIL이 나는지** 확인할 것 — `check_authgate.js`가 문자열 앵커라 그 문자열이 주석에만 남아도 '우연히 통과'하고 있었다(2026-08-15)
- **실 DB 검증**: 복사본에 mock 없이 `localStorage` 기기사용자 + `goTab()`만 주입하면 실제 Supabase로 렌더된다. 목은 "숫자가 나온다"까지만 보장 — 실제 매핑·데이터로 띄워야 결론이 맞는지 알 수 있다
  - ⚠️ **2026-08-07 이후로는 세션도 필요하다.** 로그인 게이트가 세션 없으면 `loadAll()`을 아예 호출하지 않으므로,
    빈 프로필로 띄우면 로그인 카드만 나온다(빈 화면이 아니라 **로그인 화면**으로 보이는 게 정상). 실데이터로 띄우려면
    `sb.auth.signInWithPassword`를 `<head>` 인라인으로 한 번 태우거나 `localStorage["ourbudget.auth"]`에 세션을 심을 것
  - ⚠️ **이 모드에서 `dispatchEvent`로 onchange/onclick을 발화시키면 실서비스 DB에 그대로 쓴다** (테스트 DB 없음 — 가족 실데이터다). 배선만 확인할 땐 load 리스너에서 `window.setTaxMap=(...a)=>calls.push(a)`처럼 **변경 함수를 스텁으로 덮은 뒤** 이벤트를 쏘고 인자만 회수할 것 (설정 탭 미등록 8행 셀렉트를 이렇게 무해하게 검증 — 인자 이스케이프·기존값 선택까지 확인)
- **화면 숫자가 의심스러우면**: REST로 실데이터 스냅샷을 받아 순수함수를 복사한 재현 스크립트로 대조. 이번에 시나리오 비교의 잘못된 사유 문구와, 공제액을 좌우하던 '제외' 금액을 이 방법으로 발견
  - 이 대조는 **"앱이 데이터를 전량 받았다"의 증명**도 된다 — 렌더된 잔액·총수입·총지출이 REST 507행(2026-08-14) 직접 계산과 자릿수까지 일치하면 잘림이 없다는 뜻(`fetchTransactions` 검증에 사용). 건수만 세는 것보다 강한 증거
- 헤드리스 chrome은 **Bash 툴로 실행**할 것. PowerShell에서 `& $chrome ... 2>$null`로 돌리면 파일은 생성되는데 출력이 사라져 실패로 오인함
- 차트·UI 시각 확인(헤드리스 Chrome): `public/index.html` 복사본에 mock(`window.supabase.createClient`→체이너블 thenable `{data,error}`)+`localStorage` 기기사용자 주입, `goTab()`로 탭 강제 후 `chrome --headless=new --screenshot=<절대경로>.png --force-device-scale-factor=2 --virtual-time-budget=8000`(탭 강제 setTimeout이 돌 시간 확보 — 없으면 탭 전환 전에 찍힘). `--screenshot`은 절대경로 필수(상대경로면 "액세스 거부(0x5)"로 파일 미생성). Chrome 경로: `C:\Program Files\Google\Chrome\Application\chrome.exe`
  - ⚠️ **mock은 `<head>`의 인라인 `<script>`에서 `document.addEventListener('DOMContentLoaded', 주입)`으로 걸 것**(2026-08-15 변경).
    supabase CDN이 `<script defer>`라 인라인 mock보다 **나중에** 실행돼 `window.supabase`를 덮어쓴다 → CDN 태그 뒤에 그냥 인라인으로 두면
    mock이 무시되고 조용히 실서비스 DB를 조회한다(스크린샷은 그럴듯하게 나와서 알아채기 어려움).
    DOMContentLoaded 시점엔 defer가 이미 끝나 있고, 리스너는 **등록 순서대로** 돌므로 `<head>`(23행대)에 건 mock이
    본체 스크립트(931행~)의 시작 핸들러보다 먼저 실행된다.
    ⚠️ 예전 방식인 `window.addEventListener('load', …)`은 **이제 늦다** — 앱이 load를 기다리지 않고 DOMContentLoaded에 이미 시작한다
  - ⚠️ **`--window-size`가 뷰포트 *폭*엔 안 먹는다**(clientWidth가 485로 고정). 그 폭으로 스크린샷을 찍으면 오른쪽이 잘려 나가 오버플로 버그처럼 보인다. 특정 폰 폭 검증은 `<iframe src="mock.html" width="360">`로 감싼 래퍼를 찍을 것
  - **높이는 먹는다** → 긴 화면 한 장에 담기: 래퍼에 `<iframe width="360" height="1500">` + `--window-size=400,1520`. 스크린샷은 뷰포트만 찍히므로 window 높이를 늘리는 게 유일한 방법(`--screenshot`엔 full-page 옵션 없음)
  - 실측·수치 회수는 **iframe 안쪽 문서**에서(래퍼를 재면 래퍼 폭이 나옴). 헤드리스는 콘솔이 안 보이므로 `document.title` 또는 `<pre id="DUMP">`에 JSON을 찍고 `--dump-dom | grep`으로 회수. 오버플로는 `documentElement.scrollWidth` vs `clientWidth` + 넘치는 엘리먼트 목록
- ⚠️ `node -e '...'`에 작은따옴표 든 JS(예: `goTab('analysis')`)는 bash 따옴표와 충돌해 조용히 no-op. **heredoc도 금지**: 인용 heredoc(`<<'EOF'`)조차 백슬래시 `\\`가 소실돼 정규식/이스케이프 든 JS가 깨짐 → 스크립트 파일은 Write 도구로 생성 후 `node <절대경로>`로 실행. node에 경로는 인자로 전달(`-e` 문자열 속 `/tmp`는 `C:\tmp`로 오인됨)
`viewX()`는 HTML 문자열만 반환한다. 그림도 그 안의 SVG라 따로 그리거나 지울 것이 없다.

### 입력 시트 구분(type) — 지출 / 입금 / 이동
- 배치(적는 순서): 구분·누가 → 금액 → 자주 쓰는 내역 → 카테고리 → 메모 → 날짜 → 결제수단 → 계좌 → 바닥 버튼. 금액·카테고리·메모는 375×667에서도 스크롤 없이 보여야 한다(`test_ui_flow.js`)
- 토글 버튼 3개: `tgExp`(지출)·`tgInc`(입금)·`tgTrf`(이동). `setType(t)`가 고른 칸(`.on`)과 행 표시를 토글
- **'이동'(계좌간 이동)** 선택 시: 카테고리·결제수단·계좌 행(`#rowCategory/#rowMethod/#rowAccount`) 숨김 → 출금/입금계좌 행(`#rowFromAccount/#rowToAccount`) 노출. `fFromAccount`·`fToAccount` 셀렉트는 계좌 마스터로 채움
- 저장 시 `saveTransfer()`가 거래 2건 insert: 출금계좌 `지출` + 입금계좌 `입금`, 둘 다 `category=TRANSFER_CAT('계좌간 이동')`. 계좌 탭 잔액은 정확히 반영(출금 −, 입금 +)
- **소비/수입 통계에서 제외**: `isNeutral(r)`(이동 또는 잔액 맞추기) 헬퍼로 `expOf/incOf`·`aggCat`·분석 집계·한도 spent에서 이동을 빼서 총지출·총수입·분류·분석이 부풀지 않음. **계좌 탭(`viewAccount`)은 이원화**: 잔액(`bal`·계좌별)은 이동 포함(계좌간 돈 흐름에 필요), 내역의 지출·수입 두 칸은 둘 다 제외. 새 집계엔 `!isNeutral(r)`을 넣을 것
- 내역(list)엔 이동이 **한 줄**로 보인다(`mergeTransfers`: 제목 `출금계좌 → 입금계좌`, 금액은 부호·색 없음). 날짜별 소계도 이동·잔액 맞추기 제외라, 보이는 금액의 합과 소계가 다를 수 있음(의도된 동작)
- **수정**: 이동도 고칠 수 있다(2026-12-23). `editEntry`가 두 leg를 함께 열고 `saveTransfer`가 한 요청으로 저장한다. 이동을 지출로, 지출을 이동으로 바꾸는 것은 막아 둔다(구분 버튼이 '이동'만 보인다)
- **짝 삭제**: `delEntry(id)`가 `transferMate`로 짝을 찾아 `.in("id",[id,mate])`로 함께 삭제 + 구글 시트 백업도 양쪽 전송. 되돌리면 둘 다 돌아온다
- ⚠️ `계좌간 이동`·`잔액 맞추기`는 앱이 쓰는 이름이라 설정에서 카테고리로 추가할 수 없다(`addMaster`) — 사용자가 만들면 그 지출이 모든 합계에서 조용히 빠진다
- **짝 없는 leg 감지**: `orphanTransfers()`가 남는 쪽을 반환 → `orphanBanner()`가 계좌 탭 상단에 경고. 한쪽만 남으면 **그 계좌 잔액이 금액만큼 틀어지는데 `isTransfer`로 통계에서도 빠져 화면 어디에도 안 드러난다**(구 시트 이관분으로 추정되는 50만원 건이 그렇게 숨어 있었음 — 코드 경로로는 재현 불가). 짝 판정은 `transferPairs` 한 곳뿐이다

### 모바일 대응 주의사항
- `<input list="datalist">` 사용 금지 → iOS Safari 미지원
- **입력 시트의 버튼은 화면 바닥에 붙는다**(`.s-foot` sticky). 키보드가 뜨면 `syncKb()`가 시트를 그만큼 줄여 그 위에 남는다
- **토스트는 시트보다 위**(z-index 70), 시트가 열려 있으면 화면 위쪽에 뜬다. ⚠️ 2026-12-23까지 z-index 40이라 시트(50) 뒤에 가려 '필수' 안내가 아예 안 보였다
- 금액 칸은 상자 없이 밑줄 하나 + 42px + 오른쪽 '원'(`.amtw`·`.amt-u`) — 시트에서 가장 중요한 값이라 크기로 위계를 준다(색은 안 늘린다)
- ⚠️ **입력칸 글자는 16px 이상**(2026-10-05). iOS 사파리는 그보다 작은 칸에 포커스하면 화면을 확대하고 되돌리지 않는다 —
  금액·메모·검색·한도 칸이 전부 14~15px였다. 새 입력칸을 만들면 `1rem` 이상으로. 좁은 행의 매핑 셀렉트(`.tym-sel`)만
  `@supports (-webkit-touch-callout:none)`(iOS 전용)에서 16px로 키운다. `test_input_habit.js`가 클래스별로 검사한다
- 새 입력 시트는 금액 칸에 **자동 포커스**(`openSheet` 끝). 탭 핸들러 안에서 동기로 불러야 iOS가 키보드를 띄운다 — `setTimeout`으로 미루지 말 것
- **날짜 필드는 네이티브 `<input type=date>`를 투명하게 덮고 표시만 직접 그린다**(2026-08-24).
  브라우저가 그리는 `yyyy. mm. dd.`(한국 로케일)는 **CSS·`lang` 속성으로 못 바꾼다** — 3종을 실측해 확인했다.
  탭은 여전히 네이티브가 받으므로 폰의 날짜 휠/캘린더는 그대로 뜬다. 표시는 `8월 24일 (월) 오늘`(올해가 아니면 연도까지), 양옆 ‹ ›로 하루씩.
  - ⚠️ `.date-native`에 `pointer-events:none`을 붙이지 말 것 — 폰에서 날짜를 아예 못 고르게 된다
  - ⚠️ `.date-disp`의 `pointer-events:none`도 지우지 말 것 — 지금은 DOM 순서 덕에 없어도 동작하지만,
    이게 있어야 순서가 바뀌어도 안전하다(둘 다 실측으로 갈랐다)
  - ⚠️ `$("fDate").value`를 코드로 바꾸는 곳(`openSheet`·`editEntry`)에서 **`syncDateDisp()`를 함께 부를 것**.
    빠뜨리면 값은 들어 있는데 칸이 비어 보인다 — `test_date_field.js`가 이 경우로 FAIL 한다
  - `input.value`는 여전히 `YYYY-MM-DD`라 저장·수정·시트 백업 로직은 영향 없다
- 카테고리·결제수단·계좌는 **버튼 묶음**(넘치면 하단 시트 피커): 값은 숨김 `<select>`에 저장, 표시는 `updateSelBtn(selId)`
- 피커 클래스 `.picker-ov`/`.picker-sht`는 입력 피커(`#pickerOv`)와 기기 사용자 모달(`#duOv`) **공용** — CSS 수정 시 둘 다 영향. 잔액 맞추기·한도 제안·고정 지출은 화면을 다 덮는 `.fs`(제목줄 `.s-top`, 바닥 `.s-foot`는 입력 시트와 같은 것)라 '바깥 누르기'가 없다
- 피커 시트(`.picker-sht`)는 높이를 `dvh`로(vh 금지 — 모바일 툴바에 하단 잘림) + `padding-bottom:env(safe-area-inset-bottom)` 필수. 열릴 때 배경 `#overlay` 스크롤 잠금(`overflow:hidden`)
- `position: fixed` 오버레이는 `overflow-y: auto` 필수
- 입력 시트(`#overlay`) 열릴 때 `body.sheet-open{overflow:hidden}`으로 배경 스크롤 잠금 + `.overlay`에 `overscroll-behavior:contain` 필수 (안 하면 시트 스크롤이 뒤 내역 리스트로 전파돼 비침). `openSheet()`·`editEntry()`에서 클래스 추가, `closeSheet()`에서 제거

### 보안
경계는 **두 겹**이고, 둘 다 있어야 한다:
1. **앱** — 세션이 없으면 `loadAll()`을 호출하지 않는다 (위 '로그인 게이트')
2. **DB** — RLS가 `to authenticated` + anon `revoke`. 앱을 우회해 REST를 직접 때려도 `401` (위 'RLS 정책')

⚠️ 1번만 있으면 **아무 의미 없다**. 배포된 HTML에 anon key가 들어 있으므로 그 키로 REST를 직접 호출하면
로그인 화면을 통째로 건너뛴다. 게이트는 UI 편의고, 실제 차단은 2번이다.

- `.mcp.json`엔 Supabase 연결정보 포함 → 커밋 금지. `.gitignore`에 `.mcp.json`·`PROGRESS.md`·`insert_master.ps1`·`_backup/` 등록됨
- **비밀번호는 코드·문서·커밋·대화 어디에도 남기지 않는다.** 스크립트에 필요하면 `BUDGET_PW` 환경변수로만 (`scripts/lib_auth.js`)
- 추적 파일: `public/index.html`·`wrangler.jsonc`·`scripts/*.js`·`docs/**`·`CLAUDE.md`·`backup_appscript.gs`·`.gitignore`.
  ⚠️ **리포에 넣는 것과 배포되는 것은 다르다** — 배포는 `public/`만. 리포는 public이므로 새 파일은 *공개 저장소에 올라가도 되는가*를 따로 판단할 것
- **잔여 위험(미해결)**: 구글 시트 백업 엔드포인트. `doPost`가 공유 시크릿(`BACKUP_SECRET`)을 검사하긴 하는데,
  그 값이 `backup_appscript.gs`(public 리포)와 배포된 `public/index.html:941` 양쪽에 평문으로 있다 →
  **사실상 무인증**이다. `/exec` URL과 시크릿을 아는 사람은 시트에 행을 넣거나(`upsert`), uuid를 알면 지울 수 있다(`delete`).
  읽기 경로는 없다. 브라우저에서 호출하는 구조상 시크릿을 숨길 방법이 없으므로, 고치려면 GAS를 앱 세션 검증으로 바꿔야 한다
- **사용자 입력 렌더링 규칙**: innerHTML에 들어가는 모든 사용자 문자열(메모·항목명·멤버명·계좌명)은 `esc()`, `onclick="fn('…')"` 인자는 `jsq()` 필수. 안 지키면 따옴표·`<` 든 입력에 UI가 깨짐 (2026-07 전면 적용됨)

---

## 현재 멤버
DB `members` 테이블 기준 (코드에 하드코딩 없음):
- 정우
- 지현

## PC ↔ 폰(클라우드) 동기화

PC 와 폰에서 번갈아 작업한다. **`main` 이 유일한 최신본**이다. `.claude/hooks/git-sync.js` 가 훅으로 돈다.

- 세션 시작·프롬프트마다 `origin/main` 을 자동으로 받는다(로컬 변경을 덮어쓰지 않는다).
- 완료한 작업: PC 에선 확인 → 커밋 → `git push origin main`. 클라우드 세션은 플랫폼이 정한 `claude/*` 브랜치에서 일하고, 커밋만 하면 응답 종료 시 훅이 `main` 에 올린다. 이 push 가 곧 Cloudflare 자동 배포다(가족이 쓰는 실서비스).
- 미완성 작업: 응답을 끝낼 때 `node .claude/hooks/git-sync.js park "하던 일 / 다음 할 일"`. `wip-*` 브랜치에만 저장되고 `main` 은 그대로다. 새 파일은 이번 작업에 필요한 것만 뒤에 나열한다. ⚠️ public 리포이므로 메모·파일에 비밀값과 개인 데이터를 넣지 않는다.
- 사용자가 기기를 옮긴다고 하면 대화에서 결정한 내용까지 메모에 담아 `park` 한다.
- 이어받기: 세션 시작 때 미완성 작업이 안내되면 사용자에게 알린다. 이어서 하자고 하면 `resume <브랜치>`, 버리라고 하면 `drop <브랜치>`.
- PR 을 만들지 않는다. force push 하지 않는다. 미완성 상태로 커밋하지 않는다 — 클라우드에선 커밋이 응답 종료 시 곧바로 `main` 에 올라간다.
- 클라우드 세션에는 `.env.local`·`.mcp.json`·Supabase MCP 가 없고 네트워크도 허용 목록만 통과한다. DB 작업과 실데이터 확인은 PC 에서 한다.
