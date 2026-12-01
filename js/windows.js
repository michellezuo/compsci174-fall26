// =====================================================================
// WINDOW MANAGER — one reusable system for every window on the desktop.
//
// Every window has a unique `id` and belongs to an `appId`. One app can own
// many windows (e.g. later: id "post:17", appId "finder"). Opening an id that
// already exists focuses or restores that window instead of duplicating it.
//
//   wm.adopt(el, { id, appId })            register a window already in the HTML
//   wm.open(id, { appId, title, content, rect })   show (and create if needed)
//   wm.close(id) · wm.minimize(id) · wm.restore(id) · wm.toggleMaximize(id)
//   wm.focus(id) · wm.get(id) · wm.windowsOf(appId) · wm.focusedId
//
// No database code here.
// =====================================================================

import { motionReduced } from "./prefs.js";
const compact = matchMedia("(max-width: 700px)");   // phones: near-fullscreen windows

const GAP = 8;            // space kept between a window and the desktop edge
const MIN_VISIBLE = 120;  // while dragging, keep at least this much on screen
const TITLEBAR = 34;
const Z_BASE = 10;
const Z_LIMIT = 5000;     // renumber stacking order before it grows forever

// Play an animation on a window, cancelling whatever it was doing before.
// State always changes *before* animating, so a click mid-animation sees the
// truth. Resolves true when finished, false if a newer action cancelled it.
function play(win, keyframes, duration, easing = "cubic-bezier(.2,.8,.2,1)") {
  win.anim?.cancel();
  win.anim = null;
  if (motionReduced() || !win.el.animate) return Promise.resolve(true);
  const anim = win.el.animate(keyframes, { duration, easing });
  win.anim = anim;
  return anim.finished.then(
    () => { if (win.anim === anim) win.anim = null; return true; },
    () => false,
  );
}

export class WindowManager {
  /**
   * @param {object} o
   * @param {HTMLElement} o.layer      element windows are appended to
   * @param {HTMLElement} o.bounds     the desktop area windows live inside
   * @param {HTMLTemplateElement} o.template  blank window (titlebar + .window-body)
   * @param {(appId:string)=>Element|null} o.dockTarget  where minimize animates to
   * @param {()=>void} o.onChange      called after any open/close/focus/minimize
   */
  constructor({ layer, bounds, template, dockTarget, onChange }) {
    this.layer = layer;
    this.bounds = bounds;
    this.template = template;
    this.dockTarget = dockTarget ?? (() => null);
    this.onChange = onChange ?? (() => {});
    this.windows = new Map();   // id -> record
    this.focusedId = null;
    this.z = Z_BASE;
    this.cascadeStep = 0;
    addEventListener("resize", () => this.fitAll());
  }

  // ---------- Registering windows ----------

  /** Register a window that already exists in the page (kept when closed). */
  adopt(el, { id, appId }) {
    return this.#register(el, { id, appId, persistent: true });
  }

