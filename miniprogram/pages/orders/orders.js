const domain = require('../../utils/domain');
const auth = require('../../services/auth');
const orders = require('../../services/orders');

const STATUS_FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'PENDING', label: '待接单' },
  { key: 'ONGOING', label: '进行中' },
  { key: 'COMPLETED', label: '已完成' },
  { key: 'CANCELLED', label: '已取消' }
];

function emptyConfig(scope, status) {
  if (status !== 'all') {
    return {
      emoji: '🔎',
      title: '这个状态下没有订单',
      desc: '换一个状态筛选，或者看看全部订单。',
      actionText: '查看全部状态',
      actionType: 'resetStatus'
    };
  }
  if (scope === 'accepted') {
    return {
      emoji: '🏃',
      title: '还没有接单记录',
      desc: '切换为跑腿员，去接单大厅看看顺路的需求吧。',
      actionText: '去接单大厅',
      actionType: 'goHall'
    };
  }
  return {
    emoji: '📭',
    title: '还没有发布过需求',
    desc: '快递、奶茶、材料……发个需求让顺路的同学帮忙。',
    actionText: '发布一个需求',
    actionType: 'goPublish'
  };
}

Page({
  data: {
    loading: true,
    loaded: false,
    error: '',
    user: null,
    scope: 'published',
    status: 'all',
    statusFilters: STATUS_FILTERS,
    items: [],
    total: 0,
    page: 1,
    hasMore: false,
    loadingMore: false,
    empty: emptyConfig('published', 'all')
  },

  onLoad: function () {
    this._listVersion = 0;
    this._acting = false;
  },

  onShow: function () {
    const app = getApp();
    if (app.globalData.ordersScopeIntent) {
      const intent = app.globalData.ordersScopeIntent;
      app.globalData.ordersScopeIntent = '';
      this.setData({
        scope: intent === 'accepted' ? 'accepted' : 'published',
        status: 'all'
      });
    }
    this.loadFirstPage({ showLoading: !this.data.loaded });
  },

  onPullDownRefresh: function () {
    this.loadFirstPage({ fromPull: true });
  },

  onReachBottom: function () {
    if (this.data.loading || this.data.loadingMore || !this.data.hasMore) return;
    this.loadMore();
  },

  loadFirstPage: function (options) {
    const opts = options || {};
    const page = this;
    const version = ++page._listVersion;
    page._acting = false;

    if (opts.showLoading) {
      page.setData({ loading: true, error: '' });
    }

    const params = {
      scope: page.data.scope,
      page: 1,
      pageSize: 5
    };
    if (page.data.status !== 'all') params.status = page.data.status;

    getApp().ensureReady()
      .then(function () { return auth.fetchMe(); })
      .then(function (me) {
        const ctx = { userId: me.user.id, role: me.user.role };
        return orders.list(params).then(function (result) {
          if (version !== page._listVersion) return;
          page.setData({
            loading: false,
            loaded: true,
            error: '',
            user: me.user,
            scope: page.data.scope,
            status: page.data.status,
            items: result.items.map(function (item) {
              return domain.decorateOrder(item, ctx);
            }),
            total: result.total,
            page: result.page,
            hasMore: result.hasMore,
            loadingMore: false,
            empty: emptyConfig(page.data.scope, page.data.status)
          });
        });
      })
      .catch(function (error) {
        if (version !== page._listVersion) return;
        page.setData({
          loading: false,
          loaded: true,
          error: (error && error.message) || '订单加载失败，请稍后再试'
        });
      })
      .then(function () {
        if (opts.fromPull) wx.stopPullDownRefresh();
      });
  },

  loadMore: function () {
    const page = this;
    if (!page.data.hasMore || page.data.loadingMore) return;
    const version = page._listVersion;
    page.setData({ loadingMore: true });

    const params = {
      scope: page.data.scope,
      page: page.data.page + 1,
      pageSize: 5
    };
    if (page.data.status !== 'all') params.status = page.data.status;

    orders.list(params)
      .then(function (result) {
        if (version !== page._listVersion) return;
        const ctx = {
          userId: page.data.user ? page.data.user.id : '',
          role: page.data.user ? page.data.user.role : 'USER'
        };
        const existing = {};
        page.data.items.forEach(function (item) { existing[item.id] = true; });
        const incoming = result.items
          .filter(function (item) { return !existing[item.id]; })
          .map(function (item) { return domain.decorateOrder(item, ctx); });
        page.setData({
          items: page.data.items.concat(incoming),
          total: result.total,
          page: result.page,
          hasMore: result.hasMore,
          loadingMore: false
        });
      })
      .catch(function (error) {
        if (version !== page._listVersion) return;
        page.setData({ loadingMore: false });
        wx.showToast({ title: (error && error.message) || '加载更多失败', icon: 'none' });
      });
  },

  onRetry: function () {
    this.setData({ error: '', loading: true });
    this.loadFirstPage({ showLoading: true });
  },

  onRefreshTap: function () {
    this.loadFirstPage({ showLoading: true });
  },

  onScopeTap: function (event) {
    const scope = event.currentTarget.dataset.scope;
    if (!scope || scope === this.data.scope) return;
    this.setData({ scope: scope, status: 'all' });
    this.loadFirstPage({ showLoading: true });
  },

  onStatusTap: function (event) {
    const status = event.currentTarget.dataset.status;
    if (!status || status === this.data.status) return;
    this.setData({ status: status });
    this.loadFirstPage({ showLoading: true });
  },

  onEmptyAction: function () {
    const type = this.data.empty && this.data.empty.actionType;
    if (type === 'resetStatus') {
      this.setData({ status: 'all' });
      this.loadFirstPage({ showLoading: true });
    } else if (type === 'goHall') {
      wx.navigateTo({ url: '/pages/hall/hall' });
    } else if (type === 'goPublish') {
      wx.navigateTo({ url: '/pages/publish/publish' });
    }
  },

  onOrderOpen: function (event) {
    const id = event.detail && event.detail.id;
    if (!id) return;
    wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(id) + '&from=orders' });
  },

  onCardAction: function (event) {
    const detail = event.detail || {};
    if (!detail.id || !detail.key) return;
    if (detail.key === 'review') {
      wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(detail.id) + '&from=orders' });
      return;
    }
    this.confirmAction(detail.key, detail.id);
  },

  confirmAction: function (key, orderId) {
    const page = this;
    if (page._acting) return;
    const configs = {
      accept: { title: '确认接单？', content: '接单后请尽快完成，并注意保护双方联系方式。', confirmText: '立即接单' },
      complete: { title: '确认已经送达？', content: '标记完成后，发布者可以对你进行评价。', confirmText: '标记完成' },
      cancel: { title: '确认取消订单？', content: '取消后订单将关闭，且无法恢复。', confirmText: '确认取消' }
    };
    const config = configs[key];
    if (!config) return;

    wx.showModal({
      title: config.title,
      content: config.content,
      confirmText: config.confirmText,
      confirmColor: key === 'cancel' ? '#C9473A' : '#FF6B35',
      success: function (res) {
        if (!res.confirm) return;
        page._acting = true;
        const action = key === 'accept' ? orders.accept(orderId) : (key === 'complete' ? orders.complete(orderId) : orders.cancel(orderId));
        action
          .then(function () {
            page._acting = false;
            wx.showToast({
              title: key === 'accept' ? '接单成功' : (key === 'complete' ? '已标记完成' : '订单已取消'),
              icon: 'success'
            });
            page.loadFirstPage({ showLoading: false });
          })
          .catch(function (error) {
            page._acting = false;
            wx.showToast({ title: (error && error.message) || '操作失败', icon: 'none' });
            if (error && (error.status === 403 || error.status === 404 || error.status === 409)) {
              page.loadFirstPage({ showLoading: false });
            }
          });
      }
    });
  }
});
