import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { prisma } from '../src/services/prisma.js';

afterAll(async () => {
  await prisma.$disconnect();
});

describe('API initiale', () => {
  it('expose un endpoint health sans base de données', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('répond avec une erreur JSON stable pour une route inconnue', async () => {
    const response = await request(app).get('/route-inconnue');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