  /** Build a new window from the template (removed from the page when closed). */
  #create({ id, appId, title, content, className }) {
    const el = this.template.content.firstElementChild.cloneNode(true);
    const titleEl = el.querySelector(".title");
    titleEl.id = `win-${cssId(id)}-title`;
    titleEl.textContent = title ?? "";
    el.setAttribute("aria-labelledby", titleEl.id);
    const body = el.querySelector(".window-body");
    if (className) body.classList.add(...className.split(" "));
    if (content) body.append(content);
    this.layer.append(el);
    return this.#register(el, { id, appId, persistent: false });
  }

  #register(el, { id, appId, persistent }) {
    const win = {
      id, appId, el, persistent,
      open: false, minimized: false, maximized: false,
      placed: false, restoreRect: null, minimizedAt: 0, anim: null,
    };
    el.dataset.windowId = id;
    el.dataset.app = appId;
    el.hidden = true;
    el.tabIndex = -1;
    this.windows.set(id, win);
    this.#wire(win);
    return win;
  }

  // ---------- Public actions ----------

  /**
   * Show a window. Creates it first if `id` is new and `content`/`title` given.
   * If it is already open it is focused (and restored if minimized).
   */
  open(id, opts = {}) {
    let win = this.windows.get(id);
    if (!win) {
      if (!opts.appId) throw new Error(`Unknown window "${id}"`);
      win = this.#create({ id, ...opts });
    }
    if (win.open) {
      if (win.minimized) this.restore(id); else this.focus(id);
      return win;
    }
    win.open = true;
    win.minimized = false;
    win.el.hidden = false;
    win.el.classList.remove("leaving");
    if (!win.placed || opts.rect) this.#place(win, opts.rect ?? {});
    else this.#applyRect(win, this.#fitRect(this.#rectOf(win)));
    this.focus(id);
    play(win, [
      { opacity: 0, transform: "translateY(10px) scale(.96)" },
      { opacity: 1, transform: "none" },
    ], 200);
    return win;
  }

  async close(id) {
    const win = this.windows.get(id);
    if (!win || !win.open) return;
    const wasVisible = !win.minimized && !win.el.hidden;
    const hadFocus = win.el.contains(document.activeElement);
    win.open = false;
    win.minimized = false;
    win.el.classList.remove("focused");
    win.el.classList.add("leaving");      // ignore clicks while it animates away
    if (this.focusedId === id) this.#focusTopmost(); else this.onChange();
    if (hadFocus) this.#handOffKeyboardFocus();

    const finished = !wasVisible || await play(win, [
      { opacity: 1, transform: "none" },
      { opacity: 0, transform: "scale(.95)" },
    ], 150, "ease-in");
    if (!finished || win.open) return;   // re-opened while closing
    win.el.hidden = true;
    if (win.maximized) this.#unmaximizeSilently(win);
    if (!win.persistent) {
      win.el.remove();
      this.windows.delete(id);
    }
  }

  async minimize(id) {
    const win = this.windows.get(id);
    if (!win || !win.open || win.minimized) return;
    const hadFocus = win.el.contains(document.activeElement);
    win.minimized = true;
    win.minimizedAt = performance.now();
    win.el.classList.remove("focused");
    win.el.classList.add("leaving");
    if (this.focusedId === id) this.#focusTopmost(); else this.onChange();
    if (hadFocus) this.#handOffKeyboardFocus();

    const { dx, dy } = this.#offsetToDock(win);
    const finished = await play(win, [
      { opacity: 1, transform: "none" },
      { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(.08)` },
    ], 320, "cubic-bezier(.5,0,.75,0)");
    if (finished && win.minimized) win.el.hidden = true;
  }

  restore(id) {
    const win = this.windows.get(id);
    if (!win || !win.open) return;
    if (!win.minimized) return this.focus(id);
    win.anim?.cancel();                   // stop a minimize still in progress
    const wasHidden = win.el.hidden;
    win.minimized = false;
    win.el.hidden = false;
    win.el.classList.remove("leaving");
    if (wasHidden) this.#applyRect(win, win.maximized ? this.#fullRect() : this.#fitRect(this.#rectOf(win)));
    this.focus(id);
    const { dx, dy } = this.#offsetToDock(win);
    play(win, [
      { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(.08)` },
      { opacity: 1, transform: "none" },
    ], 300);
  }

  toggleMaximize(id) {
    const win = this.windows.get(id);
    if (!win || !win.open || win.minimized) return;
    this.focus(id);
    if (win.maximized) {
      win.maximized = false;
      win.el.classList.remove("maximized");
      this.#morph(win, this.#fitRect(win.restoreRect ?? this.#rectOf(win)));
    } else {
      win.restoreRect = this.#rectOf(win);
      win.maximized = true;
      win.el.classList.add("maximized");
      this.#morph(win, this.#fullRect());
    }
    this.#syncMaxButton(win);
  }

  /** Bring a window to the front (restores it if minimized). */
  focus(id) {
    const win = this.windows.get(id);
    if (!win || !win.open) return;
    if (win.minimized) return this.restore(id);
    if (this.z >= Z_LIMIT) this.#renumber();
    win.el.style.zIndex = ++this.z;
    if (this.focusedId !== id) {
      this.focusedId = id;
      for (const w of this.windows.values()) w.el.classList.toggle("focused", w.id === id);
    }
    this.onChange();
  }

  /**
   * Move keyboard focus into a window (for keyboard and screen-reader users).
   * Uses an element marked [data-autofocus] if the app has one, otherwise
   * the window itself (it's labelled by its title, so it gets announced).
   */
  focusContent(id) {
    const win = this.windows.get(id);
    if (!win?.open || win.minimized || win.el.contains(document.activeElement)) return;
    (win.el.querySelector("[data-autofocus]") ?? win.el).focus({ preventScroll: true });
  }

  // After the focused window closes/minimizes, focus goes to the next window
  // (or the Dock) instead of being lost on the page.
  #handOffKeyboardFocus() {
    const next = this.focused;
    if (next) next.el.focus({ preventScroll: true });
    else document.querySelector(".dock-btn")?.focus({ preventScroll: true });
  }

  get(id) { return this.windows.get(id) ?? null; }
  get focused() { return this.get(this.focusedId); }

  /** Open windows of an app, front-most first (minimized ones last). */
  windowsOf(appId) {
    return [...this.windows.values()]
      .filter((w) => w.appId === appId && w.open)
      .sort((a, b) => (a.minimized - b.minimized) || (zOf(b) - zOf(a)));
  }

  /** Put every open window back in a tidy default spot. */
  arrange(rectFor = () => ({})) {
    this.cascadeStep = 0;
    for (const win of this.windows.values()) {
      if (!win.open) continue;
      if (win.maximized) this.#unmaximizeSilently(win);
      this.#place(win, rectFor(win));
    }
  }

  /** Keep windows inside the desktop after the browser is resized. */
  fitAll() {
    for (const win of this.windows.values()) {
      if (!win.open || !win.placed) continue;
      this.#applyRect(win, win.maximized ? this.#fullRect() : this.#fitRect(this.#rectOf(win)));
    }
  }

  // ---------- Wiring one window (shared by every window) ----------

  #wire(win) {
    const { el } = win;
    const bar = el.querySelector(".titlebar");

    // Any press inside a window brings it forward. No preventDefault, so
    // text selection, inputs and links inside the window keep working.
    el.addEventListener("pointerdown", () => {
      if (this.focusedId !== win.id || zOf(win) < this.z) this.focus(win.id);
    });

    el.querySelector(".tl.close").addEventListener("click", () => this.close(win.id));
    el.querySelector(".tl.min").addEventListener("click", () => this.minimize(win.id));
    el.querySelector(".tl.max").addEventListener("click", () => this.toggleMaximize(win.id));
    this.#syncMaxButton(win);

    bar.addEventListener("dblclick", (e) => {
      if (!e.target.closest("button")) this.toggleMaximize(win.id);
    });

    // Dragging: only from the title bar, never from its buttons.
    bar.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button, a, input, select, textarea")) return;
      if (compact.matches || win.maximized) return;
      e.preventDefault();                     // don't start a text selection
      bar.setPointerCapture(e.pointerId);     // keep getting moves even off the bar
      const startX = e.clientX, startY = e.clientY;
      const left = el.offsetLeft, top = el.offsetTop;
      let dragging = false;

      const move = (ev) => {
        const dx = ev.clientX - startX, dy = ev.clientY - startY;
        if (!dragging) {
          if (Math.hypot(dx, dy) < 3) return;   // tiny wobble = still a click
          dragging = true;
          el.classList.add("dragging");
        }
        this.#moveTo(win, left + dx, top + dy);
      };
      const end = () => {
        el.classList.remove("dragging");
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", end);
        bar.removeEventListener("pointercancel", end);
      };
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", end);
      bar.addEventListener("pointercancel", end);
    });
  }

  #syncMaxButton(win) {
    const btn = win.el.querySelector(".tl.max");
    const label = win.maximized ? "Restore size" : "Maximize";
    btn.setAttribute("aria-label", label);
    btn.title = label;
  }

  // ---------- Geometry ----------

  #desk() { return { W: this.bounds.clientWidth, H: this.bounds.clientHeight }; }

  #rectOf(win) {
    const s = win.el.style;
    return { x: parseFloat(s.left) || 0, y: parseFloat(s.top) || 0,
             width: parseFloat(s.width) || win.el.offsetWidth, height: parseFloat(s.height) || win.el.offsetHeight };
  }

  #fullRect() {
    const { W, H } = this.#desk();
    return { x: GAP, y: GAP, width: W - GAP * 2, height: H - GAP * 2 };
  }

  // Shrink to fit the desktop and move so the whole window is visible.
  #fitRect({ x, y, width, height }) {
    const { W, H } = this.#desk();
    width = Math.min(width, W - GAP * 2);
    height = Math.min(height, H - GAP * 2);
    x = Math.min(Math.max(x, GAP), W - width - GAP);
    y = Math.min(Math.max(y, GAP), H - height - GAP);
    return { x, y, width, height };
  }

  // First placement: use the given rect, or cascade new windows.
  #place(win, rect) {
    const step = this.cascadeStep++ % 8;
    const r = {
      width: rect.width ?? 420,
      height: rect.height ?? 340,
      x: rect.x ?? 70 + step * 28,
      y: rect.y ?? 30 + step * 26,
    };
    this.#applyRect(win, this.#fitRect(r));
    win.placed = true;
  }

  #applyRect(win, { x, y, width, height }) {
    Object.assign(win.el.style, {
      left: `${Math.round(x)}px`, top: `${Math.round(y)}px`,
      width: `${Math.round(width)}px`, height: `${Math.round(height)}px`,
    });
  }

  // While dragging, allow partly off-screen but keep the title bar reachable.
  #moveTo(win, x, y) {
    const { W, H } = this.#desk();
    const w = win.el.offsetWidth;
    x = Math.min(Math.max(x, MIN_VISIBLE - w), W - MIN_VISIBLE);
    y = Math.min(Math.max(y, 0), H - TITLEBAR);
    win.el.style.left = `${Math.round(x)}px`;
    win.el.style.top = `${Math.round(y)}px`;
  }

  // Smoothly animate position/size (used by maximize/restore).
  #morph(win, rect) {
    win.el.classList.add("morphing");
    this.#applyRect(win, rect);
    clearTimeout(win.morphTimer);
    win.morphTimer = setTimeout(() => win.el.classList.remove("morphing"), 260);
  }

  #unmaximizeSilently(win) {
    win.maximized = false;
    win.el.classList.remove("maximized");
    if (win.restoreRect) this.#applyRect(win, this.#fitRect(win.restoreRect));
    this.#syncMaxButton(win);
  }

  #offsetToDock(win) {
    const target = this.dockTarget(win.appId);
    const wr = win.el.getBoundingClientRect();
    let tx, ty;
    if (target) {
      const tr = target.getBoundingClientRect();
      tx = tr.left + tr.width / 2; ty = tr.top + tr.height / 2;
    } else {
      tx = innerWidth / 2; ty = innerHeight - 30;
    }
    return { dx: tx - (wr.left + wr.width / 2), dy: ty - (wr.top + wr.height / 2) };
  }

  // ---------- Stacking ----------

  #focusTopmost() {
    const top = [...this.windows.values()]
      .filter((w) => w.open && !w.minimized)
      .sort((a, b) => zOf(b) - zOf(a))[0];
    if (top) return this.focus(top.id);
    this.focusedId = null;
    for (const w of this.windows.values()) w.el.classList.remove("focused");
    this.onChange();
  }

  // Compact z-indexes back to Z_BASE.. while keeping the same order.
  #renumber() {
    const order = [...this.windows.values()].sort((a, b) => zOf(a) - zOf(b));
    this.z = Z_BASE;
    for (const w of order) w.el.style.zIndex = ++this.z;
  }
}

function zOf(win) { return +win.el.style.zIndex || 0; }
function cssId(id) { return String(id).replace(/[^a-zA-Z0-9_-]/g, "-"); }
