import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuthUser, CurrentUser, Public } from '../../common/auth';
import { Errors } from '../../common/errors';
import { ForgotPasswordDto, LoginDto, ResetPasswordDto } from './auth.dto';
import { AuthService } from './auth.service';

const COOKIE = 'idealoop_rt';
const COOKIE_PATH = '/api/v1/auth';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  private setCookie(res: Response, token: string, maxAge: number) {
    // In production the frontend (Vercel) and backend (Render) are on different origins,
    // so the refresh cookie must be SameSite=None; Secure to be sent cross-site.
    const prod = this.config.get('NODE_ENV') === 'production';
    res.cookie(COOKIE, token, {
      httpOnly: true,
      secure: prod,
      sameSite: prod ? 'none' : 'strict',
      path: COOKIE_PATH,
      maxAge,
    });
  }

  private meta(req: Request) {
    return { ua: req.headers['user-agent'], ip: req.ip };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in; returns an access token and sets the refresh cookie' })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { refresh, ...result } = await this.auth.login(dto.email, dto.password, this.meta(req));
    this.setCookie(res, refresh.token, refresh.maxAgeMs);
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate the refresh cookie and issue a new access token' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { refresh, ...result } = await this.auth.refresh(req.cookies?.[COOKIE], this.meta(req));
    this.setCookie(res, refresh.token, refresh.maxAgeMs);
    return result;
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[COOKIE]);
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
    return { loggedOut: true };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('forgot-password')
  @HttpCode(200)
  async forgot(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
    return { message: 'If that email belongs to an account, a reset link is on its way.' };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('reset-password')
  @HttpCode(200)
  async reset(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto.token, dto.newPassword);
    return { message: 'Password updated. Sign in with your new password.' };
  }

  @ApiBearerAuth()
  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const u = await this.auth.loadSessionUser(user.id);
    if (!u) throw Errors.unauthenticated();
    return u;
  }

  @Public()
  @Get('demo-accounts')
  @ApiOperation({ summary: 'Demo role switcher accounts (DEMO_MODE only; no passwords)' })
  async demo() {
    if (!this.config.get('DEMO_MODE')) throw Errors.notFound();
    return this.auth.demoAccounts();
  }
}
