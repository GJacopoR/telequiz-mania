import { networkInterfaces } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLanAddresses } from '../src/lan';

vi.mock('node:os', () => ({ networkInterfaces: vi.fn() }));

function mockInterfaces(addresses: Record<string, string>) {
  const entries = Object.entries(addresses).map(([name, address]) => [
    name,
    [{ address, family: 'IPv4', internal: address.startsWith('127.') }],
  ]);
  vi.mocked(networkInterfaces).mockReturnValue(Object.fromEntries(entries));
}

afterEach(() => vi.unstubAllEnvs());

describe('getLanAddresses', () => {
  it('prefers the Wi-Fi address over other networks', () => {
    mockInterfaces({ other0: '10.0.0.5', en1: '172.16.0.4', en0: '192.168.1.20' });
    expect(getLanAddresses()).toEqual(['192.168.1.20', '172.16.0.4', '10.0.0.5']);
  });

  it('ignores loopback, link-local, VPN and virtual interfaces', () => {
    mockInterfaces({
      lo0: '127.0.0.1',
      en5: '169.254.10.1',
      utun3: '10.8.0.2',
      docker0: '172.17.0.1',
      'vEthernet (WSL)': '172.20.0.1',
      'Wi-Fi': '192.168.0.7',
    });
    expect(getLanAddresses()).toEqual(['192.168.0.7']);
  });

  it('returns nothing without a network', () => {
    mockInterfaces({ lo0: '127.0.0.1' });
    expect(getLanAddresses()).toEqual([]);
  });

  it('lets LAN_IP override detection', () => {
    vi.stubEnv('LAN_IP', '192.168.9.9');
    mockInterfaces({ en0: '192.168.1.20' });
    expect(getLanAddresses()).toEqual(['192.168.9.9']);
  });
});
