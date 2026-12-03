import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { securityHeaders } from './common/security-headers';
import { SECRET_HINT, assertSecrets } from './common/secrets';

async function bootstrap() {
  // A guessable JWT secret lets anyone mint an administrator token, so check before serving anything.
  // In production this throws and the server does not start.
  assertSecrets(process.env, (m) => console.warn(`${m}\n  ${SECRET_HINT}`));

  const production = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', 1); // so req.ip is the caller, not the proxy, which the rate limits depend on
  app.use(securityHeaders({ production }));
  // A deliberate limit rather than Express's default, and small: this API takes JSON, not files.
  // Uploads do not come through here; they go straight to storage with a signed link.
  app.use(json({ limit: process.env.MAX_BODY_SIZE || '256kb' }));
  app.use(urlencoded({ extended: false, limit: '64kb' }));
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  /**
   * The API reference is a complete map of every route and every field, which is a head start for
   * anyone attacking the site. It is on outside production, and in production only when
   * ENABLE_API_DOCS=true is set deliberately.
   */
  if (!production || process.env.ENABLE_API_DOCS === 'true') {
    const config = new DocumentBuilder()
      .setTitle('System Backend')
      .setVersion('0.1.0')
      .addBearerAuth()
      .addSecurityRequirements('bearer') // send the token on every request from /docs
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
    console.log('API reference at /docs');
  }

  // Listen on IPv4 explicitly. On some Windows setups the default is IPv6 only, which other local programs cannot reach.
  await app.listen(process.env.PORT ?? 3000, process.env.HOST ?? '0.0.0.0');
}
bootstrap();
