{
const S = SAMPLE, $ = s => document.querySelector(s), app = $("#app"), nowEl = $("#now");
const DAY = 864e5, TRF = "계좌간 이동", ADJ = "잔액 맞추기";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const nf = new Intl.NumberFormat("ko-KR"), won = n => nf.format(Math.round(n)) + "원";
const man = n => Math.abs(n) >= 10000 ? nf.format(Math.round(n / 1000) / 10) + "만원" : won(n);
const D = s => new Date(s + "T12:00:00");
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const md = d => `${d.getMonth() + 1}/${d.getDate()}`, kday = d => `${d.getMonth() + 1}월 ${d.getDate()}일 (${"일월화수목금토"[d.getDay()]})`;
const num = s => Number(String(s).replace(/\D/g, "")) || 0, icon = c => S.icons[c] || (c === ADJ ? "⚖️" : "📌");
const I = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const L = I('<path d="m15 18-6-6 6-6"/>'), R = I('<path d="m9 18 6-6-6-6"/>');
const NAV = [["home", "홈", I('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>')],
  ["list", "내역", I('<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 8h6M8 12h8M8 16h5"/>')],
  ["budget", "예산", I('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>')],
  ["analysis", "분석", I('<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>')],
  ["acct", "계좌", I('<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>')]];

let db = { rows: S.rows, limits: structuredClone(S.limits), fixed: structuredClone(S.fixed) }, back = null, uid = 0, tt;
const st = { tab: "home", mem: "정우", off: 0, q: "", cat: "", open: "", by: "category", an: "spend", rp: true };
let sh = null, nowTab = "list";

/* ── 계산 ── */
const per = (m, off = 0) => { const t = D(S.TODAY), sd = S.start[m], mo = t.getMonth() - (t.getDate() < sd ? 1 : 0);
  const a = new Date(t.getFullYear(), mo + off, sd, 12), b = new Date(t.getFullYear(), mo + off + 1, sd - 1, 12);
  return { a, b, len: Math.round((b - a) / DAY) + 1, now: Math.round((t - a) / DAY) + 1, label: `${md(a)} ~ ${md(b)}` }; };
const inP = (r, p) => { const d = D(r.date); return d >= p.a && d <= p.b; };
const real = r => r.category !== TRF && r.category !== ADJ;
const spend = (m, off) => { const p = per(m, off); return db.rows.filter(r => r.member === m && r.type === "지출" && real(r) && inP(r, p)); };
const dayOf = (r, m, off) => Math.round((D(r.date) - per(m, off).a) / DAY) + 1;
const upto = (m, off) => spend(m, off).filter(r => dayOf(r, m, off) <= per(m).now);
const sum = a => a.reduce((s, r) => s + r.amount, 0);
const by = (a, k) => a.reduce((o, r) => (o[r[k] || "미지정"] = (o[r[k] || "미지정"] || 0) + r.amount, o), {});
const ms = () => st.mem === "전체" ? S.members : [st.mem];
const flat = (f, off) => ms().flatMap(m => f(m, off));
const fixedOf = m => { const cur = spend(m, 0), p = per(m); return db.fixed[m].map(([name, cat, amt, day, method]) => {
  const hit = cur.find(r => r.memo === name && r.category === cat); return { m, name, cat, amt, day, method, hit, left: day - p.now }; }); };
const suggest = m => { const o = {}; [-1, -2].forEach(k => Object.entries(by(spend(m, k), "category")).forEach(([c, a]) => o[c] = (o[c] || 0) + a / 2));
  return Object.entries(o).filter(([c]) => !db.limits[m][c]).map(([c, a]) => [c, Math.ceil(a / 1e4) * 1e4]).sort((a, b) => b[1] - a[1]); };
const judge = (used, lim, m) => { const p = per(m), pace = p.now / p.len, end = used / pace;
  if (used >= lim) return ["over", `${won(used - lim)} 넘었어요`]; if (used >= lim * .8) return ["warn", `${won(lim - used)} 남았어요`];
  if (pace > .25 && end > lim) return ["warn", `지금 속도면 ${man(end - lim)}쯤 넘어요`]; return ["ok", `${won(lim - used)} 남았어요`]; };
const money = m => { const l = db.limits[m], c = by(spend(m, 0), "category"), lim = Object.values(l).reduce((a, b) => a + b, 0), used = Object.keys(l).reduce((s, k) => s + (c[k] || 0), 0);
  const wait = fixedOf(m).filter(f => !f.hit && l[f.cat]).reduce((s, f) => s + f.amt, 0), p = per(m), days = p.len - p.now + 1, rest = lim - used - wait;
  return { lim, used, wait, rest, days, daily: Math.max(0, Math.floor(rest / days / 100) * 100) }; };

/* ── 공통 조각 ── */
const members = () => `<div class="members">${["전체", ...S.members].map(m => `<button class="who${st.mem === m ? " on" : ""}" aria-pressed="${st.mem === m}" data-a="mem" data-v="${m}">${m}</button>`).join("")}</div>`;
const sg = (items, cur, a) => `<div class="sg">${items.map(([v, l]) => `<button aria-pressed="${v === cur}" data-a="${a}" data-v="${v}">${l}</button>`).join("")}</div>`;
// 이동 두 줄(출금·입금)을 한 줄로
const merged = rows => { const out = [], used = new Set(); rows.forEach(r => { if (used.has(r.id)) return;
  if (r.category !== TRF) return out.push(r); const mate = rows.find(x => x !== r && !used.has(x.id) && x.category === TRF && x.member === r.member && x.date === r.date && x.amount === r.amount && x.type !== r.type);
  if (mate) used.add(mate.id); const o = r.type === "지출" ? r : mate || r, i = r.type === "지출" ? mate : r; out.push({ ...o, trf: 1, from: o.account, to: i ? i.account : "?", ids: [r.id, mate && mate.id] }); }); return out; };
const line = r => { const inc = r.type === "입금";
  const [t, s, a, c] = r.trf ? [`${r.from} → ${r.to}`, "계좌간 이동", won(r.amount), ""] : [r.memo || r.category, [r.category, r.method].filter(Boolean).join(", "), (inc ? "+" : "-") + won(r.amount), real(r) ? (inc ? "g" : "r") : ""];
  return `<button class="row" data-a="edit" data-v="${r.id}"><span class="ic" aria-hidden="true">${icon(r.category)}</span><span class="t"><b>${esc(t)}</b><span>${esc(s)}${st.mem === "전체" ? `, ${r.member}` : ""}</span></span><span class="a ${c}">${a}</span></button>`; };

/* ── 홈 ── */
function chart() {
  const W = Math.max(260, app.clientWidth - 40), H = 168, T = 26, B = 24, n = Math.max(...ms().map(m => Math.max(per(m).len, per(m, -1).len)));
  const cum = off => { const d = Array(n + 1).fill(0); ms().forEach(m => spend(m, off).forEach(r => d[dayOf(r, m, off)] += r.amount)); for (let i = 1; i <= n; i++) d[i] += d[i - 1]; return d; };
  const now = Math.min(...ms().map(m => per(m).now)), a = cum(0).slice(0, now + 1), b = cum(-1), top = Math.max(...a, ...b) * 1.05;
  const x = i => i / n * (W - 4) + 2, y = v => H - B - v / top * (H - B - T), path = d => d.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  st.ch = { a, b, x, n, now };
  const up = a[now] > b[now];
  return `<svg class="ch" id="ch" viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="주기 누적 지출. ${now}일째 이번 ${man(a[now])}, 지난 주기 ${man(b[now])}">
    <path d="M0 ${H - B}H${W}" stroke="var(--line-2)"/><path d="${path(b)}" fill="none" stroke="var(--ink-3)" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"/>
    <path d="${path(a)}" fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${x(now)}" cy="${y(a[now])}" r="5" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/>
    <text class="me" x="${x(now) + (up ? -8 : 8)}" y="${y(a[now]) + (up ? -10 : 20)}" text-anchor="${up ? "end" : "start"}">이번 ${man(a[now])}</text>
    <text x="${W}" y="${y(b[n]) - 9}" text-anchor="end">지난 주기 ${man(b[n])}</text>
    <text x="0" y="${H - 6}">1일째</text><text x="${x(now)}" y="${H - 6}" text-anchor="middle">오늘</text><text x="${W}" y="${H - 6}" text-anchor="end">${n}일째</text>
    <path id="cur" stroke="var(--ink)" d=""/></svg><p class="sm" id="tip">같은 날 지난 주기에는 ${man(b[now])}을 썼어요</p>`;
}
const V = {};
V.home = () => {
  let h = members();
  const cur = sum(flat(upto, 0)), prev = sum(flat(upto, -1)), diff = cur - prev;
  if (st.mem !== "전체" && Object.keys(db.limits[st.mem]).length) {
    const x = money(st.mem), p = per(st.mem);
    h += `<div class="hero"><span class="lb">${p.b.getMonth() + 1}월 ${p.b.getDate()}일까지 더 쓸 수 있는 돈</span><strong class="${x.rest < 0 ? "r" : ""}">${nf.format(x.rest)}<small>원</small></strong>
      <p>하루 <b>${won(x.daily)}</b>씩, 오늘 포함 ${x.days}일</p><p class="sm">한도 ${man(x.lim)}에서 쓴 돈 ${man(x.used)}${x.wait ? `, 곧 나갈 고정 지출 ${man(x.wait)}` : ""}을 뺀 금액</p></div>`;
  } else {
    h += `<div class="hero"><span class="lb">이번 주기에 쓴 돈</span><strong>${nf.format(cur)}<small>원</small></strong><p>지난 주기 이맘때보다 <b>${man(Math.abs(diff))} ${diff > 0 ? "더" : "덜"}</b> 썼어요</p></div>`;
    if (st.mem !== "전체") h += `<div class="box"><p>한도를 정하면 하루에 얼마까지 써도 되는지 여기에 나와요.</p><button class="btn k" data-a="sug">지난 두 주기 평균으로 정하기</button></div>`;
  }
  h += chart();
  const todo = [];
  ms().forEach(m => {
    const c = by(spend(m, 0), "category"), nm = st.mem === "전체" ? m + " " : "";
    Object.entries(db.limits[m]).forEach(([k, l]) => { const [s, t] = judge(c[k] || 0, l, m); if (s !== "ok") todo.push([icon(k), nm + k, t, "cat", k, s === "over" ? "r" : "w"]); });
    fixedOf(m).filter(f => !f.hit && f.left <= 3).forEach(f => todo.push([icon(f.cat), `${nm}${f.name} ${won(f.amt)}`, f.left < 0 ? "나갈 날이 지났는데 기록이 없어요" : f.left ? `${f.left}일 뒤 나가요` : "오늘 나가요", "fix", m, ""]));
    const last = db.rows.find(r => r.member === m), gap = Math.round((D(S.TODAY) - D(last.date)) / DAY);
    if (gap >= 4) todo.push(["✏️", `${m} 마지막 기록이 ${gap}일 전이에요`, `${md(D(last.date))} 다음 날부터 이어서 적기`, "cont", m, ""]);
  });
  h += `<div class="sec">챙길 것<button data-a="fix" data-v="${ms()[0]}">고정 지출 보기</button></div>` + (todo.length ? todo.map(([i, t, s, a, v, c]) => `<button class="row" data-a="${a}" data-v="${v}"><span class="ic" aria-hidden="true">${i}</span><span class="t"><b>${esc(t)}</b><span class="${c}">${s}</span></span>${R}</button>`).join("") : `<p class="sm" style="padding:14px 0">지금은 챙길 게 없어요.</p>`);
  h += `<div class="sec">최근 내역<button data-a="tab" data-v="list">전체 보기</button></div>` + merged(db.rows.filter(r => ms().includes(r.member))).slice(0, 4).map(line).join("");
  return h;
};

/* ── 내역 ── */
const pnav = () => { const p = per(ms()[0], st.off); return `<div class="pn"><button data-a="off" data-v="-1" aria-label="이전 주기"${st.off <= -2 ? " disabled" : ""}>${L}</button><b>${st.off ? "" : "이번 주기 "}${st.mem === "전체" ? (st.off ? `${-st.off}주기 전, 각자 기준` : "각자 기준") : p.label}</b><button data-a="off" data-v="1" aria-label="다음 주기"${st.off ? "" : " disabled"}>${R}</button></div>`; };
const listBody = () => {
  const all = db.rows.filter(r => ms().includes(r.member) && inP(r, per(r.member, st.off)) && (!st.cat || r.category === st.cat));
  const q = st.q.trim(), rows = merged(all).filter(r => !q || [r.memo, r.category, r.account, r.method].some(v => v && v.includes(q)));
  const e = sum(rows.filter(r => r.type === "지출" && real(r))), i = sum(rows.filter(r => r.type === "입금" && real(r))), g = {};
  rows.forEach(r => (g[r.date] = g[r.date] || []).push(r));
  return `<div class="two"><div><span class="lb">지출</span><b class="r">${won(e)}</b></div><div><span class="lb">수입</span><b class="g">${won(i)}</b></div></div>` +
    (rows.length ? Object.keys(g).sort().reverse().map(d => { const x = sum(g[d].filter(r => r.type === "지출" && real(r))); return `<div class="day"><span>${kday(D(d))}</span><i>${x ? won(x) : ""}</i></div>${g[d].map(line).join("")}`; }).join("") : `<p class="sm" style="padding:40px 0;text-align:center">맞는 내역이 없어요.</p>`);
};
V.list = () => members() + pnav() + `<input class="find" id="find" aria-label="내역 검색" placeholder="메모, 카테고리, 결제수단 검색" value="${esc(st.q)}">` +
  (st.cat ? `<button class="chipx" data-a="uncat" aria-label="${st.cat} 거르기 해제">${st.cat}만 보는 중 ✕</button>` : "") + `<div id="res">${listBody()}</div>`;

/* ── 예산 (분류 + 한도) ── */
V.budget = () => {
  let h = members() + pnav();
  const one = st.mem !== "전체", m = st.mem, cur = flat(spend, st.off), c = by(cur, st.by), tot = sum(cur), lim = one && st.by === "category" ? db.limits[m] : {};
  h += `<div style="padding-top:12px">${sg([["category", "카테고리별"], ["method", "결제수단별"]], st.by, "by")}</div>`;
  if (one && st.by === "category" && Object.keys(lim).length) {
    const x = Object.values(lim).reduce((a, b) => a + b, 0), u = Object.keys(lim).reduce((s, k) => s + (c[k] || 0), 0), p = per(m);
    h += `<div class="hero" style="padding-top:18px"><span class="lb">한도를 정한 ${Object.keys(lim).length}개</span><strong style="font-size:28px">${nf.format(u)}<small>원 쓰고 ${man(Math.max(0, x - u))} 남음</small></strong>${track(u, x, m)}${st.off ? "" : `<p class="sm">세로선이 오늘(${p.now}일째)이에요. 막대가 선을 넘으면 평소보다 빨리 쓰는 중이에요.</p>`}</div>`;
  } else h += `<div class="hero" style="padding-top:18px"><span class="lb">쓴 돈</span><strong style="font-size:28px">${nf.format(tot)}<small>원</small></strong></div>`;
  const sgg = one && !st.off && st.by === "category" ? suggest(m) : [];
  if (sgg.length) h += `<div class="box"><p>${sgg.slice(0, 3).map(s => s[0]).join(", ")}${sgg.length > 3 ? ` 등 ${sgg.length}개` : ""}에 아직 한도가 없어요.</p><button class="btn k" data-a="sug">지난 두 주기 평균으로 정하기</button></div>`;
  h += `<div style="height:12px"></div>`;
  [...new Set([...Object.keys(lim), ...Object.keys(c)])].sort((a, b) => (lim[b] ? 1 : 0) - (lim[a] ? 1 : 0) || (lim[a] ? (c[b] || 0) / lim[b] - (c[a] || 0) / lim[a] : c[b] - c[a])).forEach(k => {
    const u = c[k] || 0, l = lim[k], j = l ? judge(u, l, m) : null, o = st.open === k;
    h += `<div class="cat"><button data-a="open" data-v="${esc(k)}" aria-expanded="${o}"><span class="h"><span class="ic" aria-hidden="true">${st.by === "category" ? icon(k) : "💳"}</span><b>${esc(k)}</b><span>${won(u)}${l ? ` <em>/ ${man(l)}</em>` : ""}</span></span>${l ? track(u, l, m) + `<span class="sm ${st.off ? "" : j[0] === "over" ? "r" : j[0] === "warn" ? "w" : ""}">${st.off && j[0] !== "over" ? "한도 안에서 썼어요" : j[1]}</span>` : `<span class="sm" style="padding-left:46px">${one ? `전체의 ${Math.round(u / tot * 100)}%` : S.members.map(x => `${x} ${man(by(spend(x, st.off), st.by)[k] || 0)}`).join(", ")}</span>`}</button>`;
    if (o) { const v = [-2, -1, 0].map(z => [z, sum(flat(spend, z).filter(r => (r[st.by] || "미지정") === k))]), mx = Math.max(...v.map(q => q[1]), 1);
      h += `<div class="more"><div class="hist">${v.map(([z, a]) => `<div><span>${z ? `${-z}주기 전` : "이번"}</span><span class="bar"><u style="width:${a / mx * 100}%"></u></span><b>${man(a)}</b></div>`).join("")}</div>
        ${one && st.by === "category" ? `<div class="ln"><input class="fld" id="lim" inputmode="numeric" aria-label="${k} 한도" placeholder="한도 금액" value="${l ? nf.format(l) : ""}"><button class="btn k" data-a="lim" data-v="${k}">한도 저장</button></div>` : ""}${st.by === "category" ? `<button class="btn" data-a="cat" data-v="${k}">${k} 내역 보기</button>` : ""}</div>`; }
    h += `</div>`;
  });
  return h;
};
const track = (u, l, m) => { const p = per(m), s = judge(u, l, m)[0]; return `<div class="tr"><div class="bar"><u class="${s}" style="width:${Math.min(100, u / l * 100)}%"></u></div>${st.off ? "" : `<i class="tick" style="left:${p.now / p.len * 100}%"></i>`}</div>`; };

/* ── 분석 ── */
V.analysis = () => {
  let h = `<div style="padding-top:14px">${sg([["spend", "지출"], ["tax", "연말정산"], ["report", "월간 리포트"]], st.an, "an")}</div>`;
  if (st.an === "tax") return h + `<p class="say">지금부터는 체크카드를 쓰세요. 같은 돈을 써도 공제가 두 배예요.</p>
    <p class="sm">신용카드 사용액이 기준선(총급여의 25%)을 이미 넘었어요. 여기서부터 신용은 15%, 체크와 현금영수증은 30%가 공제돼요.</p>
    <div class="sec">공제 채운 정도<i>한도 300만원</i></div><div class="tr" style="margin-top:16px"><div class="bar"><u style="width:28%"></u></div></div><p>지금까지 <b>84만원</b> 채웠고 216만원 남았어요</p>
    <div class="sec">남은 공제를 채우려면</div><div class="row"><span class="t"><b>체크카드, 현금영수증</b></span><span class="a">720만원 더</span></div><div class="row"><span class="t"><b>신용카드로만</b></span><span class="a">1,440만원 더</span></div>
    <details><summary>계산 과정 보기</summary><p>총급여 4,800만원의 25%인 1,200만원까지는 공제가 없어요. 신용 1,340만원 중 넘은 140만원의 15%(21만원)와 체크 210만원의 30%(63만원)를 더해 84만원이에요.</p></details>
    <details><summary>신용·체크 구분 바꾸기</summary><p>결제수단마다 신용인지 체크인지 정하는 곳은 설정의 결제수단 한 곳으로 모았어요. 지금은 연말정산과 설정 두 군데에 같은 목록이 있어요.</p></details>`;
  if (st.an === "report") return h + `<p class="sm" style="padding-top:16px">주기가 끝나고 이틀 뒤에 Claude가 쓴 분석이 올라와요. 지금과 똑같이 유지해요.</p><div class="cat" style="margin-top:8px"><button data-a="rp" aria-expanded="${st.rp}"><span class="sm">10/25 ~ 11/24</span><br><b>고정비는 그대로, 장보기가 조금 늘었어요</b></button>${st.rp ? `<div class="more"><p>생활비가 앞 주기보다 5만원쯤 늘었고, 대부분 주말 장보기예요.</p><p>다음 주기에는 장보기를 한 번 줄이면 평소 수준으로 돌아와요.</p></div>` : ""}</div>`;
  const a = by(flat(upto, 0), "category"), b = by(flat(upto, -1), "category"), d = [...new Set([...Object.keys(a), ...Object.keys(b)])].map(k => [k, (a[k] || 0) - (b[k] || 0)]).filter(x => x[1]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
  const t = d.reduce((s, x) => s + x[1], 0), top = d.filter(x => Math.sign(x[1]) === Math.sign(t))[0] || d[0], mx = Math.max(...d.map(x => Math.abs(x[1])), 1);
  h += members() + `<p class="say">지난 주기 이맘때보다 ${man(Math.abs(t))} ${t > 0 ? "더" : "덜"} 썼어요. ${top[0]}에서 가장 많이 ${top[1] > 0 ? "늘었어요" : "줄었어요"}.</p>`;
  h += `<div class="sec">어디서 달라졌나<i>${per(ms()[0]).now}일째까지 비교</i></div>` + d.map(([k, v]) => `<div class="div"><span>${k}</span><span class="ax"><u class="${v > 0 ? "up" : "dn"}" style="width:${Math.abs(v) / mx * 50}%"></u></span><b>${v > 0 ? "+" : "-"}${man(Math.abs(v))}</b></div>`).join("");
  const tot = [-2, -1, 0].map(o => sum(flat(spend, o))), tm = Math.max(...tot);
  h += `<div class="sec">주기별 지출</div><div class="cols">${tot.map((v, i) => `<div class="${i === 2 ? "live" : ""}"><b>${man(v)}</b><u style="height:${v / tm * 78}%"></u></div>`).join("")}</div><div class="cx">${[-2, -1, 0].map(o => `<span>${o ? md(per(ms()[0], o).a) + "부터" : "이번 (진행 중)"}</span>`).join("")}</div>`;
  const big = flat(upto, 0).filter(r => { if (db.fixed[r.member].some(f => f[0] === r.memo)) return false; const s = flat(spend, -1).concat(flat(spend, -2)).filter(x => x.category === r.category).map(x => x.amount).sort((p, q) => p - q); return s.length > 2 && r.amount > s[s.length >> 1] * 1.4 && r.amount >= 40000; }).sort((p, q) => q.amount - p.amount).slice(0, 3);
  return h + `<div class="sec">평소보다 컸던 지출</div>` + (big.length ? big.map(line).join("") : `<p class="sm" style="padding:14px 0">크게 튄 지출이 없어요.</p>`);
};

/* ── 계좌 ── */
const bal = (m, a) => db.rows.reduce((s, r) => s + (r.member === m && r.account === a ? (r.type === "입금" ? r.amount : -r.amount) : 0), 0);
V.acct = () => { const list = ms().flatMap(m => S.accounts[m].map(a => [m, a, bal(m, a)]));
  return members() + `<div class="hero"><span class="lb">${st.mem === "전체" ? "모든 계좌" : st.mem + " 계좌"} 합계</span><strong>${nf.format(list.reduce((s, x) => s + x[2], 0))}<small>원</small></strong></div><div class="sec">계좌</div>` +
    list.map(([m, a, b]) => { const f = db.rows.find(r => r.member === m && r.account === a && r.category === ADJ); return `<div class="row"><span class="t"><b>${a}</b><span>${f ? `${md(D(f.date))}에 맞췄어요` : "아직 맞춘 적 없어요"}</span></span><span class="a">${won(b)}</span><button class="btn" data-a="fit" data-v="${m}|${a}">맞추기</button></div>`; }).join("") +
    `<p class="sm" style="padding-top:14px">은행 앱의 실제 잔액을 적으면 차이만큼 저절로 맞춰줘요. 이 조정은 수입·지출에 넣지 않아요.</p>`; };

/* ── 설정 ── */
V.set = () => `<p class="sm" style="padding-top:16px">목업은 목록까지만 만들었어요. 실제 앱에서는 줄을 누르면 그 항목만 따로 열려요.</p>` +
  [["이 폰", [["사용자", "정우"], ["가족", "2명"], ["결제 주기", "매월 25일부터"]]], ["입력 항목", [["카테고리", "6개"], ["결제수단", "3개, 신용·체크 구분"], ["계좌", "2개"], ["고정 지출", `${db.fixed["정우"].length}개`]]], ["알림 기준", [["한도 경고", "80%부터"]]], ["데이터와 계정", [["엑셀로 내보내기", ""], ["비밀번호 바꾸기", ""], ["로그아웃", ""]]]]
    .map(([t, l]) => `<div class="sec">${t}</div>` + l.map(([a, b]) => `<div class="row"><span class="t"><b>${a}</b></span><span class="sm">${b}</span>${R}</div>`).join("")).join("");

/* ── 시트 ── */
const press = (a, v, cur, l) => `<button type="button" class="c" aria-pressed="${v === cur}" data-a="${a}" data-v="${esc(v)}">${esc(l || v)}</button>`;
const rank = (m, k, list) => { const n = {}; db.rows.forEach(r => { if (r.member === m) n[r[k]] = (n[r[k]] || 0) + 1; }); return [...list].sort((a, b) => (n[b] || 0) - (n[a] || 0)); };
const often = m => { const g = {}; db.rows.filter(r => r.member === m && r.type === "지출" && real(r) && r.memo).forEach(r => { const k = [r.memo, r.category, r.method].join("|"), x = g[k] = g[k] || { memo: r.memo, category: r.category, method: r.method, n: 0, amts: new Set() }; x.n++; x.amts.add(r.amount); }); return Object.values(g).filter(x => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 6); };
const H = {};
H.entry = () => { const f = sh, d = D(f.date), cats = rank(f.m, "category", S.cats[f.m]).filter(c => f.type === "입금" || c !== "월급"), gap = Math.round((D(S.TODAY) - d) / DAY);
  const box = (t, x) => `<div class="f"><span class="lb">${t}</span>${x}</div>`;
  return [f.id ? "내역 수정" : "내역 추가", `${f.saved.length ? `<div class="done">${f.saved.length}건 저장, ${won(sum(f.saved))}<span>${esc(f.saved.at(-1).memo || f.saved.at(-1).category)}</span></div>` : ""}
    <div class="ln">${`<div style="flex:3">${sg([["지출", "지출"], ["입금", "입금"], ["이동", "이동"]], f.type, "type")}</div>`}${f.id ? "" : `<div style="flex:2">${sg(S.members.map(m => [m, m]), f.m, "fm")}</div>`}</div>
    <div class="amt"><input id="amt" inputmode="numeric" autocomplete="off" aria-label="금액" placeholder="0" value="${f.amount ? nf.format(f.amount) : ""}"><span>원</span></div>
    ${!f.id && f.type === "지출" ? box("자주 쓰는 내역", `<div class="cs x">${often(f.m).map((o, i) => `<button type="button" class="c" data-a="often" data-v="${i}">${esc(o.memo)}</button>`).join("")}</div>`) : ""}
    ${f.type === "이동" ? box("어디에서", `<div class="cs">${S.accounts[f.m].map(a => press("from", a, f.account)).join("")}</div>`) + box("어디로", `<div class="cs">${S.accounts[f.m].map(a => press("to", a, f.to)).join("")}</div>`)
      : box("카테고리", `<div class="g3">${cats.slice(0, 6).map(c => press("fc", c, f.category, `${icon(c)} ${c}`)).join("")}</div>`)}
    <div class="f"><input class="fld" style="width:100%" id="memo" aria-label="메모" placeholder="메모" value="${esc(f.memo)}"></div>
    ${box("날짜", `<div class="dt"><button type="button" data-a="fd" data-v="-1" aria-label="하루 전">${L}</button><label>${kday(d)}${gap === 0 ? " 오늘" : gap === 1 ? " 어제" : ""}<input type="date" id="fdate" aria-label="날짜 고르기" value="${f.date}" max="${S.TODAY}"></label><button type="button" data-a="fd" data-v="1" aria-label="하루 뒤"${gap <= 0 ? " disabled" : ""}>${R}</button></div>`)}
    ${f.type === "지출" ? box("결제수단", `<div class="cs">${rank(f.m, "method", S.methods[f.m]).map(x => press("fp", x, f.method)).join("")}</div>`) : ""}
    ${f.type !== "이동" ? box("계좌", `<div class="cs">${S.accounts[f.m].map(a => press("from", a, f.account)).join("")}</div>`) : ""}`,
    f.id ? `<button class="btn no" data-a="del">삭제</button><button class="btn" data-a="copy">복사해서 추가</button><button class="btn k" data-a="save">수정</button>` : `<button class="btn" data-a="more">저장하고 계속</button><button class="btn k" data-a="save">저장</button>`]; };
H.sug = () => { const l = suggest(sh.m); return [`${sh.m} 한도 정하기`, `<p class="sm">지난 두 주기에 쓴 평균을 만원 단위로 올렸어요. 빼고 싶은 건 눌러서 끄세요.</p>` + l.map(([c, a]) => `<button class="row" data-a="pick" data-v="${c}" aria-pressed="${!sh.skip.has(c)}" style="${sh.skip.has(c) ? "opacity:.45" : ""}"><span class="ic" aria-hidden="true">${icon(c)}</span><span class="t"><b>${c}</b><span>${sh.skip.has(c) ? "정하지 않음" : "정할게요"}</span></span><span class="a">${won(a)}</span></button>`).join(""),
  `<button class="btn k" data-a="sugok"${l.length - sh.skip.size ? "" : " disabled"}>${l.length - sh.skip.size}개 한도로 저장</button>`]; };
H.fix = () => { const m = sh.m, l = fixedOf(m), names = db.fixed[m].map(f => f[0]), p1 = spend(m, -1), p2 = spend(m, -2);
  const cand = p1.filter(r => r.memo && !names.includes(r.memo) && p2.some(x => x.memo === r.memo && x.category === r.category && Math.abs(x.amount - r.amount) <= r.amount * .1 && Math.abs(dayOf(x, m, -2) - dayOf(r, m, -1)) <= 4)).filter((r, i, a) => a.findIndex(x => x.memo === r.memo) === i).slice(0, 4), wait = l.filter(f => !f.hit);
  return ["고정 지출", sg(S.members.map(x => [x, x]), m, "fixm") + `<div class="hero"><span class="lb">이번 주기에 더 나갈 돈</span><strong style="font-size:28px">${nf.format(wait.reduce((s, f) => s + f.amt, 0))}<small>원</small></strong></div>` +
    l.map((f, i) => `<div class="row"><span class="ic" aria-hidden="true">${f.hit ? "✓" : icon(f.cat)}</span><span class="t"><b>${esc(f.name)}</b><span>${f.hit ? `${md(D(f.hit.date))}에 기록했어요` : f.left > 0 ? `${f.left}일 뒤, ${f.method}` : f.left ? "나갈 날이 지났어요" : "오늘 나가요"}</span></span><span class="a">${won(f.hit ? f.hit.amount : f.amt)}</span>${f.hit ? "" : `<button class="btn" data-a="rec" data-v="${i}">기록</button>`}</div>`).join("") +
    (cand.length ? `<div class="sec">매번 나가는 것 같은 내역</div>` + cand.map(r => `<div class="row"><span class="ic" aria-hidden="true">${icon(r.category)}</span><span class="t"><b>${esc(r.memo)}</b><span>${r.category}</span></span><span class="a">${won(r.amount)}</span><button class="btn" data-a="reg" data-v="${r.id}">등록</button></div>`).join("") : ""), ""]; };
H.fit = () => { const b = bal(sh.m, sh.a); return [`${sh.a} 잔액 맞추기`, `<p>가계부에는 <b>${won(b)}</b>이 있다고 나와요.</p><div class="amt"><input id="fit" inputmode="numeric" autocomplete="off" aria-label="실제 잔액" placeholder="실제 잔액" value=""><span>원</span></div><p class="sm" id="fitd" style="padding-top:12px">은행 앱에 보이는 금액을 그대로 적어주세요.</p>`, `<button class="btn k" data-a="fitok">맞추기</button>`]; };

/* ── 그리기 ── */
function draw(keep) {
  const o = app.querySelector(".bd"), y = keep && o ? o.scrollTop : 0;
  app.innerHTML = `<div class="hd"><b>${st.tab === "set" ? "설정" : "우리집 가계부"}</b><button class="gear" data-a="tab" data-v="${st.tab === "set" ? "home" : "set"}" aria-label="${st.tab === "set" ? "설정 닫기" : "설정"}">${st.tab === "set" ? I('<path d="M18 6 6 18M6 6l12 12"/>') : I('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>')}</button></div>
    <div class="bd" tabindex="-1">${V[st.tab]()}</div><button class="fab" data-a="add" aria-label="내역 추가">${I('<path d="M5 12h14M12 5v14"/>')}</button>
    <div class="nav">${NAV.map(([k, l, i]) => `<button data-a="tab" data-v="${k}"${k === st.tab ? ' aria-current="page"' : ""}>${i}${l}</button>`).join("")}</div><div class="sheet" id="sheet" hidden></div><div class="toast" id="toast" hidden></div>`;
  app.querySelector(".bd").scrollTop = y; if (sh) drawSheet();
}
function drawSheet() { const el = $("#sheet"), y = el.querySelector(".sb")?.scrollTop || 0, [t, b, f] = H[sh.k](); el.hidden = false;
  el.innerHTML = `<div class="st"><b>${t}</b><button class="btn" data-a="close">닫기</button></div><div class="sb">${b}</div>${f ? `<div class="sf">${f}</div>` : ""}`; el.querySelector(".sb").scrollTop = y; }
const say = (m, undo) => { const t = $("#toast"); t.innerHTML = `<span>${esc(m)}</span>${undo ? `<button data-a="undo">되돌리기</button>` : ""}`; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { const e = $("#toast"); if (e) e.hidden = true; }, 5000); };
const change = f => { back = structuredClone(db); f(); db.rows = [...db.rows].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1); };
const mk = o => ({ id: "z" + String(++uid).padStart(4, "0"), method: "", memo: "", ...o });
const entry = (o = {}) => { const m = o.m || (st.mem === "전체" ? "정우" : st.mem); return { k: "entry", id: "", ids: [], type: "지출", m, amount: 0, category: "", date: S.TODAY, method: rank(m, "method", S.methods[m])[0], account: S.accounts[m][0], to: S.accounts[m][1], memo: "", saved: [], ...o }; };
const pull = () => { if (sh?.k === "entry") { sh.amount = num($("#amt").value); sh.memo = $("#memo").value; } };
const focus = id => $(id)?.focus({ preventScroll: true });
function store(more) {
  pull(); const f = sh; if (!f.amount) { say("금액을 적어주세요"); return focus("#amt"); } if (f.type !== "이동" && !f.category) return say("카테고리를 골라주세요"); if (f.type === "이동" && f.account === f.to) return say("같은 계좌로는 옮길 수 없어요");
  const base = { date: f.date, member: f.m, amount: f.amount, memo: f.memo.trim() };
  const out = f.type === "이동" ? [mk({ ...base, type: "지출", category: TRF, account: f.account }), mk({ ...base, type: "입금", category: TRF, account: f.to })] : [mk({ ...base, type: f.type, category: f.category, account: f.account, method: f.type === "지출" ? f.method : "" })];
  change(() => { db.rows = db.rows.filter(r => !f.ids.includes(r.id)).concat(out); });
  if (more) { sh = { ...f, amount: 0, memo: "", category: "", saved: [...f.saved, out[0]] }; draw(true); $("#sheet .sb").scrollTop = 0; focus("#amt"); }
  else { const n = f.saved.length + 1; sh = null; draw(true); say(f.id ? "수정했어요" : n > 1 ? `${n}건 저장했어요` : "저장했어요", n === 1); }
}
const A = {
  tab: v => { st.tab = v; st.q = st.cat = st.open = ""; st.off = 0; draw(); sync(); }, mem: v => { st.mem = v; st.open = ""; draw(true); }, off: v => { st.off = Math.min(0, st.off + +v); draw(true); },
  uncat: () => { st.cat = ""; draw(true); }, cat: v => { const o = st.off; A.tab("list"); st.off = o; st.cat = v; draw(); }, by: v => { st.by = v; st.open = ""; draw(true); }, an: v => { st.an = v; draw(); }, rp: () => { st.rp = !st.rp; draw(true); },
  open: v => { st.open = st.open === v ? "" : v; draw(true); }, lim: v => { const n = num($("#lim").value); change(() => { if (n) db.limits[st.mem][v] = n; else delete db.limits[st.mem][v]; }); st.open = ""; draw(true); say(n ? `${v} 한도를 저장했어요` : `${v} 한도를 없앴어요`, 1); },
  add: () => { sh = entry(); drawSheet(); focus("#amt"); }, cont: v => { const last = D(db.rows.find(r => r.member === v).date); sh = entry({ m: v, date: ymd(new Date(+last + DAY)) }); drawSheet(); focus("#amt"); },
  edit: v => { const r = merged(db.rows).find(x => x.id === v); if (!r) return; if (r.category === ADJ) return say("잔액을 맞춘 기록이에요"); sh = entry({ id: r.id, ids: r.trf ? r.ids : [r.id], type: r.trf ? "이동" : r.type, m: r.member, amount: r.amount, category: r.trf ? "" : r.category, date: r.date, method: r.method, account: r.trf ? r.from : r.account, to: r.trf ? r.to : S.accounts[r.member][1], memo: r.memo }); drawSheet(); },
  close: () => { const n = sh.saved?.length; sh = null; draw(true); if (n) say(`${n}건 저장했어요`); },
  type: v => { pull(); sh.type = v; if (v !== "입금" && sh.category === "월급") sh.category = ""; drawSheet(); }, fm: v => { pull(); sh = entry({ m: v, amount: sh.amount, memo: sh.memo, date: sh.date, type: sh.type, saved: sh.saved }); drawSheet(); },
  fc: v => { pull(); sh.category = v; drawSheet(); }, fp: v => { pull(); sh.method = v; drawSheet(); }, from: v => { pull(); sh.account = v; drawSheet(); }, to: v => { pull(); sh.to = v; drawSheet(); },
  fd: v => { pull(); sh.date = ymd(new Date(+D(sh.date) + v * DAY)); drawSheet(); }, often: v => { pull(); const o = often(sh.m)[v]; Object.assign(sh, { memo: o.memo, category: o.category, method: o.method }); if (o.amts.size === 1) sh.amount = [...o.amts][0]; drawSheet(); },
  save: () => store(), more: () => store(1), copy: () => { pull(); sh = { ...sh, id: "", ids: [], date: S.TODAY }; drawSheet(); say("오늘 날짜로 복사했어요. 저장을 누르면 추가돼요"); },
  del: () => { const ids = sh.ids; change(() => { db.rows = db.rows.filter(r => !ids.includes(r.id)); }); sh = null; draw(true); say("삭제했어요", 1); }, undo: () => { db = back; draw(true); say("되돌렸어요"); },
  sug: () => { sh = { k: "sug", m: st.mem, skip: new Set() }; drawSheet(); }, pick: v => { sh.skip.has(v) ? sh.skip.delete(v) : sh.skip.add(v); drawSheet(); },
  sugok: () => { const l = suggest(sh.m).filter(x => !sh.skip.has(x[0])), m = sh.m; change(() => l.forEach(([c, a]) => db.limits[m][c] = a)); sh = null; draw(); say(`한도 ${l.length}개를 정했어요`, 1); },
  fix: v => { sh = { k: "fix", m: v }; drawSheet(); }, fixm: v => { sh.m = v; drawSheet(); },
  rec: v => { const f = fixedOf(sh.m)[v]; change(() => db.rows = db.rows.concat(mk({ date: S.TODAY, member: f.m, type: "지출", category: f.cat, amount: f.amt, account: S.accounts[f.m][0], method: f.method, memo: f.name }))); draw(true); say(`${f.name}를 오늘 날짜로 기록했어요`, 1); },
  reg: v => { const r = db.rows.find(x => x.id === v), m = sh.m; change(() => db.fixed[m].push([r.memo, r.category, r.amount, dayOf(r, m, -1), r.method])); draw(true); say(`${r.memo}을 고정 지출로 등록했어요`, 1); },
  fit: v => { const [m, a] = v.split("|"); sh = { k: "fit", m, a }; drawSheet(); focus("#fit"); },
  fitok: () => { if (!$("#fit").value) return say("실제 잔액을 적어주세요"); const { m, a } = sh, d = num($("#fit").value) - bal(m, a); if (d) change(() => db.rows = db.rows.concat(mk({ date: S.TODAY, member: m, type: d > 0 ? "입금" : "지출", category: ADJ, amount: Math.abs(d), account: a, memo: "잔액 맞추기" }))); sh = null; draw(true); say(d ? "실제 잔액으로 맞췄어요" : "이미 딱 맞아요", d); },
};
app.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b) A[b.dataset.a](b.dataset.v); });
app.addEventListener("input", e => { const t = e.target;
  if (["amt", "lim", "fit"].includes(t.id)) { const n = num(t.value); t.value = t.value.replace(/\D/g, "") ? nf.format(n) : ""; }
  if (t.id === "find") { st.q = t.value; $("#res").innerHTML = listBody(); }
  if (t.id === "fit") { const d = num(t.value) - bal(sh.m, sh.a); $("#fitd").textContent = !t.value ? "은행 앱에 보이는 금액을 그대로 적어주세요." : d ? `${won(Math.abs(d))} ${d > 0 ? "더 있어요" : "모자라요"}. 이만큼 맞추고 수입·지출에는 넣지 않아요.` : "딱 맞아요."; } });
