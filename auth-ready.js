/*
 * Firebase 익명 인증 준비 — 데이터베이스를 쓰는 모든 페이지가 DB 호출 전에 await authReady(app) 합니다.
 *
 * 화면의 아이디 + PIN 로그인은 그대로 두고, 앱이 Firebase 에 "로그인한 기기"로 보이게만 합니다.
 * 그래야 데이터베이스 규칙을 'auth != null'(로그인한 앱만 읽고 쓰기)로 바꿔도 앱이 멈추지 않습니다.
 *
 * 콘솔에서 익명 로그인을 아직 켜지 않았거나 네트워크가 느려도 앱이 멈추지 않도록
 * 실패하면 경고만 남기고 넘어가며, 최대 6초만 기다립니다. (지금 규칙에서는 결과와 상관없이 그대로 동작)
 */
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

const waits = new WeakMap();

export function authReady(app, ms = 6000) {
  if (waits.has(app)) return waits.get(app);
  const signIn = (async () => {
    try {
      const auth = getAuth(app);
      await auth.authStateReady();                 // 이 기기에 저장된 로그인부터 확인
      if (!auth.currentUser) await signInAnonymously(auth);
      return auth.currentUser;
    } catch (e) {
      console.warn("[auth] 익명 로그인 건너뜀:", (e && e.code) || e);
      return null;
    }
  })();
  const timeout = new Promise(res => setTimeout(() => res(null), ms));
  const p = Promise.race([signIn, timeout]);
  waits.set(app, p);
  return p;
}
