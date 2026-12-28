// 홈·예산 — 더 쓸 수 있는 돈, 누적 선, 챙길 것, 한도 제안, 자동 갱신.
// 사용법: node scripts/test_home.js [파일]
// 브라우저 없이 앱 스크립트를 그대로 돌린다(lib_app.js). 데이터는 전부 합성이다.
const path = require("path");
const { appCode, boot: bootApp, norm, uuid } = require("./lib_app.js");
const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const code = appCode(SRC);

let fails = 0;
const ok = (n, c, d) => { console.log((c ? "ok   " : "FAIL ") + n + (c || d === undefined ? "" : "  — " + d)); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY = 864e5;
const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const ago = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return ymd(d); };

/* 오늘이 주기의 day째 날이 되는 시작일(1~28). 못 만들면 가장 가까운 날 — 실제 날수는 앱의 periodProgress 로 읽는다 */
const startFor = day => { const d = new Date(); d.setDate(d.getDate() - (day - 1)); return Math.min(28, d.getDate()); };

const base = () => ({ members: [{ name: "정우" }, { name: "지현" }], transactions: [], category_limits: [], tax_map: [],
  master_data: ["식비", "카페", "교통", "월급"].flatMap(value => ["정우", "지현"].map(member => ({ member, type: "category", value }))),
  app_settings: [{ key: "billing_start_정우", value: String(startFor(12)) }, { key: "billing_start_지현", value: String(startFor(4)) }] });
const tx = (o) => norm({ id: uuid(), member: "정우", type: "지출", category: "식비", account: "국민", method: "", memo: "", amount: 10000, date: ago(0), created_at: "2026-01-01T00:00:00+00:00", ...o });
const boot = (db, delay = () => 1) => bootApp(code, db, delay);
/* 그 멤버의 off 주기 n째 날 날짜 */
const dayIn = (A, m, off, n) => A.ev(`(()=>{const d=new Date(periodAt(${JSON.stringify(m)},${off}).start);d.setDate(d.getDate()+${n - 1});return ymd(d)})()`);
const load = async (db, mem = "정우") => { const A = boot(db); await A.ev("loadAll()"); A.ev(`memberFilter=${JSON.stringify(mem)}`); return A; };

