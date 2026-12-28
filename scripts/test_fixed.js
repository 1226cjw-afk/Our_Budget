// 고정 지출 — 나갈 날 계산, 기록 짝짓기, 홈에서 미리 빼기, 등록 후보, 시트의 저장·되돌리기, 표가 없을 때.
// 사용법: node scripts/test_fixed.js [파일]
// 브라우저 없이 앱 스크립트를 그대로 돌린다(lib_app.js). 데이터는 전부 합성이다.
const fs = require("fs"), path = require("path");
const { appCode, boot: bootApp, norm, uuid } = require("./lib_app.js");
const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const code = appCode(SRC);

let fails = 0;
const ok = (n, c, d) => { console.log((c ? "ok   " : "FAIL ") + n + (c || d === undefined ? "" : "  — " + d)); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const J = JSON.stringify;
const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const ago = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return ymd(d); };
const dayNo = s => Number(s.slice(8));
/* 오늘이 주기의 day째 날이 되는 시작일(1~28). 못 만들면 가장 가까운 날 */
const startFor = day => { const d = new Date(); d.setDate(d.getDate() - (day - 1)); return Math.min(28, d.getDate()); };

const base = () => ({ members: [{ name: "정우" }, { name: "지현" }], transactions: [], category_limits: [], tax_map: [], fixed_expenses: [],
  master_data: [...["식비", "주거", "구독", "월급"].map(v => ["category", v]), ["method", "카드"], ["method", "자동이체"], ["account", "국민"], ["account", "신한"]]
    .flatMap(([type, value]) => ["정우", "지현"].map(member => ({ member, type, value }))),
  app_settings: [{ key: "billing_start_정우", value: String(startFor(12)) }, { key: "billing_start_지현", value: String(startFor(12)) }] });
const tx = o => norm({ id: uuid(), member: "정우", type: "지출", category: "주거", account: "국민", method: "자동이체", memo: "", amount: 10000, date: ago(0), created_at: "2026-01-01T00:00:00+00:00", ...o });
/* due: 오늘부터 며칠 뒤에 나가는가 (음수면 지났다) */
const fx = ({ due = 5, ...o }) => ({ id: uuid(), member: "정우", name: "월세", category: "주거", amount: 500000, due_day: dayNo(ago(-due)), method: "자동이체", account: "국민", done_period: null, created_at: "2026-01-01T00:00:00+00:00", ...o });
const boot = (db, delay = () => 1) => bootApp(code, db, delay);
const load = async (db, mem = "정우") => { const A = boot(db); await A.ev("loadAll()"); A.ev(`memberFilter=${J(mem)}`); return A; };
const NO_TABLE = { fixed_expenses: { code: "PGRST205", message: "Could not find the table 'public.fixed_expenses' in the schema cache" } };
const SNAP = "ourbudget.snapshot";

