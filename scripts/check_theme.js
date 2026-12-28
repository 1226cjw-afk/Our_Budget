// 디자인 테마의 '구조'를 검사한다 — 시간이 아니라 규칙을.
//
//   node C:/Users/1226c/Projects/Our_Budget/scripts/check_theme.js
//
// 왜 필요한가: 디자인 규칙은 조용히 되돌아온다. backdrop-filter 한 줄,
// linear-gradient 한 줄이 다시 들어와도 앱은 멀쩡히 돌기 때문에 아무도 모른다.
// 이 검사기는 '앱이 도는가'가 아니라 '2026-08-24 디자인 계약을 지키는가'를 본다.
// 계약 원문: docs/superpowers/specs/2026-08-24-light-redesign-design.md
//
// ⚠️ 이 스크립트를 고쳤으면 반드시 '일부러 깨서' FAIL 이 나는지 확인할 것.
//    check_authgate.js 가 문자열 앵커라 그 문자열이 주석에만 남아도 우연히
//    통과하고 있던 전례가 있다(2026-08-15).

const fs = require("fs");
const path = require("path");

// 인자로 다른 파일을 줄 수 있다 — 위 경고대로 '일부러 깨뜨린 사본'에 대고 FAIL 을 확인하는 용도
// (2026-10-25까지는 인자를 안 받아서, 반증하려면 원본을 직접 깨야 했다)
const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const html = fs.readFileSync(SRC, "utf8");

const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [, ""])[1];
if (!style) {
  console.error("FATAL: <style> 블록을 못 찾았다");
  process.exit(1);
}
// 앱 본체 JS = 마지막 <script> 블록
const js = (() => {
  const all = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  return all.length ? all[all.length - 1][1] : "";
})();

const fails = [];
const oks = [];
const check = (name, cond, detail) => {
  if (cond) oks.push(name);
  else fails.push(name + "\n          " + detail);
};

/* ── 중괄호를 세어 블록 하나를 통째로 떼어낸다 (정규식으로는 중첩을 못 센다) ── */
function blockAt(src, startIdx) {
  const open = src.indexOf("{", startIdx);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  return "";
}
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, "");

