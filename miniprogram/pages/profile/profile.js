const domain = require('../../utils/domain');
const auth = require('../../services/auth');

Page({
  data: {
    loading: true,
    loaded: false,
    error: '',
    user: null,
    summary: {
      publishedCount: 0,
      acceptedCount: 0,
      completedCount: 0,
      pendingHallCount: 0,
      unreadCount: 0
    },
    roleLabel: '普通用户',
    roleIcon: '🎓',
    isRunner: false,
    roleChanging: false
  },

  onShow: function () {
    this.loadProfile();
  },

  loadProfile: function () {
    const page = this;
    if (!page.data.loaded) {
      page.setData({ loading: true, error: '' });
    }
    getApp().ensureReady()
      .then(function () { return auth.fetchMe(); })
      .then(function (me) {
        page.setData({
          loading: false,
          loaded: true,
          error: '',
          user: me.user,
          summary: me.summary,
          roleLabel: domain.roleMeta(me.user.role).label,
          roleIcon: me.user.role === 'RUNNER' ? '🏃' : '🎓',
          isRunner: me.user.role === 'RUNNER'
        });
      })
      .catch(function (error) {
        page.setData({
          loading: false,
          loaded: true,
          error: (error && error.message) || '个人中心加载失败，请稍后再试'
        });
      });
  },

  onRetry: function () {
    this.setData({ error: '', loading: true });
    this.loadProfile();
  },

  onSwitchRole: function (event) {
    const page = this;
    const role = event.currentTarget.dataset.role;
    if (!role || page.data.roleChanging) return;
    if ((role === 'RUNNER') === page.data.isRunner) return;
    page.setData({ roleChanging: true });
    auth.switchRole(role)
      .then(function (result) {
        page.setData({
          roleChanging: false,
          user: result.user,
          summary: result.summary,
          roleLabel: domain.roleMeta(result.user.role).label,
          roleIcon: result.user.role === 'RUNNER' ? '🏃' : '🎓',
          isRunner: result.user.role === 'RUNNER'
        });
        wx.showToast({ title: '已切换为' + domain.roleMeta(result.user.role).label, icon: 'success' });
      })
      .catch(function (error) {
        page.setData({ roleChanging: false });
        wx.showToast({ title: (error && error.message) || '切换失败', icon: 'none' });
      });
  },

  onMyPublished: function () {
    getApp().globalData.ordersScopeIntent = 'published';
    wx.switchTab({ url: '/pages/orders/orders' });
  },

  onMyAccepted: function () {
    getApp().globalData.ordersScopeIntent = 'accepted';
    wx.switchTab({ url: '/pages/orders/orders' });
  },

  onHall: function () {
    wx.navigateTo({ url: '/pages/hall/hall' });
  },

  onMessages: function () {
    wx.navigateTo({ url: '/pages/messages/messages' });
  },

  onAbout: function () {
    wx.showModal({
      title: '关于橙风跑腿',
      content: '实验四 · 校园跑腿小程序（前端）\n原生微信小程序 + 本地 Mock API。订单状态契约与接口封装可直接用于实验五联调。',
      showCancel: false,
      confirmText: '知道了',
      confirmColor: '#FF6B35'
    });
  }
});
