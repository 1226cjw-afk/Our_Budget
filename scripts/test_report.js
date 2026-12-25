// 월간 리포트 화면 — 그림의 숫자 = 글의 재료(monthly_report.js facts) = 내역, 긴 글 접기, 짚을 점·제안 행, 판단을 미루는 때.
// 사용법: node scripts/test_report.js [파일]
// 브라우저 없이 앱 스크립트를 그대로 돌린다(lib_app.js). 데이터와 글은 전부 합성이다.
const path = require("path"), fs = require("fs"), os = require("os");
const { spawnSync } = require("child_process");
const { appCode, boot: bootApp, norm, uuid } = require("./lib_app.js");
const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const code = appCode(SRC);

let fails = 0;
const ok = (n, c, d) => { console.log((c ? "ok   " : "FAIL ") + n + (c || d === undefined ? "" : "  — " + d)); if (!c) fails++; };
const part = async (name, fn) => { try { await fn(); } catch (e) { ok(name, false, "예외: " + e.message); } };
const text = h => h.replace(/<svg[\s\S]*?<\/svg>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const won = n => Number(n).toLocaleString("ko-KR") + "원";
const man = n => Math.abs(n) >= 1e4 ? (Math.round(n / 1000) / 10).toLocaleString("ko-KR") + "만원" : won(n);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const START = { 정우: 25, 지현: 21 };
const pad = n => String(n).padStart(2, "0"), str = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// 그 멤버의 off번째 주기의 n번째 날(1부터). 앱 함수를 쓰지 않고 달력으로 센다 — 앱이 틀리면 같이 틀리지 않게
const day = (m, off, n) => { const t = new Date(), sd = START[m]; return str(new Date(t.getFullYear(), t.getMonth() - (t.getDate() < sd ? 1 : 0) + off, sd + n - 1, 12)); };
const CATS = ["식비", "카페", "교통", "문화", "의료", "구독", "장보기", "경조사", "월급"];
const base = () => ({ members: [{ name: "정우" }, { name: "지현" }], transactions: [], category_limits: [], tax_map: [], fixed_expenses: [], monthly_reports: [],
  master_data: ["정우", "지현"].flatMap(member => [...CATS.map(v => ["category", v]), ["method", "신용카드"], ["account", "국민"]].map(([type, value]) => ({ member, type, value }))),
  app_settings: Object.entries(START).map(([m, v]) => ({ key: "billing_start_" + m, value: String(v) })) });
const tx = o => norm({ id: uuid(), member: "정우", type: "지출", category: "식비", account: "국민", method: "", memo: "", amount: 10000, created_at: "2026-01-01T00:00:00+00:00", ...o });
const report = (m, off, md, o) => ({ member: m, period_start: day(m, off, 1), period_end: day(m, off + 1, 0), headline: "합성 리포트", md, created_at: new Date().toISOString(), ...o });
const load = async (db, m = "정우") => { const A = bootApp(code, db, () => 1); await A.ev("loadAll()"); A.ev(`tab="analysis",anView="report",rpMember=${JSON.stringify(m)},rpOpen=null`); await A.ev("ensureReports(true)"); return A; };
const view = async (db, m) => { const A = await load(db, m), h = A.ev("viewReports()"); return { A, h, t: text(h) }; };

// 네 주기에 고르게 깔린 내역 + 이동 + 잔액 맞추기 + 정산 입금 + 쓰는 카테고리로 들어온 큰돈
function rich() {
  const db = base();
  ["정우", "지현"].forEach((m, mi) => [-4, -3, -2, -1, 0].forEach((off, oi) => {
    CATS.slice(0, 8).forEach((category, i) => { for (let k = 0; k < 2; k++) db.transactions.push(tx({ member: m, category, memo: category + k, amount: 1000 * (7 * (i + 1) + 3 * oi + 11 * k + mi), date: day(m, off, 1 + (i * 3 + k * 9) % 27) })); });
    db.transactions.push(tx({ member: m, type: "입금", category: "월급", amount: 3e6, date: day(m, off, 1) }), tx({ member: m, type: "입금", category: "식비", amount: 5000, date: day(m, off, 5) }));
  }));
  db.transactions.push(tx({ type: "입금", category: "문화", amount: 9e6, date: day("정우", -1, 8) }), tx({ amount: 480000, category: "경조사", memo: "축의금", date: day("정우", -1, 9) }));
  for (const type of ["지출", "입금"]) db.transactions.push(tx({ type, category: "계좌간 이동", amount: 700000, account: type === "지출" ? "국민" : "현금", date: day("정우", -1, 28) }));
  db.transactions.push(tx({ category: "잔액 맞추기", amount: 6543210, date: day("정우", -1, 30) }));
  return db;
}
// 글의 재료 — 실제 스크립트를 가짜 DB 응답으로 돌린다(test_ledger.js 와 같은 방법)
function factsOf(db, m, start) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ob-report-")), pre = path.join(dir, "pre.js");
  fs.writeFileSync(pre, `const p=require.resolve(${JSON.stringify(path.join(__dirname, "lib_auth.js"))}),db=${JSON.stringify(db)};
    require.cache[p]={id:p,filename:p,loaded:true,exports:{HOST:"x",dbHeaders:async()=>({}),req:async(m,u)=>({status:200,headers:{},body:JSON.stringify(db[u.split("/")[3].split("?")[0]]||[])})}};`);
  const r = spawnSync(process.execPath, ["-r", pre, path.join(__dirname, "monthly_report.js"), "facts", m, "--start=" + start], { encoding: "utf8", env: { ...process.env, BUDGET_AUTH: "" } });
  fs.rmSync(dir, { recursive: true, force: true });
  if (r.status !== 0) throw new Error("facts: " + r.stderr.slice(0, 200));
  return JSON.parse(r.stdout);
}

