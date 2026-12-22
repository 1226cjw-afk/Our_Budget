# 1단계 입력 시트 구현 계획

> 실행 방식: 이 세션에서 직접, 과제 순서대로 (superpowers:executing-plans). 배포(main 푸시)는 사용자 확인 뒤.

**Goal:** 지난 날짜의 내역을 이어 적을 때 금액·메모 타자 외에 3번 누르면 한 건이 끝나는 입력 시트.

**Architecture:** 값의 원본은 지금처럼 숨은 `<select>` 5개다(`saveEntry`·`editEntry`·피커가 그대로 읽는다). 피커를 여는 버튼 자리에 select를 비추는 버튼 묶음을 그린다. "아직 안 고름"은 새 상태 변수 없이 `selectedIndex === -1`로 나타낸다(결제수단의 '없음'은 `value=""` 옵션이라 서로 구별된다).

**Tech Stack:** `public/index.html` 단일 파일, 바닐라 JS, 검사는 `scripts/*.js`(Node + 헤드리스 Edge).

**Spec:** `docs/superpowers/specs/2026-12-23-app-redesign-design.md` 4.1

## Global Constraints

- 디자인 계약: `check_theme.js` 전 항목. radius 8px, 색은 토큰만, 그라데이션·블러 금지.
- 입력칸 16px 이상, 누르는 영역 24px 이상(권고 44px), 마이크로 라벨 11px 이상.
- innerHTML에 들어가는 사용자 문자열은 `esc()`, onclick 인자는 번호만 넘긴다(문자열을 넘기지 않는다).
- 실서비스 DB에 쓰지 않는다. 검사는 가짜 DB만.
- 첫 화면 경로(`loadAll`, 스냅샷, `<head>`)는 건드리지 않는다.

## Review Focus

1. `저장하고 계속`을 빠르게 두 번 누름 → 한 건만 저장된다 (과제 2)
2. 저장이 실패함 → 적던 내용이 그대로 돌아오고, 안내가 시트 **위에** 보인다 (과제 2)
3. 응답이 오기 전에 시트를 닫고 새로 엶 → 새 시트가 지워지지 않는다 (과제 2)
4. 고른 뒤 '누가'를 바꿈 → 그 사람에게 없는 카테고리·결제수단이 남지 않는다 (과제 1)
5. 폰 키보드가 떠 있음 → 저장 버튼이 키보드 위에 보인다 (과제 5)

---

### 과제 1: 고르는 버튼 묶음과 새 배치

**Files:** `public/index.html`(시트 HTML·CSS·`refreshCatList`·`updateSelBtn`·`openSheet`·`setType`·`setMember`), Test: `scripts/test_input_habit.js`

**Interfaces (Produces):**
- `CHIP_MAX = 6`, `CAT_ROOM = 9` (카테고리는 9개까지 전부 보인다 — 구현 때 바꿈)
- `updateSelBtn(selId)` — select 하나를 `#<selId>Chips`에 버튼으로 그린다. 앞 6개 + 넘치면 `다른 …`(피커). 6개 밖의 값을 골랐으면 `다른 …` 자리에 그 이름이 눌린 채로 보인다. 결제수단은 `없음`을 덧붙인다.
- `pickChip(selId, idx)` — 옵션 번호로 고른다. `pickOptIdx`와 같은 후처리(`afterPick(selId)`)를 탄다.
- `refreshCatList(keep)` — 옵션을 다시 채운다. `keep`이면 새 목록에 있는 값만 유지하고, 아니면 전부 '안 고름'.

- [x] 실패하는 검사: 새 시트에서 `fCategory.selectedIndex === -1`, `fMethod.selectedIndex === -1`; 카테고리를 고르면 그 단골 계좌; 결제수단이 등록 안 된 멤버는 `없음`이 골라짐; `입금`으로 바꾸면 입금에 자주 쓴 카테고리가 앞; 멤버를 바꾸면 그 사람에게 없는 값은 안 고름; 7번째 값을 고르면 묶음에 그 이름이 보임
- [x] FAIL 확인 → 구현 → PASS
- 배치: 구분·누가 한 줄 → 금액 → 자주 쓰는 내역 → 카테고리(3열) → 메모 → 날짜 → 결제수단 → 계좌 → 바닥 버튼. `.qamt`·`bumpAmt`·`.sel-btn`과 `*Disp`는 지운다.
- 입금일 때도 결제수단을 보인다(입금에도 거의 늘 적는다). 필수는 지출만.

### 과제 2: 저장하고 계속

