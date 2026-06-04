import { buildPartnerApiKey, extractPartnerApiKeyPrefix } from './api-key.util';

describe('api-key util', () => {
  it('deve extrair prefixo de chave valida', () => {
    const apiKey = buildPartnerApiKey({
      prefix: 'a1b2c3d4e5f6',
      secret: 'abcdef123456',
    });

    expect(extractPartnerApiKeyPrefix(apiKey)).toBe('a1b2c3d4e5f6');
  });

  it('deve retornar null para chave invalida', () => {
    expect(extractPartnerApiKeyPrefix('qualquer_coisa')).toBeNull();
    expect(extractPartnerApiKeyPrefix('arkhe_test_prefix_secret')).toBeNull();
  });
});
