(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const speedEl = document.getElementById("speed");
  const lengthEl = document.getElementById("length");
  const bestEl = document.getElementById("best");
  const statusEl = document.getElementById("status");
  const pauseBtn = document.getElementById("pauseBtn");
  const touchBtns = document.querySelectorAll("[data-dir]");

  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayBody = document.getElementById("overlayBody");
  const overlayHint = document.getElementById("overlayHint");
  const primaryBtn = document.getElementById("primaryBtn");
  const secondaryBtn = document.getElementById("secondaryBtn");

  if (
    !canvas ||
    !ctx ||
    !scoreEl ||
    !speedEl ||
    !lengthEl ||
    !bestEl ||
    !statusEl ||
    !pauseBtn ||
    !overlay ||
    !overlayTitle ||
    !overlayBody ||
    !overlayHint ||
    !primaryBtn ||
    !secondaryBtn
  ) {
    return;
  }

  const GRID = 10;
  const BASE_TICK_MS = 180; // 起始速度：每 0.18 秒走一格
  const MIN_TICK_MS = 80; // 最高速度上限
  const SPEEDUP_PER_APPLE_MS = 6;
  const BOOST_MULTIPLIER = 0.4; // 按住空白鍵加速

  const COLORS = {
    grid: "rgba(255,255,255,.06)",
    wall: "#ff3b30",
    snakeHead: "#6BE4FF",
    snakeBody: "rgba(107,228,255,.58)",
    apple: "#FF5C7A",
    appleGlow: "rgba(255,92,122,.25)",
    textMuted: "rgba(167,176,230,.85)",
  };

  /** @type {"start"|"playing"|"paused"|"gameover"|"win"} */
  let state = "start";
  let snake = [];
  let dir = { x: 1, y: 0 };
  let pendingDir = { x: 1, y: 0 };
  let apple = null;
  let score = 0;
  let baseTickMs = BASE_TICK_MS;
  let holdSpace = false;
  let lastStepAt = 0;
  let bestScore = 0;
  let touchStart = null;

  function cellKey(c) {
    return `${c.x},${c.y}`;
  }

  function inBounds(c) {
    return c.x >= 0 && c.x < GRID && c.y >= 0 && c.y < GRID;
  }

  function currentTickMs() {
    if (!holdSpace) return baseTickMs;
    return Math.max(180, Math.round(baseTickMs * BOOST_MULTIPLIER));
  }

  function loadBestScore() {
    try {
      const raw = localStorage.getItem("snake_best");
      const parsed = Number.parseInt(raw || "", 10);
      bestScore = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    } catch {
      bestScore = 0;
    }
  }

  function saveBestScore() {
    try {
      localStorage.setItem("snake_best", String(bestScore));
    } catch {
      // ignore localStorage failures (privacy mode / quota)
    }
  }

  function updateBestScore() {
    if (score > bestScore) {
      bestScore = score;
      saveBestScore();
    }
  }

  function statusText() {
    if (state === "start") return "待機";
    if (state === "playing") return "遊戲中";
    if (state === "paused") return "暫停";
    if (state === "gameover") return "失敗";
    if (state === "win") return "勝利";
    return "待機";
  }

  function updateHud() {
    scoreEl.textContent = String(score);
    speedEl.textContent = (BASE_TICK_MS / currentTickMs()).toFixed(2);
    lengthEl.textContent = String(snake.length);
    bestEl.textContent = String(bestScore);
    statusEl.textContent = statusText();
  }

  function showOverlay(kind) {
    overlay.hidden = false;
    state = kind;
    updateHud();
    if (kind === "start") {
      overlayTitle.textContent = "貪吃蛇";
      overlayBody.innerHTML =
        "<p>按「開始」進入遊戲，使用 W / A / S / D 或方向鍵控制方向。</p>" +
        "<p>每吃一顆蘋果加 1 分，蛇身增加 1 格，速度逐漸上升。</p>";
      overlayHint.innerHTML = "遊戲中按住 <kbd>Space</kbd> 加速，按 <kbd>P</kbd> 暫停。";
      primaryBtn.textContent = "開始";
      secondaryBtn.textContent = "重新開始";
      secondaryBtn.disabled = true;
      primaryBtn.focus();
    } else if (kind === "paused") {
      overlayTitle.textContent = "已暫停";
      overlayBody.innerHTML =
        "<p>遊戲暫停中。</p>" +
        `<p>目前分數：<b>${score}</b>　長度：<b>${snake.length}</b></p>`;
      overlayHint.innerHTML = "按「繼續」或按 <kbd>P</kbd> 返回遊戲。";
      primaryBtn.textContent = "繼續";
      secondaryBtn.textContent = "回到開始畫面";
      secondaryBtn.disabled = false;
      primaryBtn.focus();
    } else if (kind === "gameover") {
      overlayTitle.textContent = "Game Over";
      overlayBody.innerHTML =
        "<p>撞到紅色牆壁或蛇身，遊戲結束。</p>" +
        `<p>分數：<b>${score}</b>　長度：<b>${snake.length}</b>　最佳：<b>${bestScore}</b></p>`;
      overlayHint.innerHTML = "按「重新開始」再玩一次。";
      primaryBtn.textContent = "重新開始";
      secondaryBtn.textContent = "回到開始畫面";
      secondaryBtn.disabled = false;
      primaryBtn.focus();
    } else if (kind === "win") {
      overlayTitle.textContent = "你贏了！";
      overlayBody.innerHTML =
        "<p>蛇身已佔滿 100 格，達成勝利條件。</p>" +
        `<p>最終分數：<b>${score}</b>　最佳：<b>${bestScore}</b></p>`;
      overlayHint.innerHTML = "按「重新開始」可再挑戰。";
      primaryBtn.textContent = "重新開始";
      secondaryBtn.textContent = "回到開始畫面";
      secondaryBtn.disabled = false;
      primaryBtn.focus();
    }
  }

  function hideOverlay() {
    overlay.hidden = true;
    updateHud();
  }

  function randomEmptyCell() {
    const occupied = new Set(snake.map(cellKey));
    const empties = [];
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const key = `${x},${y}`;
        if (!occupied.has(key)) empties.push({ x, y });
      }
    }
    if (empties.length === 0) return null;
    return empties[(Math.random() * empties.length) | 0];
  }

  function placeApple() {
    apple = randomEmptyCell();
  }

  function resetGame() {
    score = 0;
    baseTickMs = BASE_TICK_MS;
    holdSpace = false;
    lastStepAt = performance.now();
    const startCell = { x: Math.floor(GRID / 2), y: Math.floor(GRID / 2) };
    snake = [startCell];
    dir = { x: 1, y: 0 };
    pendingDir = { x: 1, y: 0 };
    placeApple();
    updateHud();
  }

  function requestDir(next) {
    if (next.x === -dir.x && next.y === -dir.y) return;
    pendingDir = next;
  }

  function endGame(kind) {
    updateBestScore();
    showOverlay(kind);
  }

  function pauseGame() {
    if (state !== "playing") return;
    holdSpace = false;
    showOverlay("paused");
  }

  function resumeGame() {
    if (state !== "paused") return;
    state = "playing";
    hideOverlay();
    lastStepAt = performance.now();
    updateHud();
  }

  function step() {
    dir = pendingDir;
    const head = snake[0];
    const next = { x: head.x + dir.x, y: head.y + dir.y };

    if (!inBounds(next)) {
      endGame("gameover");
      return;
    }

    const ateApple = apple && next.x === apple.x && next.y === apple.y;
    const nextKey = cellKey(next);
    const bodyToCheck = ateApple ? snake : snake.slice(0, -1);
    const hitsSelf = bodyToCheck.some((part) => cellKey(part) === nextKey);
    if (hitsSelf) {
      endGame("gameover");
      return;
    }

    snake.unshift(next);
    if (ateApple) {
      score += 1;
      baseTickMs = Math.max(MIN_TICK_MS, baseTickMs - SPEEDUP_PER_APPLE_MS);
      placeApple();
    } else {
      snake.pop();
    }

    if (snake.length === GRID * GRID) {
      updateHud();
      endGame("win");
      return;
    }
    updateHud();
  }

  function drawGrid(cellSize, pad) {
    ctx.save();
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 1;

    for (let i = 0; i <= GRID; i++) {
      const x = pad + i * cellSize;
      const y = pad + i * cellSize;
      ctx.beginPath();
      ctx.moveTo(x, pad);
      ctx.lineTo(x, pad + GRID * cellSize);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(pad + GRID * cellSize, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCell(cellSize, pad, c, fill, r = 8) {
    const x = pad + c.x * cellSize;
    const y = pad + c.y * cellSize;
    const inset = Math.max(2, Math.floor(cellSize * 0.12));
    const w = cellSize - inset * 2;
    const h = cellSize - inset * 2;
    const px = x + inset;
    const py = y + inset;

    ctx.save();
    ctx.fillStyle = fill;
    roundRect(px, py, w, h, Math.min(r, Math.floor(w / 2), Math.floor(h / 2)));
    ctx.fill();
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function draw() {
    const dpr = Math.max(1, Math.floor(window.devicePixelRatio || 1));
    const cssSize = Math.min(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height);
    const target = Math.round(cssSize * dpr);
    if (canvas.width !== target || canvas.height !== target) {
      canvas.width = target;
      canvas.height = target;
    }

    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);

    // 計算格子大小與邊距（留一點 padding）
    const pad = Math.round(size * 0.045);
    const cellSize = Math.floor((size - pad * 2) / GRID);
    const boardSize = cellSize * GRID;
    const ox = Math.floor((size - boardSize) / 2);
    const oy = ox;

    // 外框
    ctx.save();
    ctx.strokeStyle = COLORS.wall;
    ctx.lineWidth = 2;
    roundRect(ox - 2, oy - 2, boardSize + 4, boardSize + 4, 14);
    ctx.stroke();
    ctx.restore();

    drawGrid(cellSize, ox);

    // 蘋果
    if (apple) {
      // glow
      ctx.save();
      ctx.fillStyle = COLORS.appleGlow;
      drawCell(cellSize, ox, apple, COLORS.appleGlow, 10);
      ctx.restore();

      drawCell(cellSize, ox, apple, COLORS.apple, 10);
    }

    // 蛇
    snake.forEach((c, i) => {
      if (i === 0) drawCell(cellSize, ox, c, COLORS.snakeHead, 10);
      else drawCell(cellSize, ox, c, COLORS.snakeBody, 10);
    });

    // 畫面提示
    ctx.save();
    ctx.fillStyle = COLORS.textMuted;
    ctx.font = `${Math.max(12, Math.floor(size * 0.018))}px ui-sans-serif, system-ui`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const label =
      state === "playing"
        ? "按住 Space 加速，按 P 暫停"
        : state === "start"
          ? "點擊開始遊戲"
          : state === "paused"
            ? "遊戲暫停中"
            : "";
    if (label) ctx.fillText(label, ox, oy + boardSize + Math.floor(size * 0.014));
    ctx.restore();
  }

  function loop(now) {
    if (state === "playing") {
      if (now - lastStepAt >= currentTickMs()) {
        lastStepAt = now;
        step();
      }
    }
    draw();
    requestAnimationFrame(loop);
  }

  function startPlaying() {
    resetGame();
    state = "playing";
    hideOverlay();
    lastStepAt = performance.now();
  }

  function backToStart() {
    resetGame();
    showOverlay("start");
  }

  function dirFromKey(k) {
    if (k === "a" || k === "A" || k === "ArrowLeft") return { x: -1, y: 0 };
    if (k === "d" || k === "D" || k === "ArrowRight") return { x: 1, y: 0 };
    if (k === "w" || k === "W" || k === "ArrowUp") return { x: 0, y: -1 };
    if (k === "s" || k === "S" || k === "ArrowDown") return { x: 0, y: 1 };
    return null;
  }

  window.addEventListener("keydown", (e) => {
    const k = e.key;
    if (k === " ") {
      e.preventDefault();
      holdSpace = true;
      updateHud();
      return;
    }
    if (k === "r" || k === "R") {
      e.preventDefault();
      backToStart();
      return;
    }
    if (k === "p" || k === "P") {
      e.preventDefault();
      if (state === "playing") pauseGame();
      else if (state === "paused") resumeGame();
      return;
    }

    const next = dirFromKey(k);
    if (next) {
      e.preventDefault();
      requestDir(next);
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === " ") {
      holdSpace = false;
      updateHud();
    }
  });

  primaryBtn.addEventListener("click", () => {
    if (state === "start" || state === "gameover" || state === "win") {
      startPlaying();
    } else if (state === "paused") {
      resumeGame();
    }
  });

  secondaryBtn.addEventListener("click", () => {
    if (state === "start") {
      resetGame();
      showOverlay("start");
      return;
    }
    if (state === "paused" || state === "gameover" || state === "win") {
      backToStart();
      return;
    }
  });

  canvas.addEventListener("click", () => {
    if (state === "start") startPlaying();
  });

  pauseBtn.addEventListener("click", () => {
    if (state === "playing") pauseGame();
    else if (state === "paused") resumeGame();
  });

  function requestDirName(name) {
    if (name === "up") requestDir({ x: 0, y: -1 });
    else if (name === "down") requestDir({ x: 0, y: 1 });
    else if (name === "left") requestDir({ x: -1, y: 0 });
    else if (name === "right") requestDir({ x: 1, y: 0 });
  }

  touchBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      requestDirName(btn.dataset.dir || "");
    });
  });

  canvas.addEventListener("touchstart", (e) => {
    const t = e.changedTouches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  }, { passive: true });

  canvas.addEventListener("touchend", (e) => {
    if (!touchStart) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x;
    const dy = t.clientY - touchStart.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const threshold = 18;
    if (absX < threshold && absY < threshold) {
      touchStart = null;
      return;
    }
    if (absX > absY) requestDir(dx > 0 ? { x: 1, y: 0 } : { x: -1, y: 0 });
    else requestDir(dy > 0 ? { x: 0, y: 1 } : { x: 0, y: -1 });
    touchStart = null;
  }, { passive: true });

  // Boot
  loadBestScore();
  resetGame();
  showOverlay("start");
  requestAnimationFrame(loop);
})();

