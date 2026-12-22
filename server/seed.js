'use strict';

const domain = require('../miniprogram/utils/domain');

function iso(minutesAgo, now) {
  return new Date(now.getTime() - minutesAgo * 60 * 1000).toISOString();
}

function order(now, input) {
  const base = {
    note: '',
    images: [],
    runnerId: null,
    acceptedAt: null,
    completedAt: null,
    cancelledAt: null,
    reviews: []
  };
  const merged = Object.assign(base, input);
  merged.title = domain.buildOrderTitle(merged);
  merged.publisherName = input.publisherName;
  delete merged.publisherName;
  return merged;
}

function createSeed(now) {
  now = now || new Date();
  const day = now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0');

  const users = [
    {
      id: 'u_chen',
      openid: 'demo_chen',
      nickname: '陈夏新',
      studentNo: '116902024005',
      college: '计算机科学与技术',
      avatarEmoji: '🧑‍💻',
      role: 'USER',
      createdAt: iso(60 * 24 * 30, now)
    },
    {
      id: 'u_lin',
      openid: 'demo_lin',
      nickname: '林小雨',
      studentNo: '116902024018',
      college: '软件工程',
      avatarEmoji: '👩‍🎓',
      role: 'USER',
      createdAt: iso(60 * 24 * 30, now)
    },
    {
      id: 'u_wang',
      openid: 'demo_wang',
      nickname: '王浩',
      studentNo: '116902024032',
      college: '网络工程',
      avatarEmoji: '🧑‍🎓',
      role: 'RUNNER',
      createdAt: iso(60 * 24 * 30, now)
    },
    {
      id: 'u_zhao',
      openid: 'demo_zhao',
      nickname: '赵敏',
      studentNo: '116902024047',
      college: '数字媒体技术',
      avatarEmoji: '👩‍💻',
      role: 'RUNNER',
      createdAt: iso(60 * 24 * 30, now)
    },
    {
      id: 'u_zhou',
      openid: 'demo_zhou',
      nickname: '周子昂',
      studentNo: '116902024053',
      college: '网络工程',
      avatarEmoji: '🏃',
      role: 'RUNNER',
      createdAt: iso(60 * 24 * 30, now)
    }
  ];

  const orders = [
    order(now, {
      id: 'o_seed_own_ongoing',
      orderNo: 'PT' + day + '-0001',
      type: 'PARCEL',
      pickup: '东区菜鸟驿站',
      destination: '3 号宿舍楼 502',
      reward: 6.5,
      note: '中通快递两件，取件码 8-2-1024，轻拿轻放，谢谢！',
      contact: '陈夏新 13800000001',
      images: ['/media/parcel.png'],
      status: 'ONGOING',
      publisherId: 'u_chen',
      runnerId: 'u_zhou',
      createdAt: iso(55, now),
      acceptedAt: iso(38, now)
    }),
    order(now, {
      id: 'o_seed_own_pending',
      orderNo: 'PT' + day + '-0002',
      type: 'BUY',
      pickup: '一食堂瑞幸咖啡',
      destination: '图书馆三楼自习区',
      reward: 5,
      note: '冰美式大杯，少冰、不加糖。到图书馆门口给我发消息。',
      contact: '陈夏新 13800000001',
      images: ['/media/coffee.png'],
      status: 'PENDING',
      publisherId: 'u_chen',
      createdAt: iso(6, now)
    }),
    order(now, {
      id: 'o_seed_own_done',
      orderNo: 'PT' + day + '-0003',
      type: 'DELIVER',
      pickup: '行政楼一楼值班室',
      destination: '教学楼 B203',
      reward: 8,
      note: '一份需要盖章的课程材料，已和值班老师说好放在门口文件袋里。',
      contact: '陈夏新 13800000001',
      images: ['/media/docs.png'],
      status: 'COMPLETED',
      publisherId: 'u_chen',
      runnerId: 'u_wang',
      createdAt: iso(60 * 26, now),
      acceptedAt: iso(60 * 25 + 40, now),
      completedAt: iso(60 * 24 + 50, now)
    }),
    order(now, {
      id: 'o_seed_own_cancelled',
      orderNo: 'PT' + day + '-0004',
      type: 'OTHER',
      pickup: '打印店',
      destination: '3 号宿舍楼 502',
      reward: 4,
      note: '帮忙打印两份实验报告，后来自己顺路取了，订单取消。',
      contact: '陈夏新 13800000001',
      status: 'CANCELLED',
      publisherId: 'u_chen',
      createdAt: iso(60 * 48, now),
      cancelledAt: iso(60 * 47 + 50, now)
    }),
    order(now, {
      id: 'o_seed_hall_parcel',
      orderNo: 'PT' + day + '-0005',
      type: 'PARCEL',
      pickup: '东区菜鸟驿站',
      destination: '6 号宿舍楼 204',
      reward: 5,
      note: '中通快递，取件码 3-2-1108，小件，一个人可以拿。',
      contact: '林小雨 13800001122',
      images: ['/media/parcel.png'],
      status: 'PENDING',
      publisherId: 'u_lin',
      createdAt: iso(14, now)
    }),
    order(now, {
      id: 'o_seed_hall_drinks',
      orderNo: 'PT' + day + '-0006',
      type: 'BUY',
      pickup: '校门口蜜雪冰城',
      destination: '图书馆二楼',
      reward: 7.5,
      note: '两杯柠檬水，少冰。排队时间可能有点长，接单前可以掂量一下。',
      contact: '王浩 13800002233',
      images: ['/media/drinks.png'],
      status: 'PENDING',
      publisherId: 'u_wang',
      createdAt: iso(32, now)
    }),
    order(now, {
      id: 'o_seed_hall_docs',
      orderNo: 'PT' + day + '-0007',
      type: 'OTHER',
      pickup: '行政楼一楼',
      destination: '教学楼 B203',
      reward: 10,
      note: '一份盖章材料送到 B203 办公室，送到后拍照确认。',
      contact: '赵敏 13800003344',
      images: ['/media/docs.png'],
      status: 'PENDING',
      publisherId: 'u_zhao',
      createdAt: iso(48, now)
    }),
    order(now, {
      id: 'o_seed_hall_deliver',
      orderNo: 'PT' + day + '-0008',
      type: 'DELIVER',
      pickup: '东区操场看台',
      destination: '4 号宿舍楼 308',
      reward: 6,
      note: '一副羽毛球拍和一本教材，装在黑色袋子里。',
      contact: '周子昂 13800004455',
      status: 'PENDING',
      publisherId: 'u_zhou',
      createdAt: iso(65, now)
    })
  ];

  const notifications = [
    {
      id: 'n_seed_accept',
      userId: 'u_chen',
      orderId: 'o_seed_own_ongoing',
      type: 'ORDER_ACCEPTED',
      text: '周子昂 接下了你的订单「代取快递｜东区菜鸟驿站 → 3 号宿舍楼 502」。',
      read: false,
      createdAt: iso(38, now)
    },
    {
      id: 'n_seed_done',
      userId: 'u_chen',
      orderId: 'o_seed_own_done',
      type: 'ORDER_COMPLETED',
      text: '王浩 已完成你的订单「代送物品｜行政楼一楼值班室 → 教学楼 B203」。',
      read: true,
      createdAt: iso(60 * 24 + 50, now)
    }
  ];

  return {
    version: 1,
    seededAt: now.toISOString(),
    users: users,
    orders: orders,
    notifications: notifications
  };
}

module.exports = { createSeed };
