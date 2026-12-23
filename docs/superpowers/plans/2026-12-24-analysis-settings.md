# 5단계 — 분석·설정 구현 계획

**목표:** 분석은 결론 한 문장부터 보여주고, 설정은 목록에서 골라 들어가게 한다. 차트 라이브러리를 없앤다.

**설계:** `docs/superpowers/specs/2026-12-23-app-redesign-design.md` 4.5 (다르면 설계가 맞다. 아래 '설계에서 바꾼 것'만 예외)

**방식:** 이 세션에서 직접 구현한다. 실패하는 검사 → 구현 → 통과 순서.

## 지킬 것

- 배포는 화면을 보여준 뒤 사용자 확인을 받고 한다. DB는 바꾸지 않는다(`analysis_periods` 값도 지우지 않는다).
- 분석의 숫자는 홈·예산과 같아야 한다. 계산 규칙(멤버별 주기, 같은 날까지 비교, 정산 상쇄, 연말정산 공식)은 그대로 둔다.
- 색은 토큰만, `linear-gradient` 금지(빗금은 SVG `pattern`), 글자 11px 이상, 입력칸 16px 이상, 누르는 영역 24px 이상, 사용자 문자열은 `esc`/`jsq`.
- 월간 리포트는 건드리지 않는다.

## 설계에서 바꾼 것

- **요약 문장의 금액은 원 단위까지.** 설계의 예시는 'N만원'인데, 홈이 같은 비교를 원 단위로 보여준다. 두 화면의 글자가 같아야 한다.
- **'어디서 달라졌나'는 6곳까지, 나머지는 '그 밖에 N곳' 한 줄.** 다 더하면 요약 문장의 차이와 같다.
- **그 줄을 누르면 내역으로 간다.** 달라진 것을 본 다음 할 일이 '왜?'이기 때문이다. 이번 주기에 쓴 게 없으면 지난 주기 내역을 연다.
- **'등록한 고정 지출 제외'는 홈과 같은 짝짓기로 판정한다.** 이름이 들어 있는지만 보면 `보험`을 등록한 사람의 큰 `자동차 보험`이 숨는다.
- **연말정산의 수단별 카드와 '남은 기간 비교' 막대는 계산 과정 안의 글로 옮긴다.** '남은 공제를 채우려면' 두 줄이 같은 질문에 답한다.
- **카테고리의 급여 구분은 돈이 들어온 적 있는 카테고리에만 보인다.** 식비에 급여냐고 묻지 않는다.
- **사용자·고정 지출·비밀번호는 이미 있는 시트를 열고, 내보내기·다시 불러오기·로그아웃은 바로 실행한다.** 하위 화면은 가족, 결제 주기, 카테고리, 결제수단, 계좌, 한도 경고 여섯 개다.
- **차트 색 토큰 `--s4`~`--s6`을 지운다.** 카테고리를 색으로 가르던 차트가 없어져 쓰는 곳이 없다. 연말정산의 세 색은 그대로다.

## 놓치기 쉬운 상황 (각 과제의 검사에 넣는다)

1. 앞날 날짜로 미리 적은 지출 → 홈과 똑같이 이번 주기 금액에 넣는다. 안 넣으면 두 화면의 차이가 갈린다.
2. 지난 주기 기록이 없는 새 사용자, 지출이 0건인 주기 → '덜 썼어요'라고 하지 않는다.
3. 설정 하위 화면에서 시트를 열고 뒤로가기 → 시트만 닫히고, 한 번 더 누르면 목록이다.
4. 연말정산에서 바로 설정 하위 화면으로 온 뒤 뒤로가기 → 연말정산으로 돌아간다.
5. 계산 과정을 펼친 채 화면이 다시 그려짐 → 접히지 않는다.

## 과제

### 1. 분석 › 지출 — `public/index.html`

- `AN_PERIODS`는 상수 3. `applyLoad`·`stateSig`·`saveAppSetting`에서 `analysis_periods`를 뺀다.
- `pairFixed(list, rows) → {고정 지출 id: 내역}`를 `fixedOf`에서 떼어낸다. `bigSpends(rows, skip)`: `skip`은 뺄 내역 id의 `Set`, 평소 금액을 잴 때는 넣는다.
- `spendDiff() → {ref, by, nets, prog, early, has, cur, prev, diff, rows:[{k,a,b,d}]}`, `viewAnalysis()`, `periodBars(x)`, `diffDrill(k)`.
- 지운다: `buildInsights`, `FIXED_CATS`, `setCatSlots`·`catColor`·`ETC_CAT`, 도넛·추이·반복 지출.
- [x] `scripts/test_analysis.js`(새 파일) 실패하는 검사 → 구현 → PASS

### 2. 분석 › 연말정산 — `public/index.html`

- `tyAdvice(t) → {t, b, go?}`. `go`는 `'methods'`·`'categories'`이고 결론 아래 `설정에서 고르기`가 된다. 판정 순서는 그대로.
- `viewTaxYear()`: 결론 → 공제 채운 정도 → 남은 공제를 채우려면 → 총급여 → 접어둔 계산 과정·월별·주의할 점. `tyOpen`에 펼친 칸을 기억한다.
- `monthBars()`·`pickMonth(i)`: 월별 막대 SVG. 달을 누르면 그 달 금액이 바뀐다. `tyColor`는 `var(--sN)` 문자열을 돌려준다.
- 지운다: `taxMapSection`, `drawTaxChart`.
- [x] `test_analysis.js`·`test_tax.js` → 구현 → PASS

### 3. 설정 — `public/index.html`

- 전역 `setView`(null이면 목록), `SET_VIEWS`, `openSet(k, m?)`, `setUp()`, `viewMaster()`(목록), `viewSet()`(하위 화면), `viewItems(key)`.
- `goTab(k, fromHistory, sub)`·`onNavBack`: 기록에 `set`을 담는다. 목록에서 들어온 기록엔 `up`을 달아, 화면의 `‹ 설정`이 기록을 새로 쌓지 않고 되돌아가게 한다.
- [x] `test_analysis.js`·`test_back_nav.js`·`test_ui_flow.js` → 구현 → PASS

### 4. chart.js 제거와 검사 정리

- `ensureChart`·`drawWhenChartReady`·`destroyCharts`·`cssVar`·`_renderSeq`와 안 쓰는 CSS를 지운다.
- `test_lazy_chart.js` → `test_head.js`로 이름을 바꾸고 `<head>` 순서 검사만 남긴다. 차트 라이브러리가 되살아나지 않는지도 본다.
- `check_theme`(색 순환·상한·테마 전환 검사 → SVG가 토큰을 직접 쓰는지), `test_samepoint`(같은 날까지 자르는 규칙만), `test_boot_cache`, `test_ledger`, `test_limit_view`, `shot_theme`, `audit_ux`, `perf_logic`, `measure_*`를 새 구조에 맞춘다.
- [x] 새 검사는 일부러 깨뜨려 FAIL을 확인한다
- [x] 전체 검사, 라이트·다크·320px 렌더를 눈으로 확인, `CLAUDE.md`·`docs/schema.md` 갱신

## 미루는 것

- 카테고리별 추이를 더 길게 보는 화면 — 예산에서 카테고리를 펼치면 최근 3주기가 나온다.
