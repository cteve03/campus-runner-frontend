const store = require('../store/index');
const config = require('../config');

let unauthorizedHandler = null;

function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

/**
 * 统一请求封装：
 * - 自动拼 API_BASE、自动带 Bearer Token；
 * - 统一解包 { code, message, data }，把业务错误变成 { code, message, status }；
 * - 统一超时与网络失败提示；
 * - 遇到 401 时尽量自动重新登录并重放一次请求；
 * - options.loading 可开启全局加载提示。
 */
function request(options) {
  const opts = options || {};
  const method = (opts.method || 'GET').toUpperCase();
  const showLoading = !!opts.loading;
  if (showLoading) {
    wx.showLoading({
      title: typeof opts.loading === 'string' ? opts.loading : '加载中',
      mask: true
    });
  }

  return new Promise(function (resolve, reject) {
    const header = { 'content-type': 'application/json' };
    const token = store.getToken();
    if (opts.auth !== false && token) {
      header.Authorization = 'Bearer ' + token;
    }

    wx.request({
      url: config.API_BASE + opts.url,
      method: method,
      data: opts.data || {},
      timeout: opts.timeout || 12000,
      header: header,
      success: function (res) {
        const body = res.data && typeof res.data === 'object' ? res.data : {};
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve(body.data);
          return;
        }

        const error = {
          code: body.code || 'HTTP_' + res.statusCode,
          message: body.message || '请求失败（' + res.statusCode + '）',
          status: res.statusCode
        };

        if (res.statusCode === 401 && opts.auth !== false && unauthorizedHandler && !opts.noRelogin) {
          Promise.resolve()
            .then(function () { return unauthorizedHandler(); })
            .then(function () {
              return request(Object.assign({}, opts, { noRelogin: true, loading: false }));
            })
            .then(resolve)
            .catch(reject);
          return;
        }
        reject(error);
      },
      fail: function (error) {
        reject({
          code: 'NETWORK_ERROR',
          message: '连接不上本地 Mock 服务，请确认已运行 npm start',
          status: 0,
          raw: error
        });
      },
      complete: function () {
        if (showLoading) wx.hideLoading();
      }
    });
  });
}

module.exports = request;
module.exports.request = request;
module.exports.setUnauthorizedHandler = setUnauthorizedHandler;