**Files:** `public/index.html`(`saveEntry`·`saveTransfer`·`closeSheet`·`toast` CSS), Test: `scripts/test_optimistic.js`

**Interfaces (Produces):**
- `saveEntry(more)` / `saveTransfer(amount, more)`
- `sheetSaved: row[]` — 이 시트에서 이어 저장한 행. 여닫을 때 비운다. `renderSheetDone()`이 `N건 저장, 합계 …원`을 그린다.
- `clearForNext()` → 비우기 전 값(snapshot), `restoreForm(snap)`

- 비우기와 금액 칸 포커스는 **응답을 기다리지 않고 누른 즉시** 한다. iOS는 누른 순간이 아니면 키보드를 안 띄우고, 기다리는 동안 다음 금액을 칠 수 있다. 실패하면 `restoreForm`으로 되돌린다. 저장 버튼은 응답까지 잠근다.
- [x] 실패하는 검사: `saveEntry(true)` 뒤 날짜·결제수단·계좌 유지, 금액·메모·카테고리 비움, `sheetSaved.length === 1`; 응답 전에 다시 불러도 insert는 1회; insert가 오류면 금액·메모·카테고리·결제수단이 원래대로, `sheetSaved` 그대로; 응답 전에 닫고 새로 열어 적은 금액이 남아 있음; 이동도 이어 저장되고 계좌 둘이 유지; 지출인데 결제수단 안 고름이면 저장 안 함, 입금은 저장됨
- [x] FAIL 확인 → 구현 → PASS
- 토스트를 시트 위로 올린다. 시트가 열려 있을 때는 키보드에 안 가리게 위쪽에 띄운다.

### 과제 3: 날짜 하루씩

**Files:** `public/index.html`(`syncDateDisp`, 새 `stepDate(n)`), Test: `scripts/test_date_field.js`

- [x] 실패하는 검사: 오늘이면 표시 끝에 `오늘`, 하루 전이면 `어제`; `stepDate(-1)` 뒤 값이 하루 전; 오늘에서 `stepDate(1)`은 그대로이고 버튼이 `disabled`; 월 경계(2026-03-01 → 2026-02-28); 가운데를 누르면 여전히 `#fDate`가 받음
- [x] FAIL 확인 → 구현 → PASS

### 과제 4: 자주 쓰는 내역, 수정 시트의 삭제·복사

**Files:** `public/index.html`, Test: `scripts/test_input_habit.js`, `scripts/test_optimistic.js`

**Interfaces (Produces):**
- `oftenRows(m)` → `[{memo, category, method, amount|null}]` 최대 6개. 최근 200건의 지출 중 (메모, 카테고리, 결제수단)이 2회 이상. 금액은 늘 같았을 때만. 설정에서 지운 카테고리·결제수단이 든 것은 뺀다.
- `fillOften(i)` — 이미 적은 금액은 덮지 않는다.
- `delFromSheet()` — `delEntry(id)`가 `true`면 시트를 닫는다. `copyEntry()` — 수정 중인 값을 오늘 날짜의 새 입력으로.
- [x] 실패하는 검사: 위 규칙 각각 + 복사 뒤 저장하면 원래 행은 그대로이고 한 건 늘어남 + 삭제를 취소하면 시트가 열린 채
- [x] FAIL 확인 → 구현 → PASS

### 과제 5: 실제 화면 확인과 문서

**Files:** `scripts/test_ui_flow.js`, `scripts/shot_theme.js`·`scripts/audit_ux.js`(수정 시트 추가), `CLAUDE.md`

- 키보드: `visualViewport`로 가려진 높이를 `--kb`에 넣어 바닥 버튼을 그만큼 올린다. 확대(`scale > 1`)일 때는 무시한다.
- [x] 실제 좌표로 누르는 검사: 카테고리 → 메모 → 저장하고 계속 **3번**으로 두 번째 건이 저장됨; 390×844·375×667에서 금액·카테고리·메모가 스크롤 없이 바닥 버튼 위에 보임; 필수 안내가 시트 위에서 보임(`elementFromPoint`); 키보드 336px 흉내에서 저장 버튼이 그 위에 있음
- [x] 전체 검사 동시 실행, 라이트·다크 화면을 눈으로 확인
- [x] `CLAUDE.md` 함수 표·입력 시트 절·검사 목록 갱신

## 미루는 것

- 이동 복사: 이동은 아직 수정 시트가 안 열린다. 2단계(이동 수정)와 함께 한다.
- 삭제 뒤 되돌리기: 2단계. 그때까지 확인 창을 유지한다.
