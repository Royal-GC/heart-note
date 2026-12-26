'use strict';

const $ = (id) => document.getElementById(id);
const tokenKey = 'heart-note-session';
const draftKey = 'heart-note-draft-v2';
const quickLabels = { miss: '想你了', hug: '抱抱', goodnight: '晚安', home: '到家啦' };
const reactionIcons = { miss: '♡', hug: '✿', goodnight: '☾', home: '⌂' };
const errorLabels = {
  unauthorized: '这个登录已失效，请重新配对。',
  invalid_invite: '没找到这个配对码，请核对一下。',
  invite_expired: '配对码已过期，请让对方打开信箱取新码。',
  room_full: '这个信箱里已经有两个人了。',
  invalid_message: '这条消息无法寄出，请检查内容。',
  invalid_reply: '找不到引用的消息，请取消引用后重试。',
  message_conflict: '消息暂时无法寄出，请重试。',
  invalid_request: '请检查输入的内容。',
  invalid_state: '请检查选中的日期。',
  invalid_anniversary: '纪念日不能晚于今天。',
  invalid_photo: '这张图片打不开，请换一张照片。',
  invalid_cover: '合照格式无法识别，请换一张照片。',
  not_paired: '请先完成两个人的配对，再设置合照。',
  invalid_voice: '语音无法发送或播放，请重试。',
  voice_too_large: '语音太长，请录短一点。',
  voice_quota_exceeded: '信箱的语音空间已用完。',
  photo_too_large: '这张照片太大，请选一张较小的。',
  photo_quota_exceeded: '信箱的照片空间已用完。',
  photo_storage_low: '服务器存储空间不足，照片未保存，请稍后再试。',
  message_not_found: '找不到这条消息。',
  not_message_author: '只能撤回自己发的消息。',
  invalid_meal: '这条吃饭打卡无效，请重新选择。',
  meal_slot_taken: '这餐的打卡刚刚更新了，请重新确认。',
  meal_not_current: '这张照片已经替换过，请重新确认。',
  meal_day_closed: '这一天的打卡已归档，可以查看和保存照片。',
  meal_conflict: '打卡内容有变化，请重新选择照片。',
  meal_quota_exceeded: '打卡相册的空间已满。',
  vault_quota_exceeded: '私密相册的云空间已满。',
  vault_unavailable: '暂时连不上私密相册的云备份。',
  vault_storage_unavailable: '私密相册暂时无法连接，稍后可再同步。',
  vault_photo_removed: '这张照片的云端副本已删除，本机照片仍在。',
  vault_photo_conflict: '云端已有不同的照片，本机版本已保留。',
  vault_conflict: '云端已有不同的照片，本机版本已保留。',
  body_too_large: '内容有点长，请缩短后再试。',
  rate_limited: '操作有点快，稍等一下再试。',
  internal_error: '信箱暂时连不上，请稍后再试。'
};
const clockFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dayFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
const chinaDateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });
const sendButtons = Array.from(document.querySelectorAll('[data-send]'));
const allMessages = new Map();
const retracted = new Set();
const heardVoice = new Set();
const photos = new Map();
const supportedPhotos = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const photoLimit = 3 * 1024 * 1024;
const settings = readSettings();
const tabPanels = { chat: $('chat'), album: $('album'), home: $('home-page'), settings: $('settings-panel') };
const tabButtons = Array.from(document.querySelectorAll('[data-tab]'));
const photoPanels = { vault: $('album-vault'), meals: $('album-meals') };
const photoTabButtons = Array.from(document.querySelectorAll('[data-photo-tab]'));
const mealLabels = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
const memberNames = { 1: '超超', 2: '萱萱' };
const vaultUrls = new Map();
const cloudVault = new Map();
const vaultUploads = new Map();
const vaultRemovals = new Set();
const meals = new Map();
const wallpaperKey = 'heart-note-wallpaper';
let wallpaper = readWallpaper();
let currentTab = 'chat';
let currentPhotoTab = 'meals';
let memberRole;
let vaultDb;
let vaultRead = 0;
let vaultTarget;
let vaultCloudRequest;
let vaultCursor;
let vaultHasOlder = false;
let vaultCloudReady = false;
let vaultBulkSession;
let vaultPickerSession;
let mealToday = chinaToday();
let mealSelected = null;
let mealFirst = '2026-12-04';
const mealPages = new Map();
const mealFetchedDays = new Set();
let mealWindow;
let mealSlide;
let mealOffset = 0;
let mealGesture;
let suppressMealClick = false;
let mealCursor = null;
let mealHasLoadedOlder = false;
let mealRequest;
let mealTimer;
let mealTarget;
let mealConfirmation;
let mealSource;
let mealMutation = false;
let chatPosition = 0;
const settingsScroll = document.querySelector('.settings-scroll');
const bookmark = 'heart-note-settings-scroll';
let coverGeneration = 0;
let coverBusy = false;
function rememberSettings() {
  if (currentTab !== 'settings' || !settingsScroll.clientHeight) return;
  const end = settingsScroll.scrollHeight - settingsScroll.clientHeight;
  const top = Math.max(0, settingsScroll.scrollTop);
  try { localStorage.setItem(bookmark, end > 0 && top >= end - 2 ? '-1' : String(top)); } catch {}
}
function restoreSettings() {
  let y = 0;
  try { y = Number(localStorage.getItem(bookmark)) || 0; } catch {}
  settingsScroll.scrollTop = y < 0 ? settingsScroll.scrollHeight : y;
}
window.addEventListener('pagehide', rememberSettings);
let nativeKeyboard = false;
let nativeHeight;
const voiceMimes = new Set(['audio/mp4', 'audio/webm', 'audio/ogg']);
const voicePlayer = new Audio();
const recording = { phase: 'idle', started: 0, timer: null, recorder: null, generation: 0 };
let voiceTrack = null;
let pendingVoice = null;
let retractedCursor = 0;
let syncingRetractions = false;
let retractionRetry;
let preview = null;
let dismissPreview = null;
let retractTarget = null;
const viewport = $('messages');
const messageList = $('message-list');
const note = $('note');
let token = readToken();
let paired = false;
let invite = '';
let sending = false;
let lastSend = null;
let lastSequence = null;
let watcher = null;
let feedbackTimer;
let roomState = { version: -1, peerRead: 0, peerTyping: false, anniversary: null };
let reply = null;
let hasOlder = false;
let loadingOlder = false;
let newCount = 0;
let readSent = 0;
let readInFlight = false;
let readTimer;
let desiredTyping = false;
let typedAt = 0;
let typingSent = false;
let typingInFlight = false;
let typingSentAt = 0;
let typingIdle;
let typingPing;
let keepFollowing = true;
let viewportHeight;
let viewportTop = 0;
let focusHeight = 0;
let historyTop = 0;
let layoutHeight = 0, layoutContent = 0, layoutTop = 0;

function readToken() {
  try { return localStorage.getItem(tokenKey) || ''; } catch { return ''; }
}

function saveToken(value) {
  try {
    if (value) localStorage.setItem(tokenKey, value);
    else localStorage.removeItem(tokenKey);
  } catch { /* Keep the current tab usable even with storage blocked. */ }
}

async function api(path, { data, signal, session = token, timeout = 12000 } = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  const clock = setTimeout(cancel, timeout);
  try {
    const headers = { Accept: 'application/json' };
    if (session) headers.Authorization = `Bearer ${session}`;
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(`/heart-note/api${path}`, {
      method: data === undefined ? 'GET' : 'POST',
      body: data === undefined ? undefined : JSON.stringify(data),
      headers,
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal
    });
    const result = await response.json().catch(() => null);
    if (response.status === 413 && !result?.error && ['/widget/cover', '/photos', '/meals', '/vault'].includes(path)) {
      throw new Error('photo_too_large');
    }
    if (response.status === 507 && !result?.error) throw new Error('photo_storage_low');
    if (!response.ok || !result) throw new Error(result?.error || (response.status === 429 ? 'rate_limited' : 'internal_error'));
    return result;
  } finally {
    clearTimeout(clock);
    signal?.removeEventListener('abort', cancel);
  }
}

// Only the two photo writes with server-side duplicate detection use this
// retry. An interrupted response must keep the original ID, day and bytes.
async function postPhoto(path, data, session) {
  const send = () => api(path, { data, session, timeout: 45000 });
  if (session !== token) return {};
  try { return await send(); }
  catch (error) {
    if (session !== token || !navigator.onLine || (error.name !== 'AbortError' && !(error instanceof TypeError))) throw error;
    return send();
  }
}

function flash(message, lasting = false) {
  clearTimeout(feedbackTimer);
  $('feedback').textContent = message;
  $('feedback').hidden = !message;
  if (message && !lasting) feedbackTimer = setTimeout(() => flash(''), 4400);
}

function errorText(error) {
  return errorLabels[error.message] || '没连上信箱，请检查网络后再试。';
}

function displayRoom(room) {
  paired = room.paired;
  if (room.role === 1 || room.role === 2) memberRole = room.role;
  invite = room.invite || '';
  $('invite-code').textContent = invite;
  $('invitation').hidden = !invite || paired;
  document.body.classList.toggle('room-active', paired);
  showTab(currentTab);
  if (paired) {
    resizeViewport();
    updateComposer();
  }
  setConnection(paired ? '已配对' : invite ? '等待配对' : '连接中');
  updateActions();
}

function setConnection(label) {
  $('room-state').textContent = label;
  $('room-state').classList.toggle('connected', paired && label === '已配对');
  $('room-state').hidden = false;
  const status = paired ? (label === '正在重连' ? '正在重新连接…' : '') : !invite ? (label === '连接中' ? '正在打开信箱…' : label) : '';
  $('room-loading').textContent = status;
  $('room-loading').hidden = !status;
}

function updateActions() {
  const blocked = !paired || sending;
  const recordingBusy = recording.phase !== 'idle';
  for (const button of sendButtons) button.disabled = blocked || recordingBusy || button.hasAttribute('data-delivered');
  note.disabled = !paired;
  $('send-note').disabled = blocked || recordingBusy || !note.value.trim();
  $('voice-toggle').disabled = blocked || ['requesting', 'preparing'].includes(recording.phase);
  $('photo-pick').disabled = blocked || recordingBusy;
}

function readSettings() {
  try { return JSON.parse(localStorage.getItem('heart-note-appearance') || '{}') || {}; } catch { return {}; }
}

function writeSettings() {
  try { localStorage.setItem('heart-note-appearance', JSON.stringify(settings)); } catch { /* Keep this session usable. */ }
}

function readWallpaper() {
  try {
    const stored = localStorage.getItem(wallpaperKey) || '';
    return /^data:image\/jpeg;base64,[\w+/=]+$/.test(stored) ? stored : '';
  } catch { return ''; }
}

function applySettings() {
  const { dataset, style } = document.documentElement;
  const anchor = keepFollowing || currentTab !== 'chat' ? null : scrollAnchor();
  const previous = viewport.scrollTop;
  const previousFonts = { small: 13, large: 18, larger: 18 };
  const font = Math.min(18, Math.max(12, Number(settings.fontSize) || previousFonts[settings.font] || 18));
  const gap = Math.min(5, Math.max(0, settings.bubbleGap ?? 5));
  const transparency = Math.min(100, Math.max(0, Number(settings.wallpaperTransparency) || 0));
  dataset.chatBackground = settings.background || 'petals';
  dataset.chatMetadata = settings.metadata === false ? 'off' : 'on';
  $('font-setting').value = font;
  $('font-value').textContent = `${font} px`;
  $('background-setting').value = dataset.chatBackground;
  $('density-setting').value = gap;
  $('density-value').textContent = `${gap} px`;
  $('wallpaper-transparency-setting').value = transparency;
  $('wallpaper-transparency-value').textContent = `${transparency}%`;
  $('metadata-setting').checked = settings.metadata !== false;
  $('haptics-setting').checked = settings.haptics !== false;
  const color = /^#[a-f0-9]{6}$/i.test(settings.wallpaperColor) ? settings.wallpaperColor : '#f5e2e7';
  $('wallpaper-color').value = color;
  $('wallpaper-color-row').hidden = dataset.chatBackground !== 'color';
  style.setProperty('--message-font', `${font}px`);
  style.setProperty('--message-gap', `${gap}px`);
  style.setProperty('--wallpaper-opacity', String(1 - transparency / 100));
  style.setProperty('--wallpaper-color', color);
  if (wallpaper) style.setProperty('--wallpaper-photo', `url("${wallpaper}")`);
  else style.removeProperty('--wallpaper-photo');
  if (currentTab === 'chat' && paired) {
    if (keepFollowing) scrollLatest();
    else restoreAnchor(anchor, previous);
  }
}

