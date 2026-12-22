# 3단계 — 홈·예산 구현 계획

**목표:** 앱을 열면 "얼마 더 써도 되나"가 먼저 보이고, 분류·한도 두 탭을 예산 하나로 합친다.

**설계:** `docs/superpowers/specs/2026-12-23-app-redesign-design.md` 4.3 (다르면 설계가 맞다. 아래 '설계에서 바꾼 것'만 예외)

**방식:** 이 세션에서 직접 구현한다. 실패하는 검사 → 구현 → 통과 순서.

## 지킬 것

- 계산 규칙은 새로 만들지 않는다. 지출은 `netSplit`, 한도 사용액은 `limitUsage`, 판정은 `limState`·`PACE_MIN`, 주기는 행마다 그 멤버 기준.
- 색은 토큰만, 입력칸 16px 이상, 누르는 영역 24px 이상, 사용자 문자열은 `esc`/`jsq`.
- 부분 로드 중에는 창 밖 데이터가 필요한 숫자를 그리지 않는다.
- 배포는 사용자 확인 뒤에만 한다.

## 설계에서 바꾼 것

- **'전체'의 누적 선은 '오늘'에 맞춘다.** 설계는 가로축을 '각자 주기의 몇째 날'로 잡았는데, 시작일이 다르면 한 사람은 29일째이고 다른 사람은 3일째라 두 선의 같은 자리가 서로 다른 시점을 가리킨다. 오늘을 0으로 두고 앞뒤 날수로 맞추면 오늘 자리의 값이 '지난 주기 이맘때' 비교와 항상 같다. 한 사람이면 원래 설계와 같은 그림이다.
- **한도 제안은 이미 있는 한도를 덮지 않는다.** 그사이 다른 기기에서 정한 한도가 있으면 건너뛴다(`ignoreDuplicates`). 되돌리기도 실제로 새로 만든 것만 지운다.
- **결제수단별 금액은 환불을 빼기 전 금액이다.** 환불 입금에는 결제수단이 없어서 어디서 뺄지 알 수 없다. 화면에 그렇게 적는다.

## 놓치기 쉬운 상황 (각 과제의 검사에 넣는다)

1. 앱을 켜 둔 채 날이 바뀜 → 다시 보면 '오늘'과 남은 날이 새 날짜로 바뀐다.
2. 한도를 적는 중에 자동 갱신이 돎 → 적던 숫자가 남는다.
3. 자동 갱신 실패와 '되돌리기' 안내가 겹침 → 되돌리기 버튼을 덮지 않는다.
4. 앞날 날짜로 미리 적은 지출 → 누적 선의 끝값이 합계와 같다.
5. 지난 주기 기록이 전혀 없음 → 비교 문장을 쓰지 않는다.

## 과제

### 1. 계산 조각 — `public/index.html`

- `periodAt(member, off)` / `periodRows(off, rows=myRows())`: `viewedPeriod`·`scoped`가 이것을 쓴다.
- `budgetOf(m, off=0) → {lim, used, rest, days, daily, n}`: 한도를 정한 카테고리만. `daily`는 100원 단위 내림, 0 아래로 안 내려간다.
- `spendCurve(off) → {from, end, v}`(`v[i]`는 `from+i`일의 값): 오늘을 0으로 둔 누적 지출. 값은 그날까지의 행을 `netSplit`에 넣은 지출 합계.
- `suggestLimits(m) → [[카테고리, 금액]]`: 지난 두 주기 `limitUsage` 평균을 만원 단위로 올림. 기록이 한 주기뿐이면 그 값.
- `homeTodos()`: 초과 → 임박 → 속도 → 마지막 기록이 4일 이상 전.
- [x] `scripts/test_home.js` 실패하는 검사 → 구현 → PASS

### 2. 홈·예산 화면과 탭

- `TABS` = home, list, budget, analysis, acct. 설정은 헤더 버튼(`goTab('master')`). 시작 탭과 뒤로가기 바닥 기록은 `home`.
- `viewHome()`, `viewBudget()`, `toggleBud(k)`, `budDrill(k)`, `openBudget(m, cat)`, 한도 제안 시트 `#sugOv`(`openSug`·`toggleSug`·`saveSug`).
- 없앤다: `viewCategory`, `catCard`, `viewLimit`, `limEdit`, `limitMember`, 헤더 ↻.
- `RECENT_DAYS` 45 → 70. `needsFullRows`: 지난 주기 탐색은 내역·예산에서만 막는다.
- [x] `test_limit_view.js`·`test_tax.js`·`test_ledger.js`·`test_boot_cache.js`를 예산 화면으로 옮김 → PASS

### 3. 자동 갱신

- `visibilitychange` → 30초 넘었으면 `syncInBackground()`. 입력 시트가 열려 있으면 닫힌 뒤에.
- 실패하면 `최신 내역을 못 불러왔어요 [다시 시도]`. 설정에 `지금 다시 불러오기`.
- [x] `test_home.js`에 검사 추가 → PASS

### 4. 실화면 확인·문서

- [x] `test_back_nav`·`test_ui_flow`·`audit_ux`·`shot_theme`·`perf_logic` 갱신, 전체 검사, 변이 검사
- [x] 라이트·다크·320px 화면을 눈으로 확인
- [x] `CLAUDE.md` 갱신
