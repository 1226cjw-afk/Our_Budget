// 내역·계좌 단위테스트 — 이동 한 줄·이동 수정·삭제 되돌리기·잔액 맞추기. 브라우저·실 DB 없이 ~3초.
//
//   node C:\Users\1226c\Projects\Our_Budget\scripts\test_ledger.js [다른파일.html]
//
// 왜 필요한가: 전부 **조용히 틀리는** 종류다. 화면은 멀쩡하고 잔액이나 합계만 어긋난다.
//   ① 같은 날 같은 금액의 이동이 두 쌍이면 엉뚱한 쪽끼리 묶인다 → 하나를 고치면 다른 이동의 계좌가 바뀐다
//   ② 이동을 고칠 때 한쪽만 저장되면 두 계좌 잔액이 어긋난다
//   ③ 되돌리기가 화면용 값(_t)을 DB로 보내거나, 실패했는데 내역이 사라진다
//   ④ 잔액을 맞춘 차액이 수입·지출·한도·연말정산·월간 리포트에 섞인다
//   ⑤ 오래 열어 둔 화면에서 맞추면 다른 기기에서 적은 내역을 빼먹은 차액이 저장된다
// ⚠️ 실 DB·구글 시트를 건드리지 않는다 — lib_app.js 의 가짜만 쓴다.
const fs = require("fs"), os = require("os"), path = require("path");
const { spawnSync } = require("child_process");
const { appCode, boot: bootApp, seed, norm, uuid, COLS } = require("./lib_app.js");

const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const code = appCode(SRC);
const boot = (db, delay) => bootApp(code, db, delay || (() => 3));