app.addEventListener("change", e => { if (e.target.id === "fdate" && e.target.value) { pull(); sh.date = e.target.value; drawSheet(); } });
app.addEventListener("pointermove", e => { const s = e.target.closest("#ch"); if (!s) return; const c = st.ch, r = s.getBoundingClientRect(), i = Math.max(1, Math.min(c.n, Math.round((e.clientX - r.left) / r.width * c.n)));
  $("#cur").setAttribute("d", `M${c.x(i)} 26V144`); $("#tip").textContent = `${i}일째: ${i <= c.now ? `이번 ${man(c.a[i])}, ` : ""}지난 주기 ${man(c.b[i])}`; });

/* ── 지금 화면 비교 + 설명 ── */
const NOW = [["list", "내역"], ["sheet", "입력"], ["cat", "분류"], ["limit", "한도"], ["analysis", "분석"], ["tax", "연말정산"], ["acct", "계좌"], ["master", "설정"]];
const drawNow = () => { nowEl.innerHTML = `<div class="tabs">${NOW.map(([k, l]) => `<button aria-pressed="${k === nowTab}" data-n="${k}">${l}</button>`).join("")}</div><div class="im" tabindex="0" aria-label="지금 앱 화면"><img src="now-${nowTab}.webp" alt="지금 앱의 ${NOW.find(n => n[0] === nowTab)[1]} 화면"></div>`; };
nowEl.addEventListener("click", e => { const b = e.target.closest("[data-n]"); if (b) { nowTab = b.dataset.n; drawNow(); } });
const sync = () => { nowTab = { home: "list", list: "list", budget: "limit", analysis: "analysis", acct: "acct", set: "master" }[st.tab]; };
const mode = now => { $("#m-now").setAttribute("aria-pressed", now); $("#m-new").setAttribute("aria-pressed", !now); app.hidden = now; nowEl.hidden = !now; if (now) drawNow(); };
$("#m-now").onclick = () => mode(true); $("#m-new").onclick = () => mode(false);
$("#full").onclick = e => { const b = document.body.classList.toggle("big"); e.target.textContent = b ? "목업 닫기" : "화면 꽉 채워 눌러보기"; draw(true); };

