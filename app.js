import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { authReady } from "./auth-ready.js?v=20261130";
import {
  getDatabase,
  ref,
  push,
  onValue,
  update,
  remove,
  set,
  get,
  query,
  orderByChild,
  equalTo
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { isOpen as orderOpen, timeText } from "./order-core.js?v=20261216d";
import { watchNewRequests } from "./matreq-notify.js?v=20261129";

const whenDomReady = fn => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn) : fn());

const firebaseConfig = {
  apiKey: "AIzaSyBsOQMj6GTx1GVJVqjurZGlk0c1v1MjNOk",
  authDomain: "board-sheet-metal.firebaseapp.com",
  databaseURL: "https://board-sheet-metal-default-rtdb.firebaseio.com",
  projectId: "board-sheet-metal",
  storageBucket: "board-sheet-metal.firebasestorage.app",
  messagingSenderId: "300454183349",
  appId: "1:300454183349:web:7a5e681d9c6c1f7b5999fc"
};

const app = initializeApp(firebaseConfig);
const fbUser = await authReady(app);   // DB 쓰기 전에 Firebase 익명 로그인 (규칙 auth != null 대비)
const db = getDatabase(app);
const notesRef = ref(db, "notes");
const usersRef = ref(db, "users");
const logsRef = ref(db, "logs");
const dutyRef = ref(db, "duty");

const board = document.getElementById("board");
const usernameDiv = document.getElementById("username");

let username = localStorage.getItem("username");

// 로그인 확인
if (!username) {
  window.location.href = "auth.html";
}

usernameDiv.innerText = username;

/* 로그아웃 함수 */
async function handleLogout() {
  // NSN 조회 권한 회수 (로그아웃하면 이 기기로는 인증키를 읽을 수 없음)
  if (fbUser) { try { await remove(ref(db, "nsnAccess/" + fbUser.uid)); } catch (e) { console.warn("NSN 권한 회수 실패:", e); } }
  try {
    // 로그아웃 로그 기록
    const newLogRef = ref(db, `logs/${Date.now()}`);
    await set(newLogRef, {
      user: username,
      action: 'LOGOUT',
      timestamp: Date.now()
    });
    
    localStorage.removeItem('username');
    window.location.href = 'auth.html';
  } catch (error) {
    console.error('로그아웃 오류:', error);
    localStorage.removeItem('username');
    window.location.href = 'auth.html';
  }
}

window.handleLogout = handleLogout;

/* 로그 기록 함수 */
async function recordLog(action, details = {}) {
  try {
    const newLogRef = ref(db, `logs/${Date.now()}`);
    await set(newLogRef, {
      user: username,
      action: action,
      details: details,
      timestamp: Date.now()
    });
  } catch (error) {
    console.error('로그 기록 오류:', error);
  }
}

/* 화면에 끼워 넣는 글자 안전 처리 (이름에 < 가 있거나 본문에 </textarea> 가 들어가도 깨지지 않게) */
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* 이름별 스티커 색 (tokens.css 의 8색 중 하나로 고정 배정) */
const NOTE_COLORS = ["blue", "cyan", "teal", "green", "yellow", "orange", "pink", "purple"];
function colorFromName(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return NOTE_COLORS[Math.abs(hash) % NOTE_COLORS.length];
}

