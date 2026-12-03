'use strict';

const $ = (id) => document.getElementById(id);
const tokenKey = 'heart-note-session';
const draftKey = 'heart-note-draft-v2';
const quickLabels = { miss: '想你了', hug: '抱抱', goodnight: '晚安', home: '到家啦' };
const reactionIcons = { miss: '♡', hug: '✿', goodnight: '☾', home: '⌂' };
const emojis = ['❤️', '🥰', '😘', '🫂', '🥺', '🌷', '✨', '🫶', '💕', '💌', '🌙', '☀️', '🧸', '🍓', '🤍', '🐾', '😊', '😚', '😴', '🌸', '🎀'];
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
  body_too_large: '内容有点长，请缩短后再试。',
  rate_limited: '操作有点快，稍等一下再试。',
  internal_error: '信箱暂时连不上，请稍后再试。'
};
const clockFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dayFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
const chinaDateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });
const sendButtons = Array.from(document.querySelectorAll('[data-send]'));
const allMessages = new Map();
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
    if (!response.ok || !result) throw new Error(result?.error || (response.status === 429 ? 'rate_limited' : 'internal_error'));
    return result;
  } finally {
    clearTimeout(clock);
    signal?.removeEventListener('abort', cancel);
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
  invite = room.invite || '';
  $('invite-code').textContent = invite;
  $('invitation').hidden = !invite || paired;
  $('chat').hidden = !paired;
  document.body.classList.toggle('room-active', paired);
  if (paired) resizeViewport();
  setConnection(paired ? '已配对' : invite ? '等待配对' : '连接中');
  updateActions();
}

function setConnection(label) {
  $('room-state').textContent = label;
  $('room-state').classList.toggle('connected', paired && label === '已配对');
  $('room-state').hidden = false;
  $('room-loading').textContent = !paired && !invite ? label === '连接中' ? '正在打开信箱…' : label : '';
}

function updateActions() {
  const blocked = !paired || sending;
  for (const button of sendButtons) button.disabled = blocked;
  note.disabled = !paired;
  $('send-note').disabled = blocked || !note.value.trim();
  $('emoji-toggle').disabled = !paired;
}

function messageText(message) {
  return message.kind === 'note' ? message.text : quickLabels[message.kind] || '';
}

function localDay(date) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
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
  if (message.kind !== 'note') {
    body.className = 'reaction-line';
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = reactionIcons[message.kind] || '';
    body.append(icon);
  }
  body.append(document.createTextNode(messageText(message)));
  bubble.append(body);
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
    receipt.textContent = message.seq <= roomState.peerRead ? '已读' : '已发送';
    info.append(receipt);
  }
  const replyButton = document.createElement('button');
  replyButton.type = 'button';
  replyButton.className = 'reply-action';
  replyButton.dataset.reply = String(message.seq);
  replyButton.textContent = '回复';
  info.append(replyButton);
  item.append(bubble, info);
  return item;
}

function nearEnd() {
  return viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 45;
}

function scrollLatest() {
  viewport.scrollTop = viewport.scrollHeight;
  keepFollowing = true;
  newCount = 0;
  updateLatestButton();
  scheduleRead();
}

function updateLatestButton() {
  const button = $('latest');
  const label = newCount ? `${newCount} 条新消息` : '回到最新';
  button.lastChild.textContent = ` ${label}`;
  button.hidden = keepFollowing || !allMessages.size;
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
}

function displayMessages(newMessages, { older = false, initial = false, available } = {}) {
  if (!newMessages.length && available === undefined) return;
  const follow = !older && (initial || nearEnd());
  const anchor = follow ? null : scrollAnchor();
  const previous = viewport.scrollTop;
  if (available !== undefined) hasOlder = available;
  const newIncoming = newMessages.filter((message) => !message.mine && !allMessages.has(message.seq)).length;
  for (const message of newMessages) allMessages.set(message.seq, message);
  const messages = [...allMessages.values()].sort((a, b) => a.seq - b.seq);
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
  messageList.replaceChildren(fragment);
  if (follow) scrollLatest();
  else {
    restoreAnchor(anchor, previous);
    keepFollowing = nearEnd();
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
  document.body.classList.remove('room-active');
  $('welcome').hidden = false;
  $('inbox').hidden = true;
  $('room-state').hidden = true;
}

function expireSession() {
  token = '';
  saveToken(token);
  writeDraft(null);
  showWelcome();
  flash(errorLabels.unauthorized, true);
}

function openInbox(newToken, newInvite = '', restoreDraft = false) {
  stopWatching();
  token = newToken;
  saveToken(token);
  allMessages.clear();
  messageList.replaceChildren();
  $('empty').hidden = false;
  $('older').hidden = true;
  note.value = '';
  reply = null;
  setReply(null);
  setEmoji(false);
  setDateForm(false);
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
    $('date-title').textContent = `在一起第 ${Math.max(1, days)} 天`;
    $('date-caption').textContent = `${date} · 你们的纪念日`;
  } else {
    $('date-title').textContent = '你们的纪念日';
    $('date-caption').textContent = '记下一个特别的日子';
  }
  $('date-edit').textContent = date ? '修改' : '设定';
}

