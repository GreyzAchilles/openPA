/**
 * openPA 第一屏（M2）—— 原生 JS，无框架。
 *
 * 公开面纪律（M2 PRD §3.5）：只使用
 *   - window.openpaBootstrap({ persona, binding })   （bundle 的全局入口，见 packages/adapters/src/webview/entry.ts）
 *   - window.openpa.kernel.run(text)                  （发一轮对话）
 *   - window.openpa.events.subscribe(listener)        （notice / error / 调试事件）
 *   - window.openpa.bridge.call(method, params)       （Bridge 往返证据：device.listCapabilities）
 * 禁止反读内核内部结构。
 *
 * 人格：契约 §7 小帕示例内联（capabilities 白名单保留原样；echo 引擎不发起工具调用，无副作用）。
 * 绑定：{ engineId: 'echo' }，不要求 modelId，不发起任何真实模型 / embedding / 凭据请求。
 */
(function () {
  'use strict';

  var PERSONA = {
    schemaVersion: 1,
    id: 'openpa-assistant',
    displayName: '小帕',
    systemPrompt:
      '你是小帕，灰子的私人助理。语气简洁温和，先给结论再给细节。不确定的事直说，不编造。涉及手机操作时先说明要做什么再调用工具。',
    memoryPolicy: {
      injection: {
        maxItems: 8,
        maxChars: 1200,
        weights: { relevance: 0.4, similarity: 0.3, freshness: 0.3 },
        halfLifeHours: { fact: 168, episode: 24 },
        retrieval: { keywordTopK: 16, vectorTopK: 16 },
      },
    },
    capabilities: ['calendar.read', 'alarm.create'],
  };

  var EVENT_LOG_LIMIT = 100;

  var state = {
    kernel: null,
    bridge: null,
    sending: false,
    checkingBridge: false,
    eventLogEnabled: false,
    eventLog: [],
    typingRow: null,
  };

  var els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    cacheElements();
    bindEvents();
    addSystem('正在启动本地内核…');
    boot();
  }

  function cacheElements() {
    els.chat = document.getElementById('chat');
    els.messageList = document.getElementById('message-list');
    els.input = document.getElementById('message-input');
    els.send = document.getElementById('send-button');
    els.bridgeCheck = document.getElementById('bridge-check-button');
    els.status = document.getElementById('status-badge');
    els.eventToggle = document.getElementById('event-log-toggle');
    els.eventPanel = document.getElementById('event-log-panel');
    els.eventList = document.getElementById('event-log-list');
    els.eventClear = document.getElementById('event-log-clear');
  }

  function bindEvents() {
    els.send.addEventListener('click', onSend);
    els.input.addEventListener('input', autoGrowInput);
    els.input.addEventListener('keydown', function (event) {
      // 移动端键盘 Enter 发送；Shift+Enter 换行。
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        onSend();
      }
    });
    els.bridgeCheck.addEventListener('click', onBridgeSelfCheck);
    els.eventToggle.addEventListener('change', function () {
      state.eventLogEnabled = els.eventToggle.checked;
      els.eventPanel.hidden = !state.eventLogEnabled;
      if (state.eventLogEnabled) renderEventLog();
    });
    els.eventClear.addEventListener('click', function () {
      state.eventLog = [];
      renderEventLog();
    });
  }

  /* ---------------------------------------------------------------- */
  /* 启动                                                              */
  /* ---------------------------------------------------------------- */

  function boot() {
    setStatus('启动中', 'pending');

    if (typeof window.openpaBootstrap !== 'function') {
      degrade('bundle 未加载或未暴露 window.openpaBootstrap（openpa-webview.js 缺失 / 加载失败）。');
      return;
    }

    window
      .openpaBootstrap({ persona: PERSONA, binding: { engineId: 'echo' } })
      .then(function (kernel) {
        if (!kernel) {
          // Bridge 未注入（桌面浏览器 / Kotlin 壳未挂 OpenPABridge）：明确降级，不白屏。
          degrade('Bridge 未注入（window.OpenPABridge 不存在），内核未启动。');
          return;
        }
        state.kernel = kernel;
        state.bridge = window.openpa && window.openpa.bridge ? window.openpa.bridge : null;

        if (kernel.events && typeof kernel.events.subscribe === 'function') {
          kernel.events.subscribe(onKernelEvent);
        }

        setStatus('echo 就绪', 'ready');
        setComposerEnabled(true);
        els.bridgeCheck.disabled = !state.bridge;
        addSystem('已就绪：本地 echo 引擎（不发任何真实模型 / 网络请求）。');
        els.input.focus();
      })
      .catch(function (error) {
        degrade('内核启动失败：' + describeError(error));
      });
  }

  function degrade(reason) {
    setStatus('降级：Bridge 不可用', 'error');
    setComposerEnabled(false);
    els.bridgeCheck.disabled = true;
    addSystem('降级提示：' + reason);
    addSystem('当前只展示界面骨架；聊天与 Bridge 自检不可用。请通过 Android 壳（WebViewAssetLoader + OpenPABridge）打开本页。');
  }

  /* ---------------------------------------------------------------- */
  /* 聊天                                                              */
  /* ---------------------------------------------------------------- */

  function onSend() {
    if (state.sending || !state.kernel) return;
    var text = els.input.value.trim();
    if (!text) return;

    state.sending = true;
    setComposerEnabled(false);
    els.input.value = '';
    autoGrowInput();

    appendRow('user', text, '你');
    showTyping();

    state.kernel
      .run(text)
      .then(function (reply) {
        hideTyping();
        appendRow('assistant', typeof reply === 'string' ? reply : String(reply), PERSONA.displayName);
      })
      .catch(function (error) {
        hideTyping();
        addSystem('本轮失败：' + describeError(error));
      })
      .then(function () {
        state.sending = false;
        setComposerEnabled(true);
        els.input.focus();
        scrollToBottom();
      });
  }

  function showTyping() {
    hideTyping();
    var row = createRow('assistant');
    row.bubble.classList.add('bubble-typing');
    row.body.textContent = '…';
    state.typingRow = row.li;
    els.messageList.appendChild(row.li);
    scrollToBottom();
  }

  function hideTyping() {
    if (state.typingRow && state.typingRow.parentNode) {
      state.typingRow.parentNode.removeChild(state.typingRow);
    }
    state.typingRow = null;
  }

  /* ---------------------------------------------------------------- */
  /* Bridge 自检（Bridge 往返的可见证据）                               */
  /* ---------------------------------------------------------------- */

  function onBridgeSelfCheck() {
    if (state.checkingBridge || !state.bridge) return;
    state.checkingBridge = true;
    els.bridgeCheck.disabled = true;
    addSystem('Bridge 自检：调用 device.listCapabilities …');

    state.bridge
      .call('device.listCapabilities')
      .then(function (descriptors) {
        addSystemJson('Bridge 自检 · device.listCapabilities 返回', safeJson(descriptors));
      })
      .catch(function (error) {
        addSystem('Bridge 自检失败：' + describeError(error));
      })
      .then(function () {
        state.checkingBridge = false;
        els.bridgeCheck.disabled = false;
        scrollToBottom();
      });
  }

  /* ---------------------------------------------------------------- */
  /* 事件流（默认关日志；notice / error 始终渲染为系统提示行）           */
  /* ---------------------------------------------------------------- */

  function onKernelEvent(event) {
    if (!event || typeof event.type !== 'string') return;

    if (event.type === 'notice') {
      var notice = event.payload || {};
      addSystem('notice（' + String(notice.kind || 'unknown') + '）：' + String(notice.message || ''));
    } else if (event.type === 'error') {
      var failure = event.payload || {};
      addSystem(
        'error（' + String(failure.code || 'unknown') + '）：' + String(failure.message || '') +
          (failure.retryable ? '（可重试）' : ''),
      );
    }

    state.eventLog.push(event);
    if (state.eventLog.length > EVENT_LOG_LIMIT) state.eventLog.shift();
    if (state.eventLogEnabled) renderEventLog();
  }

  function renderEventLog() {
    els.eventList.textContent = '';
    for (var i = 0; i < state.eventLog.length; i++) {
      var event = state.eventLog[i];
      var item = document.createElement('li');
      var time = document.createElement('span');
      time.className = 'event-time';
      time.textContent = formatTime(event.ts);
      var type = document.createElement('span');
      type.className = 'event-type';
      type.textContent = event.type;
      var payload = document.createElement('code');
      payload.className = 'event-payload';
      payload.textContent = safeJson(event.payload);
      item.appendChild(time);
      item.appendChild(type);
      item.appendChild(payload);
      els.eventList.appendChild(item);
    }
    els.eventList.scrollTop = els.eventList.scrollHeight;
  }

  /* ---------------------------------------------------------------- */
  /* DOM 渲染                                                          */
  /* ---------------------------------------------------------------- */

  function createRow(role) {
    var li = document.createElement('li');
    li.className = 'message message-' + role;

    var bubble = document.createElement('div');
    bubble.className = 'bubble';

    var body = document.createElement('div');
    body.className = 'body';

    bubble.appendChild(body);
    li.appendChild(bubble);
    return { li: li, bubble: bubble, body: body };
  }

  function appendRow(role, text, who) {
    var row = createRow(role);
    if (who) {
      var label = document.createElement('div');
      label.className = 'who';
      label.textContent = who;
      row.bubble.insertBefore(label, row.body);
    }
    row.body.textContent = text;
    els.messageList.appendChild(row.li);
    scrollToBottom();
    return row;
  }

  function addSystem(text) {
    var row = createRow('system');
    row.body.textContent = text;
    els.messageList.appendChild(row.li);
    scrollToBottom();
    return row;
  }

  function addSystemJson(title, jsonText) {
    var row = createRow('system');
    var heading = document.createElement('div');
    heading.className = 'system-title';
    heading.textContent = title;
    var pre = document.createElement('pre');
    pre.className = 'json';
    pre.textContent = jsonText;
    row.body.appendChild(heading);
    row.body.appendChild(pre);
    els.messageList.appendChild(row.li);
    scrollToBottom();
    return row;
  }

  function scrollToBottom() {
    els.chat.scrollTop = els.chat.scrollHeight;
  }

  /* ---------------------------------------------------------------- */
  /* 辅助                                                              */
  /* ---------------------------------------------------------------- */

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.className = 'badge badge-' + kind;
  }

  function setComposerEnabled(enabled) {
    els.input.disabled = !enabled;
    els.send.disabled = !enabled;
  }

  function autoGrowInput() {
    els.input.style.height = 'auto';
    els.input.style.height = Math.min(els.input.scrollHeight, 132) + 'px';
  }

  function describeError(error) {
    if (!error) return '未知错误';
    if (typeof error === 'string') return error;
    var code = error.code ? '[' + String(error.code) + '] ' : '';
    var message = error.message ? String(error.message) : String(error);
    return code + message;
  }

  function safeJson(value) {
    try {
      return JSON.stringify(value, null, 2);
    } catch (error) {
      return String(value);
    }
  }

  function formatTime(ts) {
    if (typeof ts !== 'number') return '--:--:--';
    try {
      return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false });
    } catch (error) {
      return String(ts);
    }
  }
})();
