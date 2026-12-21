'use strict';
// Builds a synthetic Gothic VDFS v2 archive (uncompressed), laid out like the game's .mod files.

const HEADER_SIZE = 296;
const ENTRY_SIZE = 80;
const DIR_FLAG = 0x80000000;
const LAST_FLAG = 0x40000000;

function writeAscii(bytes, offset, text, length, pad) {
  for (let i = 0; i < length; i++) {
    bytes[offset + i] = i < text.length ? text.charCodeAt(i) & 0xff : pad;
  }
}

/**
 * @param {Array<{name: string, data: Uint8Array}>} files
 * @param {{signature?: string, dirs?: string[], comment?: string}} [opts]
 * @returns {Uint8Array}
 */
function makeVdf(files, opts = {}) {
  const signature = opts.signature ?? 'PSVDSC_V2.00\n\r\n\r';
  const dirs = opts.dirs ?? ['_WORK', 'DATA', 'SOUND', 'SPEECH'];
  const numEntries = dirs.length + files.length;
  const dataStart = HEADER_SIZE + numEntries * ENTRY_SIZE;
  const dataSize = files.reduce((sum, f) => sum + f.data.length, 0);
  const bytes = new Uint8Array(dataStart + dataSize);
  const view = new DataView(bytes.buffer);

  writeAscii(bytes, 0, opts.comment ?? 'Synthetic test archive', 256, 0x1a);
  writeAscii(bytes, 256, signature, 16, 0);
  view.setUint32(272, numEntries, true);
  view.setUint32(276, files.length, true);
  view.setUint32(280, 0, true);
  view.setUint32(284, dataSize, true);
  view.setUint32(288, HEADER_SIZE, true);
  view.setUint32(292, ENTRY_SIZE, true);

  let entry = HEADER_SIZE;
  dirs.forEach((dir, i) => {
    writeAscii(bytes, entry, dir, 64, 0x20);
    view.setUint32(entry + 64, i + 1, true);
    view.setUint32(entry + 68, 0, true);
    view.setUint32(entry + 72, (DIR_FLAG | (i === dirs.length - 1 ? LAST_FLAG : 0)) >>> 0, true);
    view.setUint32(entry + 76, 0, true);
    entry += ENTRY_SIZE;
  });

  let dataOffset = dataStart;
  files.forEach((file, i) => {
    writeAscii(bytes, entry, file.name, 64, 0x20);
    view.setUint32(entry + 64, dataOffset, true);
    view.setUint32(entry + 68, file.data.length, true);
    view.setUint32(entry + 72, i === files.length - 1 ? LAST_FLAG : 0, true);
    view.setUint32(entry + 76, 0, true);
    bytes.set(file.data, dataOffset);
    dataOffset += file.data.length;
    entry += ENTRY_SIZE;
  });

  return bytes;
}

module.exports = { makeVdf };
