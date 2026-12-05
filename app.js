// SnowMatch front-end — plain JS memory-match game + leaderboard client.

const EMOJIS = ["🎄", "🎁", "⛄", "🦌", "🔔", "⭐", "🍬", "🕯️"];
const PAIRS = EMOJIS.length;

const $ = (sel) => document.querySelector(sel);

let deck = []; // [{ emoji, matched }]
let firstPick = null; // index of the face-up card awaiting a partner
let lockBoard = false;
let moves = 0;
let matchedPairs = 0;
let startedAt = null; // ms timestamp of the first flip
let timerId = null;
let finalSeconds = 0;
let submitted = false;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function elapsedSeconds() {
  if (!startedAt) return 0;
  return Math.floor((Date.now() - startedAt) / 1000);
}

function startTimerIfNeeded() {
  if (startedAt) return;
  startedAt = Date.now();
  timerId = setInterval(() => {
    $("#time").textContent = formatTime(elapsedSeconds());
  }, 250);
}

function stopTimer() {
  if (timerId) clearInterval(timerId);
  timerId = null;
}

function updateStats() {
  $("#moves").textContent = String(moves);
  $("#pairs").textContent = `${matchedPairs} / ${PAIRS}`;
}

function buildBoard() {
  const board = $("#board");
  board.textContent = "";
  deck.forEach((card, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card3d";
    btn.setAttribute("aria-label", "Hidden card");

    const inner = document.createElement("div");
    inner.className = "inner";

    const back = document.createElement("div");
    back.className = "face back";
    back.textContent = "❄️";

    const front = document.createElement("div");
    front.className = "face front";
    front.textContent = card.emoji;

    inner.append(back, front);
    btn.appendChild(inner);
    btn.addEventListener("click", () => onCardClick(idx, btn));
    board.appendChild(btn);
  });
}

function onCardClick(idx, btn) {
  if (lockBoard) return;
  const card = deck[idx];
  if (card.matched || btn.classList.contains("flipped")) return;

  startTimerIfNeeded();
  btn.classList.add("flipped");
  btn.setAttribute("aria-label", `Card showing ${card.emoji}`);

  if (firstPick === null) {
    firstPick = idx;
    return;
  }

  // Second card of the pair attempt — that counts as one move.
  moves++;
  const firstIdx = firstPick;
  const firstBtn = $("#board").children[firstIdx];
  firstPick = null;

  if (deck[firstIdx].emoji === card.emoji) {
    deck[firstIdx].matched = true;
    card.matched = true;
    firstBtn.classList.add("matched");
    btn.classList.add("matched");
    matchedPairs++;
    updateStats();
    if (matchedPairs === PAIRS) onWin();
  } else {
    lockBoard = true;
    updateStats();
    setTimeout(() => {
      firstBtn.classList.remove("flipped");
      btn.classList.remove("flipped");
      firstBtn.setAttribute("aria-label", "Hidden card");
      btn.setAttribute("aria-label", "Hidden card");
      lockBoard = false;
    }, 850);
  }
  updateStats();
}

function onWin() {
  stopTimer();
  finalSeconds = Math.max(1, elapsedSeconds());
  $("#time").textContent = formatTime(finalSeconds);
  $("#winSummary").textContent =
    `You found all ${PAIRS} pairs in ${moves} moves and ${formatTime(finalSeconds)}.`;
  $("#winPanel").hidden = false;
  $("#playerName").focus();
}

function newGame() {
  stopTimer();
  deck = shuffle([...EMOJIS, ...EMOJIS]).map((emoji) => ({ emoji, matched: false }));
  firstPick = null;
  lockBoard = false;
  moves = 0;
  matchedPairs = 0;
  startedAt = null;
  finalSeconds = 0;
  submitted = false;
  $("#time").textContent = "0:00";
  $("#winPanel").hidden = true;
  $("#scoreMsg").textContent = "";
  $("#scoreError").textContent = "";
  $("#scoreForm").querySelector('button[type="submit"]').disabled = false;
  buildBoard();
  updateStats();
}

// ---------- leaderboard ----------

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function renderScores(scores) {
  const list = $("#scoresList");
  list.textContent = "";
  $("#scoresEmpty").hidden = scores.length > 0;
  scores.forEach((s, i) => {
    const li = document.createElement("li");

    const rank = document.createElement("span");
    rank.className = "rank";
    rank.textContent = `#${i + 1}`;

    const who = document.createElement("span");
    who.className = "who";
    who.textContent = s.name;

    const what = document.createElement("span");
    what.className = "what";
    what.textContent = `${s.moves} moves · ${formatTime(s.seconds)}`;

    li.append(rank, who, what);
    list.appendChild(li);
  });
}

async function loadScores() {
  try {
    const data = await api("/api/scores");
    renderScores(data.scores || []);
  } catch (e) {
    $("#scoresError").textContent = "Leaderboard unavailable right now.";
  }
}

async function onScoreSubmit(ev) {
  ev.preventDefault();
  if (submitted) return;
  const err = $("#scoreError");
  const msg = $("#scoreMsg");
  err.textContent = "";
  msg.textContent = "";
  const btn = ev.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const data = await api("/api/scores", {
      method: "POST",
      body: JSON.stringify({
        name: $("#playerName").value.trim(),
        moves,
        seconds: finalSeconds,
      }),
    });
    submitted = true;
    msg.textContent = data.rank
      ? `🏆 You made the leaderboard at #${data.rank}!`
      : "Score saved — just outside the top 10 this time. Play again!";
    await loadScores();
  } catch (e) {
    err.textContent = e.message;
    btn.disabled = false;
  }
}

// ---------- boot ----------

function init() {
  $("#newGameBtn").addEventListener("click", newGame);
  $("#scoreForm").addEventListener("submit", onScoreSubmit);
  newGame();
  loadScores();
}

init();
