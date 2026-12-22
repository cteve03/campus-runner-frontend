const domain = require('../../utils/domain');
const auth = require('../../services/auth');
const orders = require('../../services/orders');

const TYPE_CARDS = domain.ALLOWED_TYPES.map(function (key) {
  const meta = domain.typeMeta(key);
  return {
    key: key,
    label: meta.label,
    desc: meta.desc,
    emoji: meta.emoji,
    tone: meta.tone
  };
});

Page({
  data: {
    loading: true,
    loaded: false,
    error: '',
    user: null,
    roleLabel: '普通用户',
    roleIcon: '🎓',
    summary: {
      publishedCount: 0,
      pendingHallCount: 0,
      unreadCount: 0
    },
    types: TYPE_CARDS,
    activeOrders: []
  },

  onShow: function () {
    this.loadHome();
  },

  loadHome: function () {
    const page = this;
    if (!page.data.loaded) {
      page.setData({ loading: true, error: '' });
    }

    getApp().ensureReady()
      .then(function () { return auth.fetchMe(); })
      .then(function (me) {
        const ctx = { userId: me.user.id, role: me.user.role };
        return orders.list({ scope: 'published', pageSize: 10 }).then(function (result) {
          const active = result.items
            .map(function (item) { return domain.decorateOrder(item, ctx); })
            .filter(function (item) { return item.status === 'PENDING' || item.status === 'ONGOING'; })
            .slice(0, 2);
          page.setData({
            loading: false,
            loaded: true,
            error: '',
            user: me.user,
            roleLabel: domain.roleMeta(me.user.role).label,
            roleIcon: me.user.role === 'RUNNER' ? '🏃' : '🎓',
            summary: me.summary,
            activeOrders: active
          });
        });
      })
      .catch(function (error) {
        page.setData({
          loading: false,
          loaded: true,
          error: (error && error.message) || '首页加载失败，请稍后再试'
        });
      });
  },

  onRetry: function () {
    this.setData({ error: '', loading: true });
    const app = getApp();
    app.readyPromise = null;
    this.loadHome();
  },

  onTypeTap: function (event) {
    const type = event.currentTarget.dataset.type;
    wx.navigateTo({ url: '/pages/publish/publish?type=' + encodeURIComponent(type) });
  },

  onPublishTap: function () {
    wx.navigateTo({ url: '/pages/publish/publish' });
  },

  onHallTap: function () {
    wx.navigateTo({ url: '/pages/hall/hall' });
  },

  onOrdersTap: function () {
    wx.switchTab({ url: '/pages/orders/orders' });
  },

  onProfileTap: function () {
    wx.switchTab({ url: '/pages/profile/profile' });
  },

  onMessagesTap: function () {
    wx.navigateTo({ url: '/pages/messages/messages' });
  },

  onOrderOpen: function (event) {
    const id = event.detail && event.detail.id;
    if (!id) return;
    wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(id) + '&from=home' });
  }
});