function applyState(state) {
  if (!state || state.version < roomState.version) return;
  const keep = nearEnd();
  roomState = state;
  $('typing').hidden = !state.peerTyping;
  updateAnniversary();
  for (const item of messageList.querySelectorAll('.message.mine')) {
    item.querySelector('.receipt').textContent = Number(item.dataset.seq) <= state.peerRead ? '已读' : '已发送';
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
  if (keepFollowing) scrollLatest();
}

function scheduleRead() {
  if (readTimer || readInFlight || !paired || document.hidden) return;
  readTimer = setTimeout(() => {
    readTimer = null;
    void readVisible();
  }, 160);
}

async function readVisible() {
  if (!paired || document.hidden || readInFlight) return;
  const rect = viewport.getBoundingClientRect();
  if (rect.height < 1) return;
  let highest = readSent;
  for (const item of messageList.querySelectorAll('.message:not(.mine)')) {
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
  const keep = keepFollowing;
  const length = Array.from(note.value).length;
  note.style.height = '0';
  note.style.height = `${Math.max(43, Math.min(114, note.scrollHeight + 2))}px`;
  $('note-limit').hidden = length < 850;
  $('note-limit').textContent = `${length}/1000`;
  updateActions();
  if (keep && paired) scrollLatest();
}

function resizeViewport() {
  const height = Math.round(window.visualViewport?.height || window.innerHeight);
  document.documentElement.style.setProperty('--app-height', `${height}px`);
  if (keepFollowing && paired) scrollLatest();
  else scheduleRead();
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
  item.classList.add('highlighted');
  setTimeout(() => item.classList.remove('highlighted'), 1400);
}

function setEmoji(open) {
  $('emoji-picker').hidden = !open;
  $('emoji-toggle').setAttribute('aria-expanded', String(open));
  if (open) vibration('select');
  if (keepFollowing && paired) scrollLatest();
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
  window.webkit?.messageHandlers?.heartFeedback?.postMessage(kind);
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

async function send(kind, text = '') {
  if (!paired || sending) return;
  if (kind === 'note' && (!text || Array.from(text).length > 1000)) {
    flash('每条消息最多写 1000 个字。');
    return;
  }
  const session = token;
  const replyTo = kind === 'note' ? reply?.seq : undefined;
  const retry = lastSend?.kind === kind && lastSend.text === text && lastSend.replyTo === replyTo;
  const id = retry ? lastSend.id : messageId();
  lastSend = { id, kind, text, replyTo };
  const payload = { id, kind };
  if (kind === 'note') payload.text = text;
  if (replyTo) payload.replyTo = replyTo;
  sending = true;
  updateActions();
  flash('');
  try {
    const { message } = await api('/messages', { data: payload });
    if (session !== token) return;
    lastSend = null;
    if (kind === 'note') {
      if (note.value.trim() === text) note.value = '';
      if (reply?.seq === replyTo) setReply(null);
      writeDraft({ text: note.value, reply });
      updateComposer();
      if (!note.value.trim()) stopTyping();
    }
    displayMessages([message]);
    scrollLatest();
    if (kind === 'miss') playHeart();
    vibration(kind === 'note' ? 'send' : 'reaction');
  } catch (error) {
    if (session !== token) return;
    if (error.message === 'unauthorized') expireSession();
    else flash(errorText(error), true);
  } finally {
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
  button.addEventListener('click', () => void send(button.dataset.send));
}
note.addEventListener('input', (event) => inputActivity({ cap: !event.isComposing }));
note.addEventListener('compositionend', () => inputActivity());
note.addEventListener('blur', stopTyping);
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
for (const emoji of emojis) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = emoji;
  button.addEventListener('click', () => {
    const start = note.selectionStart;
    const end = note.selectionEnd;
    if (Array.from(note.value.slice(0, start) + emoji + note.value.slice(end)).length > 1000) return;
    note.setRangeText(emoji, start, end, 'end');
    inputActivity();
    vibration('select');
  });
  $('emoji-picker').append(button);
}
$('emoji-toggle').addEventListener('click', () => setEmoji($('emoji-picker').hidden));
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
$('latest').addEventListener('click', scrollLatest);
messageList.addEventListener('click', (event) => {
  const action = event.target.closest('button[data-reply], button[data-jump]');
  if (!action) return;
  if (action.dataset.reply) chooseReply(Number(action.dataset.reply));
  else if (action.dataset.jump) jumpToMessage(Number(action.dataset.jump));
});
viewport.addEventListener('scroll', () => {
  keepFollowing = nearEnd();
  if (keepFollowing) newCount = 0;
  updateLatestButton();
  scheduleRead();
}, { passive: true });
window.addEventListener('resize', resizeViewport);
window.visualViewport?.addEventListener('resize', resizeViewport);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspend();
  else resume();
});
function suspend() {
  stopTyping();
  stopWatching();
}
function resume() {
  if (document.hidden) return;
  resizeViewport();
  startWatching();
  scheduleRead();
}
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
resizeViewport();
