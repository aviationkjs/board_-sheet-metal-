/*
 * 로그인 확인 — 대문(index.html)과 로그인 화면(auth.html)을 뺀 모든 페이지가 <head> 맨 앞에서 불러 씁니다.
 * 로그인 정보(localStorage 의 username)가 없으면 화면을 그리기 전에 바로 대문으로 보냅니다.
 * (대문은 로그인이 안 되어 있으면 다시 로그인 화면으로 보냅니다.)
 */
(function () {
  try {
    if (!localStorage.getItem("username")) location.replace("index.html");
  } catch (e) {
    location.replace("index.html");
  }
})();
