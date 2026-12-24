// 입력 시트 습관 기본값 + iOS 확대 방지 단위테스트 — 브라우저·실 DB 없이 ~1초.
//
//   node C:\Users\1226c\Projects\Our_Budget\scripts\test_input_habit.js [다른파일.html]
//
// 무엇을 지키나 (전부 '조용히' 틀리는 종류):
//   ① 버튼이 자주 쓰는 순으로 정렬되는가 — 동률은 설정 순서 유지, 구분(지출/입금)별로 따로 센다
//   ② 새 시트는 카테고리·결제수단을 미리 고르지 않는가 (틀린 값이 조용히 저장되는 길)
//   ③ 계좌 자동 선택이 '그 카테고리의 단골 계좌'인가, 사용자가 직접 고른 계좌를 덮지 않는가
//   ④ 설정에서 지운 계좌를 자동 선택으로 되살리지 않는가 (지운 계좌에 조용히 쌓이면 잔액이 틀어진다)
//   ⑤ '누가'를 바꾸면 그 사람에게 없는 값이 남지 않는가
//   ⑥ 버튼에 없는 값을 골라도 화면에 보이는가
//   ⑦ 자주 쓰는 내역 — 금액은 늘 같았을 때만 채운다
//   ⑧ 입력칸 글자가 16px 이상인가 — 미만이면 iOS가 포커스 때 화면을 확대하고 안 돌린다
// ⚠️ 실 DB를 건드리지 않는다.
const fs = require("fs");
const path = require("path");
const { selectEl, SELECT_IDS } = require("./lib_mock.js");

const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const html = fs.readFileSync(SRC, "utf8");
const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [, ""])[1];

