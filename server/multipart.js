'use strict';

/**
 * 只够用的 multipart/form-data 解析器：取出字段和文件，不引入第三方依赖。
 * 返回 [{ field, filename, contentType, data }]。
 */
function parseMultipart(body, boundary) {
  const parts = [];
  if (!Buffer.isBuffer(body) || !boundary) return parts;

  const delimiter = Buffer.from('--' + boundary);
  const crlf = Buffer.from('\r\n');
  let position = body.indexOf(delimiter);

  while (position !== -1) {
    let cursor = position + delimiter.length;
    if (body.slice(cursor, cursor + 2).toString() === '--') break;
    if (body.slice(cursor, cursor + 2).equals(crlf)) cursor += 2;

    const headerEnd = body.indexOf(Buffer.from('\r\n\r\n'), cursor);
    if (headerEnd === -1) break;
    const headerText = body.slice(cursor, headerEnd).toString('utf8');
    const bodyStart = headerEnd + 4;
    const nextDelimiter = body.indexOf(Buffer.from('\r\n--' + boundary), bodyStart);
    if (nextDelimiter === -1) break;

    const headers = {};
    headerText.split('\r\n').forEach(function (line) {
      const index = line.indexOf(':');
      if (index === -1) return;
      headers[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim();
    });

    const disposition = headers['content-disposition'] || '';
    const nameMatch = disposition.match(/name="([^"]*)"/i);
    const filenameMatch = disposition.match(/filename="([^"]*)"/i);
    if (nameMatch) {
      parts.push({
        field: nameMatch[1],
        filename: filenameMatch ? filenameMatch[1] : '',
        contentType: headers['content-type'] || 'application/octet-stream',
        data: body.slice(bodyStart, nextDelimiter)
      });
    }

    position = nextDelimiter + 2;
  }

  return parts;
}

module.exports = { parseMultipart };
