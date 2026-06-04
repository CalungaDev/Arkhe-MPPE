import { isIP } from 'net';

type IpFamily = 4 | 6;

type ParsedIp = {
  family: IpFamily;
  bytes: Uint8Array;
};

export function normalizeIpAddress(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('::ffff:')) {
    const mappedIpv4 = trimmed.substring('::ffff:'.length);
    if (isIP(mappedIpv4) === 4) {
      return mappedIpv4;
    }
  }

  return trimmed;
}

export function isIpInAllowlist(clientIp: string, allowedEntry: string): boolean {
  const normalizedClientIp = normalizeIpAddress(clientIp);
  const normalizedAllowedEntry = normalizeIpAddress(allowedEntry);

  if (!normalizedAllowedEntry.includes('/')) {
    return normalizedClientIp === normalizedAllowedEntry;
  }

  return isIpInCidr(normalizedClientIp, normalizedAllowedEntry);
}

function isIpInCidr(ip: string, cidr: string): boolean {
  const [range, prefixRaw] = cidr.split('/');
  if (!range || !prefixRaw) {
    return false;
  }

  const parsedIp = parseIp(ip);
  const parsedRange = parseIp(range);
  if (!parsedIp || !parsedRange || parsedIp.family !== parsedRange.family) {
    return false;
  }

  const prefix = Number(prefixRaw);
  const maxPrefix = parsedIp.family === 4 ? 32 : 128;
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxPrefix) {
    return false;
  }

  const fullBytes = Math.floor(prefix / 8);
  const remainingBits = prefix % 8;

  for (let index = 0; index < fullBytes; index += 1) {
    if (parsedIp.bytes[index] !== parsedRange.bytes[index]) {
      return false;
    }
  }

  if (remainingBits === 0) {
    return true;
  }

  const mask = (0xff << (8 - remainingBits)) & 0xff;
  return (parsedIp.bytes[fullBytes] & mask) === (parsedRange.bytes[fullBytes] & mask);
}

function parseIp(value: string): ParsedIp | null {
  const ip = normalizeIpAddress(value);
  const family = isIP(ip);

  if (family === 4) {
    const bytes = parseIpv4(ip);
    return bytes ? { family: 4, bytes } : null;
  }

  if (family === 6) {
    const bytes = parseIpv6(ip);
    return bytes ? { family: 6, bytes } : null;
  }

  return null;
}

function parseIpv4(value: string): Uint8Array | null {
  const parts = value.split('.');
  if (parts.length !== 4) {
    return null;
  }

  const bytes = parts.map((part) => Number(part));
  if (bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)) {
    return null;
  }

  return Uint8Array.from(bytes);
}

function parseIpv6(value: string): Uint8Array | null {
  const ipWithoutZone = value.split('%')[0];
  if (!ipWithoutZone) {
    return null;
  }

  if (ipWithoutZone === '::') {
    return new Uint8Array(16);
  }

  const doubleColonParts = ipWithoutZone.split('::');
  if (doubleColonParts.length > 2) {
    return null;
  }

  const leftParts = splitIpv6Parts(doubleColonParts[0]);
  const rightParts = doubleColonParts.length === 2 ? splitIpv6Parts(doubleColonParts[1]) : [];
  if (!leftParts || !rightParts) {
    return null;
  }

  let hextets: number[] = [];
  if (doubleColonParts.length === 1) {
    hextets = [...leftParts];
    if (hextets.length !== 8) {
      return null;
    }
  } else {
    const missing = 8 - (leftParts.length + rightParts.length);
    if (missing < 1) {
      return null;
    }

    hextets = [...leftParts, ...new Array<number>(missing).fill(0), ...rightParts];
  }

  if (hextets.length !== 8) {
    return null;
  }

  const bytes = new Uint8Array(16);
  hextets.forEach((hextet, index) => {
    bytes[index * 2] = (hextet >> 8) & 0xff;
    bytes[index * 2 + 1] = hextet & 0xff;
  });

  return bytes;
}

function splitIpv6Parts(value: string): number[] | null {
  if (!value) {
    return [];
  }

  const rawParts = value.split(':');
  const hextets: number[] = [];

  for (let index = 0; index < rawParts.length; index += 1) {
    const part = rawParts[index];
    if (!part) {
      return null;
    }

    if (part.includes('.')) {
      if (index !== rawParts.length - 1) {
        return null;
      }

      const ipv4Bytes = parseIpv4(part);
      if (!ipv4Bytes) {
        return null;
      }

      hextets.push((ipv4Bytes[0] << 8) + ipv4Bytes[1]);
      hextets.push((ipv4Bytes[2] << 8) + ipv4Bytes[3]);
      continue;
    }

    if (!/^[0-9a-fA-F]{1,4}$/.test(part)) {
      return null;
    }

    hextets.push(Number.parseInt(part, 16));
  }

  return hextets;
}
