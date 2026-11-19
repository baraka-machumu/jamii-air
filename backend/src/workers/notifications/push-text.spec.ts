import { messagePushText, pushLanguage, pushText } from './push-text.js';

describe('push text', () => {
  it('prefers the device language, then the account language, else English', () => {
    expect(pushLanguage('sw', 'en')).toBe('sw');
    expect(pushLanguage('en', 'sw')).toBe('en');
    expect(pushLanguage(null, 'sw')).toBe('sw');
    expect(pushLanguage('sw-TZ', null)).toBe('sw');
    expect(pushLanguage('fr', null)).toBe('en');
    expect(pushLanguage(null, null)).toBe('en');
  });

  it('names the actor in every type and language', () => {
    for (const lang of ['en', 'sw'] as const) {
      for (const type of ['LIKE', 'COMMENT', 'REPLY', 'FOLLOW', 'FOLLOW_REQUEST', 'FOLLOW_ACCEPTED'] as const) {
        const text = pushText(type, 'amina', lang);
        expect(text.title).toBe('Kidili');
        expect(text.body).toMatch(/^amina /);
      }
    }
    expect(pushText('FOLLOW', 'neema', 'sw').body).toBe('neema ameanza kukufuata');
    expect(pushText('FOLLOW_REQUEST', 'neema', 'en').body).toBe('neema asked to follow you');
    expect(pushText('SELLER_APPROVED', 'neema', 'en').body).not.toContain('neema'); // about your own application
    expect(pushText('SELLER_REJECTED', 'neema', 'sw').body).toMatch(/^Ombi lako/);
  });
});

describe('chat push text (BR-CH-02, 04)', () => {
  it('shows the sender and what they sent; a request only names them', () => {
    expect(messagePushText({ sender: 'juma', kind: 'TEXT', body: 'Habari', isRequest: false }, 'en')).toEqual({ title: 'juma', body: 'Habari' });
    expect(messagePushText({ sender: 'juma', kind: 'PHOTO', body: null, isRequest: false }, 'sw').body).toBe('Ametuma picha');
    expect(messagePushText({ sender: 'juma', kind: 'PHOTO', body: 'Angalia hii', isRequest: false }, 'en').body).toBe('Sent a photo: Angalia hii');
    expect(messagePushText({ sender: 'juma', kind: 'STORY_REPLY', body: 'Poa!', isRequest: false }, 'en').body).toBe('Replied to your story: Poa!');
    expect(messagePushText({ sender: 'juma', kind: 'TEXT', body: 'secret', isRequest: true }, 'en'))
      .toEqual({ title: 'Kidili', body: 'juma sent you a message request' });
  });
});