const NOTES = [
  ["입력: 저장해도 창이 닫히지 않아요", "밀린 내역을 한꺼번에 적을 때가 많은데, 지금은 저장할 때마다 창이 닫히고 날짜와 결제수단이 처음으로 돌아가요. 지난 날짜로 한 건 적는 데 10번쯤 눌러야 해요.",
    ["‘저장하고 계속’을 누르면 날짜, 결제수단, 계좌가 그대로 남아요. 같은 날 쓴 돈이면 카테고리, 메모, 저장 세 번이면 끝나요", "날짜는 화살표로 하루씩 옮겨요", "많이 쓰는 카테고리 6개는 목록을 열지 않고 바로 눌러요", "자주 쓰는 내역을 누르면 메모, 카테고리, 결제수단이 한꺼번에 채워져요"],
    "+1천, +5천 같은 금액 더하기 버튼. 자주 쓰고 계셨다면 남길게요.", "눌러보기", () => { st.mem = "지현"; A.tab("home"); A.cont("지현"); }],
  ["홈: 열자마자 얼마 더 써도 되는지", "지금은 첫 화면이 내역 목록이에요. 남은 돈은 한도 탭, 지난 주기와의 비교는 분석 탭까지 가야 보여요.",
    ["남은 돈과 하루에 쓸 수 있는 금액이 맨 위에 나와요", "지난 주기와 같은 날까지 쓴 돈을 선 두 개로 비교해요", "한도가 위험한 항목, 곧 나갈 고정 지출, 며칠째 비어 있는 기록만 ‘챙길 것’에 모아요"], "", "홈 보기", () => { st.mem = "정우"; A.tab("home"); }],
  ["예산: 분류와 한도를 하나로", "두 탭 모두 ‘카테고리별로 얼마 썼나’를 보여줘요. 한도는 카테고리마다 금액을 직접 생각해서 적어야 해서 시작하기가 번거로워요.",
    ["지난 두 주기 평균으로 한도를 한 번에 정해요", "카테고리를 누르면 지난 주기 금액, 한도 바꾸기, 내역 보기가 펼쳐져요", "지난 주기로 넘겨 한도를 지켰는지도 볼 수 있어요"], "분류 탭과 한도 탭.", "예산 보기", () => { st.mem = "정우"; A.tab("budget"); }],
  ["내역: 메모를 제목으로", "거의 모든 내역에 메모가 적혀 있어요. 그런데 지금 목록은 ‘생활비, 생활비, 생활비’가 크게 보이고 정작 무엇인지는 작은 글씨예요.",
    ["메모가 제목, 카테고리는 아래 작은 글씨로 바꿔요", "계좌간 이동은 두 줄 대신 한 줄로 보이고, 이제 수정도 돼요", "삭제하면 확인 창 대신 5초 동안 ‘되돌리기’가 떠요", "지난 내역을 복사해서 오늘 날짜로 추가할 수 있어요"], "줄마다 붙어 있던 수정, 삭제 글자. 줄을 누르면 열리는 창 안으로 옮겨요.", "내역 보기", () => { st.mem = "정우"; A.tab("list"); }],
  ["고정 지출: 빠뜨린 게 없는지 확인", "관리비나 보험료처럼 매번 나가는 돈을 등록해두면, 이번 주기에 적었는지 앱이 확인해줘요. 앱이 메모만 보고 알아서 짐작하면 절반쯤 틀려서, 직접 등록한 것만 챙겨요.",
    ["아직 안 적은 것은 ‘기록’ 한 번으로 추가돼요", "두 주기 연속 비슷한 날, 비슷한 금액으로 나간 내역을 등록 후보로 보여줘요", "고정비에 한도를 정하면, 곧 나갈 돈을 남은 돈에서 미리 빼요"], "분석 탭의 ‘반복 지출’ 목록.", "고정 지출 보기", () => { st.mem = "정우"; A.tab("home"); A.fix("정우"); }],
  ["계좌: 실제 잔액만 적으면 맞춰져요", "지금은 잔액이 안 맞으면 ‘조정’이나 ‘차액’ 같은 내역을 생활비에 적어 맞춰야 해요. 그만큼 생활비 합계가 실제와 달라져요.",
    ["은행 앱의 잔액을 적으면 차이를 계산해서 맞춰요", "맞춘 금액은 수입과 지출, 예산에 섞이지 않아요"], "", "계좌 보기", () => { st.mem = "정우"; A.tab("acct"); }],
  ["분석: 결론 먼저, 그래프는 줄이기", "지금은 그래프 3개와 진단 5개, 목록 2개가 이어져 끝까지 내리기 어렵고, 도넛 그래프는 분류 탭과 같은 내용이에요. 연말정산도 결론이 화면 중간에 있어요.",
    ["무엇이 달라졌는지 한 문장으로 시작해요", "지난 주기 같은 날과 비교해 늘고 준 카테고리를 보여줘요", "연말정산은 ‘앞으로 뭘 쓸지’가 맨 위로 오고 계산 과정은 접어둬요"], "도넛 그래프, 카테고리 추이 선 그래프, 절약 팁 문구, 연말정산 화면의 결제수단 목록(설정과 중복).", "분석 보기", () => { st.mem = "정우"; st.an = "spend"; A.tab("analysis"); }],
  ["설정: 아래 탭에서 오른쪽 위로", "자주 열지 않는데 아래 탭 한 칸을 쓰고 있고, 모든 항목이 긴 한 장에 이어져 있어요.",
    ["항목별 목록으로 나눠 필요한 것만 열어요", "앱으로 돌아오면 상대방이 적은 내역을 저절로 불러와요"], "새로고침 버튼. 자동으로 불러오니 필요 없어져요.", "설정 보기", () => A.tab("set")],
];
$("#notes").innerHTML = NOTES.map(([t, w, l, d, b], i) => `<section class="note"><h2>${t}</h2><p class="why">${w}</p><ul>${l.map(x => `<li>${x}</li>`).join("")}</ul>${d ? `<p class="drop"><b>없애는 것</b> ${d}</p>` : ""}<button class="see" data-i="${i}">${b}</button></section>`).join("");
$("#notes").addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (!b) return; sh = null; mode(false); NOTES[b.dataset.i][5](); if (innerWidth <= 900) $(".stage").scrollIntoView(); });
let w0 = 0; const ro = new ResizeObserver(() => { const w = app.clientWidth; if (w && w !== w0) { w0 = w; if (!sh) draw(true); } }); draw(); ro.observe(app);
}
