
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

import { app } from '../../../src/app.js';
import { env } from '../../../src/config/env.js';

describe('Projects - Security Tests', () => {
  const endpoints = [
    {
      method: 'get',
      path: '/projects',
    },
    {
      method: 'post',
      path: '/projects',
      body: { nom: 'Security test project' },
    },
  ];

  describe('Authentication protection', () => {
    it.each(endpoints)(
      '$method $path - rejects requests without a token',
      async ({ method, path, body }) => {
        const response = await request(app)[method](path)
          .send(body);

        expect(response.status).toBe(401);
      },
    );

    it.each(endpoints)(
      '$method $path - rejects an invalid token',
      async ({ method, path, body }) => {
        const response = await request(app)[method](path)
          .set('Authorization', 'Bearer invalid.token.value')
          .send(body);

        expect(response.status).toBe(401);
      },
    );

    it.each(endpoints)(
      '$method $path - rejects a token signed with another secret',
      async ({ method, path, body }) => {
        const forgedToken = jwt.sign(
          { id: 'security-test-user' },
          'another-secret-that-is-not-the-application-secret',
          { expiresIn: '1h' },
        );

        const response = await request(app)[method](path)
          .set('Authorization', `Bearer ${forgedToken}`)
          .send(body);

        expect(response.status).toBe(401);
      },
    );

    it.each(endpoints)(
      '$method $path - rejects an expired token',
      async ({ method, path, body }) => {
        const expiredToken = jwt.sign(
          { id: 'security-test-user' },
          env.JWT_SECRET,
          { expiresIn: -1 },
        );

        const response = await request(app)[method](path)
          .set('Authorization', `Bearer ${expiredToken}`)
          .send(body);

        expect(response.status).toBe(401);
      },
    );
  });
});
