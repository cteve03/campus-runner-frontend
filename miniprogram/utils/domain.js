/**
 * 橙风跑腿 · 领域契约
 * 前端（原生小程序 / H5 调试版）与 Mock API 共用同一份类型、状态、动作和校验规则。
 * 使用 UMD 包装：小程序里通过 require 引入，H5 里挂到 window.ErrandDomain，Node 测试里直接 require。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ErrandDomain = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TYPE_META = {
    PARCEL: {
      label: '代取快递',
      short: '取快递',
      desc: '驿站快递柜→宿舍',
      emoji: '📦',
      tone: 'parcel'
    },
    BUY: {
      label: '代买餐饮',
      short: '带饭',
      desc: '食堂奶茶→教室宿舍',
      emoji: '🧋',
      tone: 'buy'
    },
    DELIVER: {
      label: '代送物品',
      short: '送东西',
      desc: '文件、钥匙、球拍',
      emoji: '🎒',
      tone: 'deliver'
    },
    OTHER: {
      label: '其他代办',
      short: '代办',
      desc: '打印、排队、代办',
      emoji: '📝',
      tone: 'other'
    }
  };

  /**
   * 订单状态契约（实验四、实验五共用）：
   * PENDING 待接单 -> ONGOING 进行中 -> COMPLETED 已完成
   * PENDING 待接单 -> CANCELLED 已取消（仅发布者在待接单时取消）
   */
  var STATUS_META = {
    PENDING: {
      label: '待接单',
      tone: 'pending',
      hint: '等待跑腿员接单'
    },
    ONGOING: {
      label: '进行中',
      tone: 'ongoing',
      hint: '跑腿员正在为你服务'
    },
    COMPLETED: {
      label: '已完成',
      tone: 'completed',
      hint: '需求已完成，发布者可评价跑腿员'
    },
    CANCELLED: {
      label: '已取消',
      tone: 'cancelled',
      hint: '订单已取消'
    }
  };

  var ROLES = {
    USER: { label: '普通用户', short: '用户' },
    RUNNER: { label: '跑腿员', short: '跑腿员' }
  };

  var ALLOWED_TYPES = Object.keys(TYPE_META);
  var ALLOWED_STATUSES = Object.keys(STATUS_META);
  var ALLOWED_ROLES = Object.keys(ROLES);
  var MAX_IMAGES = 3;
  var MAX_REWARD = 200;
  var MIN_REWARD = 0.5;

  var NEXT_STATUSES = {
    PENDING: ['ONGOING', 'CANCELLED'],
    ONGOING: ['COMPLETED'],
    COMPLETED: [],
    CANCELLED: []
  };

  function typeMeta(type) {
    return TYPE_META[type] || {
      label: '其他代办',
      short: '代办',
      desc: '校园里的跑腿小事',
      emoji: '📝',
      tone: 'other'
    };
  }

  function statusMeta(status) {
    return STATUS_META[status] || {
      label: '未知状态',
      tone: 'cancelled',
      hint: '状态异常，请刷新页面'
    };
  }

  function roleMeta(role) {
    return ROLES[role] || ROLES.USER;
  }

  function cleanText(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function cleanMultiline(value) {
    return String(value == null ? '' : value)
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  function buildOrderTitle(input) {
    var type = typeMeta(input && input.type);
    var pickup = cleanText(input && input.pickup) || '待填写';
    var destination = cleanText(input && input.destination) || '待填写';
    return type.label + '｜' + pickup + ' → ' + destination;
  }

  /**
   * 表单草稿校验。前端即时校验和 Mock API 服务端校验都调用这一份函数，
   * 返回 { valid, errors, value }；errors 是 { 字段名: 中文提示 }。
   */
  function validateDraft(input) {
    var source = input || {};
    var errors = {};
    var type = String(source.type || '').toUpperCase();
    var pickup = cleanText(source.pickup);
    var destination = cleanText(source.destination);
    var rewardRaw = String(source.reward == null ? '' : source.reward).trim();
    var contact = cleanText(source.contact);
    var note = cleanMultiline(source.note);
    var images = Array.isArray(source.images) ? source.images.filter(function (item) {
      return typeof item === 'string' && item.trim();
    }) : [];
    var reward = Number(rewardRaw);

    if (ALLOWED_TYPES.indexOf(type) === -1) {
      errors.type = '请选择需求类型';
    }
    if (pickup.length < 2) {
      errors.pickup = '请填写取件地点（至少 2 个字）';
    } else if (pickup.length > 40) {
      errors.pickup = '取件地点不能超过 40 个字';
    }
    if (destination.length < 2) {
      errors.destination = '请填写送达地点（至少 2 个字）';
    } else if (destination.length > 40) {
      errors.destination = '送达地点不能超过 40 个字';
    }
    if (!/^\d+(\.\d{1,2})?$/.test(rewardRaw) || !isFinite(reward)) {
      errors.reward = '酬劳请填写数字，最多保留两位小数';
    } else if (reward < MIN_REWARD || reward > MAX_REWARD) {
      errors.reward = '酬劳需在 ' + MIN_REWARD + '~' + MAX_REWARD + ' 元之间';
    }
    if (contact.length < 5) {
      errors.contact = '请填写联系方式（手机号或微信号）';
    } else if (contact.length > 30) {
      errors.contact = '联系方式不能超过 30 个字';
    }
    if (note.length > 120) {
      errors.note = '备注不能超过 120 个字';
    }
    if (images.length > MAX_IMAGES) {
      errors.images = '最多上传 ' + MAX_IMAGES + ' 张图片';
    }

    return {
      valid: Object.keys(errors).length === 0,
      errors: errors,
      value: {
        type: type,
        pickup: pickup,
        destination: destination,
        reward: Math.round(reward * 100) / 100,
        contact: contact,
        note: note,
        images: images
      }
    };
  }

  function hasReviewed(order, userId) {
    var reviews = order && Array.isArray(order.reviews) ? order.reviews : [];
    return reviews.some(function (review) {
      return review && review.userId === userId;
    });
  }

  function isParticipant(order, userId) {
    if (!order || !userId) return false;
    return order.publisherId === userId || order.runnerId === userId;
  }

  /**
   * 「角色 + 状态」共同决定按钮，规则集中在这一处，列表卡片和详情底部操作栏共用。
   */
  function getOrderActions(order, context) {
    var actions = [];
    if (!order || !context) return actions;
    var userId = context.userId;
    var role = context.role;
    var isPublisher = order.publisherId === userId;
    var isRunner = order.runnerId === userId;

    if (role === 'RUNNER') {
      if (order.status === 'PENDING' && !isPublisher) {
        actions.push({ key: 'accept', label: '立即接单', variant: 'primary' });
      }
      if (order.status === 'ONGOING' && isRunner) {
        actions.push({ key: 'complete', label: '标记完成', variant: 'primary' });
      }
    } else {
      if (order.status === 'PENDING' && isPublisher) {
        actions.push({ key: 'cancel', label: '取消订单', variant: 'danger' });
      }
    }

    // 评价只属于订单发布者：跑腿员不能评价需求或发布者。
    if (order.status === 'COMPLETED' && isPublisher && !hasReviewed(order, userId)) {
      actions.push({ key: 'review', label: '评价跑腿员', variant: 'primary' });
    }
    return actions;
  }

  function buildTimeline(order) {
    var steps = [];
    if (!order) return steps;
    steps.push({
      key: 'PENDING',
      label: '发布需求',
      desc: '需求已发布，等待跑腿员接单',
      time: formatDateTime(order.createdAt),
      done: true,
      tone: 'done'
    });
    if (order.status === 'CANCELLED') {
      steps.push({
        key: 'CANCELLED',
        label: '订单已取消',
        desc: '发布者在待接单阶段取消了需求',
        time: formatDateTime(order.cancelledAt),
        done: true,
        tone: 'cancelled'
      });
      return steps;
    }
    steps.push({
      key: 'ONGOING',
      label: order.acceptedAt ? '跑腿员已接单' : '等待接单',
      desc: order.acceptedAt
        ? (order.runnerName || '跑腿员') + ' 已接单，正在处理中'
        : '接单后会第一时间通知你',
      time: formatDateTime(order.acceptedAt),
      done: !!order.acceptedAt,
      tone: order.acceptedAt ? 'done' : 'waiting'
    });
    steps.push({
      key: 'COMPLETED',
      label: order.status === 'COMPLETED' ? '需求已完成' : '等待送达',
      desc: order.status === 'COMPLETED'
        ? '物品或任务已交付，发布者可以评价跑腿员'
        : '跑腿员送达后，由跑腿员标记完成',
      time: formatDateTime(order.completedAt),
      done: order.status === 'COMPLETED',
      tone: order.status === 'COMPLETED' ? 'done' : 'waiting'
    });
    return steps;
  }

  function decimal(value) {
    var number = Number(value);
    if (!isFinite(number)) return '0.00';
    return number.toFixed(2);
  }

  function formatMoney(value) {
    return '¥' + decimal(value);
  }

  function pad(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function formatDateTime(value) {
    if (!value) return '';
    var date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return '';
    var now = new Date();
    var datePart = pad(date.getMonth() + 1) + '月' + pad(date.getDate()) + '日';
    if (date.getFullYear() !== now.getFullYear()) {
      datePart = date.getFullYear() + '年' + datePart;
    }
    return datePart + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  /**
   * 给页面和自定义组件使用的展示对象：保留原始字段，同时补充标签、动作、时间线和金额。
   */
  function decorateOrder(order, context) {
    if (!order) return null;
    var safe = Object.assign({}, order, {
      reviews: Array.isArray(order.reviews) ? order.reviews : []
    });
    var type = typeMeta(safe.type);
    var status = statusMeta(safe.status);
    var ctx = context || { userId: '', role: 'USER' };
    return Object.assign(safe, {
      typeLabel: type.label,
      typeShort: type.short,
      typeEmoji: type.emoji,
      typeTone: type.tone,
      statusLabel: status.label,
      statusTone: status.tone,
      statusHint: status.hint,
      rewardText: decimal(safe.reward),
      moneyText: formatMoney(safe.reward),
      createdText: formatDateTime(safe.createdAt),
      acceptedText: formatDateTime(safe.acceptedAt),
      completedText: formatDateTime(safe.completedAt),
      cancelledText: formatDateTime(safe.cancelledAt),
      actions: getOrderActions(safe, ctx),
      timeline: buildTimeline(safe),
      hasReviewed: hasReviewed(safe, ctx.userId),
      isPublisher: safe.publisherId === ctx.userId,
      isRunner: safe.runnerId === ctx.userId,
      viewerRole: ctx.role,
      viewerId: ctx.userId
    });
  }

  function nextStatuses(status) {
    return (NEXT_STATUSES[status] || []).slice();
  }

  function canTransition(from, to) {
    return nextStatuses(from).indexOf(to) !== -1;
  }

  return {
    TYPE_META: TYPE_META,
    STATUS_META: STATUS_META,
    ROLES: ROLES,
    ALLOWED_TYPES: ALLOWED_TYPES,
    ALLOWED_STATUSES: ALLOWED_STATUSES,
    ALLOWED_ROLES: ALLOWED_ROLES,
    NEXT_STATUSES: NEXT_STATUSES,
    MAX_IMAGES: MAX_IMAGES,
    MIN_REWARD: MIN_REWARD,
    MAX_REWARD: MAX_REWARD,
    typeMeta: typeMeta,
    statusMeta: statusMeta,
    roleMeta: roleMeta,
    cleanText: cleanText,
    buildOrderTitle: buildOrderTitle,
    validateDraft: validateDraft,
    hasReviewed: hasReviewed,
    isParticipant: isParticipant,
    getOrderActions: getOrderActions,
    buildTimeline: buildTimeline,
    formatMoney: formatMoney,
    formatDateTime: formatDateTime,
    decorateOrder: decorateOrder,
    nextStatuses: nextStatuses,
    canTransition: canTransition
  };
});
