(() => {
  "use strict";

  const STORAGE_KEY = "dollimpan_lottery_v1";
  const MIN_NUMBER = 1;
  const MAX_LIMIT = 999;

  // DOM Elements
  const maxNumberInput = document.getElementById("maxNumberInput");
  const stepDownBtn = document.getElementById("stepDownBtn");
  const stepUpBtn = document.getElementById("stepUpBtn");
  const presetBtns = Array.from(document.querySelectorAll(".chip-btn"));
  const preventDuplicatesCheckbox = document.getElementById("preventDuplicatesCheckbox");
  const fastModeCheckbox = document.getElementById("fastModeCheckbox");
  const drawBtn = document.getElementById("drawBtn");
  const drawBtnText = drawBtn.querySelector(".draw-btn-text");
  const soundToggleBtn = document.getElementById("soundToggleBtn");

  const rangeIndicator = document.getElementById("rangeIndicator");
  const drawStateBadge = document.getElementById("drawStateBadge");
  const remainingBadge = document.getElementById("remainingBadge");
  const remainingCountEl = document.getElementById("remainingCount");
  const totalCountEl = document.getElementById("totalCount");
  const resultBanner = document.getElementById("resultBanner");
  const resultValueEl = document.getElementById("resultValue");
  const alertMessageEl = document.getElementById("alertMessage");

  const historyCountBadge = document.getElementById("historyCountBadge");
  const historyEmptyEl = document.getElementById("historyEmpty");
  const historyListEl = document.getElementById("historyList");
  const copyHistoryBtn = document.getElementById("copyHistoryBtn");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");

  const confettiCanvas = document.getElementById("confettiCanvas");
  const machineStage = document.getElementById("machineStage");

  // State
  const state = {
    maxNumber: 254,
    preventDuplicates: false,
    fastMode: false,
    soundEnabled: true,
    isSpinning: false,
    history: [], // { number: number, time: string } oldest -> newest
  };

  // Web Audio Synthesizer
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

  // Reel Controller
  class Reel {
    constructor(colEl, stripEl, allowedEl) {
      this.colEl = colEl;
      this.stripEl = stripEl;
      this.allowedEl = allowedEl;
      this.digits = [0];
      this.stripCount = 1;
      this.currentDigit = 0;
      this.rafId = null;
    }

    setPool(digits, labelText) {
      this.digits = digits.length > 0 ? digits : [0];
      this.allowedEl.textContent = labelText;

      const isFixed = this.digits.length === 1;
      this.colEl.classList.toggle("fixed-zero", isFixed && this.digits[0] === 0);

      if (!this.digits.includes(this.currentDigit)) {
        this.currentDigit = this.digits[0];
      }

      this.buildStrip();
      const idx = this.digits.indexOf(this.currentDigit);
      this.applyVisualOffset(idx);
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
          // Quintic ease-out for smooth mechanical deceleration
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
      document.getElementById("stripHundreds"),
      document.getElementById("allowedHundreds")
    ),
    tens: new Reel(
      document.getElementById("reelColTens"),
      document.getElementById("stripTens"),
      document.getElementById("allowedTens")
    ),
    ones: new Reel(
      document.getElementById("reelColOnes"),
      document.getElementById("stripOnes"),
      document.getElementById("allowedOnes")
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
    const hundredsLabel = hundredsMax === 0 ? "0 고정" : `0 ~ ${hundredsMax}`;

    let tens;
    let tensLabel;
    if (maxNum >= 100) {
      tens = makeRange(0, 9);
      tensLabel = "0 ~ 9";
    } else if (maxNum >= 10) {
      const tMax = Math.floor(maxNum / 10);
      tens = makeRange(0, tMax);
      tensLabel = `0 ~ ${tMax}`;
    } else {
      tens = [0];
      tensLabel = "0 고정";
    }

    let ones;
    let onesLabel;
    if (maxNum >= 10) {
      ones = makeRange(0, 9);
      onesLabel = "0 ~ 9";
    } else if (maxNum === 1) {
      ones = [1];
      onesLabel = "1 고정";
    } else {
      ones = makeRange(1, maxNum);
      onesLabel = `1 ~ ${maxNum}`;
    }

    return {
      hundreds: { digits: hundreds, label: hundredsLabel },
      tens: { digits: tens, label: tensLabel },
      ones: { digits: ones, label: onesLabel },
    };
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

  // Confetti burst
  function launchConfetti() {
    const ctx = confettiCanvas.getContext("2d");
    if (!ctx) return;

    const rect = machineStage.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    confettiCanvas.width = rect.width * dpr;
    confettiCanvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ["#fbbf24", "#34d399", "#60a5fa", "#f472b6", "#a78bfa", "#ffffff"];
    const particles = Array.from({ length: 46 }, () => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
      const speed = 4 + Math.random() * 6.5;
      return {
        x: rect.width / 2 + (Math.random() - 0.5) * 180,
        y: rect.height * 0.58,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        size: 5 + Math.random() * 5,
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.25,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
      };
    });

    const animate = () => {
      ctx.clearRect(0, 0, rect.width, rect.height);
      let alive = false;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.22;
        p.vx *= 0.99;
        p.rotation += p.vr;
        p.alpha -= 0.015;

        if (p.alpha > 0 && p.y < rect.height + 20) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
          ctx.restore();
        }
      }

      if (alive) {
        requestAnimationFrame(animate);
      } else {
        ctx.clearRect(0, 0, rect.width, rect.height);
      }
    };

    requestAnimationFrame(animate);
  }

  // Persistence
  function saveState() {
    try {
      const payload = {
        maxNumber: state.maxNumber,
        preventDuplicates: state.preventDuplicates,
        fastMode: state.fastMode,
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
      if (typeof parsed.fastMode === "boolean") {
        state.fastMode = parsed.fastMode;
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
  function showAlert(message) {
    if (!message) {
      alertMessageEl.hidden = true;
      alertMessageEl.textContent = "";
      return;
    }
    alertMessageEl.hidden = false;
    alertMessageEl.textContent = message;
  }

  function syncReelsToMax() {
    const pools = getDigitPools(state.maxNumber);
    reels.hundreds.setPool(pools.hundreds.digits, pools.hundreds.label);
    reels.tens.setPool(pools.tens.digits, pools.tens.label);
    reels.ones.setPool(pools.ones.digits, pools.ones.label);
  }

  function renderHistory() {
    const count = state.history.length;
    historyCountBadge.textContent = String(count);
    copyHistoryBtn.disabled = count === 0;
    clearHistoryBtn.disabled = count === 0 || state.isSpinning;

    if (count === 0) {
      historyEmptyEl.hidden = false;
      historyListEl.innerHTML = "";
      return;
    }

    historyEmptyEl.hidden = true;
    historyListEl.innerHTML = "";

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
    fastModeCheckbox.checked = state.fastMode;
    soundToggleBtn.setAttribute("aria-pressed", String(state.soundEnabled));
    rangeIndicator.textContent = `추첨 범위: 1 ~ ${state.maxNumber}`;
    totalCountEl.textContent = String(state.maxNumber);

    presetBtns.forEach((btn) => {
      const val = Number.parseInt(btn.dataset.preset, 10);
      btn.classList.toggle("active", val === state.maxNumber);
      btn.disabled = state.isSpinning;
    });

    maxNumberInput.disabled = state.isSpinning;
    stepDownBtn.disabled = state.isSpinning || state.maxNumber <= MIN_NUMBER;
    stepUpBtn.disabled = state.isSpinning || state.maxNumber >= MAX_LIMIT;
    preventDuplicatesCheckbox.disabled = state.isSpinning;
    fastModeCheckbox.disabled = state.isSpinning;

    const available = getAvailableNumbers();
    remainingCountEl.textContent = String(available.length);
    remainingBadge.classList.toggle("exhausted", available.length === 0);

    if (state.isSpinning) {
      drawBtn.disabled = true;
      drawBtnText.textContent = "추첨 중...";
      showAlert("");
    } else if (available.length === 0) {
      drawBtn.disabled = true;
      drawBtnText.textContent = "추첨 완료";
      showAlert("선택한 범위 내 모든 번호가 추첨되었습니다. 이력을 초기화하거나 최대 번호를 늘려 주세요.");
    } else {
      drawBtn.disabled = false;
      drawBtnText.textContent = "추첨하기";
      showAlert("");
    }

    clearHistoryBtn.disabled = state.history.length === 0 || state.isSpinning;
  }

  function setMaxNumber(nextMax) {
    if (state.isSpinning) return;
    const clamped = clampMaxNumber(nextMax);
    state.maxNumber = clamped;
    syncReelsToMax();
    syncUI();
    saveState();
  }

  // Main Draw Action
  async function handleDraw() {
    if (state.isSpinning) return;

    // Ensure any pending typed input is applied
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
    resultBanner.classList.remove("celebrate");
    resultValueEl.textContent = "추첨 중...";
    drawStateBadge.textContent = "회전 중";
    drawStateBadge.className = "draw-state-badge spinning";

    Object.values(reels).forEach((r) => r.resetVisualState());
    syncUI();

    const speedFactor = state.fastMode ? 0.48 : 1;

    await Promise.all([
      reels.hundreds.spinTo(h, {
        durationMs: Math.round(1250 * speedFactor),
        minSteps: state.fastMode ? 8 : 14,
        lockSoundIndex: 0,
      }),
      reels.tens.spinTo(t, {
        durationMs: Math.round(1800 * speedFactor),
        minSteps: state.fastMode ? 16 : 28,
        lockSoundIndex: 1,
      }),
      reels.ones.spinTo(o, {
        durationMs: Math.round(2350 * speedFactor),
        minSteps: state.fastMode ? 24 : 40,
        lockSoundIndex: 2,
      }),
    ]);

    state.history.push({
      number: chosen,
      time: formatTime(),
    });
    saveState();

    state.isSpinning = false;
    drawStateBadge.textContent = "추첨 완료";
    drawStateBadge.className = "draw-state-badge done";
    resultBanner.classList.add("celebrate");
    resultValueEl.textContent = `${chosen}번 (${pad3(chosen)})`;

    sound.playWin();
    launchConfetti();
    renderHistory();
    syncUI();
  }

  // Event Listeners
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

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = Number.parseInt(btn.dataset.preset, 10);
      setMaxNumber(val);
    });
  });

  preventDuplicatesCheckbox.addEventListener("change", () => {
    state.preventDuplicates = preventDuplicatesCheckbox.checked;
    syncUI();
    saveState();
  });

  fastModeCheckbox.addEventListener("change", () => {
    state.fastMode = fastModeCheckbox.checked;
    saveState();
  });

  soundToggleBtn.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    syncUI();
    saveState();
  });

  copyHistoryBtn.addEventListener("click", async () => {
    if (state.history.length === 0) return;
    const text = state.history
      .map((item, idx) => `${idx + 1}회차: ${item.number} (${item.time})`)
      .join("\n");

    try {
      await navigator.clipboard.writeText(text);
      const originalText = copyHistoryBtn.textContent;
      copyHistoryBtn.textContent = "복사됨!";
      setTimeout(() => {
        copyHistoryBtn.textContent = originalText;
      }, 1400);
    } catch {
      window.prompt("아래 추첨 이력을 복사해 주세요:", text);
    }
  });

  clearHistoryBtn.addEventListener("click", () => {
    if (state.isSpinning || state.history.length === 0) return;
    if (!window.confirm("추첨 이력을 모두 초기화할까요?")) return;

    state.history = [];
    resultBanner.classList.remove("celebrate");
    resultValueEl.textContent = "-";
    drawStateBadge.textContent = "대기 중";
    drawStateBadge.className = "draw-state-badge";
    Object.values(reels).forEach((r) => r.resetVisualState());

    saveState();
    renderHistory();
    syncUI();
  });

  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space") return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
    event.preventDefault();
    handleDraw();
  });

  // Initialization
  loadState();
  syncReelsToMax();

  if (state.history.length > 0) {
    const latest = state.history[state.history.length - 1];
    const h = Math.floor(latest.number / 100);
    const t = Math.floor((latest.number % 100) / 10);
    const o = latest.number % 10;

    if (reels.hundreds.digits.includes(h)) {
      reels.hundreds.currentDigit = h;
      reels.hundreds.applyVisualOffset(reels.hundreds.digits.indexOf(h));
    }
    if (reels.tens.digits.includes(t)) {
      reels.tens.currentDigit = t;
      reels.tens.applyVisualOffset(reels.tens.digits.indexOf(t));
    }
    if (reels.ones.digits.includes(o)) {
      reels.ones.currentDigit = o;
      reels.ones.applyVisualOffset(reels.ones.digits.indexOf(o));
    }
    resultValueEl.textContent = `${latest.number}번 (${pad3(latest.number)})`;
  }

  renderHistory();
  syncUI();
})();
