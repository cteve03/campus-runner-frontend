const TOKEN_KEY = 'cf_runner_token_v1';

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

/**
 * 极简全局状态：用户信息、登录状态、当前角色、未读提醒数。
 * 页面通过 store.getState() 读取，写入统一走 saveSession / applyMe / setUnreadCount。
 */
const state = {
  hydrated: false,
  token: '',
  user: null,
  isLoggedIn: false,
  role: 'USER',
  summary: emptySummary()
};

function hydrate() {
  if (state.hydrated) return state;
  try {
    state.token = wx.getStorageSync(TOKEN_KEY) || '';
  } catch (error) {
    state.token = '';
  }
  state.isLoggedIn = !!state.token;
  state.hydrated = true;
  return state;
}

function applyMe(payload) {
  if (!payload) return state;
  if (payload.user) {
    state.user = payload.user;
    state.role = payload.user.role || 'USER';
  }
  if (payload.summary) {
    state.summary = Object.assign(emptySummary(), payload.summary);
  }
  state.isLoggedIn = !!state.token;
  return state;
}

function saveSession(token, payload) {
  state.token = token || '';
  state.isLoggedIn = !!state.token;
  try {
    wx.setStorageSync(TOKEN_KEY, state.token);
  } catch (error) {
    // 本地存储不可用时保留内存会话。
  }
  return applyMe(payload);
}

function clearSession() {
  state.token = '';
  state.isLoggedIn = false;
  state.user = null;
  state.role = 'USER';
  state.summary = emptySummary();
  try {
    wx.removeStorageSync(TOKEN_KEY);
  } catch (error) {
    // 忽略清理失败。
  }
  return state;
}

function setUnreadCount(count) {
  state.summary = Object.assign(emptySummary(), state.summary, {
    unreadCount: Math.max(0, Number(count) || 0)
  });
  return state;
}

function getState() {
  return state;
}

function getToken() {
  return state.token;
}

function getUser() {
  return state.user;
}

function getSummary() {
  return state.summary;
}

function context() {
  return {
    userId: state.user ? state.user.id : '',
    role: state.user ? state.user.role : 'USER'
  };
}

module.exports = {
  hydrate: hydrate,
  applyMe: applyMe,
  saveSession: saveSession,
  clearSession: clearSession,
  setUnreadCount: setUnreadCount,
  getState: getState,
  getToken: getToken,
  getUser: getUser,
  getSummary: getSummary,
  context: context,
  emptySummary: emptySummary
};