/* 선 아이콘 (SVG를 직접 넣어 외부 파일 없이 동작) */
const ICON_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const ICONS = {
  pin: `<svg ${ICON_ATTRS}><path d="M9 4h6l-1 6 3 4H7l3-4-1-6z"/><path d="M12 14v6"/></svg>`,
  pinned: `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6l-1 6 3 4H7l3-4-1-6z"/><path d="M12 14v6"/></svg>`,
  close: `<svg ${ICON_ATTRS}><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  like: `<svg ${ICON_ATTRS}><path d="M7 11v9H4v-9h3z"/><path d="M7 11l4-7c1.5 0 2.5 1 2.5 2.5V10h5a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 17.3 20H7"/></svg>`
};

/* 스티커 추가 (한 명당 최대 2개) */
const MAX_NOTES_PER_USER = 2;
window.addNote = async () => {
  try {
    const snap = await get(notesRef);
    const data = snap.val() || {};
    const myCount = Object.values(data).filter(n => n && n.user === username).length;
    if (myCount >= MAX_NOTES_PER_USER) {
      alert(`스티커는 한 명당 최대 ${MAX_NOTES_PER_USER}개까지만 만들 수 있습니다.`);
      return;
    }
    const newNoteRef = await push(notesRef, {
      user: username,
      text: "",
      vote: 0,
      voters: {},
      pin: false,
      createdAt: Date.now()
    });
    recordLog('CREATE_NOTE', { noteId: newNoteRef.key });
  } catch (error) {
    console.error('스티커 추가 오류:', error);
    alert('스티커 추가 중 오류가 발생했습니다: ' + error.message);
  }
};

/* 전체 삭제 (고정된 스티커 제외, 관리자만 가능) */
window.deleteAll = async () => {
  // 관리자 확인
  if (username !== 'admin') {
    alert('이 작업은 관리자만 수행할 수 있습니다.');
    return;
  }
  
  if (confirm("정말로 모든 스티커를 삭제하시겠습니까?\n(고정된 스티커는 삭제되지 않습니다)")) {
    try {
      board.innerHTML = "<div style='grid-column: 1/-1; text-align: center; padding: 50px;'>삭제 중...</div>";
      
      // 현재 데이터 조회
      const notesSnapshot = await get(notesRef);
      const data = notesSnapshot.val();
      
      if (!data) {
        alert("삭제할 스티커가 없습니다.");
        recordLog('DELETE_ALL', { success: true, deletedCount: 0 });
        location.reload();
        return;
      }
      
      // 고정되지 않은 스티커만 삭제
      const updates = {};
      let deleteCount = 0;
      
      for (const key in data) {
        if (!data[key].pin) {
          updates[key] = null;
          deleteCount++;
        }
      }
      
      // 삭제할 항목이 있으면 업데이트 수행
      if (deleteCount > 0) {
        await update(notesRef, updates);
        alert(`${deleteCount}개의 스티커가 삭제되었습니다.`);
        recordLog('DELETE_ALL', { success: true, deletedCount: deleteCount });
      } else {
        alert("삭제할 스티커가 없습니다. (모든 스티커가 고정되어 있습니다)");
        recordLog('DELETE_ALL', { success: true, deletedCount: 0 });
      }
      
      // 페이지 새로고침
      setTimeout(() => {
        location.reload();
      }, 300);
    } catch (error) {
      console.error("삭제 실패:", error);
      alert("삭제 중 오류가 발생했습니다: " + error.message);
      recordLog('DELETE_ALL', { success: false, reason: error.message });
      location.reload();
    }
  }
};

/* 데이터 로딩 및 표시 */
onValue(notesRef, (snap) => {
  const data = snap.val();

  // 본인 스티커 개수에 따라 '스티커 추가' 버튼 상태 갱신 (최대 2개)
  const addNoteBtn = document.getElementById("addNoteBtn");
  if (addNoteBtn) {
    const myCount = data ? Object.values(data).filter(n => n && n.user === username).length : 0;
    const reached = myCount >= MAX_NOTES_PER_USER;
    addNoteBtn.disabled = reached;
    addNoteBtn.style.opacity = reached ? "0.5" : "";
    addNoteBtn.title = reached ? `스티커는 한 명당 최대 ${MAX_NOTES_PER_USER}개까지입니다` : "";
  }

  if (!data) {
    board.innerHTML = "<div class='board-empty'><p>스티커가 없습니다.</p><button class='nav-btn accent' id='emptyAddBtn'>+ 스티커</button></div>";
    document.getElementById("emptyAddBtn").onclick = window.addNote;
    return;
  }

  board.innerHTML = "";
  let notes = [];
  for (const key in data) {
    notes.push({
      id: key,
      ...data[key]
    });
  }

  /* 정렬 로직 */
  notes.sort((a, b) => {
    const isMineA = a.user === username;
    const isMineB = b.user === username;
    if (isMineA && !isMineB) return -1;
    if (!isMineA && isMineB) return 1;
    if (a.pin && !b.pin) return -1;
    if (!a.pin && b.pin) return 1;
    return (b.vote || 0) - (a.vote || 0);
  });

  notes.forEach(n => {
    const note = document.createElement("div");
    note.className = "note";
    if (n.user === username) note.classList.add("mine");
    note.classList.add("note-" + colorFromName(n.user));
    
    note.innerHTML = `
      <div class="note-header">
        <div class="note-meta">
          <b>${esc(n.user)}</b>
          ${n.pin ? '<span class="pin-tag">고정</span>' : ''}
        </div>
        <div class="note-actions">
          <button class="action-btn pin-btn${n.pin ? ' pinned' : ''}" title="${n.pin ? '고정 해제' : '고정'}" aria-label="${n.pin ? '고정 해제' : '고정'}">${n.pin ? ICONS.pinned : ICONS.pin}</button>
          <button class="action-btn delete-btn" title="삭제" aria-label="삭제">${ICONS.close}</button>
        </div>
      </div>
      <textarea placeholder="내용을 입력하세요...">${esc(n.text)}</textarea>
      <div class="note-footer">
        <div class="vote-badge${n.voters && n.voters[username] ? ' voted' : ''}" title="${n.voters && n.voters[username] ? '좋아요 취소' : '좋아요'}">${ICONS.like}<span>${n.vote || 0}</span></div>
      </div>
    `;
    board.appendChild(note);

    const textarea = note.querySelector("textarea");
    autoResize(textarea);

    // 작성자만 수정 가능
    if (n.user !== username) {
      textarea.disabled = true;
      textarea.style.cursor = 'not-allowed';
      textarea.title = '작성자만 수정할 수 있습니다.';
    } else {
      textarea.onblur = () => {
        if (n.text !== textarea.value) {
          update(ref(db, "notes/" + n.id), {
            text: textarea.value
          });
          recordLog('UPDATE_NOTE', { noteId: n.id, oldText: n.text, newText: textarea.value });
        }
      };
    }

    note.querySelector(".vote-badge").onclick = () => {
      // 좋아요는 한 사람당 한 번. 이미 눌렀으면 다시 눌러 취소(토글).
      const voters = { ...(n.voters || {}) };
      if (voters[username]) {
        delete voters[username];
        update(ref(db, "notes/" + n.id), {
          vote: Math.max(0, (n.vote || 0) - 1),
          voters: voters
        });
        recordLog('VOTE_CANCEL', { noteId: n.id });
      } else {
        voters[username] = true;
        update(ref(db, "notes/" + n.id), {
          vote: (n.vote || 0) + 1,
          voters: voters
        });
        recordLog('VOTE', { noteId: n.id });
      }
    };

    note.querySelector(".pin-btn").onclick = () => {
      update(ref(db, "notes/" + n.id), {
        pin: !n.pin
      });
      recordLog('PIN_NOTE', { noteId: n.id, pinned: !n.pin });
    };

    note.querySelector(".delete-btn").onclick = () => {
      if (n.pin) {
        alert("고정된 스티커는 삭제할 수 없습니다.\n먼저 고정을 풀어주세요.");
        return;
      }
      
      // 작성자 또는 관리자만 삭제 가능
      if (n.user !== username && username !== 'admin') {
        alert("본인이 작성한 스티커만 삭제할 수 있습니다.");
        return;
      }
      
      if (confirm("이 스티커를 삭제할까요?")) {
        remove(ref(db, "notes/" + n.id));
        recordLog('DELETE_NOTE', { noteId: n.id, author: n.user, text: n.text });
      }
    };
  });
});

function autoResize(el) {
  el.style.height = "auto";
  el.style.height = el.scrollHeight + "px";
}

// 위에서 익명 로그인을 기다리는(await) 동안 DOMContentLoaded 가 이미 지나갔을 수 있으므로
// 이미 준비됐으면 바로 실행합니다 (안 그러면 더보기 메뉴·사역표 등이 연결되지 않음)
whenDomReady(() => {
  const addNoteBtn = document.getElementById("addNoteBtn");
  const deleteAllBtn = document.getElementById("deleteAllBtn");
  const infoBtn = document.getElementById("infoBtn");
  const logsBtn = document.getElementById("logsBtn");
  const huckViewBtn = document.getElementById("huckViewBtn");
  const dutyViewBtn = document.getElementById("dutyViewBtn");
  const gameBtn = document.getElementById("gameBtn");
  const logoutBtnEl = document.getElementById("logoutBtn");

  if (addNoteBtn) addNoteBtn.onclick = window.addNote;
  if (deleteAllBtn) deleteAllBtn.onclick = window.deleteAll;
  if (logoutBtnEl) logoutBtnEl.onclick = handleLogout;
  if (infoBtn) {
    infoBtn.onclick = () => {
      window.location.href = "info.html";
    };
  }
  if (huckViewBtn) {
    huckViewBtn.onclick = () => {
      window.location.href = "pdf_viewer.html";
    };
  }
  if (dutyViewBtn) {
    dutyViewBtn.onclick = () => {
      window.location.href = "duty_roster.html";
    };
  }
  if (gameBtn) {
    gameBtn.onclick = () => {
      window.location.href = "takryu.html";
    };
  }

  // 관리자(admin)만 로그 조회 버튼 표시
  if (logsBtn && username === 'admin') {
    logsBtn.style.display = 'block';
    logsBtn.onclick = () => {
      window.location.href = "logs.html";
    };
  }

  // 관리자(admin)만 회원 관리 버튼 표시
  const usersBtn = document.getElementById("usersBtn");
  if (usersBtn && username === 'admin') {
    usersBtn.style.display = 'block';
    usersBtn.onclick = () => {
      window.location.href = "admin.html";
    };
  }

  // 헤더 드롭다운 메뉴 토글
  // 헤더에는 '스티커 추가' 버튼과 더보기(⋯) 하나만 두고 나머지는 모두 더보기 안으로 모았다.
  const menus = [
    { btn: "moreMenuBtn", menu: "moreMenu" }
  ];

  menus.forEach(({ btn, menu }) => {
    const btnEl = document.getElementById(btn);
    const menuEl = document.getElementById(menu);
    if (!btnEl || !menuEl) return;
    btnEl.onclick = (e) => {
      e.stopPropagation();
      const isOpen = menuEl.classList.contains("open");
      document.querySelectorAll(".dropdown").forEach(d => d.classList.remove("open"));
      if (!isOpen) menuEl.classList.add("open");
    };
    menuEl.onclick = (e) => e.stopPropagation();
  });

  document.addEventListener("click", () => {
    document.querySelectorAll(".dropdown").forEach(d => d.classList.remove("open"));
  });

  // 현재 사역 순번 표시 (더보기 메뉴 상단)
  const dutyCurrentName = document.getElementById("dutyCurrentName");
  onValue(dutyRef, (snap) => {
    const data = snap.val();
    const members = (data && data.members) || [];
    const currentIndex = (data && data.currentIndex) || 0;
    const currentName = members[currentIndex]?.name || "미설정";
    if (dutyCurrentName) dutyCurrentName.textContent = currentName;
  });

  // 자재청구 미처리 건수 배지 (탭 줄) — FMS · IR · B/S 로 처리되지 않은 청구
  const matReqBadge = document.getElementById("matReqBadge");
  // 미처리(pending) 청구만 받아서 셉니다 — 전체를 받지 않아 데이터 사용량이 늘지 않음 (규칙 .indexOn: status)
  onValue(query(ref(db, "materialRequests/items"), orderByChild("status"), equalTo("pending")), (snap) => {
    const open = Object.keys(snap.val() || {}).length;
    if (!matReqBadge) return;
    matReqBadge.textContent = open;
    matReqBadge.hidden = open === 0;
  });

  // 단체주문: 진행 중이면 마감 시각을 배지로 (규칙 게시 전에는 조용히 숨김)
  const orderBadge = document.getElementById("orderBadge");
  let orderInfo = null, timeOffset = 0;
  const drawOrder = () => {
    if (!orderBadge) return;
    const now = Date.now() + timeOffset, on = orderOpen(orderInfo, now);
    orderBadge.hidden = !on;
    if (on) {
      const t = timeText(orderInfo.closeAt, now);
      orderBadge.textContent = t.split(" ")[0];            // 오늘이면 시각, 다른 날이면 날짜만
      orderBadge.setAttribute("aria-label", t + " 마감");
    }
  };
  onValue(ref(db, ".info/serverTimeOffset"), (snap) => { timeOffset = snap.val() || 0; drawOrder(); });
  onValue(ref(db, "order/info"), (snap) => { orderInfo = snap.val(); drawOrder(); }, () => {});
  setInterval(drawOrder, 30000);

  // 자재청구 담당자에게 새 청구 폰 알림 (권한은 자재청구 페이지의 '알림 켜기'에서)
  watchNewRequests(db, username);
});
