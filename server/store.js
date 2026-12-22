'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * 极简 JSON 文件仓库，足够支撑实验四的前端联调演示。
 * 每次变更同步写盘，写入时先写临时文件再重命名，避免半截 JSON。
 */
class JsonStore {
  constructor(options) {
    this.dataFile = options.dataFile;
    this.seedFactory = options.seedFactory;
    this.data = null;
  }

  load() {
    try {
      if (fs.existsSync(this.dataFile)) {
        const raw = fs.readFileSync(this.dataFile, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.orders)) {
          this.data = parsed;
          if (!Array.isArray(this.data.notifications)) this.data.notifications = [];
          return this.data;
        }
      }
    } catch (error) {
      throw new Error('读取本地 Mock 数据失败：' + error.message);
    }

    this.data = this.seedFactory();
    this.save();
    return this.data;
  }

  save() {
    if (!this.data) return;
    const directory = path.dirname(this.dataFile);
    fs.mkdirSync(directory, { recursive: true });
    const temporary = this.dataFile + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(temporary, this.dataFile);
  }
}

module.exports = JsonStore;
