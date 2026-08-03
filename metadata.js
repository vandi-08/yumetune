// metadata.js
// Dependency-free audio tag reader for MP3 (ID3v2), FLAC (Vorbis comments + picture),
// and WAV (LIST/INFO chunk). Runs in the main process (has fs access).
// Returns: { title, artist, album, durationHint, art: {mime, base64} | null }

const fs = require('fs');
const path = require('path');

function readHeaderBytes(fd, length) {
  const buf = Buffer.alloc(length);
  const bytesRead = fs.readSync(fd, buf, 0, length, 0);
  return buf.subarray(0, bytesRead);
}

function synchsafeToInt(buf) {
  return ((buf[0] & 0x7f) << 21) | ((buf[1] & 0x7f) << 14) | ((buf[2] & 0x7f) << 7) | (buf[3] & 0x7f);
}

function parseID3v2(buffer) {
  const out = { title: null, artist: null, album: null, art: null };
  if (buffer.length < 10 || buffer.toString('ascii', 0, 3) !== 'ID3') return out;
  const majorVersion = buffer[3];
  const tagSize = synchsafeToInt(buffer.subarray(6, 10));
  let offset = 10;
  const end = Math.min(10 + tagSize, buffer.length);

  const frameIdLen = majorVersion === 2 ? 3 : 4;

  while (offset + frameIdLen + (majorVersion === 2 ? 3 : 8) < end) {
    const frameId = buffer.toString('ascii', offset, offset + frameIdLen);
    if (!/^[A-Z0-9]+$/.test(frameId)) break;
    offset += frameIdLen;

    let frameSize;
    if (majorVersion === 2) {
      frameSize = (buffer[offset] << 16) | (buffer[offset + 1] << 8) | buffer[offset + 2];
      offset += 3;
    } else if (majorVersion === 4) {
      frameSize = synchsafeToInt(buffer.subarray(offset, offset + 4));
      offset += 4 + 2; // size + flags
    } else {
      frameSize = buffer.readUInt32BE(offset);
      offset += 4 + 2;
    }
    if (frameSize <= 0 || offset + frameSize > buffer.length) break;

    const frameData = buffer.subarray(offset, offset + frameSize);

    const textFrameMap = { TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TALB: 'album', TAL: 'album' };
    if (textFrameMap[frameId]) {
      out[textFrameMap[frameId]] = decodeID3Text(frameData);
    } else if (frameId === 'APIC' || frameId === 'PIC') {
      const pic = decodeAPIC(frameData, frameId === 'PIC');
      if (pic) out.art = pic;
    }
    offset += frameSize;
  }
  return out;
}

function decodeID3Text(frameData) {
  if (frameData.length === 0) return null;
  const encoding = frameData[0];
  let text = frameData.subarray(1);
  let str;
  if (encoding === 0) str = text.toString('latin1');
  else if (encoding === 1) str = text.toString('utf16le').replace(/^\uFEFF/, '');
  else if (encoding === 2) str = text.toString('utf16le');
  else str = text.toString('utf8');
  return str.replace(/\u0000+$/, '').trim() || null;
}

function decodeAPIC(frameData, isV2) {
  try {
    let offset = 1; // encoding byte
    let mime;
    if (isV2) {
      mime = 'image/' + frameData.toString('ascii', offset, offset + 3).toLowerCase();
      offset += 3;
    } else {
      const nullIdx = frameData.indexOf(0, offset);
      mime = frameData.toString('latin1', offset, nullIdx);
      offset = nullIdx + 1;
    }
    offset += 1; // picture type byte
    const encoding = frameData[0];
    const step = (encoding === 1 || encoding === 2) ? 2 : 1;
    let descEnd = offset;
    if (step === 1) {
      while (descEnd < frameData.length && frameData[descEnd] !== 0) descEnd++;
    } else {
      while (descEnd < frameData.length - 1 && !(frameData[descEnd] === 0 && frameData[descEnd + 1] === 0)) descEnd += 2;
    }
    offset = descEnd + step;
    const imgData = frameData.subarray(offset);
    if (!mime || !mime.includes('/')) mime = 'image/jpeg';
    return { mime, base64: imgData.toString('base64') };
  } catch (e) {
    return null;
  }
}

