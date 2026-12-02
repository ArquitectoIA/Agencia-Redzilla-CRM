import { NestFactory } from '@nestjs/core';
import { Logger, StandardSchemaValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';

async function bootstrap() {
  const config = env();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  // Detrás de Caddy: sin esto todas las peticiones llegan con la IP del proxy y el límite de velocidad sería global.
  if (config.NODE_ENV === 'production') app.set('trust proxy', 1);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableCors({ origin: config.APP_URL, credentials: true });
  app.enableShutdownHooks();

  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle('Redzy API').setVersion('1.0').addBearerAuth().addApiKey({ type: 'apiKey', in: 'header', name: 'X-Account-Id' }, 'account').build(),
  );
  SwaggerModule.setup('api/docs', app, doc);

  await app.listen(config.PORT);
  Logger.log(`Redzy API escuchando en http://localhost:${config.PORT}/api (docs en /api/docs)`, 'Bootstrap');
}
await bootstrap();
