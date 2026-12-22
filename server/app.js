'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');

const domain = require('../miniprogram/utils/domain');
const JsonStore = require('./store');
const { createSeed } = require('./seed');
const { parseMultipart } = require('./multipart');

const ROOT_DIR = path.resolve(__dirname, '..');
const WEB_DIR = path.join(ROOT_DIR, 'web');
const SEED_MEDIA_DIR = path.join(__dirname, 'seed');
const DEFAULT_DATA_DIR = path.join(__dirname, 'data');
const DOMAIN_FILE = path.join(ROOT_DIR, 'miniprogram', 'utils', 'domain.js');

const MAX_JSON_BYTES = 256 * 1024;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_UPLOAD_BYTES + 512 * 1024;
const MAX_PAGE_SIZE = 50;

const DEMO_CODE_USERS = {
  'demo:chen': 'u_chen',
  'demo:lin': 'u_lin',
  'demo:wang': 'u_wang',
  'demo:zhao': 'u_zhao',
  'demo:zhou': 'u_zhou'
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
  'access-control-max-age': '600'
};

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function apiError(status, code, message) {
  return new HttpError(status, code, message);
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, Object.assign({
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store'
  }, CORS_HEADERS));
  res.end(body);
}

function sendOk(res, data, status) {
  sendJson(res, status || 200, { code: 0, message: 'ok', data: data });
}

function sendError(res, status, code, message) {
  sendJson(res, status, { code: code, message: message });
}