(async () => {
  // ── ① 로드와 스냅샷 ───────────────────────────────────
  {
    const db = { ...base(), __error: NO_TABLE };
    db.category_limits.push({ member: "정우", category: "식비", monthly_limit: 300000 }); db.transactions.push(tx({ category: "식비" }));
    const A = await load(db); await sleep(20);
    ok("표가 없으면 '준비 안 됨'이고 경고 배너는 없다", A.ev("FIXED_READY") === false && A.ev("loadWarn.length") === 0 && A.ev("loadError") === null, J(A.ev("loadWarn")));
    ok("표가 없어도 홈은 그대로 나온다", A.ev("viewHome()").includes("290,000원 쓸 수 있어요"));
    const raw = A.env.localStorage.getItem(SNAP);
    ok("표가 없어도 첫 화면용 저장본은 남는다", !!raw);
    const B = boot(base()); B.env.localStorage.setItem(SNAP, raw || ""); B.env.localStorage.setItem("ourbudget.auth", "{}");
    ok("저장본으로 열어도 '표 없음'이 유지된다", B.ev("bootFromSnapshot()") === true && B.ev("FIXED_READY") === false && B.ev("loadWarn.length") === 0);
    A.ev("openFix('정우')");
    ok("고정 지출 화면은 설치 안내를 보인다", A.$("fixBody").innerHTML.includes("create table") && !A.$("fixBody").innerHTML.includes("더 나갈 돈"));

    const E = await load({ ...base(), __error: { fixed_expenses: { message: "연결 실패" } } }); await sleep(20);
    ok("다른 이유로 못 받으면 경고하고 저장본을 안 만든다", E.ev("loadWarn.includes('고정 지출')") && !E.env.localStorage.getItem(SNAP));
    E.ev("openFix('정우')");
    ok("그때는 설치 안내 대신 못 불러왔다고 한다", E.$("fixBody").innerHTML.includes("불러오지 못했어요") && !E.$("fixBody").innerHTML.includes("create table"));

    const db2 = base(); db2.fixed_expenses.push(fx({ due: 9 }), fx({ name: "넷플릭스", category: "구독", amount: "17000", due: 2 }));
    const C = await load(db2); await sleep(20);
    const D = boot(base()); D.env.localStorage.setItem(SNAP, C.env.localStorage.getItem(SNAP)); D.env.localStorage.setItem("ourbudget.auth", "{}"); D.ev("bootFromSnapshot()");
    ok("저장본으로 열어도 고정 지출이 같다", C.ev("FIXED.length") === 2 && D.ev("FIXED_READY") === true && J(D.ev("FIXED")) === J(C.ev("FIXED")));
    ok("금액은 숫자다", C.ev("FIXED.every(f=>typeof f.amount==='number')"));
    C.env.__T.p = { mem: { data: [{ name: "정우" }] }, tx: { data: [] }, lim: { data: [] }, mst: { data: [] }, cfg: { data: [] }, mtm: { data: [] } };
    ok("고정 지출 응답을 안 줘도 동작한다(월간 리포트)", (C.ev("applyLoad(__T.p)"), C.ev("FIXED_READY") === false && C.ev("FIXED.length") === 0 && C.ev("loadWarn.length") === 0));
    ok("앱 안 설치 SQL이 로그인한 사람에게만 연다", /to authenticated using \(true\) with check \(true\)/.test(C.ev("FIXED_DDL")) && /revoke all on public\.fixed_expenses from anon/.test(C.ev("FIXED_DDL")));
  }

  // ── ② 나갈 날 ─────────────────────────────────────────
  {
    const A = await load(base()); let bad = [];
    for (let sd = 1; sd <= 28; sd++) for (let k = 0; k < 26; k++) {
      A.env.__T.a = [sd, new Date(2027, k, 15)];
      const p = A.ev("(BILLING_STARTS['정우']=__T.a[0], __T.p=billingPeriod('정우',__T.a[1]), __T.p)"), s = ymd(p.start), e = ymd(p.end);
      for (const due of [1, sd - 1 || 1, sd, 15, 28, 29, 30, 31]) {
        const d = A.ev(`dueOf({due_day:${due}}, __T.p)`), last = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0).getDate();
        if (d < s || d > e || dayNo(d) !== Math.min(due, last)) bad.push([sd, s, e, due, d]);
      }
    }
    ok("어느 시작일이든 나갈 날이 주기 안에 있고, 없는 날은 말일이다", !bad.length, J(bad.slice(0, 3)));
  }

  // ── ③ 기록 짝짓기 ─────────────────────────────────────
  {
    const db = base();
    db.fixed_expenses.push(fx({ name: "보험", amount: 30000, due: -3 }), fx({ name: "자동차 보험", amount: 80000, due: 6 }), fx({ name: "넷플릭스", category: "구독", amount: 17000, due: 1 }),
      fx({ name: "관리비", due: -1 }), fx({ name: "회비", due: 0 }), fx({ member: "지현", name: "월세", due: 1 }));
    db.transactions.push(tx({ memo: "자동차보험 12월", amount: 81000, date: ago(1) }), tx({ memo: "넷플릭스", type: "입금", category: "구독" }), tx({ memo: "관리비", date: ago(40) }),
      tx({ memo: "회비", category: "계좌간 이동" }), tx({ memo: "월세" }));
    const A = await load(db), L = A.ev("fixedOf('정우')"), of = n => L.find(f => f.name === n);
    ok("메모에 이름이 들어 있으면 기록된 것(띄어쓰기 무시)", of("자동차 보험").hit && !of("자동차 보험").wait && of("자동차 보험").hit.amount === 81000);
    ok("한 건은 하나에만 붙는다 — 자동차 보험이 보험까지 지우지 않는다", !of("보험").hit && of("보험").wait);
    ok("환불·지난 주기·이동은 기록으로 안 친다", of("넷플릭스").wait && of("관리비").wait && of("회비").wait);
    ok("다른 사람의 기록으로 치지 않는다", A.ev("fixedOf('지현')")[0].wait === true);
    ok("안 나간 것이 먼저, 날짜순", L.map(f => f.name).join() === "보험,관리비,회비,넷플릭스,자동차 보험", L.map(f => f.name).join());
    ok("며칠 남았는지", of("보험").left === -3 && of("회비").left === 0 && of("넷플릭스").left === 1, J(L.map(f => [f.name, f.left, f.due])));

    const d2 = base(); d2.fixed_expenses.push(fx({ name: "가스", due: -2 }));
    d2.transactions.push(tx({ memo: "가스버너", category: "식비", date: ago(0) }), tx({ memo: "가스 12월분", date: ago(3) }));
    ok("이름이 든 메모가 여럿이면 카테고리가 같은 쪽", (await load(d2)).ev("fixedOf('정우')")[0].hit.memo === "가스 12월분");
    d2.transactions.push(tx({ memo: "가스", category: "식비", date: ago(4) }));
    ok("이름과 똑같은 메모가 있으면 그것부터", (await load(d2)).ev("fixedOf('정우')")[0].hit.memo === "가스");

    const d3 = base(); d3.fixed_expenses.push(fx({}));
    const B = await load(d3);
    B.ev("FIXED[0].done_period=ymd(billingPeriod('정우').start)");
    ok("'이미 적었어요'는 이번 주기에만 유효하다", B.ev("fixedOf('정우')[0].marked") === true && !B.ev("fixedOf('정우')[0].wait") &&
       B.ev("(FIXED[0].done_period=ymd(periodAt('정우',-1).start), fixedOf('정우')[0].wait)") === true);
  }

  // ── ④ 홈·예산에서 미리 빼기 ───────────────────────────
  {
    const db = base();
    db.category_limits.push({ member: "정우", category: "주거", monthly_limit: 600000 }, { member: "정우", category: "식비", monthly_limit: 200000 });
    db.transactions.push(tx({ category: "식비", amount: 50000 }));
    db.fixed_expenses.push(fx({ amount: 500000, due: 9 }), fx({ name: "넷플릭스", category: "구독", amount: 17000, due: 9 }), fx({ member: "지현", name: "보험", amount: 99000 }));
    const A = await load(db), b = A.ev("budgetOf('정우')");
    ok("한도를 정한 카테고리의 안 나간 고정 지출만 뺀다", b.wait === 500000 && b.rest === 750000 && b.free === 250000, J(b));
    ok("하루 금액도 뺀 뒤의 돈으로", b.daily === Math.floor(250000 / b.days / 100) * 100, J(b));
    let h = A.ev("viewHome()");
    ok("홈에 뺀 금액과 까닭이 나온다", h.includes("250,000원 쓸 수 있어요") && h.includes("예산 80만원 중 5만원 썼고, 곧 50만원 나가요"));
    ok("달력은 나갈 돈을 붉은 고리가 아니라 빨간 막대로 그린다", /<i class="out" style="width:\d+px">/.test(h) && !/<svg/.test(h.split('class="cal"')[1].split('class="sec-t"')[0]));
    const v = A.ev("viewBudget()");
    ok("예산 화면은 남은 돈을 그대로 두고 고정 지출 몫을 적는다", v.includes("750,000원 남았어요") && v.includes("곧 나갈 고정 지출은 50만원"));
    ok("지난 주기 예산에는 고정 지출을 섞지 않는다", A.ev("budgetOf('정우',-1)").wait === 0);
    db.transactions.push(tx({ memo: "월세", amount: 500000 })); await A.ev("loadAll()");
    const c = A.ev("budgetOf('정우')");
    ok("기록하면 쓴 돈으로 옮겨 가고 더 쓸 수 있는 돈은 그대로", c.wait === 0 && c.used === 550000 && c.free === 250000, J(c));
    ok("안 나간 게 없으면 고정 지출 말을 안 한다", A.ev("viewHome()").includes("예산 80만원 중 55만원 썼어요<") && !A.ev("viewBudget()").includes("곧 나갈 고정 지출"));
    A.ev("LIMITS['정우']={주거:300000}; ROWS=[]");
    h = A.ev("viewHome()");
    ok("고정 지출 때문에 모자라면 '예산을 넘었어요'라고 하지 않는다", h.includes("200,000원 모자라요") && !/예산을[^<]*넘었어요/.test(h) && /고정 지출까지\s*나가면 넘어요/.test(h));
  }

  // ── ⑤ 챙길 것 ─────────────────────────────────────────
  {
    const db = base(), kinds = (A) => A.ev("homeTodos()").map(t => t.kind).join();
    db.category_limits.push({ member: "정우", category: "식비", monthly_limit: 10000 }); db.transactions.push(tx({ category: "식비", amount: 20000 }), tx({ member: "지현", date: ago(6) }));
    db.fixed_expenses.push(fx({ due: 3 }), fx({ name: "보험", due: -2 }), fx({ name: "회비", due: 4 }));
    const A = await load(db, "전체"), t = A.ev("homeTodos()");
    ok("3일 안이거나 지난 것만, 한도 다음·마지막 기록 앞", kinds(A) === "over,fix,fix,gap", J(t));
    ok("지난 것이 먼저고 뜻이 적힌다", t[1].title.includes("보험") && t[1].sub.includes("지났는데") && t[2].sub === "3일 뒤 나가요", J(t.slice(1, 3)));
    ok("하루 뒤는 '내일', 당일은 '오늘'", A.ev("[1,0].map(leftWord).join()") === "내일 나가요,오늘 나가요");
    ok("전체에서는 누구 것인지 적는다", t[1].title.startsWith("정우 "));
    A.ev("memberFilter='지현'");
    ok("다른 사람 것은 안 나온다", kinds(A) === "gap");
    db.fixed_expenses.push(fx({ name: "통신", due: 0 }), fx({ name: "구독", due: 1 })); await A.ev("loadAll()"); A.ev("memberFilter='정우'");
    const g = A.ev("homeTodos()").filter(x => x.kind === "fix");
    ok("3건을 넘으면 한 줄로 묶는다", g.length === 1 && g[0].title.includes("4건") && g[0].title.includes("2,000,000원") && g[0].sub.includes("1건"), J(g));
    A.ev("FIXED.forEach(f=>{f.due_day=FIXED.find(x=>x.name==='보험').due_day})");
    ok("전부 지났으면 건수를 되풀이하지 않는다", A.ev("homeTodos()").find(x => x.kind === "fix").sub === "나갈 날이 지났는데 기록이 없어요", A.ev("homeTodos()").find(x => x.kind === "fix").sub);
    ok("누르면 그 사람의 고정 지출이 열린다", A.ev("todoRow(homeTodos().find(x=>x.kind==='fix'))").includes("openFix(&#39;정우&#39;)") || A.ev("todoRow(homeTodos().find(x=>x.kind==='fix'))").includes("openFix('정우')"));
    ok("홈에서 고정 지출을 열 수 있다", A.ev("viewHome()").includes("고정 지출 보기"));
  }

  // ── ⑥ 등록 후보 ───────────────────────────────────────
  {
    // 달력 날짜로 맞춘 지난 두 주기: 두 주기 전과 지난 주기의 같은 달력 날짜
    const db = base(), A0 = await load(db);
    const at = (off, n) => A0.ev(`(()=>{const d=new Date(periodAt('정우',${off}).start);d.setDate(d.getDate()+${n});return ymd(d)})()`);
    const next = (s, add = 0) => { const [y, m, d] = s.split("-").map(Number); const x = new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()), 12); x.setDate(x.getDate() + add); return ymd(x); };
    const two = (o, add = 0, o2 = {}) => { const a = at(-2, 8); db.transactions.push(tx({ ...o, date: a }), tx({ ...o, date: next(a, add), ...o2 })); };
    two({ memo: "월세", amount: 500000 }); two({ memo: "인터넷", amount: 30000, category: "구독" }, 4, { amount: 33000 });
    two({ memo: "헬스장", amount: 30000 }, 5); two({ memo: "전기", amount: 30000 }, 0, { amount: 34000 }); two({ memo: "학원", amount: 30000 }, 0, { category: "식비" });
    two({ memo: "커피", amount: 4500, category: "식비" }); two({ memo: "커피", amount: 4500, category: "식비" }, 1);
    two({ memo: "빵", amount: 9000, category: "식비" }); db.transactions.push(tx({ memo: "빵", amount: 9000, category: "식비", date: at(-1, 12) }));   // 지난 주기에만 두 번
    two({ memo: "월급", amount: 3000000, type: "입금", category: "월급" }); two({ memo: "저축", amount: 100000, category: "계좌간 이동" }); two({ memo: "보험료", amount: 70000 });
    two({ member: "지현", memo: "남의 것", amount: 70000 }); two({ memo: "", amount: 12345 });
    db.fixed_expenses.push(fx({ name: "보험", amount: 70000 }));
    const A = await load(db), c = A.ev("fixedCands('정우')");
    ok("두 주기 연속 같은 메모·카테고리·비슷한 금액·날짜만 후보다", c.map(x => x.name).join() === "월세,인터넷", J(c.map(x => x.name)));
    ok("날짜가 밀렸으면 이른 쪽을 나갈 날로", c[1].due_day === dayNo(at(-2, 8)) && c[1].amount === 33000, J(c[1]));
    A.ev("ROWS_PARTIAL=true");
    ok("전체 내역이 오기 전에는 후보를 단정하지 않는다", !A.ev("fixedCands('정우')").length && (A.ev("openFix('정우')"), A.$("fixBody").innerHTML.includes("불러오는 중")));
    A.ev("ROWS_PARTIAL=false; openFix('정우')");
    ok("후보는 등록을 눌러야 등록된다", db.fixed_expenses.length === 1 && A.$("fixBody").innerHTML.includes("regFix(0)"));
    await A.ev("regFix(0)"); await sleep(20);
    const made = db.fixed_expenses.find(f => f.name === "월세");
    ok("등록하면 그 내역 그대로 들어간다", made && made.amount === 500000 && made.category === "주거" && made.method === "자동이체" && made.account === "국민" && made.member === "정우", J(made));
    ok("등록한 것은 후보에서 빠진다", !A.ev("fixedCands('정우')").some(x => x.name === "월세") && !A.$("fixBody").innerHTML.includes("regFix(1)"));
    await A.ev("runUndo()"); await sleep(20);
    ok("등록을 되돌릴 수 있다", !db.fixed_expenses.some(f => f.name === "월세") && A.ev("FIXED.length") === 1);
    db.fixed_expenses.push(fx({ name: "월세" }));       // 다른 기기가 먼저 등록했다
    A.ev("openFix('정우')"); await A.ev("regFix(0)");
    ok("다른 기기에서 먼저 등록했으면 한국어로 알린다", /이미 있어요/.test(A.$("toast").textContent), A.$("toast").textContent);
    await sleep(20);
    ok("그리고 최신 목록을 받아 온다", A.ev("FIXED.length") === 2 && db.fixed_expenses.length === 2);
    A.$("toast").textContent = ""; await Promise.all([A.ev("regFix(0)"), A.ev("regFix(0)")]);
    ok("등록을 두 번 눌러도 한 번만 보낸다", db.fixed_expenses.length === 3 && !/이미 있어요/.test(A.$("toast").textContent), A.$("toast").textContent);
  }

  // ── ⑦ 시트 — 추가·고치기·삭제 ─────────────────────────
  {
    const db = base(), A = await load(db), body = () => A.$("fixBody").innerHTML;
    A.ev("openFix('정우')");
    ok("처음에는 무엇을 하는 화면인지 알려준다", body().includes("등록해 두면") && !body().includes("NaN"));
    A.ev("openFixForm()");
    const fill = o => { Object.entries({ fxName: "가스비", fxAmt: "35,000", fxDay: "31", fxCat: "주거", fxMet: "카드", fxAcc: "국민", ...o }).forEach(([k, v]) => { A.$(k).value = v; }); };
    const n = () => db.fixed_expenses.length;
    for (const [o, re] of [[{ fxName: "  " }, /이름/], [{ fxAmt: "" }, /금액/], [{ fxDay: "" }, /1~31/], [{ fxDay: "32" }, /1~31/], [{ fxCat: "" }, /카테고리/], [{ fxAcc: "" }, /계좌/]]) {
      fill(o); await A.ev("saveFix()");
      ok(`빠진 칸을 알려준다 ${J(o)}`, n() === 0 && re.test(A.$("toast").textContent), A.$("toast").textContent);
    }
    fill({}); await Promise.all([A.ev("saveFix()"), A.ev("saveFix()")]); await sleep(20);
    ok("두 번 눌러도 하나만 생긴다", n() === 1 && db.fixed_expenses[0].due_day === 31 && db.fixed_expenses[0].amount === 35000 && db.fixed_expenses[0].name === "가스비", J(db.fixed_expenses));
    ok("저장하면 목록으로 돌아온다", A.ev("fix.form") === null && body().includes("가스비") && body().includes("35,000"));
    A.ev("openFixForm()"); fill({ fxName: "가 스비" }); await A.ev("saveFix()");
    ok("띄어쓰기만 다른 같은 이름은 막는다", n() === 1 && /이미 있어요/.test(A.$("toast").textContent));
    const id = db.fixed_expenses[0].id;
    A.ev(`openFixForm(${J(id)})`); fill({ fxAmt: "41,000", fxMet: "?" }); await A.ev("saveFix()"); await sleep(20);
    ok("고칠 수 있다", n() === 1 && db.fixed_expenses[0].amount === 41000 && db.fixed_expenses[0].method === null && A.ev("FIXED[0].amount") === 41000, J(db.fixed_expenses[0]));
    A.ev("openFixForm(); fixBack()");
    ok("입력 화면에서 뒤로 가면 목록이다", A.ev("fix&&fix.form") === null);
    A.ev(`openFixForm(${J(id)})`); await A.ev("delFix()"); await sleep(20);
    ok("지우면 바로 사라진다", n() === 0 && A.ev("FIXED.length") === 0 && A.$("toast").innerHTML.includes("되돌리기"));
    await A.ev("runUndo()"); await sleep(20);
    ok("지운 것을 되돌리면 같은 것이 돌아온다", n() === 1 && db.fixed_expenses[0].id === id && A.ev("FIXED[0].id") === id);
    A.ev(`openFixForm(${J(id)})`); db.fixed_expenses = []; fill({}); await A.ev("saveFix()"); await sleep(20);
    ok("다른 기기에서 지운 것을 고치면 그렇게 알린다", /지운/.test(A.$("toast").textContent) && A.ev("FIXED.length") === 0, A.$("toast").textContent);
  }

  {
    // 시트가 열린 사이에 다른 일이 끼어드는 경우
    const db = base(), one = fx({ name: "월세", due: 9 }), two = fx({ name: "보험", due: 1 }); db.fixed_expenses.push(one, two);
    const A = await load(db); A.ev("openFix('정우')"); await A.ev(`markFix(${J(two.id)},true)`); await sleep(20);
    A.ev("openFixForm()"); const before = A.$("fixBody").innerHTML; await A.ev("runUndo()"); await sleep(20);
    ok("입력 화면을 연 채 되돌리기를 눌러도 적던 칸이 그대로다", A.ev("!!fix.form") && A.$("fixBody").innerHTML === before && A.ev("fixedOf('정우')").every(f => f.wait));
    A.ev(`openFixForm(${J(one.id)})`); A.ev(`setFixed(FIXED.filter(f=>f.id!==${J(one.id)}))`); db.fixed_expenses = [two];
    await A.ev("delFix()");
    ok("이미 지워진 것을 지우려 하면 알리고 목록으로", A.ev("fix.form") === null && /지워진/.test(A.$("toast").textContent) && A.$("fixBody").innerHTML.includes("보험"));
    db.fixed_expenses = [one, two]; await A.ev("loadAll()"); A.ev(`openFixForm(${J(one.id)})`); db.fixed_expenses = [two]; await A.ev("loadAll()");
    ["fxName", "fxAmt", "fxDay", "fxCat", "fxMet", "fxAcc"].forEach((k, i) => { A.$(k).value = ["월세", "1,000", "3", "주거", "?", "국민"][i]; });
    await A.ev("saveFix()"); await sleep(20);
    ok("고치려던 것이 그새 지워졌으면 목록으로 돌아간다", A.ev("fix.form") === null && A.$("fixBody").innerHTML.includes("보험") && !A.$("fixBody").innerHTML.includes("fxName"));
    // 미리 낸 것: 나갈 날이 멀면 목록엔 '이미 적었어요'가 없다 → 고치기 화면에서 표시한다
    db.fixed_expenses = [one]; await A.ev("loadAll()"); A.ev("openFix('정우')");
    const far = A.$("fixBody").innerHTML; A.ev(`openFixForm(${J(one.id)})`);
    ok("나갈 날이 먼 것은 고치기 화면에서 '이미 적었어요'를 누른다", !far.includes("이미 적었어요") && A.$("fixBody").innerHTML.includes("이미 적었어요"));
    await A.ev(`markFix(${J(one.id)},true)`); await sleep(20);
    ok("누르면 목록으로 돌아가고 표시된다", A.ev("fix.form") === null && A.$("fixBody").innerHTML.includes("표시 취소") && !A.ev("fixedOf('정우')[0].wait"));
  }

  // ── ⑧ 기록 · 이미 적었어요 ─────────────────────────────
  {
    const db = base();
    db.fixed_expenses.push(fx({ name: "월세", due: 2 }), fx({ name: "보험", amount: 70000, due: -4, method: null, account: "신한" }), fx({ name: "옛 카드", method: "없앤카드", category: "없앤것", account: "없앤계좌", due: 9 }));
    const A = await load(db); A.ev("openFix('정우')");
    const id = n => db.fixed_expenses.find(f => f.name === n).id, val = k => A.$(k).value, h = () => A.$("fixBody").innerHTML;
    ok("더 나갈 돈은 안 나간 것의 합계", h().includes("1,070,000"), h().slice(0, 300));
    A.ev(`recordFix(${J(id("월세"))})`);
    ok("기록을 누르면 바로 저장하지 않고 채워서 연다", !db.transactions.length && A.ev("editId") === null && val("fMemo") === "월세" && val("fAmount") === "500,000" && val("fCategory") === "주거" && val("fMethod") === "자동이체" && val("fAccount") === "국민" && A.ev("memberVal") === "정우" && A.ev("typeVal") === "지출");
    ok("아직 안 지났으면 오늘 날짜", val("fDate") === ago(0), val("fDate"));
    ok("고정 지출 시트는 뒤로 물러난다", A.ev("fix") === null);
    await A.ev("saveEntry()"); await sleep(20);
    ok("저장하면 고정 지출 목록으로 돌아오고 기록된 것으로 바뀐다", db.transactions.length === 1 && A.ev("fix&&fix.m") === "정우" && A.ev("fixedOf('정우').find(f=>f.name==='월세').wait") === false && h().includes("570,000"));
    A.ev(`recordFix(${J(id("보험"))})`);
    ok("나갈 날이 지났으면 그날로 채운다", val("fDate") === ago(4) && val("fAccount") === "신한", val("fDate"));
    await A.ev("saveEntry()");
    ok("결제수단을 안 정한 것은 고르게 한다", db.transactions.length === 1 && /결제수단/.test(A.$("toast").textContent), A.$("toast").textContent);
    A.ev("closeSheet()");
    ok("저장 없이 닫아도 목록으로 돌아온다", A.ev("fix&&fix.m") === "정우");
    A.ev(`recordFix(${J(id("옛 카드"))})`);
    ok("설정에서 지운 카드·계좌도 그대로 채운다", val("fMethod") === "없앤카드" && val("fCategory") === "없앤것" && val("fAccount") === "없앤계좌");
    A.ev("closeSheet(); closeFix(); openSheet()");
    ok("보통의 새 입력은 비어 있고, 닫아도 고정 지출이 안 열린다", val("fMemo") === "" && val("fAmount") === "" && (A.ev("closeSheet()"), A.ev("fix")) === null);

    A.ev("openFix('정우')"); await A.ev(`markFix(${J(id("보험"))},true)`); await sleep(20);
    ok("이미 적었어요 → 이번 주기 시작일이 남는다", db.fixed_expenses.find(f => f.name === "보험").done_period === A.ev("ymd(billingPeriod('정우').start)") && !A.ev("fixedOf('정우').find(f=>f.name==='보험').wait"));
    ok("표시를 취소할 수 있다", h().includes("표시 취소"));
    await A.ev("runUndo()"); await sleep(20);
    ok("바로 되돌릴 수도 있다", db.fixed_expenses.find(f => f.name === "보험").done_period === null && A.ev("fixedOf('정우').find(f=>f.name==='보험').wait") === true);
  }

  // ── ⑨ 그 밖 ───────────────────────────────────────────
  {
    const db = base(), bad = `<b>'"&`;
    db.fixed_expenses.push(fx({ name: bad, category: bad, method: bad, account: bad, due: 1 })); db.transactions.push(tx({ category: "식비", memo: "x" }));
    const A = await load(db); A.ev("openFix('정우')");
    const l = A.$("fixBody").innerHTML; A.ev("openFixForm(FIXED[0].id)");
    ok("이상한 이름도 글자로만 나온다", [l, A.$("fixBody").innerHTML, A.ev("viewHome()")].every(s => !s.includes("<b>'") && s.includes("&lt;b&gt;")));
    A.ev("authLost()");
    ok("세션이 끊기면 고정 지출 시트를 닫는다", A.ev("fix") === null);
    ok("고칠 때 이동·잔액 맞추기 카테고리는 고를 수 없다", (A.ev("MASTER['정우'].categories.push('계좌간 이동'); openFix('정우'); openFixForm()"), !A.$("fixBody").innerHTML.includes("계좌간 이동")));
    // 뒤에서 받은 최신 내용이 열린 목록에도 나온다
    await A.ev("syncInBackground()"); A.ev("openFix('정우')"); db.fixed_expenses.push(fx({ name: "새로 온 것", due: 1 })); await A.ev("syncInBackground()");
    ok("열어 둔 목록이 최신으로 바뀐다", A.$("fixBody").innerHTML.includes("새로 온 것"));
    A.ev("openFixForm()"); A.$("fxName").value = "적는 중"; const before = A.$("fixBody").innerHTML; db.fixed_expenses.push(fx({ name: "또 온 것", due: 1 })); await A.ev("syncInBackground()");
    ok("입력 중에는 칸을 갈아끼우지 않는다", A.$("fixBody").innerHTML === before && A.ev("!!fix.form"));
  }
  {
    // 앱 안 설치 SQL = 문서의 SQL (한쪽만 고치면 화면 안내대로 만든 표가 달라진다)
    const A = boot(base()), doc = fs.readFileSync(path.join(__dirname, "..", "docs", "schema.md"), "utf8"), one = s => s.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
    const m = doc.replace(/\r/g, "").match(/```sql\n(create table public\.fixed_expenses[\s\S]*?)```/);
    ok("앱 안 설치 SQL이 schema.md 와 같다", !!m && one(m[1]) === one(A.ev("FIXED_DDL")), m ? "다르다" : "문서에 없다");
  }

  console.log(fails ? `\n${fails}건 FAIL` : "\nALL PASS");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
