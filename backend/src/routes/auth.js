import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '../services/prisma.js';

const BCRYPT_ROUNDS = 12;
const MAX_PASSWORD_BYTES = 72;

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
