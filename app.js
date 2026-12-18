(() => {
  "use strict";

  const STORAGE_KEY = "dollimpan_lottery_v1";
  const MIN_NUMBER = 1;
  const MAX_LIMIT = 999;

  // DOM Elements
  const menuToggleBtn = document.getElementById("menuToggleBtn");
  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const settingsDrawer = document.getElementById("settingsDrawer");

  const maxNumberInput = document.getElementById("maxNumberInput");
  const stepDownBtn = document.getElementById("stepDownBtn");
  const stepUpBtn = document.getElementById("stepUpBtn");
  const preventDuplicatesCheckbox = document.getElementById("preventDuplicatesCheckbox");
  const soundCheckbox = document.getElementById("soundCheckbox");
  const drawBtn = document.getElementById("drawBtn");
  const liveAnnouncer = document.getElementById("liveAnnouncer");

  const remainingMetaEl = document.getElementById("remainingMeta");
  const historyListEl = document.getElementById("historyList");
  const copyHistoryBtn = document.getElementById("copyHistoryBtn");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");
  const drawerNoticeEl = document.getElementById("drawerNotice");

  // State
  const state = {
    maxNumber: 254,
    preventDuplicates: false,
    soundEnabled: true,
    isSpinning: false,
    visualState: "idle", // "idle" | "spinning" | "done"
    drawerOpen: false,
    history: [], // { number: number, time: string } oldest -> newest
  };

  let backdropTimer = null;

  // Web Audio Synthesizer (기존 효과음 유지)
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.lastTickTime = 0;
    }

    ensureContext() {
      if (!state.soundEnabled) return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTick() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      if (now - this.lastTickTime < 0.038) return;
      this.lastTickTime = now;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.025);

      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.03);
    }

    playLock(stepIndex) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const freqs = [523.25, 659.25, 783.99];
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freqs[stepIndex] || 659.25, now);

      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    }

    playWin() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const base = ctx.currentTime;

      notes.forEach((freq, idx) => {
        const start = base + idx * 0.075;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.085, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.25);
      });
    }
  }

  const sound = new SoundEngine();

  // Reel Controller (기존 슬롯 머신 모션 유지)
  class Reel {
    constructor(colEl, stripEl) {
      this.colEl = colEl;
      this.stripEl = stripEl;
      this.digits = [0];
      this.stripCount = 1;
      this.currentDigit = 0;
      this.showingOverride = false;
      this.rafId = null;
    }

    setPool(digits) {
      this.digits = digits.length > 0 ? digits : [0];

      const isFixed = this.digits.length === 1;
      this.colEl.classList.toggle("fixed-zero", isFixed && this.digits[0] === 0);

      if (this.showingOverride) {
        if (!this.digits.includes(0)) {
          return;
        }
        this.showingOverride = false;
        this.currentDigit = 0;
      }

      if (!this.digits.includes(this.currentDigit)) {
        this.currentDigit = this.digits[0];
      }

      this.buildStrip();
      const idx = this.digits.indexOf(this.currentDigit);
      this.applyVisualOffset(idx);
    }

    setDigit(digit) {
      if (this.digits.includes(digit)) {
        const needsRebuild = this.showingOverride;
        this.showingOverride = false;
        this.currentDigit = digit;
        if (needsRebuild) {
          this.buildStrip();
        }
        this.applyVisualOffset(this.digits.indexOf(digit));
      } else if (digit === 0) {
        this.showingOverride = true;
        this.currentDigit = 0;
        this.stripCount = 1;
        this.stripEl.innerHTML = "";
        this.stripEl.style.height = "100%";
        const cell = document.createElement("div");
        cell.className = "reel-digit";
        cell.style.height = "100%";
        cell.textContent = "0";
        this.stripEl.appendChild(cell);
        this.applyVisualOffset(0);
      } else {
        this.showingOverride = false;
        this.currentDigit = this.digits[0];
        this.buildStrip();
        this.applyVisualOffset(0);
      }
    }

    buildStrip() {
      const isSingle = this.digits.length === 1;
      const items = isSingle ? [...this.digits] : [...this.digits, ...this.digits];
      this.stripCount = items.length;

      this.stripEl.innerHTML = "";
      this.stripEl.style.height = `${this.stripCount * 100}%`;

      const itemHeightPct = 100 / this.stripCount;
      for (const digit of items) {
        const cell = document.createElement("div");
        cell.className = "reel-digit";
        cell.style.height = `${itemHeightPct}%`;
        cell.textContent = String(digit);
        this.stripEl.appendChild(cell);
      }
    }

    applyVisualOffset(cellPos) {
      if (this.stripCount <= 1) {
        this.stripEl.style.transform = "translate3d(0, 0, 0)";
        return;
      }
      const wrapped = ((cellPos % this.digits.length) + this.digits.length) % this.digits.length;
      const pct = (wrapped / this.stripCount) * 100;
      this.stripEl.style.transform = `translate3d(0, -${pct}%, 0)`;
    }

    resetVisualState() {
      this.colEl.classList.remove("spinning", "locked");
    }

    spinTo(targetDigit, { durationMs, minSteps, lockSoundIndex }) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }

      this.colEl.classList.remove("locked");

      if (this.showingOverride) {
        this.showingOverride = false;
        this.currentDigit = this.digits[0];
        this.buildStrip();
        this.applyVisualOffset(0);
      }

      if (this.digits.length === 1) {
        this.currentDigit = this.digits[0];
        this.applyVisualOffset(0);
        return new Promise((resolve) => {
          setTimeout(() => {
            if (this.digits[0] !== 0) {
              this.colEl.classList.add("locked");
              sound.playLock(lockSoundIndex);
            }
            resolve();
          }, Math.min(280, durationMs));
        });
      }

      const len = this.digits.length;
      const startIdx = Math.max(0, this.digits.indexOf(this.currentDigit));
      const targetIdx = Math.max(0, this.digits.indexOf(targetDigit));
      const offset = (targetIdx - startIdx + len) % len;
      const extraCycles = Math.ceil(Math.max(0, minSteps - offset) / len);
      const totalSteps = offset + extraCycles * len;

      this.colEl.classList.add("spinning");

      return new Promise((resolve) => {
        const startTime = performance.now();
        let lastIntegerStep = Math.floor(startIdx);

        const tick = (now) => {
          const elapsed = now - startTime;
          const t = Math.min(1, elapsed / durationMs);
          // Smooth mechanical ease-out deceleration
          const eased = 1 - Math.pow(1 - t, 4.5);
          const pos = startIdx + totalSteps * eased;

          const currentStep = Math.floor(pos);
          if (currentStep > lastIntegerStep) {
            lastIntegerStep = currentStep;
            sound.playTick();
          }

          this.applyVisualOffset(pos);

          if (t < 1) {
            this.rafId = requestAnimationFrame(tick);
          } else {
            this.rafId = null;
            this.currentDigit = targetDigit;
            this.applyVisualOffset(targetIdx);
            this.colEl.classList.remove("spinning");
            this.colEl.classList.add("locked");
            sound.playLock(lockSoundIndex);
            resolve();
          }
        };

        this.rafId = requestAnimationFrame(tick);
      });
    }
  }

  const reels = {
    hundreds: new Reel(
      document.getElementById("reelColHundreds"),
      document.getElementById("stripHundreds")
    ),
    tens: new Reel(
      document.getElementById("reelColTens"),
      document.getElementById("stripTens")
    ),
    ones: new Reel(
      document.getElementById("reelColOnes"),
      document.getElementById("stripOnes")
    ),
  };

  // Helper Functions
  function makeRange(start, end) {
    const arr = [];
    for (let i = start; i <= end; i += 1) {
      arr.push(i);
    }
    return arr;
  }

  function getDigitPools(maxNum) {
    const hundredsMax = Math.floor(maxNum / 100);
    const hundreds = makeRange(0, hundredsMax);

    let tens;
    if (maxNum >= 100) {
      tens = makeRange(0, 9);
    } else if (maxNum >= 10) {
      tens = makeRange(0, Math.floor(maxNum / 10));
    } else {
      tens = [0];
    }

    let ones;
    if (maxNum >= 10) {
      ones = makeRange(0, 9);
    } else if (maxNum === 1) {
      ones = [1];
    } else {
      ones = makeRange(1, maxNum);
    }

    return { hundreds, tens, ones };
  }

  function clampMaxNumber(value) {
    const num = Number.parseInt(value, 10);
    if (Number.isNaN(num)) return state.maxNumber;
    return Math.max(MIN_NUMBER, Math.min(MAX_LIMIT, num));
  }

  function getAvailableNumbers() {
    const drawnSet = state.preventDuplicates
      ? new Set(state.history.map((item) => item.number))
      : null;

    const candidates = [];
    for (let i = MIN_NUMBER; i <= state.maxNumber; i += 1) {
      if (!drawnSet || !drawnSet.has(i)) {
        candidates.push(i);
      }
    }
    return candidates;
  }

  function pickUniformRandom(candidates) {
    const len = candidates.length;
    if (len === 0) return null;
    if (len === 1) return candidates[0];

    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      const maxValid = Math.floor(0x100000000 / len) * len;
      const buf = new Uint32Array(1);
      while (true) {
        window.crypto.getRandomValues(buf);
        if (buf[0] < maxValid) {
          return candidates[buf[0] % len];
        }
      }
    }

    return candidates[Math.floor(Math.random() * len)];
  }

  function formatTime(date = new Date()) {
    return date.toLocaleTimeString("ko-KR", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }

  function pad3(num) {
    return String(num).padStart(3, "0");
  }

  function setVisualState(nextState) {
    state.visualState = nextState;
    document.body.dataset.state = nextState;
  }

  // Drawer Open / Close
  function setDrawerOpen(open) {
    state.drawerOpen = open;
    if (backdropTimer !== null) {
      clearTimeout(backdropTimer);
      backdropTimer = null;
    }

    menuToggleBtn.setAttribute("aria-expanded", String(open));
    menuToggleBtn.setAttribute("aria-label", open ? "설정 닫기" : "설정 열기");
    settingsDrawer.setAttribute("aria-hidden", String(!open));

    if (open) {
      drawerBackdrop.hidden = false;
      document.body.classList.add("drawer-open");
      settingsDrawer.classList.add("open");
      requestAnimationFrame(() => {
        if (state.drawerOpen) {
          drawerBackdrop.classList.add("visible");
        }
      });
    } else {
      document.body.classList.remove("drawer-open");
      settingsDrawer.classList.remove("open");
      drawerBackdrop.classList.remove("visible");
      backdropTimer = setTimeout(() => {
        if (!state.drawerOpen) {
          drawerBackdrop.hidden = true;
        }
        backdropTimer = null;
      }, 260);
    }
  }

  // Persistence
  function saveState() {
    try {
      const payload = {
        maxNumber: state.maxNumber,
        preventDuplicates: state.preventDuplicates,
        soundEnabled: state.soundEnabled,
        history: state.history,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.maxNumber === "number" && parsed.maxNumber >= MIN_NUMBER && parsed.maxNumber <= MAX_LIMIT) {
        state.maxNumber = Math.floor(parsed.maxNumber);
      }
      if (typeof parsed.preventDuplicates === "boolean") {
        state.preventDuplicates = parsed.preventDuplicates;
      }
      if (typeof parsed.soundEnabled === "boolean") {
        state.soundEnabled = parsed.soundEnabled;
      }
      if (Array.isArray(parsed.history)) {
        state.history = parsed.history
          .filter(
            (item) =>
              item &&
              typeof item.number === "number" &&
              item.number >= MIN_NUMBER &&
              item.number <= MAX_LIMIT &&
              typeof item.time === "string"
          )
          .slice(0, 2000);
      }
    } catch {
      // Ignore malformed stored state
    }
  }

  // UI Sync
  function syncReelsToMax() {
    const pools = getDigitPools(state.maxNumber);
    reels.hundreds.setPool(pools.hundreds);
    reels.tens.setPool(pools.tens);
    reels.ones.setPool(pools.ones);
  }

  function resetReelsToZero() {
    reels.hundreds.setDigit(0);
    reels.tens.setDigit(0);
    reels.ones.setDigit(0);
    Object.values(reels).forEach((r) => r.resetVisualState());
  }

  function renderHistory() {
    const count = state.history.length;
    copyHistoryBtn.hidden = count === 0;
    clearHistoryBtn.hidden = count === 0;
    copyHistoryBtn.disabled = count === 0;
    clearHistoryBtn.disabled = count === 0 || state.isSpinning;

    historyListEl.innerHTML = "";
    if (count === 0) return;

    // Display newest at top while preserving draw order number
    for (let i = count - 1; i >= 0; i -= 1) {
      const item = state.history[i];
      const orderNum = i + 1;
      const li = document.createElement("li");
      li.className = "history-item" + (i === count - 1 ? " latest" : "");

      const left = document.createElement("div");
      left.className = "history-left";

      const orderSpan = document.createElement("span");
      orderSpan.className = "history-order";
      orderSpan.textContent = `#${orderNum}`;

      const numSpan = document.createElement("span");
      numSpan.className = "history-number";
      numSpan.textContent = `${item.number}번`;

      const paddedSpan = document.createElement("span");
      paddedSpan.className = "history-padded";
      paddedSpan.textContent = pad3(item.number);

      left.append(orderSpan, numSpan, paddedSpan);

      const timeSpan = document.createElement("span");
      timeSpan.className = "history-time";
      timeSpan.textContent = item.time;

      li.append(left, timeSpan);
      historyListEl.appendChild(li);
    }
  }

  function syncUI() {
    maxNumberInput.value = String(state.maxNumber);
    preventDuplicatesCheckbox.checked = state.preventDuplicates;
    soundCheckbox.checked = state.soundEnabled;

    maxNumberInput.disabled = state.isSpinning;
    stepDownBtn.disabled = state.isSpinning || state.maxNumber <= MIN_NUMBER;
    stepUpBtn.disabled = state.isSpinning || state.maxNumber >= MAX_LIMIT;
    preventDuplicatesCheckbox.disabled = state.isSpinning;
    clearHistoryBtn.disabled = state.history.length === 0 || state.isSpinning;

    const available = getAvailableNumbers();
    remainingMetaEl.textContent = state.preventDuplicates
      ? `남은 번호 ${available.length} / ${state.maxNumber}`
      : "";

    if (state.isSpinning) {
      drawBtn.disabled = true;
      drawBtn.textContent = "추첨 중";
      drawerNoticeEl.hidden = true;
      drawerNoticeEl.textContent = "";
    } else if (available.length === 0) {
      drawBtn.disabled = true;
      drawBtn.textContent = "모두 추첨됨";
      drawerNoticeEl.hidden = false;
      drawerNoticeEl.textContent = "선택한 범위 내 모든 번호가 추첨되었습니다. 초기화하거나 최대 번호를 늘려 주세요.";
    } else {
      drawBtn.disabled = false;
      drawBtn.textContent = state.visualState === "done" ? "추첨 완료!" : "추첨하기";
      drawerNoticeEl.hidden = true;
      drawerNoticeEl.textContent = "";
    }
  }

  function setMaxNumber(nextMax) {
    if (state.isSpinning) return;
    state.maxNumber = clampMaxNumber(nextMax);
    syncReelsToMax();
    syncUI();
    saveState();
  }

  // Main Draw Action
  async function handleDraw() {
    if (state.isSpinning || state.drawerOpen) return;

    const typedMax = clampMaxNumber(maxNumberInput.value);
    if (typedMax !== state.maxNumber) {
      state.maxNumber = typedMax;
      syncReelsToMax();
    }

    const candidates = getAvailableNumbers();
    if (candidates.length === 0) {
      syncUI();
      return;
    }

    const chosen = pickUniformRandom(candidates);
    if (chosen === null) return;

    const h = Math.floor(chosen / 100);
    const t = Math.floor((chosen % 100) / 10);
    const o = chosen % 10;

    state.isSpinning = true;
    setVisualState("spinning");
    liveAnnouncer.textContent = "추첨 중";
    Object.values(reels).forEach((r) => r.resetVisualState());
    syncUI();

    await Promise.all([
      reels.hundreds.spinTo(h, {
        durationMs: 1250,
        minSteps: 14,
        lockSoundIndex: 0,
      }),
      reels.tens.spinTo(t, {
        durationMs: 1800,
        minSteps: 28,
        lockSoundIndex: 1,
      }),
      reels.ones.spinTo(o, {
        durationMs: 2350,
        minSteps: 40,
        lockSoundIndex: 2,
      }),
    ]);

    state.history.push({
      number: chosen,
      time: formatTime(),
    });
    saveState();

    state.isSpinning = false;
    setVisualState("done");
    liveAnnouncer.textContent = `추첨 완료! 당첨 번호 ${chosen}번`;

    sound.playWin();
    renderHistory();
    syncUI();
  }

  // Event Listeners
  menuToggleBtn.addEventListener("click", () => {
    setDrawerOpen(!state.drawerOpen);
  });

  drawerBackdrop.addEventListener("click", () => {
    setDrawerOpen(false);
  });

  drawBtn.addEventListener("click", handleDraw);

  maxNumberInput.addEventListener("input", () => {
    const raw = maxNumberInput.value.trim();
    if (raw === "") return;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= MIN_NUMBER && parsed <= MAX_LIMIT) {
      state.maxNumber = parsed;
      syncReelsToMax();
      syncUI();
      saveState();
    }
  });

  maxNumberInput.addEventListener("blur", () => {
    setMaxNumber(maxNumberInput.value);
  });

  maxNumberInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      setMaxNumber(maxNumberInput.value);
      maxNumberInput.blur();
    }
  });

  stepDownBtn.addEventListener("click", () => {
    setMaxNumber(state.maxNumber - 1);
  });

  stepUpBtn.addEventListener("click", () => {
    setMaxNumber(state.maxNumber + 1);
  });

  preventDuplicatesCheckbox.addEventListener("change", () => {
    state.preventDuplicates = preventDuplicatesCheckbox.checked;
    syncUI();
    saveState();
  });

  soundCheckbox.addEventListener("change", () => {
    state.soundEnabled = soundCheckbox.checked;
    saveState();
  });

  copyHistoryBtn.addEventListener("click", async () => {
    if (state.history.length === 0) return;
    const text = state.history
      .map((item, idx) => `${idx + 1}회차: ${item.number} (${item.time})`)
      .join("\n");

    try {
      await navigator.clipboard.writeText(text);
      copyHistoryBtn.textContent = "복사됨!";
      setTimeout(() => {
        copyHistoryBtn.textContent = "복사";
      }, 1400);
    } catch {
      window.prompt("아래 추첨 이력을 복사해 주세요:", text);
    }
  });

  clearHistoryBtn.addEventListener("click", () => {
    if (state.isSpinning || state.history.length === 0) return;
    if (!window.confirm("추첨 이력을 모두 초기화할까요?")) return;

    state.history = [];
    setVisualState("idle");
    resetReelsToZero();
    liveAnnouncer.textContent = "추첨 이력이 초기화되었습니다.";

    saveState();
    renderHistory();
    syncUI();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.drawerOpen) {
      setDrawerOpen(false);
      return;
    }

    if (event.code !== "Space" || state.drawerOpen) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "A") return;
    event.preventDefault();
    handleDraw();
  });

  // Initialization
  loadState();
  syncReelsToMax();
  resetReelsToZero();

  setVisualState("idle");
  renderHistory();
  syncUI();
})();
