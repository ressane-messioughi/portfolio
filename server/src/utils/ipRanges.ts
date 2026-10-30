import { isIP } from "node:net";

// API v1.9 §6 nonies (anti-SSRF) et §0 (journaux : IP tronquée).

/** "a.b.c.d" → entier non signé 32 bits (null si invalide). */
function ipv4ToInt(ip: string): number | null {
  if (isIP(ip) !== 4) return null;
  return ip.split(".").reduce((acc, part) => acc * 256 + Number(part), 0);
}

/** IPv6 (formes compressées et IPv4 finale en notation pointée admises, sans zone) → 16 octets. */
export function ipv6ToBytes(ip: string): number[] | null {
  if (isIP(ip) !== 6 || ip.includes("%")) return null;
  let text = ip.toLowerCase();
  const tailV4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (tailV4) {
    const n = ipv4ToInt(tailV4[1]!);
    if (n === null) return null;
    text = `${text.slice(0, tailV4.index)}${((n >>> 16) & 0xffff).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head = "", tail = "", ...rest] = text.split("::");
  if (rest.length > 0) return null;
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const compressed = text.includes("::");
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (!compressed && missing !== 0)) return null;
  const groups = [...left, ...Array<string>(compressed ? missing : 0).fill("0"), ...right];
  if (groups.length !== 8) return null;
  const bytes: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const v = parseInt(g, 16);
    bytes.push(v >> 8, v & 0xff);
  }
  return bytes;
}

type V4Range = [base: string, prefix: number];
type V6Range = [bytes: number[], prefix: number];

const BLOCKED_V4: V4Range[] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24], // v1.9.1 (S-14) : relais 6to4 anycast
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

const v6 = (ip: string): number[] => ipv6ToBytes(ip)!;
/** v1.9.1 (S-14) : IPv6 en liste blanche — seule l'unicast globale `2000::/3` est publique… */
const ALLOWED_V6: V6Range = [v6("2000::"), 3];
/** …moins `2001::/23` (protocoles IETF, dont Teredo `2001::/32`) et `2001:db8::/32` (documentation). */
const BLOCKED_V6: V6Range[] = [
  [v6("2001::"), 23],
  [v6("2001:db8::"), 32],
];

function inV4(n: number, [base, prefix]: V4Range): boolean {
  const b = ipv4ToInt(base)!;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return ((n & mask) >>> 0) === ((b & mask) >>> 0);
}

function inV6(bytes: number[], [base, prefix]: V6Range): boolean {
  for (let bit = 0; bit < prefix; bit += 8) {
    const remaining = Math.min(8, prefix - bit);
    const mask = (0xff << (8 - remaining)) & 0xff;
    const i = bit / 8;
    if ((bytes[i]! & mask) !== (base[i]! & mask)) return false;
  }
  return true;
}

const bytesToV4 = (b: number[]): string => b.join(".");

/**
 * IPv4 embarquée dans une IPv6, vérifiée comme IPv4 (v1.9.1, contrat §6 nonies) : `::ffff:0:0/96` (mappée),
 * `64:ff9b::/96` (NAT64), `2002::/16` (6to4, octets 2..5). Toute autre forme (`::/96` compatible, `::`, `::1`,
 * `::ffff:0:0:0/96`, `64:ff9b:1::/48`…) relève de la liste blanche IPv6, donc est refusée.
 */
function embeddedV4(bytes: number[]): string | null {
  const zeros = (from: number, to: number) => bytes.slice(from, to).every((b) => b === 0);
  if (zeros(0, 10) && bytes[10] === 0xff && bytes[11] === 0xff) return bytesToV4(bytes.slice(12));
  if (bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b && zeros(4, 12)) {
    return bytesToV4(bytes.slice(12));
  }
  if (bytes[0] === 0x20 && bytes[1] === 0x02) return bytesToV4(bytes.slice(2, 6));
  return null;
}

/** true si l'adresse est publique (ni privée, ni réservée, ni spéciale). Toute valeur illisible est refusée. */
export function isPublicIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) {
    const n = ipv4ToInt(ip)!;
    return !BLOCKED_V4.some((r) => inV4(n, r));
  }
  if (version !== 6) return false;
  const bytes = ipv6ToBytes(ip);
  if (!bytes) return false;
  const v4 = embeddedV4(bytes);
  if (v4 !== null) return isPublicIp(v4);
  return inV6(bytes, ALLOWED_V6) && !BLOCKED_V6.some((r) => inV6(bytes, r));
}

/** IP tronquée pour les journaux : /24 en IPv4, /48 en IPv6 (IPv4 mappée traitée en IPv4). */
export function truncateIp(ip: string | undefined): string | null {
  if (!ip) return null;
  const plain = ip.startsWith("::ffff:") && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip;
  if (isIP(plain) === 4) return `${plain.split(".").slice(0, 3).join(".")}.0/24`;
  const bytes = ipv6ToBytes(plain);
  if (!bytes) return null;
  const groups = [0, 2, 4].map((i) => ((bytes[i]! << 8) | bytes[i + 1]!).toString(16));
  const prefix = groups.join(":").replace(/(^|:)0(:0)*$/, "");
  return `${prefix}::/48`;
}
