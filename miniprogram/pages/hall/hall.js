const domain = require('../../utils/domain');
const auth = require('../../services/auth');
const orders = require('../../services/orders');

Page({
  data: {
    loading: true,
    loaded: false,
    error: '',
    user: null,
    isRunner: false,
    switching: false,
    summary: { pendingHallCount: 0 },
    orders: []
  },

  onShow: function () {
    this.loadHall(false);
  },

  onPullDownRefresh: function () {
    this.loadHall(true);
  },

  loadHall: function (fromPull) {
    const page = this;
    if (!page.data.loaded && !fromPull) {
      page.setData({ loading: true, error: '' });
    }

    getApp().ensureReady()
      .then(function () { return auth.fetchMe(); })
      .then(function (me) {
        const ctx = { userId: me.user.id, role: me.user.role };
        return orders.list({ scope: 'hall', pageSize: 50 }).then(function (result) {
          page.setData({
            loading: false,
            loaded: true,
            error: '',
            user: me.user,
            isRunner: me.user.role === 'RUNNER',
            summary: me.summary,
            orders: result.items.map(function (item) {
              return domain.decorateOrder(item, ctx);
            })
          });
        });
      })
      .catch(function (error) {
        page.setData({
          loading: false,
          loaded: true,
          error: (error && error.message) || '接单大厅加载失败，请稍后再试'
        });
      })
      .then(function () {
        if (fromPull) wx.stopPullDownRefresh();
      });
  },

  onRetry: function () {
    this.setData({ error: '', loading: true });
    this.loadHall(false);
  },

  onRefresh: function () {
    this.loadHall(false);
  },

  onSwitchRunner: function () {
    const page = this;
    if (page.data.switching || page.data.isRunner) return;
    page.setData({ switching: true });
    auth.switchRole('RUNNER')
      .then(function () {
        wx.showToast({ title: '已切换为跑腿员', icon: 'success' });
        page.setData({ switching: false });
        page.loadHall(false);
      })
      .catch(function (error) {
        page.setData({ switching: false });
        wx.showToast({ title: (error && error.message) || '切换失败', icon: 'none' });
      });
  },

  onOrderOpen: function (event) {
    const id = event.detail && event.detail.id;
    if (!id) return;
    wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(id) + '&from=hall' });
  },

  onCardAction: function (event) {
    const detail = event.detail || {};
    if (!detail.id || !detail.key) return;
    if (detail.key === 'accept') {
      this.confirmAccept(detail.id);
      return;
    }
    if (detail.key === 'review') {
      wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(detail.id) + '&from=hall' });
    }
  },

  confirmAccept: function (orderId) {
    const page = this;
    if (page._acting) return;
    wx.showModal({
      title: '确认接单？',
      content: '接单后请尽快完成，并注意保护双方的联系方式。',
      confirmText: '立即接单',
      confirmColor: '#FF6B35',
      success: function (res) {
        if (!res.confirm) return;
        page._acting = true;
        orders.accept(orderId)
          .then(function () {
            wx.showToast({ title: '接单成功，请尽快送达', icon: 'success' });
            page._acting = false;
            page.loadHall(false);
          })
          .catch(function (error) {
            page._acting = false;
            wx.showToast({ title: (error && error.message) || '接单失败', icon: 'none' });
            if (error && (error.status === 403 || error.status === 404 || error.status === 409)) {
              page.loadHall(false);
            }
          });
      }
    });
  }
});
