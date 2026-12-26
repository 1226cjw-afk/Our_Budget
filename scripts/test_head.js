// <head> 검사 — 첫 화면 앞에 줄을 서는 것이 없는가 (브라우저 없이 소스만 본다, 1초).
//
//   node C:\Users\1226c\Projects\Our_Budget\scripts\test_head.js [파일]
//
// 순서 하나, 속성 하나만 어긋나도 앱은 멀쩡히 돌면서 첫 화면만 늦어진다 — 눈으로는 안 보이는 회귀라 소스로 잡는다.
const fs = require("fs");
const path = require("path");

// 인자로 다른 파일을 줄 수 있다 — 일부러 깨뜨린 사본에 대고 FAIL이 나는지 확인하는 용도
const SRC = process.argv[2] || path.join(__dirname, "..", "public", "index.html");
const html = fs.readFileSync(SRC, "utf8");
let fails = 0;
const ok = (name, cond, note) => {
  if (!cond) fails++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${!cond && note ? "  — " + note : ""}`);
};

// 차트 라이브러리는 2026-12-24 에 없앴다(막대와 선을 SVG로 직접 그린다). 72KB가 첫 DB 요청 앞에 서 있던 적이 있다
ok("바깥에서 받는 스크립트는 supabase-js 하나뿐이다", (html.match(/<script[^>]*\ssrc=/g) || []).length === 1 && !/createElement\(["']script["']\)/.test(html),
   "새 라이브러리가 첫 화면이나 탭 진입을 기다리게 만든다");
ok("supabase-js는 여전히 defer로 <head>에 있다",
   /<script defer src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2[^"]*">/.test(html));
// 범위 버전(@2·무버전)은 jsdelivr 캐시가 7일이고 새 버전이 테스트 없이 자동 적용된다.
// 정확한 버전은 1년 immutable (2026-10-05 실측)
ok("supabase-js가 정확한 버전으로 고정돼 있다",
   /<script defer src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@\d+\.\d+\.\d+">/.test(html),
   "범위 버전은 주 1회 첫 화면 경로에서 다시 받고, 메이저 안 업데이트가 몰래 적용된다");
ok("DB에 preconnect가 걸려 있다",
   /rel="preconnect"[^>]*supabase\.co/.test(html),
   "첫 쿼리가 DNS+TCP+TLS(~290ms)를 그 자리에서 치른다");
{
  // 네트워크 태그가 26KB짜리 apple-touch-icon보다 앞에 있어야 preload 스캐너가 일찍 발견한다
  // 주석에도 'apple-touch-icon'이 나오므로 태그 자체를 앵커로 쓴다 (문자열 앵커의 우연한 통과 방지)
  const icon = html.indexOf('rel="apple-touch-icon"');
  const pre  = html.indexOf('rel="preconnect"');
  const sb   = html.indexOf("npm/@supabase/supabase-js@2");
  const font = html.indexOf("pretendardvariable-dynamic-subset");
  ok("preconnect·폰트·supabase-js가 아이콘 data URI보다 앞",
     pre > 0 && pre < icon && sb < icon && font > 0 && font < icon,
     `icon@${icon} / preconnect@${pre} / supabase-js@${sb} / font@${font}`);
}
{
  // 폰트 CSS가 렌더 블로킹으로 되돌아갔는가.
  // 화면 겉모습에만 쓰는 리소스가 첫 픽셀 앞에 줄을 선다.
  // 2026-08-30 교대 A/B(N=6, 4G+CPU4배): 비블로킹으로 FCP -444ms · DCL -268ms.
  const tags = (html.replace(/<noscript>.*?<\/noscript>/g,"").match(/<link[^>]*pretendardvariable-dynamic-subset[^>]*>/g) || []);
  const bad = tags.filter(t => !/media=["']print["']/.test(t) || !/onload=["'][^"']*media\s*=\s*['"]all['"]/.test(t));
  ok("폰트 CSS가 렌더 블로킹이 아니다", tags.length === 1 && !bad.length, `첫 픽셀이 jsdelivr 왕복 뒤로 밀린다\n     ${tags.length}개, 블로킹: ${bad.join(" ")}`);
  ok("폰트 버전이 정확히 고정돼 있다", tags.every(t => /@v\d+\.\d+\.\d+\//.test(t)), "범위 URL 은 캐시가 7일이다");
  ok("스크립트 꺼진 브라우저용 <noscript> 폴백이 있다",
     /<noscript>\s*<link[^>]*pretendardvariable-dynamic-subset[^>]*rel="stylesheet"[^>]*>/.test(html),
     "onload가 안 도는 환경에서 폰트가 영영 안 걸린다");
  // 2026-12-27: 큰 제목과 본문의 글꼴이 달라 어수선하다는 말을 듣고 하나로 줄였다
  ok("글꼴은 하나다", !/fontsource|Black Han|IBM Plex/.test(html), "다른 글꼴이 남아 있다");
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
