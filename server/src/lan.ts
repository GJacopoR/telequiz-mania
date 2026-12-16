import { networkInterfaces } from 'node:os';

const VIRTUAL = /^(docker|br-|veth|utun|tun|tap|bridge|vmnet|vboxnet|awdl|llw|tailscale|zt|wg)|vEthernet|VirtualBox|VMware|WSL|VPN/i;
const PHYSICAL = /^(en|eth|wl|wi-?fi)/i;

function score(name: string, address: string) {
  let points = PHYSICAL.test(name) ? 10 : 0;
  if (address.startsWith('192.168.')) points += 3;
  else if (address.startsWith('10.')) points += 2;
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) points += 1;
  return points;
}

// Most likely address first.
export function getLanAddresses(): string[] {
  if (process.env.LAN_IP) return [process.env.LAN_IP];

  return Object.entries(networkInterfaces())
    .flatMap(([name, infos = []]) => infos.map((info) => ({ name, ...info })))
    .filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.') && !VIRTUAL.test(i.name))
    .sort((a, b) => score(b.name, b.address) - score(a.name, a.address))
    .map((i) => i.address);
}
