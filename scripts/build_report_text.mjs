#!/usr/bin/env node
/**
 * 把 Markdown 阅读版转换为平台可直接粘贴的纯文本：
 * - 图片变成【此处插入图N：说明】占位符
 * - 去掉标题 / 加粗 / 行内代码等 Markdown 标记，保留表格与代码块内容
 * - 统计字符数，确保不超过 2 万字
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const source = path.join(ROOT, '提交材料', '实验报告-阅读版.md');
const output = path.join(ROOT, '提交材料', '实验报告-提交正文.txt');

const markdown = fs.readFileSync(source, 'utf8');

function imagePlaceholder(line) {
  return line.replace(/!\[([^\]]*)\]\([^)]+\)/g, function (match, alt) {
    const numbered = alt.match(/^(图\s*\d+)\s*(.*)$/);
    if (numbered) {
      return '【此处插入' + numbered[1].replace(/\s+/g, '') + '：' + numbered[2] + '】';
    }
    return '【此处插入图片：' + alt + '】';
  });
}

const lines = markdown.replace(/\r\n/g, '\n').split('\n');
const result = [];
let inFence = false;

for (let line of lines) {
  if (/^```/.test(line.trim())) {
    inFence = !inFence;
    continue;
  }

  if (!inFence) {
    if (/^---+\s*$/.test(line.trim())) continue;
    line = imagePlaceholder(line);
    line = line.replace(/^#{1,6}\s+/, '');
    line = line.replace(/^>\s?/, '');
    line = line.replace(/\*\*([^*]+)\*\*/g, '$1');
    line = line.replace(/`([^`]+)`/g, '$1');
    line = line.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  }

  result.push(line.replace(/[ \t]+$/g, ''));
}

// 压缩多余空行（最多保留一个空行）
let text = result.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';

// 常见 Markdown 残留检查
const leftovers = [];
if (/^#{1,6}\s/m.test(text)) leftovers.push('标题标记');
if (/!\[[^\]]*\]\([^)]+\)/.test(text)) leftovers.push('Markdown 图片');
if (/```/.test(text)) leftovers.push('代码围栏');
if (/\*\*[^*]+\*\*/.test(text)) leftovers.push('加粗标记');

fs.writeFileSync(output, text, 'utf8');

const codePoints = [...text].length;
const utf16 = text.length;
const images = (text.match(/【此处插入图\d+：/g) || []).length;

console.log('生成：' + path.relative(ROOT, output));
console.log('Unicode 字符数：' + codePoints);
console.log('UTF-16 长度：' + utf16);
console.log('图片占位符：' + images + ' 个');
console.log('Markdown 残留：' + (leftovers.length ? leftovers.join('、') : '无'));

if (leftovers.length) process.exitCode = 1;
if (codePoints > 20000) {
  console.error('超过平台 20000 字上限！');
  process.exitCode = 1;
}
