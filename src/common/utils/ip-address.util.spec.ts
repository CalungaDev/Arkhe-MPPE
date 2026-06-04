import { isIpInAllowlist, normalizeIpAddress } from './ip-address.util';

describe('ip-address util', () => {
  describe('normalizeIpAddress', () => {
    it('normalizes ipv4-mapped ipv6', () => {
      expect(normalizeIpAddress('::ffff:203.0.113.7')).toBe('203.0.113.7');
    });

    it('keeps native ipv6 unchanged', () => {
      expect(normalizeIpAddress('2001:db8::1')).toBe('2001:db8::1');
    });
  });

  describe('isIpInAllowlist', () => {
    it('matches exact ipv4', () => {
      expect(isIpInAllowlist('203.0.113.7', '203.0.113.7')).toBe(true);
      expect(isIpInAllowlist('203.0.113.8', '203.0.113.7')).toBe(false);
    });

    it('matches ipv4 cidr', () => {
      expect(isIpInAllowlist('203.0.113.7', '203.0.113.0/24')).toBe(true);
      expect(isIpInAllowlist('203.0.114.7', '203.0.113.0/24')).toBe(false);
    });

    it('matches ipv6 cidr', () => {
      expect(isIpInAllowlist('2001:db8::1', '2001:db8::/32')).toBe(true);
      expect(isIpInAllowlist('2001:db9::1', '2001:db8::/32')).toBe(false);
    });

    it('matches ipv4-mapped ipv6 against ipv4 cidr', () => {
      expect(isIpInAllowlist('::ffff:10.10.10.5', '10.10.10.0/24')).toBe(true);
    });

    it('returns false for invalid cidr', () => {
      expect(isIpInAllowlist('203.0.113.7', '203.0.113.0/99')).toBe(false);
    });
  });
});
