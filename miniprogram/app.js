const store = require('./store/index');
const auth = require('./services/auth');
const request = require('./utils/request');

App({
  globalData: {
    appName: '橙风跑腿',
    /**
     * tabBar 页面不能通过 URL 传参。
     * “我的”页点击“我发布的 / 我接的单”时先把目标 scope 放在这里，
     * 订单页 onShow 读取后清空。
     */
    ordersScopeIntent: ''
  },

  onLaunch() {
    store.hydrate();
    request.setUnauthorizedHandler(function () {
      store.clearSession();
      return auth.login();
    });
    this.readyPromise = auth.ensureSession().catch(function (error) {
      this.readyPromise = null;
      console.warn('[橙风跑腿] 首次登录失败：', error && error.message);
      throw error;
    }.bind(this));
  },

  /**
   * 页面统一通过 ensureReady 等待登录完成。
   * 失败后清空缓存，下一次点击“重试”会重新走登录。
   */
  ensureReady() {
    const app = this;
    if (!this.readyPromise) {
      this.readyPromise = auth.ensureSession().catch(function (error) {
        app.readyPromise = null;
        throw error;
      });
    }
    return this.readyPromise;
  }
});
