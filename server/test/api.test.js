'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createApp } = require('../app');

let server;
let base;
let tempDir;
let tokens = {};
let createdOrder = null;
let uploaded = null;

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
  'base64'
);

async function call(urlPath, options) {
  const opts = options || {};
  const headers = {};
  if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
  let body;
  if (opts.form) {
    body = opts.form;
  } else if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const response = await fetch(base + urlPath, {
    method: opts.method || 'GET',
    headers: headers,
    body: body
  });
  const type = response.headers.get('content-type') || '';
  const parsed = type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer());
  return { status: response.status, headers: response.headers, body: parsed };
}

async function login(code) {
  const result = await call('/api/auth/login', {
    method: 'POST',
    body: { code: code }
  });
  assert.equal(result.status, 200);
  return result.body.data;
}

async function uploadPng(token) {
  const form = new FormData();
  form.append('file', new Blob([PNG], { type: 'image/png' }), 'demo.png');
  return call('/api/uploads', { method: 'POST', token: token, form: form });
}

test.before(async function () {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chengfeng-runner-test-'));
  server = createApp({ dataDir: tempDir, quiet: true });
  await new Promise(function (resolve, reject) {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  base = 'http://127.0.0.1:' + server.address().port;
  for (const name of ['chen', 'lin', 'wang', 'zhao', 'zhou']) {
    const session = await login('demo:' + name);
    tokens[name] = session.token;
  }
});

test.after(async function () {
  if (server) {
    await new Promise(function (resolve) { server.close(resolve); });
  }
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
});

test('健康检查返回类型、状态和角色契约', async function () {
  const result = await call('/api/health');
  assert.equal(result.status, 200);
  assert.equal(result.body.code, 0);
  assert.equal(result.body.data.name, 'chengfeng-runner-mock');
  assert.deepEqual(result.body.data.contracts.types, ['PARCEL', 'BUY', 'DELIVER', 'OTHER']);
  assert.deepEqual(result.body.data.contracts.statuses, ['PENDING', 'ONGOING', 'COMPLETED', 'CANCELLED']);
  assert.deepEqual(result.body.data.contracts.roles, ['USER', 'RUNNER']);
});

test('登录返回演示账号，未登录访问受保护接口返回 401', async function () {
  const loginResult = await call('/api/auth/login', { method: 'POST', body: { code: 'demo:chen' } });
  assert.equal(loginResult.body.data.user.id, 'u_chen');
  assert.equal(loginResult.body.data.user.role, 'USER');
  assert.ok(loginResult.body.data.token.length > 20);
  assert.equal(loginResult.body.data.summary.unreadCount, 1);

  const me = await call('/api/auth/me', { token: tokens.chen });
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.nickname, '陈夏新');

  const denied = await call('/api/auth/me');
  assert.equal(denied.status, 401);
  assert.equal(denied.body.code, 'UNAUTHORIZED');

  const unknownCode = await call('/api/auth/login', { method: 'POST', body: { code: 'not-a-demo-code' } });
  assert.equal(unknownCode.body.data.user.id, 'u_chen');
});

test('初始汇总、发布列表、接单大厅与联系方式隐藏', async function () {
  const me = await call('/api/auth/me', { token: tokens.chen });
  assert.equal(me.body.data.summary.publishedCount, 4);
  assert.equal(me.body.data.summary.acceptedCount, 0);
  assert.equal(me.body.data.summary.completedCount, 1);
  assert.equal(me.body.data.summary.pendingHallCount, 4);
  assert.equal(me.body.data.summary.unreadCount, 1);

  const published = await call('/api/orders?scope=published&pageSize=10', { token: tokens.chen });
  assert.equal(published.status, 200);
  assert.equal(published.body.data.total, 4);
  assert.ok(published.body.data.items.every(function (item) { return item.contact === '' && item.contactHidden === true; }));

  const completedFilter = await call('/api/orders?scope=published&status=COMPLETED&pageSize=10', { token: tokens.chen });
  assert.equal(completedFilter.body.data.total, 1);
  assert.equal(completedFilter.body.data.items[0].status, 'COMPLETED');

  const hall = await call('/api/orders?scope=hall&pageSize=50', { token: tokens.chen });
  assert.equal(hall.status, 200);
  assert.equal(hall.body.data.total, 4);
  assert.ok(hall.body.data.items.every(function (item) {
    return item.status === 'PENDING' && item.publisherId !== 'u_chen' && item.contactHidden === true;
  }));
  assert.ok(hall.body.data.items[0].images.length > 0);
  assert.match(hall.body.data.items[0].images[0], /^http:\/\/127\.0\.0\.1:\d+\/media\//);

  const ownPendingId = 'o_seed_own_pending';
  const ownDetail = await call('/api/orders/' + ownPendingId, { token: tokens.chen });
  assert.equal(ownDetail.body.data.contactHidden, false);
  assert.match(ownDetail.body.data.contact, /13800000001/);

  const otherDetail = await call('/api/orders/o_seed_hall_parcel', { token: tokens.chen });
  assert.equal(otherDetail.body.data.contactHidden, true);
  assert.equal(otherDetail.body.data.contact, '');
});

test('分页、搜索和查询参数校验', async function () {
  const first = await call('/api/orders?scope=hall&page=1&pageSize=2', { token: tokens.chen });
  const second = await call('/api/orders?scope=hall&page=2&pageSize=2', { token: tokens.chen });
  assert.equal(first.body.data.total, 4);
  assert.equal(first.body.data.items.length, 2);
  assert.equal(first.body.data.hasMore, true);
  assert.equal(second.body.data.items.length, 2);
  assert.equal(second.body.data.hasMore, false);
  assert.equal(first.body.data.items[0].id === second.body.data.items[0].id, false);

  const search = await call('/api/orders?scope=hall&q=' + encodeURIComponent('快递') + '&pageSize=10', { token: tokens.chen });
  assert.equal(search.status, 200);
  assert.ok(search.body.data.total >= 1);
  assert.ok(search.body.data.items.every(function (item) { return item.title.includes('快递'); }));

  const badStatus = await call('/api/orders?scope=published&status=NOPE', { token: tokens.chen });
  assert.equal(badStatus.status, 400);
  assert.equal(badStatus.body.code, 'VALIDATION_ERROR');

  const badScope = await call('/api/orders?scope=mine', { token: tokens.chen });
  assert.equal(badScope.status, 400);
});

test('发布接口按共享校验规则拦截非法表单', async function () {
  const basePayload = {
    type: 'PARCEL',
    pickup: '东区菜鸟驿站',
    destination: '3 号楼 502',
    reward: 6,
    contact: '陈夏新 13800000001',
    note: '',
    images: []
  };

  const missing = await call('/api/orders', {
    method: 'POST',
    token: tokens.chen,
    body: Object.assign({}, basePayload, { destination: '' })
  });
  assert.equal(missing.status, 400);
  assert.equal(missing.body.code, 'VALIDATION_ERROR');

  const badReward = await call('/api/orders', {
    method: 'POST',
    token: tokens.chen,
    body: Object.assign({}, basePayload, { reward: 0 })
  });
  assert.equal(badReward.status, 400);

  const tooManyImages = await call('/api/orders', {
    method: 'POST',
    token: tokens.chen,
    body: Object.assign({}, basePayload, { images: ['/uploads/a.png', '/uploads/b.png', '/uploads/c.png', '/uploads/d.png'] })
  });
  assert.equal(tooManyImages.status, 400);
  assert.match(tooManyImages.body.message, /3 张/);

  const badImagePath = await call('/api/orders', {
    method: 'POST',
    token: tokens.chen,
    body: Object.assign({}, basePayload, { images: ['/uploads/not-exist.png'] })
  });
  assert.equal(badImagePath.status, 400);
  assert.match(badImagePath.body.message, /图片/);

  const noAuth = await call('/api/orders', { method: 'POST', body: basePayload });
  assert.equal(noAuth.status, 401);
});

test('图片上传：校验魔数、拒绝伪图片、限制登录并支持访问', async function () {
  const unauthorized = await call('/api/uploads', { method: 'POST' });
  assert.equal(unauthorized.status, 401);

  const form = new FormData();
  form.append('file', new Blob(['not really a png'], { type: 'image/png' }), 'fake.png');
  const fake = await call('/api/uploads', { method: 'POST', token: tokens.chen, form: form });
  assert.equal(fake.status, 400);
  assert.equal(fake.body.code, 'UNSUPPORTED_IMAGE');

  const good = await uploadPng(tokens.chen);
  assert.equal(good.status, 200);
  uploaded = good.body.data;
  assert.match(uploaded.path, /^\/uploads\/.+\.png$/);
  assert.equal(uploaded.contentType, 'image/png');
  assert.equal(uploaded.size, PNG.length);
  assert.match(uploaded.url, /^http:\/\/127\.0\.0\.1:\d+\/uploads\//);

  const imageResponse = await fetch(uploaded.url);
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get('content-type'), 'image/png');
  const imageBytes = Buffer.from(await imageResponse.arrayBuffer());
  assert.equal(imageBytes.equals(PNG), true);
});

test('发布需求成功，订单初始为待接单并保留图片与联系方式', async function () {
  const payload = {
    type: 'DELIVER',
    pickup: '行政楼一楼',
    destination: '教学楼 B203',
    reward: '8.5',
    note: '实验四联调用订单',
    contact: '陈夏新 13800000001',
    images: [uploaded.url]
  };
  const result = await call('/api/orders', {
    method: 'POST',
    token: tokens.chen,
    body: payload
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.code, 0);
  createdOrder = result.body.data;
  assert.match(createdOrder.id, /^o_/);
  assert.match(createdOrder.orderNo, /^PT\d{8}-\d{4}$/);
  assert.equal(createdOrder.status, 'PENDING');
  assert.equal(createdOrder.publisherId, 'u_chen');
  assert.equal(createdOrder.runnerId, null);
  assert.equal(createdOrder.reward, 8.5);
  assert.equal(createdOrder.images[0], uploaded.url);
  assert.equal(createdOrder.contact, '陈夏新 13800000001');
  assert.equal(createdOrder.contactHidden, false);
  assert.ok(createdOrder.title.includes('实验四') === false);

  const asOther = await call('/api/orders/' + createdOrder.id, { token: tokens.lin });
  assert.equal(asOther.body.data.contactHidden, true);
  assert.equal(asOther.body.data.contact, '');

  const hall = await call('/api/orders?scope=hall&pageSize=50', { token: tokens.lin });
  assert.equal(hall.body.data.total, 5);
  assert.equal(hall.body.data.items[0].id, createdOrder.id);

  const invalidImagePayload = {
    type: 'OTHER',
    pickup: '打印店',
    destination: '3 号楼',
    reward: 3,
    contact: '陈夏新 13800000001',
    images: [uploaded.url + '.bad']
  };
  const invalidImage = await call('/api/orders', { method: 'POST', token: tokens.chen, body: invalidImagePayload });
  assert.equal(invalidImage.status, 400);
});

test('角色切换与接单权限：普通用户不能接单，不能接自己的单', async function () {
  const asUser = await call('/api/orders/' + createdOrder.id + '/accept', { method: 'POST', token: tokens.lin });
  assert.equal(asUser.status, 403);
  assert.equal(asUser.body.code, 'FORBIDDEN_ROLE');

  const invalidRole = await call('/api/auth/role', { method: 'PATCH', token: tokens.lin, body: { role: 'ADMIN' } });
  assert.equal(invalidRole.status, 400);

  const switched = await call('/api/auth/role', { method: 'PATCH', token: tokens.lin, body: { role: 'RUNNER' } });
  assert.equal(switched.status, 200);
  assert.equal(switched.body.data.user.role, 'RUNNER');

  const ownOrder = await call('/api/orders/o_seed_hall_parcel/accept', { method: 'POST', token: tokens.lin });
  assert.equal(ownOrder.status, 403);
  assert.equal(ownOrder.body.code, 'OWN_ORDER');

  const back = await call('/api/auth/role', { method: 'PATCH', token: tokens.lin, body: { role: 'USER' } });
  assert.equal(back.body.data.user.role, 'USER');
});

test('接单、重复接单冲突与联系方式在接单后可见', async function () {
  const accepted = await call('/api/orders/' + createdOrder.id + '/accept', { method: 'POST', token: tokens.wang });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.data.status, 'ONGOING');
  assert.equal(accepted.body.data.runnerId, 'u_wang');
  assert.ok(accepted.body.data.acceptedAt);
  assert.equal(accepted.body.data.contactHidden, false);
  assert.equal(accepted.body.data.contact, '陈夏新 13800000001');

  const again = await call('/api/orders/' + createdOrder.id + '/accept', { method: 'POST', token: tokens.zhao });
  assert.equal(again.status, 409);
  assert.equal(again.body.code, 'ORDER_STATE_CONFLICT');

  const detailAsRunner = await call('/api/orders/' + createdOrder.id, { token: tokens.wang });
  assert.equal(detailAsRunner.body.data.contactHidden, false);

  const detailAsOtherRunner = await call('/api/orders/' + createdOrder.id, { token: tokens.zhao });
  assert.equal(detailAsOtherRunner.body.data.contactHidden, true);
  assert.equal(detailAsOtherRunner.body.data.contact, '');
});

test('取消与完成的越权、状态冲突校验', async function () {
  const wrongPublisherCancel = await call('/api/orders/' + createdOrder.id + '/cancel', { method: 'POST', token: tokens.wang });
  assert.equal(wrongPublisherCancel.status, 403);
  assert.equal(wrongPublisherCancel.body.code, 'FORBIDDEN_PUBLISHER');

  const cancelOngoing = await call('/api/orders/' + createdOrder.id + '/cancel', { method: 'POST', token: tokens.chen });
  assert.equal(cancelOngoing.status, 409);
  assert.equal(cancelOngoing.body.code, 'ORDER_STATE_CONFLICT');

  const cancelSeedPending = await call('/api/orders/o_seed_own_pending/cancel', { method: 'POST', token: tokens.chen });
  assert.equal(cancelSeedPending.status, 200);
  assert.equal(cancelSeedPending.body.data.status, 'CANCELLED');
  assert.ok(cancelSeedPending.body.data.cancelledAt);

  const cancelAgain = await call('/api/orders/o_seed_own_pending/cancel', { method: 'POST', token: tokens.chen });
  assert.equal(cancelAgain.status, 409);

  const wrongRunnerComplete = await call('/api/orders/' + createdOrder.id + '/complete', { method: 'POST', token: tokens.zhao });
  assert.equal(wrongRunnerComplete.status, 403);
  assert.equal(wrongRunnerComplete.body.code, 'FORBIDDEN_RUNNER');

  const wrongRoleComplete = await call('/api/orders/' + createdOrder.id + '/complete', { method: 'POST', token: tokens.chen });
  assert.equal(wrongRoleComplete.status, 403);
  assert.equal(wrongRoleComplete.body.code, 'FORBIDDEN_ROLE');

  const completed = await call('/api/orders/' + createdOrder.id + '/complete', { method: 'POST', token: tokens.wang });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.data.status, 'COMPLETED');
  assert.ok(completed.body.data.completedAt);

  const completeAgain = await call('/api/orders/' + createdOrder.id + '/complete', { method: 'POST', token: tokens.wang });
  assert.equal(completeAgain.status, 409);

  const cancelCompleted = await call('/api/orders/' + createdOrder.id + '/cancel', { method: 'POST', token: tokens.chen });
  assert.equal(cancelCompleted.status, 409);

  const completeNotFound = await call('/api/orders/not-found/complete', { method: 'POST', token: tokens.wang });
  assert.equal(completeNotFound.status, 404);
  assert.equal(completeNotFound.body.code, 'ORDER_NOT_FOUND');
});

test('评价：仅发布者可评价跑腿员、评分校验、重复评价被拒绝', async function () {
  const runnerReview = await call('/api/orders/' + createdOrder.id + '/review', {
    method: 'POST',
    token: tokens.wang,
    body: { score: 5, comment: '跑腿员不能评价需求' }
  });
  assert.equal(runnerReview.status, 403);
  assert.equal(runnerReview.body.code, 'FORBIDDEN_PUBLISHER');

  const nonParticipant = await call('/api/orders/' + createdOrder.id + '/review', {
    method: 'POST',
    token: tokens.lin,
    body: { score: 5, comment: '不是我的订单' }
  });
  assert.equal(nonParticipant.status, 403);
  assert.equal(nonParticipant.body.code, 'FORBIDDEN_PUBLISHER');

  const publisherBad = await call('/api/orders/' + createdOrder.id + '/review', {
    method: 'POST',
    token: tokens.chen,
    body: { score: 6, comment: '超出范围' }
  });
  assert.equal(publisherBad.status, 400);
  assert.equal(publisherBad.body.code, 'VALIDATION_ERROR');

  const publisherReview = await call('/api/orders/' + createdOrder.id + '/review', {
    method: 'POST',
    token: tokens.chen,
    body: { score: 4, comment: '接单快，送达及时，下次还找你' }
  });
  assert.equal(publisherReview.status, 200);
  assert.equal(publisherReview.body.data.reviews.length, 1);
  assert.equal(publisherReview.body.data.reviews[0].userId, 'u_chen');
  assert.equal(publisherReview.body.data.reviews[0].role, 'USER');

  const duplicate = await call('/api/orders/' + createdOrder.id + '/review', {
    method: 'POST',
    token: tokens.chen,
    body: { score: 5, comment: '再评一次' }
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'ALREADY_REVIEWED');

  const runnerAfter = await call('/api/orders/' + createdOrder.id + '/review', {
    method: 'POST',
    token: tokens.wang,
    body: { score: 5, comment: '仍然不能评价' }
  });
  assert.equal(runnerAfter.status, 403);
});

test('消息通知可由用户读取并全部标为已读', async function () {
  const before = await call('/api/auth/me', { token: tokens.chen });
  assert.ok(before.body.data.summary.unreadCount >= 1);

  const list = await call('/api/notifications?pageSize=20', { token: tokens.chen });
  assert.equal(list.status, 200);
  assert.ok(list.body.data.items.length >= 2);
  assert.ok(list.body.data.items.every(function (item) { return item.userId === undefined; }));
  assert.ok(list.body.data.unreadCount >= 1);

  const read = await call('/api/notifications/read', { method: 'POST', token: tokens.chen });
  assert.equal(read.status, 200);
  assert.ok(read.body.data.marked >= 1);
  assert.equal(read.body.data.unreadCount, 0);

  const after = await call('/api/auth/me', { token: tokens.chen });
  assert.equal(after.body.data.summary.unreadCount, 0);

  const secondRead = await call('/api/notifications/read', { method: 'POST', token: tokens.chen });
  assert.equal(secondRead.body.data.marked, 0);
});

test('默认静态入口与错误路由可用', async function () {
  const root = await fetch(base + '/', { redirect: 'manual' });
  assert.equal(root.status, 302);
  assert.equal(root.headers.get('location'), '/web/');

  const page = await call('/web/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(page.body.toString('utf8'), /橙风跑腿/);

  const domainJs = await call('/shared/domain.js');
  assert.equal(domainJs.status, 200);
  assert.match(domainJs.body.toString('utf8'), /ErrandDomain/);

  const missing = await call('/api/nope', { token: tokens.chen });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'API_NOT_FOUND');
});
