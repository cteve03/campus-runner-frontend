const domain = require('../../utils/domain');
const store = require('../../store/index');
const auth = require('../../services/auth');
const notifications = require('../../services/notifications');

const MESSAGE_ICONS = {
  ORDER_ACCEPTED: '🏃',
  ORDER_COMPLETED: '✅',
  ORDER_REVIEWED: '💬'
};

function decorate(items) {
  return (items || []).map(function (item) {
    return Object.assign({}, item, {
      icon: MESSAGE_ICONS[item.type] || '🔔',
      createdText: domain.formatDateTime(item.createdAt)
    });
  });
}

Page({
  data: {
    loading: true,
    loaded: false,
    error: '',
    items: []
  },

  onShow: function () {
    this.loadMessages();
  },

  loadMessages: function () {
    const page = this;
    if (!page.data.loaded) {
      page.setData({ loading: true, error: '' });
    }
    getApp().ensureReady()
      .then(function () { return auth.fetchMe(); })
      .then(function () { return notifications.list({ pageSize: 50 }); })
      .then(function (result) {
        const hasUnread = result.items.some(function (item) { return !item.read; });
        const finish = function (items) {
          page.setData({
            loading: false,
            loaded: true,
            error: '',
            items: decorate(items)
          });
        };
        if (!hasUnread) {
          finish(result.items);
          return;
        }
        return notifications.markRead()
          .then(function () {
            store.setUnreadCount(0);
            finish(result.items.map(function (item) {
              return Object.assign({}, item, { read: true });
            }));
          })
          .catch(function () {
            finish(result.items);
          });
      })
      .catch(function (error) {
        page.setData({
          loading: false,
          loaded: true,
          error: (error && error.message) || '消息加载失败，请稍后再试'
        });
      });
  },

  onRetry: function () {
    this.setData({ error: '', loading: true });
    this.loadMessages();
  },

  onMessageTap: function (event) {
    const orderId = event.currentTarget.dataset.orderId;
    if (!orderId) return;
    wx.navigateTo({
      url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(orderId) + '&from=messages'
    });
  },

  onEmptyAction: function () {
    wx.switchTab({ url: '/pages/index/index' });
  }
});
