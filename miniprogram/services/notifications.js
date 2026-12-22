const request = require('../utils/request');

function list(params) {
  const query = params && params.pageSize ? '?pageSize=' + encodeURIComponent(params.pageSize) : '';
  return request({ url: '/notifications' + query });
}

function markRead() {
  return request({
    url: '/notifications/read',
    method: 'POST'
  });
}

module.exports = {
  list: list,
  markRead: markRead
};
