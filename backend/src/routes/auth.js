import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { prisma } from '../services/prisma.js';
import { env } from '../config/env.js';
import { loginRateLimit, resetLoginAttempts } from '../middlewares/login-rate-limit.js';
import { signTwoFactorChallenge } from './auth-2fa.js';

const BCRYPT_ROUNDS = 12;
const MAX_PASSWORD_BYTES = 72;
const dummyPasswordHash = bcrypt.hash(randomBytes(32).toString('base64url'), BCRYPT_ROUNDS);

const registrationSchema = z.strictObject({
  nom: z.string().trim().min(1, 'Le nom est obligatoire.').max(120, 'Le nom est trop long.'),
  email: z.string()
    .trim()
    .toLowerCase()
    .pipe(z.email('L’adresse e-mail est invalide.').max(320, 'L’adresse e-mail est trop longue.')),
  motDePasse: z.string()
    .refine((value) => Array.from(value).length >= 12,
      'Le mot de passe doit contenir au moins 12 caractères.')
    .refine((value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES,
      'Le mot de passe dépasse la limite prise en charge.'),
});

const loginSchema = z.strictObject({
  email: z.string()
    .trim()
    .toLowerCase()
    .pipe(z.email('L’adresse e-mail est invalide.').max(320, 'L’adresse e-mail est trop longue.')),
  motDePasse: z.string()
    .min(1, 'Le mot de passe est obligatoire.')
    .refine((value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES,
      'Le mot de passe dépasse la limite prise en charge.'),
});

export const authRouter = Router();

authRouter.post('/register', async (request, response, next) => {
  const parsed = registrationSchema.safeParse(request.body);

  if (!parsed.success) {
    const error = new Error('Les données d’inscription sont invalides.');
    error.status = 400;
    return next(error);
  }

  try {
    const { nom, email, motDePasse } = parsed.data;

    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      const conflict = new Error('Cet e-mail est déjà utilisé.');
      conflict.status = 409;
      return next(conflict);
    }

    const motDePasseHash = await bcrypt.hash(motDePasse, BCRYPT_ROUNDS);
    const user = await prisma.user.create({
      data: { nom, email, motDePasseHash },
      select: { id: true, nom: true, email: true },
    });

    return response.status(201).json(user);
  } catch (error) {
    if (error?.code === 'P2002') {
      const conflict = new Error('Cet e-mail est déjà utilisé.');
      conflict.status = 409;
      return next(conflict);
    }

    return next(error);
  }
});

authRouter.post('/login', (request, response, next) => {
  const parsed = loginSchema.safeParse(request.body);

  if (!parsed.success) {
    const error = new Error('Les données de connexion sont invalides.');
    error.status = 400;
    return next(error);
  }

  request.loginInput = parsed.data;
  return next();
}, loginRateLimit, async (request, response, next) => {
  try {
    const { email, motDePasse } = request.loginInput;
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, motDePasseHash: true, deuxFacteursActive: true },
    });
    const hashToCompare = user?.motDePasseHash ?? await dummyPasswordHash;
    const passwordMatches = await bcrypt.compare(motDePasse, hashToCompare);

    if (!user || !passwordMatches) {
      const error = new Error('E-mail ou mot de passe incorrect.');
      error.status = 401;
      return next(error);
    }

    // CRY-37 : mot de passe correct, mais le code de l'application est encore exigé.
    if (user.deuxFacteursActive === true) {
      resetLoginAttempts(request);
      return response.status(200).json({ deuxFacteurs: true, jetonTemporaire: signTwoFactorChallenge(user.id) });
    }

    const jeton = jwt.sign(
      { id: user.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    resetLoginAttempts(request);
    return response.status(200).json({ jeton });
  } catch (error) {
    return next(error);
  }
});
