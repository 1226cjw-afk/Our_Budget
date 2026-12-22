// 저장 직후 즉시 반영(낙관적 갱신) 단위테스트 — 브라우저·실 DB 없이 ~2초.
//
//   node C:\Users\1226c\Projects\Our_Budget\scripts\test_optimistic.js [다른파일.html]
//
// 왜 필요한가: 예전엔 저장 → 전체 재로드(표 6개 + 거래 전량) → 그제야 새 행이 보였다.
// 한국→싱가포르 DB 왕복이 가장 비싼 구간인데 가장 자주 하는 동작에 왕복이 두 번 붙어 있었다.
// 지금은 insert가 돌려준 행을 ROWS에 바로 넣고(patchRows) 동기화는 뒤에서 돈다(syncInBackground).
// 이 구조는 **조용히 틀리는** 방식이 셋 있다 — 전부 화면으로는 잘 안 보인다:
//   ① 로컬에 넣은 순서가 DB 정렬과 다르면 동기화가 끝날 때 같은 날 행들이 자리를 바꿔 튄다
//   ② 동기화가 연달아 돌 때 먼저 출발한 쪽 응답이 늦게 오면 방금 저장한 행이 사라진다
//   ③ 결과가 같은데도 다시 그리면 진입 애니메이션이 한 번 더 돌아 깜빡인다
// 그리고 '저장하고 계속'(2026-12-23): 두 번 눌러 두 건이 되거나, 실패했는데 적던 내용이 사라지거나,
// 닫고 새로 연 시트를 옛 응답이 건드리는 것.
// ⚠️ 실 DB를 건드리지 않는다 — 가짜 sb만 쓴다(테스트 DB 없음, 가족 실데이터다).
const path = require("path");
const { appCode, boot: bootApp, seed, norm, uuid, dbOrder } = require("./lib_app.js");

const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const code = appCode(SRC);
const boot = (db, delay) => bootApp(code, db, delay);

