'use strict';

const path = require('node:path');
const { createApp } = require('./app');

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : undefined;

const server = createApp(dataDir ? { dataDir: dataDir } : {});

server.listen(port, host, function () {
  console.log('橙风跑腿 Mock API 已启动');
  console.log('H5 调试版：http://' + host + ':' + port + '/web/');
  console.log('接口健康检查：http://' + host + ':' + port + '/api/health');
  console.log('本地数据目录：' + (dataDir || path.join(__dirname, 'data')));
});

function shutdown() {
  server.close(function () {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
