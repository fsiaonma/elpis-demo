import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@fsiaonma/elpis/nest';
import { Request, Response } from 'express';
import * as jwt from 'jsonwebtoken';
import { UserService } from '../user/user.service';
import { ADMIN_ONLY } from './admin-only.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';

const WHITE_LIST = [
  '/view/auth/login',
  '/api/auth/login',
  '/api/auth/logout',
];

function getCookie(request: Request, name: string): string | undefined {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) {
    return undefined;
  }

  const cookieText = Array.isArray(cookieHeader)
    ? cookieHeader.join(';')
    : cookieHeader;

  for (const part of cookieText.split(';')) {
    const cookie = part.trim();
    const separatorIndex = cookie.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }
    const key = cookie.slice(0, separatorIndex);
    if (key === name) {
      return decodeURIComponent(cookie.slice(separatorIndex + 1));
    }
  }

  return undefined;
}

@Injectable()
export class AuthTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
    private readonly users: UserService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const path = request.path;

    if (WHITE_LIST.includes(path)) {
      return true;
    }

    let isLogin = true;
    const token = getCookie(request, 'token');

    if (!token) {
      isLogin = false;
    } else {
      try {
        const jwtSecretKey = this.configService.get('jwtSecreKey') as string;
        if (typeof jwtSecretKey !== 'string' || jwtSecretKey.trim().length < 32) throw new Error('登录服务暂不可用');
        const decoded = jwt.verify(token, jwtSecretKey, { algorithms: ['HS256'] });
        const id = typeof decoded === 'object' && decoded.userId;
        if (typeof id !== 'string' || !id || id.trim() !== id || !(await this.users.isActive(id))) {
          isLogin = false;
        } else {
          request.userId = id;
        }
      } catch {
        isLogin = false;
      }
    }

    if (!isLogin) {
      response.cookie('token', '', {
        expires: new Date(0),
      });

      const url = request.originalUrl || request.url;
      if (url.indexOf('api') > -1) {
        throw new HttpException(
          {
            success: false,
            code: 50000,
            message: '请重新登录',
          },
          HttpStatus.OK,
        );
      }

      response.redirect(302, `/view/auth/login?callback=${url}`);
      throw new HttpException('', HttpStatus.FOUND);
    }

    if (this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY, [context.getHandler(), context.getClass()])) {
      const admins = this.configService.get('demoAdminIds');
      if (!Array.isArray(admins) || !admins.includes(request.userId)) {
        throw new HttpException({ success: false, code: 40301, message: '没有操作权限' }, HttpStatus.OK);
      }
    }
    return true;
  }
}
