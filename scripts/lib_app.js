// 앱 스크립트를 브라우저 없이 돌리는 도우미 — 메모리에만 있는 가짜 supabase + 가짜 DOM.
// test_optimistic.js·test_ledger.js 가 함께 쓴다.
//   const A = boot(appCode(SRC), db, call => 지연ms);  A.ev("loadAll()");  A.$("fAmount").value
// ⚠️ 실 DB·구글 시트 백업을 건드리지 않는다(fetch 도 가짜다. 보내려던 것은 A.env.sent 에 남는다).
const fs = require("fs");
const { selectEl, SELECT_IDS } = require("./lib_mock.js");

const appCode = src => [...fs.readFileSync(src, "utf8").matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];

// ── 가짜 supabase ─────────────────────────────────────────
// thenable 빌더. 지연은 delay(call)로 호출마다 정할 수 있다 — 직렬/병렬·응답 역전을 시간으로 가른다
const COLS = ["id","date","amount","type","category","member","method","account","memo","created_at"];
const norm = r => Object.fromEntries(COLS.map(k => [k, r[k] === undefined ? (k === "memo" || k === "method" ? "" : null) : r[k]]));
const dbOrder = (a,b) => a.date<b.date ? 1 : a.date>b.date ? -1 : (a.id<b.id ? -1 : a.id>b.id ? 1 : 0);
let _uid = 0;
const uuid = () => { _uid++; const h = (Math.random().toString(16).slice(2) + "0".repeat(12)).slice(0,12);
                     return `${String(_uid).padStart(8,"0")}-0000-4000-8000-${h}`; };

