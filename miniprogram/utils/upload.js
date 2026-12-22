const config = require('../config');
const store = require('../store/index');

const MAX_SIZE = 5 * 1024 * 1024;

function chooseImages(count) {
  return new Promise(function (resolve, reject) {
    wx.chooseMedia({
      count: Math.max(1, Math.min(3, count || 1)),
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: function (res) {
        resolve(res.tempFiles || []);
      },
      fail: function (error) {
        if (error && error.errMsg && error.errMsg.indexOf('cancel') !== -1) {
          resolve([]);
          return;
        }
        reject({ code: 'CHOOSE_IMAGE_FAILED', message: '选择图片失败，请稍重试' });
      }
    });
  });
}

function validateSize(size) {
  return Number(size) <= MAX_SIZE;
}

function uploadImage(filePath) {
  return new Promise(function (resolve, reject) {
    const header = {};
    const token = store.getToken();
    if (token) header.Authorization = 'Bearer ' + token;

    wx.uploadFile({
      url: config.API_BASE + '/uploads',
      filePath: filePath,
      name: 'file',
      header: header,
      success: function (res) {
        let body = null;
        try {
          body = JSON.parse(res.data);
        } catch (error) {
          body = null;
        }
        if (res.statusCode >= 200 && res.statusCode < 300 && body && body.code === 0) {
          resolve(body.data);
          return;
        }
        reject({
          code: (body && body.code) || 'UPLOAD_FAILED',
          message: (body && body.message) || '图片上传失败',
          status: res.statusCode
        });
      },
      fail: function () {
        reject({
          code: 'NETWORK_ERROR',
          message: '图片上传失败：连接不上本地 Mock 服务',
          status: 0
        });
      }
    });
  });
}

module.exports = {
  chooseImages: chooseImages,
  validateSize: validateSize,
  uploadImage: uploadImage,
  MAX_SIZE: MAX_SIZE
};
