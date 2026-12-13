// ----- Configurable parameters -----
const config = {
  numStars: 600,
  speed: 4, // depth units per 60Hz frame (scaled by elapsed time)
  maxZ: 1000, // spawn depth (far plane)
  minSize: 0.5, // pixel size at far plane
  maxSize: 4, // pixel size at near plane
  baseColor: { r: 255, g: 255, b: 255 }, // base star color (white)
  colorVariation: 40, // +/- random variation per channel for tint
  colorBuckets: 8, // distinct star colors; stars of one color are drawn in a single fill
  maxDpr: 2, // cap canvas pixel density; tiny stars gain nothing above 2x
};

const canvas = document.createElement("canvas");
canvas.setAttribute("aria-hidden", "true");
document.body.appendChild(canvas);
const ctx = canvas.getContext("2d");

const quoteFigureEl = document.querySelector(".quote__figure");
const quoteTextEl = document.querySelector(".quote__text");
const quoteAuthorEl = document.querySelector(".quote__author");

const FRAME_MS = 1000 / 60;
const MAX_DT = 50 / FRAME_MS; // clamp so a backgrounded tab doesn't cause a jump
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

let width, height;
let palette = []; // palette[i] is the fill color of buckets[i]
let buckets = []; // stars grouped by color so each group is one canvas fill
let lastTs = null;
let rafId = null;
let resizePending = false;

function random(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(value, lo, hi) {
  return Math.min(Math.max(value, lo), hi);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const LAST_QUOTE_INDEX_KEY = "lastQuoteIndex";

// pick a random quote, avoiding the one shown on the previous load
// (tracked via localStorage so it persists across reloads)
function pickQuote(quotes) {
  if (!quotes || quotes.length === 0) return undefined;
  if (quotes.length === 1) return quotes[0];

  let lastIndex = -1;
  try {
    const stored = localStorage.getItem(LAST_QUOTE_INDEX_KEY);
    const parsed = stored === null ? NaN : Number(stored);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed < quotes.length) {
      lastIndex = parsed;
    }
  } catch {
    // localStorage unavailable (privacy mode, sandboxed iframe, etc.)
  }

  let index;
  do {
    index = Math.floor(Math.random() * quotes.length);
  } while (index === lastIndex);

  try {
    localStorage.setItem(LAST_QUOTE_INDEX_KEY, String(index));
  } catch {
    // ignore - quote will just be picked fully at random next time
  }
  return quotes[index];
}

// width/height stay in CSS pixels (star projection depends on them); the
// backing store is scaled by devicePixelRatio and the context transformed
function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, config.maxDpr);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// a DPR change (zoom, moving between monitors) doesn't fire "resize" on all
// browsers; watch the current DPR and re-arm after each change
function watchDevicePixelRatio() {
  const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  mq.addEventListener(
    "change",
    () => {
      scheduleResize();
      watchDevicePixelRatio();
    },
    { once: true },
  );
}

function scheduleResize() {
  if (resizePending) return;
  resizePending = true;
  requestAnimationFrame(() => {
    resizePending = false;
    resizeCanvas();
    render(); // resizing clears the canvas; repaint (matters when loop is paused)
  });
}

function startLoop() {
  if (rafId !== null) return;
  lastTs = null;
  rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = null;
}

function applyMotionPreference() {
  if (reducedMotionQuery.matches) {
    stopLoop();
    render();
  } else {
    startLoop();
  }
}

