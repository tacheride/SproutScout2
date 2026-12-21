import { zipSync, type Zippable } from 'fflate';

export const maxArchiveBytes = 512 * 1024 * 1024;
export const maxEntryBytes = 16 * 1024 * 1024;
export const maxEntries = 10_000;
const entryName = /^(?:garden\.json|photos\/[0-7][0-9A-HJKMNP-TV-Z]{25}\.jpg)$/;
const decoder = new TextDecoder('utf-8', { fatal: true });
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]!;
  return (crc ^ 0xffffffff) >>> 0;
}

function invalidZip(): never {
  throw new Error('Choose a valid SproutScout ZIP backup.');
}

export const storedBytes = (name: string, size: number) => size + 76 + 2 * name.length;

// Version 1 uses ASCII names and uncompressed files. Collect immutable Blob
// parts so a large export never needs a second contiguous archive buffer.
export function backupWriter() {
  const files: BlobPart[] = [],
    directory: BlobPart[] = [];
  let offset = 0,
    directorySize = 0;
  function add(name: string, data: Uint8Array<ArrayBuffer>) {
    if (!entryName.test(name)) invalidZip();
    if (
      data.byteLength > maxEntryBytes ||
      directory.length >= maxEntries ||
      offset + directorySize + 22 + storedBytes(name, data.byteLength) > maxArchiveBytes
    )
      throw Error('This garden exceeds the size limit for a backup.');
    const path = new TextEncoder().encode(name);
    const local = new Uint8Array(30 + path.length);
    const header = new DataView(local.buffer);
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(12, 33, true); // DOS date 1980-01-01
    header.setUint32(14, crc32(data), true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, path.length, true);
    local.set(path, 30);
    const central = new Uint8Array(46 + path.length);
    const record = new DataView(central.buffer);
    record.setUint32(0, 0x02014b50, true);
    record.setUint16(4, 20, true);
    central.set(local.subarray(4, 30), 6);
    record.setUint32(42, offset, true);
    central.set(path, 46);
    files.push(local, new Blob([data]));
    directory.push(central);
    offset += local.length + data.length;
    directorySize += central.length;
  }
  function finish() {
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, directory.length, true);
    end.setUint16(10, directory.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...files, ...directory, end.buffer], { type: 'application/zip' });
  }
  return { add, finish };
}

export function createZip(entries: Record<string, Uint8Array<ArrayBuffer>>) {
  const files: Zippable = {};
  const all = Object.entries(entries);
  let bytes = 22;
  for (const [name, entry] of all) {
    if (!entryName.test(name)) invalidZip();
    bytes += entry.byteLength + 76 + name.length * 2;
    if (entry.byteLength > maxEntryBytes || bytes > maxArchiveBytes || all.length > maxEntries)
      throw new Error('This garden exceeds the size limit for a backup.');
    files[name] = new Uint8Array(entry.buffer, entry.byteOffset, entry.byteLength);
  }
  // fflate creates its output in a regular ArrayBuffer.
  return zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>;
}

// Version 1 writes stored entries. Checking directory bounds first prevents
// malformed archives from triggering decompression or allocating entry buffers.
export function readZip(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  const end = bytes.length - 22;
  if (end < 0 || bytes.length > maxArchiveBytes || u32(end) !== 0x06054b50) invalidZip();
  const count = u16(end + 10);
  const directory = u32(end + 16);
  if (
    count === 0 ||
    count > maxEntries ||
    u32(end + 4) !== 0 ||
    u16(end + 8) !== count ||
    u16(end + 20) !== 0 ||
    directory + u32(end + 12) !== end
  )
    invalidZip();
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  let record = directory;
  let nextLocal = 0;
  for (let index = 0; index < count; index++) {
    if (record + 46 > end || u32(record) !== 0x02014b50) invalidZip();
    const nameStart = record + 46;
    const nameLength = u16(record + 28);
    const nameEnd = nameStart + nameLength;
    const nextRecord = nameEnd + u16(record + 30) + u16(record + 32);
    const local = u32(record + 42);
    const size = u32(record + 20);
    if (
      nextRecord > end ||
      nextLocal !== local ||
      local + 30 > directory ||
      u16(record + 8) !== 0 ||
      u16(record + 10) !== 0 ||
      u16(record + 34) !== 0 ||
      size !== u32(record + 24) ||
      size > maxEntryBytes
    )
      invalidZip();
    const name = decoder.decode(bytes.subarray(nameStart, nameEnd));
    if (
      !entryName.test(name) ||
      files.has(name) ||
      u32(local) !== 0x04034b50 ||
      u16(local + 6) !== 0 ||
      u16(local + 8) !== 0 ||
      u32(local + 18) !== size ||
      u32(local + 22) !== size ||
      u16(local + 26) !== nameLength
    )
      invalidZip();
    const payload = local + 30 + nameLength + u16(local + 28);
    nextLocal = payload + size;
    if (
      nextLocal > directory ||
      decoder.decode(bytes.subarray(local + 30, local + 30 + nameLength)) !== name
    )
      invalidZip();
    const entry = bytes.subarray(payload, nextLocal);
    const checksum = u32(record + 16);
    if (checksum !== u32(local + 14) || checksum !== crc32(entry)) invalidZip();
    files.set(name, entry);
    record = nextRecord;
  }
  if (record !== end || nextLocal !== directory) invalidZip();
  return files;
}
