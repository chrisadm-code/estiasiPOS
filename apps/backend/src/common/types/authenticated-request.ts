import type { SessionUser } from '@estiasipos-restaurant/types';
import type { Request } from 'express';

export interface AuthenticatedRequest extends Request {
  user: SessionUser;
}
