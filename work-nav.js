/* 작업 페이지 6곳(작업일정 · 인력 · 공구 · 자재소모 · 자재청구 · 자재분석) 사이를 한 번에 오가는 바로가기 줄.
   휴대폰에서는 3개씩 두 줄.
   <header> 바로 아래에 끼워 넣고, 지금 보고 있는 페이지는 강조한다. */
(() => {
  const LINKS = [
    ["gantt.html", "작업일정"],
    ["people.html", "인력"],
    ["tools.html", "공구"],
    ["remove_list.html", "자재소모"],
    ["material_request.html", "자재청구"],
    ["analytics.html", "전체분석"],
    ["nsn.html", "NSN 조회"],
    ["schedule-ai.html", "✈ 일정 AI 시연"],
  ];
  const here = location.pathname.split("/").pop() || "index.html";
  const nav = document.createElement("nav");
  nav.className = "work-nav";
  nav.setAttribute("aria-label", "작업 바로가기");
  nav.innerHTML = LINKS.map(([href, label]) =>
    `<a href="${href}"${href === here ? ' class="is-on" aria-current="page"' : ""}>${label}</a>`).join("");
  nav.lastElementChild.style.gridColumn = "2 / -1"; // 휴대폰 3칸 격자에서 마지막 줄의 남은 두 칸을 채움
  const header = document.querySelector("header");
  if (header) header.after(nav); else document.body.prepend(nav);
})();
