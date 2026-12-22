#!/usr/bin/env node
/**
 * H5 调试版端到端验证 + 报告截图脚本。
 * 启动一个使用临时数据目录的独立 Mock API，按真实用户路径操作：
 * 浏览首页 → 查看订单/空态 → 切换跑腿员 → 接单大厅 → 接单 → 标记完成
 * → 确认跑腿员不能评价 → 切回普通用户 → 发布者评价跑腿员 → 发布带图片的需求 → 查看进度 → 消息全部已读。
 * 产物：提交材料/images/图4...图14、docs/evidence/e2e-result.json。
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const IMAGE_DIR = path.join(ROOT, '提交材料', 'images');
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence');
fs.mkdirSync(IMAGE_DIR, { recursive: true });
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
].filter(Boolean);
const executablePath = chromeCandidates.find((candidate) => fs.existsSync(candidate));
if (!executablePath) {
  console.error('未找到 Chrome / Edge 可执行文件，可通过 CHROME_PATH 指定。');
  process.exit(2);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 15000);
  while (Date.now() < deadline) {
    try {
      const response = await fetch(baseUrl + '/api/health');
      if (response.ok) return;
    } catch (error) {
      // 继续等待
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('Mock API 启动超时');
}

const checks = [];
function check(name, condition, detail) {
  if (!condition) throw new Error('断言失败：' + name + (detail ? '：' + detail : ''));
  checks.push({ name, ok: true });
  console.log('  ✓ ' + name);
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chengfeng-e2e-'));
const port = await freePort();
const baseUrl = 'http://127.0.0.1:' + port;
const serverLog = [];
const serverProcess = spawn(process.execPath, ['server/index.js'], {
  cwd: ROOT,
  env: Object.assign({}, process.env, { PORT: String(port), DATA_DIR: tempDir }),
  stdio: ['ignore', 'pipe', 'pipe']
});
serverProcess.stdout.on('data', (chunk) => serverLog.push(chunk.toString()));
serverProcess.stderr.on('data', (chunk) => serverLog.push(chunk.toString()));

let browser = null;
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
const startedAt = Date.now();

async function toastGone(page) {
  await page.waitForFunction(() => !document.querySelector('.toast.show'), null, { timeout: 5000 }).catch(() => {});
}

async function screenshot(page, name, options) {
  const opts = options || {};
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(IMAGE_DIR, name), fullPage: false });
  console.log('  截图：' + name + ' (' + opts.note + ')');
}

async function screenshotTall(page, name, maxHeight, options) {
  const opts = options || {};
  const original = page.viewportSize();
  const contentHeight = await page.evaluate(() => document.getElementById('app-main').scrollHeight + 150);
  const height = Math.min(maxHeight, Math.max(844, contentHeight));
  await page.setViewportSize({ width: original.width, height });
  await page.evaluate(() => {
    const main = document.getElementById('app-main');
    if (main) main.scrollTop = 0;
  });
  await page.waitForTimeout(350);
  await screenshot(page, name, opts);
  await page.setViewportSize({ width: original.width, height: original.height });
  await page.waitForTimeout(150);
}

try {
  await waitForHealth(baseUrl);
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none']
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN'
  });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => failedRequests.push(request.url() + ' :: ' + (request.failure() && request.failure().errorText)));

  console.log('1. 首页');
  await page.goto(baseUrl + '/web/', { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="home-publish-btn"]');
  check('自动登录后进入普通用户首页', (await page.locator('.role-pill').innerText()).includes('普通用户'));
  check('首页展示四个需求类型入口', (await page.locator('.type-card').count()) === 4);
  check('首页展示进行中订单', (await page.locator('[data-testid="home-order-card"]').count()) >= 1);
  await toastGone(page);
  await screenshot(page, '图4-首页.png', { note: '首页 · 普通用户' });

  console.log('2. 我的订单（我发布的）');
  await page.locator('[data-testid="tab-orders"]').click();
  await page.waitForSelector('[data-testid="orders-order-card"]');
  check('订单列表默认展示我发布的需求', (await page.locator('[data-testid="orders-order-card"]').count()) >= 4);
  check('待接单订单显示取消按钮', (await page.locator('[data-testid="order-action-cancel"]').count()) >= 1);
  check('进行中订单提供查看详情入口', (await page.locator('.view-hint').count()) >= 1);
  await toastGone(page);
  await screenshot(page, '图8-我的订单-我发布的.png', { note: '我的订单 · 我发布的' });

  console.log('3. 我的订单（我接的单空态）');
  await page.locator('[data-testid="orders-scope-accepted"]').click();
  await page.waitForSelector('[data-testid="empty-state"]');
  check('未接单时展示空态与去接单大厅引导', (await page.locator('[data-testid="empty-state"]').innerText()).includes('还没有接单记录'));
  await toastGone(page);
  await screenshot(page, '图13-空态-我接的单.png', { note: '空态 · 我接的单' });

  console.log('4. 个人中心与角色切换');
  await page.locator('[data-testid="tab-profile"]').click();
  await page.waitForSelector('.profile-hero');
  check('个人中心展示全局未读数', (await page.locator('.stats-card').innerText()).includes('未读'));
  check('个人中心可切换身份', (await page.locator('[data-testid="profile-role-runner"]').count()) === 1);
  await toastGone(page);
  await screenshot(page, '图10-个人中心.png', { note: '个人中心 · 全局状态与角色切换' });

  await page.locator('[data-testid="profile-role-runner"]').click();
  await page.waitForFunction(() => {
    const badge = document.querySelector('.profile-role-badge');
    return badge && badge.innerText.includes('跑腿员');
  });
  check('切换为跑腿员成功', (await page.locator('.profile-role-badge').innerText()).includes('跑腿员'));

  console.log('5. 接单大厅（跑腿员）');
  await page.locator('[data-testid="profile-menu-hall"]').click();
  await page.waitForSelector('[data-testid="hall-order-card"]');
  const hallCount = await page.locator('[data-testid="hall-order-card"]').count();
  check('跑腿员进入接单大厅可看到待接需求', hallCount >= 4);
  check('接单大厅对跑腿员展示接单按钮', (await page.locator('[data-testid="order-action-accept"]').count()) === hallCount);
  await toastGone(page);
  await screenshot(page, '图6-接单大厅-跑腿员.png', { note: '接单大厅 · 跑腿员身份' });

  console.log('6. 需求详情（跑腿员，待接单）');
  await page.locator('[data-testid="hall-order-card"]').first().locator('.order-title').click();
  await page.waitForSelector('[data-testid="detail-status"]');
  check('跑腿员打开待接单需求详情', (await page.locator('[data-testid="detail-status"]').innerText()).includes('待接单'));
  check('详情页按角色展示立即接单按钮', (await page.locator('[data-testid="order-action-accept"]').count()) === 1);
  check('未接单时联系方式隐藏', (await page.locator('.contact-box.locked').count()) === 1);
  await toastGone(page);
  await screenshotTall(page, '图7-需求详情-跑腿员待接单.png', 1320, { note: '需求详情 · 跑腿员可接单（长图）' });

  console.log('7. 接单与订单状态流转');
  const acceptedTitle = await page.locator('.detail-title-wrap h1').innerText();
  await page.locator('[data-testid="order-action-accept"]').click();
  await page.waitForSelector('.modal-card');
  const acceptResponsePromise = page.waitForResponse((response) => response.url().includes('/accept') && response.request().method() === 'POST');
  await page.locator('[data-testid="modal-confirm"]').click();
  const acceptResponse = await acceptResponsePromise;
  check('POST /api/orders/:id/accept 返回 200', acceptResponse.status() === 200);
  await page.waitForSelector('[data-testid="detail-status"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="detail-status"]').innerText.includes('进行中'));
  check('接单后订单状态变为进行中', (await page.locator('[data-testid="detail-status"]').innerText()).includes('进行中'));
  check('接单后展示发布者联系方式', (await page.locator('.contact-box:not(.locked)').count()) === 1);
  check('接单后底部动作变为标记完成', (await page.locator('[data-testid="order-action-complete"]').count()) === 1);

  console.log('8. 我的接单（进行中）');
  await page.locator('[data-action="back"]').click();
  await page.waitForSelector('[data-testid="hall-order-card"]');
  await page.locator('[data-action="back"]').click();
  await page.waitForSelector('[data-testid="home-publish-btn"]');
  await page.locator('[data-testid="tab-orders"]').click();
  await page.waitForSelector('[data-testid="orders-order-card"]');
  await page.locator('[data-testid="orders-scope-accepted"]').click();
  await page.waitForSelector('[data-testid="orders-order-card"]');
  check('接单后“我接的单”出现该订单', (await page.locator('[data-testid="orders-order-card"]').count()) >= 1);
  check('订单标题与服务端接单结果一致', (await page.locator('[data-testid="orders-order-card"]').first().innerText()).includes(acceptedTitle.split('｜')[0]));
  check('列表卡片展示进行中状态与标记完成按钮', (await page.locator('[data-testid="order-action-complete"]').count()) === 1);
  await toastGone(page);
  await screenshot(page, '图9-我的订单-我接的单.png', { note: '我的订单 · 我接的单（进行中）' });

  console.log('9. 从列表标记完成（跑腿员不能评价发布者）');
  await page.locator('[data-testid="order-action-complete"]').first().click();
  await page.waitForSelector('.modal-card');
  const completeResponsePromise = page.waitForResponse((response) => response.url().includes('/complete') && response.request().method() === 'POST');
  await page.locator('[data-testid="modal-confirm"]').click();
  const completeResponse = await completeResponsePromise;
  check('POST /api/orders/:id/complete 返回 200', completeResponse.status() === 200);
  await page.waitForFunction(() => !document.querySelector('[data-order-action="complete"]'));
  check('完成后跑腿员端不显示评价按钮', (await page.locator('[data-testid="order-action-review"]').count()) === 0);
  await toastGone(page);

  console.log('10. 切回普通用户并发布带图需求');
  await page.locator('[data-testid="tab-profile"]').click();
  await page.waitForSelector('.profile-hero');
  await page.locator('[data-testid="profile-role-user"]').click();
  await page.waitForFunction(() => {
    const badge = document.querySelector('.profile-role-badge');
    return badge && badge.innerText.includes('普通用户');
  });
  check('切回普通用户成功', (await page.locator('.profile-role-badge').innerText()).includes('普通用户'));

  console.log('10.1 发布者评价跑腿员');
  await page.locator('[data-testid="tab-orders"]').click();
  await page.waitForSelector('[data-testid="orders-order-card"]');
  const completedSeedOrder = page.locator('.order-card').filter({ hasText: '代送物品' }).first();
  await completedSeedOrder.locator('[data-testid="order-action-review"]').click();
  await page.waitForSelector('.review-card');
  check('发布者可在已完成订单上评价跑腿员', (await page.locator('.review-card').count()) === 1);
  check('评价弹窗包含 5 颗星和输入框', (await page.locator('.review-star').count()) === 5 && (await page.locator('#review-comment').count()) === 1);
  await page.locator('.review-star').nth(3).click();
  await page.locator('#review-comment').fill('接单快，送达及时，沟通顺利');
  await page.waitForTimeout(200);
  await toastGone(page);
  await screenshot(page, '图14-评价弹窗.png', { note: '发布者评价跑腿员弹窗' });
  const reviewResponsePromise = page.waitForResponse((response) => response.url().includes('/review') && response.request().method() === 'POST');
  await page.locator('[data-testid="review-submit"]').click();
  const reviewResponse = await reviewResponsePromise;
  check('POST /api/orders/:id/review 返回 200', reviewResponse.status() === 200);
  await page.waitForSelector('.review-card', { state: 'detached' });
  await page.waitForSelector('[data-testid="orders-order-card"]');
  check('发布者评价后订单上不再显示评价按钮', (await page.locator('[data-testid="order-action-review"]').count()) === 0);
  await toastGone(page);

  console.log('10.2 发布带图需求');
  await page.locator('[data-testid="tab-home"]').click();
  await page.waitForSelector('[data-testid="home-type-PARCEL"]');
  await page.locator('[data-testid="home-type-PARCEL"]').click();
  await page.waitForSelector('[data-testid="publish-submit"]');
  await page.locator('[data-testid="input-pickup"]').fill('东区菜鸟驿站');
  await page.locator('[data-testid="input-destination"]').fill('7 号宿舍楼 401');
  await page.locator('[data-testid="reward-chip-5"]').click();
  await page.locator('[data-testid="input-note"]').fill('中通快递一件，取件码 5-1-2333，麻烦送到楼下，谢谢！');
  await page.locator('[data-testid="input-contact"]').fill('陈夏新 13800000001');
  await page.locator('[data-testid="image-input"]').setInputFiles(path.join(ROOT, 'server', 'seed', 'parcel.png'));
  await page.waitForSelector('[data-testid="publish-image-grid"] img');
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid="publish-submit"]');
    return button && !button.disabled;
  });
  check('图片上传成功并显示预览', (await page.locator('[data-testid="publish-image-grid"] img').count()) === 1);
  check('草稿表单已自动保存', (await page.evaluate(() => localStorage.getItem('cf_runner_publish_draft_v1') || '')).includes('东区菜鸟驿站'));

  const formHeight = await page.evaluate(() => Math.min(1700, document.getElementById('app-main').scrollHeight + 120));
  await page.setViewportSize({ width: 390, height: Math.max(844, formHeight) });
  await page.evaluate(() => { document.getElementById('app-main').scrollTop = 0; });
  await page.waitForTimeout(400);
  await screenshot(page, '图5-发布需求-填写完成.png', { note: '发布需求 · 已填写并上传图片（长图）' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.getElementById('app-main').scrollTop = document.getElementById('app-main').scrollHeight; });

  const createResponsePromise = page.waitForResponse((response) => response.url().endsWith('/api/orders') && response.request().method() === 'POST');
  await page.locator('[data-testid="publish-submit"]').click();
  const createResponse = await createResponsePromise;
  const createdPayload = await createResponse.json();
  check('POST /api/orders 返回 201', createResponse.status() === 201);
  check('发布成功后跳转新订单详情', (await page.waitForFunction(() => location.hash.startsWith('#/order/')).then(() => true).catch(() => false)) === true);
  await page.waitForSelector('[data-testid="detail-status"]');
  check('新订单初始状态为待接单', (await page.locator('[data-testid="detail-status"]').innerText()).includes('待接单'));
  check('新订单详情展示发布者联系方式', (await page.locator('.contact-box:not(.locked)').count()) === 1);
  check('新订单图片可加载', (await page.locator('.image-grid img').count()) === 1);
  check('发布成功后草稿被清理', (await page.evaluate(() => localStorage.getItem('cf_runner_publish_draft_v1'))) === null);
  await toastGone(page);

  console.log('11. 发布者视角查看进行中的订单');
  await page.locator('[data-action="back"]').click();
  await page.waitForSelector('[data-testid="orders-order-card"]');
  await page.locator('.order-card:has-text("3 号宿舍楼 502") .order-title').first().click();
  await page.waitForSelector('[data-testid="detail-status"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="detail-status"]').innerText.includes('进行中'));
  check('发布者可以查看自己进行中的订单', (await page.locator('.detail-title-wrap h1').innerText()).includes('东区菜鸟驿站'));
  check('进行中订单展示跑腿员信息', (await page.locator('.people-card').innerText()).includes('周子昂'));
  check('进行中订单详情展示联系方式', (await page.locator('.contact-box:not(.locked)').count()) === 1);
  check('订单进度时间线包含已接单节点', (await page.locator('.timeline-item.done').count()) >= 2);
  await toastGone(page);
  await screenshotTall(page, '图11-需求详情-发布者进行中.png', 1500, { note: '需求详情 · 发布者视角（进行中，长图）' });

  console.log('12. 消息中心与未读角标');
  await page.locator('[data-action="back"]').click();
  await page.waitForSelector('[data-testid="orders-order-card"]');
  await page.locator('[data-testid="tab-profile"]').click();
  await page.waitForSelector('.profile-hero');
  check('消息中心入口显示未读角标', (await page.locator('[data-testid="profile-menu-messages"] .menu-badge').count()) === 1);
  await page.locator('[data-testid="profile-menu-messages"]').click();
  await page.waitForSelector('[data-testid="message-item"]');
  check('消息中心展示订单状态通知', (await page.locator('[data-testid="message-item"]').count()) >= 2);
  await toastGone(page);
  await screenshot(page, '图12-消息通知.png', { note: '消息通知 · 状态变化提醒' });
  await page.waitForFunction(() => window.__CF__.getState().summary.unreadCount === 0);
  check('进入消息中心后未读自动清零', (await page.evaluate(() => window.__CF__.getState().summary.unreadCount)) === 0);
  await page.locator('[data-action="back"]').click();
  await page.waitForSelector('.profile-hero');
  await page.waitForTimeout(500);
  check('返回个人中心后未读角标消失', (await page.locator('[data-testid="profile-menu-messages"] .menu-badge').count()) === 0);
  check('个人中心显示全部已读', (await page.locator('[data-testid="profile-menu-messages"]').innerText()).includes('全部已读'));

  check('发布的新订单编号有效', /^PT\d{8}-\d{4}$/.test(createdPayload.data.orderNo));
  check('整个过程没有浏览器脚本错误', pageErrors.length === 0, pageErrors.join('; '));

  console.log('\n页面控制台错误：' + consoleErrors.length);
  if (consoleErrors.length) console.log(consoleErrors.join('\n'));
  console.log('失败请求：' + failedRequests.length);
  if (failedRequests.length) console.log(failedRequests.join('\n'));

  const result = {
    tool: 'playwright-core',
    browser: executablePath,
    mode: 'H5 调试版（手机视口 390×844，DPR 2）',
    checks: checks,
    passed: checks.length,
    consoleErrors: consoleErrors,
    pageErrors: pageErrors,
    failedRequests: failedRequests,
    createdAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt
  };
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'e2e-result.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log('\n全部 E2E 断言通过：' + checks.length + ' 项，用时 ' + Math.round((Date.now() - startedAt) / 1000) + ' 秒。');

  if (pageErrors.length) process.exitCode = 1;
} catch (error) {
  console.error('\nE2E 失败：' + error.stack);
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'e2e-failure.json'), JSON.stringify({
    error: error.message,
    checks: checks,
    serverLog: serverLog.join('')
  }, null, 2) + '\n', 'utf8');
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (serverProcess) {
    serverProcess.kill();
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
