import crypto from 'node:crypto';
import type { DecodedFileIdInfo, FileAttachment, TelegramMediaKind } from '../src/types.ts';

const TYPE_ID_BY_KIND: Record<TelegramMediaKind, number> = {
  photo: 2,
  voice: 3,
  video: 4,
  document: 5,
  sticker: 8,
  audio: 9,
};

const KIND_BY_TYPE_ID: Record<number, TelegramMediaKind> = {
  0: 'photo',
  2: 'photo',
  3: 'voice',
  4: 'video',
  5: 'document',
  8: 'sticker',
  9: 'audio',
  10: 'video',
  13: 'video',
};

function rleEncode(input: Buffer): Buffer {
  const out: number[] = [];
  let i = 0;
  while (i < input.length) {
    if (input[i] === 0) {
      let count = 0;
      while (i + count < input.length && input[i + count] === 0 && count < 255) {
        count += 1;
      }
      out.push(0, count);
      i += count;
    } else {
      out.push(input[i]);
      i += 1;
    }
  }
  return Buffer.from(out);
}

function rleDecode(input: Buffer): Buffer {
  const out: number[] = [];
  let i = 0;
  while (i < input.length) {
    if (input[i] === 0) {
      if (i + 1 >= input.length) {
        out.push(0);
        break;
      }
      const count = input[i + 1];
      for (let c = 0; c < count; c += 1) {
        out.push(0);
      }
      i += 2;
    } else {
      out.push(input[i]);
      i += 1;
    }
  }
  return Buffer.from(out);
}

function toBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Buffer {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function encodeUniqueId(typeId: number, mediaId: bigint): string {
  // Telegram unique ID: type prefix (1 byte) + media id (8 bytes LE) compressed with RLE
  const raw = Buffer.alloc(9);
  raw.writeUInt8(typeId & 0xff, 0);
  raw.writeBigUInt64LE(BigInt.asUintN(64, mediaId), 1);
  return toBase64Url(rleEncode(raw));
}

export function encodeTelegramFileId(params: {
  mediaKind: TelegramMediaKind;
  dcId: number;
  mediaId?: bigint;
  accessHash?: bigint;
}): { fileId: string; fileUniqueId: string } {
  const typeId = TYPE_ID_BY_KIND[params.mediaKind] ?? 5;
  const dcId = Math.max(1, Math.min(5, Math.trunc(params.dcId || 2)));
  const mediaId =
    params.mediaId ?? BigInt.asUintN(64, BigInt('0x' + crypto.randomBytes(8).toString('hex')));
  const accessHash =
    params.accessHash ?? BigInt.asIntN(64, BigInt('0x' + crypto.randomBytes(8).toString('hex')));

  // Telegram Bot API v4 file_id binary structure:
  // [4B typeId LE][4B dcId LE][8B mediaId LE][8B accessHash LE][1B subVersion=36][1B version=4]
  const raw = Buffer.alloc(26);
  raw.writeUInt32LE(typeId, 0);
  raw.writeUInt32LE(dcId, 4);
  raw.writeBigUInt64LE(BigInt.asUintN(64, mediaId), 8);
  raw.writeBigInt64LE(BigInt.asIntN(64, accessHash), 16);
  raw.writeUInt8(36, 24); // subVersion
  raw.writeUInt8(4, 25); // format version 4

  return {
    fileId: toBase64Url(rleEncode(raw)),
    fileUniqueId: encodeUniqueId(typeId, mediaId),
  };
}

function readTlStringOffset(buf: Buffer, offset: number): number {
  if (offset >= buf.length) return offset;
  const first = buf[offset];
  let len = 0;
  let headerBytes = 1;
  if (first === 254) {
    if (offset + 4 > buf.length) return offset;
    len = buf[offset + 1] | (buf[offset + 2] << 8) | (buf[offset + 3] << 16);
    headerBytes = 4;
  } else {
    len = first;
  }
  const total = headerBytes + len;
  const padded = (total + 3) & ~3;
  return Math.min(buf.length, offset + padded);
}

export function decodeTelegramFileId(rawInput: string): DecodedFileIdInfo {
  const fileId = rawInput.trim();
  if (!fileId || !/^[A-Za-z0-9_-]{8,512}$/.test(fileId)) {
    return {
      valid: false,
      fileId,
      mediaKind: 'unknown',
      typeId: 0,
      dcId: 0,
      version: 0,
      subVersion: 0,
      fileUniqueId: '',
      byteLength: 0,
      note: 'Invalid Telegram file_id syntax (expected Base64URL string).',
    };
  }

  try {
    const compressed = fromBase64Url(fileId);
    const raw = rleDecode(compressed);
    if (raw.length < 18) {
      return {
        valid: false,
        fileId,
        mediaKind: 'unknown',
        typeId: 0,
        dcId: 0,
        version: 0,
        subVersion: 0,
        fileUniqueId: '',
        byteLength: raw.length,
        note: 'Decoded payload is too short to be a Telegram MTProto file_id.',
      };
    }

    const rawTypeField = raw.readUInt32LE(0);
    const hasFileReference = Boolean(rawTypeField & (1 << 25));
    const hasWebLocation = Boolean(rawTypeField & (1 << 24));
    const typeId = rawTypeField & 0x00ffffff;
    const dcId = raw.readUInt32LE(4);
    const version = raw.readUInt8(raw.length - 1);
    const subVersion = version >= 4 && raw.length >= 20 ? raw.readUInt8(raw.length - 2) : 0;

    let cursor = 8;
    if (hasFileReference) {
      cursor = readTlStringOffset(raw, cursor);
    }
    const mediaId =
      !hasWebLocation && cursor + 8 <= raw.length ? raw.readBigUInt64LE(cursor) : 0n;
    const mediaKind = KIND_BY_TYPE_ID[typeId] ?? 'unknown';
    const valid = dcId >= 1 && dcId <= 10 && typeId <= 32;

    return {
      valid,
      fileId,
      mediaKind,
      typeId,
      dcId,
      version,
      subVersion,
      fileUniqueId: valid && mediaId !== 0n ? encodeUniqueId(typeId, mediaId) : '',
      byteLength: raw.length,
      hasFileReference,
      mediaId: valid && mediaId !== 0n ? mediaId.toString() : undefined,
      note: valid
        ? `Decoded Telegram ${mediaKind} file_id on DC${dcId} (format v${version}${hasFileReference ? ', file_reference' : ''}).`
        : 'Header fields fall outside standard Telegram DC/type ranges.',
    };
  } catch {
    return {
      valid: false,
      fileId,
      mediaKind: 'unknown',
      typeId: 0,
      dcId: 0,
      version: 0,
      subVersion: 0,
      fileUniqueId: '',
      byteLength: 0,
      note: 'Failed to decode Base64URL / RLE Telegram file_id.',
    };
  }
}

export function extractTelegramDocumentLocation(rawInput: string): {
  dcId: number;
  mediaKind: TelegramMediaKind | 'unknown';
  mediaId: bigint;
  accessHash: bigint;
  fileReference: Buffer;
} | null {
  try {
    const raw = rleDecode(fromBase64Url(rawInput.trim()));
    if (raw.length < 24) return null;
    const rawTypeField = raw.readUInt32LE(0);
    const hasFileReference = Boolean(rawTypeField & (1 << 25));
    const hasWebLocation = Boolean(rawTypeField & (1 << 24));
    if (hasWebLocation) return null;
    const typeId = rawTypeField & 0x00ffffff;
    const dcId = raw.readUInt32LE(4);
    if (dcId < 1 || dcId > 10) return null;

    let cursor = 8;
    let fileReference = Buffer.alloc(0);
    if (hasFileReference) {
      const nextCursor = readTlStringOffset(raw, cursor);
      const first = raw[cursor];
      if (first === 254 && cursor + 4 <= raw.length) {
        const len = raw[cursor + 1] | (raw[cursor + 2] << 8) | (raw[cursor + 3] << 16);
        fileReference = Buffer.from(
          raw.subarray(cursor + 4, Math.min(raw.length, cursor + 4 + len))
        );
      } else if (cursor + 1 <= raw.length) {
        fileReference = Buffer.from(
          raw.subarray(cursor + 1, Math.min(raw.length, cursor + 1 + first))
        );
      }
      cursor = nextCursor;
    }

    if (cursor + 16 > raw.length) return null;
    const mediaId = raw.readBigUInt64LE(cursor);
    const accessHash = raw.readBigInt64LE(cursor + 8);
    return {
      dcId,
      mediaKind: KIND_BY_TYPE_ID[typeId] ?? 'unknown',
      mediaId,
      accessHash,
      fileReference,
    };
  } catch {
    return null;
  }
}

export function createFileAttachment(params: {
  fileId?: string;
  fileName: string;
  mimeType?: string;
  fileSizeBytes?: number;
  mediaKind?: TelegramMediaKind;
  dcId?: number;
}): FileAttachment {
  const suppliedId = params.fileId?.trim();
  const decoded = suppliedId ? decodeTelegramFileId(suppliedId) : null;

  const mediaKind: TelegramMediaKind =
    params.mediaKind ??
    (decoded?.valid && decoded.mediaKind !== 'unknown' ? decoded.mediaKind : 'document');
  const dcId = decoded?.valid ? decoded.dcId : Math.max(1, Math.min(5, Math.trunc(params.dcId ?? 2)));

  const generated = encodeTelegramFileId({ mediaKind, dcId });
  return {
    fileId: suppliedId || generated.fileId,
    fileUniqueId: decoded?.valid && decoded.fileUniqueId ? decoded.fileUniqueId : generated.fileUniqueId,
    fileName: params.fileName.trim().slice(0, 120) || 'telegram_file.bin',
    mimeType: params.mimeType?.trim().slice(0, 80) || 'application/octet-stream',
    fileSizeBytes: Math.max(0, Math.trunc(params.fileSizeBytes ?? 0)),
    mediaKind,
    dcId,
  };
}