function showTab(tab) {
  document.body.dataset.mainTab = tab;
  for (const [name, panel] of Object.entries(tabPanels)) panel.hidden = !paired || name !== tab;
  $('bottom-tabs').hidden = !paired;
  for (const button of tabButtons) {
    if (button.dataset.tab === tab) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  window.dispatchEvent(new CustomEvent('heart-home-visibility', { detail: { visible: paired && tab === 'home' } }));
}

async function selectTab(tab) {
  if (!paired || !tabPanels[tab] || tab === currentTab) return;
  if (currentTab === 'home' && window.heartHomeMayLeave && !await window.heartHomeMayLeave()) return;
  if (currentTab === 'chat') {
    chatPosition = keepFollowing ? viewport.scrollTop : historyTop;
    viewport.parentElement.querySelectorAll('.shatter-effect').forEach(effect => effect.remove());
    note.blur();
    stopRecording(true);
  }
  if (currentTab === 'settings') rememberSettings();
  currentTab = tab;
  showTab(tab);
  if (tab === 'settings') {
    updateAnniversary();
    restoreSettings();
    void reloadCover();
  }
  if (tab !== 'album') stopPhotoPane();
  if (tab === 'chat') {
    if (keepFollowing) scrollLatest();
    else { historyTop = chatPosition; alignConversation(); }
    scheduleRead();
  } else if (tab === 'album') showPhotoPane();
  vibration('select');
}

function messageText(message) {
  if (message.kind === 'retracted') return '消息已撤回';
  if (message.kind === 'photo') return '照片';
  if (message.kind === 'voice') return '语音';
  return message.kind === 'note' ? message.text : quickLabels[message.kind] || '';
}

function localDay(date) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function readReceipt(message) {
  const read = message.kind === 'voice'
    ? message.voiceRead || heardVoice.has(message.seq)
    : message.seq <= roomState.peerRead;
  return read ? '已读' : '未读';
}

function messageNode(message) {
  const item = document.createElement('li');
  item.className = message.mine ? 'message mine' : 'message';
  item.dataset.seq = String(message.seq);
  item.dataset.kind = message.kind;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  if (message.reply) {
    const quote = document.createElement('button');
    quote.type = 'button';
    quote.className = 'react-quote';
    quote.dataset.jump = String(message.reply.seq);
    quote.textContent = `${message.reply.mine ? '我' : '对方'} · ${messageText(message.reply)}`;
    bubble.append(quote);
  }
  const body = document.createElement('p');
  if (reactionIcons[message.kind]) {
    body.className = 'reaction-line';
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = reactionIcons[message.kind] || '';
    body.append(icon);
  }
  if (message.photo) bubble.append(photoButton(message));
  else if (message.voice) bubble.append(voiceButton(message));
  else {
    body.append(document.createTextNode(messageText(message)));
    bubble.append(body);
  }
  const info = document.createElement('div');
  info.className = 'message-info';
  const time = document.createElement('time');
  const date = new Date(message.at);
  time.dateTime = date.toISOString();
  time.textContent = clockFormat.format(date);
  info.append(time);
  if (message.mine) {
    const receipt = document.createElement('span');
    receipt.className = 'receipt';
    receipt.textContent = readReceipt(message);
    info.append(receipt);
  }
  if (message.kind !== 'retracted') {
    info.append(messageAction('reply', '回复', message.seq));
    if (message.mine) info.append(messageAction('retract', '撤回', message.seq));
  }
  item.append(bubble, info);
  return item;
}

function messageAction(name, label, seq) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${name}-action`;
  button.dataset[name] = String(seq);
  button.textContent = label;
  return button;
}

function observePhotos(root) {
  return new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      void loadThumb(entry.target);
    }
  }, { root, rootMargin: '170px 0px' });
}

const photoObserver = observePhotos(viewport);
const mealObserver = observePhotos($('album'));
const vaultObserver = observePhotos($('album'));

function photoButton(message) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'photo-thumb';
  button.setAttribute('aria-label', '打开聊天照片');
  button.dataset.photo = String(message.seq);
  button.textContent = '照片加载中…';
  return button;
}

function photoObject(photo) {
  if (!/^\/heart-note\/api\/(?:(?:meals|vault)\/)?photos\/[0-9a-f-]{36}$/i.test(photo.url)) return Promise.reject(new Error('invalid_photo'));
  const existing = photos.get(photo.url);
  if (existing) {
    existing.usedAt = Date.now();
    return existing.promise;
  }
  const controller = new AbortController();
  const entry = { controller, url: '', promise: null, usedAt: Date.now() };
  const timeout = setTimeout(() => controller.abort(), 15000);
  entry.promise = fetch(photo.url, { headers: { Authorization: `Bearer ${token}` }, credentials: 'omit', cache: 'no-store', signal: controller.signal })
    .then(async (response) => {
      if (!response.ok || !supportedPhotos.has(response.headers.get('content-type')?.split(';')[0])) throw new Error('invalid_photo');
      const blob = await response.blob();
      if (controller.signal.aborted) throw new Error('invalid_photo');
      entry.url = URL.createObjectURL(blob);
      return { blob, url: entry.url };
    }).catch((error) => {
      if (photos.get(photo.url) === entry) photos.delete(photo.url);
      throw error;
    }).finally(() => clearTimeout(timeout));
  photos.set(photo.url, entry);
  return entry.promise;
}

function discardPhoto(path) {
  if (preview?.path === path) closePhoto();
  const entry = photos.get(path);
  if (!entry) return;
  entry.controller.abort();
  if (entry.url) URL.revokeObjectURL(entry.url);
  photos.delete(path);
}

function clearPhotos() {
  photoObserver.disconnect();
  mealObserver.disconnect();
  vaultObserver.disconnect();
  for (const path of photos.keys()) discardPhoto(path);
  closePhoto();
}

function trimPhotos() {
  if (!photos.size || !paired || document.hidden) return;
  const cutoff = Date.now() - 3 * 60000;
  const region = currentTab === 'chat' ? viewport : currentTab === 'album' ? $('album') : null;
  const rect = region?.getBoundingClientRect();
  const keep = new Set();
  for (const button of region?.querySelectorAll('.photo-thumb') || []) {
    const bounds = button.getBoundingClientRect();
    if (bounds.top < rect.bottom + 170 && bounds.bottom > rect.top - 170) keep.add(sharedPhotoFor(button)?.url);
  }
  for (const [path, entry] of photos) {
    if (!entry.url || entry.usedAt >= cutoff || preview?.path === path) continue;
    if (!keep.has(path)) discardPhoto(path);
  }
  for (const button of document.querySelectorAll('.photo-thumb')) {
    const photo = sharedPhotoFor(button);
    if (!photo || photos.has(photo.url) || !button.querySelector('img')) continue;
    button.textContent = '照片加载中…';
    const observer = button.dataset.mealPhoto ? mealObserver : button.dataset.vaultPhoto ? vaultObserver : photoObserver;
    observer.observe(button);
  }
}

function sharedPhotoFor(button) {
  if (button.dataset.vaultPhoto) return cloudVault.get(button.dataset.vaultPhoto);
  return button.dataset.mealPhoto ? meals.get(button.dataset.mealPhoto)?.photo : allMessages.get(Number(button.dataset.photo))?.photo;
}

async function loadThumb(button) {
  const photo = sharedPhotoFor(button);
  if (!button.isConnected || !photo) return;
  try {
    const { url } = await photoObject(photo);
    if (!button.isConnected) return;
    const image = document.createElement('img');
    image.alt = '';
    image.src = url;
    button.replaceChildren(image);
  } catch { if (button.isConnected) button.textContent = '点按重试照片'; }
}

async function openPhoto(button) {
  const photo = sharedPhotoFor(button);
  if (!photo) return;
  try {
    const { url, blob } = await photoObject(photo);
    if (sharedPhotoFor(button)?.url !== photo.url) return;
    showPhoto({ path: photo.url, url, blob, mime: photo.mime }, button);
    if (button.isConnected && !button.querySelector('img')) void loadThumb(button);
  } catch { flash('照片没有加载成功，请重试。'); }
}

function showPhoto(details, button) {
  if (preview?.owned) URL.revokeObjectURL(preview.url);
  dismissPreview = button;
  preview = details;
  $('photo-full').src = details.url;
  $('photo-preview').hidden = false;
  $('photo-close').focus();
}

function closePhoto() {
  const wasOpen = !$('photo-preview').hidden;
  $('photo-preview').hidden = true;
  $('photo-full').removeAttribute('src');
  if (preview?.owned) URL.revokeObjectURL(preview.url);
  preview = null;
  if (wasOpen && dismissPreview?.isConnected) dismissPreview.focus({ preventScroll: true });
  dismissPreview = null;
}

async function savePhoto() {
  const photo = preview;
  if (!photo) return;
  const native = window.webkit?.messageHandlers?.heartPhotoSave;
  try {
    if (native) {
      const data = await toBase64(photo.blob);
      if (photo === preview) native.postMessage({ mime: photo.mime, data });
      return;
    }
    const extension = photo.mime === 'image/jpeg' ? 'jpg' : photo.mime.split('/')[1];
    const link = document.createElement('a');
    link.href = photo.url;
    link.download = `心上铃照片.${extension}`;
    document.body.append(link);
    link.click();
    link.remove();
  } catch { flash('照片保存失败，请重试。'); }
}

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('invalid_photo'));
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
    reader.readAsDataURL(blob);
  });
}

async function identifyPhoto(file) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const prefix = String.fromCharCode(...bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (prefix.startsWith('\u0089PNG\r\n\u001a\n')) return 'image/png';
  if (/^GIF8[79]a/.test(prefix)) return 'image/gif';
  if (prefix.startsWith('RIFF') && prefix.slice(8, 12) === 'WEBP') return 'image/webp';
  return '';
}

async function preparePhoto(file, { limit = photoLimit, wallpaper: local = false, cover = false } = {}) {
  if (!file.size) throw new Error('invalid_photo');
  const actualType = await identifyPhoto(file);
  if (!local && !cover && actualType && file.size <= limit) {
    return file.type === actualType ? file : new Blob([file], { type: actualType });
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('invalid_photo'));
      image.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    const dimensions = cover ? [896, 720, 576, 440, 320] : local ? [1440, 1080, 768, 480] : [2048, 1536, 1024, 640];
    for (const dimension of dimensions) {
      const scale = Math.min(1, dimension / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d', { alpha: false });
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', local ? .75 : .85));
      if (blob?.size && blob.size <= limit) return blob;
    }
    throw new Error('photo_too_large');
  } finally { URL.revokeObjectURL(objectUrl); }
}

function showCover(jpeg) {
  const picture = $('cover-view');
  if (jpeg) picture.src = 'data:image/jpeg;base64,' + jpeg;
  else picture.removeAttribute('src');
  picture.hidden = $('cover-remove').hidden = !jpeg;
  $('cover-choose').textContent = jpeg ? '更换照片' : '选择照片';
}

async function reloadCover() {
  if (coverBusy) return;
  const version = ++coverGeneration;
  try {
    const result = await api('/widget/cover');
    if (version === coverGeneration) showCover(result.jpeg);
  } catch {
    // A transient read error should leave any previous preview untouched.
  }
}

async function writeCover(file) {
  if (coverBusy || !paired) return;
  const version = ++coverGeneration, session = token;
  coverBusy = $('cover-remove').disabled = $('cover-choose').disabled = true;
  try {
    const jpeg = file ? await toBase64(await preparePhoto(file, { limit: 150 * 1024, cover: true })) : null;
    if (version !== coverGeneration) return;
    await api('/widget/cover', { session, data: { jpeg }, timeout: 30000 });
    if (version !== coverGeneration) return;
    showCover(jpeg);
    flash(file ? '合照已保存，桌面刷新后就能看见。' : '已移除两个人的合照。');
  } catch (error) {
    if (version === coverGeneration) {
      const message = error.name === 'AbortError' ? '更新合照超时，请稍后重试。'
        : error.message === 'unauthorized' ? '登录已失效，请先确认信箱的登录状态。' : errorText(error);
      flash(message, true);
    }
  } finally {
    if (version === coverGeneration) coverBusy = $('cover-remove').disabled = $('cover-choose').disabled = false;
  }
}

async function saveWallpaper(file) {
  if (!file) return;
  try {
    const picture = await preparePhoto(file, { limit: 768 * 1024, wallpaper: true });
    wallpaper = `data:image/jpeg;base64,${await toBase64(picture)}`;
    settings.background = 'photo';
    writeSettings();
    applySettings();
    try { localStorage.setItem(wallpaperKey, wallpaper); }
    catch { flash('壁纸已应用，本次打开期间有效。'); }
  } catch (error) { flash(errorText(error)); }
}

function pickPhoto(purpose) {
  const native = window.webkit?.messageHandlers;
  if (purpose === 'vault') {
    if (!token || vaultBulkSession === token) return;
    vaultPickerSession = token;
    $('vault-input').click();
    return;
  }
  if (native?.heartPhotoPick && (native.heartMealCamera || purpose === 'chat' || purpose === 'wallpaper')) {
    native.heartPhotoPick.postMessage(purpose);
    return;
  }
  const inputs = { chat: 'photo-input', wallpaper: 'wallpaper-input', meal: 'meal-album-input' };
  $(inputs[purpose]).click();
}

function isPhotoPane(pane) {
  return paired && currentTab === 'album' && currentPhotoTab === pane;
}

function showPhotoPane() {
  for (const [name, panel] of Object.entries(photoPanels)) panel.hidden = currentPhotoTab !== name;
  for (const button of photoTabButtons) {
    if (button.dataset.photoTab === currentPhotoTab) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (currentPhotoTab === 'vault') {
    void renderVault();
    void loadVault();
    void backupVault(false);
  }
  else {
    renderMeals();
    void loadMeals();
  }
}

function stopPhotoPane() {
  clearTimeout(mealTimer);
  mealRequest?.abort();
  mealObserver.disconnect();
  mealTarget = null;
  closeMealConfirm();
  closeMealSource();
  closeVaultDelete();
  vaultCloudRequest?.abort();
  vaultCloudRequest = null;
  vaultObserver.disconnect();
  vaultRead++;
  for (const url of vaultUrls.values()) URL.revokeObjectURL(url);
  vaultUrls.clear();
  for (const [path] of photos) {
    if (path.startsWith('/heart-note/api/vault/photos/')) discardPhoto(path);
  }
  $('vault-list').replaceChildren();
}

function vaultDatabase() {
  if (vaultDb) return vaultDb;
  vaultDb = new Promise((resolve, reject) => {
    const request = indexedDB.open('heart-note-private-album', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('photos', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('vault_blocked'));
  }).catch((error) => {
    vaultDb = null;
    throw error;
  });
  return vaultDb;
}

async function vaultOperation(mode, operation) {
  const db = await vaultDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('photos', mode);
    const request = operation(transaction.objectStore('photos'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error || request.error);
  });
}

async function vaultOwner(session) {
  const hashed = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session));
  return Array.from(new Uint8Array(hashed), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function setVaultStatus(message) {
  const status = $('vault-status');
  status.textContent = message;
  status.hidden = !message;
}

function resetCloudVault() {
  cloudVault.clear();
  vaultCursor = null;
  vaultHasOlder = false;
  vaultCloudReady = false;
  vaultBulkSession = vaultPickerSession = null;
  $('vault-pick').disabled = $('vault-backup').disabled = false;
  showVaultProgress('');
  setVaultStatus('');
}

async function loadVault(older = false) {
  if (!isPhotoPane('vault') || !token || vaultCloudRequest || (older && !vaultHasOlder)) return;
  const controller = new AbortController();
  const session = token;
  vaultCloudRequest = controller;
  const previous = older ? null : new Map(cloudVault);
  $('vault-older').disabled = true;
  try {
    const page = await api(older ? `/vault?before=${encodeURIComponent(vaultCursor)}` : '/vault',
      { session, signal: controller.signal });
    if (session !== token || controller.signal.aborted || !isPhotoPane('vault')) return;
    // Preserve uploads acknowledged after this read started.
    if (previous) for (const [id, photo] of previous) {
      if (cloudVault.get(id) === photo) cloudVault.delete(id);
    }
    for (const photo of page.photos) cloudVault.set(photo.id, photo);
    vaultHasOlder = page.hasOlder;
    vaultCursor = page.nextBefore;
    vaultCloudReady = true;
    setVaultStatus('');
    await renderVault();
  } catch (error) {
    if (!controller.signal.aborted && session === token && isPhotoPane('vault')) {
      if (error.message === 'unauthorized') expireSession();
      else setVaultStatus('云端暂时无法读取，仍可查看本机照片。');
    }
  } finally {
    if (vaultCloudRequest === controller) {
      vaultCloudRequest = null;
      $('vault-older').disabled = false;
    }
  }
}

async function renderVault() {
  if (!isPhotoPane('vault') || !token) return;
  const version = ++vaultRead;
  const session = token;
  let localEntries = [];
  let localAvailable = true;
  try {
    const owner = await vaultOwner(session);
    const entries = await vaultOperation('readonly', (store) => store.getAll());
    localEntries = entries.filter((entry) => !entry.owner || entry.owner === owner);
  } catch { localAvailable = false; }
  if (version !== vaultRead || session !== token || !isPhotoPane('vault')) return;
  const visible = new Map(cloudVault);
  const awaiting = localEntries.filter((entry) => !entry.synced && !cloudVault.has(entry.id)).length;
  for (const entry of localEntries) {
    // A synced photo deleted on another device should not be resurfaced from this cache.
    const remote = visible.get(entry.id);
    if (remote?.mine !== false && (remote || !entry.synced || !vaultCloudReady)) visible.set(entry.id, { ...remote, ...entry, mine: true });
  }
  const list = $('vault-list');
  const fragment = document.createDocumentFragment();
  for (const [id, url] of vaultUrls) {
    if (!visible.has(id)) {
      URL.revokeObjectURL(url);
      vaultUrls.delete(id);
    }
  }
  vaultObserver.disconnect();
  const timestamp = (date) => typeof date === 'number' ? date : Date.parse(date) || 0;
  for (const entry of [...visible.values()].sort((a, b) => timestamp(b.at) - timestamp(a.at))) {
    const item = document.createElement('li');
    const thumbnail = makeButton('照片加载中…', 'photo-thumb');
    thumbnail.setAttribute('aria-label', '查看私密相册照片');
    if (entry.blob) {
      const image = document.createElement('img');
      if (!vaultUrls.has(entry.id)) vaultUrls.set(entry.id, URL.createObjectURL(entry.blob));
      image.src = vaultUrls.get(entry.id);
      image.alt = '';
      image.loading = 'lazy';
      thumbnail.replaceChildren(image);
    } else {
      thumbnail.dataset.vaultPhoto = entry.id;
    }
    thumbnail.onclick = () => void openVaultPhoto(entry, thumbnail);
    const actions = document.createElement('div');
    actions.className = 'vault-item-actions';
    const view = makeButton('查看');
    view.onclick = () => void openVaultPhoto(entry, view);
    actions.append(view);
    if (entry.mine !== false) {
      const remove = makeButton('删除');
      remove.onclick = () => {
        vaultTarget = { entry, button: remove };
        $('vault-confirm').hidden = false;
        $('vault-cancel').focus();
      };
      actions.append(remove);
    } else {
      const contributor = document.createElement('span');
      contributor.textContent = memberNames[memberRole === 1 ? 2 : 1];
      actions.append(contributor);
    }
    item.append(thumbnail, actions);
    fragment.append(item);
  }
  list.replaceChildren(fragment);
  for (const thumbnail of list.querySelectorAll('[data-vault-photo]')) vaultObserver.observe(thumbnail);
  $('vault-empty').textContent = localAvailable || visible.size ? '这里还没有照片。' : '本机相册暂时无法读取。';
  $('vault-empty').hidden = visible.size > 0;
  const backup = $('vault-backup');
  backup.hidden = !awaiting;
  backup.disabled = vaultBulkSession === session;
  backup.textContent = vaultBulkSession === session ? '正在同步…' : '分享本机照片到相册';
  $('vault-older').hidden = !vaultHasOlder;
}

async function openVaultPhoto(entry, button) {
  if (entry.blob) {
    showPhoto({ path: `vault:${entry.id}`, url: URL.createObjectURL(entry.blob), blob: entry.blob,
      mime: entry.blob.type, owned: true }, button);
    return;
  }
  const session = token;
  try {
    const { blob, url } = await photoObject(entry);
    if (session === token && isPhotoPane('vault') && cloudVault.has(entry.id)) {
      showPhoto({ path: entry.url, url, blob, mime: entry.mime }, button);
    }
  } catch { flash('云端照片暂时无法打开，请重试。'); }
}

function queueVaultUpload(id, session) {
  const key = `${session}:${id}`;
  const current = vaultUploads.get(key);
  if (current) return current;
  const queued = (async () => {
    const owner = await vaultOwner(session);
    const latest = await vaultOperation('readonly', (store) => store.get(id));
    if (session !== token || !latest || latest.synced || vaultRemovals.has(key) || (latest.owner && latest.owner !== owner)) return false;
    const payload = { id: latest.id, mime: latest.blob.type, data: await toBase64(latest.blob) };
    if (session !== token || vaultRemovals.has(key)) return false;
    if (!latest.owner) await vaultOperation('readwrite', (store) => store.put({ ...latest, owner }));
    if (session !== token || vaultRemovals.has(key)) return false;
    const { photo } = await api('/vault', { session, data: payload, timeout: 30000 });
    if (photo.id !== id) throw new Error('invalid_photo');
    // Persist the sync state even when the user switches away during this request.
    await vaultOperation('readwrite', (store) => store.put({ ...latest, owner, synced: true }));
    if (session === token) cloudVault.set(photo.id, photo);
    return true;
  })().finally(() => { vaultUploads.delete(key); });
  vaultUploads.set(key, queued);
  return queued;
}

function showVaultProgress(message) {
  const element = $('vault-progress');
  element.textContent = message;
  element.hidden = !message;
}

function backupVault(includeLegacy) {
  if (!isPhotoPane('vault') || vaultPickerSession) return;
  return runVaultBatch([], includeLegacy);
}

async function runVaultBatch(files, includeLegacy = false) {
  const session = token;
  if (!session || vaultBulkSession === session) return;
  vaultBulkSession = session;
  $('vault-pick').disabled = $('vault-backup').disabled = true;
  let failed = 0, uploaded = 0, reason = '';
  const ids = [];
  try {
    const owner = await vaultOwner(session);
    if (session !== token) return;
    if (files.length) {
      // Finish all durable saves before the first network wait. Only keep IDs
      // between passes, so large camera files are decoded one at a time.
      for (const [index, file] of files.entries()) {
        if (session !== token) return;
        showVaultProgress(`正在保存 ${index + 1}/${files.length}`);
        try {
          const blob = await preparePhoto(file);
          if (session !== token) return;
          const entry = { id: messageId(), at: Date.now(), owner, blob };
          await vaultOperation('readwrite', (store) => store.add(entry));
          ids.push(entry.id);
        } catch (error) {
          failed++;
          if (error.name === 'QuotaExceededError') reason = '本机相册空间不足';
        }
      }
    } else {
      const local = await vaultOperation('readonly', (store) => store.getAll());
      if (session !== token || !isPhotoPane('vault')) return;
      for (const entry of local) {
        if (!entry.synced && (entry.owner ? entry.owner === owner : includeLegacy)) ids.push(entry.id);
      }
      if (!ids.length) return;
    }
    if (session !== token) return;
    void renderVault();
    for (const [index, id] of ids.entries()) {
      if (session !== token || !navigator.onLine) break;
      showVaultProgress(`正在上传 ${index + 1}/${ids.length}`);
      try {
        if (await queueVaultUpload(id, session)) uploaded++;
      } catch (error) {
        if (session !== token) return;
        if (error.message === 'unauthorized') { expireSession(); return; }
        if (['rate_limited', 'vault_quota_exceeded'].includes(error.message)) {
          reason = errorLabels[error.message];
          break;
        }
      }
    }
    if (session !== token) return;
    const summary = [`已上传 ${uploaded} 张`];
    if (uploaded < ids.length) summary.push(`${ids.length - uploaded} 张仅存本机，可稍后备份`);
    if (failed) summary.push(`${failed} 张未能保存`);
    if (reason) summary.push(reason);
    showVaultProgress(summary.join(' · '));
  } catch (error) {
    if (session === token) showVaultProgress(errorLabels[error.message] || '本机相册暂时打不开，请稍后再试。');
  } finally {
    if (vaultBulkSession === session) {
      vaultBulkSession = null;
      $('vault-pick').disabled = $('vault-backup').disabled = false;
      if (session === token) void renderVault();
    }
  }
}

function closeVaultDelete() {
  $('vault-confirm').hidden = true;
  if (vaultTarget?.button.isConnected) vaultTarget.button.focus({ preventScroll: true });
  vaultTarget = null;
}

async function deleteVaultPhoto() {
  if (!vaultTarget) return;
  const { entry } = vaultTarget;
  if (entry.mine === false) return;
  const session = token;
  const key = `${session}:${entry.id}`;
  if (vaultRemovals.has(key)) return;
  vaultRemovals.add(key);
  closeVaultDelete();
  try {
    const upload = vaultUploads.get(key);
    if (upload) await upload.catch(() => {});
    if (session !== token) return;
    const local = entry.blob ? await vaultOperation('readonly', (store) => store.get(entry.id)) : null;
    if (local?.owner || entry.url || cloudVault.has(entry.id)) {
      await api('/vault/remove', { session, data: { id: entry.id } });
    }
    if (session !== token) return;
    const photo = cloudVault.get(entry.id);
    if (photo) discardPhoto(photo.url);
    cloudVault.delete(entry.id);
    if (entry.blob) await vaultOperation('readwrite', (store) => store.delete(entry.id));
    if (preview?.path === `vault:${entry.id}`) closePhoto();
    void renderVault();
  } catch (error) { if (session === token) flash(errorLabels[error.message] || '未能从私密相册删除这张照片。'); }
  finally { vaultRemovals.delete(key); }
}

function makeButton(label, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  return button;
}

function mealCard(meal, name, label) {
  const card = document.createElement('figure');
  card.className = 'meal-photo-card';
  const photo = makeButton('照片加载中…', 'photo-thumb');
  photo.dataset.mealPhoto = meal.id;
  photo.setAttribute('aria-label', `查看${name}的${label}打卡照片`);
  card.append(photo);
  return card;
}

function mealMemberCards(entries, isToday) {
  const cards = document.createDocumentFragment();
  for (const [role, name] of Object.entries(memberNames)) {
    const own = Number(role) === memberRole;
    const member = document.createElement('li');
    member.className = 'meal-member';
    const title = document.createElement('h3');
    title.textContent = name;
    member.append(title);
    const memberEntries = memberRole ? entries.filter((entry) => entry.mine === own) : [];
    for (const [slot, label] of Object.entries(mealLabels)) {
      const meal = memberEntries.find((entry) => entry.meal === slot);
      if (!meal && !isToday) continue;
      const row = document.createElement('div');
      row.className = 'meal-member-slot';
      const heading = document.createElement('h4');
      heading.textContent = label;
      row.append(heading);
      if (meal) {
        row.append(mealCard(meal, name, label));
        if (meal.mine && isToday) {
          const actions = document.createElement('div');
          actions.className = 'meal-slot-actions';
          const camera = makeButton('重拍');
          const album = makeButton('换照片');
          camera.setAttribute('aria-label', `重拍${label}`);
          album.setAttribute('aria-label', `从相册选${label}照片`);
          camera.onclick = () => chooseMealPhoto(slot, meal, true);
          album.onclick = () => chooseMealPhoto(slot, meal, false);
          const remove = makeButton('移除');
          remove.setAttribute('aria-label', `移除${label}打卡`);
          camera.disabled = album.disabled = remove.disabled = mealMutation;
          remove.onclick = () => confirmMeal('移除这条共享打卡？', '移除', () => void removeMeal(meal));
          actions.append(camera, album, remove);
          row.append(actions);
        }
      } else if (own) {
        const add = makeButton('+', 'meal-add');
        add.setAttribute('aria-label', `添加${label}打卡照片`);
        add.disabled = mealMutation;
        add.onclick = () => chooseMealSource(slot, add);
        row.append(add);
      } else {
        const empty = document.createElement('p');
        empty.className = 'meal-slot-empty';
        empty.textContent = memberRole ? '还没打卡' : '加载中…';
        row.append(empty);
      }
      member.append(row);
    }
    if (!isToday && !memberEntries.length) {
      const empty = document.createElement('p');
      empty.className = 'meal-history-empty';
      empty.textContent = '当天无记录';
      member.append(empty);
    }
    cards.append(member);
  }
  return cards;
}

function renderMeals() {
  if (!isPhotoPane('meals')) return;
  const selected = mealSelected || mealToday;
  $('meal-date').textContent = selected;
  $('meal-prev').disabled = selected <= mealFirst;
  $('meal-next').disabled = selected >= mealToday;
  mealObserver.disconnect();
  const history = $('meal-history');
  const sections = new Map();
  const records = Array.from(meals.values());
  renderMealPager(selected, records);
  for (const meal of records) {
    if (meal.date === selected) continue;
    if (!sections.has(meal.date)) sections.set(meal.date, []);
    sections.get(meal.date).push(meal);
  }
  const days = document.createDocumentFragment();
  for (const [date, entries] of [...sections.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
    const section = document.createElement('section');
    section.className = 'meal-day';
    const label = document.createElement('header');
    label.textContent = date;
    const photosForDay = document.createElement('ul');
    photosForDay.className = 'meal-members';
    photosForDay.append(mealMemberCards(entries, false));
    section.append(label, photosForDay);
    days.append(section);
  }
  history.replaceChildren(days);
  $('meal-recent').hidden = !sections.size;
  $('meal-older').hidden = !mealCursor;
  for (const button of history.querySelectorAll('[data-meal-photo]')) mealObserver.observe(button);
}

function mealDateOffset(day, offset) {
  return new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10);
}

function canViewMealDay(date) {
  return date >= mealFirst && date <= mealToday;
}

function renderMealPager(selected, records) {
  const track = $('meal-track');
  const wanted = new Set();
  for (const offset of [-1, 0, 1]) {
    const date = mealDateOffset(selected, offset);
    if (!canViewMealDay(date)) continue;
    wanted.add(date);
    let page = mealPages.get(date);
    if (!page) {
      const element = document.createElement('ul');
      element.className = 'meal-page meal-members';
      element.dataset.mealDay = date;
      page = { element, contents: '' };
      mealPages.set(date, page);
      track.append(element);
    }
    const entries = records.filter((meal) => meal.date === date);
    const contents = JSON.stringify([memberRole, date === mealToday, mealMutation, entries.map((meal) => meal.id)]);
    if (page.contents !== contents) {
      page.element.replaceChildren(mealMemberCards(entries, date === mealToday));
      page.contents = contents;
    }
    page.element.inert = offset !== 0;
    page.element.setAttribute('aria-hidden', String(offset !== 0));
    page.element.style.transform = offset === 0 ? '' : (offset < 0 ? 'translateX(calc(-100% - 8px))' : 'translateX(calc(100% + 8px))');
    for (const button of [...page.element.querySelectorAll('[data-meal-photo]')].filter((button) => !button.querySelector('img'))) {
      if (offset === 0) mealObserver.observe(button);
      else void loadThumb(button);
    }
  }
  for (const [date, page] of mealPages) {
    if (wanted.has(date)) continue;
    page.element.remove();
    mealPages.delete(date);
  }
}

function setMealOffset(offset) {
  mealOffset = offset;
  $('meal-track').style.transform = offset ? 'translateX(' + offset + 'px)' : '';
}

function settleMealDay(direction) {
  if (mealSlide) return;
  const selected = mealSelected || mealToday;
  const target = mealDateOffset(selected, direction);
  if (!canViewMealDay(target)) direction = 0;
  const finish = () => {
    setMealOffset(0);
    if (!direction || !isPhotoPane('meals')) return;
    mealSelected = target === mealToday ? null : target;
    renderMeals();
    prefetchMealWindow(target);
  };
  if ((!direction && !mealOffset) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish();
    return;
  }
  const width = $('meal-today').clientWidth + 8;
  const animation = $('meal-track').animate(
    [{ transform: 'translateX(' + mealOffset + 'px)' }, { transform: 'translateX(' + (-direction * width) + 'px)' }],
    { duration: 200, easing: 'cubic-bezier(.2,.65,.3,1)', fill: 'forwards' },
  );
  mealSlide = animation;
  void animation.finished.then(() => {
    mealSlide = null;
    finish();
    animation.cancel();
  }, () => {
    if (mealSlide === animation) mealSlide = null;
  });
}

function prefetchMealWindow(center) {
  const dates = [-2, -1, 0, 1, 2].map((offset) => mealDateOffset(center, offset)).filter(canViewMealDay);
  if (mealWindow || !mealCursor || dates.every((date) => date >= mealCursor || mealFetchedDays.has(date))) return;
  const session = token;
  const upper = mealDateOffset(center, 3);
  const lower = mealDateOffset(center, -2);
  const request = api('/meals?limit=5&before=' + upper, { session });
  mealWindow = request;
  void request.then((page) => {
    if (session !== token) return;
    replaceMealEntries(page.meals.filter((entry) => entry.date >= lower), lower, upper);
    dates.forEach((date) => mealFetchedDays.add(date));
    renderMeals();
  }).catch(() => {
    if (session === token && (mealSelected || mealToday) === center) flash('暂时无法读取当天打卡。');
  }).finally(() => {
    if (mealWindow === request) mealWindow = null;
    const current = mealSelected || mealToday;
    if (session === token && current !== center && isPhotoPane('meals')) prefetchMealWindow(current);
  });
}

function replaceMealEntries(entries, minimum, maximum = null) {
  const active = new Set(entries.map(({ id }) => id));
  for (const [id, meal] of meals) {
    if ((!minimum || meal.date >= minimum) && (!maximum || meal.date < maximum) && !active.has(id)) {
      discardPhoto(meal.photo.url);
      meals.delete(id);
    }
  }
  for (const meal of entries) meals.set(meal.id, meal);
}

async function loadMeals(older = false) {
  if (!isPhotoPane('meals') || document.hidden || mealRequest || mealMutation || (older && !mealCursor)) return;
  const session = token;
  const before = older ? mealCursor : null;
  const controller = new AbortController();
  mealRequest = controller;
  clearTimeout(mealTimer);
  $('meal-older').disabled = true;
  try {
    const page = await api(`/meals?limit=15${before ? `&before=${encodeURIComponent(before)}` : ''}`, { session, signal: controller.signal });
    if (session !== token || controller.signal.aborted) return;
    const first = page.firstDay && page.firstDay < '2026-12-04' ? page.firstDay : '2026-12-04';
    const dateChanged = mealToday !== page.today || first !== mealFirst;
    mealToday = page.today;
    mealFirst = first;
    const unchanged = page.meals.every((meal) => meals.has(meal.id)) && page.meals.length === Array.from(meals.values()).filter((meal) => (!page.nextBefore || meal.date >= page.nextBefore) && (!before || meal.date < before)).length;
    replaceMealEntries(page.meals, page.nextBefore, before);
    if (before) mealHasLoadedOlder = true;
    if (before || !mealHasLoadedOlder) mealCursor = page.nextBefore;
    $('meal-loading').hidden = true;
    if (!unchanged || dateChanged || before) renderMeals();
  } catch (error) {
    if (!controller.signal.aborted && session === token) {
      $('meal-loading').textContent = '暂时无法刷新打卡，稍后会重试。';
      $('meal-loading').hidden = false;
    }
  } finally {
    if (mealRequest === controller) mealRequest = null;
    $('meal-older').disabled = false;
    if (isPhotoPane('meals')) mealTimer = setTimeout(() => void loadMeals(), 12000);
  }
}

function chooseMealPhoto(slot, mine, camera) {
  if (mealMutation) return;
  if (mine) confirmMeal(`替换这张${mealLabels[slot]}打卡照片？`, '继续选择', () => openMealPicker(slot, mine.id, camera));
  else openMealPicker(slot, undefined, camera);
}

function openMealPicker(slot, replaceId, camera) {
  mealTarget = { slot, replaceId, date: mealToday };
  if (camera) {
    const native = window.webkit?.messageHandlers?.heartMealCamera;
    if (native) native.postMessage('meal');
    else $('meal-camera-input').click();
  } else pickPhoto('meal');
}

function chooseMealSource(slot, button) {
  mealSource = { slot, button };
  $('meal-source-title').textContent = `添加${mealLabels[slot]}打卡照片`;
  $('meal-source').hidden = false;
  $('meal-source-camera').focus();
}

function closeMealSource() {
  const source = mealSource;
  mealSource = null;
  $('meal-source').hidden = true;
  source?.button?.focus({ preventScroll: true });
  return source;
}

function confirmMeal(title, label, action) {
  mealConfirmation = { action, focus: document.activeElement };
  $('meal-confirm-title').textContent = title;
  $('meal-confirm-action').textContent = label;
  $('meal-confirm').hidden = false;
  $('meal-cancel').focus();
}

function closeMealConfirm() {
  const previous = mealConfirmation;
  mealConfirmation = null;
  $('meal-confirm').hidden = true;
  if (previous?.focus?.isConnected) previous.focus.focus({ preventScroll: true });
  return previous;
}

async function saveMealPhoto(file) {
  const target = mealTarget;
  mealTarget = null;
  if (!target || mealMutation || !paired) return;
  if (target.date !== chinaToday()) {
    flash('日期已变化，请重新选择要打卡的一餐。');
    void loadMeals();
    return;
  }
  const session = token;
  mealMutation = true;
  mealRequest?.abort();
  renderMeals();
  flash('正在保存今天的打卡…', true);
  try {
    const blob = await preparePhoto(file);
    const data = { id: messageId(), meal: target.slot, expectedDay: target.date, mime: blob.type, data: await toBase64(blob) };
    if (target.replaceId) data.replaceId = target.replaceId;
    const { meal } = await postPhoto('/meals', data, session);
    if (session !== token) return;
    if (target.replaceId && meals.has(target.replaceId)) {
      discardPhoto(meals.get(target.replaceId).photo.url);
      meals.delete(target.replaceId);
    }
    meals.set(meal.id, meal);
    flash(`${mealLabels[meal.meal]}打卡成功。`);
  } catch (error) {
    if (session === token) flash(errorText(error), true);
  } finally {
    mealMutation = false;
    if (session === token && isPhotoPane('meals')) {
      renderMeals();
      void loadMeals();
    }
  }
}

async function removeMeal(meal) {
  if (mealMutation) return;
  const session = token;
  mealMutation = true;
  mealRequest?.abort();
  try {
    await api('/meals/remove', { data: { id: meal.id }, session });
    if (session === token) {
      discardPhoto(meal.photo.url);
      meals.delete(meal.id);
    }
  } catch (error) {
    if (session === token) flash(errorText(error), true);
  } finally {
    mealMutation = false;
    if (session === token && isPhotoPane('meals')) {
      renderMeals();
      void loadMeals();
    }
  }
}

function decodeNativePhoto(detail) {
  if (!detail?.data || typeof detail.data !== 'string' || detail.data.length > 6 * 1024 * 1024) throw new Error('invalid_photo');
  const data = Uint8Array.from(atob(detail.data), (unit) => unit.charCodeAt(0));
  return new File([data], detail.name || '照片.jpg', { type: detail.mime || 'image/jpeg' });
}

async function sendPhoto(file) {
  if (!file || !paired || sending) return;
  const session = token;
  const target = reply;
  const tag = `${file.name}:${file.size}:${file.lastModified}`;
  const id = lastSend?.kind === 'photo' && lastSend.text === tag && lastSend.replyTo === target?.seq ? lastSend.id : messageId();
  lastSend = { id, kind: 'photo', text: tag, replyTo: target?.seq };
  sending = true;
  updateActions();
  flash('正在发送照片…', true);
  try {
    const blob = await preparePhoto(file);
    const payload = { id, mime: blob.type, data: await toBase64(blob) };
    if (target) payload.replyTo = target.seq;
    if (session !== token) return;
    const { message } = await postPhoto('/photos', payload, session);
    if (session !== token) return;
    if (target === reply) setReply(null);
    writeDraft({ text: note.value, reply });
    lastSend = null;
    flash('');
    displayMessages([message]);
    scrollLatest();
    vibration('send');
  } catch (error) {
    if (session === token) flash(errorText(error), true);
  } finally {
    sending = false;
    updateActions();
  }
}

function voiceTime(milliseconds) {
  const seconds = Math.ceil(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function voiceButton(message) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'voice-play';
  button.dataset.voice = String(message.seq);
  const symbol = document.createElement('span');
  symbol.className = 'voice-symbol';
  symbol.setAttribute('aria-hidden', 'true');
  const wave = document.createElement('span');
  wave.className = 'voice-wave';
  wave.setAttribute('aria-hidden', 'true');
  button.append(symbol, wave, voiceTime(message.voice.durationMs));
  labelVoiceButton(button);
  return button;
}

function labelVoiceButton(button) {
  const seq = Number(button.dataset.voice);
  const playing = voiceTrack?.seq === seq && !voicePlayer.paused;
  const busy = pendingVoice?.seq === seq;
  button.querySelector('.voice-symbol').textContent = playing ? 'Ⅱ' : busy ? '…' : '▶';
  button.setAttribute('aria-label', `${playing ? '暂停语音' : busy ? '正在加载语音' : '播放语音'} ${button.lastChild.textContent}`);
}

function updateVoicePlayers() {
  for (const button of messageList.querySelectorAll('.voice-play')) labelVoiceButton(button);
}

function closeVoice() {
  pendingVoice?.controller.abort();
  pendingVoice = null;
  if (voiceTrack) URL.revokeObjectURL(voiceTrack.url);
  voiceTrack = null;
  voicePlayer.pause();
  voicePlayer.removeAttribute('src');
  updateVoicePlayers();
}

function playLoadedVoice() {
  void voicePlayer.play().catch((error) => {
    if (error.name === 'NotAllowedError') flash('语音已加载，再点一下即可播放。');
    else if (error.name !== 'AbortError') flash(errorText(new Error('invalid_voice')));
  });
}

async function toggleVoice(seq) {
  if (voiceTrack?.seq === seq) {
    if (voicePlayer.paused) playLoadedVoice();
    else voicePlayer.pause();
    return;
  }
  const voice = allMessages.get(seq)?.voice;
  if (!voice || pendingVoice?.seq === seq || !/^\/heart-note\/api\/voices\/[0-9a-f-]{36}$/i.test(voice.url)) return;
  closeVoice();
  const controller = new AbortController();
  pendingVoice = { seq, controller };
  updateVoicePlayers();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(voice.url, { headers: { Authorization: `Bearer ${token}` }, credentials: 'omit', cache: 'no-store', signal: controller.signal });
    if (!response.ok || !voiceMimes.has(response.headers.get('Content-Type')?.split(';')[0])) throw new Error('invalid_voice');
    const blob = await response.blob();
    if (pendingVoice?.controller !== controller) return;
    const url = URL.createObjectURL(blob);
    voiceTrack = { seq, url };
    voicePlayer.src = url;
    playLoadedVoice();
  } catch (error) {
    if (pendingVoice?.controller === controller) flash(errorText(error));
  } finally {
    clearTimeout(timeout);
    if (pendingVoice?.controller === controller) pendingVoice = null;
    updateVoicePlayers();
  }
}

function nativeVoice() {
  return window.webkit?.messageHandlers?.heartVoice;
}

function setRecording(phase) {
  if (phase === 'recording') recording.started = Date.now();
  recording.phase = phase;
  $('voice-tray').hidden = phase === 'idle';
  $('voice-toggle').setAttribute('aria-pressed', String(phase === 'recording'));
  $('voice-toggle').setAttribute('aria-label', phase === 'recording' ? '停止并发送语音' : '录音');
  $('voice-cancel').disabled = phase === 'preparing';
  clearInterval(recording.timer);
  if (phase === 'recording') {
    const tick = () => {
      const duration = Math.min(60000, Date.now() - recording.started);
      $('voice-duration').textContent = `录制 ${voiceTime(duration)} · 点麦克风发送`;
      if (duration >= 60000) stopRecording();
    };
    tick();
    recording.timer = setInterval(tick, 250);
  } else $('voice-duration').textContent = phase === 'requesting' ? '正在打开麦克风…' : '正在准备语音…';
  if (currentTab === 'chat' && keepFollowing && paired) scrollLatest();
  updateActions();
}

async function beginRecording() {
  if (!paired || sending || recording.phase !== 'idle') return;
  note.blur();
  closeVoice();
  const generation = ++recording.generation;
  setRecording('requesting');
  const bridge = nativeVoice();
  if (bridge) {
    bridge.postMessage('start');
    return;
  }
  let stream;
  try {
    if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
    const mimeType = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find((kind) => MediaRecorder.isTypeSupported(kind));
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (recording.generation !== generation || !paired) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    const chunks = [];
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 48000 } : {});
    recording.recorder = recorder;
    recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
    recorder.addEventListener('stop', () => {
      for (const track of stream.getTracks()) track.stop();
      if (recording.generation !== generation) return;
      recording.recorder = null;
      const durationMs = Math.min(60000, Date.now() - recording.started);
      const mime = (recorder.mimeType || chunks[0]?.type || mimeType || '').split(';')[0];
      void finishRecordedVoice(new Blob(chunks, { type: mime }), durationMs);
    });
    recorder.addEventListener('error', () => {
      if (recording.generation === generation) {
        stopRecording(true);
        flash('录音中断，请重试。');
      }
    });
    recorder.start();
    setRecording('recording');
  } catch (error) {
    for (const track of stream?.getTracks() || []) track.stop();
    if (recording.generation !== generation) return;
    setRecording('idle');
    flash(error.message === 'unsupported' ? '当前浏览器无法录音。' : '未能开启麦克风，请检查权限。');
  }
}

function stopRecording(cancel = false) {
  const previous = recording.phase;
  if (previous === 'idle' || (previous === 'preparing' && !cancel)) return;
  if (cancel) recording.generation += 1;
  setRecording(cancel ? 'idle' : 'preparing');
  const bridge = nativeVoice();
  if (bridge) bridge.postMessage(cancel ? 'cancel' : 'stop');
  else if (recording.recorder?.state === 'recording') recording.recorder.stop();
  if (cancel) recording.recorder = null;
}

async function finishRecordedVoice(blob, durationMs) {
  if (!paired || recording.phase === 'idle') return;
  if (durationMs < 200) {
    setRecording('idle');
    flash('这段录音太短，请再试一次。');
    return;
  }
  if (!voiceMimes.has(blob.type) || !blob.size || blob.size > 2 * 1024 * 1024) {
    setRecording('idle');
    flash(errorText(new Error(blob.size > 2 * 1024 * 1024 ? 'voice_too_large' : 'invalid_voice')));
    return;
  }
  const session = token;
  const target = reply;
  sending = true;
  setRecording('idle');
  flash('正在发送语音…', true);
  try {
    const payload = { id: messageId(), mime: blob.type, data: await toBase64(blob), durationMs };
    if (target) payload.replyTo = target.seq;
    if (session !== token) return;
    const { message } = await api('/voices', { data: payload, session, timeout: 35000 });
    if (session !== token) return;
    if (target === reply) setReply(null);
    writeDraft({ text: note.value, reply });
    flash('');
    displayMessages([message]);
    scrollLatest();
    vibration('send');
  } catch (error) {
    if (session === token) flash(errorText(error), true);
  } finally {
    sending = false;
    updateActions();
  }
}

function receiveNativeVoice(event) {
  const detail = event.detail;
  if (!detail || recording.phase === 'idle') return;
  if (detail.status === 'recording') {
    if (recording.phase === 'requesting') setRecording('recording');
  } else if (detail.status === 'ready') {
    try {
      const data = Uint8Array.from(atob(detail.data), (unit) => unit.charCodeAt(0));
      const durationMs = Math.max(0, Math.min(60000, Math.round(detail.durationMs || 0)));
      void finishRecordedVoice(new Blob([data], { type: detail.mime }), durationMs);
    } catch { setRecording('idle'); flash(errorText(new Error('invalid_voice'))); }
  } else if (detail.status === 'cancelled' || detail.status === 'error') {
    setRecording('idle');
    if (detail.error) flash(detail.error);
  }
}

function nearEnd() {
  return viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 45;
}

// Keep the reader's intent separate from the offset the browser can currently
// display. Closing a keyboard can temporarily clamp a history position to the end.
function rememberLayout() {
  layoutHeight = viewport.clientHeight;
  layoutContent = viewport.scrollHeight;
  layoutTop = viewport.scrollTop;
}

function alignConversation() {
  if (!paired || currentTab !== 'chat' || !viewport.clientHeight) return;
  const bottom = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  const target = keepFollowing ? bottom : Math.min(historyTop, bottom);
  if (Math.abs(viewport.scrollTop - target) > 1) viewport.scrollTop = target;
  rememberLayout();
  updateLatestButton();
  scheduleRead();
}

function trackConversation() {
  if (!paired || currentTab !== 'chat' || !viewport.clientHeight) return;
  const max = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  const changed = layoutHeight !== viewport.clientHeight || layoutContent !== viewport.scrollHeight;
  // Layout and scroll notifications can arrive in either order. A clamped
  // offset is not a finger movement. Do not lose a saved reading position.
  if (changed && Math.abs(viewport.scrollTop - Math.min(max, layoutTop)) <= 1) {
    alignConversation();
    return;
  }
  if (Math.abs(viewport.scrollTop - layoutTop) <= 1 && !changed) return;
  keepFollowing = nearEnd();
  if (keepFollowing) newCount = 0;
  else historyTop = Math.max(0, viewport.scrollTop);
  rememberLayout();
  updateLatestButton();
  scheduleRead();
}

function scrollLatest() {
  keepFollowing = true;
  newCount = 0;
  if (currentTab !== 'chat') return;
  alignConversation();
  updateLatestButton();
}

function updateLatestButton() {
  const button = $('latest');
  const label = newCount ? `${newCount} 条新消息` : '回到最新';
  button.lastChild.textContent = ` ${label}`;
  let below = 0;
  if (!keepFollowing) {
    const bottom = viewport.getBoundingClientRect().bottom;
    for (let row = messageList.lastElementChild; row && below < 5; row = row.previousElementSibling) {
      if (!row.matches('.message')) continue;
      if (row.getBoundingClientRect().top < bottom) break;
      below++;
    }
  }
  button.hidden = below < 5;
}

function normalizeMessage(message) {
  if (retracted.has(message.seq) && message.kind !== 'retracted') {
    return { ...message, kind: 'retracted', text: '', reply: null, photo: null, voice: null };
  }
  if (message.reply && retracted.has(message.reply.seq)) {
    return { ...message, reply: { ...message.reply, kind: 'retracted', text: '' } };
  }
  return message;
}

function shatterMessage(seq) {
  if (currentTab !== 'chat' || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const bubble = findMessage(seq)?.querySelector('.bubble');
  const host = viewport.parentElement;
  if (!bubble || !host?.offsetWidth || !host.offsetHeight) return;
  const rect = bubble.getBoundingClientRect();
  const frame = viewport.getBoundingClientRect();
  const bounds = host.getBoundingClientRect();
  // A scroll, soft keyboard or visual viewport offset can move the thread.
  // Keep particles in the non-scrolling layer that clips the conversation.
  const scaleX = bounds.width / host.offsetWidth, scaleY = bounds.height / host.offsetHeight;
  const x0 = Math.max(frame.left, rect.left), x1 = Math.min(frame.right, rect.right);
  const y0 = Math.max(frame.top, rect.top), y1 = Math.min(frame.bottom, rect.bottom);
  if (x1 <= x0 || y1 <= y0 || scaleX <= 0 || scaleY <= 0) return;
  const effect = document.createElement('div');
  effect.className = bubble.closest('.mine') ? 'shatter-effect outgoing' : 'shatter-effect';
  effect.setAttribute('aria-hidden', 'true');
  const width = (x1 - x0) / scaleX, height = (y1 - y0) / scaleY;
  Object.assign(effect.style, {
    left: ((x0 - bounds.left) / scaleX - host.clientLeft) + 'px',
    top: ((y0 - bounds.top) / scaleY - host.clientTop) + 'px',
    width: width + 'px', height: height + 'px'
  });
  const count = Math.min(180, Math.max(32, Math.floor(width * height / 108)));
  for (let index = 0; index < count; index++) {
    const shard = document.createElement('i');
    const x = ((index * 755 + 43) % 1000) / 1000;
    const y = ((index * 569 + 17) % 1000) / 1000;
    const spread = 26 + index % 7 * 6;
    Object.assign(shard.style, { left: x * 100 + '%', top: y * 100 + '%' });
    shard.style.setProperty('--dx', (x - 0.5) * spread + 'px');
    shard.style.setProperty('--dy', (y - 0.72) * spread + 'px');
    shard.style.setProperty('--fall', 12 + index % 8 + 'px');
    shard.style.setProperty('--turn', (index % 2 ? -1 : 1) * (65 + index % 9 * 13) + 'deg');
    shard.style.animationDelay = (index * 37 % 17) * 10 + 'ms';
    effect.append(shard);
  }
  host.append(effect);
  setTimeout(() => effect.remove(), 1220);
}

function retractLocal(sequences, refresh = true) {
  const changes = [...new Set(sequences)].filter(seq => !retracted.has(seq));
  if (!changes.length) return;
  // Measure the whole batch before removing quotes or changing the composer.
  changes.forEach(shatterMessage);
  for (const seq of changes) {
    retracted.add(seq);
    const message = allMessages.get(seq);
    if (message?.photo) discardPhoto(message.photo.url);
    if (voiceTrack?.seq === seq || pendingVoice?.seq === seq) closeVoice();
    if (reply?.seq === seq) {
      setReply(null);
      writeDraft({ text: note.value, reply });
    }
  }
  for (const [seq, message] of allMessages) allMessages.set(seq, normalizeMessage(message));
  if (refresh && allMessages.size) displayMessages([], { refresh: true });
}

async function syncRetractions() {
  if (!token || syncingRetractions) return;
  const session = token;
  syncingRetractions = true;
  clearTimeout(retractionRetry);
  try {
    while (session === token && retractedCursor < (roomState.retractionVersion || 0)) {
      const page = await api(`/retractions?after=${retractedCursor}`, { session });
      if (session !== token || page.version <= retractedCursor) return;
      retractedCursor = page.version;
      for (const seq of page.voiceReads || []) heardVoice.add(seq);
      if (page.retractions.length) retractLocal(page.retractions);
      else if (page.voiceReads?.length) displayMessages([], { refresh: true });
    }
  } catch {
    if (session === token && !document.hidden) retractionRetry = setTimeout(() => void syncRetractions(), 2800);
  }
  finally { syncingRetractions = false; }
}

function openRetract(seq, button) {
  if (!allMessages.get(seq)?.mine) return;
  retractTarget = { seq, button };
  $('retract-confirm').hidden = false;
  $('retract-cancel').focus();
}

function closeRetract() {
  $('retract-confirm').hidden = true;
  if (retractTarget?.button.isConnected) retractTarget.button.focus({ preventScroll: true });
  retractTarget = null;
}

async function retractMessage() {
  if (!retractTarget) return;
  const { seq, button } = retractTarget;
  closeRetract();
  const session = token;
  button.disabled = true;
  try {
    const { message } = await api('/messages/retract', { data: { seq }, session });
    if (session !== token) return;
    retractLocal([seq], false);
    displayMessages([message]);
    vibration('select');
  } catch (error) {
    if (session === token) flash(errorText(error), true);
  } finally { button.disabled = false; }
}

function findMessage(seq) {
  return messageList.querySelector(`[data-seq="${seq}"]`);
}

function scrollAnchor() {
  const top = viewport.getBoundingClientRect().top;
  for (const item of messageList.querySelectorAll('.message')) {
    const rect = item.getBoundingClientRect();
    if (rect.bottom > top && rect.top < top + viewport.clientHeight) {
      return { seq: Number(item.dataset.seq), offset: rect.top - top };
    }
  }
  return null;
}

function restoreAnchor(anchor, previous) {
  const item = anchor && findMessage(anchor.seq);
  if (item) viewport.scrollTop += item.getBoundingClientRect().top - viewport.getBoundingClientRect().top - anchor.offset;
  else viewport.scrollTop = previous;
  historyTop = Math.max(0, viewport.scrollTop);
  rememberLayout();
}

function displayMessages(newMessages, { older = false, initial = false, available, refresh = false } = {}) {
  if (!newMessages.length && available === undefined && !refresh) return;
  const deleted = newMessages.filter(m => m.kind === 'retracted' && allMessages.has(m.seq)).map(m => m.seq);
  if (deleted.length) retractLocal(deleted, false);
  const visible = currentTab === 'chat';
  const follow = visible && !older && (initial || keepFollowing);
  const anchor = visible && !follow ? scrollAnchor() : null;
  const previous = viewport.scrollTop;
  if (available !== undefined) hasOlder = available;
  const newIncoming = newMessages.filter((message) => !message.mine && !allMessages.has(message.seq)).length;
  for (const message of newMessages) allMessages.set(message.seq, normalizeMessage(message));
  const messages = [...allMessages.values()].filter((message) => message.kind !== 'retracted').sort((a, b) => a.seq - b.seq);
  const today = localDay(new Date());
  const fragment = document.createDocumentFragment();
  let priorDay = '';
  for (const message of messages) {
    const date = new Date(message.at);
    const day = localDay(date);
    if (day !== priorDay) {
      const divider = document.createElement('li');
      divider.className = 'day';
      divider.textContent = day === today ? '今天' : dayFormat.format(date);
      fragment.append(divider);
      priorDay = day;
    }
    fragment.append(messageNode(message));
  }
  $('empty').hidden = Boolean(messages.length);
  $('older').hidden = !hasOlder;
  photoObserver.disconnect();
  messageList.replaceChildren(fragment);
  for (const button of messageList.querySelectorAll('.photo-thumb')) photoObserver.observe(button);
  if (!visible) return;
  if (follow) scrollLatest();
  else {
    const savedTop = historyTop;
    restoreAnchor(anchor, previous);
    if (!older && !keepFollowing && savedTop > previous + 1) historyTop = savedTop;
    else keepFollowing = nearEnd();
    if (!older) newCount += newIncoming;
    updateLatestButton();
    scheduleRead();
  }
}

async function loadOlder() {
  if (!allMessages.size || !hasOlder || loadingOlder) return;
  const session = token;
  const first = Math.min(...allMessages.keys());
  const older = $('older');
  loadingOlder = true;
  older.disabled = true;
  older.textContent = '正在加载…';
  try {
    const page = await api(`/messages?before=${first}`, { session });
    if (session !== token) return;
    applyState(page.state);
    displayMessages(page.messages, { older: true, available: page.hasOlder ?? page.messages.length >= 100 });
  } catch (error) {
    if (session === token) flash(errorText(error));
  } finally {
    loadingOlder = false;
    older.disabled = false;
    older.textContent = '更早的消息';
  }
}

function stopWatching() {
  watcher?.abort();
  watcher = null;
}

function showWelcome() {
  stopWatching();
  stopTyping();
  paired = false;
  memberRole = undefined;
  showTab(currentTab);
  stopPhotoPane();
  resetCloudVault();
  document.body.classList.remove('room-active');
  clearPhotos();
  closeVoice();
  stopRecording(true);
  $('welcome').hidden = false;
  $('inbox').hidden = true;
  $('room-state').hidden = true;
}

function expireSession() {
  ++coverGeneration;
  showCover(null);
  token = '';
  saveToken(token);
  writeDraft(null);
  showWelcome();
  flash(errorLabels.unauthorized, true);
}

function openInbox(newToken, newInvite = '', restoreDraft = false) {
  stopWatching();
  ++coverGeneration;
  coverBusy = $('cover-remove').disabled = $('cover-choose').disabled = false;
  showCover(null);
  token = newToken;
  memberRole = undefined;
  saveToken(token);
  allMessages.clear();
  stopPhotoPane();
  resetCloudVault();
  meals.clear();
  mealCursor = null;
  mealHasLoadedOlder = false;
  mealToday = chinaToday();
  mealSelected = null;
  mealFirst = '2026-12-04';
  mealSlide?.cancel();
  mealSlide = null;
  mealGesture = null;
  mealWindow = null;
  suppressMealClick = false;
  setMealOffset(0);
  mealFetchedDays.clear();
  for (const page of mealPages.values()) page.element.remove();
  mealPages.clear();
  currentPhotoTab = 'meals';
  clearPhotos();
  closeVoice();
  retracted.clear();
  heardVoice.clear();
  retractedCursor = 0;
  messageList.replaceChildren();
  $('empty').hidden = false;
  $('older').hidden = true;
  note.value = '';
  reply = null;
  setReply(null);
  setDateForm(false);
  currentTab = 'chat';
  if (restoreDraft) {
    const draft = readDraft();
    note.value = draft?.text || '';
    setReply(draft?.reply || null);
  } else writeDraft(null);
  lastSequence = null;
  lastSend = null;
  readSent = 0;
  newCount = 0;
  keepFollowing = true;
  hasOlder = false;
  roomState = { version: -1, peerRead: 0, peerTyping: false, anniversary: null };
  applyState(roomState);
  updateComposer();
  updateLatestButton();
  displayRoom({ paired: false, invite: newInvite });
  $('welcome').hidden = true;
  $('inbox').hidden = false;
  startWatching();
}

function pause(ms, signal) {
  return new Promise((resolve) => {
    const elapsed = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', elapsed);
      resolve();
    };
    const timer = setTimeout(elapsed, ms);
    signal.addEventListener('abort', elapsed, { once: true });
    if (signal.aborted) elapsed();
  });
}

async function watch(session, signal) {
  let checkRoom = true;
  let retry = 800;
  while (!signal.aborted) {
    try {
      if (checkRoom || !paired) {
        const room = await api('/room', { session, signal });
        if (signal.aborted) return;
        displayRoom(room);
        checkRoom = false;
      }
      let path = '/messages';
      const initial = lastSequence === null;
      if (!initial) {
        path += `?after=${lastSequence}&wait=${paired ? 22 : 3}`;
        if (roomState.version >= 0) path += `&state=${roomState.version}`;
      }
      const page = await api(path, { session, signal, timeout: 30000 });
      if (signal.aborted) return;
      applyState(page.state);
      displayMessages(page.messages, { initial, available: initial ? page.hasOlder ?? page.messages.length >= 100 : undefined });
      lastSequence = page.messages.reduce((last, message) => Math.max(last, message.seq), lastSequence ?? 0);
      setConnection(paired ? '已配对' : '等待配对');
      scheduleRead();
      retry = 800;
    } catch (error) {
      if (signal.aborted) return;
      if (error.message === 'unauthorized') {
        expireSession();
        return;
      }
      checkRoom = true;
      setConnection('正在重连');
      await pause(retry, signal);
      retry = Math.min(retry * 2, 12000);
    }
  }
}

function startWatching() {
  if (!token || watcher || document.hidden) return;
  watcher = new AbortController();
  void watch(token, watcher.signal);
}

function chinaToday() {
  const parts = Object.fromEntries(chinaDateFormat.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function updateAnniversary() {
  const date = roomState.anniversary;
  const today = chinaToday();
  $('date-input').max = today;
  if (date) {
    const days = 1 + Math.round((Date.parse(today) - Date.parse(date)) / 86400000);
    const [year, month, day] = date.split('-').map(Number);
    $('date-title').textContent = `在一起的第 ${Math.max(1, days)} 天`;
    $('date-caption').textContent = `${year}年${month}月${day}日`;
  } else {
    $('date-title').textContent = '一起选个日子';
    $('date-caption').textContent = '设置后，对方也能看到。';
  }
  $('date-toggle').textContent = date ? '修改纪念日' : '设置纪念日';
}

function applyState(state) {
  if (!state || state.version < roomState.version) return;
  const keep = currentTab === 'chat' && keepFollowing;
  roomState = state;
  $('typing').hidden = !state.peerTyping;
  updateAnniversary();
  if ((state.retractionVersion || 0) > retractedCursor) void syncRetractions();
  for (const item of messageList.querySelectorAll('.message.mine')) {
    const message = allMessages.get(Number(item.dataset.seq));
    if (message) item.querySelector('.receipt').textContent = readReceipt(message);
  }
  if (keep) scrollLatest();
}

async function postState(data, session = token) {
  const state = await api('/state', { data, session, timeout: 5500 });
  if (session === token) applyState(state);
  return state;
}

function setDateForm(open) {
  $('date-form').hidden = !open;
  $('date-toggle').setAttribute('aria-expanded', String(open));
  if (open) {
    $('date-input').value = roomState.anniversary || chinaToday();
    vibration('select');
  }
}

function scheduleRead() {
  if (readTimer || readInFlight || !paired || document.hidden || currentTab !== 'chat') return;
  readTimer = setTimeout(() => {
    readTimer = null;
    void readVisible();
  }, 160);
}

async function readVisible() {
  if (!paired || document.hidden || readInFlight || currentTab !== 'chat') return;
  const rect = viewport.getBoundingClientRect();
  if (rect.height < 1) return;
  let highest = readSent;
  for (const item of messageList.querySelectorAll('.message:not(.mine):not([data-kind="voice"])')) {
    const bubble = item.querySelector('.bubble').getBoundingClientRect();
    const visible = Math.min(rect.bottom, bubble.bottom) - Math.max(rect.top, bubble.top);
    if (visible >= Math.min(24, bubble.height)) highest = Math.max(highest, Number(item.dataset.seq));
  }
  if (highest <= readSent) return;
  const session = token;
  readInFlight = true;
  let saved = false;
  try {
    await postState({ read: highest }, session);
    if (session === token) readSent = highest;
    saved = true;
  } catch { /* A later successful poll or a subsequent scroll schedules a retry. */ }
  finally {
    readInFlight = false;
    if (saved) scheduleRead();
  }
}

function updateComposer() {
  const length = Array.from(note.value).length;
  note.style.height = '0';
  note.style.height = `${Math.max(43, Math.min(114, note.scrollHeight + 2))}px`;
  $('note-limit').hidden = length < 850;
  $('note-limit').textContent = `${length}/1000`;
  updateActions();
  alignConversation();
}

let viewportTween = 0, previousResize = 0, viewportTarget, keyboardClosedAt = -Infinity;
function resizeViewport() {
  if (document.body.dataset.native === 'ios') return;
  const vv = window.visualViewport;
  const height = Math.round(vv?.height || window.innerHeight);
  if (height < 80) return;
  const top = Math.max(0, Math.round(vv?.offsetTop || 0));
  const keyboardRoom = document.activeElement === note && (height < 500 || focusHeight - height > 100);
  if (height === viewportTarget && top === viewportTop && keyboardRoom === document.body.classList.contains('keyboard-room')) return;
  viewportTarget = height;
  const wasOpen = document.body.classList.contains('keyboard-room');
  if (wasOpen && !keyboardRoom) keyboardClosedAt = performance.now();
  const now = performance.now(), from = viewportHeight;
  const singleStep = now - previousResize > 85 && from && Math.abs(height - from) > 100;
  previousResize = now;
  cancelAnimationFrame(viewportTween);
  viewportTop = top;
  document.documentElement.style.setProperty('--app-top', top + 'px');
  document.body.classList.toggle('keyboard-room', keyboardRoom);
  function place(value) {
    viewportHeight = value;
    document.documentElement.style.setProperty('--app-height', value + 'px');
    alignConversation();
  }
  // Some mobile browsers publish only the final keyboard rectangle. Follow
  // continuous visualViewport events directly, without starting a second ease.
  if (singleStep && (wasOpen || keyboardRoom || now - keyboardClosedAt < 500 || document.activeElement === note)
      && currentTab === 'chat' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    function step(time) {
      const t = Math.max(0, Math.min(1, (time - now) / 215));
      place(Math.round(height + (from - height) * (1 - t) ** 3));
      if (t < 1) viewportTween = requestAnimationFrame(step);
    }
    viewportTween = requestAnimationFrame(step);
  } else place(height);
}

function applyNativeLayout(event) {
  const height = Math.round(Number(event.detail?.height));
  if (!Number.isFinite(height) || height <= 80 || height > 4000) return;
  const keyboard = Boolean(event.detail.keyboard);
  if (nativeHeight === height && nativeKeyboard === keyboard) return;
  cancelAnimationFrame(viewportTween);
  document.body.dataset.native = 'ios';
  nativeHeight = height;
  nativeKeyboard = keyboard;
  document.documentElement.style.setProperty('--native-content-height', `${height}px`);
  document.body.classList.toggle('keyboard-room', keyboard);
  alignConversation();
}

function readDraft() {
  try { return JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch { return null; }
}

function writeDraft(draft) {
  try {
    if (draft?.text || draft?.reply) localStorage.setItem(draftKey, JSON.stringify(draft));
    else localStorage.removeItem(draftKey);
  } catch { /* Storage can be blocked while the tab still works. */ }
}

function setReply(message) {
  reply = message;
  $('reply-preview').hidden = !message;
  if (message) {
    $('reply-caption').textContent = message.mine ? '回复我发的消息' : '回复对方';
    $('reply-text').textContent = messageText(message);
  }
  if (keepFollowing && paired) scrollLatest();
}

function chooseReply(seq) {
  const message = allMessages.get(seq);
  if (!message) return;
  setReply({ seq, kind: message.kind, text: message.text, mine: message.mine });
  writeDraft({ text: note.value, reply });
  vibration('select');
  note.focus({ preventScroll: true });
}

function jumpToMessage(seq) {
  const item = findMessage(seq);
  if (!item) {
    flash('原消息在更早的记录里。');
    return;
  }
  viewport.scrollTop += item.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 20;
  trackConversation();
  item.classList.add('highlighted');
  setTimeout(() => item.classList.remove('highlighted'), 1400);
}

function inputActivity({ cap = true } = {}) {
  if (cap && Array.from(note.value).length > 1000) note.value = Array.from(note.value).slice(0, 1000).join('');
  updateComposer();
  writeDraft({ text: note.value, reply });
  if (!note.value.trim() || !paired || document.hidden) {
    stopTyping();
    return;
  }
  typedAt = Date.now();
  desiredTyping = true;
  clearTimeout(typingIdle);
  typingIdle = setTimeout(stopTyping, 3600);
  driveTyping();
}

function stopTyping() {
  clearTimeout(typingIdle);
  clearTimeout(typingPing);
  desiredTyping = false;
  driveTyping();
}

function driveTyping() {
  if (!token || !paired || typingInFlight) return;
  if (!desiredTyping && !typingSent) return;
  const now = Date.now();
  if (desiredTyping && typingSent && now - typingSentAt < 2000) {
    clearTimeout(typingPing);
    typingPing = setTimeout(() => {
      if (Date.now() - typedAt < 2200) driveTyping();
    }, 2000 - (now - typingSentAt));
    return;
  }
  const session = token;
  const typing = desiredTyping;
  typingInFlight = true;
  typingSent = typing;
  typingSentAt = now;
  void postState({ typing }, session).catch(() => {}).finally(() => {
    typingInFlight = false;
    if (session === token && typing !== desiredTyping) driveTyping();
  });
}

function vibration(kind) {
  if (settings.haptics !== false) window.webkit?.messageHandlers?.heartFeedback?.postMessage(kind);
}

function playHeart() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const heart = $('heart-ripple');
  heart.classList.remove('animate');
  void heart.offsetWidth;
  heart.classList.add('animate');
}

function blockEntry(blocked) {
  $('invite-input').disabled = blocked;
  $('create').disabled = blocked;
  $('join').disabled = blocked;
}

async function enter(path, data) {
  blockEntry(true);
  flash('');
  try {
    const room = await api(path, { data, session: '' });
    openInbox(room.token, room.invite);
  } catch (error) {
    flash(errorText(error), true);
  } finally {
    blockEntry(false);
  }
}

function normalizedInvite(value) {
  return value.trim().toUpperCase().replace(/[ -]/g, '');
}

function messageId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function send(kind, text = '', shortcut = null) {
  if (!paired || sending || recording.phase !== 'idle') return;
  if (kind === 'note' && (!text || Array.from(text).length > 1000)) {
    flash('每条消息最多写 1000 个字。');
    return;
  }
  const session = token;
  const replyTo = kind === 'note' && !shortcut ? reply?.seq : undefined;
  const retry = lastSend?.kind === kind && lastSend.text === text && lastSend.replyTo === replyTo;
  const id = shortcut ? shortcut.dataset.retry || messageId() : retry ? lastSend.id : messageId();
  if (shortcut) {
    shortcut.dataset.retry = id;
    shortcut.querySelector('span').textContent = '发送中';
  } else lastSend = { id, kind, text, replyTo };
  const payload = { id, kind };
  if (kind === 'note') payload.text = text;
  if (shortcut) payload.quick = true;
  if (replyTo) payload.replyTo = replyTo;
  sending = true;
  updateActions();
  flash('');
  try {
    const { message } = await api('/messages', { data: payload });
    if (session !== token) return;
    if (shortcut) {
      delete shortcut.dataset.retry;
      shortcut.dataset.delivered = 'true';
      shortcut.querySelector('span').textContent = '已送出';
      setTimeout(() => {
        delete shortcut.dataset.delivered;
        shortcut.querySelector('span').textContent = shortcut.dataset.label;
        updateActions();
      }, 1600);
    } else lastSend = null;
    if (kind === 'note' && !shortcut) {
      if (note.value.trim() === text) note.value = '';
      if (reply?.seq === replyTo) setReply(null);
      writeDraft({ text: note.value, reply });
      updateComposer();
      if (!note.value.trim()) stopTyping();
    }
    displayMessages([message]);
    scrollLatest();
    if (shortcut) playHeart();
    vibration(shortcut ? 'reaction' : 'send');
  } catch (error) {
    if (session !== token) return;
    if (error.message === 'unauthorized') expireSession();
    else flash(errorText(error), true);
  } finally {
    if (shortcut && !shortcut.dataset.delivered) shortcut.querySelector('span').textContent = shortcut.dataset.label;
    sending = false;
    updateActions();
  }
}

async function shareInvite() {
  if (!invite) return;
  const link = new URL('/heart-note/', location.origin);
  link.hash = new URLSearchParams({ invite }).toString();
  const text = `来心上铃跟我配对，配对码 ${invite}`;
  try {
    const native = window.webkit?.messageHandlers?.heartShare;
    if (native) {
      native.postMessage({ text, url: link.href });
      return;
    }
    if (navigator.share) {
      await navigator.share({ text, url: link.href });
      return;
    }
    await navigator.clipboard.writeText(`${text}\n${link.href}`);
    flash('邀请链接已复制。');
  } catch (error) {
    if (error.name !== 'AbortError') flash('可长按上方配对码复制。');
  }
}

$('create').addEventListener('click', () => void enter('/rooms', {}));
$('join-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const code = normalizedInvite($('invite-input').value);
  if (!/^[2-9A-HJ-NP-Z]{10}$/.test(code)) {
    flash('请核对配对码后再试。');
    return;
  }
  void enter('/join', { invite: code });
});
$('share').addEventListener('click', () => void shareInvite());
for (const button of sendButtons) {
  button.addEventListener('click', () => void send(button.dataset.send, button.dataset.send === 'note' ? button.dataset.label : '', button));
}
note.addEventListener('input', (event) => inputActivity({ cap: !event.isComposing }));
note.addEventListener('compositionend', () => inputActivity());
note.addEventListener('focus', () => {
  focusHeight = Math.max(viewportHeight || 0, window.visualViewport?.height || window.innerHeight);
  resizeViewport();
  alignConversation();
});
note.addEventListener('blur', () => { focusHeight = 0; stopTyping(); resizeViewport(); });
// Keep the tapped target in place until click. A focus transfer can otherwise
// close the keyboard and move the button away between pointerdown and click.
for (const control of [$('send-note'), $('latest'), $('reply-close'), ...sendButtons]) {
  control.addEventListener('pointerdown', event => {
    if (document.activeElement === note) event.preventDefault();
  });
}
note.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void send('note', note.value.trim());
  }
});
$('note-form').addEventListener('submit', (event) => {
  event.preventDefault();
  void send('note', note.value.trim());
});
$('voice-toggle').addEventListener('click', () => {
  if (recording.phase === 'recording') stopRecording();
  else {
    if (settings.haptics !== false) {
      if (window.webkit?.messageHandlers?.heartFeedback) vibration('select');
      else navigator.vibrate?.(18);
    }
    void beginRecording();
  }
});
$('voice-cancel').addEventListener('click', () => stopRecording(true));
for (const action of ['play', 'pause', 'ended']) voicePlayer.addEventListener(action, updateVoicePlayers);
window.addEventListener('heart-note-native-voice', receiveNativeVoice);
$('reply-close').addEventListener('click', () => {
  setReply(null);
  writeDraft({ text: note.value, reply });
});
$('date-toggle').addEventListener('click', () => setDateForm($('date-form').hidden));
$('date-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $('date-input');
  const save = $('date-save');
  if (!input.value || !input.checkValidity() || save.disabled) return;
  save.disabled = true;
  try {
    await postState({ anniversary: input.value });
    setDateForm(false);
    vibration('select');
  } catch (error) {
    if (error.message === 'unauthorized') expireSession();
    else flash(errorText(error), true);
  } finally {
    save.disabled = false;
  }
});
$('older').addEventListener('click', () => void loadOlder());
$('meal-older').addEventListener('click', () => void loadMeals(true));
$('meal-prev').addEventListener('click', () => settleMealDay(-1));
$('meal-next').addEventListener('click', () => settleMealDay(1));
const mealPager = $('meal-today');
mealPager.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0 || mealSlide) return;
  suppressMealClick = false;
  mealGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, panning: false };
});
window.addEventListener('pointermove', (event) => {
  if (!mealGesture || mealGesture.id !== event.pointerId) return;
  const dx = event.clientX - mealGesture.x;
  const dy = event.clientY - mealGesture.y;
  if (Math.hypot(dx, dy) > 8) suppressMealClick = true;
  if (!mealGesture.panning) {
    if (Math.abs(dx) <= 8 || Math.abs(dx) <= Math.abs(dy)) return;
    mealGesture.panning = true;
    mealPager.setPointerCapture(event.pointerId);
  }
  const day = mealSelected || mealToday;
  const next = mealDateOffset(day, dx > 0 ? -1 : 1);
  const width = mealPager.clientWidth + 8;
  setMealOffset(Math.max(-width, Math.min(width, canViewMealDay(next) ? dx : dx * .13)));
});
function finishMealGesture(event) {
  if (!mealGesture || mealGesture.id !== event.pointerId) return;
  const { x, y, panning } = mealGesture;
  mealGesture = null;
  const distance = event.clientX - x;
  if (Math.hypot(distance, event.clientY - y) > 8) suppressMealClick = true;
  if (!panning) return;
  const moved = Math.abs(distance) >= Math.max(36, mealPager.clientWidth * .22);
  settleMealDay(event.type === 'pointerup' && moved ? (distance > 0 ? -1 : 1) : 0);
}
window.addEventListener('pointerup', finishMealGesture);
window.addEventListener('pointercancel', finishMealGesture);
mealPager.addEventListener('click', (event) => {
  if (mealSlide || (suppressMealClick && event.detail > 0)) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
$('meal-source-cancel').addEventListener('click', closeMealSource);
$('meal-source-camera').addEventListener('click', () => {
  const source = closeMealSource();
  if (source) openMealPicker(source.slot, undefined, true);
});
$('meal-source-album').addEventListener('click', () => {
  const source = closeMealSource();
  if (source) openMealPicker(source.slot, undefined, false);
});
$('meal-cancel').addEventListener('click', closeMealConfirm);
$('meal-confirm-action').addEventListener('click', () => closeMealConfirm()?.action());
$('latest').addEventListener('click', scrollLatest);
messageList.addEventListener('click', (event) => {
  const action = event.target.closest('button[data-reply], button[data-jump], button[data-photo], button[data-voice], button[data-retract]');
  if (!action) return;
  if (action.dataset.reply) chooseReply(Number(action.dataset.reply));
  else if (action.dataset.jump) jumpToMessage(Number(action.dataset.jump));
  else if (action.dataset.photo) void openPhoto(action);
  else if (action.dataset.voice) void toggleVoice(Number(action.dataset.voice));
  else if (action.dataset.retract) openRetract(Number(action.dataset.retract), action);
});
$('album-meals').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-meal-photo]');
  if (button) void openPhoto(button);
});
$('retract-accept').addEventListener('click', () => void retractMessage());
$('retract-cancel').addEventListener('click', closeRetract);
$('photo-pick').addEventListener('click', () => pickPhoto('chat'));
$('wallpaper-pick').addEventListener('click', () => pickPhoto('wallpaper'));
$('vault-pick').addEventListener('click', () => pickPhoto('vault'));
$('vault-input').addEventListener('cancel', () => { vaultPickerSession = null; });
$('vault-input').addEventListener('change', (event) => {
  const files = Array.from(event.target.files);
  event.target.value = '';
  const sameSession = vaultPickerSession === token;
  vaultPickerSession = null;
  if (sameSession && files.length) void runVaultBatch(files);
});
$('vault-backup').addEventListener('click', () => void backupVault(true));
$('vault-older').addEventListener('click', () => void loadVault(true));
$('vault-cancel').addEventListener('click', closeVaultDelete);
$('vault-delete').addEventListener('click', () => void deleteVaultPhoto());
for (const [control, consume] of [[ $('photo-input'), sendPhoto ], [ $('wallpaper-input'), saveWallpaper ],
  [ $('meal-camera-input'), saveMealPhoto ], [ $('meal-album-input'), saveMealPhoto ]]) {
  control.addEventListener('change', () => {
    const file = control.files[0];
    control.value = '';
    if (file) void consume(file);
  });
}
for (const control of [$('meal-camera-input'), $('meal-album-input')]) {
  control.addEventListener('cancel', () => { mealTarget = null; });
}
window.addEventListener('heart-note-native-photo', (event) => {
  const detail = event.detail;
  if (detail?.cancelled || detail?.error) {
    if (detail.purpose === 'meal') mealTarget = null;
    if (detail.error) flash(detail.error);
    return;
  }
  try {
    const file = decodeNativePhoto(detail);
    const handlers = new Map([['chat', sendPhoto], ['wallpaper', saveWallpaper], ['vault', (file) => runVaultBatch([file])], ['meal', saveMealPhoto]]);
    const handle = handlers.get(detail.purpose);
    if (handle) void handle(file);
  } catch (error) { flash(errorText(error)); }
});
$('photo-close').addEventListener('click', closePhoto);
$('photo-save').addEventListener('click', () => void savePhoto());
$('photo-preview').addEventListener('click', (event) => { if (event.target === event.currentTarget) closePhoto(); });
for (const button of tabButtons) button.addEventListener('click', () => selectTab(button.dataset.tab));
for (const button of photoTabButtons) {
  button.addEventListener('click', () => {
    if (currentPhotoTab === button.dataset.photoTab) return;
    stopPhotoPane();
    currentPhotoTab = button.dataset.photoTab;
    showPhotoPane();
    $('album').scrollTop = 0;
  });
}
for (const key of ['background', 'metadata', 'haptics']) {
  const control = $(`${key}-setting`);
  control.addEventListener('change', () => {
    settings[key] = control.type === 'checkbox' ? control.checked : control.value;
    writeSettings();
    applySettings();
  });
}
for (const [key, property] of [['font', 'fontSize'], ['density', 'bubbleGap'], ['wallpaper-transparency', 'wallpaperTransparency']]) {
  $(`${key}-setting`).addEventListener('input', (event) => {
    settings[property] = event.target.valueAsNumber;
    writeSettings();
    applySettings();
  });
}
$('wallpaper-color').addEventListener('change', (event) => {
  settings.wallpaperColor = event.target.value;
  writeSettings();
  applySettings();
});
$('cover-choose').addEventListener('click', () => $('cover-file').click());
$('cover-file').addEventListener('change', event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) void writeCover(file);
});
$('cover-remove').addEventListener('click', () => {
  if (window.confirm('从两个人的纪念日卡片移除这张照片？')) void writeCover(null);
});
window.addEventListener('heart-note-photo-save-result', (event) => {
  flash(event.detail?.ok ? '照片已存到相册。' : event.detail?.message || '照片保存失败，请重试。');
});
window.addEventListener('heart-note-notification-status', (event) => {
  if (event.detail?.message) flash(event.detail.message, true);
});
window.addEventListener('heart-home-meal', () => {
  if (!paired) return;
  currentPhotoTab = 'meals';
  if (currentTab !== 'album') selectTab('album');
  else {
    stopPhotoPane();
    showPhotoPane();
  }
  $('album').scrollTop = 0;
});
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!$('retract-confirm').hidden) closeRetract();
  else if (!$('meal-confirm').hidden) closeMealConfirm();
  else if (!$('meal-source').hidden) closeMealSource();
  else if (!$('vault-confirm').hidden) closeVaultDelete();
  else if (!$('photo-preview').hidden) closePhoto();
  else if (recording.phase !== 'idle') stopRecording(true);
});
for (const name of ['gesturestart', 'gesturechange']) {
  document.addEventListener(name, (event) => event.preventDefault(), { passive: false });
}
let lastTap;
document.addEventListener('touchend', (event) => {
  const point = event.changedTouches[0];
  const excluded = event.target.closest?.('button, input, select, textarea, a, label');
  if (excluded || !point || event.changedTouches.length !== 1) {
    lastTap = null;
    return;
  }
  const now = event.timeStamp;
  if (lastTap && now - lastTap.time < 340 && Math.hypot(point.clientX - lastTap.x, point.clientY - lastTap.y) < 29) {
    event.preventDefault();
    lastTap = null;
  } else {
    lastTap = { time: now, x: point.clientX, y: point.clientY };
  }
}, { passive: false });
viewport.addEventListener('scroll', trackConversation, { passive: true });
if (window.ResizeObserver) {
  const layout = new ResizeObserver(() => {
    if (layoutHeight !== viewport.clientHeight || layoutContent !== viewport.scrollHeight) trackConversation();
  });
  layout.observe(viewport);
  layout.observe(messageList);
}
window.addEventListener('resize', resizeViewport);
window.visualViewport?.addEventListener('resize', resizeViewport);
window.visualViewport?.addEventListener('scroll', resizeViewport, { passive: true });
window.addEventListener('heart-note-native-layout', applyNativeLayout);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspend();
  else resume();
});
function suspend() {
  clearTimeout(retractionRetry);
  clearTimeout(mealTimer);
  mealRequest?.abort();
  stopTyping();
  stopWatching();
}
function resume() {
  if (document.hidden) return;
  resizeViewport();
  startWatching();
  scheduleRead();
  if (isPhotoPane('meals')) void loadMeals();
  if ((roomState.retractionVersion || 0) > retractedCursor) void syncRetractions();
  if (isPhotoPane('vault')) {
    void loadVault();
    void backupVault(false);
  }
}
window.addEventListener('online', () => {
  if (isPhotoPane('vault')) {
    void loadVault();
    void backupVault(false);
  }
});
window.addEventListener('pagehide', suspend);
window.addEventListener('pageshow', resume);
window.addEventListener('heart-note-resume', resume);

const sharedInvite = new URLSearchParams(location.hash.slice(1)).get('invite');
if (sharedInvite) {
  $('invite-input').value = normalizedInvite(sharedInvite).slice(0, 16);
  $('invite-hint').hidden = Boolean(window.webkit?.messageHandlers?.heartShare);
  history.replaceState(null, '', location.pathname + location.search);
}
if (token) openInbox(token, '', true);
applySettings();
resizeViewport();
setInterval(trimPhotos, 60000);
