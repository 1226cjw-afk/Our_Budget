// 부부 예산과 기간별 예산 — 월·분기·반기·년 합산, 따로 정하기와 되돌리기, 공용비 묶음, 표가 없을 때.
// 사용법: node scripts/test_budget.js [파일]
// 브라우저 없이 앱 스크립트를 그대로 돌린다(lib_app.js). 데이터는 전부 합성이고, 오늘은 고정한다(어느 날 돌려도 같은 답).
const path = require("path"), fs = require("fs");
const { appCode, boot: bootApp, norm, uuid } = require("./lib_app.js");
const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html"), code = appCode(SRC);

let fails = 0;
const ok = (n, c, d) => { console.log((c ? "ok   " : "FAIL ") + n + (c || d === undefined ? "" : "  — " + d)); if (!c) fails++; };
const part = async (name, fn) => { try { await fn(); } catch (e) { ok(name, false, "예외: " + e.message); } };
const J = JSON.stringify, sleep = ms => new Promise(r => setTimeout(r, ms));
const text = h => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const NO_TABLE = { budgets: { code: "PGRST205", message: "Could not find the table 'public.budgets' in the schema cache" } };

// 오늘 = 2026-12-22 낮. 정우는 25일 시작(아직 12월), 지현은 21일 시작(이미 1월)
const Real = Date; let NOW = new Real(2026, 11, 22, 12).getTime();
global.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } };

const CATS = ["생활비", "데이트", "고정비", "경조사", "교통", "월급"];
const base = (d1 = 25, d2 = 25) => ({ members: [{ name: "정우" }, { name: "지현" }], transactions: [], category_limits: [], tax_map: [], fixed_expenses: [], budgets: [],
  master_data: ["정우", "지현"].flatMap(member => [...CATS.map(v => ["category", v]), ["method", "카드"], ["account", "국민"]].map(([type, value]) => ({ member, type, value }))),
  app_settings: [{ key: "billing_start_정우", value: String(d1) }, { key: "billing_start_지현", value: String(d2) }] });
const tx = x => norm({ id: uuid(), date: "2026-12-10", amount: 10000, type: "지출", category: "생활비", member: "정우", account: "국민", method: "카드", memo: "", created_at: "2026-01-01T00:00:00+00:00", ...x });
const bud = (owner, category, period, amount) => ({ owner, category, period, amount });
const load = async (db, who = "전체") => { const A = bootApp(code, db, () => 1); await A.ev("loadAll()"); await sleep(5); A.ev(`memberFilter='${who}'; periodOffset=0; scope='current'; budUnit='m'; budAt=0`); return A; };

