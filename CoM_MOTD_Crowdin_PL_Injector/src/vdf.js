// Reader for Gothic VDFS v2 archives (the game's .vdf / .mod files). Uncompressed, little-endian.
(function (root) {
  'use strict';
  const NS = (root.CoMPL = root.CoMPL || {});

  const HEADER_SIZE = 296;
  const ENTRY_SIZE = 80;
  const SIGNATURES = ['PSVDSC_V2.00\n\r\n\r', 'PSVDSC_V2.00\r\n\r\n'];
  const DIR_FLAG = 0x80000000;

  function ascii(bytes, start, length) {
    let text = '';
    for (let i = 0; i < length; i++) text += String.fromCharCode(bytes[start + i]);
    return text;
  }

  function notVdfs() {
    return new Error('Not a VDFS archive');
  }

  /** @param {ArrayBuffer} buf */
  function parseHeader(buf) {
    if (!buf || buf.byteLength < HEADER_SIZE) throw notVdfs();
    const bytes = new Uint8Array(buf, 0, HEADER_SIZE);
    if (!SIGNATURES.includes(ascii(bytes, 256, 16))) throw notVdfs();
    const view = new DataView(buf, 0, HEADER_SIZE);
    const header = {
      comment: ascii(bytes, 0, 256).replace(/[\x1a\0 ]+$/, ''),
      numEntries: view.getUint32(272, true),
      numFiles: view.getUint32(276, true),
      timestamp: view.getUint32(280, true),
      dataSize: view.getUint32(284, true),
      rootOffset: view.getUint32(288, true),
      entrySize: view.getUint32(292, true),
    };
    if (header.entrySize !== ENTRY_SIZE) throw notVdfs();
    return header;
  }

  /**
   * @param {ArrayBuffer} buf  the entry table (starting at the first entry)
   * @param {number} count
   */
  function parseEntries(buf, count) {
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);
    const entries = [];
    for (let i = 0; i < count; i++) {
      const at = i * ENTRY_SIZE;
      if (at + ENTRY_SIZE > bytes.length) break;
      const type = view.getUint32(at + 72, true);
      entries.push({
        name: ascii(bytes, at, 64).replace(/[ \0]+$/, '').toUpperCase(),
        offset: view.getUint32(at + 64, true),
        size: view.getUint32(at + 68, true),
        isDir: (type & DIR_FLAG) !== 0,
      });
    }
    return entries;
  }

  /**
   * A part of a file, as data that belongs to the extension. In Firefox a file picked in the page belongs to the page,
   * and so does its data: taking parts of that ("subarray") fails with "Permission denied", and reading it is slow.
   */
  async function read(blob, from, to) {
    const buf = await blob.slice(from, to).arrayBuffer();
    if (buf instanceof ArrayBuffer) return buf;
    const own = new Uint8Array(buf.byteLength);
    own.set(new Uint8Array(buf));
    return own.buffer;
  }

  /** @param {Blob} blob */
  async function readArchiveIndex(blob) {
    const header = parseHeader(await read(blob, 0, HEADER_SIZE));
    const tableEnd = header.rootOffset + header.numEntries * ENTRY_SIZE;
    const table = await read(blob, header.rootOffset, tableEnd);
    const files = parseEntries(table, header.numEntries)
      .filter(e => !e.isDir)
      .map(({ name, offset, size }) => ({ name, offset, size }));
    return { header, files };
  }

  /**
   * @param {Blob} blob
   * @param {{offset: number, size: number}} entry
   */
  function readEntryBytes(blob, entry) {
    return read(blob, entry.offset, entry.offset + entry.size);
  }

  const api = { HEADER_SIZE, ENTRY_SIZE, parseHeader, parseEntries, readArchiveIndex, readEntryBytes };
  NS.vdf = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
