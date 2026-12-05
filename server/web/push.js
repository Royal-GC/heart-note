'use strict';

(() => {
  const base = '/heart-note/';
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const companion = document.getElementById('notify-companion');
  const native = Boolean(window.webkit?.messageHandlers?.heartNotifications);
  const appleTouch = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const notificationsPage = 'https://royalgc.fun/heart-note/notifications.html';
  const registrationKey = 'heart-note-notification-removal';

  function status(label) {
    window.dispatchEvent(new CustomEvent('heart-note-notification-status', { detail: { label } }));
    const target = document.getElementById('notify-status');
    if (target) target.textContent = label;
  }

  function session() {
    try { return localStorage.getItem('heart-note-session') || ''; }
    catch { return ''; }
  }

  function storage(value) {
    try {
      if (value === null) localStorage.removeItem(registrationKey);
      else if (value !== undefined) localStorage.setItem(registrationKey, value);
      else return localStorage.getItem(registrationKey) || '';
    } catch { /* System subscription remains active without local storage. */ }
    return '';
  }

  async function api(path, body, authenticated = false) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (authenticated) headers.Authorization = `Bearer ${session()}`;
    const result = await fetch(base + 'api/push/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store', credentials: 'omit', headers
    });
    const data = await result.json().catch(() => ({}));
    if (!result.ok) throw new Error(data.error || 'notify_unavailable');
    return data;
  }

  function available() {
    return 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
  }

  let prepared;
  let readyPush;
  function prepare() {
    if (prepared) return prepared;
    prepared = Promise.all([
      navigator.serviceWorker.register(base + 'sw.js', { scope: base }).then(() => navigator.serviceWorker.ready),
      api('key')
    ]).then(async ([registration, key]) => {
      readyPush = { registration, key: publicKey(key.publicKey), subscription: await registration.pushManager.getSubscription() };
      return readyPush;
    }).catch((error) => {
      prepared = null;
      throw error;
    });
    return prepared;
  }

  function publicKey(encoded) {
    const input = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = atob(input + '='.repeat((4 - input.length % 4) % 4));
    return Uint8Array.from(bytes, (character) => character.charCodeAt(0));
  }

  async function configureSubscription(operation, body, authenticated) {
    if (!available() || (appleTouch && !standalone)) {
      status('请在 Safari 中添加到主屏幕，再打开桌面的图标开启提醒。');
      return;
    }
    if (Notification.permission === 'denied') {
      status('请在手机通知设置中允许心上铃通知。');
      return;
    }
    if (!readyPush) {
      void prepare().then(() => status('通知服务已准备好，请再点一次开启。'))
        .catch(() => status('暂时连不上通知服务。'));
      return;
    }
    try {
      status('正在连接通知服务…');
      const { registration, key } = readyPush;
      const subscription = readyPush.subscription || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      readyPush.subscription = subscription;
      const result = await api(operation, { ...body, subscription: subscription.toJSON() }, authenticated);
      if (result.removalKey) storage(result.removalKey);
      if (companion) {
        companion.querySelector('[data-disable]').hidden = false;
        companion.querySelector('form').hidden = true;
      }
      status('系统通知已开启');
    } catch (error) {
      status(error.message === 'invalid_push_code' ? '通知连接码有误或已过期，请在心上铃生成新码。' :
        error.message === 'unauthorized' ? '先在心上铃完成配对，再开启提醒。' :
          error.name === 'NotAllowedError' ? '通知权限未开启，可在系统设置中检查。' : '暂时无法开启通知，请稍后再试。');
    }
  }

  function createSetup() {
    let setup = document.getElementById('notify-setup');
    if (setup) return setup;
    setup = document.createElement('div');
    setup.id = 'notify-setup';
    setup.className = 'notify-setup';
    setup.hidden = true;
    const instructions = document.createElement('p');
    instructions.textContent = '把提醒页添加到主屏幕，再用连接码开启 iPhone 系统通知。';
    const code = document.createElement('output');
    code.id = 'notify-link-code';
    code.setAttribute('aria-label', '通知连接码');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'secondary';
    open.textContent = '复制连接码并打开 Safari 提醒页';
    open.addEventListener('click', () => {
      if (!code.value) return;
      window.webkit?.messageHandlers?.heartNotifications?.postMessage({ action: 'setup', code: code.value });
    });
    setup.append(instructions, code, open);
    const anchor = document.getElementById('notify-enable');
    if (anchor) anchor.insertAdjacentElement('afterend', setup);
    return setup;
  }

  async function enableNative() {
    const setup = createSetup();
    try {
      status('正在生成通知连接码…');
      const link = await api('link', {}, true);
      setup.querySelector('output').value = link.code;
      setup.hidden = false;
      status('连接码有效期 10 分钟');
    } catch (error) {
      status(error.message === 'unauthorized' ? '先在心上铃完成配对，再开启提醒。' : '暂时生成不了连接码，请稍后再试。');
    }
  }

  if (companion) {
    const form = companion.querySelector('form');
    if (appleTouch && !standalone) {
      status('先在 Safari 点「分享」→「添加到主屏幕」，再从新图标打开本页。');
      form.hidden = true;
    } else {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const code = new FormData(form).get('code').replace(/[\s-]/g, '').toUpperCase();
        if (!/^[2-9A-HJ-NP-Z]{12}$/.test(code)) {
          status('请输入心上铃生成的 12 位通知连接码。');
          return;
        }
        void configureSubscription('claim', { code }, false);
      });
    }
    companion.querySelector('[data-disable]').addEventListener('click', async () => {
      try {
        const { registration } = await prepare();
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          const removalKey = storage();
          if (removalKey) await api('remove-companion', { endpoint: subscription.endpoint, removalKey }).catch(() => {});
          await subscription.unsubscribe();
          readyPush.subscription = null;
        }
        storage(null);
        companion.querySelector('[data-disable]').hidden = true;
        companion.querySelector('form').hidden = false;
        status('提醒已关闭');
      } catch { status('暂时无法关闭提醒，请到系统通知设置检查。'); }
    });
  } else {
    window.addEventListener('heart-note-enable-notifications', () => {
      if (native) void enableNative();
      else void configureSubscription('subscribe', {}, true);
    });
  }

  if (!native && available() && !(appleTouch && !standalone)) {
    void prepare().then(async ({ subscription }) => {
      if (Notification.permission === 'granted' && subscription) {
        if (companion) {
          const key=storage();
          const linked=key && (await api('check-companion',{endpoint:subscription.endpoint,removalKey:key},false)).enabled;
          companion.querySelector('[data-disable]').hidden=!linked;
          const form=companion.querySelector('form');
          form.hidden=!!linked;
          status(linked?'本机已连接，可以收到对方的消息提醒。':'请使用 App 的新连接码重新连接提醒。');
        } else status('本机已允许通知');
      }
    }).catch(() => {});
  }
})();
