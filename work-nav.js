/* 작업 페이지(자재소모 · 자재청구 · 자재분석 · 작업일정) 사이를 한 번에 오가는 바로가기 줄.
   <header> 바로 아래에 끼워 넣고, 지금 보고 있는 페이지는 강조한다. */
(() => {
  const LINKS = [
    ["remove_list.html", "자재소모"],
    ["material_request.html", "자재청구"],
    ["analytics.html", "자재분석"],
    ["gantt.html", "작업일정"],
  ];
  const here = location.pathname.split("/").pop() || "index.html";
  const nav = document.createElement("nav");
  nav.className = "work-nav";
  nav.setAttribute("aria-label", "작업 바로가기");
  nav.innerHTML = LINKS.map(([href, label]) =>
    `<a href="${href}"${href === here ? ' class="is-on" aria-current="page"' : ""}>${label}</a>`).join("");
  const header = document.querySelector("header");
  if (header) header.after(nav); else document.body.prepend(nav);
})();
