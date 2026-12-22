#!/usr/bin/env node
/**
 * 在没有微信开发者工具的环境中，对小程序工程做一组静态编译前检查：
 * 页面四件套、tabBar 图标、JSON、JS 语法、WXML 标签与事件处理器、require 路径、页面跳转路径、WXSS 花括号。
 * 这不是微信官方编译器的替代品，但能提前发现绝大多数拼写和结构错误。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const MP = path.join(ROOT, 'miniprogram');

const errors = [];
const info = [];
let checks = 0;

function relFromRoot(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function mustExist(file, label) {
  checks += 1;
  if (!fs.existsSync(file)) {
    errors.push(`缺少${label || '文件'}：${relFromRoot(file)}`);
    return false;
  }
  return true;
}

function walk(dir, results) {
  results = results || [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, results);
    else results.push(full);
  }
  return results;
}

function readJson(file) {
  checks += 1;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    errors.push(`JSON 解析失败：${relFromRoot(file)}：${error.message}`);
    return null;
  }
}

function findRequirePaths(jsSource) {
  const found = [];
  const regex = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
  let match;
  while ((match = regex.exec(jsSource))) found.push(match[1]);
  return found;
}

function findHandlerNames(wxmlSource) {
  const names = new Set();
  const regex = /(?:bind|catch)(?::?[a-zA-Z]+)\s*=\s*"([^"]+)"/g;
  let match;
  while ((match = regex.exec(wxmlSource))) {
    const value = match[1].trim();
    if (value && !value.includes('{{')) names.add(value);
  }
  return Array.from(names);
}

function checkTagBalance(wxmlSource, filename) {
  const cleaned = wxmlSource.replace(/<!--[\s\S]*?-->/g, '');
  const stack = [];
  let index = 0;
  while (index < cleaned.length) {
    if (cleaned[index] !== '<') {
      index += 1;
      continue;
    }
    // 找到当前标签的结尾。属性值里可能出现 >、<、<= 等比较运算符，必须跳过引号内内容。
    let cursor = index + 1;
    let quote = '';
    while (cursor < cleaned.length) {
      const char = cleaned[cursor];
      if (quote) {
        if (char === quote) quote = '';
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '>') {
        break;
      }
      cursor += 1;
    }
    if (cursor >= cleaned.length) break;

    const tagText = cleaned.slice(index + 1, cursor).trim();
    index = cursor + 1;

    if (!tagText || tagText.startsWith('!') || tagText.startsWith('?')) continue;
    if (tagText.startsWith('/')) {
      const closeName = (tagText.match(/^\/\s*([a-zA-Z][\w-]*)/) || [])[1];
      const top = stack.pop();
      if (top !== closeName) {
        errors.push(`WXML 标签不匹配：${relFromRoot(filename)}，期望 </${top || '?'}>，实际 </${closeName}>`);
        return;
      }
      continue;
    }

    const selfClosing = /\/\s*$/.test(tagText);
    const openName = (tagText.match(/^([a-zA-Z][\w-]*)/) || [])[1];
    if (openName && !selfClosing) stack.push(openName);
  }
  if (stack.length) {
    errors.push(`WXML 存在未闭合标签：${relFromRoot(filename)}：${stack.join(' > ')}`);
  }
  const openBraces = (cleaned.match(/\{\{/g) || []).length;
  const closeBraces = (cleaned.match(/\}\}/g) || []).length;
  if (openBraces !== closeBraces) {
    errors.push(`WXML 插值花括号不配对：${relFromRoot(filename)}（{{ ${openBraces} 次，}} ${closeBraces} 次）`);
  }
}

function collectJsKeys(source) {
  const keys = new Set();
  const regex = /^\s*([A-Za-z_$][\w$]*)\s*:\s*function\b/gm;
  let match;
  while ((match = regex.exec(source))) keys.add(match[1]);
  return keys;
}

function checkWxssBraces(source, filename) {
  const open = (source.match(/\{/g) || []).length;
  const close = (source.match(/\}/g) || []).length;
  if (open !== close) errors.push(`WXSS 花括号不配对：${relFromRoot(filename)}（{ ${open} 次，} ${close} 次）`);
}

/* 1. app.json 与页面四件套 */
const appJsonFile = path.join(MP, 'app.json');
const appJson = readJson(appJsonFile);
if (appJson) {
  mustExist(path.join(MP, 'app.js'), 'app.js');
  mustExist(path.join(MP, 'app.wxss'), 'app.wxss');
  mustExist(path.join(MP, 'sitemap.json'), 'sitemap.json');

  if (!Array.isArray(appJson.pages) || !appJson.pages.length) {
    errors.push('app.json 没有声明 pages');
  } else {
    for (const page of appJson.pages) {
      for (const ext of ['.js', '.json', '.wxml', '.wxss']) {
        mustExist(path.join(MP, page + ext), `页面 ${page}${ext}`);
      }
    }
    info.push(`已注册页面 ${appJson.pages.length} 个`);
  }

  const tabList = appJson.tabBar && appJson.tabBar.list ? appJson.tabBar.list : [];
  if (tabList.length < 2) errors.push('tabBar 至少需要 2 个入口');
  for (const tab of tabList) {
    if (appJson.pages.indexOf(tab.pagePath) === -1) errors.push(`tabBar 页面未在 pages 中注册：${tab.pagePath}`);
    for (const key of ['iconPath', 'selectedIconPath']) {
      if (!tab[key]) {
        errors.push(`tabBar 缺少 ${key}：${tab.pagePath}`);
      } else {
        mustExist(path.join(MP, tab[key]), `tabBar 图标 ${tab[key]}`);
      }
    }
  }
}

