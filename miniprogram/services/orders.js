const request = require('../utils/request');

function buildQuery(params) {
  const source = params || {};
  return Object.keys(source)
    .filter(function (key) {
      return source[key] !== undefined && source[key] !== null && source[key] !== '';
    })
    .map(function (key) {
      return encodeURIComponent(key) + '=' + encodeURIComponent(source[key]);
    })
    .join('&');
}

function list(params) {
  const query = buildQuery(params);
  return request({ url: '/orders' + (query ? '?' + query : '') });
}

function detail(id) {
  return request({ url: '/orders/' + encodeURIComponent(id) });
}

function create(payload) {
  return request({
    url: '/orders',
    method: 'POST',
    data: payload,
    loading: '发布中'
  });
}

function accept(id) {
  return request({
    url: '/orders/' + encodeURIComponent(id) + '/accept',
    method: 'POST',
    loading: '接单中'
  });
}

function complete(id) {
  return request({
    url: '/orders/' + encodeURIComponent(id) + '/complete',
    method: 'POST',
    loading: '处理中'
  });
}

function cancel(id) {
  return request({
    url: '/orders/' + encodeURIComponent(id) + '/cancel',
    method: 'POST',
    loading: '取消中'
  });
}

function review(id, payload) {
  return request({
    url: '/orders/' + encodeURIComponent(id) + '/review',
    method: 'POST',
    data: payload,
    loading: '提交中'
  });
}

module.exports = {
  buildQuery: buildQuery,
  list: list,
  detail: detail,
  create: create,
  accept: accept,
  complete: complete,
  cancel: cancel,
  review: review
};
