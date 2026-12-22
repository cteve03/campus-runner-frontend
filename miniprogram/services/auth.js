const request = require('../utils/request');
const store = require('../store/index');

function getWxLoginCode() {
  return new Promise(function (resolve) {
    wx.login({
      success: function (res) {
        resolve(res.code || 'dev-code');
      },
      fail: function () {
        // 游客模式或开发环境拿不到 code 时，走 Mock 登录接口的默认演示账号。
        resolve('dev-code');
      }
    });
  });
}

function finishLogin(data) {
  if (!data || !data.token) {
    return Promise.reject({ code: 'LOGIN_FAILED', message: '登录接口没有返回 token' });
  }
  store.saveSession(data.token, data);
  return data.user;
}

function login() {
  return getWxLoginCode().then(function (code) {
    return request({
      url: '/auth/login',
      method: 'POST',
      data: { code: code },
      auth: false,
      noRelogin: true
    });
  }).then(finishLogin);
}

function fetchMe() {
  return request({ url: '/auth/me' }).then(function (data) {
    store.applyMe(data);
    return data;
  });
}

function ensureSession() {
  store.hydrate();
  if (!store.getToken()) {
    return login().then(function (user) {
      return fetchMe().then(function (data) { return data.user || user; });
    });
  }
  return fetchMe().then(function (data) { return data.user; });
}

function switchRole(role) {
  return request({
    url: '/auth/role',
    method: 'PATCH',
    data: { role: role },
    loading: '切换身份中'
  }).then(function (data) {
    store.applyMe(data);
    return data;
  });
}

module.exports = {
  login: login,
  fetchMe: fetchMe,
  ensureSession: ensureSession,
  switchRole: switchRole
};
