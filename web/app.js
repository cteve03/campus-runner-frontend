(function () {
  'use strict';

  var D = window.ErrandDomain;
  var appMain = document.getElementById('app-main');
  var bottomArea = document.getElementById('bottom-area');
  var toastEl = document.getElementById('toast');
  var overlayRoot = document.getElementById('overlay-root');

  if (!D) {
    appMain.innerHTML = '<div class="error-state"><div class="error-emoji">😥</div><h2>领域模块加载失败</h2><p>请确认 /shared/domain.js 可以访问。</p></div>';
    return;
  }

  var TOKEN_KEY = 'cf_runner_token_v1';
  var LOGGED_OUT_KEY = 'cf_runner_logged_out_v1';
  var DRAFT_KEY = 'cf_runner_publish_draft_v1';

  var TABS = [
    { id: 'home', label: '首页', icon: 'home.png', activeIcon: 'home-active.png', hash: '#/home' },
    { id: 'orders', label: '订单', icon: 'orders.png', activeIcon: 'orders-active.png', hash: '#/orders?scope=published&status=all' },
    { id: 'profile', label: '我的', icon: 'profile.png', activeIcon: 'profile-active.png', hash: '#/profile' }
  ];

  var STATUS_FILTERS = [
    { key: 'all', label: '全部' },
    { key: 'PENDING', label: '待接单' },
    { key: 'ONGOING', label: '进行中' },
    { key: 'COMPLETED', label: '已完成' },
    { key: 'CANCELLED', label: '已取消' }
  ];

  var SCORE_WORDS = { 5: '非常满意', 4: '满意', 3: '一般', 2: '不太满意', 1: '很不满意' };

  var ICON = {
    back: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    arrow: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    refresh: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.7"/><path d="M20 4v7h-7"/></svg>',
    plus: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    pin: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/></svg>',
    lock: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>'
  };

  function emptySummary() {
    return {
      publishedCount: 0,
      acceptedCount: 0,
      completedCount: 0,
      publishedPendingCount: 0,
      publishedOngoingCount: 0,
      acceptedOngoingCount: 0,
      pendingHallCount: 0,
      unreadCount: 0
    };
  }

  var storage = {
    get: function (key) {
      try { return localStorage.getItem(key); } catch (error) { return null; }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, value); } catch (error) { /* 隐私模式或存储不可用时只保留内存状态 */ }
    },
    remove: function (key) {
      try { localStorage.removeItem(key); } catch (error) { /* 同上 */ }
    }
  };

  function defaultDraft() {
    return { type: 'PARCEL', pickup: '', destination: '', reward: '', note: '', contact: '', images: [] };
  }

  function loadDraft() {
    var draft = defaultDraft();
    try {
      var raw = storage.get(DRAFT_KEY);
      if (!raw) return draft;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return draft;
      draft.type = D.ALLOWED_TYPES.indexOf(parsed.type) !== -1 ? parsed.type : 'PARCEL';
      draft.pickup = typeof parsed.pickup === 'string' ? parsed.pickup.slice(0, 80) : '';
      draft.destination = typeof parsed.destination === 'string' ? parsed.destination.slice(0, 80) : '';
      draft.reward = typeof parsed.reward === 'string' ? parsed.reward.slice(0, 12) : (parsed.reward == null ? '' : String(parsed.reward));
      draft.note = typeof parsed.note === 'string' ? parsed.note.slice(0, 240) : '';
      draft.contact = typeof parsed.contact === 'string' ? parsed.contact.slice(0, 60) : '';
      draft.images = Array.isArray(parsed.images)
        ? parsed.images.filter(function (item) { return typeof item === 'string' && item; }).slice(0, D.MAX_IMAGES)
        : [];
    } catch (error) {
      return draft;
    }
    return draft;
  }

  function saveDraft() {
    storage.set(DRAFT_KEY, JSON.stringify(state.publish.draft));
  }

  function makePublishState() {
    return { draft: loadDraft(), errors: {}, banner: '', submitting: false, uploading: 0 };
  }

  var state = {
    token: storage.get(TOKEN_KEY) || '',
    loggedOut: storage.get(LOGGED_OUT_KEY) === '1',
    user: null,
    summary: emptySummary(),
    publish: makePublishState()
  };

  var ui = {
    orders: null,
    hall: null,
    detail: null,
    messages: null
  };

  var currentRoute = { name: 'home', id: '', params: new URLSearchParams() };
  var currentRouteKey = '';
  var routeSeq = 0;
  var actionLock = false;
  var activeModalClose = null;
  var toastTimer = null;
  var loginPromise = null;

  /* ==================== 工具函数 ==================== */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function makeApiError(code, message, status) {
    var error = new Error(message);
    error.code = code;
    error.status = status || 0;
    return error;
  }

  function parseRoute() {
    var raw = location.hash.replace(/^#\/?/, '');
    var pieces = raw.split('?');
    var segments = pieces[0].split('/').filter(Boolean);
    return {
      name: segments[0] || 'home',
      id: segments[1] || '',
      params: new URLSearchParams(pieces[1] || '')
    };
  }

  function navigate(hash) {
    if (location.hash === hash) {
      handleRoute();
    } else {
      location.hash = hash;
    }
  }

  function orderHash(id, from) {
    var safeFrom = ['home', 'hall', 'orders', 'messages'].indexOf(from) !== -1 ? from : '';
    return '#/order/' + encodeURIComponent(id) + (safeFrom ? '?from=' + safeFrom : '');
  }

  function detailFallback(route) {
    var from = route.params.get('from');
    if (from === 'home') return '#/home';
    if (from === 'hall') return '#/hall';
    if (from === 'messages') return '#/messages';
    return '#/orders?scope=published&status=all';
  }

  function roleLabel(role) {
    return D.roleMeta(role).label;
  }

  function context() {
    return { userId: state.user ? state.user.id : '', role: state.user ? state.user.role : 'USER' };
  }

  function decorateOrders(items) {
    var ctx = context();
    return (items || []).map(function (item) { return D.decorateOrder(item, ctx); });
  }

  function paint(html, preserveScroll) {
    var top = preserveScroll ? appMain.scrollTop : 0;
    appMain.innerHTML = html;
    appMain.scrollTop = top;
  }

  function setBottom(html) {
    bottomArea.innerHTML = html || '';
  }

  function loadingHtml(message) {
    return '<div class="loading-state"><span class="spinner"></span><p>' + esc(message || '加载中…') + '</p></div>';
  }

  function toast(message, type) {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.className = 'toast show ' + (type || 'info');
    toastTimer = setTimeout(function () {
      toastEl.className = 'toast';
    }, 2600);
  }

  function pageTitle(name) {
    return ({
      home: '首页',
      publish: '发布需求',
      hall: '接单大厅',
      orders: '我的订单',
      order: '需求详情',
      profile: '我的',
      messages: '消息通知'
    }[name] || '橙风跑腿') + ' · 橙风跑腿';
  }

  function isTabPage(name) {
    return name === 'home' || name === 'orders' || name === 'profile';
  }

  function pageHeader(title, subtitle, fallback, rightHtml) {
    return '<header class="page-header">' +
      '<button type="button" class="icon-btn" data-action="back" data-fallback="' + esc(fallback) + '" aria-label="返回">' + ICON.back + '</button>' +
      '<div class="page-header-main"><h1>' + esc(title) + '</h1>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : '') + '</div>' +
      (rightHtml || '') +
      '</header>';
  }

  function tabHeader(title, subtitle, rightHtml) {
    return '<header class="page-header tab-page-header">' +
      '<div class="page-header-main"><h1>' + esc(title) + '</h1>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : '') + '</div>' +
      (rightHtml || '') +
      '</header>';
  }

  function renderTabbar(active) {
    return '<nav class="tabbar" aria-label="底部导航">' +
      TABS.map(function (tab) {
        var isActive = active === tab.id;
        return '<button type="button" class="tab-item ' + (isActive ? 'active' : '') + '" data-tab="' + tab.id + '" data-testid="tab-' + tab.id + '" aria-label="' + esc(tab.label) + '">' +
          '<img src="./assets/icons/' + (isActive ? tab.activeIcon : tab.icon) + '" alt="" />' +
          '<span>' + esc(tab.label) + '</span>' +
          '</button>';
      }).join('') +
      '</nav>';
  }

  function emptyState(opts) {
    return '<div class="empty-state" data-testid="empty-state">' +
      '<div class="empty-illustration"><span class="empty-blob"></span><span class="empty-emoji">' + esc(opts.emoji || '🛵') + '</span></div>' +
      '<h2 class="empty-title">' + esc(opts.title) + '</h2>' +
      '<p class="empty-desc">' + esc(opts.desc || '') + '</p>' +
      (opts.ctaLabel ? '<button type="button" class="btn primary" data-go="' + esc(opts.ctaHash || '#/home') + '" data-testid="empty-cta">' + esc(opts.ctaLabel) + '</button>' : '') +
      '</div>';
  }

  function miniEmpty(emoji, title, desc) {
    return '<div class="mini-empty"><span>' + esc(emoji) + '</span><div><b>' + esc(title) + '</b><p>' + esc(desc) + '</p></div></div>';
  }

  function statusPill(order) {
    return '<span class="status-pill status-' + esc(order.statusTone) + '">' + esc(order.statusLabel) + '</span>';
  }

  function orderActionButton(action, orderId) {
    return '<button type="button" class="btn ' + esc(action.variant || 'primary') + ' small" data-order-action="' + esc(action.key) + '" data-order-id="' + esc(orderId) + '" data-testid="order-action-' + esc(action.key) + '">' + esc(action.label) + '</button>';
  }

  function renderOrderCard(order, opts) {
    opts = opts || {};
    var actions = opts.showActions === false ? [] : (order.actions || []);
    var from = opts.from || '';
    return '<article class="order-card" data-open-order="' + esc(order.id) + '" data-from="' + esc(from) + '" data-testid="' + esc(opts.testid || 'order-card') + '">' +
      '<div class="order-card-head">' +
        '<div class="order-icon tone-' + esc(order.typeTone) + '">' + esc(order.typeEmoji) + '</div>' +
        '<div class="order-head-main">' +
          '<h3 class="order-title">' + esc(order.title) + '</h3>' +
          '<div class="order-meta">' + esc(order.publisherName) + ' · ' + esc(order.createdText) + ' 发布' + (order.runnerName ? ' · ' + esc(order.runnerName) + ' 已接单' : '') + '</div>' +
        '</div>' +
        statusPill(order) +
      '</div>' +
      '<div class="route-mini">' +
        '<div class="route-line"><span class="dot start"></span><span>' + esc(order.pickup) + '</span></div>' +
        '<div class="route-line"><span class="dot end"></span><span>' + esc(order.destination) + '</span></div>' +
      '</div>' +
      '<div class="order-card-foot">' +
        '<div class="reward"><span class="reward-symbol">¥</span><b>' + esc(order.rewardText) + '</b><small>酬劳</small></div>' +
        '<div class="card-actions">' +
          (actions.length
            ? actions.map(function (action) { return orderActionButton(action, order.id); }).join('')
            : '<span class="view-hint">查看详情 <span>›</span></span>') +
        '</div>' +
      '</div>' +
      '</article>';
  }

  function fieldError(text) {
    return text ? '<div class="field-error">' + esc(text) + '</div>' : '';
  }

  function stars(score) {
    var value = Math.max(0, Math.min(5, Number(score) || 0));
    return '<span class="stars" aria-label="' + value + ' 星">' + '★'.repeat(value) + '<span class="stars-empty">' + '☆'.repeat(5 - value) + '</span></span>';
  }

  /* ==================== 请求与会话 ==================== */

  function applyMe(payload) {
    if (!payload) return;
    if (payload.user) state.user = payload.user;
    if (payload.summary) state.summary = payload.summary;
  }

  function finishLogin(payload) {
    state.token = payload.token;
    state.loggedOut = false;
    storage.set(TOKEN_KEY, payload.token);
    storage.remove(LOGGED_OUT_KEY);
    applyMe(payload);
  }

  async function api(path, options) {
    options = options || {};
    var headers = {};
    if (options.auth !== false && state.token) {
      headers.Authorization = 'Bearer ' + state.token;
    }
    var init = { method: options.method || 'GET', headers: headers };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }

    var response;
    try {
      response = await fetch('/api' + path, init);
    } catch (error) {
      throw makeApiError('NETWORK_ERROR', '连接不上本地服务，请确认 Mock API 已启动', 0);
    }

    var payload = null;
    try { payload = await response.json(); } catch (error) { payload = null; }

    if (!response.ok) {
      if (response.status === 401) {
        state.token = '';
        storage.remove(TOKEN_KEY);
        if (options.auth !== false && !options.noRelogin && !state.loggedOut) {
          await login();
          return api(path, Object.assign({}, options, { noRelogin: true }));
        }
      }
      throw makeApiError(
        payload && payload.code ? payload.code : 'HTTP_' + response.status,
        payload && payload.message ? payload.message : '请求失败（' + response.status + '）',
        response.status
      );
    }
    return payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload;
  }

  async function login() {
    if (loginPromise) return loginPromise;
    loginPromise = (async function () {
      var data = await api('/auth/login', {
        method: 'POST',
        body: { code: 'demo:chen' },
        auth: false,
        noRelogin: true
      });
      finishLogin(data);
      return data.user;
    })();
    try {
      return await loginPromise;
    } finally {
      loginPromise = null;
    }
  }

  async function ensureSession() {
    if (!state.token) {
      if (state.loggedOut) throw makeApiError('LOGIN_REQUIRED', '请先登录演示账号', 401);
      await login();
      return;
    }
    if (!state.user) {
      var me = await api('/auth/me');
      applyMe(me);
    }
  }

  async function logout() {
    state.token = '';
    state.user = null;
    state.loggedOut = true;
    state.summary = emptySummary();
    storage.remove(TOKEN_KEY);
    storage.set(LOGGED_OUT_KEY, '1');
  }

  async function uploadImage(file, retried) {
    var form = new FormData();
    form.append('file', file, file.name || 'image.png');
    var headers = {};
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    var response;
    try {
      response = await fetch('/api/uploads', { method: 'POST', headers: headers, body: form });
    } catch (error) {
      throw makeApiError('NETWORK_ERROR', '图片上传失败：网络不可用', 0);
    }
    var payload = null;
    try { payload = await response.json(); } catch (error) { payload = null; }
    if (!response.ok) {
      if (response.status === 401 && !retried && !state.loggedOut) {
        state.token = '';
        storage.remove(TOKEN_KEY);
        await login();
        return uploadImage(file, true);
      }
      throw makeApiError(
        payload && payload.code ? payload.code : 'UPLOAD_FAILED',
        payload && payload.message ? payload.message : '图片上传失败',
        response.status
      );
    }
    return payload.data;
  }

  /* ==================== 页面：首页 ==================== */

  function renderHome(user, summary, orders) {
    var active = orders.filter(function (order) {
      return order.status === 'PENDING' || order.status === 'ONGOING';
    });
    var typeCards = D.ALLOWED_TYPES.map(function (type) {
      var meta = D.typeMeta(type);
      return '<button type="button" class="type-card" data-go="#/publish?type=' + esc(type) + '" data-testid="home-type-' + esc(type) + '">' +
        '<span class="type-icon tone-' + esc(meta.tone) + '">' + esc(meta.emoji) + '</span>' +
        '<span class="type-copy"><b>' + esc(meta.label) + '</b><small>' + esc(meta.desc) + '</small></span>' +
        '<span class="type-arrow">' + ICON.arrow + '</span>' +
        '</button>';
    }).join('');

    return '<div class="page home-page">' +
      '<div class="home-top">' +
        '<div class="topbar">' +
          '<div class="brand-lockup"><div class="brand-eyebrow">CAMPUS ERRAND · 福师院</div><div class="brand-title">橙风<em>跑腿</em></div></div>' +
          '<button type="button" class="role-pill" data-go="#/profile" data-testid="home-role-pill">' +
            '<span class="role-pill-icon">' + (user.role === 'RUNNER' ? '🏃' : '🎓') + '</span>' +
            '<span>' + esc(roleLabel(user.role)) + '</span>' +
            '<small>切换</small>' +
          '</button>' +
        '</div>' +
        '<section class="hero-card">' +
          '<div class="hero-glow glow-a"></div><div class="hero-glow glow-b"></div>' +
          '<div class="hero-loc">' + ICON.pin + '<span>东区宿舍 3 号楼</span><small>校内 · 约 1.6km</small></div>' +
          '<h1>校园最后一公里<br /><span>交给我。</span></h1>' +
          '<p class="hero-sub">快递代取 · 餐饮代买 · 材料代送</p>' +
          '<div class="hero-actions">' +
            '<button type="button" class="hero-cta" data-go="#/publish" data-testid="home-publish-btn">发布需求 <span>＋</span></button>' +
            '<span class="hero-note">平均 6 分钟被接单</span>' +
          '</div>' +
          '<div class="hero-art" aria-hidden="true"><span class="art-box">📦</span><span class="art-drink">🧋</span><span class="art-paper">📄</span></div>' +
        '</section>' +
      '</div>' +
      '<section class="type-section">' +
        '<div class="section-head"><div><h2>想找人帮什么？</h2><p>选一个类型，30 秒发布需求</p></div></div>' +
        '<div class="type-grid">' + typeCards + '</div>' +
      '</section>' +
      '<section class="section home-active-section">' +
        '<div class="section-head"><div><h2>进行中的订单</h2><p>发布后在这里看进度</p></div><button type="button" class="text-link" data-go="#/orders?scope=published&status=all">全部订单 ›</button></div>' +
        (active.length
          ? '<div class="order-list home-order-list">' + active.slice(0, 2).map(function (order) {
            return renderOrderCard(order, { showActions: false, from: 'home', testid: 'home-order-card' });
          }).join('') + '</div>'
          : '<div class="home-mini-empty">' + miniEmpty('🛵', '暂时没有进行中的订单', '发一个需求，让顺路的同学帮你') + '</div>') +
      '</section>' +
      '<button type="button" class="hall-card" data-go="#/hall" data-testid="home-hall-btn">' +
        '<span class="hall-icon">🏃</span>' +
        '<span class="hall-copy"><b>接单大厅</b><small>' + esc(summary.pendingHallCount) + ' 单待接 · 顺路赚杯奶茶钱</small></span>' +
        '<span class="hall-cta">去接单 ' + ICON.arrow + '</span>' +
      '</button>' +
      '<div class="shortcut-row">' +
        '<button type="button" class="shortcut-card" data-go="#/orders?scope=published&status=all" data-testid="home-myorders-btn">' +
          '<span class="shortcut-icon">📋</span><span><b>我的发布</b><small>' + esc(summary.publishedCount) + ' 单</small></span>' +
        '</button>' +
        '<button type="button" class="shortcut-card" data-go="#/messages" data-testid="home-messages-btn">' +
          '<span class="shortcut-icon">🔔</span><span><b>消息通知</b><small>' + esc(summary.unreadCount ? summary.unreadCount + ' 条未读' : '暂无未读') + '</small></span>' +
          (summary.unreadCount ? '<i class="unread-dot"></i>' : '') +
        '</button>' +
      '</div>' +
      '<div class="home-footer">橙风跑腿 · 让校园里的每一步都顺路</div>' +
      '</div>';
  }

  /* ==================== 页面：接单大厅 ==================== */

  function renderHall(user, summary, orders) {
    var isRunner = user.role === 'RUNNER';
    return '<div class="page hall-page">' +
      pageHeader('接单大厅', '顺路接一单，赚点零花钱', '#/home',
        '<button type="button" class="icon-btn" data-action="refresh" data-testid="hall-refresh" aria-label="刷新">' + ICON.refresh + '</button>') +
      '<div class="hall-intro">' +
        '<span class="hall-intro-icon">🏃</span>' +
        '<div><b>' + (isRunner ? '跑腿员模式已开启' : '先切换成跑腿员，再接单') + '</b><p>' + esc(summary.pendingHallCount) + ' 单待接 · 接单后请按时完成</p></div>' +
      '</div>' +
      (isRunner
        ? '<div class="role-note runner"><span class="role-note-icon">✅</span><span>当前身份：跑腿员。接单后可查看对方联系方式。</span></div>'
        : '<div class="role-note"><span class="role-note-icon">🎓</span><span>当前为普通用户，暂不能接单。</span><button type="button" class="btn primary small" data-action="switch-role-runner" data-testid="hall-switch-runner">切换为跑腿员</button></div>') +
      '<div class="list-toolbar"><span>最新需求</span><span class="muted">共 ' + esc(summary.pendingHallCount) + ' 单</span></div>' +
      (orders.length
        ? '<div class="order-list">' + orders.map(function (order) {
          return renderOrderCard(order, { showActions: true, from: 'hall', testid: 'hall-order-card' });
        }).join('') + '</div>'
        : emptyState({ emoji: '🏃', title: '大厅暂时没有新需求', desc: '等一会儿再来看看，或者自己发布一个需求。', ctaLabel: '刷新看看', ctaHash: '#/hall' })) +
      '</div>';
  }

  /* ==================== 页面：订单列表 ==================== */

  function emptyOrdersCopy(scope, status) {
    if (status !== 'all') {
      return { emoji: '🔎', title: '这个状态下没有订单', desc: '换一个状态筛选，或者看看全部订单。' };
    }
    if (scope === 'accepted') {
      return { emoji: '🏃', title: '还没有接单记录', desc: '切换为跑腿员，去接单大厅看看顺路的需求吧。' };
    }
    return { emoji: '📭', title: '还没有发布过需求', desc: '快递、奶茶、材料……发个需求让顺路的同学帮忙。' };
  }

  function renderOrders(view, user) {
    var filters = STATUS_FILTERS.map(function (item) {
      return '<button type="button" class="status-tab ' + (view.status === item.key ? 'active' : '') + '" data-action="orders-status" data-status="' + esc(item.key) + '" data-testid="orders-status-' + esc(item.key) + '">' + esc(item.label) + '</button>';
    }).join('');

    var empty = emptyOrdersCopy(view.scope, view.status);
    var ctaLabel = view.status !== 'all' ? '查看全部状态' : (view.scope === 'accepted' ? '去接单大厅' : '发布一个需求');
    var ctaHash = view.status !== 'all'
      ? '#/orders?scope=' + view.scope + '&status=all'
      : (view.scope === 'accepted' ? '#/hall' : '#/publish');

    return '<div class="page orders-page">' +
      tabHeader('我的订单', view.scope === 'published' ? '看看你发布的需求进度' : '看看你接下的跑腿任务',
        '<button type="button" class="icon-btn" data-action="refresh" data-testid="orders-refresh" aria-label="刷新">' + ICON.refresh + '</button>') +
      '<div class="segmented" data-testid="orders-scope">' +
        '<button type="button" class="' + (view.scope === 'published' ? 'active' : '') + '" data-action="orders-scope" data-scope="published" data-testid="orders-scope-published">我发布的</button>' +
        '<button type="button" class="' + (view.scope === 'accepted' ? 'active' : '') + '" data-action="orders-scope" data-scope="accepted" data-testid="orders-scope-accepted">我接的单</button>' +
      '</div>' +
      '<div class="status-tabs" role="tablist" aria-label="订单状态筛选">' + filters + '</div>' +
      (view.items.length
        ? '<div class="order-list">' + view.items.map(function (order) {
          return renderOrderCard(order, { showActions: true, from: 'orders', testid: 'orders-order-card' });
        }).join('') + '</div>'
        : emptyState({ emoji: empty.emoji, title: empty.title, desc: empty.desc, ctaLabel: ctaLabel, ctaHash: ctaHash })) +
      (view.items.length
        ? (view.hasMore
          ? '<div class="load-more-wrap"><button type="button" class="btn ghost small" data-action="load-more-orders" data-testid="orders-load-more" ' + (view.loadingMore ? 'disabled' : '') + '>' + (view.loadingMore ? '加载中…' : '加载更多') + '</button></div>'
          : '<div class="list-end">已经到底啦 · 共 ' + esc(view.total) + ' 单</div>')
        : '') +
      '</div>';
  }

  /* ==================== 页面：需求详情 ==================== */

  function renderDetail(order, user, route) {
    var statusIcon = { PENDING: '⏳', ONGOING: '🏃', COMPLETED: '✅', CANCELLED: '🚫' }[order.status] || '📋';
    var timeline = order.timeline.map(function (step) {
      return '<li class="timeline-item ' + (step.done ? 'done' : 'waiting') + (step.tone === 'cancelled' ? ' cancelled' : '') + '">' +
        '<span class="timeline-dot">' + (step.done ? '✓' : '') + '</span>' +
        '<div class="timeline-copy"><b>' + esc(step.label) + '</b><p>' + esc(step.desc) + '</p>' +
        (step.time ? '<small>' + esc(step.time) + '</small>' : '<small>等待中</small>') + '</div>' +
        '</li>';
    }).join('');

    var reviews = order.reviews.length
      ? order.reviews.map(function (review) {
        return '<div class="review-item">' +
          '<div class="review-head"><div><b>' + esc(review.nickname) + '</b><span class="review-role">发布者</span></div>' + stars(review.score) + '</div>' +
          (review.comment ? '<p class="review-comment">' + esc(review.comment) + '</p>' : '') +
          '<small>' + esc(D.formatDateTime(review.createdAt)) + '</small>' +
          '</div>';
      }).join('')
      : '<div class="review-empty">订单完成后，发布者可以在这里评价跑腿员。</div>';

    var roleGate = '';
    if (user.role === 'USER' && order.status === 'PENDING' && !order.isPublisher) {
      roleGate = '<div class="role-gate"><div><b>想接这个单？</b><p>切换到跑腿员身份后，就可以接单并查看联系方式。</p></div><button type="button" class="btn primary small" data-action="switch-role-runner" data-testid="detail-switch-runner">切换为跑腿员</button></div>';
    } else if (user.role === 'RUNNER' && order.isPublisher && order.status === 'PENDING') {
      roleGate = '<div class="detail-note">这是你自己发布的需求，不能接自己的单。</div>';
    }

    return '<div class="page detail-page">' +
      pageHeader('需求详情', '看看进展到哪一步', detailFallback(route)) +
      '<div class="detail-status-strip status-' + esc(order.statusTone) + '" data-testid="detail-status">' +
        '<span class="status-orb">' + statusIcon + '</span>' +
        '<div><b>' + esc(order.statusLabel) + '</b><small>' + esc(order.statusHint) + (order.runnerName ? ' · 跑腿员 ' + esc(order.runnerName) : '') + '</small></div>' +
      '</div>' +
      '<div class="detail-hero">' +
        '<div class="detail-hero-head">' +
          '<div class="detail-icon tone-' + esc(order.typeTone) + '">' + esc(order.typeEmoji) + '</div>' +
          '<div class="detail-title-wrap"><h1>' + esc(order.title) + '</h1><p>订单号 ' + esc(order.orderNo) + ' · ' + esc(order.createdText) + ' 发布</p></div>' +
        '</div>' +
        '<div class="detail-reward"><span>跑腿酬劳</span><strong>' + esc(order.moneyText) + '</strong></div>' +
      '</div>' +
      '<div class="detail-body">' +
        '<section class="section-card route-card">' +
          '<h3>取送路线</h3>' +
          '<div class="route-big">' +
            '<div class="route-item"><span class="route-node start">取</span><div><small>取件 / 集合</small><b>' + esc(order.pickup) + '</b></div></div>' +
            '<div class="route-vertical"></div>' +
            '<div class="route-item"><span class="route-node end">送</span><div><small>送达 / 完成</small><b>' + esc(order.destination) + '</b></div></div>' +
          '</div>' +
        '</section>' +
        (order.images.length
          ? '<section class="section-card"><h3>补充图片</h3><div class="image-grid">' +
            order.images.map(function (image) { return '<div class="image-item"><img src="' + esc(image) + '" alt="需求补充图片" loading="lazy" /></div>'; }).join('') +
            '</div></section>'
          : '') +
        (order.note
          ? '<section class="section-card"><h3>需求备注</h3><p class="note-text">' + esc(order.note) + '</p></section>'
          : '') +
        '<section class="section-card people-card">' +
          '<h3>联系与参与</h3>' +
          '<div class="person-row"><span class="mini-avatar">' + esc(order.publisherAvatar) + '</span><div><b>' + esc(order.publisherName) + '</b><small>发布者' + (order.publisherCollege ? ' · ' + esc(order.publisherCollege) : '') + '</small></div></div>' +
          (order.runnerName
            ? '<div class="person-row"><span class="mini-avatar runner-avatar">' + esc(order.runnerAvatar) + '</span><div><b>' + esc(order.runnerName) + '</b><small>接单跑腿员</small></div></div>'
            : '') +
          '<div class="contact-box ' + (order.contactHidden ? 'locked' : '') + '">' +
            (order.contactHidden
              ? '<span class="contact-icon">' + ICON.lock + '</span><span>接单后可查看发布者联系方式</span>'
              : '<span class="contact-label">联系方式</span><b>' + esc(order.contact) + '</b>') +
          '</div>' +
        '</section>' +
        roleGate +
        '<section class="section-card"><h3>订单进度</h3><ol class="timeline">' + timeline + '</ol></section>' +
        '<section class="section-card"><h3>订单评价</h3>' + reviews + '</section>' +
      '</div>' +
      '</div>';
  }

  /* ==================== 页面：发布需求 ==================== */

  function renderPublishPage() {
    var user = state.user || {};
    var draft = state.publish.draft;
    var errors = state.publish.errors || {};
    var uploading = state.publish.uploading > 0;
    var busy = uploading || state.publish.submitting;

    var typeOptions = D.ALLOWED_TYPES.map(function (type) {
      var meta = D.typeMeta(type);
      return '<button type="button" class="type-option ' + (draft.type === type ? 'active' : '') + '" data-action="choose-type" data-type="' + esc(type) + '" data-testid="type-option-' + esc(type) + '">' +
        '<span class="type-option-icon tone-' + esc(meta.tone) + '">' + esc(meta.emoji) + '</span>' +
        '<span>' + esc(meta.short) + '</span>' +
        '</button>';
    }).join('');

    var quickRewards = ['3', '5', '8', '10'].map(function (value) {
      return '<button type="button" class="quick-chip ' + (String(draft.reward) === value ? 'active' : '') + '" data-action="set-reward" data-value="' + value + '" data-testid="reward-chip-' + value + '">¥' + value + '</button>';
    }).join('');

    var uploadTiles = draft.images.map(function (image, index) {
      return '<div class="upload-item">' +
        '<img src="' + esc(image) + '" alt="已上传的补充图片 ' + (index + 1) + '" />' +
        '<button type="button" class="upload-remove" data-action="remove-image" data-index="' + index + '" aria-label="移除第 ' + (index + 1) + ' 张图片">×</button>' +
        '</div>';
    }).join('');

    if (uploading) {
      uploadTiles += '<div class="upload-item upload-loading" data-testid="publish-uploading"><span class="spinner"></span><small>上传中…</small></div>';
    } else if (draft.images.length < D.MAX_IMAGES) {
      uploadTiles += '<label class="upload-add" for="image-input" data-testid="publish-add-image"><span>＋</span><small>添加图片</small></label>';
    }

    return '<div class="page publish-page">' +
      pageHeader('发布需求', '30 秒说清楚，让顺路的同学帮你跑一趟', '#/home') +
      '<div class="publish-tip"><span class="publish-tip-icon">💡</span><span>' + esc(user.nickname || '同学') + '，写清楚地点和酬劳，会更快被接单。</span></div>' +
      (state.publish.banner
        ? '<div class="banner banner-danger" data-testid="publish-error"><span>⚠️ ' + esc(state.publish.banner) + '</span><button type="button" class="btn ghost small" data-action="submit-publish">再试一次</button></div>'
        : '') +
      '<div class="form-card">' +
        '<div class="field ' + (errors.type ? 'has-error' : '') + '" id="field-type">' +
          '<div class="field-label">需求类型 <em>*</em></div>' +
          '<div class="type-picker">' + typeOptions + '</div>' +
          fieldError(errors.type) +
        '</div>' +
        '<div class="field ' + (errors.pickup ? 'has-error' : '') + '" id="field-pickup">' +
          '<div class="field-label">取件地点 <em>*</em></div>' +
          '<div class="input-wrap"><span class="input-prefix">取</span><input class="text-input" type="text" maxlength="40" placeholder="例如：东区菜鸟驿站" data-draft-field="pickup" data-testid="input-pickup" value="' + esc(draft.pickup) + '" autocomplete="off" /></div>' +
          fieldError(errors.pickup) +
        '</div>' +
        '<div class="swap-line"><span></span><button type="button" class="swap-btn" data-action="swap-route">⇅ 交换地点</button><span></span></div>' +
        '<div class="field ' + (errors.destination ? 'has-error' : '') + '" id="field-destination">' +
          '<div class="field-label">送达地点 <em>*</em></div>' +
          '<div class="input-wrap"><span class="input-prefix prefix-end">送</span><input class="text-input" type="text" maxlength="40" placeholder="例如：3 号宿舍楼 502" data-draft-field="destination" data-testid="input-destination" value="' + esc(draft.destination) + '" autocomplete="off" /></div>' +
          fieldError(errors.destination) +
        '</div>' +
      '</div>' +
      '<div class="form-card">' +
        '<div class="field ' + (errors.reward ? 'has-error' : '') + '" id="field-reward">' +
          '<div class="field-label">跑腿酬劳 <em>*</em></div>' +
          '<div class="reward-input-row"><div class="input-wrap reward-wrap"><span class="reward-prefix">¥</span><input class="text-input" type="text" inputmode="decimal" maxlength="6" placeholder="0.00" data-draft-field="reward" data-testid="input-reward" value="' + esc(draft.reward) + '" autocomplete="off" /></div><span class="reward-hint">建议 5~10 元，更容易被接单</span></div>' +
          '<div class="quick-rewards">' + quickRewards + '</div>' +
          fieldError(errors.reward) +
        '</div>' +
        '<div class="field ' + (errors.note ? 'has-error' : '') + '" id="field-note">' +
          '<div class="field-label">备注 <span class="field-optional">选填</span></div>' +
          '<textarea class="text-area" maxlength="120" placeholder="取件码、口味、时间要求……说清楚能少跑冤枉路" data-draft-field="note" data-testid="input-note">' + esc(draft.note) + '</textarea>' +
          '<div class="char-count"><span data-counter-for="note">' + draft.note.length + '</span>/120</div>' +
          fieldError(errors.note) +
        '</div>' +
        '<div class="field ' + (errors.images ? 'has-error' : '') + '" id="field-images">' +
          '<div class="field-label">补充图片 <span class="field-optional">选填 · 最多 3 张</span></div>' +
          '<div class="upload-grid" data-testid="publish-image-grid">' + uploadTiles + '</div>' +
          '<input id="image-input" data-testid="image-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden />' +
          '<div class="field-hint">支持 JPG、PNG、GIF、WEBP，单张不超过 5MB</div>' +
          fieldError(errors.images) +
        '</div>' +
        '<div class="field ' + (errors.contact ? 'has-error' : '') + '" id="field-contact">' +
          '<div class="field-label">联系方式 <em>*</em></div>' +
          '<div class="input-wrap"><span class="input-prefix">☎</span><input class="text-input" type="text" maxlength="30" placeholder="手机号或微信号，方便跑腿员联系你" data-draft-field="contact" data-testid="input-contact" value="' + esc(draft.contact) + '" autocomplete="off" /></div>' +
          fieldError(errors.contact) +
        '</div>' +
        '<div class="privacy-note">' + ICON.lock + '<span>联系方式只在订单被接单后向接单跑腿员展示。</span></div>' +
      '</div>' +
      '<div class="draft-note"><span class="draft-dot"></span>草稿会自动保存在本机，网络中断也不会丢。</div>' +
      '</div>';
  }

  function renderPublishFooter() {
    var draft = state.publish.draft;
    var busy = state.publish.uploading > 0 || state.publish.submitting;
    return '<div class="publish-footer">' +
      '<div class="publish-footer-info"><span>跑腿酬劳</span><strong id="publish-footer-reward">' + esc(draft.reward ? D.formatMoney(Number(draft.reward) || 0) : '¥—') + '</strong></div>' +
      '<button type="button" class="btn primary publish-submit" data-action="submit-publish" data-testid="publish-submit" ' + (busy ? 'disabled' : '') + '>' +
        (state.publish.submitting ? '发布中…' : (state.publish.uploading ? '图片上传中…' : '发布需求')) +
      '</button>' +
      '</div>';
  }

  /* ==================== 页面：个人中心 ==================== */

  function renderProfile(user, summary) {
    var isRunner = user.role === 'RUNNER';
    return '<div class="page profile-page">' +
      '<header class="profile-hero">' +
        '<div class="profile-glow"></div>' +
        '<div class="profile-topline"><span class="profile-brand">橙风跑腿</span><button type="button" class="profile-logout" data-action="logout" data-testid="logout-btn">退出登录</button></div>' +
        '<div class="profile-person">' +
          '<span class="profile-avatar">' + esc(user.avatarEmoji || '🙂') + '</span>' +
          '<div class="profile-identity"><h1>' + esc(user.nickname) + '</h1><p>' + esc(user.studentNo || '未填写学号') + (user.college ? ' · ' + esc(user.college) : '') + '</p></div>' +
        '</div>' +
        '<div class="profile-role-line"><span class="profile-role-badge">' + (isRunner ? '🏃 跑腿员' : '🎓 普通用户') + '</span><span>' + (isRunner ? '接单赚酬劳，帮助同学' : '发布需求，让顺路的同学帮忙') + '</span></div>' +
      '</header>' +
      '<div class="profile-body">' +
        '<section class="section-card role-switch-card">' +
          '<div class="role-switch-head"><div><b>当前身份</b><p>' + (isRunner ? '可以进入接单大厅接单、标记完成。' : '可以发布需求、管理订单和评价。') + '</p></div></div>' +
          '<div class="segmented compact">' +
            '<button type="button" class="' + (!isRunner ? 'active' : '') + '" data-action="switch-role" data-role="USER" data-testid="profile-role-user">🎓 普通用户</button>' +
            '<button type="button" class="' + (isRunner ? 'active' : '') + '" data-action="switch-role" data-role="RUNNER" data-testid="profile-role-runner">🏃 跑腿员</button>' +
          '</div>' +
        '</section>' +
        '<section class="stats-card">' +
          '<div class="stat"><strong>' + esc(summary.publishedCount) + '</strong><span>发布</span></div>' +
          '<div class="stat"><strong>' + esc(summary.acceptedCount) + '</strong><span>接单</span></div>' +
          '<div class="stat"><strong>' + esc(summary.completedCount) + '</strong><span>完成</span></div>' +
          '<div class="stat"><strong class="' + (summary.unreadCount ? 'accent' : '') + '">' + esc(summary.unreadCount) + '</strong><span>未读</span></div>' +
        '</section>' +
        '<div class="menu-panel">' +
          menuRow('📋', '我发布的订单', summary.publishedCount + ' 单', '#/orders?scope=published&status=all', 'profile-menu-published') +
          menuRow('🏃', '我接的单', summary.acceptedCount + ' 单', '#/orders?scope=accepted&status=all', 'profile-menu-accepted') +
          menuRow('🛵', '接单大厅', summary.pendingHallCount + ' 单待接', '#/hall', 'profile-menu-hall') +
          menuRow('🔔', '消息通知', summary.unreadCount ? summary.unreadCount + ' 条未读' : '全部已读', '#/messages', 'profile-menu-messages', summary.unreadCount) +
          '<button type="button" class="menu-row" data-action="about" data-testid="profile-menu-about"><span class="menu-icon">ℹ️</span><span class="menu-text"><b>关于橙风跑腿</b><small>实验四 · 校园跑腿前端</small></span><span class="menu-chevron">›</span></button>' +
        '</div>' +
        '<div class="profile-foot"><b>橙风跑腿 v1.0.1</b><span>原生微信小程序 + H5 调试版 · 本地 Mock API</span></div>' +
      '</div>' +
      '</div>';
  }

  function menuRow(icon, title, sub, hash, testid, badge) {
    return '<button type="button" class="menu-row" data-go="' + esc(hash) + '" data-testid="' + esc(testid) + '">' +
      '<span class="menu-icon">' + esc(icon) + '</span>' +
      '<span class="menu-text"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span>' +
      (badge ? '<span class="menu-badge">' + esc(badge) + '</span>' : '') +
      '<span class="menu-chevron">›</span>' +
      '</button>';
  }

  /* ==================== 页面：消息通知 ==================== */

  function renderMessages(items) {
    var icons = { ORDER_ACCEPTED: '🏃', ORDER_COMPLETED: '✅', ORDER_REVIEWED: '💬' };
    return '<div class="page messages-page">' +
      pageHeader('消息通知', '订单状态有变化时，会在这里提醒你', '#/profile') +
      (items.length
        ? '<div class="messages-summary"><span class="messages-summary-dot"></span>已全部标为已读</div>' +
          '<div class="message-list" data-testid="message-list">' +
          items.map(function (item) {
            return '<button type="button" class="message-item" data-open-order="' + esc(item.orderId) + '" data-from="messages" data-testid="message-item">' +
              '<span class="message-icon">' + (icons[item.type] || '🔔') + '</span>' +
              '<span class="message-body"><span class="message-text">' + esc(item.text) + '</span><small>' + esc(D.formatDateTime(item.createdAt)) + (item.orderTitle ? ' · ' + esc(item.orderTitle) : '') + '</small></span>' +
              '<span class="message-chevron">›</span>' +
              '</button>';
          }).join('') +
          '</div>'
        : emptyState({ emoji: '🔔', title: '暂时没有消息', desc: '发布或接单后，订单动态会出现在这里。', ctaLabel: '去首页看看', ctaHash: '#/home' })) +
      '</div>';
  }

  /* ==================== 登录与错误态 ==================== */

  function renderLoginGate() {
    return '<div class="page login-page">' +
      '<div class="login-art"><span class="login-bike">🛵</span><span class="login-box">📦</span><span class="login-drink">🧋</span></div>' +
      '<div class="login-copy"><div class="brand-eyebrow">CAMPUS ERRAND · 福师院</div><h1>登录橙风跑腿</h1><p>使用演示账号登录，体验发布、接单、评价的完整流程。</p></div>' +
      '<button type="button" class="btn primary block" data-action="login" data-testid="login-btn">微信一键登录（演示账号）</button>' +
      '<p class="login-note">本项目的登录接口由本地 Mock API 提供，仅用于实验演示。</p>' +
      '</div>';
  }

  function renderErrorPage(error) {
    var network = error && error.code === 'NETWORK_ERROR';
    var notFound = error && (error.status === 404 || error.code === 'ORDER_NOT_FOUND');
    return '<div class="page error-page">' +
      '<div class="error-state">' +
        '<div class="error-emoji">' + (network ? '🔌' : (notFound ? '🔎' : '😥')) + '</div>' +
        '<h2>' + (network ? '连接不上本地服务' : (notFound ? '没有找到这个页面' : '页面加载失败')) + '</h2>' +
        '<p>' + esc(error && error.message ? error.message : '请稍后再试') + '</p>' +
        (network ? '<div class="error-hint"><code>npm start</code><span>启动本地 Mock API 后重试</span></div>' : '') +
        '<div class="error-actions">' +
          '<button type="button" class="btn primary" data-action="refresh" data-testid="error-retry">重新加载</button>' +
          '<button type="button" class="btn ghost" data-go="#/home">回到首页</button>' +
        '</div>' +
      '</div>' +
      '</div>';
  }

  /* ==================== 路由加载 ==================== */

  function showRouteError(route, error) {
    var needsLogin = error && (error.code === 'LOGIN_REQUIRED' || error.code === 'UNAUTHORIZED' || error.status === 401);
    if (needsLogin) {
      paint(renderLoginGate(), false);
    } else {
      paint(renderErrorPage(error), false);
    }
    setBottom(isTabPage(route.name) ? renderTabbar(route.name) : '');
  }

  async function openHome(seq) {
    var results = await Promise.all([
      api('/auth/me'),
      api('/orders?scope=published&pageSize=10')
    ]);
    if (seq !== routeSeq) return;
    applyMe(results[0]);
    var orders = decorateOrders(results[1].items);
    paint(renderHome(state.user, state.summary, orders), false);
    setBottom(renderTabbar('home'));
  }

  async function openPublish(route, seq, isNew) {
    if (isNew) {
      var type = (route.params.get('type') || '').toUpperCase();
      if (type && D.ALLOWED_TYPES.indexOf(type) !== -1 && state.publish.draft.type !== type) {
        state.publish.draft.type = type;
        saveDraft();
      }
    }
    var me = await api('/auth/me');
    if (seq !== routeSeq) return;
    applyMe(me);
    paint(renderPublishPage(), false);
    setBottom(renderPublishFooter());
  }

  async function openHall(seq) {
    var results = await Promise.all([
      api('/auth/me'),
      api('/orders?scope=hall&pageSize=50')
    ]);
    if (seq !== routeSeq) return;
    applyMe(results[0]);
    var orders = decorateOrders(results[1].items);
    paint(renderHall(state.user, state.summary, orders), false);
    setBottom('');
  }

  async function openOrders(route, seq) {
    var scope = route.params.get('scope') === 'accepted' ? 'accepted' : 'published';
    var requestedStatus = (route.params.get('status') || 'all').toUpperCase();
    var status = STATUS_FILTERS.some(function (item) { return item.key === requestedStatus; }) ? requestedStatus : 'all';
    var query = new URLSearchParams();
    query.set('scope', scope);
    query.set('page', '1');
    query.set('pageSize', '5');
    if (status !== 'all') query.set('status', status);

    var results = await Promise.all([
      api('/auth/me'),
      api('/orders?' + query.toString())
    ]);
    if (seq !== routeSeq) return;
    applyMe(results[0]);
    ui.orders = {
      scope: scope,
      status: status,
      items: decorateOrders(results[1].items),
      total: results[1].total,
      page: results[1].page,
      hasMore: results[1].hasMore,
      loadingMore: false
    };
    paint(renderOrders(ui.orders, state.user), false);
    setBottom(renderTabbar('orders'));
  }

  async function openDetail(route, seq) {
    var orderId = decodeURIComponent(route.id);
    var results = await Promise.all([
      api('/auth/me'),
      api('/orders/' + encodeURIComponent(orderId))
    ]);
    if (seq !== routeSeq) return;
    applyMe(results[0]);
    var order = D.decorateOrder(results[1], context());
    ui.detail = order;
    paint(renderDetail(order, state.user, route), false);
    setBottom(order.actions.length
      ? '<div class="action-bar"><div class="action-bar-inner">' + order.actions.map(function (action) { return orderActionButton(action, order.id); }).join('') + '</div></div>'
      : '');
  }

  async function openProfile(seq) {
    var me = await api('/auth/me');
    if (seq !== routeSeq) return;
    applyMe(me);
    paint(renderProfile(state.user, state.summary), false);
    setBottom(renderTabbar('profile'));
  }

  async function openMessages(seq) {
    var results = await Promise.all([
      api('/auth/me'),
      api('/notifications?pageSize=50')
    ]);
    if (seq !== routeSeq) return;
    applyMe(results[0]);
    var items = results[1].items;
    if (items.some(function (item) { return !item.read; })) {
      try {
        await api('/notifications/read', { method: 'POST' });
        items = items.map(function (item) { return Object.assign({}, item, { read: true }); });
        if (state.summary) state.summary.unreadCount = 0;
      } catch (error) {
        // 标记已读失败不阻塞消息列表展示
      }
    }
    if (seq !== routeSeq) return;
    paint(renderMessages(items), false);
    setBottom('');
  }

  async function handleRoute() {
    var route = parseRoute();
    var key = location.hash || '#/home';
    var isNew = key !== currentRouteKey;
    currentRoute = route;
    currentRouteKey = key;
    var seq = ++routeSeq;

    document.title = pageTitle(route.name);
    appMain.scrollTop = 0;
    paint(loadingHtml(route.name === 'home' ? '正在看看校园里有什么…' : '加载中…'), false);
    setBottom(isTabPage(route.name) ? renderTabbar(route.name) : '');

    try {
      await ensureSession();
      if (seq !== routeSeq) return;
      if (route.name === 'home') {
        await openHome(seq);
      } else if (route.name === 'publish') {
        await openPublish(route, seq, isNew);
      } else if (route.name === 'hall') {
        await openHall(seq);
      } else if (route.name === 'orders') {
        await openOrders(route, seq);
      } else if (route.name === 'order') {
        await openDetail(route, seq);
      } else if (route.name === 'profile') {
        await openProfile(seq);
      } else if (route.name === 'messages') {
        await openMessages(seq);
      } else {
        throw makeApiError('PAGE_NOT_FOUND', '页面不存在', 404);
      }
    } catch (error) {
      if (seq !== routeSeq) return;
      showRouteError(route, error);
    }
  }

  function refreshRoute() {
    handleRoute();
  }

  /* ==================== 确认弹窗与评价 ==================== */

  function confirmDialog(options) {
    return new Promise(function (resolve) {
      var confirmClass = options.variant === 'danger' ? 'btn danger' : 'btn primary';
      overlayRoot.innerHTML = '<div class="modal-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-label="' + esc(options.title) + '">' +
          '<div class="modal-kicker">' + esc(options.kicker || '请确认') + '</div>' +
          '<h2 class="modal-title">' + esc(options.title) + '</h2>' +
          '<p class="modal-text">' + esc(options.message) + '</p>' +
          '<div class="modal-actions">' +
            (options.hideCancel ? '' : '<button type="button" class="btn ghost" data-modal-cancel>取消</button>') +
            '<button type="button" class="' + confirmClass + '" data-modal-confirm data-testid="modal-confirm">' + esc(options.confirmLabel || '确认') + '</button>' +
          '</div>' +
        '</div>' +
        '</div>';

      function finish(value) {
        overlayRoot.innerHTML = '';
        activeModalClose = null;
        document.removeEventListener('keydown', onKey);
        resolve(value);
      }
      function onKey(event) {
        if (event.key === 'Escape') finish(false);
      }

      var confirmBtn = overlayRoot.querySelector('[data-modal-confirm]');
      var cancelBtn = overlayRoot.querySelector('[data-modal-cancel]');
      var backdrop = overlayRoot.querySelector('.modal-backdrop');
      if (confirmBtn) confirmBtn.addEventListener('click', function () { finish(true); });
      if (cancelBtn) cancelBtn.addEventListener('click', function () { finish(false); });
      if (backdrop) backdrop.addEventListener('mousedown', function (event) {
        if (event.target === event.currentTarget) finish(false);
      });
      document.addEventListener('keydown', onKey);
      activeModalClose = function () { finish(false); };
      if (confirmBtn) confirmBtn.focus();
    });
  }

  function openReviewModal(orderId) {
    var score = 5;
    overlayRoot.innerHTML = '<div class="modal-backdrop">' +
      '<div class="modal-card review-card" role="dialog" aria-modal="true" aria-label="发布者评价跑腿员">' +
        '<div class="modal-kicker">发布者评价</div>' +
        '<h2 class="modal-title">给这次跑腿服务打个分</h2>' +
        '<p class="modal-text">你的评价会帮助其他同学了解跑腿员的接单与送达服务。</p>' +
        '<div class="review-stars" id="review-stars">' +
          [1, 2, 3, 4, 5].map(function (value) {
            return '<button type="button" class="review-star" data-review-star="' + value + '" aria-label="' + value + ' 星">★</button>';
          }).join('') +
        '</div>' +
        '<div class="review-score-label" id="review-score-label">5 星 · 非常满意</div>' +
        '<textarea class="review-textarea" id="review-comment" maxlength="200" placeholder="评价接单/送达速度和沟通体验（选填）" data-testid="review-comment"></textarea>' +
        '<div class="modal-error" id="review-error" hidden></div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn ghost" data-review-cancel>取消</button>' +
          '<button type="button" class="btn primary" data-review-submit data-testid="review-submit">提交评价</button>' +
        '</div>' +
      '</div>' +
      '</div>';

    var starButtons = Array.prototype.slice.call(overlayRoot.querySelectorAll('[data-review-star]'));
    var scoreLabel = overlayRoot.querySelector('#review-score-label');
    var errorBox = overlayRoot.querySelector('#review-error');
    var submitBtn = overlayRoot.querySelector('[data-review-submit]');
    var cancelBtn = overlayRoot.querySelector('[data-review-cancel]');
    var textarea = overlayRoot.querySelector('#review-comment');
    var backdrop = overlayRoot.querySelector('.modal-backdrop');

    function paintStars() {
      starButtons.forEach(function (button) {
        var value = Number(button.dataset.reviewStar);
        button.classList.toggle('active', value <= score);
      });
      scoreLabel.textContent = score + ' 星 · ' + SCORE_WORDS[score];
    }

    function close() {
      overlayRoot.innerHTML = '';
      activeModalClose = null;
      document.removeEventListener('keydown', onKey);
      refreshRoute();
    }

    function cancel() {
      overlayRoot.innerHTML = '';
      activeModalClose = null;
      document.removeEventListener('keydown', onKey);
    }

    function onKey(event) {
      if (event.key === 'Escape') cancel();
    }

    function showError(message) {
      errorBox.hidden = false;
      errorBox.textContent = message;
    }

    starButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        score = Number(button.dataset.reviewStar);
        paintStars();
      });
    });
    cancelBtn.addEventListener('click', cancel);
    backdrop.addEventListener('mousedown', function (event) {
      if (event.target === event.currentTarget) cancel();
    });
    document.addEventListener('keydown', onKey);
    activeModalClose = cancel;
    paintStars();

    submitBtn.addEventListener('click', async function () {
      if (submitBtn.disabled) return;
      submitBtn.disabled = true;
      submitBtn.textContent = '提交中…';
      errorBox.hidden = true;
      try {
        await api('/orders/' + encodeURIComponent(orderId) + '/review', {
          method: 'POST',
          body: { score: score, comment: (textarea.value || '').slice(0, 200) }
        });
        cancel();
        toast('评价已提交，谢谢你的反馈', 'success');
        refreshRoute();
      } catch (error) {
        submitBtn.disabled = false;
        submitBtn.textContent = '提交评价';
        showError(error.message || '提交失败，请稍后再试');
      }
    });
  }

  /* ==================== 交互动作 ==================== */

  async function submitPublish() {
    if (state.publish.submitting) return;
    if (state.publish.uploading > 0) {
      toast('图片正在上传，请稍候', 'info');
      return;
    }
    var checked = D.validateDraft(state.publish.draft);
    if (!checked.valid) {
      state.publish.errors = checked.errors;
      var first = Object.keys(checked.errors).map(function (key) { return checked.errors[key]; })[0];
      if (currentRoute.name === 'publish') {
        paint(renderPublishPage(), true);
        setBottom(renderPublishFooter());
      }
      toast(first || '请检查表单内容', 'error');
      return;
    }

    state.publish.submitting = true;
    state.publish.banner = '';
    state.publish.errors = {};
    if (currentRoute.name === 'publish') {
      paint(renderPublishPage(), true);
      setBottom(renderPublishFooter());
    }

    try {
      var created = await api('/orders', { method: 'POST', body: checked.value });
      storage.remove(DRAFT_KEY);
      state.publish = makePublishState();
      toast('发布成功，正在等待跑腿员接单', 'success');
      navigate('#/order/' + encodeURIComponent(created.id) + '?from=orders');
    } catch (error) {
      state.publish.submitting = false;
      state.publish.banner = error.message || '发布失败，请稍后再试';
      if (currentRoute.name === 'publish') {
        paint(renderPublishPage(), true);
        setBottom(renderPublishFooter());
      }
      toast(state.publish.banner, 'error');
    }
  }

  async function switchRole(role) {
    if (['USER', 'RUNNER'].indexOf(role) === -1) return;
    if (state.user && state.user.role === role) return;
    var data = await api('/auth/role', { method: 'PATCH', body: { role: role } });
    applyMe(data);
    toast('已切换为' + roleLabel(role), 'success');
    refreshRoute();
  }

  async function performLogin() {
    state.loggedOut = false;
    storage.remove(LOGGED_OUT_KEY);
    try {
      await login();
      toast('登录成功', 'success');
      refreshRoute();
    } catch (error) {
      toast(error.message || '登录失败', 'error');
      state.loggedOut = true;
      storage.set(LOGGED_OUT_KEY, '1');
    }
  }

  async function performLogout() {
    await logout();
    overlayRoot.innerHTML = '';
    toast('已退出登录', 'info');
    refreshRoute();
  }

  async function loadMoreOrders() {
    if (!ui.orders || !ui.orders.hasMore || ui.orders.loadingMore) return;
    if (currentRoute.name !== 'orders') return;
    var seq = routeSeq;
    var view = ui.orders;
    view.loadingMore = true;
    paint(renderOrders(view, state.user), true);
    setBottom(renderTabbar('orders'));

    var query = new URLSearchParams();
    query.set('scope', view.scope);
    query.set('page', String(view.page + 1));
    query.set('pageSize', '5');
    if (view.status !== 'all') query.set('status', view.status);

    try {
      var data = await api('/orders?' + query.toString());
      if (seq !== routeSeq) return;
      var existing = {};
      view.items.forEach(function (item) { existing[item.id] = true; });
      var incoming = decorateOrders(data.items).filter(function (item) { return !existing[item.id]; });
      view.items = view.items.concat(incoming);
      view.page = data.page;
      view.hasMore = data.hasMore;
      view.total = data.total;
      view.loadingMore = false;
      paint(renderOrders(view, state.user), true);
      setBottom(renderTabbar('orders'));
    } catch (error) {
      if (seq !== routeSeq) return;
      view.loadingMore = false;
      paint(renderOrders(view, state.user), true);
      toast(error.message || '加载更多失败', 'error');
    }
  }

  async function handleImageFiles(fileList) {
    if (state.publish.uploading > 0) {
      toast('图片正在上传，请稍候', 'info');
      return;
    }
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var remaining = D.MAX_IMAGES - state.publish.draft.images.length;
    if (remaining <= 0) {
      toast('最多上传 3 张图片', 'error');
      return;
    }
    if (files.length > remaining) {
      toast('最多还能上传 ' + remaining + ' 张图片', 'info');
      files = files.slice(0, remaining);
    }

    var allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    var valid = files.filter(function (file) {
      if (allowed.indexOf(file.type) === -1) {
        toast('“' + file.name + '”不是支持的图片格式', 'error');
        return false;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast('“' + file.name + '”超过 5MB', 'error');
        return false;
      }
      return true;
    });
    if (!valid.length) return;

    var seq = routeSeq;
    state.publish.uploading = valid.length;
    delete state.publish.errors.images;
    if (currentRoute.name === 'publish') {
      paint(renderPublishPage(), true);
      setBottom(renderPublishFooter());
    }

    for (var index = 0; index < valid.length; index += 1) {
      try {
        var uploaded = await uploadImage(valid[index]);
        state.publish.draft.images.push(uploaded.url);
        saveDraft();
      } catch (error) {
        toast(error.message || '图片上传失败', 'error');
      }
      state.publish.uploading -= 1;
      if (seq === routeSeq && currentRoute.name === 'publish') {
        paint(renderPublishPage(), true);
        setBottom(renderPublishFooter());
      }
    }
    state.publish.uploading = 0;
    if (seq === routeSeq && currentRoute.name === 'publish') {
      paint(renderPublishPage(), true);
      setBottom(renderPublishFooter());
    }
  }

  async function handleOrderAction(button) {
    if (actionLock) return;
    var key = button.dataset.orderAction;
    var orderId = button.dataset.orderId;
    if (!key || !orderId) return;

    if (key === 'review') {
      openReviewModal(orderId);
      return;
    }

    var titles = {
      accept: '确认接单？',
      complete: '确认已经送达？',
      cancel: '确认取消订单？'
    };
    var messages = {
      accept: '接单后请尽快完成，并注意保护双方的联系方式。',
      complete: '标记完成后，发布者可以对你进行评价。',
      cancel: '取消后订单将关闭，且无法恢复。'
    };
    var confirmLabels = { accept: '立即接单', complete: '标记完成', cancel: '确认取消' };
    var successMessages = { accept: '接单成功，请尽快送达', complete: '已标记完成', cancel: '订单已取消' };
    if (!titles[key]) return;

    var confirmed = await confirmDialog({
      kicker: '订单操作',
      title: titles[key],
      message: messages[key],
      confirmLabel: confirmLabels[key],
      variant: key === 'cancel' ? 'danger' : 'primary'
    });
    if (!confirmed) return;

    actionLock = true;
    var oldText = button.textContent;
    button.disabled = true;
    button.textContent = key === 'accept' ? '接单中…' : (key === 'cancel' ? '取消中…' : '处理中…');
    var shouldRefresh = false;
    try {
      await api('/orders/' + encodeURIComponent(orderId) + '/' + key, { method: 'POST' });
      toast(successMessages[key], 'success');
      shouldRefresh = true;
    } catch (error) {
      toast(error.message || '操作失败', 'error');
      shouldRefresh = !!(error && (error.status === 403 || error.status === 404 || error.status === 409));
    } finally {
      actionLock = false;
      button.disabled = false;
      button.textContent = oldText;
    }
    if (shouldRefresh) refreshRoute();
  }

  function showAbout() {
    confirmDialog({
      kicker: '关于',
      title: '橙风跑腿 v1.0.1',
      message: '实验四 · 校园跑腿小程序（前端）。原生微信小程序 + 本地 H5 调试版，订单状态契约与接口封装可直接用于实验五联调。',
      confirmLabel: '知道了',
      hideCancel: true
    });
  }

  async function handleAction(element) {
    var action = element.dataset.action;
    if (action === 'back') {
      navigate(element.dataset.fallback || '#/home');
    } else if (action === 'refresh' || action === 'retry') {
      refreshRoute();
    } else if (action === 'login') {
      await performLogin();
    } else if (action === 'logout') {
      await performLogout();
    } else if (action === 'switch-role') {
      await switchRole(element.dataset.role || 'USER');
    } else if (action === 'switch-role-runner') {
      await switchRole('RUNNER');
    } else if (action === 'submit-publish') {
      await submitPublish();
    } else if (action === 'choose-type') {
      state.publish.draft.type = element.dataset.type;
      saveDraft();
      if (currentRoute.name === 'publish') {
        paint(renderPublishPage(), true);
        setBottom(renderPublishFooter());
      }
    } else if (action === 'swap-route') {
      var draft = state.publish.draft;
      var temp = draft.pickup;
      draft.pickup = draft.destination;
      draft.destination = temp;
      saveDraft();
      if (currentRoute.name === 'publish') {
        paint(renderPublishPage(), true);
        setBottom(renderPublishFooter());
      }
    } else if (action === 'set-reward') {
      state.publish.draft.reward = element.dataset.value;
      saveDraft();
      if (currentRoute.name === 'publish') {
        paint(renderPublishPage(), true);
        setBottom(renderPublishFooter());
      }
    } else if (action === 'remove-image') {
      var index = Number(element.dataset.index);
      if (!Number.isInteger(index) || index < 0) return;
      state.publish.draft.images.splice(index, 1);
      saveDraft();
      if (currentRoute.name === 'publish') {
        paint(renderPublishPage(), true);
        setBottom(renderPublishFooter());
      }
    } else if (action === 'orders-scope') {
      navigate('#/orders?scope=' + element.dataset.scope + '&status=all');
    } else if (action === 'orders-status') {
      var scope = currentRoute.params.get('scope') === 'accepted' ? 'accepted' : 'published';
      navigate('#/orders?scope=' + scope + '&status=' + element.dataset.status);
    } else if (action === 'load-more-orders') {
      await loadMoreOrders();
    } else if (action === 'about') {
      showAbout();
    }
  }

  function handleUnexpected(error) {
    console.error(error);
    toast((error && error.message) || '操作失败，请稍后再试', 'error');
  }

  /* ==================== 事件绑定与启动 ==================== */

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!(target instanceof Element)) return;

    var actionEl = target.closest('[data-action]');
    if (actionEl) {
      if (actionEl.disabled) return;
      event.preventDefault();
      Promise.resolve(handleAction(actionEl)).catch(handleUnexpected);
      return;
    }

    var orderActionEl = target.closest('[data-order-action]');
    if (orderActionEl) {
      if (orderActionEl.disabled) return;
      event.preventDefault();
      Promise.resolve(handleOrderAction(orderActionEl)).catch(handleUnexpected);
      return;
    }

    var tabEl = target.closest('[data-tab]');
    if (tabEl) {
      var tab = TABS.find(function (item) { return item.id === tabEl.dataset.tab; });
      if (tab) navigate(tab.hash);
      return;
    }

    var goEl = target.closest('[data-go]');
    if (goEl) {
      navigate(goEl.dataset.go);
      return;
    }

    var openEl = target.closest('[data-open-order]');
    if (openEl) {
      navigate(orderHash(openEl.dataset.openOrder, openEl.dataset.from));
    }
  });

  document.addEventListener('input', function (event) {
    var field = event.target;
    if (!field || !field.dataset || !field.dataset.draftField) return;
    var name = field.dataset.draftField;
    var value = field.value;
    state.publish.draft[name] = value;
    saveDraft();

    var counter = document.querySelector('[data-counter-for="' + name + '"]');
    if (counter) counter.textContent = String(value.length);

    if (name === 'reward') {
      var rewardEl = document.getElementById('publish-footer-reward');
      if (rewardEl) {
        var numeric = Number(value);
        rewardEl.textContent = value.trim() && isFinite(numeric) ? D.formatMoney(numeric) : '¥—';
      }
    }

    if (state.publish.errors && state.publish.errors[name]) {
      delete state.publish.errors[name];
      var wrapper = document.getElementById('field-' + name);
      if (wrapper) {
        wrapper.classList.remove('has-error');
        var errorEl = wrapper.querySelector('.field-error');
        if (errorEl) errorEl.remove();
      }
    }
  });

  document.addEventListener('change', function (event) {
    if (event.target && event.target.id === 'image-input') {
      var input = event.target;
      var files = Array.prototype.slice.call(input.files || []);
      input.value = '';
      handleImageFiles(files).catch(handleUnexpected);
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && activeModalClose) {
      activeModalClose();
    }
  });

  appMain.addEventListener('scroll', function () {
    if (currentRoute.name !== 'orders' || !ui.orders || !ui.orders.hasMore || ui.orders.loadingMore) return;
    if (appMain.scrollTop + appMain.clientHeight >= appMain.scrollHeight - 160) {
      loadMoreOrders().catch(handleUnexpected);
    }
  });

  window.addEventListener('hashchange', function () {
    handleRoute();
  });

  window.__CF__ = {
    getState: function () {
      return { user: state.user, summary: state.summary, route: parseRoute(), ui: ui };
    },
    navigate: navigate,
    refresh: handleRoute
  };

  if (!location.hash) {
    history.replaceState(null, '', '#/home');
  }
  handleRoute();
})();