/* 2. 全部 JSON、JS、WXML、WXSS */
const allFiles = walk(MP);
const jsonFiles = allFiles.filter((file) => file.endsWith('.json'));
const jsFiles = allFiles.filter((file) => file.endsWith('.js'));
const wxmlFiles = allFiles.filter((file) => file.endsWith('.wxml'));
const wxssFiles = allFiles.filter((file) => file.endsWith('.wxss'));

for (const file of jsonFiles) readJson(file);

for (const file of jsFiles) {
  checks += 1;
  const source = fs.readFileSync(file, 'utf8');
  try {
    new vm.Script(source, { filename: file });
  } catch (error) {
    errors.push(`JS 语法错误：${relFromRoot(file)}：${error.message}`);
  }
  for (const requestPath of findRequirePaths(source)) {
    if (!requestPath.startsWith('.')) continue;
    checks += 1;
    let target = path.resolve(path.dirname(file), requestPath);
    if (!fs.existsSync(target) && fs.existsSync(target + '.js')) target += '.js';
    if (!fs.existsSync(target) && fs.existsSync(path.join(target, 'index.js'))) target = path.join(target, 'index.js');
    if (!fs.existsSync(target)) errors.push(`require 路径不存在：${relFromRoot(file)} -> ${requestPath}`);
  }
  const routeRegex = /['"]\/(pages\/[A-Za-z0-9_/-]+)/g;
  let routeMatch;
  while ((routeMatch = routeRegex.exec(source))) {
    const pagePath = routeMatch[1];
    checks += 1;
    if (!fs.existsSync(path.join(MP, pagePath + '.js'))) {
      errors.push(`跳转路径不存在：${relFromRoot(file)} -> /${pagePath}`);
    }
  }
}

for (const file of wxmlFiles) {
  const source = fs.readFileSync(file, 'utf8');
  checkTagBalance(source, file);

  const jsFile = file.replace(/\.wxml$/, '.js');
  const jsSource = fs.existsSync(jsFile) ? fs.readFileSync(jsFile, 'utf8') : '';
  const keys = collectJsKeys(jsSource);
  for (const handler of findHandlerNames(source)) {
    checks += 1;
    if (!keys.has(handler)) errors.push(`WXML 事件处理器未定义：${relFromRoot(file)} -> ${handler}`);
  }
}

for (const file of wxssFiles) {
  checks += 1;
  checkWxssBraces(fs.readFileSync(file, 'utf8'), file);
}

/* 3. 组件声明路径 */
for (const file of jsonFiles) {
  const json = readJson(file) || {};
  const components = json.usingComponents || {};
  for (const [name, componentPath] of Object.entries(components)) {
    checks += 1;
    const base = componentPath.startsWith('/')
      ? path.join(MP, componentPath.slice(1))
      : path.resolve(path.dirname(file), componentPath);
    for (const ext of ['.js', '.json', '.wxml', '.wxss']) {
      if (!fs.existsSync(base + ext)) {
        errors.push(`组件引用缺少文件：${relFromRoot(file)} -> ${name}（${componentPath}${ext}）`);
      }
    }
    const targetJson = base + '.json';
    if (fs.existsSync(targetJson)) {
      const target = readJson(targetJson);
      if (target && target.component !== true) {
        errors.push(`组件没有声明 component: true：${relFromRoot(targetJson)}`);
      }
    }
  }
}

/* 4. 资源存在性 */
for (const dir of ['assets/icons']) {
  const iconDir = path.join(MP, dir);
  if (!fs.existsSync(iconDir)) errors.push(`缺少资源目录：miniprogram/${dir}`);
}

const digest = crypto.createHash('sha256');
for (const file of allFiles.filter((f) => /\.(js|json|wxml|wxss)$/.test(f))) {
  digest.update(relFromRoot(file));
  digest.update(fs.readFileSync(file));
}

console.log('橙风跑腿 · 小程序静态检查');
console.log('检查项：' + checks);
console.log('文件：JS ' + jsFiles.length + '，JSON ' + jsonFiles.length + '，WXML ' + wxmlFiles.length + '，WXSS ' + wxssFiles.length);
console.log('内容摘要：' + digest.digest('hex'));
for (const line of info) console.log(line);
if (errors.length) {
  console.log('\n发现 ' + errors.length + ' 个问题：');
  for (const error of errors) console.log(' - ' + error);
  process.exit(1);
}
console.log('\n全部通过：页面路由、组件引用、事件处理器、require 路径、跳转路径与标签结构未发现静态问题。');