let fails = 0;
const ok = (name, cond, note) => {
  if (!cond) fails++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && note ? "  — " + note : ""}`);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

const RTT = 60;
const txRows = A => JSON.parse(A.ev("JSON.stringify(ROWS)"));
const dbRowsSorted = db => db.transactions.slice().sort(dbOrder).map(r => r.id);

(async () => {
  // ── 1. 소스 구조 ─────────────────────────────────────────
  ok("patchRows·syncInBackground가 있다", /function patchRows\s*\(/.test(code) && /async function syncInBackground\s*\(/.test(code));
  for (const f of ["saveEntry", "saveTransfer", "delEntry", "saveLimit",
                   "setTaxMap", "applyTaxSuggest", "saveTySalary", "resetTySalary"]) {
    const i = code.indexOf(`async function ${f}(`), j = code.indexOf("\nasync function", i + 10);
    const body = code.slice(i, j < 0 ? undefined : j);
    ok(`${f}가 전체 재로드를 기다리지 않는다`, i >= 0 && !/await\s+reloadAndRender\(\)/.test(body),
       "저장 뒤 왕복이 다시 직렬로 붙는다");
  }

  // 설정의 삭제는 확인을 거친다(내역 삭제는 묻지 않는 대신 되돌릴 수 있다 — test_ledger.js)
  {
    const dm = code.slice(code.indexOf("async function delMaster("), code.indexOf("async function delMaster(") + 600);
    ok("카테고리·결제수단·계좌 삭제는 확인을 거친다", /if\(!confirm\(/.test(dm.slice(0, dm.indexOf("sb.from"))),
       "바로 옆이 연말정산 셀렉트라 잘못 누르면 확인 없이 지워진다");
  }

  // ── 2. CRUD 재로드는 '최근 45일' 쿼리를 내지 않는다 ─────────
  {
    const A = boot(seed(), () => 1);
    await A.ev("loadAll()");
    ok("onPartial 없는 loadAll은 gte(최근분) 쿼리를 안 낸다",
       !A.calls.some(c => c.table === "transactions" && c.gte), "버려질 쿼리가 매번 하나 더 나간다");
    const B = boot(seed(), () => 1);
    await B.ev("loadAll(()=>{})");
    ok("onPartial이 있으면 여전히 최근분을 먼저 받는다", B.calls.some(c => c.table === "transactions" && c.gte));
  }

  // ── 3. 저장 → 왕복 1회만에 화면 반영, 동기화 결과가 같으면 다시 안 그린다 ──
  {
    const db = seed();
    const A = boot(db, () => RTT);
    await A.ev("loadAll()");
    A.ev("openSheet()");
    A.$("fDate").value = db.today; A.$("fAmount").value = "12,345";
    A.ev("ensureOpt('fCategory','식비'); ensureOpt('fMethod',''); ensureOpt('fAccount','국민')");
    A.$("fMemo").value = "새 행";
    const n0 = txRows(A).length, calls0 = A.calls.length;
    const t0 = Date.now();
    await A.ev("saveEntry()");
    const dt = Date.now() - t0;
    const after = txRows(A);
    ok(`저장이 왕복 1회 안에 끝난다 (${dt}ms, RTT ${RTT}ms)`, dt < RTT * 1.8, "재로드 왕복을 기다리고 있다");
    ok("저장 직후 ROWS에 새 행이 있다", after.length === n0 + 1 && after.some(r => r.memo === "새 행"));
    ok("새 행에 _t(주기 판정용 숫자)가 심겼다", after.every(r => typeof r._t === "number"));
    ok("로컬 순서 = DB 정렬", JSON.stringify(after.map(r => r.id)) === JSON.stringify(dbRowsSorted(db)),
       "동기화가 끝날 때 같은 날 행들이 자리를 바꿔 튄다");
    ok("저장 직후 동기화가 출발했다(아직 진행 중)", A.calls.length > calls0 + 1);
    const setsBefore = A.env.mainSets();
    await sleep(RTT * 4);
    ok("동기화 뒤에도 ROWS가 같다", JSON.stringify(txRows(A)) === JSON.stringify(after));
    ok("결과가 같으면 다시 그리지 않는다(깜빡임 없음)", A.env.mainSets() === setsBefore,
       `innerHTML ${A.env.mainSets() - setsBefore}회 재주입`);
  }

  // ── 4. 다른 기기 입력이 동기화로 들어오면 그때는 다시 그린다 ──
  {
    const db = seed();
    const A = boot(db, () => 5);
    await A.ev("loadAll()");
    db.transactions.push(norm({ id: uuid(), date: db.today, amount: 777, type: "지출", category: "식비",
                                member: "지현", account: "신한", memo: "다른 폰" }));
    const s0 = A.env.mainSets();
    await A.ev("syncInBackground()");
    ok("새 데이터가 오면 다시 그린다", A.env.mainSets() > s0 && txRows(A).some(r => r.memo === "다른 폰"));
  }

  // ── 5. 응답 역전: 먼저 출발한 동기화가 늦게 와도 새 행을 지우지 않는다 ──
  {
    const db = seed();
    let nFull = 0;
    // 거래 전량 select만: 첫 동기화는 느리게(250ms), 두 번째는 빠르게
    const A = boot(db, c => c.table === "transactions" && c.op === "select" && !c.gte ? (++nFull === 2 ? 250 : 10) : 10);
    await A.ev("loadAll()");                       // nFull=1 (초기 로드)
    const p1 = A.ev("loadAll()");                  // nFull=2 — 느림, 아래 insert 전 상태를 읽는다
    await sleep(20);
    db.transactions.push(norm({ id: uuid(), date: db.today, amount: 1, type: "지출", category: "식비",
                                member: "정우", account: "국민", memo: "늦게 들어온 행" }));
    const p2 = A.ev("loadAll()");                  // nFull=3 — 빠름
    const [r1, r2] = await Promise.all([p1, p2]);
    ok("늦게 온 옛 응답은 버려진다(false)", r1 === false && r2 === true);
    ok("최신 응답의 행이 남는다", txRows(A).some(r => r.memo === "늦게 들어온 행"),
       "먼저 출발한 쪽이 늦게 와서 방금 들어온 행을 지웠다");
  }

  // ── 6. 수정 · 이동 · 삭제 · 한도 ─────────────────────────
  {
    const db = seed();
    const A = boot(db, () => 5);
    await A.ev("loadAll()");
    const target = db.transactions.find(r => r.type === "지출");
    A.ev(`editEntry('${target.id}')`);
    A.$("fAmount").value = "99,000"; A.$("fMemo").value = "고침";
    const n0 = txRows(A).length;
    await A.ev("saveEntry()");
    const e = txRows(A).find(r => r.id === target.id);
    ok("수정이 즉시 반영된다(건수 그대로)", txRows(A).length === n0 && e && e.amount === 99000 && e.memo === "고침");

    A.ev("openSheet(); setType('이동'); ensureOpt('fFromAccount','국민'); ensureOpt('fToAccount','신한')");
    A.$("fAmount").value = "50,000";
    await A.ev("saveEntry()");
    const legs = txRows(A).filter(r => r.category === "계좌간 이동");
    ok("이동 2건이 즉시 반영된다", legs.length === 2 && legs.some(r => r.type === "입금") && legs.some(r => r.type === "지출"));

    await sleep(40);
    await A.ev(`delEntry('${legs[0].id}')`);
    ok("이동 삭제는 짝까지 즉시 빠진다", txRows(A).filter(r => r.category === "계좌간 이동").length === 0);

    A.$("lim_정우_교통").value = "50,000";
    await A.ev("saveLimit('정우','교통')");
    ok("한도 저장이 즉시 반영된다", A.ev("LIMITS['정우']['교통']") === 50000);
    A.$("lim_정우_식비").value = "";
    await A.ev("saveLimit('정우','식비')");
    ok("빈값 저장은 한도를 즉시 지운다", A.ev("LIMITS['정우']['식비']") === undefined);
    await sleep(40);
    ok("동기화 뒤 DB와 일치", JSON.stringify(txRows(A).map(r => r.id)) === JSON.stringify(dbRowsSorted(db)));
    ok("동기화 뒤에도 한도가 유지된다", A.ev("LIMITS['정우']['교통']") === 50000 && A.ev("LIMITS['정우']['식비']") === undefined);
  }

  // ── 7. 연말정산 매핑·총급여 — 저장 왕복 1회로 화면 반영, 전체 재로드를 기다리지 않는다 ──
  // 예전엔 셀렉트 하나마다 전체 재로드를 기다렸고, 연달아 바꾸면 먼저 끝난 재로드가 옛 맵으로 다시 그렸다
  {
    const db = seed();
    const A = boot(db, () => RTT);
    await A.ev("loadAll()");
    ok("(전제) tax_map 이 있다", A.ev("TAX_READY") === true);
    let t0 = Date.now();
    await A.ev("setTaxMap('정우','method','신용','credit')");
    let dt = Date.now() - t0;
    ok(`매핑 저장이 왕복 1회 안에 끝난다 (${dt}ms, RTT ${RTT}ms)`, dt < RTT * 1.8, "재로드 왕복을 기다리고 있다");
    ok("결제수단 매핑이 즉시 반영된다", A.ev("MTMAP['정우']['신용']") === "credit");
    await A.ev("setTaxMap('정우','method','','none')");
    ok("'(미지정)' 결제수단(빈 문자열 키)도 매핑된다", A.ev("MTMAP['정우']['']") === "none");
    await A.ev("setTaxMap('정우','category','월급','income')");
    ok("소득 매핑은 CTMAP 으로", A.ev("CTMAP['정우']['월급']") === "income" && A.ev("MTMAP['정우']['월급']") === undefined);
    await A.ev("setTaxMap('정우','method','신용','')");
    ok("빈 kind 는 매핑을 즉시 해제한다", A.ev("MTMAP['정우']['신용']") === undefined);

    A.$("ty_sal").value = "52,000,000";
    t0 = Date.now();
    await A.ev("saveTySalary('정우')");
    dt = Date.now() - t0;
    ok(`총급여 저장이 왕복 1회 안에 끝난다 (${dt}ms)`, dt < RTT * 1.8);
    ok("총급여 수동값이 즉시 반영된다", A.ev("TY_SALARY['정우']") === 52000000);

    await sleep(RTT * 4);
    ok("동기화 뒤에도 매핑·총급여가 유지된다(DB와 일치)",
       A.ev("CTMAP['정우']['월급']") === "income" && A.ev("MTMAP['정우']['']") === "none" &&
       A.ev("MTMAP['정우']['신용']") === undefined && A.ev("TY_SALARY['정우']") === 52000000);
    await A.ev("resetTySalary('정우')");
    ok("총급여 초기화가 즉시 반영된다", A.ev("TY_SALARY['정우']") === undefined);

    // 미분류 일괄 추천 — 올해 지출이 있는 결제수단만 저장·반영한다
    const yr = String(new Date().getFullYear());
    db.transactions.push(norm({ id: uuid(), date: db.today, amount: 5000, type: "지출", category: "식비",
                                member: "지현", method: "우리 체크카드", account: "신한", memo: "체크" }));
    await A.ev("loadAll()");
    await A.ev("applyTaxSuggest('지현','method')");
    ok("일괄 추천이 즉시 반영된다", db.today.startsWith(yr) && A.ev("MTMAP['지현']['우리 체크카드']") === "check");
  }

  // ── 8. 설정 저장이 스냅샷까지 갱신한다 ──
  // 안 하면 다음 접속의 캐시 화면이 옛 시작일로 주기를 잘라, 최신 데이터가 올 때 숫자가 한 번 튄다
  {
    const db = seed();
    const A = boot(db, () => 5);
    await A.ev("loadAll()");
    await sleep(20);   // 첫 로드의 스냅샷 저장(idle)
    const cfgOf = () => (JSON.parse(A.env.localStorage.getItem("ourbudget.snapshot") || "null") || { cfg: [] }).cfg;
    ok("(전제) 첫 스냅샷엔 옛 시작일", cfgOf().some(r => r.key === "billing_start_정우" && r.value === "25"));
    A.$("m_billing_start_정우").value = "10";
    await A.ev("saveBillingStart('정우')");
    ok("결제 시작일이 즉시 반영된다", A.ev("BILLING_STARTS['정우']") === 10);
    A.$("set_warn").value = "90";
    await A.ev("saveAppSetting('warn_threshold','set_warn',50,99,80,'%')");
    await sleep(60);
    ok("결제 시작일 저장이 스냅샷까지 갱신한다", cfgOf().some(r => r.key === "billing_start_정우" && r.value === "10"),
       "다음 접속 캐시 화면이 옛 주기로 그려진다");
    ok("앱 설정 저장이 스냅샷까지 갱신한다", cfgOf().some(r => r.key === "warn_threshold" && r.value === "90"));
  }

  // ── 9. 저장하고 계속 — 시트를 닫지 않고 이어 적는다 ──
  const picked = (A, id) => A.$(id).selectedIndex < 0 ? null : A.$(id).value;
  const fill = (A, amount, memo, cat = "식비") => {
    A.$("fAmount").value = amount; A.$("fMemo").value = memo; A.ev(`ensureOpt('fCategory','${cat}')`);
  };
  const inserts = A => A.calls.filter(c => c.table === "transactions" && c.op === "insert").length;
  {
    const db = seed();
    const A = boot(db, () => RTT);
    await A.ev("loadAll()");
    const n0 = txRows(A).length;
    A.ev("openSheet(); stepDate(-3)");
    const day = A.$("fDate").value;
    A.ev("ensureOpt('fMethod','신용'); ensureOpt('fAccount','신한'); acctAuto=false");
    fill(A, "10,000", "첫째");
    const p = A.ev("saveEntry(true)");
    ok("누른 즉시 금액·메모·카테고리가 비워진다(응답을 안 기다린다)",
       A.$("fAmount").value === "" && A.$("fMemo").value === "" && picked(A, "fCategory") === null,
       "iOS는 누른 순간이 아니면 키보드를 안 띄운다");
    fill(A, "99", "겹침");
    await A.ev("saveEntry(true)");
    ok("응답이 오기 전에 또 눌러도 저장은 한 번", inserts(A) === 1, inserts(A) + "번 저장됐다");
    await p;
    ok("시트가 열린 채로 저장된다", txRows(A).length === n0 + 1 && A.ev("sheetSaved.length") === 1);
    ok("기다리는 동안 적은 다음 건이 지워지지 않는다", A.$("fAmount").value === "99" && A.$("fMemo").value === "겹침");
    ok("날짜·결제수단·직접 고른 계좌가 유지된다",
       A.$("fDate").value === day && picked(A, "fMethod") === "신용" && picked(A, "fAccount") === "신한");
    fill(A, "20,000", "둘째", "교통");
    await A.ev("saveEntry(true)");
    const mine = txRows(A).filter(r => r.memo === "첫째" || r.memo === "둘째");
    ok("두 건이 그 날짜로 이어 저장된다", mine.length === 2 && mine.every(r => r.date === day && r.method === "신용"));
    ok("몇 건 저장했는지, 합계가 얼마인지 보인다", /2건 저장, 합계 30,000원/.test(A.$("sheetDone").textContent), A.$("sheetDone").textContent);
    A.ev("closeSheet(); openSheet()");
    ok("시트를 닫으면 건수가 지워진다", A.ev("sheetSaved.length") === 0 && A.$("sheetDone").textContent === "");
    await sleep(RTT * 4);
    ok("동기화 뒤 DB와 일치", JSON.stringify(txRows(A).map(r => r.id)) === JSON.stringify(dbRowsSorted(db)));
  }
  {
    // 실패하면 적던 내용이 돌아온다
    const db = seed();
    const A = boot(db, () => 5);
    await A.ev("loadAll()");
    const n0 = txRows(A).length;
    A.ev("openSheet(); ensureOpt('fMethod','신용'); ensureOpt('fAccount','신한'); acctAuto=false");
    fill(A, "10,000", "실패할 것");
    db.__fail = true;
    await A.ev("saveEntry(true)");
    ok("저장이 실패하면 적은 내용이 그대로 돌아온다",
       A.$("fAmount").value === "10,000" && A.$("fMemo").value === "실패할 것" && picked(A, "fCategory") === "식비" &&
       picked(A, "fMethod") === "신용" && picked(A, "fAccount") === "신한");
    ok("실패한 건은 저장 건수에 안 들어간다", A.ev("sheetSaved.length") === 0 && txRows(A).length === n0);
    ok("실패를 알린다", /연결 실패/.test(A.$("toast").textContent), A.$("toast").textContent);
    db.__fail = false;
    await A.ev("saveEntry(true)");
    ok("다시 누르면 저장된다", txRows(A).length === n0 + 1);
  }
  {
    // 응답 전에 닫고 새로 열었다 — 실패해도, 성공해도 새 시트를 건드리지 않는다
    for (const fail of [false, true]) for (const more of [true, false]) {
      const db = seed(); db.__fail = fail;
      const A = boot(db, () => 30);
      await A.ev("loadAll()");
      A.ev("openSheet(); ensureOpt('fMethod',''); ensureOpt('fAccount','국민')");
      fill(A, "10,000", "옛 시트");
      const p = A.ev(`saveEntry(${more})`);
      A.ev("closeSheet(); openSheet()");
      fill(A, "777", "새 시트", "교통");
      await p;
      ok(`닫고 새로 연 시트는 그대로다 (${more ? "저장하고 계속" : "저장"}, ${fail ? "실패" : "성공"})`,
         A.$("fAmount").value === "777" && A.$("fMemo").value === "새 시트" && A.ev("sheetSaved.length") === 0 && A.$("saveBtn").disabled === false);
    }
  }
  {
    // 이동도 이어서
    const db = seed();
    const A = boot(db, () => 5);
    await A.ev("loadAll()");
    A.ev("openSheet(); setType('이동'); ensureOpt('fFromAccount','국민'); ensureOpt('fToAccount','신한')");
    A.$("fAmount").value = "50,000";
    await A.ev("saveEntry(true)");
    ok("이동도 이어 저장되고 1건으로 센다", A.ev("sheetSaved.length") === 1 && A.ev("typeVal") === "이동" &&
       txRows(A).filter(r => r.category === "계좌간 이동").length === 2);
    ok("이동을 이어 적을 때 계좌 둘이 유지된다", picked(A, "fFromAccount") === "국민" && picked(A, "fToAccount") === "신한" && A.$("fAmount").value === "");
  }

  // ── 10. 필수값 — 지출인데 결제수단을 안 골랐으면 막는다 ──
  {
    const db = seed();
    db.master_data.push({ member: "정우", type: "method", value: "신용" });
    const A = boot(db, () => 5);
    await A.ev("loadAll()");
    A.ev("openSheet(); ensureOpt('fAccount','국민')");
    fill(A, "10,000", "결제수단 없음");
    await A.ev("saveEntry()");
    ok("지출인데 결제수단을 안 골랐으면 저장하지 않고 알린다", inserts(A) === 0 && /결제수단/.test(A.$("toast").textContent), A.$("toast").textContent);
    A.ev("setType('입금')");
    await A.ev("saveEntry()");
    ok("입금은 결제수단 없이도 저장된다", inserts(A) === 1);
    A.ev("openSheet(); ensureOpt('fMethod',''); ensureOpt('fAccount','국민')");
    A.$("fAmount").value = "10,000";
    await A.ev("saveEntry(true)");
    ok("카테고리를 안 골랐으면 저장하지 않고 알린다", inserts(A) === 1 && /카테고리/.test(A.$("toast").textContent), A.$("toast").textContent);
    ok("막혔을 땐 적은 금액이 지워지지 않는다", A.$("fAmount").value === "10,000");
  }

  // ── 11. 수정 시트의 삭제·복사 ──
  {
    const db = seed();
    const A = boot(db, () => 5);
    await A.ev("loadAll()");
    const n0 = txRows(A).length;
    const target = db.transactions.find(r => r.type === "지출" && r.date !== db.today), before = JSON.stringify(target);
    A.ev(`editEntry('${target.id}'); copyEntry()`);
    ok("복사하면 값은 그대로, 날짜만 오늘",
       A.$("fDate").value === db.today && A.ev("editId") === null && picked(A, "fCategory") === target.category &&
       picked(A, "fAccount") === target.account && A.$("fMemo").value === target.memo);
    await A.ev("saveEntry()");
    ok("복사해서 저장하면 한 건 늘고 원래 행은 그대로", txRows(A).length === n0 + 1 &&
       JSON.stringify(db.transactions.find(r => r.id === target.id)) === before, "원래 내역을 덮어썼다");

    A.ev(`editEntry('${target.id}')`); db.__fail = true;
    let seq = A.ev("_sheetSeq");
    await A.ev("delFromSheet()");
    ok("삭제가 실패하면 시트가 열린 채 그대로", A.ev("_sheetSeq") === seq && A.ev("editId") === target.id && txRows(A).length === n0 + 1);
    db.__fail = false;
    await A.ev("delFromSheet()");
    ok("삭제하면 행이 빠지고 시트가 닫힌다", A.ev("_sheetSeq") === seq + 1 && !txRows(A).some(r => r.id === target.id));
  }

  console.log(fails ? `\n${fails}건 FAIL` : "\nALL PASS");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