(async () => {
  await part("달의 이름", async () => {
    const A = await load(base(25, 21));
    ok("주기는 끝나는 달의 이름을 쓴다", A.ev("mNo(curM('정우'))") === 12 && A.ev("mNo(curM('지현'))") === 1);
    ok("부부의 이번 달은 더 늦은 쪽", A.ev("mNo(nowM('전체'))") === 12);
    const M = 2026 * 12 + 11;
    ok("기간의 이름표", J(["m", "q", "h", "y"].map(u => A.ev(`pkOf('${u}',${M})`))) === J(["m2026-12", "q2026-4", "h2026-2", "y2026"]) &&
       A.ev(`pkOf('m',${2027 * 12})`) === "m2027-01" && A.ev(`pkOf('h',${2027 * 12 + 5})`) === "h2027-1");
    ok("먼저 넘어간 사람이 있으면 알려준다", /지현의 1월이 먼저 시작됐어요/.test(A.ev("viewBudget()")));
  });

  await part("합산", async () => {
    const db = base(25, 21);
    db.budgets.push(bud("전체", "생활비", "", 600000), bud("전체", "공용비", "", 500000), bud("전체", "생활비", "m2026-11", 900000));
    db.transactions.push(tx({ amount: 100000 }), tx({ member: "지현", amount: 50000 }),
      tx({ member: "지현", amount: 7000, date: "2026-12-21" }),                    // 지현의 1월
      tx({ category: "고정비", amount: 200000 }), tx({ member: "지현", category: "경조사", amount: 30000 }),
      tx({ amount: 400000, date: "2026-11-10" }), tx({ amount: 300000, date: "2026-10-10" }), tx({ amount: 77000, date: "2026-09-10" }));
    const A = await load(db), at = (u, k) => J(A.ev(`(()=>{budUnit='${u}'; const {M0,N}=budRange(), B=budFor('전체','${u}',M0), us=monthUse('전체',monthRows('전체',M0,N,N>1)); return [B.lims['${k}'], us.reduce((s,o)=>s+Object.values(o).reduce((t,x)=>t+(x['${k}']||0),0),0)]})()`));
    ok("12월: 매달 예산과 두 사람이 쓴 돈(넘어간 1월은 빼고)", at("m", "생활비") === J([600000, 150000]), at("m", "생활비"));
    ok("고정비와 경조사는 공용비로 묶는다", at("m", "공용비") === J([500000, 230000]), at("m", "공용비"));
    ok("분기는 달 예산의 합이다(11월만 따로 정한 값도 들어간다)", at("q", "생활비") === J([2100000, 857000]), at("q", "생활비"));
    ok("반기", at("h", "생활비") === J([3900000, 934000]), at("h", "생활비"));
    ok("년", at("y", "생활비") === J([7500000, 934000]), at("y", "생활비"));
    A.ev("budUnit='q'; budOpen='생활비'"); const h = A.ev("viewBudget()"), t = text(h);
    ok("분기 화면에 달마다 쓴 돈과 사람별 금액", /달마다 쓴 돈/.test(t) && /10월[\s\S]*11월[\s\S]*12월/.test(t) && /정우 80만원, 지현 5.7만원/.test(t), t.slice(0, 500));
    ok("분기에서는 그 분기 예산만 고친다", h.includes("4분기 예산 저장") && !h.includes("saveBase("));
    A.ev("memberFilter='정우'"); const p = A.ev("viewBudget()");
    ok("한 사람을 보면 공용비로 묶지 않고 부부 예산도 안 섞인다", p.includes(">고정비<") && !p.includes(">공용비<") && !p.includes("/ 210만원"));
    A.ev("memberFilter='전체'; budDrill('공용비')");
    ok("공용비 내역 보기는 고정비와 경조사를 보여준다(보던 석 달만)", J(A.ev("listRows(scoped()).map(r=>r.category).sort()")) === J(["경조사", "고정비"].sort()) && A.ev("scope") === "range", J(A.ev("listRows(scoped()).map(r=>r.category)")));
    A.ev("searchQ=''"); ok("10/1~12/31 의 내역이 다 나오고 9월은 안 나온다", !A.ev("scoped().some(r=>r.amount===77000)") && A.ev("scoped().length") === 7);
  });

  // 2026-12-26 에 두 사람의 주기가 모두 1월로 넘어가자 분기가 '2027년 1분기'가 돼 이틀 치만 보였다
  await part("주기가 해를 넘어간 뒤", async () => {
    const was = NOW; NOW = new Real(2026, 11, 26, 12).getTime();
    try {
      const db = base(25, 21); db.budgets.push(bud("전체", "생활비", "", 600000));
      db.transactions.push(tx({ amount: 1000, date: "2026-12-26" }), tx({ amount: 20000, date: "2026-12-01" }), tx({ member: "지현", amount: 300000, date: "2026-11-02" }), tx({ amount: 4000000, date: "2026-10-01" }), tx({ amount: 50000000, date: "2026-02-03" }));
      const A = await load(db), sum = u => A.ev(`(()=>{budUnit='${u}'; const {M0,N,now}=budRange(); return [budTitle('전체',M0,N), now, monthUse('전체',monthRows('전체',M0,N,N>1)).reduce((s,o)=>s+Object.values(o).reduce((t,x)=>t+(x['생활비']||0),0),0)]})()`);
      ok("12/26 의 분기는 4분기이고 석 달을 다 더한다", J(sum("q")) === J(["2026년 4분기 (10~12월)", true, 4321000]), J(sum("q")));
      ok("반기", J(sum("h")) === J(["2026년 하반기 (7~12월)", true, 4321000]), J(sum("h")));
      ok("년", J(sum("y")) === J(["2026년", true, 54321000]), J(sum("y")));
      ok("월은 지금 주기 그대로", sum("m")[2] === 1000 && /^이번 달/.test(sum("m")[0]), J(sum("m")));
      A.ev("budUnit='q'"); ok("화면의 금액도 같다", /432\.1만원/.test(text(A.ev("viewBudget()"))), text(A.ev("viewBudget()")).slice(0, 300));
      const home = A.ev("viewHome()");
      ok("홈에 오늘의 달이 나온다", /class="hm-t"><b class="num">12월</.test(home));
      // 2026-12-27: 6.5rem(104px)이라 숫자만 보이고 쓴 돈이 한눈에 안 들어온다는 말을 들었다
      const css = fs.readFileSync(SRC, "utf8"), rem = +(css.match(/\n\.num\{font-size:([\d.]+)rem/) || [])[1], big = +(css.match(/\.big,\.hm-h\{[^}]*font-size:([\d.]+)rem/) || [])[1];
      ok("달 이름보다 쓴 돈이 크다", rem > 0 && big > rem * 1.4 && home.indexOf("hm-h") < home.indexOf("hm-t"), `${rem}rem, ${big}rem`);
      // 2026-12-27: 노란 원과 손으로 그린 듯한 붉은 동그라미가 숫자를 가려 어수선하다는 말을 들었다. 쓴 돈과 나갈 돈을 같은 모양의 막대로 그린다
      const cal = home.split('class="cal"')[1].split('class="sec-t"')[0];
      ok("달력은 쓴 돈을 동그라미가 아니라 막대로 그린다", /<i class="c0" style="width:\d+px">/.test(cal) && !/<svg/.test(cal), cal.slice(0, 200));
    } finally { NOW = was; }
  });

  await part("저장", async () => {
    const db = base(); db.budgets.push(bud("전체", "생활비", "", 600000)); db.category_limits.push({ member: "정우", category: "생활비", monthly_limit: 300000 });
    const A = await load(db), put = async (fn, k, v) => { A.ev("viewBudget()"); A.$("budLim").value = v; await A.ev(`${fn}('${k}')`); await sleep(10); };
    const of = (o, c, p) => (db.budgets.find(b => b.owner === o && b.category === c && b.period === p) || {}).amount;
    await put("saveOnly", "생활비", "700,000");
    ok("12월만 저장: 그 달만 바뀌고 매달 예산은 그대로", of("전체", "생활비", "m2026-12") === 700000 && of("전체", "생활비", "") === 600000 && A.ev("budFor('전체','m',nowM('전체')).lims['생활비']") === 700000 && A.ev("budFor('전체','m',nowM('전체')-1).lims['생활비']") === 600000, J(db.budgets));
    ok("'따로 정함'과 되돌리기가 보인다", (A.ev("budOpen='생활비'"), /따로 정함/.test(A.ev("viewBudget()"))) && /매달 예산 60만원으로 되돌리기/.test(A.ev("viewBudget()")));
    A.ev("saveOnly('생활비',0)"); await sleep(10);
    ok("되돌리면 매달 예산으로", of("전체", "생활비", "m2026-12") === undefined && A.ev("budFor('전체','m',nowM('전체')).lims['생활비']") === 600000);
    await put("saveOnly", "생활비", "700,000"); await put("saveBase", "생활비", "650,000");
    ok("매달 저장은 이 달에 따로 정한 값도 지운다(저장한 값이 그대로 보인다)", of("전체", "생활비", "") === 650000 && of("전체", "생활비", "m2026-12") === undefined);
    A.ev("budUnit='q'"); await put("saveOnly", "생활비", "1,500,000");
    ok("분기 저장: 달 예산은 안 바뀌고 분기만", of("전체", "생활비", "q2026-4") === 1500000 && A.ev("budFor('전체','q',nowM('전체')-2).lims['생활비']") === 1500000 && A.ev("budFor('전체','q',nowM('전체')-2).auto['생활비']") === 1950000 && A.ev("budFor('전체','m',nowM('전체')).lims['생활비']") === 650000);
    ok("년 예산은 분기에 따로 정한 값에 끌려가지 않는다", A.ev("budFor('전체','y',2026*12).lims['생활비']") === 7800000);
    A.ev("memberFilter='정우'; budUnit='m'"); const c0 = J(db.budgets); await put("saveBase", "생활비", "350,000");
    ok("한 사람의 매달 예산은 전처럼 category_limits 에", db.category_limits[0].monthly_limit === 350000 && J(db.budgets) === c0);
    await put("saveOnly", "생활비", "100,000");
    ok("한 사람도 이 달만 따로 정할 수 있고 홈의 하루 금액에 쓴다", of("정우", "생활비", "m2026-12") === 100000 && A.ev("budgetOf('정우').lim") === 100000);
    const n = A.calls.length; A.$("budLim").value = "5,000"; await Promise.all([A.ev("saveOnly('데이트')"), A.ev("saveOnly('데이트')")]);
    ok("두 번 눌러도 한 번만 보낸다", A.calls.slice(n).filter(c => c.table === "budgets" && c.op === "upsert").length === 1);
    db.__fail = true; const w = console.error; console.error = () => {}; await put("saveOnly", "교통", "9,000"); console.error = w; db.__fail = false;
    ok("저장에 실패하면 화면 값도 안 바뀐다", !A.ev("budOwn('정우','m2026-12')['교통']"));
    A.ev("masterMember='정우'"); await A.ev("syncInBackground()"); await sleep(10);
    ok("다시 받아도 그대로", A.ev("budOwn('전체','q2026-4')['생활비']") === 1500000);
  });

  await part("공용비 판정", async () => {
    const db = base(); db.budgets.push(bud("전체", "공용비", "", 500000), bud("전체", "생활비", "", 500000));
    db.transactions.push(tx({ category: "고정비", amount: 450000 }), tx({ amount: 380000 }), tx({ member: "지현", amount: 100000 }));
    db.fixed_expenses.push({ id: "f1", member: "지현", name: "월세", category: "고정비", amount: 80000, due_day: 23, method: null, account: "국민", done_period: null, created_at: "2026-01-01T00:00:00+00:00" });
    const A = await load(db), js = A.ev("budJudged()"), of = k => js.find(x => x.k === k).j;
    ok("공용비는 속도로 겁주지 않고 곧 나갈 돈으로 본다", of("공용비").msg.includes("곧 나갈 8만원까지 빼면 3만원 모자라요"), J(of("공용비")));
    ok("생활비는 남은 돈을 말한다", of("생활비").msg.includes("20,000원 남았어요") || of("생활비").kind === "pace", J(of("생활비")));
    const h = A.ev("viewHome()");
    ok("홈 '전체'에 부부 예산과 알림이 나온다", /부부 예산은 70,000원 남았어요/.test(h) && /부부 공용비/.test(h), text(h).slice(0, 400));
    A.ev("memberFilter='정우'; openSheet(); setMember('정우')"); A.$("fCategory").value = "고정비"; A.$("fDate").value = "2026-12-22"; A.$("fAmount").value = "60,000"; A.ev("drawTip()");
    ok("적기 화면이 넘는지 알려준다", A.$("sheetTip").textContent === "부부 공용비, 이걸 쓰면 10,000원 넘어요" && /r/.test(A.$("sheetTip").className), A.$("sheetTip").textContent);
    A.$("fDate").value = "2026-11-10"; A.ev("drawTip()");
    ok("날짜를 옮기면 그 달의 예산으로 본다", A.$("sheetTip").textContent === "부부 공용비, 이걸 쓰면 440,000원 남아요", A.$("sheetTip").textContent);
    A.ev("editId='x'; drawTip()"); ok("고칠 때는 안 보인다(이미 더해져 있다)", A.$("sheetTip").textContent === "");
  });

  await part("한꺼번에 정하기", async () => {
    const db = base(); db.budgets.push(bud("전체", "데이트", "", 10000));
    db.transactions.push(tx({ category: "고정비", amount: 101000, date: "2026-11-10" }), tx({ member: "지현", category: "경조사", amount: 50000, date: "2026-10-10" }), tx({ category: "데이트", amount: 90000, date: "2026-11-10" }));
    const A = await load(db);
    ok("부부의 지난 두 달 평균, 정한 것은 빼고", J(A.ev("suggestLimits('전체')")) === J([["공용비", 80000]]), J(A.ev("suggestLimits('전체')")));
    A.ev("openSug('전체')"); await A.ev("saveSug()"); await sleep(10);
    ok("budgets 에 매달 예산으로 저장한다", J(db.budgets.find(b => b.category === "공용비")) === J({ owner: "전체", category: "공용비", period: "", amount: 80000 }) && !db.category_limits.length);
    await A.ev("runUndo()"); await sleep(10);
    ok("되돌리면 그것만 지운다", db.budgets.length === 1 && !A.ev("budBase('전체')['공용비']"));
  });

  await part("표가 없을 때", async () => {
    const db = { ...base(), __error: NO_TABLE }; db.category_limits.push({ member: "정우", category: "생활비", monthly_limit: 300000 }); db.transactions.push(tx({}));
    const A = await load(db); await sleep(20);
    ok("경고 배너 없이 전처럼 돈다", A.ev("BUD_STATE") === "missing" && A.ev("loadWarn.length") === 0 && A.ev("loadError") === null && A.ev("budgetOf('정우').lim") === 300000);
    ok("부부 예산 자리에 설치 안내가 나온다", A.ev("viewBudget()").includes("create table public.budgets") && !A.ev("(budOpen='생활비',viewBudget())").includes("budLim"));
    A.ev("memberFilter='정우'"); const h = A.ev("viewBudget()");
    ok("한 사람의 매달 예산은 고칠 수 있다", h.includes("saveBase(") && !h.includes("saveOnly(") && !h.includes("create table"));
    const raw = A.env.localStorage.getItem("ourbudget.snapshot"), p = JSON.parse(raw);
    ok("첫 화면용 저장본에 '표 없음'이 남는다", p.bud === null && A.ev("(readSnapshot().bud.error||{}).code") === "PGRST205");
    delete p.bud; A.env.localStorage.setItem("ourbudget.snapshot", J(p));
    ok("예산 표가 생기기 전의 저장본도 읽는다", A.ev("(applyLoad(readSnapshot()), BUD_STATE)") === "wait" && !A.ev("(memberFilter='전체',viewBudget())").includes("create table"));
    const w = console.warn; console.warn = () => {}; const E = await load({ ...base(), __error: { budgets: { message: "연결 실패" } } }); console.warn = w;
    ok("표는 있는데 못 받았으면 알린다", E.ev("BUD_STATE") === "error" && E.ev("loadWarn").includes("예산"));
  });

  await part("이름이 이상해도", async () => {
    const bad = `<b>'"&\\`, db = base(); db.master_data.push({ member: "정우", type: "category", value: bad }); db.budgets.push(bud("전체", bad, "", 1000)); db.transactions.push(tx({ category: bad, amount: 5000 }));
    const A = await load(db); A.ev(`budOpen=${J(bad)}`); const h = A.ev("viewBudget()");
    ok("글자로만 나온다", !/<b>'/.test(h) && !/<b>'/.test(A.ev("viewHome()")) && h.includes("budLim"));
  });

  await part("설치 SQL", async () => {
    const doc = fs.readFileSync(path.join(__dirname, "..", "docs", "schema.md"), "utf8").replace(/\r/g, ""), m = doc.match(/```sql\n(create table public\.budgets[\s\S]*?)```/), one = s => s.replace(/\s+/g, " ").trim();
    const ddl = (await load(base())).ev("BUDGETS_DDL");
    ok("앱 안 설치 SQL이 schema.md 와 같다", !!m && one(m[1]) === one(ddl), m ? "다르다" : "문서에 없다");
    ok("로그인한 사람에게만 연다", /enable row level security/.test(ddl) && /to authenticated using \(true\) with check \(true\)/.test(ddl) && /revoke all on public\.budgets from anon/.test(ddl));
    const re = new RegExp(ddl.match(/period ~ '([^']+)'/)[1]);
    ok("기간 이름의 검사식이 앱이 만드는 이름을 다 받는다", ["", ...["m", "q", "h", "y"].flatMap(u => Array.from({ length: 12 }, (_, i) => [u, i]))].every(x => re.test(x === "" ? "" : ({ m: `m2026-${String(x[1] + 1).padStart(2, "0")}`, q: `q2026-${Math.floor(x[1] / 3) + 1}`, h: `h2026-${Math.floor(x[1] / 6) + 1}`, y: "y2026" })[x[0]])) && !re.test("m2026-13") && !re.test("q2026-5"));
  });

  console.log(fails ? `\n${fails}건 FAIL` : "\nALL PASS");
  process.exit(fails ? 1 : 0);
})();