let fails = 0;
const ok = (name, cond, note) => {
  if (!cond) fails++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && note ? "  — " + note : ""}`);
};

function boot() {
  const els = new Map();
  const el = () => ({ style: {}, classList: { add(){}, remove(){}, contains: () => false },
                      addEventListener(){}, setAttribute(){}, focus(){}, innerHTML: "", textContent: "", value: "" });
  for (const id of SELECT_IDS) els.set(id, selectEl());
  const focusLog = [];
  const doc = {
    getElementById: id => {
      if (!els.has(id)) { const e = el(); e.focus = () => focusLog.push(id); els.set(id, e); }
      return els.get(id);
    },
    createElement: () => el(), head: { appendChild(){} }, body: el(), documentElement: el(),
    querySelector: () => null, querySelectorAll: () => [], addEventListener(){},
  };
  const env = {
    document: doc, window: { addEventListener(){}, matchMedia: () => ({ addEventListener(){} }), scrollTo(){}, scrollY: 0 },
    localStorage: { getItem: () => null, setItem(){}, removeItem(){} },
    supabase: { createClient: () => ({}) }, setTimeout, clearTimeout, console, Intl, Date, Math, JSON,
    navigator: {}, fetch: async () => ({}), IntersectionObserver: function(){ this.observe = () => {}; this.disconnect = () => {}; },
    getComputedStyle: () => ({ getPropertyValue: () => "" }), confirm: () => true, alert(){}, innerHeight: 800, __T: {},
    Option: function(t, v){ this.text = t; this.value = v; },
  };
  const keys = Object.keys(env);
  const ev = new Function(...keys, code + "\n;return (expr)=>eval(expr);")(...keys.map(k => env[k]));
  return { ev, env, $: id => doc.getElementById(id), focusLog };
}

// 최근이 앞(날짜 내림차순) — ROWS와 같은 순서
const R = (date, category, account, method = "", member = "정우") => ({ id: date + category + account, date, member, type: "지출", category, account, method, amount: 1000, memo: "" });
function seed(A) {
  A.env.__T.rows = [
    R("2026-10-05", "카페", "현대카드", "신용"),
    R("2026-10-04", "식비", "국민은행", "체크"),
    R("2026-10-03", "카페", "현대카드", "신용"),
    R("2026-10-02", "카페", "국민은행", "체크"),
    R("2026-10-01", "교통", "신한", "체크"),
    R("2026-09-30", "식비", "국민은행", "체크"),
    R("2026-09-29", "식비", "국민은행", "체크"),
    R("2026-09-28", "카페", "현대카드", "신용", "지현"),   // 남의 행은 습관에 섞이지 않는다
    { ...R("2026-09-27", "계좌간 이동", "신한"), category: "계좌간 이동" },   // 이동도 제외
    { ...R("2026-09-26", "월급", "국민은행", "이체"), type: "입금" },
    { ...R("2026-08-26", "월급", "국민은행", "이체"), type: "입금" },
  ];
  A.ev(`MEMBERS=["정우","지현"]; ROWS=stampRows(__T.rows); LIMITS={정우:{},지현:{}};
        MASTER={정우:{categories:["식비","교통","카페","의료","월급"],methods:["신용","체크","이체"],accounts:["신한","국민은행","현대카드"]},
                지현:{categories:["식비"],methods:[],accounts:["우리"]}};
        memberVal="정우"; editId=null;`);
}
const opts = (A, id) => A.$(id).options.map(o => o.value);

const pick = (A, id, v) => A.ev(`pickChip("${id}",${opts(A, id).indexOf(v)})`);
const picked = (A, id) => A.$(id).selectedIndex < 0 ? null : A.$(id).value;      // null = 아직 안 고름
const chips = (A, id) => [...A.$(id + "Chips").innerHTML.matchAll(/<button[^>]*class="(opt[^"]*)"[^>]*>([\s\S]*?)<\/button>/g)]
  .map(m => ({ on: /\bon\b/.test(m[1]), text: m[2].replace(/<[^>]*>/g, "").trim() }));

// ── ① 자주 쓰는 순 정렬 ───────────────────────────────────
{
  const A = boot(); seed(A);
  A.ev("typeVal='지출'; refreshCatList()");
  ok("카테고리가 사용 횟수순 (식비·카페 3회 동률은 설정 순서대로)",
     JSON.stringify(opts(A, "fCategory")) === JSON.stringify(["식비", "카페", "교통", "의료", "월급"]),
     opts(A, "fCategory").join(","));
  ok("계좌가 사용 횟수순",
     JSON.stringify(opts(A, "fAccount")) === JSON.stringify(["국민은행", "현대카드", "신한"]), opts(A, "fAccount").join(","));
  ok("결제수단도 사용 횟수순 + '없음'이 맨 뒤",
     JSON.stringify(opts(A, "fMethod")) === JSON.stringify(["체크", "신용", "이체", ""]), opts(A, "fMethod").join(","));
  A.ev("openSheet(); setType('입금')");
  ok("입금으로 바꾸면 입금에 자주 쓴 것이 앞으로",
     opts(A, "fCategory")[0] === "월급" && opts(A, "fMethod")[0] === "이체", opts(A, "fCategory").join(","));
}

// ── ② 새 시트는 미리 고르지 않는다 ─────────────────────────
{
  const A = boot(); seed(A);
  A.ev("openSheet()");
  ok("새 시트의 카테고리는 '아직 안 고름'", picked(A, "fCategory") === null, String(picked(A, "fCategory")));
  ok("새 시트의 결제수단도 '아직 안 고름'", picked(A, "fMethod") === null, String(picked(A, "fMethod")));
  ok("눌린 버튼이 하나도 없다", !chips(A, "fCategory").some(c => c.on) && !chips(A, "fMethod").some(c => c.on));
  ok("시트를 열면 금액 칸에 포커스", A.focusLog.includes("fAmount"), A.focusLog.join(","));
  pick(A, "fMethod", "");
  ok("결제수단 '없음'은 고른 것이다", picked(A, "fMethod") === "" && chips(A, "fMethod").find(c => c.text === "없음").on);
  A.ev("closeSheet(); openSheet()");
  ok("다시 열면 지난번 선택이 남아 있지 않다", picked(A, "fMethod") === null);

  const B = boot(); seed(B);
  B.ev("memberNew='지현'; openSheet()");
  ok("결제수단을 하나도 등록 안 한 사람은 '없음'이 골라져 있다", picked(B, "fMethod") === "", String(picked(B, "fMethod")));
}

// ── ③ 카테고리별 단골 계좌 ────────────────────────────────
{
  const A = boot(); seed(A);
  A.ev("openSheet()");
  ok("카테고리를 고르기 전엔 가장 자주 쓴 계좌", picked(A, "fAccount") === "국민은행", picked(A, "fAccount"));
  ok("자동 선택 표시가 켜진다", A.ev("acctAuto") === true && A.$("fAccountHint").style.display === "");

  pick(A, "fCategory", "카페");
  ok("카페를 고르면 카페의 단골(현대카드)로 따라간다", picked(A, "fAccount") === "현대카드", picked(A, "fAccount"));

  pick(A, "fAccount", "신한");
  ok("계좌를 직접 고르면 표시가 꺼진다", A.ev("acctAuto") === false && A.$("fAccountHint").style.display === "none");
  pick(A, "fCategory", "식비");
  ok("직접 고른 계좌는 카테고리를 바꿔도 덮지 않는다", picked(A, "fAccount") === "신한", picked(A, "fAccount"));
  A.ev("setType('입금')");
  ok("구분을 바꿔도 고른 카테고리·계좌가 남는다", picked(A, "fCategory") === "식비" && picked(A, "fAccount") === "신한");

  const B = boot(); seed(B);
  B.ev("openSheet()");
  pick(B, "fCategory", "의료");
  ok("쓴 적 없는 카테고리는 그 멤버의 최다 계좌로", picked(B, "fAccount") === "국민은행", picked(B, "fAccount"));
  B.ev(`openPicker("fCategory","카테고리"); pickOptIdx(${opts(B, "fCategory").indexOf("카페")})`);
  ok("피커로 골라도 똑같이 따라간다", picked(B, "fAccount") === "현대카드", picked(B, "fAccount"));
}

// ── ④ 지운 계좌는 되살리지 않는다 ──────────────────────────
{
  const A = boot(); seed(A);
  A.ev(`MASTER["정우"].accounts=["신한","현대카드"]`);   // 국민은행을 설정에서 지웠다
  A.ev("openSheet()");
  ok("설정에서 지운 계좌는 자동 선택하지 않는다", picked(A, "fAccount") === null && A.ev("acctAuto") === false,
     String(picked(A, "fAccount")));
}

// ── ⑤ '누가'를 바꾸면 ─────────────────────────────────────
{
  const A = boot(); seed(A);
  A.ev("openSheet()");
  pick(A, "fCategory", "카페"); pick(A, "fMethod", "신용"); pick(A, "fAccount", "신한");
  A.ev("setMember('지현')");
  ok("그 사람에게 없는 카테고리는 안 고른 상태로", picked(A, "fCategory") === null, String(picked(A, "fCategory")));
  ok("그 사람에게 없는 계좌도 남지 않는다", picked(A, "fAccount") !== "신한", String(picked(A, "fAccount")));
  ok("그 사람에게 없는 결제수단도 남지 않는다", picked(A, "fMethod") !== "신용", String(picked(A, "fMethod")));
  A.ev("setMember('정우')"); pick(A, "fCategory", "식비"); A.ev("setMember('지현')");
  ok("둘 다 가진 카테고리는 유지된다", picked(A, "fCategory") === "식비", String(picked(A, "fCategory")));
}

// ── ⑥ 카테고리는 9개까지 다 보이고(세 줄), 10개부터 앞 6개 + 피커 ──
{
  const A = boot(); seed(A);
  A.ev(`MASTER["정우"].categories=["식비","교통","카페","의료","월급","문화","여행","회비","<b>선물</b>"]`);
  A.ev("openSheet()");
  let c = chips(A, "fCategory");
  ok("9개까지는 '다른' 없이 다 보인다", c.length === 9 && !c.some(x => /다른/.test(x.text)), c.map(x => x.text).join(","));
  A.ev(`MASTER["정우"].categories.push("이자"); openSheet()`);
  c = chips(A, "fCategory");
  ok("10개부터는 앞 6개 + '다른 카테고리'", c.length === 7 && c[6].text === "다른 카테고리" && !c[6].on, c.map(x => x.text).join(","));
  A.ev('pickChip("fCategory",8)');
  c = chips(A, "fCategory");
  ok("버튼에 없는 것을 고르면 그 자리에 이름이 눌린 채로 보인다", c[6].on && /선물/.test(c[6].text), JSON.stringify(c[6]));
  ok("이름은 esc 된다", !/<b>/.test(A.$("fCategoryChips").innerHTML));
  ok("6개 이하면 '다른'이 없다", !chips(A, "fMethod").some(x => /다른/.test(x.text)));
}

// ── ⑦ 자주 쓰는 내역 ──────────────────────────────────────
{
  const A = boot(); seed(A);
  const F = (date, memo, amount, category = "식비", method = "체크", more = {}) =>
    ({ ...R(date, category, "국민은행", method), id: date + memo, memo, amount, ...more });
  A.env.__T.rows = [
    F("2026-10-20", "점심", 9000), F("2026-10-19", "점심", 11000), F("2026-10-18", "점심", 9000),
    F("2026-10-17", "구독", 14900, "문화", "신용"), F("2026-09-17", "구독", 14900, "문화", "신용"),
    F("2026-10-16", "한 번", 5000),
    F("2026-10-15", "잔액 조정", 100), F("2026-10-14", "잔액 조정", 100),
    F("2026-10-13", "환급", 3000, "식비", "체크", { type: "입금" }), F("2026-10-12", "환급", 3000, "식비", "체크", { type: "입금" }),
    F("2026-10-11", "지운 카드", 1000, "식비", "옛카드"), F("2026-10-10", "지운 카드", 1000, "식비", "옛카드"),
    F("2026-10-09", "", 1000), F("2026-10-08", "", 1000),
  ];
  A.ev(`ROWS=stampRows(__T.rows); MASTER["정우"].categories.push("문화")`);
  const list = JSON.parse(A.ev("JSON.stringify(oftenRows('정우'))"));
  ok("2번 이상 같은 지출만, 많이 쓴 순으로", list.map(o => o.memo).join(",") === "점심,구독",
     list.map(o => o.memo).join(",") + " — 한 번·입금·조정·빈 메모·지운 결제수단은 빠져야 한다");
  ok("금액은 늘 같았을 때만 기억한다", list[0].amount === null && list[1].amount === 14900, JSON.stringify(list));

  // 메모가 같은 것끼리는 무엇이 다른지 글자로 보여야 한다 — 똑같은 버튼 둘이면 카드가 틀린 채 저장된다
  const B = boot(); seed(B);
  B.env.__T.rows = [["식비","체크"],["식비","신용"],["카페","신용"]].flatMap(([c, m], i) =>
    [1, 2].map(d => F("2026-10-1" + (i * 2 + d), "편의점", 1000 * d, c, m))).concat([F("2026-10-02", "점심", 1), F("2026-10-01", "점심", 2)]);
  B.ev("ROWS=stampRows(__T.rows); openSheet()");
  const labels = [...B.$("oftenChips").innerHTML.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(m => m[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
  ok("메모가 같은 버튼끼리 구별된다", labels.length === 4 && new Set(labels).size === 4, labels.join(" | "));
  ok("메모가 하나뿐이면 메모만", labels.includes("점심"), labels.join(" | "));

  A.ev("openSheet(); fillOften(1)");
  ok("누르면 메모·카테고리·결제수단·금액이 채워진다",
     A.$("fMemo").value === "구독" && picked(A, "fCategory") === "문화" && picked(A, "fMethod") === "신용" && A.$("fAmount").value === "14,900");
  A.ev("closeSheet(); openSheet()"); A.$("fAmount").value = "7,000";
  A.ev("fillOften(1)");
  ok("이미 적은 금액은 덮지 않는다", A.$("fAmount").value === "7,000", A.$("fAmount").value);
  A.ev("closeSheet(); openSheet(); fillOften(0)");
  ok("금액이 들쭉날쭉했으면 비워 둔다", A.$("fAmount").value === "", A.$("fAmount").value);
}

// ── 수정 시트는 저장된 계좌 그대로 ─────────────────────────
{
  const A = boot(); seed(A);
  const id = A.env.__T.rows[0].id;   // 카페·현대카드
  A.ev(`editEntry('${id}')`);
  ok("수정 시트는 저장된 계좌 그대로, 자동 표시 없음",
     A.$("fAccount").value === "현대카드" && A.ev("acctAuto") === false);
  ok("수정 시트는 저장된 카테고리·결제수단이 눌려 있다", picked(A, "fCategory") === "카페" && picked(A, "fMethod") === "신용");
  pick(A, "fCategory", "식비");
  ok("수정 중 카테고리를 바꿔도 계좌를 덮지 않는다", A.$("fAccount").value === "현대카드", A.$("fAccount").value);
}

// ── ⑧ iOS 확대 방지: 입력칸 16px 이상 ──────────────────────
{
  const sizeOf = sel => {
    // 여러 칸을 한 규칙에 묶어 적어도 찾는다. 글자 크기를 정한 규칙이 여럿이면 가장 작은 것으로 본다
    const px = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].split(",").some(x => x.trim() === sel))
      .map(m => m[2].match(/font-size:([\d.]+)(rem|px)/)).filter(Boolean).map(f => f[2] === "rem" ? +f[1] * 16 : +f[1]);
    return px.length ? Math.min(...px) : null;
  };
  for (const sel of [".inp", ".search-inp", ".l-edit input", ".m-add input", ".auth-pw", ".amtw input"]) {
    const px = sizeOf(sel);
    ok(`${sel} 글자 ≥ 16px (${px}px)`, px != null && px >= 16, "iOS가 포커스 때 화면을 확대한다");
  }
  ok("매핑 셀렉트는 iOS에서 16px", /@supports\s*\(-webkit-touch-callout:none\)\s*\{[^}]*\.tym-sel[^}]*font-size:16px/.test(css));
  ok(".date-native 는 16px 유지", /\.date-native\{[\s\S]*?font-size:16px/.test(css));
}

console.log(fails ? `\n${fails}건 FAIL` : "\nALL PASS");
process.exit(fails ? 1 : 0);
