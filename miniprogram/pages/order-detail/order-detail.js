const domain = require('../../utils/domain');
const auth = require('../../services/auth');
const orders = require('../../services/orders');

const STATUS_ICONS = {
  PENDING: '⏳',
  ONGOING: '🏃',
  COMPLETED: '✅',
  CANCELLED: '🚫'
};

const SCORE_WORDS = {
  5: '非常满意',
  4: '满意',
  3: '一般',
  2: '不太满意',
  1: '很不满意'
};

function enrichReviews(order) {
  order.reviews = (order.reviews || []).map(function (review) {
    return Object.assign({}, review, {
      starsText: '★'.repeat(review.score) + '☆'.repeat(Math.max(0, 5 - review.score)),
      roleLabel: '发布者',
      createdText: domain.formatDateTime(review.createdAt)
    });
  });
  return order;
}

Page({
  data: {
    loading: true,
    loaded: false,
    error: '',
    order: null,
    user: null,
    hasActionBar: false,
    showRoleGate: false,
    ownPendingNote: false,
    statusIcon: '⏳',
    reviewVisible: false,
    reviewScore: 5,
    reviewStars: [1, 2, 3, 4, 5],
    reviewComment: '',
    reviewSubmitting: false,
    reviewLabel: '5 星 · 非常满意'
  },

  onLoad: function (options) {
    this.orderId = (options && options.id) ? decodeURIComponent(options.id) : '';
    this.from = (options && options.from) || 'orders';
    this._acting = false;
    if (!this.orderId) {
      this.setData({
        loading: false,
        loaded: true,
        error: '缺少订单编号，无法打开详情'
      });
    }
  },

  onShow: function () {
    if (this.orderId) this.loadOrder(false);
  },

  onPullDownRefresh: function () {
    if (this.orderId) {
      this.loadOrder(true);
    } else {
      wx.stopPullDownRefresh();
    }
  },

  loadOrder: function (fromPull) {
    const page = this;
    if (!page.data.loaded) {
      page.setData({ loading: true, error: '' });
    }
    getApp().ensureReady()
      .then(function () { return auth.fetchMe(); })
      .then(function (me) {
        return orders.detail(page.orderId).then(function (raw) {
          const order = enrichReviews(domain.decorateOrder(raw, {
            userId: me.user.id,
            role: me.user.role
          }));
          page.setData({
            loading: false,
            loaded: true,
            error: '',
            user: me.user,
            order: order,
            statusIcon: STATUS_ICONS[order.status] || '📋',
            hasActionBar: order.actions.length > 0,
            showRoleGate: me.user.role === 'USER' && order.status === 'PENDING' && !order.isPublisher,
            ownPendingNote: me.user.role === 'RUNNER' && order.isPublisher && order.status === 'PENDING'
          });
        });
      })
      .catch(function (error) {
        page.setData({
          loading: false,
          loaded: true,
          error: (error && error.message) || '订单详情加载失败，请稍后再试'
        });
      })
      .then(function () {
        if (fromPull) wx.stopPullDownRefresh();
      });
  },

  onRetry: function () {
    this.setData({ error: '', loading: true });
    this.loadOrder(false);
  },

  onPreviewImage: function (event) {
    const image = event.currentTarget.dataset.current;
    const urls = (this.data.order && this.data.order.images) || [];
    if (!urls.length) return;
    wx.previewImage({ current: image || urls[0], urls: urls });
  },

  onSwitchRunner: function () {
    const page = this;
    if (page._switching) return;
    page._switching = true;
    auth.switchRole('RUNNER')
      .then(function () {
        page._switching = false;
        wx.showToast({ title: '已切换为跑腿员', icon: 'success' });
        page.loadOrder(false);
      })
      .catch(function (error) {
        page._switching = false;
        wx.showToast({ title: (error && error.message) || '切换失败', icon: 'none' });
      });
  },

  onAction: function (event) {
    const detail = event.detail || {};
    const key = detail.key;
    if (!key) return;
    if (key === 'review') {
      this.openReview();
      return;
    }
    this.confirmAction(key);
  },

  confirmAction: function (key) {
    const page = this;
    if (page._acting) return;
    const configs = {
      accept: {
        title: '确认接单？',
        content: '接单后请尽快完成，并注意保护双方的联系方式。',
        confirmText: '立即接单',
        done: '接单成功，请尽快送达'
      },
      complete: {
        title: '确认已经送达？',
        content: '标记完成后，发布者可以对你进行评价。',
        confirmText: '标记完成',
        done: '已标记完成'
      },
      cancel: {
        title: '确认取消订单？',
        content: '取消后订单将关闭，且无法恢复。',
        confirmText: '确认取消',
        done: '订单已取消'
      }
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
        const action = key === 'accept' ? orders.accept(page.orderId) : (key === 'complete' ? orders.complete(page.orderId) : orders.cancel(page.orderId));
        action
          .then(function () {
            page._acting = false;
            wx.showToast({ title: config.done, icon: 'success' });
            page.loadOrder(false);
          })
          .catch(function (error) {
            page._acting = false;
            wx.showToast({ title: (error && error.message) || '操作失败', icon: 'none' });
            if (error && (error.status === 403 || error.status === 404 || error.status === 409)) {
              page.loadOrder(false);
            }
          });
      }
    });
  },

  openReview: function () {
    this.setData({
      reviewVisible: true,
      reviewScore: 5,
      reviewComment: '',
      reviewSubmitting: false,
      reviewLabel: '5 星 · 非常满意'
    });
  },

  onReviewStar: function (event) {
    if (this.data.reviewSubmitting) return;
    const score = Number(event.currentTarget.dataset.score);
    if (!score) return;
    this.setData({
      reviewScore: score,
      reviewLabel: score + ' 星 · ' + (SCORE_WORDS[score] || '')
    });
  },

  onReviewInput: function (event) {
    this.setData({ reviewComment: event.detail.value || '' });
  },

  closeReview: function () {
    if (this.data.reviewSubmitting) return;
    this.setData({ reviewVisible: false });
  },

  noop: function () {},

  submitReview: function () {
    const page = this;
    if (page.data.reviewSubmitting) return;
    page.setData({ reviewSubmitting: true });
    orders.review(page.orderId, {
      score: page.data.reviewScore,
      comment: page.data.reviewComment
    })
      .then(function () {
        page.setData({ reviewVisible: false, reviewSubmitting: false });
        wx.showToast({ title: '评价已提交', icon: 'success' });
        page.loadOrder(false);
      })
      .catch(function (error) {
        page.setData({ reviewSubmitting: false });
        wx.showToast({ title: (error && error.message) || '评价提交失败', icon: 'none' });
      });
  }
});
