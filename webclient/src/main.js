import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LOCALE_URL, buildLocaleResponse } from './interceptor.js';
import { toWebClientUrl } from './links.js';
import { PORTAL_LOCALE_URL, buildPortalResponse, BUNDLE_URL, buildBundleResponse } from './jslocale.js';
import { CONSENT_URL, buildConsentResponse } from './consent.js';
import { buildPageResponse } from './page.js';

const here = import.meta.dirname;
const ZOOM_HOST = /(^|\.)zoom\.(us|com)$/;
const isZoom = (url) => {
  try { const u = new URL(url); return u.protocol === 'https:' && ZOOM_HOST.test(u.hostname); } catch { return false; }
};

function loadUk() {
  try { return JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'uk.json'), 'utf8')); } catch { return {}; }
}

function loadUkPortal() {
  try { return JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'uk-portal.json'), 'utf8')); } catch { return {}; }
}

function loadUkBundle() {
  try { return JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'uk-bundle.json'), 'utf8')); } catch { return {}; }
}

function loadUkConsent() {
  try { return JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'uk-consent.json'), 'utf8')); } catch { return {}; }
}

function loadUkPage() {
  try { return JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'uk-page.json'), 'utf8')); } catch { return {}; }
}

// Collector: every portal string Zoom serves in Russian, and which of them have no
// Ukrainian yet. Written to the app's userData folder for translation.
const portalSeen = {};
const portalMissing = new Set();
let portalTimer;
function recordPortal(seen, missing) {
  Object.assign(portalSeen, seen);
  missing.forEach((k) => portalMissing.add(k));
  clearTimeout(portalTimer);
  portalTimer = setTimeout(() => {
    try {
      const dir = app.getPath('userData');
      fs.writeFileSync(path.join(dir, 'portal-ru.json'), JSON.stringify(portalSeen, null, 1));
      fs.writeFileSync(path.join(dir, 'portal-missing.json'), JSON.stringify([...portalMissing].sort(), null, 1));
      console.log(`zoom-ua: portal strings ${Object.keys(portalSeen).length}, without Ukrainian ${portalMissing.size}`);
    } catch { /* logging only */ }
  }, 1000);
}

// Russian literals found in Zoom's JS bundles that uk-bundle.json does not cover yet.
const bundleMissing = new Set();
let bundleTimer;
function recordBundle(missing) {
  const before = bundleMissing.size;
  missing.forEach((t) => bundleMissing.add(t));
  if (bundleMissing.size === before) return;
  clearTimeout(bundleTimer);
  bundleTimer = setTimeout(() => {
    try {
      fs.writeFileSync(path.join(app.getPath('userData'), 'bundle-missing.json'), JSON.stringify([...bundleMissing].sort(), null, 1));
      console.log(`zoom-ua: bundle strings without Ukrainian ${bundleMissing.size}`);
    } catch { /* logging only */ }
  }, 1000);
}

const seenMissing = new Set();
function recordMissing(keys) {
  const before = seenMissing.size;
  keys.forEach((k) => seenMissing.add(k));
  if (seenMissing.size === before) return;
  console.log(`zoom-ua: ${seenMissing.size} strings without Ukrainian`);
  try {
    fs.writeFileSync(path.join(app.getPath('userData'), 'missing-keys.json'), JSON.stringify([...seenMissing].sort(), null, 1));
  } catch { /* logging only */ }
}

let win;
const START_URL = pathToFileURL(path.join(here, 'start.html')).href;
function open(link) {
  const url = toWebClientUrl(link);
  if (!url || !win) return false;
  win.loadURL(url);
  return true;
}

function wireSession(ses, uk, ukPortal, ukBundle, ukConsent, ukPage) {
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://*.zoom.us/*', 'https://*.zoom.com/*'] }, (details, cb) => {
    cb({ requestHeaders: { ...details.requestHeaders, 'Accept-Language': 'ru-RU' } });
  });
  ses.protocol.handle('https', async (request) => {
    const res = await ses.fetch(request, { bypassCustomProtocolHandlers: true });
    if (LOCALE_URL.test(request.url)) return buildLocaleResponse(res, uk, recordMissing);
    if (PORTAL_LOCALE_URL.test(request.url)) return buildPortalResponse(res, request.url, ukPortal, recordPortal);
    if (CONSENT_URL.test(request.url)) return buildConsentResponse(res, ukConsent, recordBundle);
    if (BUNDLE_URL.test(request.url)) return buildBundleResponse(res, request.url, ukBundle, recordBundle);
    return buildPageResponse(res, request.url, ukPage);
  });
  const allowed = new Set(['media', 'display-capture', 'fullscreen', 'clipboard-sanitized-write']);
  ses.setPermissionRequestHandler((wc, permission, cb, details) => cb(allowed.has(permission) && isZoom(details.requestingUrl)));
  ses.setPermissionCheckHandler((wc, permission, origin) => allowed.has(permission) && isZoom(origin));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 800, title: 'Zoom українською',
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isZoom(url)) return { action: 'allow' };
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  const guard = (e, url) => {
    if (isZoom(url) || url === START_URL) return;
    e.preventDefault();
    if (url.startsWith('https://')) shell.openExternal(url);
  };
  win.webContents.on('will-navigate', guard);
  win.webContents.on('will-redirect', guard);
  win.loadFile(path.join(here, 'start.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv) => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  const link = argv.find((a) => toWebClientUrl(a));
  if (link) open(link);
});
app.on('open-url', (e, url) => { e.preventDefault(); open(url); });

ipcMain.handle('join-link', (event, link) => {
  if (event.senderFrame.url !== START_URL) return false;
  return open(link);
});

app.whenReady().then(() => {
  wireSession(session.defaultSession, loadUk(), loadUkPortal(), loadUkBundle(), loadUkConsent(), loadUkPage());
  createWindow();
  const link = process.argv.find((a) => toWebClientUrl(a));
  if (link) open(link);
  // Portal pages (sign-in, chat, meetings, ...): npm start -- --portal=https://zoom.us/signin
  const portal = process.argv.find((a) => a.startsWith('--portal='))?.slice(9);
  if (portal && isZoom(portal)) win.loadURL(portal);
});
app.on('window-all-closed', () => app.quit());
