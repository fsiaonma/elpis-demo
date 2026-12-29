import { SetMetadata } from '@nestjs/common';

export const ADMIN_ONLY = 'demo:adminOnly';
export const AdminOnly = () => SetMetadata(ADMIN_ONLY, true);
