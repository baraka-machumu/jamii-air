import { fakeOutcome } from './fake-payment.provider.js';

describe('fakeOutcome', () => {
  it('gives the test outcomes only to the test numbers …0000-…0003', () => {
    expect(fakeOutcome('255712340000')).toBe('0');
    expect(fakeOutcome('255712340001')).toBe('1');
    expect(fakeOutcome('255712340002')).toBe('2');
    expect(fakeOutcome('255712340003')).toBe('3');
  });

  it('pays every other number, whatever its last digit (a tester’s own phone ending in 3 was held)', () => {
    for (const msisdn of ['255754321053', '255754321050', '255754321001', '255754321102', '255754320004', '255754321009']) {
      expect(fakeOutcome(msisdn)).toBe('paid');
    }
  });
});