function fakeSb(db, delay) {
  const calls = [];
  const from = table => {
    const st = { table, op: "select", filters: [], range: null, payload: null, single: false, count: false, gte: false };
    const b = {
      select(_c, o) { if (st.op === "select" && o && o.count) st.count = true; return b; },
      order() { return b; },
      gte(c, v) { st.gte = true; st.filters.push(r => r[c] >= v); return b; },
      eq(c, v) { st.filters.push(r => r[c] === v); return b; },
      in(c, a) { st.filters.push(r => a.includes(r[c])); return b; },
      range(a, z) { st.range = [a, z]; return b; },
      limit() { return b; },
      single() { st.single = true; return b; },
      insert(p) { st.op = "insert"; st.payload = p; return b; },
      update(p) { st.op = "update"; st.payload = p; return b; },
      upsert(p, o) { st.op = "upsert"; st.payload = p;
                     st.conflict = String((o && o.onConflict) || "").split(",").filter(Boolean); st.skip = !!(o && o.ignoreDuplicates); return b; },
      delete() { st.op = "delete"; return b; },
      then(res, rej) {
        const call = { table, op: st.op, gte: st.gte, payload: st.payload && clone(st.payload) };
        calls.push(call);
        // ⚠️ 결과는 **요청 시점**에 만든다. 도착 시점에 만들면 늦게 온 응답도 최신 DB를 읽어서
        //    응답 역전(아래 5번)이 재현되지 않는다 — 실제로 그래서 가드를 빼도 통과했었다.
        const out = exec(st);
        return new Promise(r => setTimeout(r, delay(call))).then(() => out).then(res, rej);
      },
    };
    return b;
  };
  const clone = x => JSON.parse(JSON.stringify(x));
  // 거래만 열을 맞춘다 — 다른 표에 거래 열을 붙이면 없는 열이 생긴다
  const shape = (t, r) => t === "transactions" ? norm(r) : r;
  const noRow = { data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" } };
  function exec(st) {
    // db.__error = {표: 오류} 로 표 하나만 실패시킨다 (표 없음 = PGRST205)
    if (db.__error && db.__error[st.table]) return { data: null, error: db.__error[st.table], count: null };
    const rows = db[st.table] || (db[st.table] = []);
    const hit = r => st.filters.every(f => f(r));
    if (st.op === "select") {
      let out = rows.filter(hit);
      if (st.table === "transactions") out = out.slice().sort(dbOrder);
      const total = out.length;
      if (st.range) out = out.slice(st.range[0], st.range[1] + 1);
      return { data: clone(out), error: null, count: st.count ? total : null };
    }
    if (st.op !== "select" && db.__fail) return { data: null, error: { message: "연결 실패" } };
    if (st.op === "insert") {
      const made = [].concat(st.payload).map(p => shape(st.table, { ...p, id: uuid(), created_at: "2026-10-05T00:00:00+00:00" }));
      if (st.table === "fixed_expenses" && made.some(p => rows.some(r => r.member === p.member && r.name === p.name)))
        return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
      rows.push(...made);
      const d = clone(made);
      return { data: st.single ? d[0] : d, error: null };
    }
    if (st.op === "update") {
      const m = rows.filter(hit); m.forEach(r => Object.assign(r, st.payload));
      const d = clone(m.map(r => shape(st.table, r)));
      if (st.single && !d.length) return noRow;
      return { data: st.single ? d[0] : d, error: null };
    }
    if (st.op === "delete") { db[st.table] = rows.filter(r => !hit(r)); return { data: null, error: null }; }
    if (st.op === "upsert") {
      // ⚠️ 실제로 DB에 써야 한다. 예전엔 결과만 성공으로 돌려서, 동기화가 저장값을 되돌리는 회귀를 못 잡았다
      // onConflict 를 안 주면 PostgREST 처럼 기본키(id)로 본다. 보낸 열만 바뀐다
      const keys = st.conflict.length ? st.conflict : ["id"];
      // ignoreDuplicates 면 이미 있는 행은 건드리지 않고 돌려주지도 않는다(ON CONFLICT DO NOTHING RETURNING)
      const done = [].concat(st.payload).filter(p => !(st.skip && rows.some(r => keys.every(k => r[k] === p[k])))).map(p => {
        let cur = rows.find(r => keys.every(k => r[k] === p[k]));
        if (cur) Object.assign(cur, p);
        else rows.push(cur = st.table === "transactions" ? norm({ created_at: "2026-10-05T00:00:00+00:00", ...p }) : { ...p });
        return cur;
      });
      return { data: clone(done), error: null };
    }
    return { data: null, error: null };
  }
  return { sb: { from, auth: { onAuthStateChange(){}, getSession: async () => ({ data: { session: {} } }) } }, calls };
}

// ── stub 환경 (test_boot_cache.js 와 같은 방식) ─────────────
function makeEnv() {
  const store = new Map(), els = new Map(), sent = [];
  const el = () => ({ style: {}, classList: { add(){}, remove(){}, toggle(){}, contains: () => false },
                      addEventListener(){}, appendChild(){}, setAttribute(){}, focus(){}, select(){},
                      innerHTML: "", textContent: "", value: "", scrollTop: 0, options: [], selectedIndex: 0 });
  let mainSets = 0;
  const main = el();
  let mainHtml = "";
  Object.defineProperty(main, "innerHTML", { get: () => mainHtml, set: v => { mainHtml = v; mainSets++; } });
  els.set("main", main);
  SELECT_IDS.forEach(id => els.set(id, selectEl()));
  const doc = {
    createElement: () => el(), head: { appendChild(){} }, body: el(), documentElement: el(),
    getElementById: id => { if (!els.has(id)) els.set(id, el()); return els.get(id); },
    querySelector: () => null, querySelectorAll: () => [], addEventListener(){}, removeEventListener(){},
    activeElement: null,
  };
  const win = {
    addEventListener(){}, removeEventListener(){}, matchMedia: () => ({ matches: false, addEventListener(){} }),
    requestIdleCallback: null, scrollTo(){}, scrollY: 0, location: { reload(){}, href: "" },
    IntersectionObserver: function(){ this.observe = () => {}; this.disconnect = () => {}; },
  };
  return {
    document: doc, window: win, els, mainSets: () => mainSets,
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k,v) => store.set(k, String(v)),
                    removeItem: k => store.delete(k) },
    supabase: { createClient: () => ({}) },
    setTimeout, clearTimeout, console, Intl, Date, Math, JSON,
    navigator: { userAgent: "node" }, sent, fetch: async (_u, o) => { sent.push(JSON.parse(o.body)); return {}; },   // 구글 시트 백업은 보내지 않고 적어만 둔다
    IntersectionObserver: win.IntersectionObserver,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    confirm: () => true, alert(){}, innerHeight: 800,
    // 뒤로가기 기록 — n 은 쌓은 횟수, backs 는 되돌아간 횟수(popstate 는 부르는 쪽이 onNavBack 으로 흉내 낸다)
    history: { state: null, n: 0, backs: 0, went: 0, pushState(x){ this.state = x; this.n++; }, replaceState(x){ this.state = x; }, back(){ this.backs++; }, go(k){ this.went = k; } },
    __T: {}, Option: function(t, v){ this.text = t; this.value = v; },
  };
}
function boot(code, db, delay) {
  const env = makeEnv();
  const { sb, calls } = fakeSb(db, delay);
  const keys = Object.keys(env).filter(k => k !== "els" && k !== "mainSets" && k !== "sent");
  const ev = new Function(...keys, code + "\n;return (expr)=>eval(expr);")(...keys.map(k => env[k]));
  env.__T.sb = sb;
  ev("sb = __T.sb");
  const $ = id => env.document.getElementById(id);
  return { ev, env, calls, $ };
}
function seed() {
  const t = new Date(), d = n => { const x = new Date(t); x.setDate(x.getDate() - n);
    return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`; };
  const tx = [];
  for (let i = 0; i < 40; i++)
    tx.push(norm({ id: uuid(), date: d(i % 20), amount: 1000 * (i + 1), type: i % 7 ? "지출" : "입금",
                   category: ["식비","교통","생활비"][i % 3], member: i % 2 ? "정우" : "지현",
                   method: "", account: i % 2 ? "국민" : "신한", memo: "m" + i, created_at: "2026-09-01T00:00:00+00:00" }));
  return {
    members: [{ name: "정우" }, { name: "지현" }],
    transactions: tx, category_limits: [{ member: "정우", category: "식비", monthly_limit: 300000 }],
    master_data: [{ member: "정우", type: "account", value: "국민" }],
    app_settings: [{ key: "billing_start_정우", value: "25" }, { key: "billing_start_지현", value: "21" }],
    tax_map: [], today: d(0),
  };
}

module.exports = { appCode, boot, seed, norm, uuid, COLS, dbOrder };