(async () => {
  // ── ① 더 쓸 수 있는 돈 ─────────────────────────────────
  {
    const db = base();
    db.category_limits.push({ member: "정우", category: "식비", monthly_limit: 300000 }, { member: "정우", category: "카페", monthly_limit: 100000 },
      { member: "정우", category: "교통", monthly_limit: 0 });      // 0원은 한도가 없는 것이다
    db.transactions.push(tx({ amount: 120000 }), tx({ category: "카페", amount: 30000 }), tx({ category: "카페", type: "입금", amount: 10000 }),
      tx({ category: "교통", amount: 77777 }), tx({ member: "지현", amount: 999999 }), tx({ amount: 555555, date: ago(60) }));
    const A = await load(db), b = A.ev("budgetOf('정우')"), p = A.ev("periodProgress('정우')");
    ok("한도 합계 − 한도를 정한 카테고리의 사용액(환불은 뺀다)", b.n === 2 && b.lim === 400000 && b.used === 140000 && b.rest === 260000, JSON.stringify(b));
    ok("하루 금액은 오늘 포함 남은 날로 나눠 100원 단위 내림", b.days === p.len - p.day + 1 && b.daily === Math.floor(260000 / b.days / 100) * 100, JSON.stringify([b, p]));
    const h = A.ev("viewHome()");
    ok("홈 맨 위에 그 금액이 나온다", h.includes("쓰면 딱 맞아요") && h.includes(`${b.days > 1 ? `오늘 포함 ${b.days}일 동안` : "오늘까지"} 260,000원 쓸 수 있어요`));
    ok("무엇에서 무엇을 뺀 금액인지 적는다(한도 없는 곳에 쓴 돈은 안 섞는다)", h.includes("예산 40만원 중 14만원 썼어요<"));
    ok("한도가 0원인 카테고리로 겁주지 않는다", !A.ev("homeTodos()").some(x => x.cat === "교통"));
    A.ev("LIMITS['정우']['식비']=50000");
    const c = A.ev("budgetOf('정우')");
    ok("넘겼으면 음수로 보이고 하루 금액은 0", c.rest === 150000 - 140000 && A.ev("(LIMITS['정우']['식비']=10000, budgetOf('정우'))").rest === -30000 && A.ev("budgetOf('정우')").daily === 0);
    ok("음수면 얼마나 넘었는지 말한다", /예산을 3만원\s*넘었어요/.test(A.ev("viewHome()")) && A.ev("viewHome()").includes("30,000원 모자라요"));
  }

  // ── ② 누적 선의 끝값 = 예산 합계 = 분석 합계 ─────────────
  for (const mem of ["정우", "지현", "전체"]) {
    const db = base(), A0 = await load(db);
    ["정우", "지현"].forEach((m, mi) => [0, -1].forEach(off => {
      const len = A0.ev(`periodProgress('${m}').day`);
      for (let i = 0; i < 9; i++) db.transactions.push(tx({ member: m, amount: 1000 * (i + 1) * (mi + 1), category: ["식비", "카페", "교통"][i % 3],
        date: dayIn(A0, m, off, off ? 1 + i * 3 : 1 + (i % len)) }));
      db.transactions.push(tx({ member: m, type: "입금", amount: 1500, date: dayIn(A0, m, off, Math.min(len, 3)) }),   // 환불
        tx({ member: m, type: "입금", category: "월급", amount: 3000000, date: dayIn(A0, m, off, 1) }),
        tx({ member: m, category: "계좌간 이동", amount: 700000, date: dayIn(A0, m, off, 1) }), tx({ member: m, category: "잔액 맞추기", amount: 800000, date: dayIn(A0, m, off, 1) }));
    }));
    db.transactions.push(tx({ member: "정우", amount: 4321, date: ago(-1) }));      // 내일 날짜로 미리 적은 것
    const A = await load(db, mem);
    const cur = A.ev("spendCurve(0)"), prev = A.ev("spendCurve(-1)");
    const tot = A.ev("netSplit(periodRows(0)).expTot"), ptot = A.ev("netSplit(periodRows(-1)).expTot");
    const same = A.ev("(()=>{const m=memberFilter==='전체'?MEMBERS[0]:memberFilter;return netSplit(samePointBuckets(bucketByPeriod(myRows(),3,m),3,m)[1]).expTot})()");
    const at = (c, k) => c.v[k - c.from];
    ok(`${mem}: 이번 선의 오늘 값 = 이번 주기 지출 합계`, at(cur, 0) === tot && tot > 0, `${at(cur, 0)} / ${tot}`);
    ok(`${mem}: 이번 선은 오늘에서 끝난다`, cur.from + cur.v.length - 1 === 0, JSON.stringify([cur.from, cur.v.length]));
    ok(`${mem}: 지난 선의 끝값 = 지난 주기 지출 합계`, prev.v[prev.v.length - 1] === ptot && ptot > 0);
    ok(`${mem}: 지난 선의 오늘 값 = 분석의 '같은 시점' 비교와 같다`, at(prev, 0) === same && same > 0, `${at(prev, 0)} / ${same}`);
    const an = A.ev("(()=>{const m=memberFilter==='전체'?MEMBERS[0]:memberFilter;const b=bucketByPeriod(myRows(),3,m);return netSplit(b[2]).expTot})()");
    ok(`${mem}: 분석의 이번 주기 지출과 같다`, an === tot);
    ok(`${mem}: 예산 화면에 같은 합계가 나온다`, A.ev("viewBudget()").includes(Number(tot).toLocaleString("ko-KR")));
    ok(`${mem}: 홈에 같은 합계가 나온다(한도가 없을 때)`, A.ev("viewHome()").includes(Number(tot).toLocaleString("ko-KR")));
  }

  {
    // 지난 주기 길이가 서로 다르면(11월 시작은 30일, 10월 시작은 31일) 각자 주기로 맞춰야 오늘 자리가 맞는다
    const db = base(); db.app_settings[0].value = "1"; db.app_settings[1].value = "28";
    for (let i = 0; i < 70; i++) ["정우", "지현"].forEach((member, k) => db.transactions.push(tx({ member, date: ago(i), amount: 1000 + i * (k ? 7 : 13) })));
    const A = await load(db, "전체"), prev = A.ev("spendCurve(-1)");
    const same = A.ev("netSplit(samePointBuckets(bucketByPeriod(myRows(),3,MEMBERS[0]),3,MEMBERS[0])[1]).expTot");
    ok("주기 길이가 달라도 지난 선의 오늘 값이 '같은 시점' 비교와 같다", prev.v[-prev.from] === same, `${prev.v[-prev.from]} / ${same}`);
  }

  // ── ③ 비교할 것이 없을 때 ─────────────────────────────
  {
    const db = base(); db.transactions.push(tx({ amount: 5000 }));
    const h = (await load(db)).ev("viewHome()");
    ok("지난 주기 기록이 없으면 더·덜 썼다고 말하지 않는다", !/더<\/b> 썼|덜<\/b> 썼|이맘때보다/.test(h));
    const e = (await load(base())).ev("viewHome()");
    ok("내역이 하나도 없어도 화면이 나온다", /이번 달에\s*0원 썼어요/.test(e) && !e.includes("NaN") && !e.includes("Infinity"), e.slice(0, 200));
    const n = boot({ ...base(), members: [] }); await n.ev("loadAll()");
    ok("가족이 없어도 홈·예산이 죽지 않는다", typeof n.ev("viewHome()") === "string" && typeof n.ev("viewBudget()") === "string");
  }

  // ── ④ 챙길 것 ─────────────────────────────────────────
  {
    const db = base();
    db.app_settings[0].value = String(startFor(12));
    [["식비", 100000], ["카페", 100000], ["교통", 100000]].forEach(([category, monthly_limit]) => db.category_limits.push({ member: "정우", category, monthly_limit }));
    db.transactions.push(tx({ category: "교통", amount: 60000 }), tx({ category: "카페", amount: 85000 }), tx({ category: "식비", amount: 130000 }),
      tx({ member: "지현", date: ago(6) }), tx({ member: "지현", category: "잔액 맞추기", date: ago(1) }), tx({ member: "지현", date: ago(-2) }));   // 맞춘 기록·앞날 지출은 '적은 날'이 아니다
    const A = await load(db), t = A.ev("homeTodos()");
    ok("넘은 것 → 다 써가는 것 → 속도가 빠른 것 순서", t.map(x => x.kind).join() === "over,warn,pace" && t.map(x => x.cat).join() === "식비,카페,교통", JSON.stringify(t));
    ok("얼마나 넘었는지·남았는지 적는다", t[0].sub.includes("30,000원") && t[1].sub.includes("15,000원"), JSON.stringify(t.map(x => x.sub)));
    A.ev("memberFilter='전체'");
    const all = A.ev("homeTodos()"), gap = all.find(x => x.kind === "gap");
    ok("4일 넘게 안 적은 사람을 알려준다", gap && gap.m === "지현" && gap.title.includes("6일"), JSON.stringify(gap));
    ok("이어 적을 날짜는 마지막 기록 다음 날", gap && gap.date === ago(5));
    A.ev("memberFilter='정우'; LIMITS['정우']={}");
    ok("챙길 게 없으면 알림 줄이 없다", !A.ev("viewHome()").includes('class="al"'));
    // 부분 로드에서 기록이 안 보이는 사람 — 70일 넘게 안 적은 것인지 아직 안 받은 것인지 모른다
    A.ev("memberFilter='지현'; ROWS=ROWS.filter(r=>r.member!=='지현'); ROWS_PARTIAL=true");
    ok("아직 다 안 받았으면 '마지막 기록'을 단정하지 않는다", !A.ev("homeTodos()").some(x => x.kind === "gap"));
  }
  {
    // 주기 첫 1/4 에는 속도로 겁주지 않는다
    const db = base(); db.app_settings[0].value = String(startFor(2));
    db.category_limits.push({ member: "정우", category: "식비", monthly_limit: 100000 }); db.transactions.push(tx({ amount: 60000 }));
    const A = await load(db), p = A.ev("periodProgress('정우')");
    if (p.day / p.len < .25) ok("주기 초반에는 속도 경고가 없다", !A.ev("homeTodos()").length);
    else console.log("     (오늘 날짜로는 주기 초반을 만들 수 없어 건너뜀)");
  }

  // ── ⑤ 한도 제안 ───────────────────────────────────────
  {
    const db = base(), A0 = await load(db), at = (off, n) => dayIn(A0, "정우", off, n);
    db.category_limits.push({ member: "정우", category: "교통", monthly_limit: 50000 });
    db.transactions.push(tx({ amount: 101000, date: at(-1, 3) }), tx({ amount: 80000, date: at(-2, 3) }), tx({ amount: 9999999, date: at(0, 1) }), tx({ amount: 9999999, date: at(-3, 3) }),
      tx({ category: "카페", amount: 30000, date: at(-1, 4) }), tx({ category: "카페", type: "입금", amount: 10000, date: at(-1, 5) }),
      tx({ category: "교통", amount: 40000, date: at(-1, 4) }), tx({ category: "지운것", amount: 40000, date: at(-1, 4) }),
      tx({ category: "월급", type: "입금", amount: 3000000, date: at(-1, 4) }), tx({ category: "잔액 맞추기", amount: 70000, date: at(-1, 4) }));
    const A = await load(db), s = A.ev("suggestLimits('정우')");
    ok("지난 두 주기 평균을 만원 단위로 올린다, 큰 것부터", JSON.stringify(s) === JSON.stringify([["식비", 100000], ["카페", 10000]]), JSON.stringify(s));

    A.ev("openSug('정우'); toggleSug('카페')");
    // 그사이 다른 기기에서 식비 한도를 정했다
    await A.ev("saveSug()"); await sleep(20);
    ok("끈 것은 빼고 저장한다", A.ev("LIMITS['정우']['식비']") === 100000 && !A.ev("LIMITS['정우']['카페']") &&
       db.category_limits.filter(l => l.member === "정우").length === 2, JSON.stringify(db.category_limits));
    await A.ev("runUndo()"); await sleep(20);
    ok("되돌리면 새로 만든 것만 지운다", !A.ev("LIMITS['정우']['식비']") && A.ev("LIMITS['정우']['교통']") === 50000 && db.category_limits.length === 1, JSON.stringify(db.category_limits));

    // 두 번 눌러도 한 번만 보낸다
    const ups = () => A.calls.filter(c => c.table === "category_limits" && c.op === "upsert").length, u0 = ups();
    A.ev("openSug('정우')"); await Promise.all([A.ev("saveSug()"), A.ev("saveSug()")]); await sleep(20);
    ok("저장을 두 번 눌러도 한 번만 보낸다", ups() === u0 + 1, `${u0} → ${ups()}`);
    await A.ev("runUndo()"); await sleep(20);

    A.ev("openSug('정우')"); db.category_limits.push({ member: "정우", category: "식비", monthly_limit: 777000 });
    await A.ev("saveSug()"); await sleep(20);
    ok("다른 기기에서 먼저 정한 한도는 덮지 않는다", db.category_limits.find(l => l.category === "식비").monthly_limit === 777000 && A.ev("LIMITS['정우']['식비']") === 777000);
    await A.ev("runUndo()"); await sleep(20);
    ok("되돌려도 그 한도는 남는다", !!db.category_limits.find(l => l.category === "식비") && !db.category_limits.find(l => l.category === "카페"));

    const one = base(); one.transactions.push(tx({ amount: 45000, date: at(-1, 3) }));
    ok("기록이 한 주기뿐이면 반으로 나누지 않는다", JSON.stringify((await load(one)).ev("suggestLimits('정우')")) === JSON.stringify([["식비", 50000]]));
    A.ev("ROWS_PARTIAL=true; LIMITS['정우']={}");
    ok("전체 내역이 오기 전에는 제안하지 않는다", !A.ev("viewHome()").includes("openSug(") && !A.ev("viewBudget()").includes("openSug("));
  }

  // ── ⑥ 예산 화면 ───────────────────────────────────────
  {
    const db = base(), A0 = await load(db), at = (off, n, m = "정우") => dayIn(A0, m, off, n);
    db.category_limits.push({ member: "정우", category: "식비", monthly_limit: 100000 });
    db.transactions.push(tx({ amount: 40000, method: "현대카드", date: at(0, 1) }), tx({ type: "입금", amount: 5000, date: at(0, 1) }), tx({ category: "카페", amount: 7000, method: "현금", date: at(0, 1) }),
      tx({ category: "월급", type: "입금", amount: 3000000, date: at(0, 1) }), tx({ amount: 123000, date: at(-1, 2) }), tx({ member: "지현", amount: 9000, date: at(0, 1, "지현") }));
    const A = await load(db);
    let h = A.ev("viewBudget()");
    ok("한도가 있으면 쓴 돈과 한도, 막대가 나온다", h.includes("35,000원") && h.includes("l-pace"));
    ok("들어온 돈은 따로 모은다", h.indexOf("들어온 돈") > h.indexOf("카페") && h.indexOf("월급") > h.indexOf("들어온 돈"));
    ok("수입만 있는 카테고리를 '안 쓴 카테고리'에 넣지 않는다", h.includes("아직 안 쓴 카테고리") && !h.split("아직 안 쓴 카테고리")[1].split("들어온 돈")[0].includes("월급"));
    ok("펼치기 전에는 한도 입력칸이 없다", !h.includes("budLim"));
    A.ev("budOpen='식비'"); h = A.ev("viewBudget()");
    ok("펼치면 최근 3주기 금액과 한도 입력, 내역 보기", h.includes(">12.3만<") && (h.match(/id="budLim"/g) || []).length === 1 && h.includes("budDrill('식비')"));
    A.ev("ROWS_PARTIAL=true");
    ok("전체 내역이 오기 전에는 지난 주기 금액을 안 그린다", A.ev("viewBudget()").includes("불러오는 중") && !A.ev("viewBudget()").includes("12.3만"));
    A.ev("ROWS_PARTIAL=false; periodOffset=-1"); h = A.ev("viewBudget()");
    ok("지난 달은 지금 정해 둔 예산과 비교했다고 적는다", h.includes("지금 정해 둔 예산과 비교했어요") && h.includes("23,000원 넘었어요"), h.slice(0, 600));
    ok("지난 주기에는 오늘 눈금이 없다", !h.includes("l-pace"));
    A.ev("periodOffset=0; budOpen=null; catBy='method'"); h = A.ev("viewBudget()");
    ok("결제수단별은 막대 없이 금액", h.includes("현대카드") && h.includes("40,000원") && !h.includes("l-pace"));
    ok("환불을 빼기 전 금액이라고 적는다", h.includes("돌려받은 돈을 빼기 전이라"));
    A.ev("catBy='category'; memberFilter='전체'"); A.ev("budOpen='식비'"); h = A.ev("viewBudget()");
    ok("전체에서는 사람별 금액", /정우 3.5만원, 지현 9,000원/.test(h));
    ok("전체의 예산은 부부 예산이다(한 사람의 예산이 섞이지 않는다)", !h.includes("/ 10만원") && /id="budLim"[^>]*value=""/.test(h));
    A.ev("memberFilter='정우'; budDrill('식비')");
    ok("내역 보기는 주기와 사람을 지킨다", A.ev("tab") === "list" && A.ev("searchQ") === "식비" && A.ev("memberFilter") === "정우" && A.ev("scope") === "current");
    A.ev("memberFilter='전체'; openBudget('정우','식비')");
    ok("챙길 것을 누르면 그 사람의 그 카테고리가 펼쳐진다", A.ev("tab") === "budget" && A.ev("memberFilter") === "정우" && A.ev("budOpen") === "식비" && A.ev("periodOffset") === 0);
    A.$("budLim").value = "250,000"; await A.ev("saveLimit('정우','식비')");
    ok("펼친 칸에서 한도를 저장한다", db.category_limits.find(l => l.category === "식비").monthly_limit === 250000 && A.ev("LIMITS['정우']['식비']") === 250000);
  }
  {
    // 이름에 < 나 따옴표가 있어도 글자로 나온다
    const db = base(), bad = `<b>'"&`;
    db.master_data.push({ member: "정우", type: "category", value: bad });
    db.category_limits.push({ member: "정우", category: bad, monthly_limit: 1000 }); db.transactions.push(tx({ category: bad, memo: bad, amount: 5000 }));
    const A = await load(db); A.ev(`budOpen=${JSON.stringify(bad)}`);
    ok("이상한 이름도 글자로만 나온다", ["viewHome()", "viewBudget()"].every(v => !A.ev(v).includes("<b>'")) && A.ev("viewBudget()").includes("&lt;b&gt;"));
  }

  // ── ⑦ 자동 갱신 ───────────────────────────────────────
  {
    const db = base(); db.transactions.push(tx({}));
    const A = await load(db);
    const n = () => A.calls.filter(c => c.table === "members").length;
    let c0 = n(); A.ev("onVisible()"); await sleep(20);
    ok("방금 받았으면 다시 안 받는다", n() === c0);
    A.ev("_lastSync=Date.now()-31000"); db.transactions.push(tx({ member: "지현", amount: 4444 }));
    A.ev("onVisible()"); await sleep(30);
    ok("30초가 넘었으면 다른 기기의 내역을 받아 온다", n() === c0 + 1 && A.ev("ROWS.length") === 2);

    c0 = n(); A.ev("_lastSync=0");
    const cl = A.$("overlay").classList, has = cl.contains; cl.contains = () => true;
    A.ev("onVisible()"); await sleep(20);
    ok("입력 시트가 열려 있으면 기다린다", n() === c0);
    cl.contains = has; A.ev("closeSheet()"); await sleep(30);
    ok("시트를 닫으면 그때 받는다", n() === c0 + 1, `${c0} → ${n()}`);

    // 화면 안 입력칸에 적는 중이면 뒤에서 온 최신 내역으로 화면을 갈아끼우지 않는다(적던 한도가 사라진다)
    A.ev("tab='budget'; render()");
    A.env.document.activeElement = { id: "budLim", tagName: "INPUT" }; A.$("main").contains = () => true;
    let m0 = A.env.mainSets(); db.transactions.push(tx({ amount: 1234 }));
    A.ev("_lastSync=0; onVisible()"); await sleep(20);
    ok("입력칸에 적는 중이면 화면을 안 갈아끼운다", A.env.mainSets() === m0 && A.ev("ROWS.length") === 3);
    A.env.document.activeElement = null; m0 = A.env.mainSets(); db.transactions.push(tx({ amount: 4321 }));
    A.ev("_lastSync=0; onVisible()"); await sleep(20);
    ok("다 적었으면 다시 그린다", A.env.mainSets() === m0 + 1);

    // 폰을 막 켠 순간의 실패는 한 번 더 해 보고, 되면 조용히 넘어간다
    const warn = console.warn; console.warn = () => {};
    A.ev("toast(''); __T.la=loadAll; __T.n=0; SYNC_RETRY=1; loadAll=(...a)=>__T.n++?__T.la(...a):Promise.reject(new Error('연결 실패')); _lastSync=0; onVisible()"); c0 = n(); await sleep(40);
    ok("첫 실패는 알리지 않고 한 번 더 받는다", n() === c0 + 1 && !A.$("toast").innerHTML.includes("못 불러왔어요"), A.$("toast").innerHTML);
    A.ev("loadAll=__T.la");

    // 그래도 안 되면 알린다
    A.ev("__T.la=loadAll; SYNC_RETRY=1; loadAll=async()=>{throw new Error('연결 실패')}; _lastSync=0; onVisible()"); await sleep(20);
    ok("못 받으면 알리고 다시 시도할 수 있다", A.$("toast").innerHTML.includes("최신 내역을 못 불러왔어요") && A.$("toast").innerHTML.includes("다시 시도"), A.$("toast").innerHTML);
    A.ev("loadAll=__T.la"); c0 = n(); await A.ev("runUndo()"); await sleep(30);
    ok("다시 시도를 누르면 받는다", n() === c0 + 1);

    // 되돌리기 안내를 덮지 않는다
    A.ev("loadAll=async()=>{throw new Error('연결 실패')}; toastUndo('삭제했어요',()=>{}); _lastSync=0; onVisible()"); await sleep(20);
    ok("되돌리기 버튼이 떠 있으면 덮지 않는다", A.$("toast").innerHTML.includes("삭제했어요") && A.ev("typeof _undoFn") === "function");
    A.ev("loadAll=__T.la; clearTimeout(_syncFailT)");

    console.warn = warn;

    // 오류 카드가 떠 있던 상태에서 돌아오면, 받은 내용이 전과 같아도 화면이 돌아와야 한다
    A.ev("loadError='연결 실패'; render(); _lastSync=0; onVisible()"); await sleep(20);
    ok("연결이 돌아오면 오류 화면이 저절로 걷힌다", !A.$("main").innerHTML.includes("데이터 연결 오류"));

    // 날이 바뀌면 다시 그린다
    A.ev("tab='home'; render(); _lastSync=Date.now(); _renderDay='2000-01-01'");
    const s0 = A.env.mainSets(); A.ev("onVisible()");
    ok("켜 둔 채 날이 바뀌면 다시 그린다", A.env.mainSets() === s0 + 1);
    const s1 = A.env.mainSets(); A.ev("onVisible()");
    ok("같은 날이면 다시 안 그린다", A.env.mainSets() === s1);
  }

  // ── ⑧ 부분 로드 ───────────────────────────────────────
  {
    const A = await load(base());
    ok("첫 로드 창이 지난 주기까지 덮는다", A.ev("RECENT_DAYS") >= 62, String(A.ev("RECENT_DAYS")));
    const f = (tab, off = 0) => A.ev(`(tab='${tab}', scope='current', periodOffset=${off}, needsFullRows())`);
    ok("홈·예산은 최근분으로 그린다", !f("home") && !f("budget") && !f("list"));
    ok("내역에서 지난 주기를 보다 홈으로 와도 막히지 않는다", !f("home", -1));
    ok("지난 주기·분석·계좌는 기다린다", f("list", -1) && f("budget", -1) && f("analysis") && f("acct"));
  }

  // ── 누적 선의 이름표 — 글자에 바탕색 테두리를 두르지 않으므로(강제 다크에서 하얗게 남는다) 선이 글자를 지나면 안 된다 ──
  {
    const A = await load(base()); let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const curve = (n, total) => { const w = Array.from({ length: n }, () => rnd() < .45 ? 0 : rnd() < .12 ? rnd() * 8 : rnd()), sum = w.reduce((x, y) => x + y, 0) || 1; let c = 0; return w.map(x => Math.round((c += x) / sum * total)); };
    const N = 3000, bad = { "선이 글자를 지난다": 0, "이름표끼리 겹친다": 0, "그림 밖으로 나간다": 0 }; let first = "";
    for (let t = 0; t < N; t++) {
      const len = 28 + Math.floor(rnd() * 4), plen = 28 + Math.floor(rnd() * 4), day = 1 + Math.floor(rnd() * len), W = [280, 350, 391][t % 3], total = 2e5 + rnd() * 3e6;
      const cur = { from: 1 - day, end: len - day, v: curve(day, total * (.15 + rnd() * 2)) }, prev = { from: 1 - day, end: plen - day, v: curve(Math.max(plen, day), total) };
      const h = A.ev(`($("main").clientWidth=${W + 40}, homeChart(${JSON.stringify(cur)}, ${JSON.stringify(prev)}, true, ""))`);
      const paths = [...h.matchAll(/<path d="(M[^"]*L[^"]*)"/g)].map(m => m[1].match(/-?[\d.]+ -?[\d.]+/g).map(p => p.split(" ").map(Number)));
      const box = (re, w) => { const m = h.match(re), x = +m[1], y = +m[2]; return m[3] === "end" ? [x - w, y - 10, x, y + 2] : [x, y - 10, x + w, y + 2]; };
      const pv = box(/<text x="([\d.]+)" y="([-\d.]+)" text-anchor="(end)">지난달/, 102), me = box(/class="ch-me" x="([\d.]+)" y="([-\d.]+)" text-anchor="(\w+)"/, 80);
      const cross = b => paths.some(p => p.some((q, i) => { if (!i) return false; const o = p[i - 1]; for (let k = 0; k <= 12; k++) { const x = o[0] + (q[0] - o[0]) * k / 12, y = o[1] + (q[1] - o[1]) * k / 12; if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) return true; } return false; }));
      const no = k => { bad[k]++; if (!first) first = `${k}: 폭 ${W}, ${day}/${len}일째, ${JSON.stringify({ me, pv })}`; };
      if (cross(pv) || cross(me)) no("선이 글자를 지난다");
      if (pv[0] < me[2] && me[0] < pv[2] && pv[1] < me[3] && me[1] < pv[3]) no("이름표끼리 겹친다");
      if ([pv, me].some(b => b[0] < 0 || b[2] > W || b[1] < 0 || b[3] > 144)) no("그림 밖으로 나간다");
    }
    for (const k of Object.keys(bad)) ok(`누적 선 ${N}가지에서 — ${k}: 없음`, bad[k] === 0, `${bad[k]}건. ${first}`);
  }

  console.log(fails ? `\n${fails}건 FAIL` : "\nALL PASS");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