/* ══════ 1. :root 에 라이트 토큰이 정의됐는가 ══════ */
const LIGHT = {
  "--bg": "#F2F3F5", "--panel": "#FFFFFF", "--bar": "#FFFFFF", "--bar-on": "#EBEDF0", "--fill": "#EFF0F3", "--fill-2": "#E4E6EA",
  "--thumb": "#FFFFFF", "--solid": "#17191C", "--on-solid": "#FFFFFF", "--ink": "#17191C", "--num": "#17191C", "--ink-2": "#5A606A",
  "--ink-3": "#646A74", "--dim": "#B5B8BE", "--line": "#E9EAED", "--line-2": "#9097A1", "--gray": "#C3C8D0", "--yel": "#FFD033",
  "--on-yel": "#17191C", "--exp": "#D3222E", "--inc": "#1F5FC4", "--warn": "#9A5B14", "--pink": "#FCE9EA", "--on-pink": "#A8131E",
};
const CHART_LIGHT = {
  "--s1": "#2a78d6", "--s2": "#eb6834", "--s3": "#1baf7a",
};
const rootIdx = style.search(/(^|\n)\s*:root\s*\{/);
const rootBlock = rootIdx < 0 ? "" : stripComments(blockAt(style, rootIdx));
const hasVar = (block, k, v) =>
  new RegExp("\\" + k + "\\s*:\\s*" + v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*[;}]", "i").test(block);

const missLight = Object.entries(LIGHT).filter(([k, v]) => !hasVar(rootBlock, k, v)).map(([k]) => k);
check("라이트 토큰이 전부 :root 에 있다", missLight.length === 0,
  "누락/불일치: " + (missLight.join(", ") || "(:root 블록을 못 찾음)"));

const missCl = Object.entries(CHART_LIGHT).filter(([k, v]) => !hasVar(rootBlock, k, v)).map(([k]) => k);
check("차트 색 3개(라이트)가 :root 에 있다", missCl.length === 0, "누락/불일치: " + missCl.join(", "));

/* ══════ 2. 다크는 prefers-color-scheme 안에만 ══════ */
const DARK = {
  "--bg": "#0E0F12", "--panel": "#1B1D22", "--bar": "#2A2E36", "--bar-on": "#474D58", "--fill": "#2A2D34", "--fill-2": "#30343C",
  "--thumb": "#545A65", "--solid": "#545A65", "--on-solid": "#F0F2F4", "--ink": "#ECEEF1", "--num": "#DDE1E6", "--ink-2": "#B0B6BF",
  "--ink-3": "#9BA2AC", "--dim": "#6A717B", "--line": "#2E3139", "--line-2": "#7A818C", "--gray": "#5C636F", "--yel": "#FFD447",
  "--on-yel": "#17191C", "--exp": "#FF8078", "--inc": "#86B6FF", "--warn": "#D9A054", "--pink": "#3B2325", "--on-pink": "#FFA9A2",
};
const CHART_DARK = {
  "--s1": "#3987e5", "--s2": "#d95926", "--s3": "#199e70",
};
const darkIdx = style.search(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/);
const darkBlock = darkIdx < 0 ? "" : stripComments(blockAt(style, darkIdx));

const missDark = Object.entries(DARK).filter(([k, v]) => !hasVar(darkBlock, k, v)).map(([k]) => k);
check("다크 토큰이 전부 미디어쿼리 안에 있다", missDark.length === 0,
  "누락/불일치: " + (missDark.join(", ") || "(다크 미디어쿼리를 못 찾음)"));

const missCd = Object.entries(CHART_DARK).filter(([k, v]) => !hasVar(darkBlock, k, v)).map(([k]) => k);
check("차트 색 3개(다크)가 미디어쿼리 안에 있다", missCd.length === 0, "누락/불일치: " + missCd.join(", "));

// 화면 색 고르기(설정)는 위 @media 의 조건만 바꾼다. 속성으로 가르면 다크 색이 두 벌이 되어 한쪽만 고치게 된다
check("다크 색은 한 벌이다 (data-theme 없음)", !/\[data-theme|data-theme\s*=/.test(html), "data-theme 속성으로 색을 가른 흔적이 있다");
// 자체 다크가 있다고 알리지 않으면 브라우저가 라이트 화면을 멋대로 어둡게 칠한다(2026-12-24 삼성 인터넷)
check("자체 다크가 있다고 브라우저에 알린다", /<meta name="color-scheme" content="light dark">/.test(html) && /color-scheme:\s*light dark\s*;/.test(rootBlock), "meta 와 :root 의 color-scheme 이 'light dark' 여야 한다");
check("화면 색은 본문을 그리기 전에 정한다", html.indexOf("applyLook(localStorage") > 0 && html.indexOf("applyLook(localStorage") < html.indexOf("<body"), "<head> 에서 applyLook 을 부르지 않으면 밝은 화면이 번쩍한다");
check("SVG 글자에 바탕색 테두리를 두르지 않는다", !/paint-order/.test(stripComments(style)), "강제 다크에서 테두리만 하얗게 남는다");

/* ══════ 2b. 덧칠 막기 ══════ */
// 삼성 인터넷은 우리 다크 화면의 바탕색도 한 번 더 어둡게 칠한다(2026-12-26 폰 사진). 그림은 건드리지 않아서
// 다크의 면마다 같은 색의 그림을 깐다. 그림의 색을 토큰과 따로 고치면 덧칠하는 폰과 아닌 폰의 색이 갈린다
const styleNC = stripComments(style);
const FILLS = ["yel", "on-yel", "bar", "bar-on", "bg", "exp", "fill", "fill-2", "gray", "inc", "ink-2", "ink-3", "panel", "pink", "solid", "thumb", "s1", "s2", "s3", "ink"];
const hexOf = (block, k) => ((block.match(new RegExp("--" + k + "\\s*:\\s*(#[0-9a-f]{6})", "i")) || [])[1] || "").toUpperCase();
const badFill = FILLS.filter(k => {
  const own = (darkBlock.match(new RegExp("--p-" + k + "\\s*:([^;]*(?:\\([^)]*\\)[^;]*)*);", "i")) || [])[1] || "";
  const src = /yel$/.test(k) ? (darkBlock.match(new RegExp("--i-" + k + "\\s*:[^\\n]*?fill='%23([0-9a-f]{6})'", "i")) || [])[1] : (own.match(/fill='%23([0-9a-f]{6})'/i) || [])[1];
  return !hexOf(darkBlock, k) || "#" + (src || "").toUpperCase() !== hexOf(darkBlock, k) || !own.includes("var(--" + k + ")");
});
check("다크의 면마다 같은 색의 그림이 깔린다", badFill.length === 0, "그림이 없거나 색이 토큰과 다르다: " + badFill.map(k => "--p-" + k).join(" "));
const urls = darkBlock.match(/url\("data:image\/svg[^"]*"\)/g) || [];
check("그 그림은 아이콘으로 오인되지 않게 크다", urls.length > 0 && urls.every(u => /width='999' height='999'/.test(u)), "작은 그림은 브라우저가 색을 뒤집는다");
// 글자 뒤만 가리는 이름표(.mc)와 브라우저가 그리는 선택 목록은 예외다
const flat = [...html.replace(/\.mc>div span\{[^}]*\}|\.inp option\{[^}]*\}/g, "").matchAll(/background(?:-color)?:\s*var\(--([a-z0-9-]+)\)/g)].map(m => m[1]).filter(k => !k.startsWith("p-"));
check("면은 --p-* 로 칠한다", flat.length === 0, "덧칠하는 폰에서 색이 바뀐다: " + [...new Set(flat)].map(k => "--" + k).join(" "));

/* ══════ 3. 금지 패턴 ══════ */
const BANNED = [
  ["backdrop-filter (유리 블러)", /backdrop-filter\s*:/g],
  ["background-clip:text (그라디언트 글자)", /background-clip\s*:\s*text/g],
  ["font-weight:900", /font-weight\s*:\s*900/g],
  ["text-transform:uppercase (한글에 무의미)", /text-transform\s*:\s*uppercase/g],
  ["linear-gradient", /linear-gradient\s*\(/g],
  ["radial-gradient (앰비언트 광원)", /radial-gradient\s*\(/g],
];
// 노란 버튼 위의 어두운 글자만 예외다 — 그라디언트가 아니라 한 색 그림으로 칠해 덧칠을 피한다(--i-on-yel)
const noInk = styleNC.replace(/[^{}]*\{[^{}]*background-image:var\(--i-on-yel\)[^{}]*\}/g, "");
for (const [name, re] of BANNED) {
  const n = (noInk.match(re) || []).length;
  check("금지 패턴 없음: " + name, n === 0, n + "건 남아 있다");
}

/* ══════ 4. 토큰 밖 생 hex 금지 ══════ */
// :root 와 다크 블록을 들어낸 나머지에 hex 가 있으면 토큰 체계를 우회한 것이다.
let rest = styleNC;
if (rootIdx >= 0) rest = rest.replace(stripComments(blockAt(style, rootIdx)), "");
if (darkIdx >= 0) rest = rest.replace(stripComments(blockAt(style, darkIdx)), "");
const strayHex = [...new Set(rest.match(/#[0-9a-fA-F]{3,8}\b/g) || [])];
check("토큰 밖에 생 hex 가 없다", strayHex.length === 0,
  "셀렉터 안에서 직접 쓴 색: " + strayHex.join(" "));

/* ══════ 4b. 옛 토큰이 인라인 스타일에 남아 있는가 ══════ */
// ⚠️ 이 검사가 없었을 때 JS 템플릿의 style="color:var(--t3)" 57건이 그대로 살아남았다.
// <style> 만 보면 안 된다 — 이 앱은 인라인 스타일을 많이 쓴다.
const LEGACY = ["--t1","--t2","--t3","--bg2","--bg3","--card","--bd","--bd2",
                "--ac","--ac2","--acg","--acg2","--g","--gb","--r","--rb",
                "--amber","--amberg","--shadow","--glow"];
const legacyFound = LEGACY.filter(t =>
  new RegExp("var\\(\\s*" + t + "\\s*\\)").test(html));
check("옛 토큰 참조가 없다 (인라인 포함)", legacyFound.length === 0,
  "아직 쓰이는 옛 토큰: " + legacyFound.join(" ") + "  — 정의가 없어 색이 상속으로 떨어진다");

/* ══════ 4c. 금지 패턴이 인라인 스타일에도 없는가 ══════ */
// <style> 밖(정적 마크업 + JS 템플릿)도 같은 규칙을 받는다.
const outside = html.slice(0, html.indexOf("<style>")) + html.slice(html.indexOf("</style>"));
for (const [name, re] of [
  ["font-weight:900", /font-weight\s*:\s*900/g],
  ["text-transform:uppercase", /text-transform\s*:\s*uppercase/g],
  ["linear-gradient", /linear-gradient\s*\(/g],
]) {
  const n = (outside.match(re) || []).length;
  check("인라인에도 금지: " + name, n === 0, n + "건 남아 있다");
}
// 골드는 브랜드에서 빠졌다 — 어디에도 남으면 안 된다
const gold = (html.match(/rgba\(\s*201\s*,\s*147\s*,\s*58/g) || []).length
           + (html.match(/#C9933A/gi) || []).length;
check("골드 잔재가 없다", gold === 0, gold + "건 (rgba(201,147,58) 또는 #C9933A)");
// 위 '생 hex' 검사는 <style> 안만 본다. 인라인 style 의 rgba(색) 은 토큰이 아니라서 다크모드를 못 따라온다.
// ⚠️ 2026-10-25까지 연말정산 설치 안내 테두리에 옛 팔레트 핑크 rgba(240,84,112) 가 살아 있었다.
// 그림자용 검정 rgba(0,0,0,a) 만 허용하고, 색이 필요하면 color-mix(… var(--토큰) …) 를 쓴다.
const strayRgba = [...outside.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)]
  .filter(m => !(m[1] === "0" && m[2] === "0" && m[3] === "0")).map(m => m[0] + ")");
check("인라인에 색 rgba 가 없다", strayRgba.length === 0,
  strayRgba.join(" ") + " — color-mix(in srgb,var(--토큰) N%,transparent) 로");

/* ══════ 5. 고아 class — 마크업이 참조하는데 CSS 에 없는 것 ══════ */
// 정적 <body> 와 JS 템플릿 문자열의 class="..." 를 모두 모은다.
// ${...} 보간이 든 값은 이름을 확정할 수 없으므로 건너뛴다.
const used = new Set();
for (const m of html.matchAll(/class="([^"]*)"/g)) {
  const v = m[1];
  if (v.includes("${") || v.includes("`")) continue;
  v.split(/\s+/).filter(Boolean).forEach(c => used.add(c));
}
const defined = new Set((styleNC.match(/\.[-_a-zA-Z][-_a-zA-Z0-9]*/g) || []).map(s => s.slice(1)));
const orphans = [...used].filter(c => !defined.has(c)).sort();
check("고아 class 가 없다", orphans.length === 0,
  orphans.length + "개: " + orphans.join(" "));

/* ══════ 6. 차트 규칙 (dataviz 계약) ══════ */
// ⚠️ 주석을 먼저 걷어낸다. '되돌리지 말 것' 류의 경고 주석에 옛 식별자를 적어두면
//    검사기가 그걸 코드로 오인한다(실제로 CAT_PALETTE 주석에 걸려 오탐이 났다).
const jsCode = js.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

// 색으로 가르는 계열은 연말정산의 신용·체크·현금영수증 셋뿐이다. 카테고리를 색으로 나누는 차트는 2026-12-24 에 없앴다
// (라이트·다크 양쪽에서 구별되는 색이 여섯 개뿐이라 카테고리가 늘면 같은 색이 두 번 나온다). 넷째 색을 만들려면 validate_palette.js 부터.
const slots = [...new Set((html.match(/--s\d+\b/g) || []))].sort();
check("계열 색은 세 개뿐이다", slots.join() === "--s1,--s2,--s3", "지금 있는 것: " + slots.join(" "));
// 막대·선의 색은 전부 CSS 변수로 쓴다 — SVG가 어두운 화면을 저절로 따라간다. 생 hex 가 하나도 없는 것이 그 증거다
const jsHex = [...new Set(jsCode.match(/#[0-9a-fA-F]{6}\b/g) || [])];
check("차트·인라인에 하드코딩 hex 가 없다", jsHex.length === 0, "남은 색: " + jsHex.join(" "));
const fills = [...jsCode.matchAll(/(?:fill|stroke)="([^"$]+)"/g)].map(m => m[1]).filter(v => !/^(var\(--|none$|currentColor$|transparent$|url\(#)/.test(v));
check("SVG의 색도 토큰만 쓴다", fills.length === 0, "토큰이 아닌 값: " + fills.join(" "));
check("캔버스를 쓰지 않는다", !/<canvas|getContext\(/.test(jsCode), "캔버스는 이미 칠한 픽셀이라 테마가 바뀌어도 옛 색으로 남는다");

/* ══════ 7. 금액의 자간 ══════ */
// 2026-12-25: 맨 위 큰 숫자가 -.045em 이라 숫자끼리 붙고 '원'과의 틈이 0.6px 뿐이었다. 금액이 들어가는 글자는 -.01em 까지만 좁힌다.
// 더 좁혀도 되는 것은 금액이 안 들어가는 제목뿐이다 — 새 이름이 여기 걸리면 금액이 들어가는 자리인지부터 볼 것
const TIGHT_OK = [".hd-t", ".s-t", ".picker-t", ".auth-t", "#balAmt::placeholder"];
const tight = [...styleNC.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => {
  const m = body.match(/letter-spacing\s*:\s*(-[\d.]+)(em|px)/);
  if (!m || (m[2] === "em" && +m[1] >= -0.01)) return [];
  return sel.split(",").map(x => x.trim()).filter(x => !TIGHT_OK.includes(x)).map(x => x + " " + m[1] + m[2]);
});
check("금액의 자간을 좁히지 않는다 (-.01em 까지)", tight.length === 0, "너무 좁다: " + tight.join(", "));
check("큰 숫자와 '원' 사이가 떨어져 있다", /\.h-v small\s*\{[^}]*margin-left\s*:\s*\.\d+em/.test(styleNC), ".h-v small 에 margin-left 가 없다");

/* ══════ 8. 글자 크기 ══════ */
// 글자 크기는 여덟 단계와 이모지(20)뿐이다 — 13·14·15·16·17 이 섞이면 무엇이 더 중요한지 안 보인다
const SCALE = [11, 12, 14, 16, 18, 20, 22, 28, 34], sizes = [...stripComments(html).matchAll(/font-size:([\d.]+)(rem|px)/g)].map(m => m[1] * (m[2] === "rem" ? 16 : 1));
const odd = [...new Set(sizes.filter(s => !SCALE.includes(s)))].sort((a, b) => a - b);
check("글자 크기가 정한 단계 안에 있다", sizes.length > 50 && !odd.length, odd.join(" ") + "px");
check("숫자 폭을 화면 전체에 고정하지 않는다", !/(^|\n)body\{[^}]*tabular-nums/.test(stripComments(style)), "문장과 달력의 1 양옆이 벌어진다");

/* ══════ 9. 문구 ══════ */
// 화면 글은 해요체 하나로 쓴다(2026-12-28). '오늘 넣어 28일'처럼 줄여 쓴 말은 무슨 뜻인지 물어야 했다.
// 주석은 '한다'체라 ㅂ받침 + '니다'가 파일에 있으면 화면 글이다
const formal = [...html.matchAll(/[^"'`>\n]{0,12}([가-힣])니다/g)].filter(m => (m[1].charCodeAt(0) - 0xAC00) % 28 === 17).map(m => m[0]);
check("화면 글이 해요체다 (합니다체가 없다)", !formal.length, formal.join(" / "));
const vague = ["오늘 넣어", "견줬어요", "넘쳐요`", "을(를)", "(이)가", "다음달 ", "아이콘 →"].filter(w => stripComments(html).includes(w));
check("뜻이 흐린 줄임말과 '을(를)'이 없다", !vague.length, vague.join(" / "));
// 이름 자리(${…}) 뒤의 '를·가·는·와'는 받침이 있는 이름이 오면 틀린다('결제수단를'). 금액은 늘 '원'으로 끝나 '을·이·은'이 맞다
const josa = [...stripComments(js).matchAll(/\$\{[^{}]*\}(?:<\/b>)?(?:를|가|는|와)(?=[ .,?<`"])/g)].map(m => m[0]);
check("이름 뒤에 받침을 타는 조사를 붙이지 않는다", !josa.length, josa.join(" / "));
const dash = [...js.matchAll(/(?:toast|alert|confirm|empty)\([^;\n]*? — /g)].map(m => m[0].slice(0, 40));
check("알림 글을 줄표로 잇지 않는다", !dash.length, dash.join(" / "));

/* ══════ 결과 ══════ */
console.log("");
oks.forEach(s => console.log("  PASS  " + s));
fails.forEach(s => console.log("  FAIL  " + s));
console.log("");
if (fails.length) {
  console.log("  " + fails.length + " FAILED  /  " + oks.length + " passed");
  process.exit(1);
}
console.log("  ALL PASS  (" + oks.length + ")");
