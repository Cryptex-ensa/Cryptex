import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middlewares/error-handler.js';
import { notFoundHandler } from './middlewares/not-found.js';
import { authRouter } from './routes/auth.js';
import { twoFactorRouter } from './routes/auth-2fa.js';
import { projectsListRouter } from './routes/projects-list.js';
import { projectsRouter } from './routes/projects.js';
import { secretsCreateRouter } from './routes/secrets-create.js';
import { secretsListRouter } from './routes/secrets-list.js';
import { secretsRevealRouter } from './routes/secrets-reveal.js';
import { secretsUpdateRouter } from './routes/secrets-update.js';
import { secretsDeleteRouter } from './routes/secrets-delete.js';
import { membersAddRouter } from './routes/members-add.js';
import { membersListRouter } from './routes/members-list.js';
import { membersRoleRouter } from './routes/members-role.js';
import { membersRemoveRouter } from './routes/members-remove.js';
import { membersLeaveRouter } from './routes/members-leave.js';
import { auditListRouter } from './routes/audit-list.js';
import { notificationsRouter } from './routes/notifications.js';
import { alertsListRouter } from './routes/alerts-list.js';

export const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json({ limit: '16kb' }));

app.get('/health', (_request, response) => {
  response.status(200).json({ status: 'ok' });
});

app.use('/auth', authRouter);
app.use('/auth/2fa', twoFactorRouter);
app.use('/projects', projectsListRouter);
app.use('/projects', projectsRouter);
app.use('/projects', secretsCreateRouter);
app.use('/projects', secretsListRouter);
app.use('/projects', secretsRevealRouter);
app.use('/projects', secretsUpdateRouter);
app.use('/projects', secretsDeleteRouter);
app.use('/projects', membersAddRouter);
app.use('/projects', membersListRouter);
app.use('/projects', membersRoleRouter);
app.use('/projects', membersRemoveRouter);
app.use('/projects', membersLeaveRouter);
app.use('/projects', auditListRouter);
app.use('/notifications', notificationsRouter);
app.use('/projects', alertsListRouter);

app.use(notFoundHandler);
app.use(errorHandler);