function init() {
  resizeCanvas();

  for (let i = 0; i < config.colorBuckets; i++) {
    palette.push(makeColor());
    buckets.push([]);
  }
  for (let i = 0; i < config.numStars; i++) {
    buckets[i % buckets.length].push(makeStar(true));
  }

  fetch("quotes.json")
    .then((res) => {
      if (!res.ok) throw new Error(`quotes.json: HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      const quotes = Array.isArray(data?.quotes) ? data.quotes.filter(isValidQuote) : [];
      if (quotes.length === 0) throw new Error("quotes.json has no valid quotes");
      renderQuote(pickQuote(quotes));
    })
    .catch((err) => console.warn("Could not load quote:", err));

  window.addEventListener("resize", scheduleResize);
  watchDevicePixelRatio();
  reducedMotionQuery.addEventListener("change", applyMotionPreference);

  applyMotionPreference();
}

function tick(ts) {
  const dt = lastTs === null ? 0 : Math.min((ts - lastTs) / FRAME_MS, MAX_DT);
  lastTs = ts;
  step(dt);
  render();
  rafId = requestAnimationFrame(tick);
}

// advance star depths; `dt` is in 60Hz-frame units
function step(dt) {
  for (const bucket of buckets) {
    for (const star of bucket) {
      star.z -= config.speed * dt;
      if (star.z <= 1) {
        resetStar(star, false);
      }
    }
  }
}

function render() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);

  const halfWidth = width / 2;
  const halfHeight = height / 2;

  // one path + fill per color instead of per star
  for (let i = 0; i < buckets.length; i++) {
    ctx.fillStyle = palette[i];
    ctx.beginPath();

    for (const star of buckets[i]) {
      const sx = (star.x / star.z) * halfWidth + halfWidth;
      const sy = (star.y / star.z) * halfHeight + halfHeight;

      if (sx < 0 || sx > width || sy < 0 || sy > height) {
        resetStar(star, false);
        continue;
      }

      const depthRatio = 1 - star.z / config.maxZ; // 0 (far) -> 1 (near)
      const radius = lerp(config.minSize, config.maxSize, depthRatio) / 2;

      ctx.moveTo(sx + radius, sy); // start a new subpath so arcs aren't joined by lines
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    }

    ctx.fill();
  }
}

function isValidQuote(q) {
  return (
    typeof q?.text === "string" &&
    q.text.trim() !== "" &&
    typeof q.author === "string" &&
    q.author.trim() !== ""
  );
}

// fill the (initially hidden) quote markup; all text goes through
// textContent so quotes.json can never inject markup
function renderQuote(quote) {
  quoteTextEl.textContent = quote.text;

  quoteAuthorEl.textContent = "";
  quoteAuthorEl.appendChild(document.createTextNode("— "));

  const link = isHttpUrl(quote.link) ? quote.link : null;
  const nameEl = document.createElement(link ? "a" : "span");
  nameEl.textContent = quote.author;
  if (link) {
    nameEl.className = "quote__link";
    nameEl.href = link;
    nameEl.target = "_blank";
    nameEl.rel = "noopener noreferrer";
  }
  quoteAuthorEl.appendChild(nameEl);

  quoteFigureEl.hidden = false;
}

// only allow http(s) links to be rendered as anchors, guarding against
// javascript: or other unsafe schemes if quotes.json is ever untrusted
function isHttpUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url, window.location.href);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

// (re)initialize a star in place; if `randomDepth` is true, place it at a
// random depth (used for initial population so stars appear gradually
// rather than all popping in at the far plane at once)
function resetStar(star, randomDepth) {
  const z = randomDepth ? random(1, config.maxZ) : config.maxZ;
  // clamp x/y to |x|,|y| <= z so the projected position is already on-screen
  // for this depth — avoids an instant cull-and-respawn-at-maxZ on frame 1
  const maxX = Math.min(width / 2, z);
  const maxY = Math.min(height / 2, z);

  star.x = random(-maxX, maxX);
  star.y = random(-maxY, maxY);
  star.z = z;
  return star;
}

// random slightly-tinted star color (rgb() string)
function makeColor() {
  const channel = (base) => Math.round(clamp(base + random(-config.colorVariation, config.colorVariation), 0, 255));
  return `rgb(${channel(config.baseColor.r)}, ${channel(config.baseColor.g)}, ${channel(config.baseColor.b)})`;
}

function makeStar(randomDepth) {
  return resetStar({}, randomDepth);
}

init();
