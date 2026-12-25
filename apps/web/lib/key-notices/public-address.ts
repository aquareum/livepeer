import { BlockList, isIP, isIPv4 } from "node:net";

/** What IPv4 keeps for private networks, single machines, documentation, groups and the future. */
const NOT_PUBLIC_V4: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];
/** Within 2000::/3, the only part of IPv6 in public use: tunnels that can carry a private IPv4 address, and documentation. */
const NOT_PUBLIC_V6: ReadonlyArray<readonly [string, number]> = [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]];

const v4 = new BlockList();
for (const [net, bits] of NOT_PUBLIC_V4) v4.addSubnet(net, bits, "ipv4");
const v6 = new BlockList();
for (const [net, bits] of NOT_PUBLIC_V6) v6.addSubnet(net, bits, "ipv6");
const inUse = new BlockList();
inUse.addSubnet("2000::", 3, "ipv6");

/** Whether an address is a machine on the public internet. Anything that isn't plainly one is not. */
export function isPublicAddress(address: string): boolean {
  if (isIP(address) === 0) return false;
  return isIPv4(address) ? !v4.check(address, "ipv4") : inUse.check(address, "ipv6") && !v6.check(address, "ipv6");
}
