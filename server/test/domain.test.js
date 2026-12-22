'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const domain = require('../../miniprogram/utils/domain');

test('类型与状态契约是唯一的枚举来源', function () {
  assert.deepEqual(domain.ALLOWED_TYPES, ['PARCEL', 'BUY', 'DELIVER', 'OTHER']);
  assert.deepEqual(domain.ALLOWED_STATUSES, ['PENDING', 'ONGOING', 'COMPLETED', 'CANCELLED']);
  assert.deepEqual(domain.NEXT_STATUSES.PENDING, ['ONGOING', 'CANCELLED']);
  assert.deepEqual(domain.NEXT_STATUSES.ONGOING, ['COMPLETED']);
  assert.equal(domain.canTransition('PENDING', 'ONGOING'), true);
  assert.equal(domain.canTransition('ONGOING', 'CANCELLED'), false);
  assert.equal(domain.canTransition('COMPLETED', 'COMPLETED'), false);
});

test('validateDraft 接受合法草稿并整理字段', function () {
  const result = domain.validateDraft({
    type: 'parcel',
    pickup: '  东区菜鸟驿站 ',
    destination: ' 3 号宿舍楼 502 ',
    reward: '6.5',
    note: '  轻拿轻放 ',
    contact: ' 陈同学 13800000001 ',
    images: ['/uploads/a.png']
  });
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, {});
  assert.equal(result.value.type, 'PARCEL');
  assert.equal(result.value.pickup, '东区菜鸟驿站');
  assert.equal(result.value.destination, '3 号宿舍楼 502');
  assert.equal(result.value.reward, 6.5);
  assert.equal(result.value.note, '轻拿轻放');
});

test('validateDraft 对必填项、金额与图片数量给出中文字段错误', function () {
  const result = domain.validateDraft({
    type: 'UNKNOWN',
    pickup: '路',
    destination: '',
    reward: '200.01',
    contact: '123',
    note: 'a'.repeat(121),
    images: ['1', '2', '3', '4']
  });
  assert.equal(result.valid, false);
  assert.match(result.errors.type, /需求类型/);
  assert.match(result.errors.pickup, /取件地点/);
  assert.match(result.errors.destination, /送达地点/);
  assert.match(result.errors.reward, /200/);
  assert.match(result.errors.contact, /联系方式/);
  assert.match(result.errors.note, /120/);
  assert.match(result.errors.images, /3 张/);
});

test('validateDraft 的金额边界', function () {
  const base = {
    type: 'OTHER',
    pickup: '打印店',
    destination: '3 号楼',
    contact: '13800000001'
  };
  assert.equal(domain.validateDraft(Object.assign({}, base, { reward: '0.5' })).valid, true);
  assert.equal(domain.validateDraft(Object.assign({}, base, { reward: '200' })).valid, true);
  assert.equal(domain.validateDraft(Object.assign({}, base, { reward: '0.49' })).valid, false);
  assert.equal(domain.validateDraft(Object.assign({}, base, { reward: '1.234' })).valid, false);
  assert.equal(domain.validateDraft(Object.assign({}, base, { reward: 'abc' })).valid, false);
  assert.equal(domain.validateDraft(Object.assign({}, base, { reward: '1e2' })).valid, false);
});

test('getOrderActions 由角色和状态共同决定', function () {
  const userId = 'u_me';
  const pendingOwn = { id: 'o1', status: 'PENDING', publisherId: 'u_me', runnerId: null };
  const pendingOther = { id: 'o2', status: 'PENDING', publisherId: 'u_other', runnerId: null };
  const ongoingMine = { id: 'o3', status: 'ONGOING', publisherId: 'u_other', runnerId: 'u_me' };
  const ongoingPub = { id: 'o4', status: 'ONGOING', publisherId: 'u_me', runnerId: 'u_other' };
  const done = { id: 'o5', status: 'COMPLETED', publisherId: 'u_me', runnerId: 'u_other', reviews: [] };
  const doneReviewed = Object.assign({}, done, { reviews: [{ userId: 'u_me' }] });
  const doneAsRunner = { id: 'o6', status: 'COMPLETED', publisherId: 'u_other', runnerId: 'u_me', reviews: [] };

  const asUser = [{ userId: userId, role: 'USER' }];
  const asRunner = [{ userId: userId, role: 'RUNNER' }];

  assert.deepEqual(domain.getOrderActions(pendingOwn, asUser[0]).map((a) => a.key), ['cancel']);
  assert.deepEqual(domain.getOrderActions(pendingOwn, asRunner[0]).map((a) => a.key), []);
  assert.deepEqual(domain.getOrderActions(pendingOther, asUser[0]).map((a) => a.key), []);
  assert.deepEqual(domain.getOrderActions(pendingOther, asRunner[0]).map((a) => a.key), ['accept']);
  assert.deepEqual(domain.getOrderActions(ongoingMine, asRunner[0]).map((a) => a.key), ['complete']);
  assert.deepEqual(domain.getOrderActions(ongoingPub, asUser[0]).map((a) => a.key), []);
  assert.deepEqual(domain.getOrderActions(done, asUser[0]).map((a) => a.key), ['review']);
  assert.deepEqual(domain.getOrderActions(done, asRunner[0]).map((a) => a.key), ['review']);
  assert.deepEqual(domain.getOrderActions(doneReviewed, asUser[0]).map((a) => a.key), []);
  assert.deepEqual(domain.getOrderActions(doneAsRunner, asUser[0]).map((a) => a.key), []);
  assert.deepEqual(domain.getOrderActions(doneAsRunner, asRunner[0]).map((a) => a.key), []);
});

test('decorateOrder 补齐展示字段与时间线', function () {
  const order = domain.decorateOrder({
    id: 'o1',
    type: 'BUY',
    status: 'ONGOING',
    reward: 7.5,
    publisherId: 'u_a',
    publisherName: '陈夏新',
    runnerId: 'u_b',
    runnerName: '王浩',
    createdAt: '2026-12-22T10:00:00.000Z',
    acceptedAt: '2026-12-22T10:10:00.000Z',
    completedAt: null,
    reviews: []
  }, { userId: 'u_a', role: 'USER' });

  assert.equal(order.typeLabel, '代买餐饮');
  assert.equal(order.statusLabel, '进行中');
  assert.equal(order.rewardText, '7.50');
  assert.equal(order.moneyText, '¥7.50');
  assert.equal(order.isPublisher, true);
  assert.equal(order.timeline.length, 3);
  assert.equal(order.timeline[1].done, true);
  assert.deepEqual(order.actions.map((a) => a.key), []);
});

test('取消订单的时间线不会出现后续节点', function () {
  const timeline = domain.buildTimeline({
    status: 'CANCELLED',
    createdAt: '2026-12-22T10:00:00.000Z',
    cancelledAt: '2026-12-22T10:05:00.000Z'
  });
  assert.equal(timeline.length, 2);
  assert.equal(timeline[1].key, 'CANCELLED');
  assert.equal(timeline[1].done, true);
});

test('buildOrderTitle 与 typeMeta 对未知类型有兜底', function () {
  assert.equal(
    domain.buildOrderTitle({ type: 'PARCEL', pickup: '东区驿站', destination: '3 号楼' }),
    '代取快递｜东区驿站 → 3 号楼'
  );
  assert.equal(domain.typeMeta('NOPE').label, '其他代办');
  assert.equal(domain.statusMeta('NOPE').tone, 'cancelled');
  assert.equal(domain.formatMoney(5), '¥5.00');
});