(async () => {
  // ── ① 그림의 숫자 = 글의 재료 ─────────────────────────────
  for (const [m, off] of [["정우", -1], ["지현", -1], ["정우", -2]]) await part(`${m} ${off}: facts 대조`, async () => {
    const db = rich();
    if (off === -2) db.transactions = db.transactions.filter(r => r.type === "입금" || r.date >= day(m, -2, 1));   // 앞 주기엔 급여만 — 평균에서 빠져야 한다
    db.monthly_reports = [report(m, off, "## 한눈에\n짧은 글")];
    const F = factsOf(db, m, day(m, off, 1)), { A, h, t } = await view(db, m), x = A.ev("rpFacts(REPORTS[0])");
    ok(`${m} ${off}: 쓴 돈·들어온 돈이 같다`, F.totals.expense > 0 && x.net.expTot === F.totals.expense && x.net.incTot === F.totals.income, `${x.net.expTot} / ${F.totals.expense}`);
    ok(`${m} ${off}: 평균이 같다`, x.avgExp === F.avgPrevExpense, `${x.avgExp} / ${F.avgPrevExpense}`);
    ok(`${m} ${off}: 지난 세 주기 금액이 같다`, same(x.nets.slice(0, 3).map(n => n.expTot), F.previousCycles.map(c => c.expense).reverse()));
    const f = Object.fromEntries(F.categories.map(c => [c.category, [c.amount, c.avgPrev]]));
    ok(`${m} ${off}: 카테고리마다 금액과 평균이 같다`, x.cats.length === F.categories.length && x.cats.every(c => same(f[c.k], [c.a, c.avg])), JSON.stringify(x.cats.map(c => [c.k, c.a, c.avg, f[c.k]])));
    ok(`${m} ${off}: 주별 금액이 같다`, same(x.weeks.map(w => w.v), x.weeks.map((_, i) => F.flow.weeks[i] || 0)), JSON.stringify([x.weeks.map(w => w.v), F.flow.weeks]));
    ok(`${m} ${off}: 기록한 날 수와 마지막 기록일이 같다`, x.days === F.recording.daysWithRows && x.last === F.recording.lastRowDate && x.len === F.recording.periodDays, JSON.stringify([x.days, x.last, x.len, F.recording]));
    ok(`${m} ${off}: 가장 큰 지출이 같다`, same(x.top.map(r => [r.date, r.amount]), F.topExpenses.slice(0, 5).map(r => [r.date, r.amount])));
    ok(`${m} ${off}: 화면에 그 금액이 적혀 있다`, t.includes(`쓴 돈 ${F.totals.expense.toLocaleString("ko-KR")} 원`) && t.includes(`들어온 돈 ${won(F.totals.income)}`) && t.includes(`남은 돈 ${won(F.totals.net)}`), t.slice(0, 260));
    if (off === -2) ok("급여만 적힌 주기는 평균에 안 들고 '기록 없음'이다", F.avgPrevExpense === null && (h.split("어디에 썼나")[0].match(/기록 없음<\/text>/g) || []).length === 3 && !/평균보다/.test(t) && !/l-pace/.test(h), t.slice(0, 200));
    else ok(`${m}: 지난 주기·평균과의 차이를 말한다`, t.includes(`지난 주기보다 ${man(Math.abs(F.totals.expense - F.previousCycles[0].expense))}`) && t.includes(`지난 3주기 평균보다 ${man(Math.abs(F.totals.expense - F.avgPrevExpense))}`), t.slice(0, 200));
  });

  // ── ② 어디에 썼나 ─────────────────────────────────────────
  await part("카테고리 막대", async () => {
    const db = rich(); db.monthly_reports = [report("정우", -1, "## 한눈에\n글")];
    db.transactions.push(tx({ category: "구독", memo: "", amount: 123456, date: day("정우", -2, 3) }));
    const { A, h, t } = await view(db), x = A.ev("rpFacts(REPORTS[0])"), sec = h.split("어디에 썼나")[1].split('class="sec-t"')[0];
    const w = [...sec.matchAll(/<i style="width:([\d.]+)%/g)].map(m => +m[1]), names = [...sec.matchAll(/class="b-nm">([^<]*)/g)].map(m => m[1]);
    ok("다섯 곳까지 보이고 나머지는 한 줄로 묶는다", names.length === 6 && names[5] === "그 밖에 3곳" && same(names.slice(0, 5), x.cats.slice(0, 5).map(c => c.k)), names.join());
    const amt = x.cats.slice(0, 5).map(c => c.a).concat(x.cats.slice(5).reduce((s, c) => s + c.a, 0));
    ok("다 더하면 쓴 돈과 같다", amt.reduce((s, v) => s + v, 0) === x.net.expTot);
    ok("막대 길이가 금액에 비례한다", w.every((v, i) => Math.abs(v / w[0] - amt[i] / amt[0]) < .02), w.join());
    ok("막대도 평균 선도 칸을 넘지 않는다", [...sec.matchAll(/(?:width|left):([\d.]+)%/g)].every(m => +m[1] <= 100));
    ok("줄마다 평균 선이 있다", (sec.match(/l-pace/g) || []).length === 6);
    ok("누르면 그 주기·그 사람의 그 카테고리 내역으로 간다", sec.includes(`rpDrill('${names[0]}',-1)`) && (A.ev(`rpDrill('카페',-1)`), A.ev("tab") === "list" && A.ev("periodOffset") === -1 && A.ev("memberFilter") === "정우" && A.ev("searchQ") === "카페" && A.ev("scope") === "current"));
    ok("묶은 줄은 눌리지 않는다", (sec.match(/<button/g) || []).length === 5);
    ok("환불을 뺀 뒤라 주별 합과 다르면 그렇게 밝힌다", x.gross !== x.net.expTot && /돌려받은 돈을 빼기 전 금액/.test(t));
  });
  await part("안 쓴 곳", async () => {
    const db = rich(); db.transactions = db.transactions.filter(r => !(r.category === "교통" && r.date >= day("정우", -1, 1) && r.date <= day("정우", 0, 0)));
    db.monthly_reports = [report("정우", -1, "글")];
    const { A, t } = await view(db), c = A.ev("rpFacts(REPORTS[0])").cats.find(c => c.k === "교통");
    ok("평소 쓰던 곳에 안 썼으면 알려 준다", c.a === 0 && t.includes(`이 주기에 안 쓴 곳: 교통(평균 ${man(c.avg)})`), t.slice(0, 100));
  });
  await part("주기 시작일을 바꾼 뒤", async () => {
    const db = rich(); db.monthly_reports = [report("정우", -1, "글")];
    const a = (await load(db)).ev("rpFacts(REPORTS[0]).net.expTot");
    db.app_settings.find(s => s.key === "billing_start_정우").value = "10";
    const { A, h } = await view(db);
    ok("리포트를 쓸 때의 주기로 계속 센다", A.ev("rpFacts(REPORTS[0]).net.expTot") === a);
    ok("다른 기간의 내역이 열리지 않게 줄이 눌리지 않는다", !/rpDrill/.test(h) && !/줄을 누르면/.test(h));
  });

  // ── ③ 잘못 읽히기 쉬운 숫자 ────────────────────────────────
  await part("쓰는 카테고리로 들어온 큰돈", async () => {
    const db = rich(); db.monthly_reports = [report("정우", -1, "글")];
    const { A, t } = await view(db), extra = A.ev("rpFacts(REPORTS[0]).net.inc['문화']");
    ok("수입이 아닐 수 있다고 알린다", extra > 8e6 && t.includes(`들어온 돈 중 문화 ${man(extra)}은 주로 돈을 쓰는 카테고리로`), t.slice(0, 300));
    ok("급여는 말하지 않는다", !/들어온 돈 중[^.]*월급/.test(t));
    db.tax_map = [{ member: "정우", type: "category", value: "문화", kind: "income" }];
    ok("설정에서 급여로 고른 카테고리면 알리지 않는다", !/들어온 돈 중/.test((await view(db)).t));
  });
  await part("덜 적은 주기", async () => {
    const mk = n => { const db = base(); [-4, -3, -2].forEach(off => { for (let i = 1; i <= 20; i++) db.transactions.push(tx({ date: day("정우", off, i) })); });
      for (let i = 1; i <= n; i++) db.transactions.push(tx({ date: day("정우", -1, i) })); db.monthly_reports = [report("정우", -1, "글")]; return db; };
    ok("기록한 날이 크게 적으면 덜 쓴 것인지 모른다고 말한다", /기록한 날이 8일로 지난 주기들\(평균 20일\)보다 적어요/.test((await view(mk(8))).t));
    ok("비슷하게 적었으면 말하지 않는다", !/기록한 날이/.test((await view(mk(18))).t));
    const { A, h } = await view(mk(8)), wk = h.split("언제 썼나")[1].split("</svg>")[0], blank = Math.ceil(A.ev("rpFacts(REPORTS[0]).len") / 7) - 2;   // 8일치면 두 주. 2/25에 시작하는 주기는 28일이라 네 칸이다
    ok("빈 주는 0원이 아니라 '기록 없음'이다", blank >= 2 && (wk.match(/기록 없음<\/text>/g) || []).length === blank && !/>0원</.test(wk));
  });
  await part("빈 주기와 받는 중", async () => {
    const db = base(); db.transactions.push(tx({ date: day("정우", 0, 1) })); db.monthly_reports = [report("정우", -1, "## 한눈에\n글만 있다")];
    const { A, h, t } = await view(db);
    ok("그 주기 내역이 없으면 그림 없이 글만 보인다", !/<svg class="ch"|class="hero/.test(h) && /한눈에 글만 있다/.test(t), t);
    ok("전체 내역을 받기 전엔 그리지 않는다", A.ev(`(tab="analysis",anView="report",needsFullRows())`) === true);
  });
  await part("한도", async () => {
    const db = rich(); db.monthly_reports = [report("정우", -1, "글")];
    ok("한도가 없으면 그 칸이 없다", !/한도를 지켰나/.test((await view(db)).t));
    db.category_limits = [{ member: "정우", category: "경조사", monthly_limit: 100000 }, { member: "정우", category: "식비", monthly_limit: 900000 }, { member: "지현", category: "카페", monthly_limit: 1 }];
    const { A, t } = await view(db), u = A.ev("limitUsage(rpFacts(REPORTS[0]).cur)"), sec = t.split("한도를 지켰나")[1].split("언제 썼나")[0];
    ok("넘은 금액과 남긴 금액을 말한다", sec.includes(`${won(u["경조사"] - 1e5)} 넘었어요`) && sec.includes(`${won(9e5 - u["식비"])} 남겼어요`) && !/카페/.test(sec), sec);
  });

  // ── ④ 글 ──────────────────────────────────────────────────
  await part("글", async () => {
    const db = rich(), long = "긴 설명이에요. ".repeat(60);
    db.monthly_reports = [report("정우", -1, `## 한눈에\n${long}\n\n## 어디에 썼나\n- 짧은 이유\n\n## 눈에 띈 것\n- **한도를 넘었어요** — 설명 **3만원**이에요\n- **콜론 제목**: 설명 둘\n- **학원 32만원**은 두 달 치예요\n\n## 다음 주기 제안\n- **첫째 하기** — 까닭\n- **둘째 하기** — 까닭\n\n## 지난 제안 돌아보기\n- **예전 것** — 했어요\n\n## 처음 보는 소제목\n그냥 문단`)];
    const { h, t } = await view(db);
    ok("긴 글은 접고 짧은 글은 펼친다", /<details class="more"[^>]*><summary>글로 자세히 읽기<\/summary><div class="more-b"><div class="rp-bd"><p>긴 설명/.test(h) && (h.match(/<details/g) || []).length === 1 && /<li>짧은 이유/.test(h));
    ok("그림 다음에 그 글이 온다", h.indexOf("쓴 돈") < h.indexOf("긴 설명") && h.indexOf("긴 설명") < h.indexOf("지난 주기들과 비교") && h.indexOf("rp-b") < h.indexOf("짧은 이유") && h.indexOf("짧은 이유") < h.indexOf("언제 썼나"));
    ok("'제목 — 설명'과 '제목: 설명'을 나눈다", h.includes('<span class="i-t wr">한도를 넘었어요</span><span class="i-sub">설명 <b>3만원</b>이에요</span>') && h.includes('<span class="i-t wr">콜론 제목</span><span class="i-sub">설명 둘</span>'));
    ok("문장 속 굵은 글씨는 제목으로 떼지 않는다", h.includes('<span class="i-sub"><b>학원 32만원</b>은 두 달 치예요</span>'));
    ok("다음 제안에만 번호가 붙는다", same([...h.matchAll(/rp-pt"><span class="i-ic" aria-hidden="true">(\d)<\/span><div class="i-bd"><span class="i-t wr">([^<]*)/g)].map(m => m[1] + m[2]), ["1첫째 하기", "2둘째 하기"]));
    ok("모르는 소제목도 빠뜨리지 않는다", /처음 보는 소제목 그냥 문단/.test(t) && /지난 제안 돌아보기 예전 것 했어요/.test(t));
    ok("같은 소제목이 두 번 나오지 않는다", ["한눈에", "어디에 썼나", "눈에 띈 것", "다음 주기 제안"].every((k, i) => t.split(k).length === (i ? 2 : 1)));
  });
  await part("위험한 글자", async () => {
    const db = rich(), bad = `<img src=x onerror=alert(1)>'"`;
    db.transactions.push(tx({ category: bad, memo: bad, amount: 5e6, date: day("정우", -1, 2) }), tx({ type: "입금", category: bad, amount: 5e7, date: day("정우", -1, 3) }));
    db.category_limits = [{ member: "정우", category: bad, monthly_limit: 1000 }];
    db.monthly_reports = [report("정우", -1, `## 눈에 띈 것\n- **${bad}** — ${bad}\n- ${bad}\n\n## ${bad}\n${bad}`, { headline: bad })];
    const { h } = await view(db);
    ok("내역과 글의 HTML 이 살아나지 않는다", !/<img/i.test(h) && h.includes("&lt;img"));
    ok("따옴표가 onclick 을 끊지 않는다", [...h.matchAll(/onclick="([^"]*)"/g)].every(m => { try { new Function(m[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")); return true; } catch { return false; } }));
  });

  console.log(fails ? `\nFAIL ${fails}건` : "\nALL PASS");
  process.exit(fails ? 1 : 0);
})();
