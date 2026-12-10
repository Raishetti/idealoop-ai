import { NestFactory } from '@nestjs/core';
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';
import { AppModule } from './app.module';
import { configureApp, setupSwagger } from './bootstrap';

async function main() {
  const logger = WinstonModule.createLogger({
    level: process.env.LOG_LEVEL ?? 'info',
    transports: [
      new winston.transports.Console({
        format:
          process.env.NODE_ENV === 'production'
            ? winston.format.combine(winston.format.timestamp(), winston.format.json())
            : winston.format.combine(winston.format.timestamp(), winston.format.colorize(), winston.format.simple()),
      }),
    ],
  });
  const app = await NestFactory.create(AppModule, { logger });
  configureApp(app, process.env.CORS_ORIGINS ?? 'http://localhost:5173');
  setupSwagger(app);
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  logger.log(`IdeaLoop AI API on http://localhost:${port}/api/v1 (docs: /api/docs)`, 'Bootstrap');
}
main();
