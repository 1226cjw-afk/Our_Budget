# 2단계 내역·계좌 구현 계획

> 실행 방식: 이 세션에서 직접, 과제 순서대로 (superpowers:executing-plans). 배포(main 푸시)는 사용자 확인 뒤.

**Goal:** 내역은 메모가 제목인 한 줄로, 계좌간 이동은 한 줄로 보이고 수정된다. 지운 것은 되돌릴 수 있고, 계좌 잔액을 실제 잔액에 맞출 수 있다.

**Architecture:** 이동의 짝은 `transferPairs(rows)` 한 곳에서만 정한다(목록 묶기·수정·삭제·짝 없음 경고가 함께 쓴다). 잔액 조정은 `잔액 맞추기` 카테고리의 거래 1건이고, 집계는 `isNeutral`로 이동과 함께 뺀다. DB 표는 바꾸지 않는다.

**Tech Stack:** `public/index.html` 단일 파일, 바닐라 JS, 검사는 `scripts/*.js`(Node + 헤드리스 Edge).

**Spec:** `docs/superpowers/specs/2026-12-23-app-redesign-design.md` 4.2

## Global Constraints

- 디자인 계약(`check_theme.js`), 입력칸 16px 이상, 누르는 영역 24px 이상(권고 44px), 마이크로 라벨 11px·설명문 12px 이상.
- innerHTML의 사용자 문자열은 `esc()`, onclick 인자는 `jsq()`.
- 실서비스 DB와 구글 시트 백업에 쓰지 않는다. 검사는 가짜 DB만.
- 옛 조정 내역과 이미 저장된 이동은 옮기거나 고치지 않는다.
- 첫 화면 경로(`loadAll`, 스냅샷, `<head>`)는 건드리지 않는다.

## Review Focus

1. 같은 날 같은 금액의 이동이 두 쌍 → 서로 다른 쌍끼리 묶이지 않는다 (과제 1)
2. 되돌리기가 실패함(연결 끊김) → 지운 내역이 사라지지 않고 다시 시도할 수 있다 (과제 3)
3. 오래 열어 둔 화면에서 잔액을 맞춤 → 다른 기기에서 적은 내역을 빼먹은 채 틀린 차액이 저장되지 않는다 (과제 4)
4. 이동을 수정할 때 자동으로 붙은 메모(`A → B`) → 계좌를 바꾸면 메모도 따라 바뀐다 (과제 2)
5. 잔액 입력 중 폰 키보드 → `맞추기` 버튼이 키보드 위에 보인다 (과제 5)

---

### 과제 1: 짝 찾기와 내역 한 줄

**Files:** `public/index.html`(`orphanTransfers`·`dayGroupHtml`·`listResultsHtml`·`.item` CSS), Create: `scripts/lib_app.js`(`test_optimistic.js`의 가짜 DB·DOM을 옮김), `scripts/test_ledger.js`

**Interfaces (Produces):**
- `transferPairs(rows)` → `Map<id, 짝 행>`. 같은 멤버·날짜·금액의 반대 구분끼리. 후보가 여럿이면 `created_at`과 메모가 같은 것 → `created_at` → 메모 → 나머지 순(한 번에 저장한 두 행은 `created_at`이 같다).
- `transferMate(r, pool = ROWS)` → 짝 행 또는 `null`
- `mergeTransfers(rows)` → 짝이 있는 입금 행을 빼고, 출금 행은 `{...r, to: 입금계좌}` 복사본으로. 원본 행은 바꾸지 않는다. 검색은 묶은 뒤에 한다(`to`도 찾는다).
- 행은 `<button class="item">` 하나. 제목 = 메모(없으면 카테고리), 아랫줄 = 카테고리·결제수단(없으면 계좌), 멤버는 '전체' 필터일 때만. 이동·조정의 금액은 색을 쓰지 않는다.
- [x] 실패하는 검사 → 구현 → PASS

### 과제 2: 이동 수정·복사

