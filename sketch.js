// ----- Configurable parameters -----
const config = {
  numStars: 600,
  speed: 4, // depth units per frame
  maxZ: 1000, // spawn depth (far plane)
  minSize: 0.5, // pixel size at far plane
  maxSize: 4, // pixel size at near plane
  baseColor: { r: 255, g: 255, b: 255 }, // base star color (white)
  colorVariation: 40, // +/- random variation per channel for tint
};

const canvas = document.createElement("canvas");
canvas.setAttribute("aria-hidden", "true");
document.body.appendChild(canvas);
const ctx = canvas.getContext("2d");

const quoteEl = document.querySelector(".quote");
const quoteTextEl = document.querySelector(".quote__text");
const quoteAuthorEl = document.querySelector(".quote__author");

let width, height;
let stars = [];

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

function resizeCanvas() {
  width = canvas.width = window.innerWidth;
  height = canvas.height = window.innerHeight;
}

function init() {
  resizeCanvas();

  for (let i = 0; i < config.numStars; i++) {
    stars.push(makeStar(true));
  }

  fetch("quotes.json")
    .then((res) => res.json())
    .then((data) => {
      const quote = pickQuote(data?.quotes);
      if (quote) {
        renderQuote(quote);
      }
    })
    .catch(() => {});

  window.addEventListener("resize", resizeCanvas);

  requestAnimationFrame(draw);
}

function draw() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);

  const halfWidth = width / 2;
  const halfHeight = height / 2;

  for (const star of stars) {
    star.z -= config.speed;
    if (star.z <= 1) {
      resetStar(star, false);
    }

    const sx = (star.x / star.z) * halfWidth + halfWidth;
    const sy = (star.y / star.z) * halfHeight + halfHeight;

    if (sx < 0 || sx > width || sy < 0 || sy > height) {
      resetStar(star, false);
      continue;
    }

    const depthRatio = 1 - star.z / config.maxZ; // 0 (far) -> 1 (near)
    const size = lerp(config.minSize, config.maxSize, depthRatio);

    ctx.fillStyle = star.color;
    ctx.beginPath();
    ctx.arc(sx, sy, size / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  requestAnimationFrame(draw);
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

  quoteEl.hidden = false;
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
  const r = clamp(config.baseColor.r + random(-config.colorVariation, config.colorVariation), 0, 255);
  const g = clamp(config.baseColor.g + random(-config.colorVariation, config.colorVariation), 0, 255);
  const b = clamp(config.baseColor.b + random(-config.colorVariation, config.colorVariation), 0, 255);

  star.x = random(-maxX, maxX);
  star.y = random(-maxY, maxY);
  star.z = z;
  star.color = `rgb(${r}, ${g}, ${b})`;
  return star;
}

function makeStar(randomDepth) {
  return resetStar({}, randomDepth);
}

init();
