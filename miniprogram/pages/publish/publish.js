const domain = require('../../utils/domain');
const auth = require('../../services/auth');
const orders = require('../../services/orders');
const draftUtil = require('../../utils/draft');
const uploadUtil = require('../../utils/upload');

const TYPE_OPTIONS = domain.ALLOWED_TYPES.map(function (key) {
  const meta = domain.typeMeta(key);
  return {
    key: key,
    short: meta.short,
    emoji: meta.emoji,
    tone: meta.tone
  };
});

const QUICK_REWARDS = [
  { value: '3', label: '¥3' },
  { value: '5', label: '¥5' },
  { value: '8', label: '¥8' },
  { value: '10', label: '¥10' }
];

function rewardDisplay(raw) {
  const value = String(raw == null ? '' : raw).trim();
  const numeric = Number(value);
  if (!value || !isFinite(numeric)) return '¥—';
  return domain.formatMoney(numeric);
}

Page({
  data: {
    loading: true,
    loaded: false,
    error: '',
    user: null,
    types: TYPE_OPTIONS,
    quickRewards: QUICK_REWARDS,
    draft: draftUtil.defaultDraft(),
    errors: {},
    banner: '',
    submitting: false,
    uploadingCount: 0,
    noteCount: 0,
    rewardDisplay: '¥—'
  },

  onLoad: function (options) {
    const draft = draftUtil.loadDraft();
    const type = String((options && options.type) || '').toUpperCase();
    if (domain.ALLOWED_TYPES.indexOf(type) !== -1) {
      draft.type = type;
      draftUtil.saveDraft(draft);
    }
    this.setData({
      draft: draft,
      noteCount: draft.note.length,
      rewardDisplay: rewardDisplay(draft.reward)
    });
    this.loadAccount();
  },

  loadAccount: function () {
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
          user: me.user
        });
      })
      .catch(function (error) {
        page.setData({
          loading: false,
          loaded: true,
          error: (error && error.message) || '账号信息加载失败，请稍后再试'
        });
      });
  },

  onRetry: function () {
    this.setData({ error: '', loading: true });
    this.loadAccount();
  },

  onInput: function (event) {
    const field = event.currentTarget.dataset.field;
    const value = event.detail.value;
    if (!field) return;
    const draft = Object.assign({}, this.data.draft);
    draft[field] = value;
    const patch = { draft: draft };
    if (field === 'note') patch.noteCount = value.length;
    if (field === 'reward') patch.rewardDisplay = rewardDisplay(value);
    if (this.data.errors && this.data.errors[field]) {
      const errors = Object.assign({}, this.data.errors);
      errors[field] = '';
      patch.errors = errors;
    }
    this.setData(patch);
    draftUtil.saveDraft(draft);
  },

  onSelectType: function (event) {
    const type = event.currentTarget.dataset.type;
    if (!type || type === this.data.draft.type) return;
    const draft = Object.assign({}, this.data.draft, { type: type });
    const errors = Object.assign({}, this.data.errors, { type: '' });
    this.setData({ draft: draft, errors: errors });
    draftUtil.saveDraft(draft);
  },

  onSwapRoute: function () {
    const draft = Object.assign({}, this.data.draft);
    const temp = draft.pickup;
    draft.pickup = draft.destination;
    draft.destination = temp;
    this.setData({ draft: draft });
    draftUtil.saveDraft(draft);
  },

  onPickReward: function (event) {
    const value = event.currentTarget.dataset.value;
    const draft = Object.assign({}, this.data.draft, { reward: value });
    const errors = Object.assign({}, this.data.errors, { reward: '' });
    this.setData({
      draft: draft,
      errors: errors,
      rewardDisplay: rewardDisplay(value)
    });
    draftUtil.saveDraft(draft);
  },

  onAddImages: function () {
    const page = this;
    if (page.data.uploadingCount > 0) {
      wx.showToast({ title: '图片正在上传，请稍候', icon: 'none' });
      return;
    }
    const remaining = domain.MAX_IMAGES - page.data.draft.images.length;
    if (remaining <= 0) {
      wx.showToast({ title: '最多上传 3 张图片', icon: 'none' });
      return;
    }

    uploadUtil.chooseImages(remaining)
      .then(function (files) {
        if (!files.length) return;

        const valid = [];
        let skipped = 0;
        files.forEach(function (file) {
          if (uploadUtil.validateSize(file.size)) {
            valid.push(file);
          } else {
            skipped += 1;
          }
        });
        if (skipped) {
          wx.showToast({ title: '有 ' + skipped + ' 张图片超过 5MB，已跳过', icon: 'none' });
        }
        if (!valid.length) return;

        page.setData({ uploadingCount: valid.length });
        let chain = Promise.resolve();
        valid.forEach(function (file) {
          chain = chain.then(function () {
            return uploadUtil.uploadImage(file.tempFilePath)
              .then(function (uploaded) {
                if (page.data.draft.images.length >= domain.MAX_IMAGES) return;
                const draft = Object.assign({}, page.data.draft, {
                  images: page.data.draft.images.concat(uploaded.url)
                });
                const errors = Object.assign({}, page.data.errors, { images: '' });
                page.setData({
                  draft: draft,
                  errors: errors,
                  uploadingCount: Math.max(0, page.data.uploadingCount - 1)
                });
                draftUtil.saveDraft(draft);
              })
              .catch(function (error) {
                page.setData({ uploadingCount: Math.max(0, page.data.uploadingCount - 1) });
                wx.showToast({ title: (error && error.message) || '图片上传失败', icon: 'none' });
              });
          });
        });
        return chain;
      })
      .then(function () {
        if (page.data.uploadingCount) page.setData({ uploadingCount: 0 });
      })
      .catch(function (error) {
        page.setData({ uploadingCount: 0 });
        wx.showToast({ title: (error && error.message) || '选择图片失败', icon: 'none' });
      });
  },

  onRemoveImage: function (event) {
    if (this.data.uploadingCount > 0) {
      wx.showToast({ title: '图片上传中，请稍后再移除', icon: 'none' });
      return;
    }
    const index = Number(event.currentTarget.dataset.index);
    if (!isFinite(index) || index < 0) return;
    const images = this.data.draft.images.slice();
    images.splice(index, 1);
    const draft = Object.assign({}, this.data.draft, { images: images });
    const errors = Object.assign({}, this.data.errors, { images: '' });
    this.setData({ draft: draft, errors: errors });
    draftUtil.saveDraft(draft);
  },

  onPreviewImage: function (event) {
    const index = Number(event.currentTarget.dataset.index);
    const urls = this.data.draft.images;
    if (!urls.length) return;
    wx.previewImage({
      current: urls[index] || urls[0],
      urls: urls
    });
  },

  onSubmit: function () {
    const page = this;
    if (page.data.submitting) return;
    if (page.data.uploadingCount > 0) {
      wx.showToast({ title: '图片正在上传，请稍候', icon: 'none' });
      return;
    }
    const checked = domain.validateDraft(page.data.draft);
    if (!checked.valid) {
      const first = Object.keys(checked.errors).map(function (key) {
        return checked.errors[key];
      })[0];
      page.setData({ errors: checked.errors, banner: '' });
      wx.showToast({ title: first || '请检查表单内容', icon: 'none' });
      return;
    }

    page.setData({ submitting: true, errors: {}, banner: '' });
    orders.create(checked.value)
      .then(function (order) {
        draftUtil.clearDraft();
        page.setData({ submitting: false });
        wx.showToast({ title: '发布成功', icon: 'success' });
        setTimeout(function () {
          wx.redirectTo({
            url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(order.id) + '&from=orders'
          });
        }, 600);
      })
      .catch(function (error) {
        const message = (error && error.message) || '发布失败，请稍后再试';
        page.setData({
          submitting: false,
          banner: message
        });
        draftUtil.saveDraft(page.data.draft);
        wx.showToast({ title: message, icon: 'none' });
      });
  }
});
