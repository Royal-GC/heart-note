'use strict';

const $ = (id) => document.getElementById(id);
const tokenKey = 'heart-note-session';
const quickLabels = { miss: '想你了', hug: '抱抱', goodnight: '晚安', home: '到家啦' };
const errorLabels = {
  unauthorized: '这个登录已失效，请重新配对。',
  invalid_invite: '没找到这个配对码，请核对一下。',
  invite_expired: '配对码已过期，请让对方打开信箱取新码。',
  room_full: '这个信箱里已经有两个人了。',
  invalid_message: '这条消息无法寄出，请检查内容。',
  message_conflict: '消息暂时无法寄出，请重试。',
  invalid_request: '请检查输入的内容。',
  body_too_large: '内容有点长，请缩短后再试。',
  rate_limited: '操作有点快，稍等一下再试。',
  internal_error: '信箱暂时连不上，请稍后再试。'
};
const dateTime = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const sendButtons = Array.from(document.querySelectorAll('[data-send]'));
const allMessages = new Map();
let token = readToken();
let paired = false;
let invite = '';
let sending = false;
let lastSend = null;
let lastSequence = null;
let watcher = null;
let feedbackTimer;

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
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'internal_error');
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
  $('room-state').textContent = paired ? '已配对' : '等待配对';
  $('room-state').hidden = false;
  $('invite-code').textContent = invite;
  $('invitation').hidden = !invite || paired;
  $('empty').textContent = paired ? '还没有信笺。' : '对方加入后就可以寄信了。';
  updateActions();
}

function updateActions() {
  const blocked = !paired || sending;
  for (const button of sendButtons) button.disabled = blocked;
  $('note').disabled = !paired;
  $('send-note').disabled = blocked || !$('note').value.trim();
}

function displayMessages(newMessages) {
  if (!newMessages.length) return;
  for (const message of newMessages) allMessages.set(message.seq, message);
  const messages = [...allMessages.values()].sort((a, b) => a.seq - b.seq);
  const visible = messages.slice(-40);
  for (const message of messages.slice(0, -40)) allMessages.delete(message.seq);

  const list = $('messages');
  const nearEnd = list.hidden || list.scrollHeight - list.clientHeight - list.scrollTop < 32;
  const previous = list.scrollTop;
  const fragment = document.createDocumentFragment();
  for (const message of visible) {
    const item = document.createElement('li');
    item.className = message.mine ? 'message mine' : 'message';
    const body = document.createElement('p');
    body.textContent = message.kind === 'note' ? message.text : quickLabels[message.kind];
    const time = document.createElement('time');
    const date = new Date(message.at);
    time.dateTime = date.toISOString();
    time.textContent = `${message.mine ? '我' : '对方'} · ${dateTime.format(date)}`;
    item.append(body, time);
    fragment.append(item);
  }
  $('empty').hidden = true;
  list.hidden = false;
  list.replaceChildren(fragment);
  list.scrollTop = nearEnd ? list.scrollHeight : previous;
}

function stopWatching() {
  watcher?.abort();
  watcher = null;
}

function showWelcome() {
  stopWatching();
  $('welcome').hidden = false;
  $('inbox').hidden = true;
  $('room-state').hidden = true;
}

function expireSession() {
  token = '';
  saveToken(token);
  showWelcome();
  flash(errorLabels.unauthorized, true);
}

function openInbox(newToken, newInvite = '') {
  stopWatching();
  token = newToken;
  saveToken(token);
  allMessages.clear();
  $('messages').replaceChildren();
  $('messages').hidden = true;
  $('empty').hidden = false;
  $('note').value = '';
  $('connection').textContent = '连接中…';
  lastSequence = null;
  lastSend = null;
  displayRoom({ paired: false, invite: newInvite });
  $('room-state').hidden = !newInvite;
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
      if (lastSequence !== null) path += `?after=${lastSequence}&wait=${paired ? 22 : 3}`;
      const { messages } = await api(path, { session, signal, timeout: 30000 });
      if (signal.aborted) return;
      displayMessages(messages);
      lastSequence = messages.reduce((last, message) => Math.max(last, message.seq), lastSequence ?? 0);
      $('connection').textContent = '';
      retry = 800;
    } catch (error) {
      if (signal.aborted) return;
      if (error.message === 'unauthorized') {
        expireSession();
        return;
      }
      checkRoom = true;
      $('connection').textContent = '连接中断，正在重连';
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
  if (kind === 'note' && (!text || Array.from(text).length > 160)) {
    flash('每条信笺最多写 160 个字。');
    return;
  }
  const session = token;
  const id = lastSend?.kind === kind && lastSend.text === text ? lastSend.id : messageId();
  lastSend = { id, kind, text };
  const payload = { id, kind };
  if (kind === 'note') payload.text = text;
  sending = true;
  updateActions();
  flash('');
  try {
    const { message } = await api('/messages', { data: payload });
    if (session !== token) return;
    lastSend = null;
    if (kind === 'note' && $('note').value.trim() === text) $('note').value = '';
    displayMessages([message]);
    flash('寄出啦。');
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
  if (!/^[A-Z0-9]{8,10}$/.test(code)) {
    flash('请核对配对码后再试。');
    return;
  }
  void enter('/join', { invite: code });
});
$('share').addEventListener('click', () => void shareInvite());
for (const button of sendButtons) {
  button.addEventListener('click', () => void send(button.dataset.send));
}
$('note').addEventListener('input', updateActions);
$('note-form').addEventListener('submit', (event) => {
  event.preventDefault();
  void send('note', $('note').value.trim());
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopWatching();
  else startWatching();
});
window.addEventListener('pagehide', stopWatching);
window.addEventListener('pageshow', startWatching);

const sharedInvite = new URLSearchParams(location.hash.slice(1)).get('invite');
if (sharedInvite) {
  $('invite-input').value = normalizedInvite(sharedInvite).slice(0, 16);
  history.replaceState(null, '', location.pathname + location.search);
}
if (token) openInbox(token);
