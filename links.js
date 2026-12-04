/*
 * 조달자료 — 대문 2층 '조달자료' 탭의 링크 게시판.
 * 누구나 링크를 올리고(올린 사람 이름은 자동), 올린 사람과 관리자만 고치거나 지울 수 있습니다.
 * 저장 위치: links/{id} = { title, url, memo, cat(분류), author, createdAt, updatedAt }
 * 탭 전환(보이기·숨기기)은 notice.js 의 setTab 이 맡습니다.
 */
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { authReady } from "./auth-ready.js?v=20261130";
import { getDatabase, ref, push, onValue, update, remove, set } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBsOQMj6GTx1GVJVqjurZGlk0c1v1MjNOk",
  authDomain: "board-sheet-metal.firebaseapp.com",
  databaseURL: "https://board-sheet-metal-default-rtdb.firebaseio.com",
  projectId: "board-sheet-metal",
  storageBucket: "board-sheet-metal.firebasestorage.app",
  messagingSenderId: "300454183349",
  appId: "1:300454183349:web:7a5e681d9c6c1f7b5999fc"
};
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
await authReady(app);
const db = getDatabase(app);

const username = localStorage.getItem("username");
const isAdmin = username === "admin";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad2 = n => String(n).padStart(2, "0");
const when = ts => {
  if (!ts) return "";
  const d = new Date(ts), now = new Date();
  const same = d.toDateString() === now.toDateString();
  return same ? `오늘 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
    : `${d.getFullYear() !== now.getFullYear() ? d.getFullYear() + "년 " : ""}${d.getMonth() + 1}월 ${d.getDate()}일`;
};
const host = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return url; } };
const NEW_MS = 3 * 864e5;                              // 3일 안에 올라온 글은 '새 글'
export const CATS = ["카탈로그", "견적", "사무용품", "기타"];   // 예전 분류(규격서·공문)로 올라온 글은 기타로 보임
let catOn = "전체";

let links = {};
let editing = null;                                    // 고치는 중인 id (null = 새로 올리기)

async function recordLog(action, details = {}) {
  try { await set(ref(db, "logs/" + Date.now()), { user: username, action, details, timestamp: Date.now() }); } catch (e) {}
}

/* ── 목록 ── */
function render() {
  const q = ($("linkSearch").value || "").trim().toLowerCase();
  const all = Object.entries(links).map(([id, l]) => ({ id, ...l })).filter(l => l && l.url)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const catOf = l => CATS.includes(l.cat) ? l.cat : "기타";
  // 분류 버튼 (건수 포함)
  const cnt = { 전체: all.length }; for (const c of CATS) cnt[c] = 0; for (const l of all) cnt[catOf(l)]++;
  $("linkFilter").innerHTML = ["전체", ...CATS].map(c =>
    `<button class="lk-chip${c === catOn ? " on" : ""}" data-cat="${c}">${c}<i>${cnt[c]}</i></button>`).join("");
  $("linkFilter").querySelectorAll("[data-cat]").forEach(b => b.onclick = () => { catOn = b.dataset.cat; try { localStorage.setItem("linkCat", catOn); } catch (e) {} $("linkList").scrollTop = 0; render(); });
  const inCat = catOn === "전체" ? all : all.filter(l => catOf(l) === catOn);
  const list = q ? inCat.filter(l => `${l.title} ${l.memo || ""} ${l.author} ${host(l.url)} ${catOf(l)}`.toLowerCase().includes(q)) : inCat;
  $("linkCount").textContent = list.length === all.length ? `${all.length}건` : `${list.length} / ${all.length}건`;
  if (!list.length) {
    $("linkList").innerHTML = `<div class="empty-msg">${q || catOn !== "전체" ? "이 조건에 맞는 자료가 없습니다." : "아직 올라온 조달자료가 없습니다.<br>오른쪽 위 [+ 자료]로 링크를 올려 주세요."}</div>`;
    return;
  }
  const now = Date.now();
  $("linkList").innerHTML = list.map(l => {
    const mine = l.author === username || isAdmin;
    return `<article class="lk" data-id="${esc(l.id)}">
      <div class="lk-top">
        <span class="lk-cat" data-c="${esc(catOf(l))}">${esc(catOf(l))}</span>
        ${now - (l.createdAt || 0) < NEW_MS ? '<span class="badge new">새 글</span>' : ""}
        <a class="lk-title" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title)}</a>
      </div>
      <div class="lk-host">${esc(host(l.url))}</div>
      ${l.memo ? `<p class="lk-memo">${esc(l.memo)}</p>` : ""}
      <div class="lk-meta"><b>${esc(l.author)}</b><span>${when(l.createdAt)}${l.updatedAt && l.updatedAt - l.createdAt > 60000 ? " · 수정됨" : ""}</span>
        <span class="grow"></span>
        <button class="link-btn" data-copy="${esc(l.id)}">주소 복사</button>
        ${mine ? `<button class="link-btn" data-edit="${esc(l.id)}">고치기</button>` : ""}
      </div>
    </article>`;
  }).join("");
  $("linkList").querySelectorAll("[data-edit]").forEach(b => b.onclick = () => openDlg(b.dataset.edit));
  $("linkList").querySelectorAll("[data-copy]").forEach(b => b.onclick = async () => {
    const l = links[b.dataset.copy];
    try { await navigator.clipboard.writeText(l.url); b.textContent = "복사됨"; } catch (e) { prompt("주소를 길게 눌러 복사하세요", l.url); }
    setTimeout(() => { b.textContent = "주소 복사"; }, 1500);
  });
}

/* ── 올리기 · 고치기 ── */
function openDlg(id) {
  editing = id;
  const l = id ? links[id] : null;
  $("linkDlgTitle").textContent = l ? "조달자료 고치기" : "조달자료 올리기";
  $("lUrl").value = l ? l.url : "";
  $("lTitle").value = l ? l.title : "";
  $("lMemo").value = l ? (l.memo || "") : "";
  const c = l ? (CATS.includes(l.cat) ? l.cat : "기타") : (catOn !== "전체" ? catOn : "기타");   // 보고 있던 분류가 기본
  document.querySelectorAll('input[name="lCat"]').forEach(r => { r.checked = r.value === c; });
  $("lWho").textContent = `올린 사람: ${l ? l.author : username} (자동)`;
  $("linkDelete").hidden = !l;
  $("linkForm").querySelector('button[value="ok"]').textContent = l ? "저장" : "올리기";
  $("linkDlg").showModal();
  setTimeout(() => $(l ? "lTitle" : "lUrl").focus(), 50);
}

function normUrl(v) {
  v = (v || "").trim();
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.href : ""; } catch (e) { return ""; }
}

$("linkForm").addEventListener("submit", async e => {
  const btn = e.submitter;
  if (!btn || btn.value !== "ok") return;                 // 취소는 그냥 닫기
  e.preventDefault();
  const url = normUrl($("lUrl").value);
  if (!url || url.length > 500) { alert("링크 주소를 확인해 주세요 (http:// 또는 https://)"); return; }
  const title = ($("lTitle").value.trim() || host(url)).slice(0, 60);
  const memo = $("lMemo").value.trim().slice(0, 200);
  const cat = (document.querySelector('input[name="lCat"]:checked') || {}).value || "기타";
  const now = Date.now();
  try {
    if (editing) {
      await update(ref(db, "links/" + editing), { title, url, memo, cat, updatedAt: now });
      recordLog("LINK_UPDATE", { id: editing, title });
    } else {
      const r = await push(ref(db, "links"), { title, url, memo, cat, author: username, createdAt: now, updatedAt: now });
      recordLog("LINK_ADD", { id: r.key, title });
      $("linkSearch").value = "";
      $("linkList").scrollTop = 0;                         // 새 글은 맨 위
    }
    $("linkDlg").close();
  } catch (err) {
    alert("저장하지 못했습니다: " + err.message + "\n\n(Firebase 규칙에 links 경로가 게시됐는지 확인해 주세요.)");
  }
});

$("linkDelete").onclick = async () => {
  if (!editing || !confirm("이 자료를 지울까요?")) return;
  try {
    const t = links[editing]?.title;
    await remove(ref(db, "links/" + editing));
    recordLog("LINK_DELETE", { id: editing, title: t });
    $("linkDlg").close();
  } catch (e) { alert("지우지 못했습니다: " + e.message); }
};

/* ── 연결 ── */
try { const c = localStorage.getItem("linkCat"); if (c === "전체" || CATS.includes(c)) catOn = c; } catch (e) {}
if (username) {
  $("addLinkBtn").onclick = () => openDlg(null);
  $("linkSearch").addEventListener("input", render);
  onValue(ref(db, "links"), snap => { links = snap.val() || {}; render(); },
    e => { console.error("조달자료 읽기 오류:", e); $("linkList").innerHTML = '<div class="empty-msg">조달자료를 읽지 못했습니다. Firebase 규칙(links) 게시를 확인해 주세요.</div>'; });
}
