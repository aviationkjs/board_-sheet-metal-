// 부드러운 전환: 새 HTML을 통째로 갈아끼우지 않고, 같은 막대·점·칸은 그대로 두고 값만 0.4초 동안 옮깁니다.
// data-k 가 같은 요소끼리 짝을 짓고(없으면 순서+태그), 숫자 속성(x, y, width, r, d 의 숫자들 …)을 보간합니다.
// 휴대폰 '동작 줄이기'가 켜져 있으면 바로 바꿉니다.

const DUR = 400;
const NUM_ATTRS = ["x", "y", "width", "height", "cx", "cy", "r", "x1", "x2", "y1", "y2", "opacity", "fill-opacity", "stroke-opacity", "stroke-dashoffset"];
const reduce = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };
const ease = t => 1 - Math.pow(1 - t, 3);

let jobs = new Map();          // el -> [{attr, from, to}] (to 는 숫자 또는 숫자 배열(d, dasharray))
let raf = 0, t0 = 0;

const nums = s => (String(s).match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
function fill(template, values) { let i = 0; return template.replace(/-?\d*\.?\d+(?:e-?\d+)?/g, () => +values[i++].toFixed(2)); }

function tween(el, attr, from, to) {
  if (from === to) return;
  if (attr === "d" || attr === "stroke-dasharray" || attr === "transform") {
    const a = nums(from), b = nums(to);
    if (!from || a.length !== b.length) { el.setAttribute(attr, to); return; }
    (jobs.get(el) || jobs.set(el, []).get(el)).push({ attr, a, b, tpl: to });
  } else {
    const a = parseFloat(from), b = parseFloat(to);
    if (!isFinite(a) || !isFinite(b)) { el.setAttribute(attr, to); return; }
    (jobs.get(el) || jobs.set(el, []).get(el)).push({ attr, a: [a], b: [b] });
  }
  el.setAttribute(attr, from);
  start();
}
function start() {
  t0 = performance.now();
  if (!raf) raf = requestAnimationFrame(step);
}
function step(now) {
  const t = Math.max(0, Math.min(1, (now - t0) / DUR)), k = ease(t);
  for (const [el, list] of jobs) for (const j of list) {
    const v = j.a.map((a, i) => a + (j.b[i] - a) * k);
    el.setAttribute(j.attr, j.tpl ? fill(j.tpl, v) : +v[0].toFixed(2));
  }
  if (t < 1) raf = requestAnimationFrame(step);
  else { for (const [el, list] of jobs) for (const j of list) el.setAttribute(j.attr, j.tpl || j.b[0]); jobs = new Map(); raf = 0; }
}

function keyOf(n, i) { return n.nodeType === 1 ? (n.getAttribute("data-k") || n.tagName + "#" + i) : "#t" + i; }

function morphNode(oldN, newN, animate) {
  if (oldN.nodeType === 3 || newN.nodeType === 3) { if (oldN.nodeValue !== newN.nodeValue) oldN.nodeValue = newN.nodeValue; return; }
  // 속성
  for (const { name } of [...oldN.attributes]) if (!newN.hasAttribute(name)) oldN.removeAttribute(name);
  for (const { name, value } of [...newN.attributes]) {
    const cur = oldN.getAttribute(name);
    if (cur === value) continue;
    if (animate && oldN instanceof SVGElement && (NUM_ATTRS.includes(name) || name === "d" || name === "stroke-dasharray" || name === "transform")) tween(oldN, name, cur, value);
    else oldN.setAttribute(name, value);
  }
  if (oldN.tagName === "INPUT" || oldN.tagName === "SELECT" || oldN.tagName === "TEXTAREA") return;
  morphChildren(oldN, newN, animate);
}

function morphChildren(oldP, newP, animate) {
  const oldKids = [...oldP.childNodes].filter(n => n.nodeType !== 8 && !(n.nodeType === 3 && !n.nodeValue.trim() && oldP instanceof SVGElement));
  const newKids = [...newP.childNodes].filter(n => n.nodeType !== 8 && !(n.nodeType === 3 && !n.nodeValue.trim() && newP instanceof SVGElement));
  const pool = new Map();
  oldKids.forEach((n, i) => pool.set(keyOf(n, i), n));
  let ref = oldP.firstChild;
  const used = new Set();
  newKids.forEach((nn, i) => {
    const k = keyOf(nn, i);
    const on = pool.get(k);
    if (on && !used.has(on) && on.nodeName === nn.nodeName) {
      used.add(on);
      morphNode(on, nn, animate);
      if (on !== ref) oldP.insertBefore(on, ref); else ref = ref.nextSibling;
    } else {
      const add = nn.cloneNode(true);
      oldP.insertBefore(add, ref);
      if (animate && add instanceof SVGElement && add.nodeType === 1) { add.setAttribute("opacity", "0"); tween(add, "opacity", "0", nn.getAttribute("opacity") || "1"); }
    }
  });
  oldKids.forEach(n => { if (!used.has(n) && n.parentNode === oldP) oldP.removeChild(n); });
}

// container 안을 html 로 바꿈 (가능하면 움직이며)
export function morph(container, html) {
  const animate = !reduce() && container.childNodes.length > 0;
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  morphChildren(container, tpl.content, animate);
}
