import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

/** Shared HTTP setup for main.ts and the integration tests, so tests exercise the real pipeline. */
export function configureApp(app: INestApplication, corsOrigins: string) {
  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: corsOrigins.split(',').map((o) => o.trim()), credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
}

export function setupSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('IdeaLoop AI API')
    .setDescription('Innovation management with multi-agent AI evaluation. All responses use the { success, data, meta?, requestId } envelope.')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config), { jsonDocumentUrl: 'api/docs-json' });
}
