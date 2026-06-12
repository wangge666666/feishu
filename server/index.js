// === Douyin video data crawler - Express server ===
// Uses Playwright headless browser + network interception to capture douyin API data

const express = require("express");
const cors = require("cors");
const path = require("path");
const { chromium } = require("playwright");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "..")));

// === Browser pool ===
let browserInstance = null;

async function getBrowser() {
  if (!browserInstance || !browserInstance.isConnected()) {
    browserInstance = await chromium.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-blink-features=AutomationControlled",
      ],
    });
    console.log("[Browser] Chromium launched");
  }
  return browserInstance;
}

// === Format timestamp ===
function formatTimestamp(ts) {
  if (!ts) return "";
  const n = Number(ts);
  const ms = n > 1000000000000 ? n : n * 1000;
  const d = new Date(ms);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// === Parse number from douyin count format ===
function parseCount(val) {
  if (val === null || val === undefined) return 0;
  return Number(val) || 0;
}

// === Extract douyin video data using Playwright + network interception ===
async function fetchDouyinWithBrowser(videoUrl) {
  console.log(`[Playwright] Fetching: ${videoUrl}`);

  const browser = await getBrowser();
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    viewport: { width: 1920, height: 1080 },
    locale: "zh-CN",
  });

  const page = await context.newPage();

  // Intercept the aweme/detail API response to capture video data
  let apiData = null;
  let apiResolve = null;
  const apiPromise = new Promise((resolve) => {
    apiResolve = resolve;
  });

  page.on("response", async (response) => {
    const url = response.url();
    if (url.includes("/aweme/v1/web/aweme/detail/")) {
      try {
        const json = await response.json();
        apiData = json;
        apiResolve(json);
      } catch (e) {
        // ignore parse errors
      }
    }
  });

  try {
    // Navigate to the douyin video page
    await page.goto(videoUrl, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    // Wait for the aweme/detail API response (timeout: 15s)
    const timeoutPromise = new Promise((resolve) =>
      setTimeout(() => resolve(null), 15000)
    );
    const result = await Promise.race([apiPromise, timeoutPromise]);

    // Get final URL (in case of redirects from short links)
    const finalUrl = page.url();

    if (!apiData) {
      // Fallback: try to extract from DOM/RENDER_DATA
      console.log("[Playwright] API intercept timed out, trying DOM extraction...");
      const domData = await extractFromDOM(page);
      if (domData) {
        domData.videoUrl = finalUrl || videoUrl;
        return domData;
      }
      throw new Error("未能获取视频数据，抖音API响应超时");
    }

    // Parse API response
    const detail = apiData.aweme_detail;
    if (!detail) {
      throw new Error("API返回数据格式异常");
    }

    const author = detail.author || {};
    const stats = detail.statistics || {};

    const data = {
      platform: "douyin",
      platformLabel: "抖音",
      videoUrl: finalUrl || videoUrl,
      ownerName: author.nickname || author.unique_id || author.short_id || "",
      title: detail.desc || detail.preview_title || detail.title || "",
      desc: detail.desc || "",
      coverUrl:
        (detail.video &&
          detail.video.cover &&
          detail.video.cover.url_list &&
          detail.video.cover.url_list[0]) ||
        (detail.cover &&
          detail.cover.url_list &&
          detail.cover.url_list[0]) ||
        "",
      pubdate: detail.create_time || 0,
      pubdateStr: formatTimestamp(detail.create_time),
      stat: {
        view: parseCount(stats.play_count),
        like: parseCount(stats.digg_count),
        comment: parseCount(stats.comment_count),
        share: parseCount(stats.share_count),
        favorite: parseCount(stats.collect_count),
        danmaku: 0,
        coin: 0,
      },
    };

    console.log(
      `[Playwright] Success: "${data.title}" by ${data.ownerName} | Views: ${data.stat.view} Likes: ${data.stat.like}`
    );
    return data;
  } finally {
    await context.close();
  }
}

// === Fallback: DOM extraction ===
async function extractFromDOM(page) {
  return await page.evaluate(() => {
    // Try RENDER_DATA first
    var renderEl = document.getElementById("RENDER_DATA");
    if (renderEl) {
      try {
        var raw = renderEl.textContent || "";
        var decoded = raw.startsWith("%") ? decodeURIComponent(raw) : raw;
        var rd = JSON.parse(decoded);

        // Search for aweme data in RENDER_DATA
        function findAwemeData(obj, depth) {
          if (!obj || typeof obj !== "object" || depth > 8) return null;
          for (var k in obj) {
            if (k === "aweme_detail" || k === "awemeDetail") return obj[k];
            if (k === "statistics" && obj.author) return obj;
            var found = findAwemeData(obj[k], depth + 1);
            if (found) return found;
          }
          return null;
        }

        var aweme = findAwemeData(rd, 0);
        if (aweme) {
          var author = aweme.author || {};
          var stats = aweme.statistics || {};
          return {
            platform: "douyin",
            platformLabel: "抖音",
            ownerName: author.nickname || author.unique_id || "",
            title: aweme.desc || aweme.title || "",
            desc: aweme.desc || "",
            coverUrl: (aweme.video && aweme.video.cover && aweme.video.cover.url_list && aweme.video.cover.url_list[0]) || "",
            pubdate: aweme.create_time || 0,
            pubdateStr: "",
            stat: {
              view: Number(stats.play_count) || 0,
              like: Number(stats.digg_count) || 0,
              comment: Number(stats.comment_count) || 0,
              share: Number(stats.share_count) || 0,
              favorite: Number(stats.collect_count) || 0,
              danmaku: 0,
              coin: 0,
            },
          };
        }
      } catch (e) {}
    }

    // Fallback: visible DOM elements
    var title = document.title || "";
    var authorEl = document.querySelector('[data-e2e="user-info"]');
    return {
      platform: "douyin",
      platformLabel: "抖音",
      ownerName: authorEl ? authorEl.textContent.trim() : "",
      title: title.replace(" - 抖音", ""),
      desc: "",
      coverUrl: "",
      pubdate: 0,
      pubdateStr: "",
      stat: { view: 0, like: 0, comment: 0, share: 0, favorite: 0, danmaku: 0, coin: 0 },
    };
  });
}

// === ========================= API ROUTES ========================= ===

app.get("/api/fetch", async (req, res) => {
  const url = (req.query.url || "").trim();
  if (!url) {
    return res.status(400).json({ success: false, error: "url参数不能为空" });
  }

  console.log(`[API] Fetch request: ${url}`);

  const isDouyin = url.includes("douyin.com") || url.includes("iesdouyin.com");

  if (!isDouyin) {
    return res.status(400).json({
      success: false,
      error: "当前仅支持抖音链接。B站可直接在前端抓取无需后端。",
    });
  }

  try {
    const data = await fetchDouyinWithBrowser(url);
    res.json({ success: true, data });
  } catch (err) {
    console.error(`[API] Error:`, err.message);
    res.status(500).json({
      success: false,
      error: `抓取失败: ${err.message}`,
    });
  }
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Start
app.listen(PORT, () => {
  console.log(`\n🎬 视频数据抓取后端已启动`);
  console.log(`   Local:    http://localhost:${PORT}`);
  console.log(`   API:      http://localhost:${PORT}/api/fetch?url=...`);
  console.log(`   Plugin:   http://localhost:${PORT}/src/index.html`);
  console.log(`   抓取方式: Playwright + 网络拦截 (aweme/detail API)\n`);
});
