
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { app } from '../../../src/app.js';
import { env } from '../../../src/config/env.js';
import { prisma } from '../../../src/services/prisma.js';

describe('SECURITY - Projects authorization', () => {
  const createdUserIds = [];
  const createdProjectIds = [];

  let userA;
  let userB;
  let tokenA;
  let tokenB;

  beforeAll(async () => {
    await prisma.$connect();

    userA = await prisma.user.create({
      data: {
        nom: 'Security User A',
        email: `security-a-${randomUUID()}@example.com`,
        motDePasseHash: 'test-hash-not-used',
      },
    });

    userB = await prisma.user.create({
      data: {
        nom: 'Security User B',
        email: `security-b-${randomUUID()}@example.com`,
        motDePasseHash: 'test-hash-not-used',
      },
    });

    createdUserIds.push(userA.id, userB.id);

    tokenA = jwt.sign(
      { id: userA.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    tokenB = jwt.sign(
      { id: userB.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    const project = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ nom: 'Private project of User A' });

    expect(project.status).toBe(201);

    createdProjectIds.push(project.body.id);
  });

  afterAll(async () => {
    if (createdProjectIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { projetId: { in: createdProjectIds } },
      });

      await prisma.membership.deleteMany({
        where: { projetId: { in: createdProjectIds } },
      });

      await prisma.project.deleteMany({
        where: { id: { in: createdProjectIds } },
      });
    }

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }

    await prisma.$disconnect();
  });

  it('prevents User B from accessing User A projects', async () => {
    const response = await request(app)
      .get('/projects')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);

    expect(
      response.body.some(
        (project) => project.id === createdProjectIds[0],
      ),
    ).toBe(false);
  });

  it('rejects mass assignment of the ADMIN role', async () => {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        nom: 'Unauthorized admin project',
        role: 'ADMIN',
      });

    expect(response.status).toBe(400);
  });

  it('rejects mass assignment of another user ID', async () => {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        nom: 'Impersonation attempt',
        utilisateurId: userA.id,
      });

    expect(response.status).toBe(400);
  });

  it('does not expose sensitive user information in project responses', async () => {
    const response = await request(app)
      .get('/projects')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);

    expect(response.body[0]).toEqual({
      id: createdProjectIds[0],
      nom: 'Private project of User A',
      role: 'ADMIN',
    });

    expect(response.text).not.toContain('motDePasseHash');
    expect(response.text).not.toContain(userA.email);
    expect(response.text).not.toContain(userB.email);
  });
});