let fails = 0;
const ok = (name, cond, note) => {
  if (!cond) fails++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && note ? "  — " + note : ""}`);
};
// 한 묶음이 예외로 죽어도 나머지는 돌린다 — 구현 전에도 무엇이 비었는지 한 번에 보이게
const part = async (name, fn) => { try { await fn(); } catch (e) { ok(name, false, "예외: " + String(e.message).slice(0, 140)); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const J = (A, x) => JSON.parse(A.ev(`JSON.stringify(${x})`));
const TRF = "계좌간 이동", ADJ = "잔액 맞추기", T0 = "2026-09-01T00:00:00+00:00", T1 = "2026-09-02T00:00:00+00:00";
const picked = (A, id) => A.$(id).selectedIndex < 0 ? null : A.$(id).value;
const writes = A => A.calls.filter(c => c.table === "transactions" && c.op !== "select");
// 이동 한 쌍. id 를 직접 줘서 정렬 순서(날짜↓, id↑)를 정한다
const pair = (a, b, date, amount, from, to, x = {}) => [
  norm({ id: a, date, amount, type: "지출", category: TRF, member: "정우", account: from, memo: `${from} → ${to}`, created_at: T0, ...x }),
  norm({ id: b, date, amount, type: "입금", category: TRF, member: "정우", account: to, memo: `${from} → ${to}`, created_at: T0, ...x }),
];
function base() {
  const db = seed();
  db.master_data = [["정우", "국민"], ["정우", "적금"], ["정우", "비상금"], ["지현", "신한"]].map(([member, value]) => ({ member, type: "account", value }));
  ["식비", "교통", "생활비"].forEach(value => ["정우", "지현"].forEach(member => db.master_data.push({ member, type: "category", value })));
  return db;
}

(async () => {
  // ── 1. 짝 찾기 ─────────────────────────────────────────
  await part("짝 찾기", async () => {
    const db = base(), d = db.today;
    // 같은 날 같은 금액 두 쌍. id 순서로만 짝지으면 국민→비상금, 적금→국민 으로 엇갈린다
    const p1 = pair("a1", "a4", d, 50000, "국민", "적금"), p2 = pair("a2", "a3", d, 50000, "적금", "비상금", { created_at: T1 });
    const lone = pair("a5", "zz", d, 70000, "국민", "적금")[0];
    db.transactions = [...db.transactions, ...p1, ...p2, lone];
    const A = boot(db); await A.ev("loadAll()");
    const mate = id => { const m = J(A, `transferMate(ROWS.find(r=>r.id==='${id}'))`); return m && m.id; };
    ok("같은 날 같은 금액이 두 쌍이어도 함께 저장한 것끼리 묶인다", mate("a1") === "a4" && mate("a2") === "a3" && mate("a4") === "a1", [mate("a1"), mate("a2")].join());
    ok("짝이 없으면 null", mate("a5") === null);
    ok("짝 없는 이동만 경고 대상", J(A, "orphanTransfers().map(r=>r.id)").join() === "a5");
    const before = JSON.stringify(J(A, "ROWS"));
    const m = J(A, "mergeTransfers(ROWS)"), t = m.filter(r => r.category === TRF);
    ok("이동 5행이 3줄로 묶인다", t.length === 3 && m.length === J(A, "ROWS.length") - 2, t.map(r => r.id).join());
    ok("묶인 줄은 출금 행이고 입금 계좌를 안다", t.find(r => r.id === "a1").to === "적금" && t.find(r => r.id === "a2").to === "비상금" && !t.find(r => r.id === "a5").to);
    ok("묶어도 원본 행은 그대로", JSON.stringify(J(A, "ROWS")) === before);
    // 옛 이관분: created_at 이 모두 같으면 메모로 가른다
    const db2 = base();
    db2.transactions = [...pair("b1", "b4", d, 9000, "국민", "적금"), ...pair("b2", "b3", d, 9000, "적금", "비상금")];
    const B = boot(db2); await B.ev("loadAll()");
    ok("저장 시각까지 같으면 메모가 같은 것끼리", J(B, "transferMate(ROWS.find(r=>r.id==='b1'))").id === "b4");
  });

  // ── 2. 내역 한 줄 ───────────────────────────────────────
  await part("내역 한 줄", async () => {
    const db = base(), d = db.today;
    const row = x => norm({ id: uuid(), date: d, amount: 11500, type: "지출", category: "식비", member: "정우", account: "국민", method: "체크", memo: "점심", ...x });
    db.transactions = [row({ id: "c1" }), row({ id: "c2", memo: "", method: "", amount: 300 }), row({ id: "c3", memo: `<b>"x"` }),
                       ...pair("c4", "c5", d, 500000, "국민", "비상금"), pair("c6", "zz", d, 70000, "국민", "적금")[0]];
    const A = boot(db); await A.ev("loadAll()"); A.ev("tab='list'; memberFilter='정우'; scope='all'; searchQ=''");
    const h = A.ev("listResultsHtml()"), items = h.match(/<button[^>]*class="item"[\s\S]*?<\/button>/g) || [];
    const by = id => items.find(x => x.includes(`editEntry('${id}')`)) || "";
    const title = x => (x.match(/class="i-t">([\s\S]*?)<\/span>/) || [])[1], sub = x => (x.match(/class="i-sub">([\s\S]*?)<\/span>\s*<\/span>/) || [])[1] || "";
    ok("행 하나가 버튼 하나다(안에 다른 버튼이 없다)", items.length === 5 && items.every(x => x.match(/<button/g).length === 1) && !/삭제/.test(h), `${items.length}줄`);
    ok("제목은 메모, 아랫줄은 카테고리와 결제수단", title(by("c1")) === "점심" && /식비, 체크/.test(sub(by("c1"))), title(by("c1")) + " / " + sub(by("c1")));
    ok("메모가 없으면 카테고리가 제목, 아랫줄은 계좌", title(by("c2")) === "식비" && /국민/.test(sub(by("c2"))) && !/식비/.test(sub(by("c2"))), sub(by("c2")));
    ok("메모의 < 와 따옴표가 그대로 글자로 나온다", title(by("c3")) === "&lt;b&gt;&quot;x&quot;", title(by("c3")));
    ok("이동은 한 줄, 부호 없이", title(by("c4")) === "국민 → 비상금" && !by("c5") && />500,000원</.test(by("c4")), by("c4").slice(0, 300));
    ok("짝 없는 이동은 어느 쪽이 없는지 보인다", /입금 쪽/.test(by("c6")));
    ok("건수는 보이는 줄 수와 같다", />5건</.test(A.ev("listHeadHtml(scoped())")));
    ok("한 사람만 볼 때는 이름을 안 적는다", !/정우/.test(items.join("")));
    A.ev("memberFilter='전체'");
    ok("'전체'에서는 이름을 적는다", /정우/.test(A.ev("listResultsHtml()").match(/<button[^>]*class="item"[\s\S]*?<\/button>/)[0]));
    A.ev("ROWS.filter(isTransfer).forEach(r=>{ r.memo='여행 자금' }); searchQ='비상금'");   // 메모에 계좌 이름이 없을 때
    ok("입금 계좌 이름으로 찾아도 이동이 나온다", />1건</.test(A.ev("listHeadHtml(scoped())")) && A.ev("listResultsHtml()").includes("editEntry('c4')"));
  });

  // ── 3. 이동 수정·복사 ────────────────────────────────────
  await part("이동 수정", async () => {
    const db = base(), d = db.today;
    db.transactions.push(...pair("d1", "d2", d, 50000, "국민", "적금", { method: "이체" }));
    const A = boot(db); await A.ev("loadAll()");
    const n0 = J(A, "ROWS.length");
    A.ev("editEntry('d1')");
    ok("이동을 누르면 두 계좌가 채워진 수정 시트가 열린다", A.ev("editId") === "d1" && A.ev("typeVal") === "이동" &&
       picked(A, "fFromAccount") === "국민" && picked(A, "fToAccount") === "적금" && A.$("fAmount").value === "50,000");
    ok("자동으로 붙은 메모는 비워 둔다(계좌를 바꾸면 새로 붙는다)", A.$("fMemo").value === "");
    ok("수정 중엔 지출·입금으로 못 바꾼다", A.$("tgExp").style.display === "none" && A.$("tgInc").style.display === "none" && A.$("tgTrf").style.display === "");
    A.$("fAmount").value = "60,000"; A.ev("ensureOpt('fToAccount','비상금')");
    const w0 = writes(A).length;
    await A.ev("saveEntry()");
    const w = writes(A).slice(w0), a = db.transactions.find(r => r.id === "d1"), b = db.transactions.find(r => r.id === "d2");
    ok("두 행을 한 요청으로 저장한다", w.length === 1 && w[0].op === "upsert" && w[0].payload.length === 2, w.map(x => x.op).join());
    ok("두 행이 함께 바뀐다", a.amount === 60000 && b.amount === 60000 && a.account === "국민" && b.account === "비상금" && a.type === "지출" && b.type === "입금" && a.date === b.date);
    ok("메모가 새 계좌로 다시 붙는다", a.memo === "국민 → 비상금" && b.memo === "국민 → 비상금", a.memo);
    ok("옛 행의 결제수단·만든 시각은 그대로", a.method === "이체" && b.method === "이체" && a.created_at === T0);
    ok("건수가 그대로고 화면에 바로 반영된다", J(A, "ROWS.length") === n0 && J(A, "ROWS.find(r=>r.id==='d2')").account === "비상금");

    A.ev("editEntry('d2')");
    ok("입금 쪽 행으로 열어도 출금·입금이 안 뒤집힌다", picked(A, "fFromAccount") === "국민" && picked(A, "fToAccount") === "비상금");
    A.$("fMemo").value = "여행 자금"; await A.ev("saveEntry()");
    A.ev("editEntry('d1')");
    ok("직접 적은 메모는 남는다", A.$("fMemo").value === "여행 자금");

    A.$("fAmount").value = "1"; db.__fail = true;
    await A.ev("saveEntry()"); db.__fail = false;
    ok("저장이 실패하면 두 행 모두 그대로고 시트가 열려 있다", A.ev("editId") === "d1" && J(A, "ROWS.find(r=>r.id==='d1')").amount === 60000 && J(A, "ROWS.find(r=>r.id==='d2')").amount === 60000);

    A.$("fAmount").value = "60,000"; A.ev("copyEntry()");
    ok("이동도 복사할 수 있다", A.ev("editId") === null && A.ev("editLegs") === null && picked(A, "fToAccount") === "비상금" && A.$("tgExp").style.display === "");
    await A.ev("saveEntry()");
    ok("복사하면 두 행이 늘고 원래 이동은 그대로", J(A, "ROWS.length") === n0 + 2 && db.transactions.find(r => r.id === "d1").memo === "여행 자금" && J(A, "orphanTransfers().length") === 0);
    A.ev("openSheet()");
    ok("새 입력 시트에는 구분 셋이 다 보인다", ["tgExp", "tgInc", "tgTrf"].every(id => A.$(id).style.display === ""));
  });
  await part("짝 없는 이동 고치기", async () => {
    const db = base();
    db.transactions.push(pair("zz", "e1", db.today, 70000, "국민", "적금")[1]);   // 입금만 남은 행
    const A = boot(db); await A.ev("loadAll()");
    A.ev("editEntry('e1')");
    ok("빠진 쪽은 비어 있고 무엇이 빠졌는지 알린다", picked(A, "fFromAccount") === null && picked(A, "fToAccount") === "적금" && /출금/.test(A.$("sheetDone").textContent), A.$("sheetDone").textContent);
    const w0 = writes(A).length;
    await A.ev("saveEntry()");
    ok("빠진 계좌를 안 고르면 저장하지 않는다", writes(A).length === w0);
    A.ev("ensureOpt('fFromAccount','국민')"); await A.ev("saveEntry()");
    const legs = db.transactions.filter(r => r.category === TRF), made = legs.find(r => r.id !== "e1");
    ok("저장하면 빠진 쪽이 생겨 짝이 맞는다", legs.length === 2 && made && made.type === "지출" && made.account === "국민" && /^[0-9a-f-]{36}$/.test(made.id) && J(A, "orphanTransfers().length") === 0);
  });

  // ── 4. 삭제와 되돌리기 ───────────────────────────────────
  await part("삭제와 되돌리기", async () => {
    const db = base(); db.transactions.push(...pair("f1", "f2", db.today, 50000, "국민", "적금"));
    const A = boot(db); await A.ev("loadAll()");
    A.ev("confirm = () => { throw new Error('확인 창이 떴다') }");
    const target = db.transactions.find(r => r.memo === "m3"), keep = JSON.stringify(target), n0 = db.transactions.length;
    await sleep(20);
    const s0 = A.env.sent.length;
    ok("묻지 않고 바로 지운다", (await A.ev(`delEntry('${target.id}')`)) === true && !db.transactions.some(r => r.id === target.id) && !J(A, "ROWS").some(r => r.id === target.id));
    const w0 = writes(A).length;
    await A.ev("runUndo()");
    const back = db.transactions.find(r => r.id === target.id);
    ok("되돌리면 id·만든 시각까지 똑같이 돌아온다", JSON.stringify(back) === keep, JSON.stringify(back));
    ok("화면에도 돌아온다", J(A, "ROWS.length") === n0 && J(A, "ROWS").some(r => r.id === target.id));
    await sleep(5);
    const sentRow = writes(A).slice(w0)[0].payload[0];
    ok("DB에 표의 열만 보낸다(_t 가 안 섞인다)", Object.keys(sentRow).every(k => COLS.includes(k)), Object.keys(sentRow).join());
    ok("구글 시트에도 지우기 → 다시 넣기가 간다", A.env.sent.slice(s0).map(x => x.action + x.id).join() === `delete${target.id},upsert${target.id}`);
    const w1 = writes(A).length; await A.ev("runUndo()");
    ok("되돌리기는 한 번만 된다", writes(A).length === w1);

    await A.ev("delEntry('f2')");
    ok("이동은 짝까지 지워진다", !db.transactions.some(r => r.category === TRF));
    await A.ev("runUndo()");
    ok("이동을 되돌리면 두 행이 다 돌아온다", db.transactions.filter(r => r.category === TRF).length === 2 && J(A, "orphanTransfers().length") === 0);

    await A.ev(`delEntry('${target.id}')`); db.__fail = true;
    await A.ev("runUndo()"); db.__fail = false;
    ok("되돌리기가 실패하면 다시 시도할 수 있다", !db.transactions.some(r => r.id === target.id) && A.ev("typeof _undoFn") === "function");
    await A.ev("runUndo()");
    ok("다시 시도하면 돌아온다", JSON.stringify(db.transactions.find(r => r.id === target.id)) === keep);
    await A.ev(`delEntry('${target.id}')`); A.ev("toast('다른 안내')");
    const w2 = writes(A).length; await A.ev("runUndo()");
    ok("다른 안내가 덮은 뒤에는 되돌리기가 안 눌린다", writes(A).length === w2);
    db.__fail = true; const n1 = J(A, "ROWS.length"), other = J(A, "ROWS[0].id");
    const r = await A.ev(`delEntry('${other}')`); db.__fail = false;
    ok("삭제가 실패하면 화면에 그대로 남는다", !r && J(A, "ROWS.length") === n1);
  });

  // ── 5. 잔액 맞추기 ──────────────────────────────────────
  const fit = (A, m, a, v) => { A.ev(`closeBal(); openBal('${m}','${a}')`); A.$("balAmt").value = v; };
  await part("잔액 맞추기", async () => {
    const db = base(); const A = boot(db); await A.ev("loadAll()");
    const real = (m, a) => db.transactions.filter(r => r.member === m && r.account === a).reduce((s, r) => s + (r.type === "입금" ? r.amount : -r.amount), 0);
    ok("앱이 말하는 잔액 = 내역의 합", A.ev("balOf('정우','국민')") === real("정우", "국민"));
    fit(A, "정우", "국민", "1,000,000");
    const want = 1000000 - real("정우", "국민"), n0 = db.transactions.length;
    await Promise.all([A.ev("saveBal()"), A.ev("saveBal()")]);
    const adj = db.transactions.filter(r => r.category === ADJ);
    ok("차액 한 건이 저장된다(두 번 눌러도)", db.transactions.length === n0 + 1 && adj.length === 1 && adj[0].amount === Math.abs(want) && adj[0].type === (want > 0 ? "입금" : "지출"), JSON.stringify(adj));
    ok("오늘 날짜, 그 사람, 그 계좌로", adj[0].date === db.today && adj[0].member === "정우" && adj[0].account === "국민" && adj[0].method === "");
    ok("맞춘 뒤 잔액이 실제와 같다", real("정우", "국민") === 1000000 && A.ev("balOf('정우','국민')") === 1000000);
    fit(A, "정우", "국민", "400,000"); await A.ev("saveBal()");
    ok("줄어든 경우도 맞는다", real("정우", "국민") === 400000 && db.transactions.filter(r => r.category === ADJ && r.type === "지출").length >= 1);
    const n1 = db.transactions.length;
    fit(A, "정우", "국민", "400,000"); await A.ev("saveBal()");
    ok("이미 맞으면 아무것도 저장하지 않는다", db.transactions.length === n1);
    fit(A, "정우", "국민", ""); await A.ev("saveBal()");
    ok("비워 두고 누르면 저장하지 않는다", db.transactions.length === n1);
    fit(A, "정우", "국민", "0"); await A.ev("saveBal()");
    ok("0원으로도 맞출 수 있다", real("정우", "국민") === 0);

    // 다른 기기에서 적은 내역이 이 화면에 아직 없다
    const n2 = db.transactions.length;
    fit(A, "지현", "신한", "500,000");
    db.transactions.push(norm({ id: uuid(), date: db.today, amount: 12000, type: "지출", category: "식비", member: "지현", account: "신한", memo: "다른 폰", created_at: T0 }));
    await A.ev("saveBal()");
    ok("그사이 다른 기기에서 적었으면 저장하지 않고 다시 보여준다", db.transactions.length === n2 + 1 && A.ev("bal && bal.seen") === real("지현", "신한"));
    await A.ev("saveBal()");
    ok("한 번 더 누르면 새 잔액 기준으로 맞는다", real("지현", "신한") === 500000);

    // 저장이 가는 중에(응답 전) 한 번 더 누른다
    const db2 = base(), B = boot(db2, c => c.op === "insert" ? 60 : 3); await B.ev("loadAll()");
    fit(B, "정우", "국민", "1,000,000");
    const first = B.ev("saveBal()"); await sleep(30);
    const c0 = B.calls.length, again = B.ev("saveBal()"); await sleep(5);   // 가짜 DB 는 요청을 다음 차례에 센다
    ok("저장 중에 다시 누르면 아무 요청도 안 보낸다", B.calls.length === c0);
    await Promise.all([first, again]);
    ok("저장 중에 다시 눌러도 한 건", db2.transactions.filter(r => r.category === ADJ).length === 1);

    // 최신을 못 받으면 저장하지 않는다
    const n3 = db.transactions.length;
    fit(A, "지현", "신한", "1"); A.ev("fetchTransactions = async () => { throw new Error('연결 끊김') }");
    await A.ev("saveBal()");
    ok("최신 내역을 못 받으면 저장하지 않는다", db.transactions.length === n3 && A.ev("!!bal && !bal.busy"));
  });
  await part("맞춘 기록 열기·지우기", async () => {
    const db = base(); const A = boot(db); await A.ev("loadAll()");
    fit(A, "정우", "국민", "1,000,000"); await A.ev("saveBal()");
    const id = db.transactions.find(r => r.category === ADJ).id;
    A.ev(`editEntry('${id}')`);
    ok("맞춘 기록은 수정 시트가 아니라 안내가 열린다", A.ev("editId") === null && /국민/.test(A.$("balBody").innerHTML) && A.ev("bal") === null && !!A.$("balDel").onclick);
    await A.ev(`delEntry('${id}')`);
    ok("지우면 잔액이 돌아온다", !db.transactions.some(r => r.category === ADJ));
    await A.ev("runUndo()");
    ok("그것도 되돌릴 수 있다", A.ev("balOf('정우','국민')") === 1000000);
    const h = A.ev("memberFilter='정우'; viewAccount()");
    ok("계좌에 마지막으로 맞춘 날이 보인다", new RegExp(`>${Number(db.today.slice(5, 7))}/${Number(db.today.slice(8))}에 맞췄어요`).test(h));
    ok("내역이 없는 등록 계좌도 보인다(처음 잔액을 넣을 수 있게)", /비상금/.test(h) && /openBal\('정우','비상금'\)/.test(h));
    const all = A.ev("memberFilter='전체'; viewAccount()");
    ok("'전체'에서는 누구 계좌인지 보인다", /openBal\('지현','신한'\)/.test(all) && /지현/.test(all.slice(all.indexOf("acard"))));
  });

  // ── 6. 조정은 어떤 집계에도 섞이지 않는다 ────────────────────
  await part("집계 제외", async () => {
    const run = async adjust => {
      const db = base();
      db.master_data.push({ member: "정우", type: "method", value: "카드" });
      db.transactions.forEach((r, i) => { if (r.member === "정우") r.method = i % 3 ? "카드" : ""; });
      db.tax_map = [{ member: "정우", type: "method", value: "카드", kind: "credit" }];
      // 큰 금액 하나와 작은 금액 여럿(튄 지출), 같은 메모로 두 주기에 걸친 것(반복 지출)까지 — 섞이면 반드시 티가 나게 고른 값이다
      const old = new Date(Date.now() - 35 * 864e5).toISOString().slice(0, 10), t = db.today;
      if (adjust) [["입금", 9000000, t, ""], ["지출", 8000000, t, ""], ["지출", 40000, t, "반복"], ["지출", 40000, old, "반복"], ["지출", 40000, old, ""], ["입금", 30000, old, ""]]
        .forEach(([type, amount, date, memo]) => ["정우", "지현"].forEach(member =>
          db.transactions.push(norm({ id: uuid(), date, amount, type, category: ADJ, member, account: member === "정우" ? "국민" : "신한", memo, created_at: T0 }))));
      const A = boot(db); await A.ev("loadAll()");
      A.ev("memberFilter='전체'; scope='current'; anView='spend'");
      const out = {};
      for (const [k, x] of Object.entries({
        "지출 합계": "expOf(ROWS)", "수입 합계": "incOf(ROWS)", "카테고리별": "aggCat(ROWS)", "결제수단별": "aggCat(ROWS,'method')",
        "정산 흐름": "catFlows(ROWS)", "한도 사용액": "limitUsage(ROWS)", "분석 순액": "netSplit(ROWS)", "튄 지출": "bigSpends(ROWS)",
        "연말정산 계산": "taxCalc('정우')", "연말정산 금액": "[tyAmounts('정우','category'),tyAmounts('정우','method')]",
        "연말정산 항목": "[tyItems('정우','category'),tyItems('정우','method')]", "입력 습관": "habitRows('정우').map(r=>r.id).length",
        "자주 쓰는 내역": "oftenRows('정우')", "단골 계좌": "topAccountFor('정우','없는것')",
        "홈 화면": "viewHome().replace(/<div class=.cal.>[^]*?고정 지출/,'')", "예산 화면": "viewBudget()",
        "예산 화면(한 사람)": "(memberFilter='정우',viewBudget())", "예산 화면(결제수단별)": "(memberFilter='전체',catBy='method',viewBudget())",
        "한도 제안": "(catBy='category',suggestLimits('정우'))", "분석 화면": "viewAnalysis()", "연말정산 화면": "viewTaxYear()",
        "내역의 쓴 돈·들어온 돈": "(memberFilter='전체',scope='all',tab='list',listHeadHtml(scoped()).split('class=\"cnt\"')[0])",
        "내역의 카테고리별": "(listBy='category',listResultsHtml())", "내역의 결제수단별": "(listBy='method',listResultsHtml())",
      })) out[k] = A.ev(`JSON.stringify(${x})`);
      out.rows = A.ev("ROWS.length"); out.bal = A.ev("balOf('정우','국민')");
      return out;
    };
    const a = await run(false), b = await run(true);
    ok("(전제) 조정 12건이 들어갔고 잔액은 바뀐다", b.rows === a.rows + 12 && b.bal === a.bal + 9000000 - 8000000 - 120000 + 30000, `${a.rows}→${b.rows}, ${a.bal}→${b.bal}`);
    Object.keys(a).filter(k => !["rows", "bal"].includes(k)).forEach(k => ok(`조정을 넣어도 그대로: ${k}`, a[k] !== undefined && a[k] === b[k]));
  });

  // ── 7. 월간 리포트 — 실제 스크립트를 가짜 DB 응답으로 돌린다 ──────
  await part("월간 리포트", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ob-ledger-"));
    const run = adjust => {
      const db = base();
      // 직전 주기에 확실히 들도록 25~55일 전에도 깔아 둔다
      const day = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
      for (let i = 0; i < 40; i++) db.transactions.push(norm({ id: "r" + i, date: day(20 + i), amount: 1000 * (i + 5), type: "지출", category: "식비", member: "정우", account: "국민", memo: "점심", created_at: T0 }));
      if (adjust) for (let i = 0; i < 40; i++) db.transactions.push(norm({ id: "x" + i, date: day(20 + i), amount: 7000000, type: i % 2 ? "입금" : "지출", category: ADJ, member: "정우", account: "국민", memo: "", created_at: new Date().toISOString() }));
      const pre = path.join(dir, `pre${adjust}.js`);
      fs.writeFileSync(pre, `const p=require.resolve(${JSON.stringify(path.join(__dirname, "lib_auth.js"))}),db=${JSON.stringify(db)};
        require.cache[p]={id:p,filename:p,loaded:true,exports:{HOST:"x",dbHeaders:async()=>({}),req:async(m,u)=>({status:200,headers:{},body:JSON.stringify(db[u.split("/")[3].split("?")[0]]||[])})}};`);
      const r = spawnSync(process.execPath, ["-r", pre, path.join(__dirname, "monthly_report.js"), "facts", "정우"], { encoding: "utf8", env: { ...process.env, BUDGET_AUTH: "" } });
      return r.status === 0 ? r.stdout : "오류: " + r.stderr.slice(0, 200);
    };
    const a = run(0), b = run(1);
    ok("(전제) 리포트 재료에 지출이 있다", /"expense": [1-9]/.test(a), a.slice(0, 200));
    ok("조정을 넣어도 월간 리포트가 그대로", a === b, "달라진 첫 줄: " + (a.split("\n").find((l, i) => l !== b.split("\n")[i]) || ""));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // ── 8. 특별한 이름의 카테고리는 만들 수 없다 ──────────────────
  await part("예약된 이름", async () => {
    const db = base(); const A = boot(db); await A.ev("loadAll()");
    const n0 = db.master_data.length; A.ev("masterMember='정우'");
    for (const v of [ADJ, TRF]) { A.$("m_input_category").value = v; await A.ev(`addMaster(Object.keys(MASTER_TYPE).find(k=>MASTER_TYPE[k]==='category'))`); A.$("m_input_categories").value = v; await A.ev(`addMaster(Object.keys(MASTER_TYPE).find(k=>MASTER_TYPE[k]==='category'))`); }
    ok("'잔액 맞추기'·'계좌간 이동' 카테고리는 추가되지 않는다", db.master_data.length === n0, "만들면 그 지출이 합계에서 조용히 빠진다");
  });

  await sleep(30);
  console.log(fails ? `\n${fails}건 FAIL` : "\nALL PASS");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
