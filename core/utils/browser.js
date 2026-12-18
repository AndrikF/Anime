const fs = require("node:fs");
const path = require("node:path");

let sharedBrowser = null;
let cachedDetection = null;

function detectSystemBrowser() {
  if (cachedDetection !== null) return cachedDetection;

  const pf = process.env.ProgramFiles || "C:\\Program Files";
  const pfx86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const localApp = process.env.LOCALAPPDATA || "";

  const candidates = [
    // Microsoft Edge (preinstalled on Windows 10/11)
    { name: "Microsoft Edge", executablePath: path.join(pfx86, "Microsoft", "Edge", "Application", "msedge.exe") },
    { name: "Microsoft Edge", executablePath: path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe") },
    { name: "Microsoft Edge", executablePath: path.join(localApp, "Microsoft", "Edge", "Application", "msedge.exe") },
    // Google Chrome
    { name: "Google Chrome", executablePath: path.join(pf, "Google", "Chrome", "Application", "chrome.exe") },
    { name: "Google Chrome", executablePath: path.join(pfx86, "Google", "Chrome", "Application", "chrome.exe") },
    { name: "Google Chrome", executablePath: path.join(localApp, "Google", "Chrome", "Application", "chrome.exe") },
    // Brave
    { name: "Brave", executablePath: path.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe") },
    { name: "Brave", executablePath: path.join(pfx86, "BraveSoftware", "Brave-Browser", "Application", "brave.exe") },
    { name: "Brave", executablePath: path.join(localApp, "BraveSoftware", "Brave-Browser", "Application", "brave.exe") },
  ];

  for (const item of candidates) {
    if (item.executablePath && fs.existsSync(item.executablePath)) {
      cachedDetection = item;
      return item;
    }
  }

  cachedDetection = null;
  return null;
}

async function getSharedBrowser() {
  if (sharedBrowser && sharedBrowser.connected) {
    return sharedBrowser;
  }

  const puppeteer = require("puppeteer");
  const detected = detectSystemBrowser();
  const launchOpts = {
    headless: "new",
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    ],
  };

  if (detected?.executablePath) {
    launchOpts.executablePath = detected.executablePath;
  }

  try {
    sharedBrowser = await puppeteer.launch(launchOpts);
  } catch (err) {
    // Fallback if headless: 'new' isn't accepted by a specific browser build
    launchOpts.headless = true;
    sharedBrowser = await puppeteer.launch(launchOpts);
  }

  sharedBrowser.on("disconnected", () => {
    sharedBrowser = null;
  });

  return sharedBrowser;
}

async function closeSharedBrowser() {
  if (sharedBrowser) {
    try {
      await sharedBrowser.close();
    } catch (_) {}
    sharedBrowser = null;
  }
}

module.exports = {
  detectSystemBrowser,
  getSharedBrowser,
  closeSharedBrowser,
};
