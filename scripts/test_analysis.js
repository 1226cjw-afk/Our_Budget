// 분석(지출·연말정산)과 설정 — 결론 문장, 어디서 달라졌나, 주기별 막대, 공제 안내, 설정 하위 화면.
// 사용법: node scripts/test_analysis.js [파일]
// 브라우저 없이 앱 스크립트를 그대로 돌린다(lib_app.js). 데이터는 전부 합성이다.
const path = require("path");
const fs = require("fs");
const { appCode, boot: bootApp, norm, uuid } = require("./lib_app.js");
const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const code = appCode(SRC);

let fails = 0;
const ok = (n, c, d) => { console.log((c ? "ok   " : "FAIL ") + n + (c || d === undefined ? "" : "  — " + d)); if (!c) fails++; };
const part = async (name, fn) => { try { await fn(); } catch (e) { ok(name, false, "예외: " + e.message); } };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const ago = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return ymd(d); };
const startFor = day => { const d = new Date(); d.setDate(d.getDate() - (day - 1)); return Math.min(28, d.getDate()); };   // 오늘이 주기의 day째 날
const text = h => h.replace(/<svg[\s\S]*?<\/svg>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const won = n => Number(n).toLocaleString("ko-KR") + "원";
const amount = s => { const n = Number(s.replace(/[^\d.-]/g, "")); return /만/.test(s) ? Math.round(n * 1e4) : n; };
const man = n => Math.abs(n) >= 1e4 ? (Math.round(n / 1000) / 10).toLocaleString("ko-KR") + "만원" : won(n);      // 화면의 줄여 적은 금액

const CATS = ["식비", "카페", "교통", "문화", "의료", "구독", "장보기", "경조사", "월급"];
const base = (d1 = 12, d2 = 15) => ({ members: [{ name: "정우" }, { name: "지현" }], transactions: [], category_limits: [], tax_map: [], fixed_expenses: [],
  master_data: ["정우", "지현"].flatMap(member => [...CATS.map(v => ["category", v]), ["method", "신용카드"], ["method", "체크카드"], ["account", "국민"]].map(([type, value]) => ({ member, type, value }))),
  app_settings: [{ key: "billing_start_정우", value: String(startFor(d1)) }, { key: "billing_start_지현", value: String(startFor(d2)) }] });
const tx = o => norm({ id: uuid(), member: "정우", type: "지출", category: "식비", account: "국민", method: "", memo: "", amount: 10000, date: ago(0), created_at: "2026-01-01T00:00:00+00:00", ...o });
const boot = db => bootApp(code, db, () => 1);
const dayIn = (A, m, off, n) => A.ev(`(()=>{const d=new Date(periodAt(${JSON.stringify(m)},${off}).start);d.setDate(d.getDate()+${n - 1});return ymd(d)})()`);
const load = async (db, mem = "정우") => { const A = boot(db); await A.ev("loadAll()"); A.ev(`memberFilter=${JSON.stringify(mem)}`); return A; };
// 화면의 '어디서 달라졌나' 줄 [{name, d}]
const diffRows = h => [...h.matchAll(/class="df-n">([^<]*)[\s\S]*?class="df-d[^"]*">([^<]*)</g)].map(m => ({ name: m[1].trim(), d: amount(m[2]) }));

(async () => {
  // ── ① 요약과 '어디서 달라졌나' = 홈의 비교 ────────────────
  for (const mem of ["정우", "지현", "전체"]) await part(`${mem}: 요약`, async () => {
    const db = base(), A0 = await load(db);
    ["정우", "지현"].forEach((m, mi) => {
      const len = A0.ev(`periodProgress('${m}').day`);
      CATS.slice(0, 8).forEach((category, i) => {
        db.transactions.push(tx({ member: m, category, amount: 3000 * (i + 1) * (mi + 1), date: dayIn(A0, m, -1, 1 + i % len) }),
          tx({ member: m, category, amount: 2000 * (9 - i) * (mi + 2), date: dayIn(A0, m, 0, 1 + i % len) }),
          tx({ member: m, category, amount: 777777, date: dayIn(A0, m, -1, len + 2) }));       // 지난 주기의 '오늘 이후' — 비교에 들면 안 된다
      });
      db.transactions.push(tx({ member: m, type: "입금", amount: 1500, date: dayIn(A0, m, 0, 2) }), tx({ member: m, type: "입금", category: "월급", amount: 3e6, date: dayIn(A0, m, 0, 1) }));
    });
    db.transactions.push(tx({ amount: 4321, date: ago(-1) }));                                 // 내일 날짜로 미리 적은 것
    const A = await load(db, mem), h = A.ev("viewAnalysis()"), t = text(h), home = text(A.ev("viewHome()"));
    const say = (home.match(/지난달 이맘때보다 [\d,.]+만?원 [더덜]\s+썼어요/) || [""])[0].replace(/\s+/g, " ");
    ok(`${mem}: 요약 문장의 금액이 홈과 같다`, !!say && t.includes(say), `홈 '${say}' / 분석 '${t.slice(0, 80)}'`);
    // 화면은 만원으로 줄여 적으니, 합계는 줄이기 전 값으로 보고 화면의 줄이 그 값과 맞는지 따로 본다
    const rows = diffRows(h), x = A.ev("spendDiff()"), want = x.diff, sum = x.rows.reduce((s, r) => s + r.d, 0);
    ok(`${mem}: 카테고리 차이를 다 더하면 요약의 차이와 같다`, rows.length > 1 && sum === want && say.includes(`${man(Math.abs(want))} ${want > 0 ? "더" : "덜"}`), `${sum} / ${want} / ${say}`);
    ok(`${mem}: 줄마다 그 카테고리의 차이가 적혀 있다`, x.rows.slice(0, 6).every((r, i) => rows[i].name === r.k && rows[i].d === amount(man(r.d))) && rows[6].d === amount(man(x.rows.slice(6).reduce((s, r) => s + r.d, 0))), JSON.stringify(rows));
    ok(`${mem}: 여섯 곳까지 보이고 나머지는 한 줄로 묶는다`, rows.length === 7 && /^그 밖에 \d+곳$/.test(rows[6].name), JSON.stringify(rows.map(r => r.name)));
    ok(`${mem}: 차이가 큰 순서다`, rows.slice(0, 6).every((r, i, a) => !i || Math.abs(a[i - 1].d) >= Math.abs(r.d)));
    const top = rows.filter(r => Math.sign(r.d) === Math.sign(want))[0];
    ok(`${mem}: 가장 많이 달라진 곳을 문장으로 말한다`, t.includes(`${top.name}에서 가장 많이 ${want > 0 ? "늘었어요" : "줄었어요"}`), t.slice(0, 120));
    ok(`${mem}: 다 찬 지난 주기와 비교하지 않는다`, !/77\.8만/.test(h.split('class="tri"')[0]));
  });

  // ── ② 판단을 미루는 때 ─────────────────────────────────
  await part("판단 보류", async () => {
    const early = base(3), A0 = await load(early);
    early.transactions.push(tx({ amount: 20000, date: dayIn(A0, "정우", -1, 1) }), tx({ amount: 90000, date: dayIn(A0, "정우", 0, 1) }));
    const A = await load(early), t = text(A.ev("viewAnalysis()")), min = A.ev("Math.ceil(periodProgress('정우').len*PACE_MIN)");
    ok("주기 1/4 전에는 비교하기 이르다고 한다", /지난달과 비교하기엔 일러요/.test(t) && !/이맘때보다/.test(t) && !/df-n/.test(A.ev("viewAnalysis()")), t.slice(0, 120));
    ok("며칠째부터 비교하는지와 지금까지 쓴 돈은 알려준다", t.includes(`${min}일째부터`) && t.includes("9만원"));
    A.ev(`periodProgress = () => ({day:${min}, len:periodAt('정우',0)?31:31})`);
    ok("1/4이 되면 비교한다", /이맘때보다/.test(text(A.ev("viewAnalysis()"))));

    const none = base(); none.transactions.push(tx({ amount: 5000 }));
    const Nh = (await load(none)).ev("viewAnalysis()"), N = text(Nh);
    ok("지난 주기 기록이 없으면 비교하지 않는다", /이번 달에 5,000원 썼어요/.test(N) && !/이맘때/.test(N) && !/df-n/.test(Nh), N.slice(0, 120));
    const zero = text((await load(base())).ev("viewAnalysis()"));
    ok("지출이 하나도 없으면 그렇게 말한다", /아직 지출이 없어요/.test(zero) && !/덜 썼어요|NaN|Infinity/.test(zero), zero.slice(0, 120));

    const same = base(), S0 = await load(same);
    same.transactions.push(tx({ amount: 7000, date: dayIn(S0, "정우", -1, 1) }), tx({ amount: 7000, date: dayIn(S0, "정우", 0, 1) }));
    const sh = (await load(same)).ev("viewAnalysis()"), st = text(sh);
    ok("똑같이 썼으면 그렇게 말하고 차이 목록이 없다", /지난달 이맘때와 똑같이 썼어요/.test(st) && !/df-n/.test(sh), st.slice(0, 120));
  });

  // ── ③ 달라진 줄을 누르면 내역으로 ──────────────────────────
  await part("내역으로", async () => {
    const db = base(), A0 = await load(db);
    db.transactions.push(tx({ category: "카페", amount: 50000, date: dayIn(A0, "정우", -1, 1) }), tx({ category: "식비", amount: 90000, date: dayIn(A0, "정우", 0, 1) }));
    const A = await load(db);
    A.ev("tab='analysis'; scope='all'; periodOffset=-2; diffDrill('식비')");
    ok("이번 주기에 쓴 곳은 이번 주기 내역으로", A.ev("tab") === "list" && A.ev("scope") === "current" && A.ev("periodOffset") === 0 && A.ev("searchQ") === "식비");
    A.ev("diffDrill('카페')");
    ok("이번 주기에 안 쓴 곳은 지난 주기 내역으로(빈 목록을 열지 않는다)", A.ev("periodOffset") === -1 && A.ev("searchQ") === "카페" && /50,000원/.test(A.$("main").innerHTML));
  });

  // ── ④ 석 달 점 달력과 요일 막대 ─────────────────────────────
  await part("석 달과 요일", async () => {
    const db = base(), A0 = await load(db), d1 = dayIn(A0, "정우", -1, 20), d0 = dayIn(A0, "정우", 0, 1);
    db.transactions.push(tx({ amount: 310000, date: d1 }), tx({ amount: 120000, date: d0 }), tx({ category: "경조사", amount: 900000, date: dayIn(A0, "정우", 0, 2) }),
      tx({ type: "입금", amount: 20000, date: d0 }));
    db.app_settings.push({ key: "analysis_periods", value: "6" });
    const A = await load(db), h = A.ev("viewAnalysis()"), tri = h.split('class="tri"')[1], w = new Date(d0 + "T12:00").getDay();
    ok("석 달을 그린다(옛 '분석 주기 수' 설정은 읽지 않는다)", A.ev("AN_PERIODS") === 3 && (tri.match(/<svg/g) || []).length === 3 && /기록 없음/.test(tri), tri.slice(0, 200));
    ok("달마다 금액이 있고 진행 중인 달을 글자로 밝힌다", tri.includes(">31만원<") && tri.includes(">100만원<") && (tri.match(/이번 달/g) || []).length === 1, text(tri));
    const days = [0, -1, -2].reduce((s, o) => s + A.ev(`(p=>Math.round((p.eT-p.sT)/864e5))(periodAt('정우',${o}))`), 0);
    ok("하루에 점 하나", (tri.match(/<circle/g) || []).length === days, `${(tri.match(/<circle/g) || []).length} / ${days}`);
    // 2026-12-27: 빨강·파랑·검정 동그라미가 섞여 어수선하다는 말을 들었다 — 이번 달은 노랑, 지난 달들은 회색뿐이다
    ok("점은 이번 달 노랑과 지난 달 회색뿐이다", [...new Set([...tri.matchAll(/<circle[^>]*fill="([^"]*)"/g)].map(m => m[1]))].sort().join() === "var(--line),var(--line-2),var(--yel)", [...new Set([...tri.matchAll(/<circle[^>]*fill="([^"]*)"/g)].map(m => m[1]))].join());
    ok("요일별은 경조사를 빼고 센다", text(h).includes("일월화수목금토"[w] + "요일에 가장 많이 썼어요") && h.includes("요일에만 12만원"), text(h).slice(0, 100));
    ok("요일 막대는 그림을 못 보는 사람에게도 읽힌다", new RegExp(`role="img" aria-label="[^"]*${"일월화수목금토"[w]}요일 120,000원`).test(h));
    ok("깨진 숫자가 없다", !/NaN|Infinity|undefined/.test(h));
    const both = text(A.ev("memberFilter='전체'; viewAnalysis()"));
    ok("사람마다 시작일이 다르면 각자의 달로 셌다고 적는다", /각자의 한 달을 기준으로/.test(both));
  });

  // ── ⑤ 평소보다 컸던 지출 ────────────────────────────────
  await part("컸던 지출", async () => {
    const db = base(), A0 = await load(db);
    [0, -1, -2].forEach(off => { for (let i = 0; i < 3; i++) db.transactions.push(tx({ amount: 10000, date: dayIn(A0, "정우", off, 1 + i), memo: "점심" })); });
    db.transactions.push(tx({ amount: 200000, memo: "회식", date: dayIn(A0, "정우", -1, 5) }), tx({ amount: 150000, memo: "쌀 정기배송", date: dayIn(A0, "정우", 0, 2) }),
      tx({ amount: 150000, memo: "쌀 정기배송", date: dayIn(A0, "정우", -1, 2) }), tx({ amount: 400000, memo: "쌀 정기배송 추가분", date: dayIn(A0, "정우", -1, 9) }));
    const big = A => (A.ev("viewAnalysis()").split("평소보다 컸던 지출")[1] || "");
    const A = await load(db), h1 = big(A);
    ok("평소 금액보다 크게 튄 지출이 배수와 함께 나온다", /회식/.test(h1) && /평소의 20배/.test(text(h1)) && /쌀 정기배송/.test(h1), text(h1).slice(0, 200));
    ok("누르면 그 내역이 열린다", (h1.match(/onclick="editEntry\('/g) || []).length === 4);
    db.fixed_expenses.push({ id: "f1", member: "정우", name: "쌀 정기배송", category: "식비", amount: 150000, due_day: 5, method: null, account: "국민", done_period: null, created_at: "2026-01-01T00:00:00+00:00" });
    const h2 = big(await load(db));
    ok("등록한 고정 지출은 주기마다 한 건씩 뺀다", /회식/.test(h2) && !/150,000원/.test(h2), text(h2).slice(0, 200));
    ok("이름이 비슷한 다른 지출은 숨기지 않는다", /추가분/.test(h2) && /400,000원/.test(h2));
    ok("튄 게 없으면 없다고 한다", /유난히 큰 지출은 없었어요/.test(big(await load(base()))));
  });

  // ── ⑥ 사용자 글자가 화면을 깨지 않는다 ─────────────────────
  await part("특수문자", async () => {
    const bad = `<img src=x>'"\\`, db = base(), A0 = await load(db);
    db.master_data.push({ member: "정우", type: "category", value: bad }, { member: "정우", type: "method", value: bad });
    db.transactions.push(tx({ category: bad, amount: 30000, date: dayIn(A0, "정우", -1, 1) }), tx({ category: bad, method: bad, amount: 90000, date: dayIn(A0, "정우", 0, 1) }), tx({ type: "입금", category: bad, amount: 9e6 }));
    const A = await load(db); A.ev("TAX_READY=true; tyMember='정우'; masterMember='정우'");
    const all = [["viewAnalysis()"], ["viewTaxYear()"], ["(setView='categories',viewMaster())"], ["(setView='methods',viewMaster())"]].map(([x]) => A.ev(x));
    ok("카테고리·결제수단 이름이 태그로 살아나지 않는다", all.every(h => !/<img/.test(h)), all.map(h => /<img/.test(h)).join());
    const call = [...all[0].matchAll(/onclick="diffDrill\(([^"]*)\)"/g)][0];
    ok("누를 때 넘기는 이름이 그대로다", !!call && new Function("return " + call[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"))() === bad, call && call[1]);
  });

  // ── ⑦ 연말정산 — 결론이 맨 위 ─────────────────────────────
  const YEAR = new Date().getFullYear(), jan = n => `${YEAR}-01-${String(n).padStart(2, "0")}`;
  const taxDb = (credit, check, more = []) => { const db = base();
    db.tax_map = [["method", "신용카드", "credit"], ["method", "체크카드", "check"], ["category", "월급", "income"]].map(([type, value, kind]) => ({ member: "정우", type, value, kind }));
    db.app_settings.push({ key: "ty_salary_정우", value: "40000000" });
    db.transactions.push(tx({ type: "입금", category: "월급", amount: 3e6, date: jan(1) }), tx({ method: "신용카드", amount: credit, date: jan(1) }), tx({ method: "체크카드", amount: check, date: jan(1) }), ...more);
    return db; };
  const tax = async db => { const A = await load(db); A.ev("tyMember='정우'"); return { A, h: A.ev("viewTaxYear()") }; };
  await part("연말정산", async () => {
    // 총급여 4,000만 → 문턱 1,000만. 신용 1,200만 + 체크 400만 → 150만, 남은 150만은 체크 500만 / 신용 1,000만
    const { A, h } = await tax(taxDb(12e6, 4e6)), t = text(h), at = s => t.indexOf(s);
    ok("결론이 가장 먼저 나온다", /^\s*(지금부터는 체크카드를 쓰세요|체크카드·현금영수증으로 [\d,.]+만원만 더)/.test(t), t.slice(0, 80));
    ok("그다음이 공제를 얼마나 채웠나, 남은 공제, 총급여, 계산 과정 순", at("공제를 얼마나 채웠나") > 0 && at("공제를 얼마나 채웠나") < at("남은 공제를 채우려면") && at("남은 공제를 채우려면") < at("총급여 ") && at("총급여 ") < at("계산 과정 보기"));
    ok("채운 금액과 남은 금액", t.includes(`지금까지 ${man(15e5)} 채웠고 ${man(15e5)} 남았어요`), t.slice(at("공제를 얼마나 채웠나"), at("공제를 얼마나 채웠나") + 120));
    ok("수단별로 얼마를 더 쓰면 되는지", t.includes(`체크카드, 현금영수증 ${man(5e6)} 더`) && t.includes(`신용카드로만 ${man(1e7)} 더`), t.slice(at("남은 공제를 채우려면"), at("총급여 ")));
    ok("계산 과정의 숫자가 이어진다(넘은 200만의 15% + 400만의 30%)", t.includes(won(2e6)) && t.includes(won(1e7)) && /15%/.test(t) && /30%/.test(t));
    ok("매핑 목록은 여기 없다(설정 한 곳)", !/<select/.test(h) && !/setTaxMap/.test(h));
    ok("총급여는 여기서 적는다", /id="ty_sal"/.test(h) && /saveTySalary/.test(h));
    ok("계산 과정·월별은 접혀 있다", (h.match(/<details/g) || []).length >= 2 && !/<details[^>]* open/.test(h));
    A.ev("tyOpen.how=true");
    ok("펼친 칸은 다시 그려도 펼쳐져 있다", (A.ev("viewTaxYear()").match(/<details[^>]* open/g) || []).length === 1);

    const mb = A.ev("(viewTaxYear(), monthBars())");
    ok("월별 막대 — 지금 달까지, 고른 달의 금액이 글자로 나온다", (mb.match(/onclick="pickMonth\(/g) || []).length === new Date().getMonth() + 1 && /신용카드/.test(text(mb)) && /현금영수증/.test(text(mb)));
    A.ev("pickMonth(0)");
    ok("1월을 누르면 1월 금액", /1월/.test(text(A.$("tyMonth").innerHTML)) && A.$("tyMonth").innerHTML.includes(won(12e6)) && A.$("tyMonth").innerHTML.includes(won(4e6)));
    ok("깨진 숫자가 없다", !/NaN|Infinity|undefined/.test(h + mb));
  });
  await part("연말정산 상태별", async () => {
    const full = await tax(taxDb(0, 5e7)), f = text(full.h);
    ok("한도를 채웠으면 그렇게 말하고 '남은 공제' 칸이 없다", /한도를 다 채웠어요/.test(f) && !/남은 공제를 채우려면/.test(f), f.slice(0, 100));
    const un = await tax(taxDb(1e6, 1e6, [tx({ method: "삼성페이", amount: 9e6, date: jan(1) })])), u = text(un.h);
    ok("구분 안 한 돈이 더 많으면 먼저 고르라고 하고 숫자를 감춘다", /신용인지 체크인지/.test(u.slice(0, 60)) && !/공제를 얼마나 채웠나/.test(u), u.slice(0, 100));
    ok("설정의 결제수단으로 바로 가는 버튼", /onclick="openSet\('methods','정우'\)"[^>]*>설정에서 고르기/.test(un.h));
    const some = await tax(taxDb(12e6, 4e6, [tx({ method: "삼성페이", amount: 50000, date: jan(1) })]));
    ok("구분 안 한 돈이 조금이어도 결론 옆에서 알리고 버튼을 둔다", /5만원/.test(text(some.h).split("공제를 얼마나 채웠나")[0]) && /openSet\('methods'/.test(some.h.split("공제를 얼마나 채웠나")[0]));
    const nos = taxDb(12e6, 4e6); nos.app_settings = nos.app_settings.filter(r => !/ty_salary/.test(r.key)); nos.tax_map = nos.tax_map.filter(r => r.type !== "category");
    const ns = await tax(nos), s = text(ns.h);
    ok("급여를 모르면 카테고리로 보내고 총급여 칸은 남긴다", /급여인지/.test(s.slice(0, 60)) && /openSet\('categories','정우'\)/.test(ns.h) && /id="ty_sal"/.test(ns.h) && !/공제를 얼마나 채웠나/.test(s), s.slice(0, 100));
    const A = await load(taxDb(12e6, 4e6)); A.ev("tyMember='정우'; TAX_READY=false");
    const m = A.ev("viewTaxYear()");
    ok("표가 없으면 설치 안내만 보인다", /표를 하나 만들어야/.test(text(m).slice(0, 40)) && /create table/i.test(m) && !/공제를 얼마나 채웠나|ty_sal/.test(m), text(m).slice(0, 80));
  });

  // ── ⑧ 설정 — 목록과 하위 화면 ──────────────────────────────
  await part("설정", async () => {
    const db = taxDb(12e6, 4e6, [tx({ method: "삼성페이", amount: 70000, date: jan(1) })]);
    const A = await load(db); A.ev("tab='master'; masterMember='정우'; DEVICE_USER='정우'");
    const list = A.ev("viewMaster()"), t = text(list), names = [...list.matchAll(/class="set-nm">([^<]*)/g)].map(m => m[1]);
    const want = ["사용자", "화면 색", "가족", "결제 주기", "카테고리", "결제수단", "계좌", "고정 지출", "예산 경고", "엑셀로 내보내기", "비밀번호 바꾸기", "다시 불러오기", "로그아웃"];
    ok("목록에 열세 항목이 순서대로 있다", names.join() === want.join(), names.join());
    ok("지금 값이 같이 보인다", /사용자 정우/.test(t) && /가족 2명/.test(t) && /80%부터/.test(t) && /정우 \d+일, 지현 \d+일/.test(t));
    ok("목록에는 입력칸이 없다", !/<input|<select/.test(list));
    const ids = { family: ["m_input_member"], cycle: ["m_billing_start_정우", "m_billing_start_지현"], categories: ["m_input_categories"], methods: ["m_input_methods"], accounts: ["m_input_accounts"], warn: ["set_warn"] };
    for (const k of Object.keys(ids)) { const v = A.ev(`(setView='${k}',viewMaster())`);
      ok(`하위 화면 ${k}: 입력칸과 돌아가는 버튼`, ids[k].every(id => v.includes(`id="${id}"`)) && /onclick="setUp\(\)"/.test(v) && v.includes(`<h2 class="say">${A.ev(`SET_VIEWS['${k}']`)}`)); }
    const look = () => A.ev("(setView='look',viewMaster())"), on = h => (h.match(/class="on"[^>]*>([^<]*)/) || [])[1];
    ok("화면 색은 자동이 기본이고 셋 중 하나다", on(look()) === "자동" && (look().match(/setLook\('/g) || []).length === 3);
    A.ev("localStorage.setItem('ourbudget.look','dark')");
    ok("고른 화면 색이 목록에도 보인다", on(look()) === "어둡게" && /화면 색 어둡게/.test(text(A.ev("(setView=null,viewMaster())"))));
    A.ev("localStorage.setItem('ourbudget.look','이상한 값')");
    ok("모르는 값이 저장돼 있으면 자동으로 본다", on(look()) === "자동");
    const met = A.ev("(setView='methods',viewMaster())"), mt = text(met);
    ok("결제수단마다 신용·체크를 고르고 올해 쓴 돈이 보인다", (met.match(/setTaxMap\('정우','method'/g) || []).length === 3 && mt.includes("12,000,000원"));
    ok("목록에 없지만 내역에 있는 결제수단도 고를 수 있다", /삼성페이/.test(mt) && !/delMaster\('methods','삼성페이'\)/.test(met));
    ok("안 고른 게 있으면 한꺼번에 채우는 버튼", /applyTaxSuggest\('정우','method'\)/.test(met));
    const cat = A.ev("(setView='categories',viewMaster())");
    ok("급여 구분은 돈이 들어온 카테고리에만", (cat.match(/setTaxMap\(/g) || []).length === 1 && /setTaxMap\('정우','category','월급'/.test(cat));
    ok("아이콘 바꾸기와 삭제가 있다", /openIconPicker\('식비'\)/.test(cat) && /delMaster\('categories','식비'\)/.test(cat));
    A.ev("ROWS_PARTIAL=true");
    ok("전체 내역이 오기 전엔 올해 금액을 그리지 않는다", ["categories", "methods"].every(k => A.ev(`(setView='${k}',needsFullRows())`)) && !A.ev("(setView=null,needsFullRows())") && !A.ev("(setView='accounts',needsFullRows())"));
    const n = db.members.length; await A.ev("delMember('지현')");
    ok("전체 내역이 오기 전엔 사람을 지우지 않는다(내역이 0건으로 보일 수 있다)", db.members.length === n);
  });
  await part("설정 이동", async () => {
    const A = await load(base()); const H = A.env.history;
    A.ev("goTab('master')"); A.ev("openSet('methods')");
    ok("하위 화면이 열리고 기록이 쌓인다", A.ev("setView") === "methods" && H.state.set === "methods" && H.state.tab === "master" && !!H.state.up, JSON.stringify(H.state));
    const n = H.n; A.ev("setUp()");
    ok("목록에서 들어왔으면 '‹ 설정'은 한 칸 되돌아간다(기록을 새로 안 쌓는다)", H.backs === 1 && H.n === n);
    A.ev("_backing=false; toggleSet(); toggleSet()");
    ok("헤더의 X 는 설정을 열기 전 화면까지 한 번에 되돌아간다(두 번 눌러도 한 번)", H.went === -2 && H.n === n, JSON.stringify([H.went, H.n, n]));
    A.ev("onNavBack({state:{ob:1,tab:'master'}})");
    ok("뒤로가기로 목록에 온다", A.ev("tab") === "master" && A.ev("setView") === null);
    A.ev("onNavBack({state:{ob:1,tab:'master',set:'methods',up:1}})");
    ok("앞으로 가기도 된다", A.ev("setView") === "methods");
    A.ev("goTab('home')");
    ok("다른 탭으로 가면 하위 화면이 닫힌다", A.ev("setView") === null);
    A.ev("anView='tax'; goTab('analysis'); openSet('categories','지현')");
    ok("연말정산에서 바로 오면 그 사람의 화면이고, 돌아갈 곳은 연말정산", A.ev("masterMember") === "지현" && !H.state.up);
    A.ev("_backing=false; setUp()");
    ok("거기서 '‹ 설정'은 목록을 보여준다", A.ev("setView") === null && A.ev("tab") === "master" && H.backs === 1 && !H.state.set);
  });

  // ── ⑨ 걷어낸 것이 되살아나지 않는다 ─────────────────────────
  {
    const js = code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1"), html = fs.readFileSync(SRC, "utf8");
    ok("차트 라이브러리와 캔버스를 쓰지 않는다", !/new Chart|ensureChart|chart\.js@|<canvas/.test(js));
    ok("절약 팁·도넛·'분석 주기 수' 설정이 없다", !/buildInsights|donut|analysis_periods|set_periods/.test(js) && !/\.donut|\.ins\b/.test(html.split("</style>")[0]));
  }

  console.log(fails ? `\n${fails}건 FAIL` : "\nALL PASS");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
