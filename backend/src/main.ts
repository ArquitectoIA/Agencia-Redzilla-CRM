import { NestFactory } from '@nestjs/core';
import { Logger, StandardSchemaValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';
import { applyTrustProxy } from './common/trust-proxy.js';
import { mountPublicApiDocs } from './modules/public-api/public-api-docs.js';

async function bootstrap() {
  const config = env();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  applyTrustProxy(app, config.NODE_ENV);
  // Los lotes de historial de WhatsApp (coexistencia) pesan más que los 100 kb por defecto; la firma se verifica sobre el cuerpo completo.
  app.useBodyParser('json', { limit: '3mb' });
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableCors({ origin: config.APP_URL, credentials: true });
  app.enableShutdownHooks();

  // La documentación de la API no se publica en producción: sería un mapa gratuito de rutas para cualquiera.
  const docsEnabled = config.NODE_ENV !== 'production';
  if (docsEnabled) {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('Redzy API').setVersion('1.0').addBearerAuth().addApiKey({ type: 'apiKey', in: 'header', name: 'X-Account-Id' }, 'account').build(),
    );
    SwaggerModule.setup('api/docs', app, doc);
  }

  // La documentación de la API pública sí se publica, también en producción: es el contrato que usan los integradores.
  // Solo describe las rutas /v1 (que ya exigen llave), ninguna ruta interna. PUBLIC_API_DOCS=false la apaga.
  mountPublicApiDocs(app, config.PUBLIC_API_DOCS);

  await app.listen(config.PORT);
  Logger.log(
    `Redzy API escuchando en http://localhost:${config.PORT}/api${docsEnabled ? ' (docs internas en /api/docs)' : ''}${config.PUBLIC_API_DOCS ? ' (API pública en /api/v1/docs)' : ''}`,
    'Bootstrap',
  );
}
await bootstrap();