function readRawBody(req, limit) {
  return new Promise(function (resolve, reject) {
    const chunks = [];
    let size = 0;
    let failed = false;

    req.on('data', function (chunk) {
      if (failed) return;
      size += chunk.length;
      if (size > limit) {
        failed = true;
        reject(apiError(413, 'PAYLOAD_TOO_LARGE', '请求内容过大'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', function () {
      if (!failed) resolve(Buffer.concat(chunks));
    });
    req.on('error', function (error) {
      if (!failed) reject(error);
    });
  });
}

async function readJsonBody(req) {
  const raw = await readRawBody(req, MAX_JSON_BYTES);
  if (!raw.length) return {};
  try {
    const parsed = JSON.parse(raw.toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) {
    throw apiError(400, 'BAD_JSON', '请求内容不是合法的 JSON');
  }
}

function parsePositiveInt(value, fallback) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) return fallback;
  return number;
}

function pad(value, length) {
  return String(value).padStart(length, '0');
}

function centsToYuan(value) {
  return Math.round(Number(value) * 100) / 100;
}

function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  const head = buffer.subarray(0, 12).toString('ascii');
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) {
    return { ext: 'gif', mime: 'image/gif' };
  }
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function mimeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function safeResolve(baseDir, relative) {
  let decoded;
  try {
    decoded = decodeURIComponent(relative);
  } catch (error) {
    return null;
  }
  const filePath = path.resolve(baseDir, '.' + path.sep + decoded.replace(/^[/\\]+/, ''));
  const base = path.resolve(baseDir);
  if (filePath !== base && !filePath.startsWith(base + path.sep)) return null;
  return filePath;
}

function serveFile(req, res, filePath) {
  if (!filePath) {
    res.writeHead(404, Object.assign({ 'content-type': 'text/plain; charset=utf-8' }, CORS_HEADERS));
    res.end('Not Found');
    return;
  }
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (error) {
    stat = null;
  }
  if (!stat || !stat.isFile()) {
    res.writeHead(404, Object.assign({ 'content-type': 'text/plain; charset=utf-8' }, CORS_HEADERS));
    res.end('Not Found');
    return;
  }
  res.writeHead(200, Object.assign({
    'content-type': mimeFor(filePath),
    'content-length': stat.size,
    'cache-control': 'no-store'
  }, CORS_HEADERS));
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

function createApp(options) {
  const settings = options || {};
  const dataDir = settings.dataDir || DEFAULT_DATA_DIR;
  const dataFile = settings.dataFile || path.join(dataDir, 'store.json');
  const uploadDir = settings.uploadDir || path.join(dataDir, 'uploads');
  const quiet = !!settings.quiet;

  fs.mkdirSync(uploadDir, { recursive: true });
  const store = new JsonStore({
    dataFile: dataFile,
    seedFactory: function () { return createSeed(new Date()); }
  });
  const data = store.load();
  const sessions = new Map();

  function log() {
    if (!quiet) console.log.apply(console, arguments);
  }

  function findUser(userId) {
    return data.users.find(function (user) { return user.id === userId; }) || null;
  }

  function publicUser(user) {
    if (!user) return null;
    return {
      id: user.id,
      nickname: user.nickname,
      studentNo: user.studentNo || '',
      college: user.college || '',
      avatarEmoji: user.avatarEmoji || '🙂',
      role: user.role
    };
  }

  function requestOrigin(req) {
    const forwarded = req.headers['x-forwarded-proto'];
    const protocol = forwarded ? String(forwarded).split(',')[0].trim() : 'http';
    const host = req.headers.host || '127.0.0.1:3000';
    return protocol + '://' + host;
  }

  function assetUrl(origin, value) {
    if (!value) return '';
    if (/^https?:\/\//i.test(value)) return value;
    return origin + (value.charAt(0) === '/' ? value : '/' + value);
  }

  function serializeOrder(record, viewer, origin, withContact) {
    const publisher = findUser(record.publisherId);
    const runner = record.runnerId ? findUser(record.runnerId) : null;
    const participant = viewer ? domain.isParticipant(record, viewer.id) : false;
    const showContact = !!withContact && participant;
    const type = domain.typeMeta(record.type);
    const status = domain.statusMeta(record.status);
    return {
      id: record.id,
      orderNo: record.orderNo,
      type: record.type,
      typeLabel: type.label,
      typeShort: type.short,
      typeEmoji: type.emoji,
      typeTone: type.tone,
      title: record.title,
      pickup: record.pickup,
      destination: record.destination,
      reward: centsToYuan(record.reward),
      note: record.note || '',
      images: (record.images || []).map(function (item) { return assetUrl(origin, item); }),
      status: record.status,
      statusLabel: status.label,
      statusTone: status.tone,
      publisherId: record.publisherId,
      publisherName: publisher ? publisher.nickname : '同学',
      publisherAvatar: publisher ? (publisher.avatarEmoji || '🙂') : '🙂',
      publisherCollege: publisher ? (publisher.college || '') : '',
      runnerId: record.runnerId || null,
      runnerName: runner ? runner.nickname : '',
      runnerAvatar: runner ? (runner.avatarEmoji || '🏃') : '',
      createdAt: record.createdAt,
      acceptedAt: record.acceptedAt || null,
      completedAt: record.completedAt || null,
      cancelledAt: record.cancelledAt || null,
      reviews: Array.isArray(record.reviews) ? record.reviews : [],
      contact: showContact ? (record.contact || '') : '',
      contactHidden: !showContact
    };
  }

  function buildSummary(user) {
    const published = data.orders.filter(function (order) { return order.publisherId === user.id; });
    const accepted = data.orders.filter(function (order) { return order.runnerId === user.id; });
    const participated = data.orders.filter(function (order) {
      return order.publisherId === user.id || order.runnerId === user.id;
    });
    return {
      publishedCount: published.length,
      acceptedCount: accepted.length,
      completedCount: participated.filter(function (order) { return order.status === 'COMPLETED'; }).length,
      publishedPendingCount: published.filter(function (order) { return order.status === 'PENDING'; }).length,
      publishedOngoingCount: published.filter(function (order) { return order.status === 'ONGOING'; }).length,
      acceptedOngoingCount: accepted.filter(function (order) { return order.status === 'ONGOING'; }).length,
      pendingHallCount: data.orders.filter(function (order) {
        return order.status === 'PENDING' && order.publisherId !== user.id;
      }).length,
      unreadCount: data.notifications.filter(function (item) {
        return item.userId === user.id && !item.read;
      }).length
    };
  }

  function notify(userId, order, type, text) {
    if (!userId) return;
    data.notifications.unshift({
      id: 'n_' + crypto.randomBytes(6).toString('hex'),
      userId: userId,
      orderId: order.id,
      type: type,
      text: text,
      read: false,
      createdAt: new Date().toISOString()
    });
  }

  function requireUser(req) {
    const header = req.headers.authorization || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) throw apiError(401, 'UNAUTHORIZED', '请先登录');
    const userId = sessions.get(match[1]);
    const user = userId ? findUser(userId) : null;
    if (!user) throw apiError(401, 'UNAUTHORIZED', '登录已过期，请重新登录');
    return user;
  }

  function issueToken(userId) {
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, userId);
    return token;
  }

  function generateOrderNo() {
    const now = new Date();
    const head = 'PT' + now.getFullYear() + pad(now.getMonth() + 1, 2) + pad(now.getDate(), 2) + '-';
    let max = 0;
    data.orders.forEach(function (order) {
      if (order.orderNo && order.orderNo.indexOf(head) === 0) {
        const value = Number(order.orderNo.slice(head.length));
        if (Number.isFinite(value) && value > max) max = value;
      }
    });
    return head + pad(max + 1, 4);
  }

  function normalizeImageRef(value) {
    if (typeof value !== 'string' || !value.trim()) {
      throw apiError(400, 'VALIDATION_ERROR', '图片地址不合法');
    }
    let pathname;
    try {
      pathname = new URL(value.trim(), 'http://localhost').pathname;
    } catch (error) {
      throw apiError(400, 'VALIDATION_ERROR', '图片地址不合法');
    }
    if (!/^\/uploads\/[A-Za-z0-9._-]+$/.test(pathname) && !/^\/media\/[A-Za-z0-9._-]+$/.test(pathname)) {
      throw apiError(400, 'VALIDATION_ERROR', '图片地址不合法');
    }
    const baseName = path.basename(pathname);
    const diskDir = pathname.indexOf('/uploads/') === 0 ? uploadDir : SEED_MEDIA_DIR;
    if (!fs.existsSync(path.join(diskDir, baseName))) {
      throw apiError(400, 'VALIDATION_ERROR', '图片不存在或已失效');
    }
    return pathname;
  }

  function normalizeStatusFilter(value) {
    if (!value) return '';
    const status = String(value).toUpperCase();
    if (domain.ALLOWED_STATUSES.indexOf(status) === -1) {
      throw apiError(400, 'VALIDATION_ERROR', '订单状态参数不合法');
    }
    return status;
  }

  function findOrder(orderId) {
    return data.orders.find(function (order) { return order.id === orderId; }) || null;
  }

  function notificationPayload(item) {
    const order = findOrder(item.orderId);
    return {
      id: item.id,
      orderId: item.orderId,
      type: item.type,
      text: item.text,
      read: !!item.read,
      createdAt: item.createdAt,
      orderTitle: order ? order.title : '',
      orderStatus: order ? order.status : ''
    };
  }

  async function handleApi(req, res, url, origin) {
    const method = req.method;
    const pathname = url.pathname;

    if (pathname === '/api/health' && method === 'GET') {
      sendOk(res, {
        name: 'chengfeng-runner-mock',
        time: new Date().toISOString(),
        contracts: {
          types: domain.ALLOWED_TYPES,
          statuses: domain.ALLOWED_STATUSES,
          roles: domain.ALLOWED_ROLES
        }
      });
      return;
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const code = String(body.code || '');
      const demoUserId = DEMO_CODE_USERS[code];
      const user = (demoUserId && findUser(demoUserId)) || findUser('u_chen');
      if (!user) throw apiError(500, 'NO_DEMO_USER', '演示账号未初始化');
      const token = issueToken(user.id);
      sendOk(res, {
        token: token,
        user: publicUser(user),
        summary: buildSummary(user)
      });
      return;
    }

    const user = requireUser(req);

    if (pathname === '/api/auth/me' && method === 'GET') {
      sendOk(res, { user: publicUser(user), summary: buildSummary(user) });
      return;
    }

    if (pathname === '/api/auth/role' && method === 'PATCH') {
      const body = await readJsonBody(req);
      const role = String(body.role || '').toUpperCase();
      if (domain.ALLOWED_ROLES.indexOf(role) === -1) {
        throw apiError(400, 'VALIDATION_ERROR', '角色只能是 USER 或 RUNNER');
      }
      user.role = role;
      store.save();
      sendOk(res, { user: publicUser(user), summary: buildSummary(user) });
      return;
    }

    if (pathname === '/api/orders' && method === 'GET') {
      const scope = url.searchParams.get('scope') || 'published';
      const statusFilter = normalizeStatusFilter(url.searchParams.get('status') || '');
      const keyword = String(url.searchParams.get('q') || '').trim().toLowerCase();
      const page = parsePositiveInt(url.searchParams.get('page'), 1);
      const pageSize = Math.min(MAX_PAGE_SIZE, parsePositiveInt(url.searchParams.get('pageSize'), 10));

      let list;
      if (scope === 'hall') {
        list = data.orders.filter(function (order) {
          return order.status === 'PENDING' && order.publisherId !== user.id;
        });
      } else if (scope === 'accepted') {
        list = data.orders.filter(function (order) { return order.runnerId === user.id; });
      } else if (scope === 'published') {
        list = data.orders.filter(function (order) { return order.publisherId === user.id; });
      } else {
        throw apiError(400, 'VALIDATION_ERROR', 'scope 只能是 published、accepted 或 hall');
      }

      if (statusFilter) {
        list = list.filter(function (order) { return order.status === statusFilter; });
      }
      if (keyword) {
        list = list.filter(function (order) {
          const publisher = findUser(order.publisherId);
          return [
            order.title,
            order.pickup,
            order.destination,
            order.note,
            domain.typeMeta(order.type).label,
            publisher ? publisher.nickname : ''
          ].some(function (text) { return String(text || '').toLowerCase().includes(keyword); });
        });
      }

      list = list.slice().sort(function (a, b) {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      const total = list.length;
      const start = (page - 1) * pageSize;
      const items = list.slice(start, start + pageSize).map(function (order) {
        return serializeOrder(order, user, origin, false);
      });
      sendOk(res, {
        items: items,
        total: total,
        page: page,
        pageSize: pageSize,
        hasMore: start + items.length < total
      });
      return;
    }

    if (pathname === '/api/orders' && method === 'POST') {
      const body = await readJsonBody(req);
      const checked = domain.validateDraft(body);
      if (!checked.valid) {
        const firstError = Object.keys(checked.errors).map(function (key) { return checked.errors[key]; })[0];
        throw apiError(400, 'VALIDATION_ERROR', firstError || '表单校验失败');
      }
      const images = checked.value.images.map(normalizeImageRef);
      const now = new Date().toISOString();
      const record = {
        id: 'o_' + crypto.randomBytes(6).toString('hex'),
        orderNo: generateOrderNo(),
        type: checked.value.type,
        pickup: checked.value.pickup,
        destination: checked.value.destination,
        reward: checked.value.reward,
        note: checked.value.note,
        images: images,
        contact: checked.value.contact,
        status: 'PENDING',
        publisherId: user.id,
        runnerId: null,
        createdAt: now,
        acceptedAt: null,
        completedAt: null,
        cancelledAt: null,
        reviews: []
      };
      record.title = domain.buildOrderTitle(record);
      data.orders.unshift(record);
      store.save();
      sendOk(res, serializeOrder(record, user, origin, true), 201);
      return;
    }

    const actionMatch = pathname.match(/^\/api\/orders\/([^/]+)\/(accept|complete|cancel|review)$/);
    if (actionMatch && method === 'POST') {
      const orderId = decodeURIComponent(actionMatch[1]);
      const action = actionMatch[2];
      const order = findOrder(orderId);
      if (!order) throw apiError(404, 'ORDER_NOT_FOUND', '订单不存在');
      const now = new Date().toISOString();

      if (action === 'accept') {
        if (user.role !== 'RUNNER') {
          throw apiError(403, 'FORBIDDEN_ROLE', '只有跑腿员可以接单，请先切换身份');
        }
        if (order.publisherId === user.id) {
          throw apiError(403, 'OWN_ORDER', '不能接自己发布的订单');
        }
        if (order.status !== 'PENDING') {
          throw apiError(409, 'ORDER_STATE_CONFLICT', '订单已被接单或已取消，请刷新');
        }
        order.runnerId = user.id;
        order.status = 'ONGOING';
        order.acceptedAt = now;
        notify(order.publisherId, order, 'ORDER_ACCEPTED', user.nickname + ' 接下了你的订单「' + order.title + '」。');
        store.save();
        sendOk(res, serializeOrder(order, user, origin, true));
        return;
      }

      if (action === 'complete') {
        if (user.role !== 'RUNNER') {
          throw apiError(403, 'FORBIDDEN_ROLE', '只有跑腿员可以标记完成');
        }
        if (order.runnerId !== user.id) {
          throw apiError(403, 'FORBIDDEN_RUNNER', '只有接单的跑腿员可以标记完成');
        }
        if (order.status !== 'ONGOING') {
          throw apiError(409, 'ORDER_STATE_CONFLICT', '只有进行中的订单可以标记完成');
        }
        order.status = 'COMPLETED';
        order.completedAt = now;
        notify(order.publisherId, order, 'ORDER_COMPLETED', user.nickname + ' 已完成你的订单「' + order.title + '」。');
        store.save();
        sendOk(res, serializeOrder(order, user, origin, true));
        return;
      }

      if (action === 'cancel') {
        if (order.publisherId !== user.id) {
          throw apiError(403, 'FORBIDDEN_PUBLISHER', '只有发布者可以取消订单');
        }
        if (order.status !== 'PENDING') {
          throw apiError(409, 'ORDER_STATE_CONFLICT', '只有待接单的订单可以取消');
        }
        order.status = 'CANCELLED';
        order.cancelledAt = now;
        store.save();
        sendOk(res, serializeOrder(order, user, origin, true));
        return;
      }

      if (action === 'review') {
        if (order.status !== 'COMPLETED') {
          throw apiError(409, 'ORDER_STATE_CONFLICT', '只有已完成的订单可以评价');
        }
        if (order.publisherId !== user.id) {
          throw apiError(403, 'FORBIDDEN_PUBLISHER', '只有订单发布者可以评价跑腿员');
        }
        if (domain.hasReviewed(order, user.id)) {
          throw apiError(409, 'ALREADY_REVIEWED', '你已经评价过这个订单了');
        }
        const body = await readJsonBody(req);
        const score = Number(body.score);
        const comment = domain.cleanText(body.comment || '').slice(0, 200);
        if (!Number.isInteger(score) || score < 1 || score > 5) {
          throw apiError(400, 'VALIDATION_ERROR', '评分必须是 1~5 的整数');
        }
        if (String(body.comment || '').length > 200) {
          throw apiError(400, 'VALIDATION_ERROR', '评价内容不能超过 200 个字');
        }
        if (!Array.isArray(order.reviews)) order.reviews = [];
        order.reviews.push({
          id: 'r_' + crypto.randomBytes(5).toString('hex'),
          orderId: order.id,
          userId: user.id,
          nickname: user.nickname,
          role: 'USER',
          score: score,
          comment: comment,
          createdAt: now
        });
        notify(order.runnerId, order, 'ORDER_REVIEWED', user.nickname + ' 评价了你的跑腿服务「' + order.title + '」。');
        store.save();
        sendOk(res, serializeOrder(order, user, origin, true));
        return;
      }
    }

    const detailMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
    if (detailMatch && method === 'GET') {
      const order = findOrder(decodeURIComponent(detailMatch[1]));
      if (!order) throw apiError(404, 'ORDER_NOT_FOUND', '订单不存在');
      sendOk(res, serializeOrder(order, user, origin, true));
      return;
    }

    if (pathname === '/api/notifications' && method === 'GET') {
      const page = parsePositiveInt(url.searchParams.get('page'), 1);
      const pageSize = Math.min(MAX_PAGE_SIZE, parsePositiveInt(url.searchParams.get('pageSize'), 20));
      const list = data.notifications
        .filter(function (item) { return item.userId === user.id; })
        .slice()
        .sort(function (a, b) { return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(); });
      const start = (page - 1) * pageSize;
      const items = list.slice(start, start + pageSize).map(notificationPayload);
      sendOk(res, {
        items: items,
        total: list.length,
        page: page,
        pageSize: pageSize,
        hasMore: start + items.length < list.length,
        unreadCount: buildSummary(user).unreadCount
      });
      return;
    }

    if (pathname === '/api/notifications/read' && method === 'POST') {
      let changed = 0;
      data.notifications.forEach(function (item) {
        if (item.userId === user.id && !item.read) {
          item.read = true;
          changed += 1;
        }
      });
      if (changed) store.save();
      sendOk(res, { marked: changed, unreadCount: 0 });
      return;
    }

    if (pathname === '/api/uploads' && method === 'POST') {
      const contentType = req.headers['content-type'] || '';
      const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
      if (!contentType.toLowerCase().includes('multipart/form-data') || !boundaryMatch) {
        throw apiError(400, 'VALIDATION_ERROR', '请使用 multipart/form-data 上传图片');
      }
      const boundary = boundaryMatch[1] || boundaryMatch[2];
      const raw = await readRawBody(req, MAX_MULTIPART_BYTES);
      const parts = parseMultipart(raw, boundary);
      const part = parts.find(function (item) { return item.field === 'file' && item.filename; }) ||
        parts.find(function (item) { return item.filename; });
      if (!part) throw apiError(400, 'VALIDATION_ERROR', '没有找到要上传的图片文件');
      if (!part.data.length) throw apiError(400, 'VALIDATION_ERROR', '图片内容为空');
      if (part.data.length > MAX_UPLOAD_BYTES) throw apiError(413, 'FILE_TOO_LARGE', '单张图片不能超过 5MB');
      const sniffed = sniffImage(part.data);
      if (!sniffed) throw apiError(400, 'UNSUPPORTED_IMAGE', '只支持 JPG、PNG、GIF、WEBP 图片');
      const fileName = 'img_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex') + '.' + sniffed.ext;
      fs.writeFileSync(path.join(uploadDir, fileName), part.data);
      const record = '/uploads/' + fileName;
      sendOk(res, {
        path: record,
        url: assetUrl(origin, record),
        name: part.filename,
        size: part.data.length,
        contentType: sniffed.mime
      });
      return;
    }

    throw apiError(404, 'API_NOT_FOUND', '接口不存在');
  }

  const server = http.createServer(async function (req, res) {
    const startedAt = Date.now();
    const url = new URL(req.url, 'http://localhost');
    const origin = requestOrigin(req);

    res.on('finish', function () {
      if (!quiet) {
        log(req.method + ' ' + url.pathname + ' -> ' + res.statusCode + ' (' + (Date.now() - startedAt) + 'ms)');
      }
    });

    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    try {
      if (url.pathname === '/api' || url.pathname.indexOf('/api/') === 0) {
        await handleApi(req, res, url, origin);
        return;
      }

      if (url.pathname === '/' || url.pathname === '/web') {
        res.writeHead(302, { location: '/web/' });
        res.end();
        return;
      }
      if (url.pathname === '/web/') {
        serveFile(req, res, path.join(WEB_DIR, 'index.html'));
        return;
      }
      if (url.pathname.indexOf('/web/') === 0) {
        serveFile(req, res, safeResolve(WEB_DIR, url.pathname.slice('/web/'.length)));
        return;
      }
      if (url.pathname === '/shared/domain.js') {
        serveFile(req, res, DOMAIN_FILE);
        return;
      }
      if (url.pathname.indexOf('/media/') === 0) {
        serveFile(req, res, safeResolve(SEED_MEDIA_DIR, url.pathname.slice('/media/'.length)));
        return;
      }
      if (url.pathname.indexOf('/uploads/') === 0) {
        serveFile(req, res, safeResolve(uploadDir, url.pathname.slice('/uploads/'.length)));
        return;
      }
      if (url.pathname === '/favicon.ico') {
        res.writeHead(204, CORS_HEADERS);
        res.end();
        return;
      }

      res.writeHead(404, Object.assign({ 'content-type': 'text/plain; charset=utf-8' }, CORS_HEADERS));
      res.end('Not Found');
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (error instanceof HttpError) {
        sendError(res, error.status, error.code, error.message);
        return;
      }
      if (!quiet) console.error(error);
      sendError(res, 500, 'INTERNAL_ERROR', '服务器开小差了，请稍后再试');
    }
  });

  server.app = {
    store: store,
    data: data,
    sessions: sessions,
    uploadDir: uploadDir,
    dataFile: dataFile,
    seedMediaDir: SEED_MEDIA_DIR
  };

  return server;
}

module.exports = { createApp, HttpError };
