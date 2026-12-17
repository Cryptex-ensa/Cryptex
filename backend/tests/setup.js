process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??= 'postgresql://cryptex:cryptex_dev_only@localhost:5432/cryptex_test?schema=public';
process.env.JWT_SECRET ??= 'test-only-jwt-secret-with-at-least-32-characters';
process.env.ENCRYPTION_KEY ??= 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