function parseFLAC(fd) {
  const out = { title: null, artist: null, album: null, art: null };
  const header = readHeaderBytes(fd, 4);
  if (header.toString('ascii', 0, 4) !== 'fLaC') return out;
  let pos = 4;
  const stat = fs.fstatSync(fd);
  const fileSize = stat.size;

  while (pos < fileSize) {
    const blockHeader = Buffer.alloc(4);
    const n = fs.readSync(fd, blockHeader, 0, 4, pos);
    if (n < 4) break;
    const isLast = (blockHeader[0] & 0x80) !== 0;
    const blockType = blockHeader[0] & 0x7f;
    const blockSize = (blockHeader[1] << 16) | (blockHeader[2] << 8) | blockHeader[3];
    pos += 4;
    if (blockSize <= 0 || pos + blockSize > fileSize) break;

    if (blockType === 4) { // VORBIS_COMMENT
      const buf = Buffer.alloc(blockSize);
      fs.readSync(fd, buf, 0, blockSize, pos);
      parseVorbisComment(buf, out);
    } else if (blockType === 6) { // PICTURE
      const buf = Buffer.alloc(blockSize);
      fs.readSync(fd, buf, 0, blockSize, pos);
      const pic = parseFlacPicture(buf);
      if (pic) out.art = pic;
    }
    pos += blockSize;
    if (isLast) break;
  }
  return out;
}

function parseVorbisComment(buf, out) {
  let offset = 0;
  const vendorLen = buf.readUInt32LE(offset); offset += 4 + vendorLen;
  if (offset + 4 > buf.length) return;
  const commentCount = buf.readUInt32LE(offset); offset += 4;
  for (let i = 0; i < commentCount && offset + 4 <= buf.length; i++) {
    const len = buf.readUInt32LE(offset); offset += 4;
    if (offset + len > buf.length) break;
    const entry = buf.toString('utf8', offset, offset + len);
    offset += len;
    const eq = entry.indexOf('=');
    if (eq === -1) continue;
    const key = entry.substring(0, eq).toUpperCase();
    const val = entry.substring(eq + 1);
    if (key === 'TITLE') out.title = val;
    else if (key === 'ARTIST') out.artist = val;
    else if (key === 'ALBUM') out.album = val;
  }
}

function parseFlacPicture(buf) {
  try {
    let offset = 4; // picture type
    const mimeLen = buf.readUInt32BE(offset); offset += 4;
    const mime = buf.toString('ascii', offset, offset + mimeLen); offset += mimeLen;
    const descLen = buf.readUInt32BE(offset); offset += 4 + descLen;
    offset += 4 * 4; // width, height, depth, colors
    const dataLen = buf.readUInt32BE(offset); offset += 4;
    const imgData = buf.subarray(offset, offset + dataLen);
    return { mime: mime || 'image/jpeg', base64: imgData.toString('base64') };
  } catch (e) {
    return null;
  }
}

function parseWAV(fd) {
  const out = { title: null, artist: null, album: null, art: null };
  const stat = fs.fstatSync(fd);
  const fileSize = stat.size;
  const header = readHeaderBytes(fd, 12);
  if (header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WAVE') return out;
  let pos = 12;
  while (pos + 8 <= fileSize) {
    const chunkHeader = Buffer.alloc(8);
    fs.readSync(fd, chunkHeader, 0, 8, pos);
    const chunkId = chunkHeader.toString('ascii', 0, 4);
    let chunkSize = chunkHeader.readUInt32LE(4);
    pos += 8;
    if (chunkId === 'LIST' && pos + chunkSize <= fileSize) {
      const buf = Buffer.alloc(chunkSize);
      fs.readSync(fd, buf, 0, chunkSize, pos);
      if (buf.toString('ascii', 0, 4) === 'INFO') {
        parseWavInfo(buf.subarray(4), out);
      }
    }
    pos += chunkSize + (chunkSize % 2); // chunks are word-aligned
  }
  return out;
}

function parseWavInfo(buf, out) {
  let offset = 0;
  const map = { INAM: 'title', IART: 'artist', IPRD: 'album' };
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    offset += 8;
    if (offset + size > buf.length) break;
    const val = buf.toString('utf8', offset, offset + size).replace(/\u0000+$/, '');
    if (map[id]) out[map[id]] = val;
    offset += size + (size % 2);
  }
}

function readMetadata(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const base = path.basename(filePath, ext);
  const fallback = { title: base, artist: 'Unknown Artist', album: '', art: null };
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    let parsed;
    if (ext === '.mp3') {
      const buf = readHeaderBytes(fd, 1024 * 512); // scan up to 512KB for tag + APIC
      parsed = parseID3v2(buf);
    } else if (ext === '.flac') {
      parsed = parseFLAC(fd);
    } else if (ext === '.wav') {
      parsed = parseWAV(fd);
    } else {
      parsed = {};
    }
    return {
      title: parsed.title || fallback.title,
      artist: parsed.artist || fallback.artist,
      album: parsed.album || fallback.album,
      art: parsed.art || null
    };
  } catch (e) {
    return fallback;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch (e) {}
    }
  }
}

module.exports = { readMetadata };