**Files:** `public/index.html`(`editEntry`·`saveTransfer`·`copyEntry`), Test: `scripts/test_ledger.js`

**Interfaces (Produces):**
- `editLegs: {out, inn} | null` — 수정 중인 이동의 두 행. 없는 쪽은 `null`.
- `saveTransfer(amount, more)` — 수정이면 두 행을 `upsert([out, inn])` **한 요청**으로. 빠진 쪽 id는 `crypto.randomUUID()`. 옛 행의 `method`는 그대로 둔다.
- 수정 중에는 구분을 바꾸는 버튼을 감춘다. 복사하면 셋 다 보인다.
- [x] 실패하는 검사 → 구현 → PASS

### 과제 3: 삭제와 되돌리기

**Files:** `public/index.html`(`toast`·`delEntry`), Test: `scripts/test_ledger.js`, `scripts/test_optimistic.js`

**Interfaces (Produces):**
- `toastUndo(msg, fn, label = "되돌리기")` — 5초. `runUndo()`가 `fn`을 한 번만 부른다. 다른 `toast()`가 뜨면 사라진다.
- `restoreRows(rows)` — `_t`를 빼고 `upsert`(같은 `id`·`created_at`). insert가 아니라 upsert인 이유: 응답만 못 받은 뒤 다시 눌러도 오류가 안 난다. 실패하면 `다시 시도`가 뜬다.
- [x] 실패하는 검사 → 구현 → PASS

### 과제 4: 잔액 맞추기와 집계 제외

**Files:** `public/index.html`(`isAdjust`·`isNeutral`, 집계 함수, `viewAccount`, 새 시트 `#balOv`), `scripts/monthly_report.js`, Test: `scripts/test_ledger.js`, `scripts/test_net.js`

**Interfaces (Produces):**
- `ADJUST_CAT = "잔액 맞추기"`, `isAdjust(r)`, `isNeutral(r)`
- `balOf(member, account)`, `openBal(member, account)`, `saveBal()`, `openAdjust(row)`, `closeBal()`
- 저장 직전에 `loadAll()`로 최신을 받아 잔액을 다시 센다. 보여준 숫자와 다르면 저장하지 않고 다시 보여준다. 못 받으면 저장하지 않는다.
- 계좌 목록은 멤버별(설정에 등록했지만 내역이 없는 계좌도 0원으로). 행을 누르면 그 계좌 내역, `맞추기`는 옆 버튼.
- 월간 리포트는 조정 행을 처음부터 뺀다. 그래서 기록한 날 수·마지막 기록일에도 안 섞인다.
- `계좌간 이동`·`잔액 맞추기`라는 이름의 카테고리를 설정에서 만들 수 없게 막는다(만들면 그 지출이 집계에서 조용히 빠진다).
- [x] 실패하는 검사(조정 전·후 모든 집계와 화면이 같음) → 구현 → PASS

### 과제 5: 실제 화면 확인과 문서

**Files:** `scripts/lib_mock.js`(메모리에만 쓰는 저장, 구글 시트 백업 차단), `scripts/test_ui_flow.js`, `scripts/shot_theme.js`·`scripts/audit_ux.js`(화면 추가), `CLAUDE.md`, `docs/monthly-report.md`

- [x] 실제 좌표로: 행 → 수정 시트 → 삭제 → 되돌리기를 눌러 돌아옴; 이동 한 줄 → 수정; 맞추기 → 저장; 키보드 흉내에서 맞추기 버튼이 보임; 뒤로가기로 잔액 시트가 닫힘
- [x] 전체 검사 동시 실행, 변이 검사, 라이트·다크 화면을 눈으로 확인
- [x] `CLAUDE.md` 갱신

## 미루는 것

- 마이너스 잔액(마이너스 통장) 입력: 폰 숫자 키패드에 `-`가 없다. 필요해지면 따로 단다.
- 잔액이 이미 맞을 때 '맞춘 날' 기록: 금액 0원짜리 거래를 남기지 않는다.
