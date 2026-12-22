const domain = require('./domain');

const DRAFT_KEY = 'cf_runner_publish_draft_v1';

function defaultDraft() {
  return {
    type: 'PARCEL',
    pickup: '',
    destination: '',
    reward: '',
    note: '',
    contact: '',
    images: []
  };
}

function loadDraft() {
  const draft = defaultDraft();
  try {
    const parsed = wx.getStorageSync(DRAFT_KEY);
    if (!parsed || typeof parsed !== 'object') return draft;
    draft.type = domain.ALLOWED_TYPES.indexOf(parsed.type) !== -1 ? parsed.type : 'PARCEL';
    draft.pickup = typeof parsed.pickup === 'string' ? parsed.pickup.slice(0, 80) : '';
    draft.destination = typeof parsed.destination === 'string' ? parsed.destination.slice(0, 80) : '';
    draft.reward = typeof parsed.reward === 'string' ? parsed.reward.slice(0, 12) : (parsed.reward == null ? '' : String(parsed.reward));
    draft.note = typeof parsed.note === 'string' ? parsed.note.slice(0, 240) : '';
    draft.contact = typeof parsed.contact === 'string' ? parsed.contact.slice(0, 60) : '';
    draft.images = Array.isArray(parsed.images)
      ? parsed.images.filter(function (item) { return typeof item === 'string' && item; }).slice(0, domain.MAX_IMAGES)
      : [];
  } catch (error) {
    return draft;
  }
  return draft;
}

function saveDraft(draft) {
  try {
    wx.setStorageSync(DRAFT_KEY, draft);
  } catch (error) {
    // 存储不可用时本次表单仍可提交。
  }
}

function clearDraft() {
  try {
    wx.removeStorageSync(DRAFT_KEY);
  } catch (error) {
    // 忽略清理失败。
  }
}

module.exports = {
  DRAFT_KEY: DRAFT_KEY,
  defaultDraft: defaultDraft,
  loadDraft: loadDraft,
  saveDraft: saveDraft,
  clearDraft: clearDraft
};
