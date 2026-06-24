import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ValidationPipe, Logger, VersioningType } from '@nestjs/common';
import 'reflect-metadata';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const compression = require('compression');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const cookieParser = require('cookie-parser');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const helmet = require('helmet');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const express = require('express');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const rateLimit = require('express-rate-limit');
import { ConfigService } from '@nestjs/config';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { EnvValidationService } from './config/env-validation.service.js';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create(AppModule);
  const httpApp = app.getHttpAdapter().getInstance();
  if (typeof httpApp.disable === 'function') {
    httpApp.disable('x-powered-by');
  }

  // Validate all required environment variables via ConfigService
  const envValidation = app.get(EnvValidationService);
  envValidation.validateRequired();
  envValidation.validateProduction();

  const configService = app.get(ConfigService);

  // Enable graceful shutdown hooks for Prisma disconnection
  app.enableShutdownHooks();
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  // Apply Helmet for secure HTTP headers with CSP
  const isProduction = configService.get<string>('nodeEnv') === 'production';
  app.use(
    helmet({
      contentSecurityPolicy: isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "https://static.pokpay.io"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:', 'https://static.pokpay.io'],
              connectSrc: ["'self'", 'https://api.pokpay.io', 'https://api-staging.pokpay.io'],
              fontSrc: ["'self'"],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
              formAction: ["'self'", 'https://api.pokpay.io', 'https://api-staging.pokpay.io'],
            },
          }
        : false,
      crossOriginEmbedderPolicy: isProduction,
      hsts: isProduction
        ? { maxAge: 31536000, includeSubDomains: true, preload: true }
        : false,
    }),
  );

  // Enable gzip/brotli response compression
  app.use(compression());

  const frontendOrigin = configService.get<string>('frontend.origin', 'http://localhost:3000');

  // Enable CORS for client browser requests
  const isDev = configService.get<string>('nodeEnv') === 'development';
  const allowedOrigins = isDev
    ? [frontendOrigin, 'http://localhost:3000', 'http://127.0.0.1:3000']
    : [frontendOrigin, 'https://kartela.al'];
  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
  });

  // Enable Cookie parser middleware for HttpOnly refresh tokens
  app.use(cookieParser());

  // Raise body-parser limits so logo/avatar uploads don't 413.
  // NestJS/NEX-185: default is 100KB; raise to 5 MB for base64 logos + JSON payloads.
  const jsonParser = express.json({ limit: '5mb' });
  const urlencodedParser = express.urlencoded({ extended: true, limit: '5mb' });
  app.use(jsonParser);
  app.use(urlencodedParser);

  // Enable URI-based API versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
    prefix: 'api/v',
  });

  // Rate limits configurable via environment variables
  const rateLimitWindow = configService.get<number>('rateLimit.windowMs', 15 * 60 * 1000);
  const rateLimitGeneralMax = configService.get<number>('rateLimit.generalMax', 200);
  const rateLimitAuthMax = configService.get<number>('rateLimit.authMax', 15);

  // General API Rate Limiting
  app.use(
    rateLimit({
      windowMs: rateLimitWindow,
      max: rateLimitGeneralMax,
      message: {
        statusCode: 429,
        error: 'Too Many Requests',
        message: 'Too many requests from this IP, please try again later',
      },
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // Stricter Auth Endpoint Rate Limiting
  const authLimiter = rateLimit({
    windowMs: rateLimitWindow,
    max: rateLimitAuthMax,
    message: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many verification attempts, please try again after 15 minutes',
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/v1/auth/login', authLimiter);
  app.use('/api/v1/auth/mfa/verify', authLimiter);

  // Rate limit registration to prevent abuse
  const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5,
    message: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many registration attempts from this IP, please try again later',
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/v1/auth/register', registerLimiter);

  // Rate limit forgot-password to prevent abuse
  const forgotPasswordLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 3,
    message: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many password reset requests, please try again later',
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/v1/auth/forgot-password', forgotPasswordLimiter);
  // Rate limit contact form to prevent email flooding
  const contactLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    message: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many contact form submissions, please try again later',
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/v1/contact', contactLimiter);

  // Rate limit resend-verification to prevent email abuse
  const resendLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    message: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many verification emails sent, please try again later',
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/v1/auth/resend-verification', resendLimiter);

  // Rate limit token refresh
  const refreshLimiter = rateLimit({
    windowMs: rateLimitWindow,
    max: rateLimitAuthMax,
    message: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many token refresh attempts, please try again later',
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/v1/auth/refresh', refreshLimiter);
  app.use('/api/v1/auth/google', refreshLimiter);

  // Rate limit admin login
  const adminLoginLimiter = rateLimit({
    windowMs: rateLimitWindow,
    max: rateLimitAuthMax,
    message: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many admin login attempts, please try again later',
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/v1/admin/auth/login', adminLoginLimiter);

  // Rate limit admin CRUD operations (stricter than general API)
  const adminCrudLimiter = rateLimit({
    windowMs: rateLimitWindow,
    max: 50,
    message: {
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many admin operations, please try again later',
    },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/v1/admin/tenants', adminCrudLimiter);
  app.use('/api/v1/admin/users', adminCrudLimiter);
  app.use('/api/v1/admin/plans', adminCrudLimiter);
  app.use('/api/v1/admin/subscriptions', adminCrudLimiter);

  // Activate input sanitizations & type casts validation pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Apply global exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Configure Swagger/OpenAPI documentation
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Kartela.al EMR API')
    .setDescription(
      'Multi-tenant SaaS Electronic Medical Records platform API.\n\n' +
      '**Authentication:** /api/v1/auth/login returns a JWT access token and sets an HttpOnly refresh cookie.\n\n' +
      '**Multi-tenancy:** All endpoints are tenant-scoped via `X-Tenant-ID` header or JWT `tenant_id` claim.\n\n' +
      `**Rate Limits:** ${rateLimitGeneralMax} requests/${rateLimitWindow / 60000}min (general), ${rateLimitAuthMax} requests/${rateLimitWindow / 60000}min (auth endpoints).`,
    )
    .setVersion('1.0.0')
    .setContact('Kartela.al', 'https://kartela.al', 'support@kartela.al')
    .setLicense('UNLICENSED', 'https://kartela.al/terms')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'access-token',
    )
    .addTag('Auth', 'Authentication, MFA, password reset')
    .addTag('Patients', 'Patient records management')
    .addTag('EMR', 'SOAP notes & clinical documentation')
    .addTag('Appointments', 'Appointment scheduling & queue management')
    .addTag('Prescriptions', 'Digital prescriptions & signatures')
    .addTag('Billing', 'Invoicing & Fiskalizimi tax integration')
    .addTag('Laboratories', 'Lab orders & results')
    .addTag('Reports', 'Clinic analytics & reporting')
    .addTag('Audit', 'GDPR-compliant audit trail')
    .addTag('Tenant', 'Clinic profile & configuration')
    .addTag('Users', 'Staff management')
    .addTag('Integrations', 'External service status')
    .build();

  // Only enable Swagger in non-production environments
  if (!isProduction) {
    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, swaggerDocument, {
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: 'list',
        filter: true,
        showRequestDuration: true,
      },
    });
  }

  const port = configService.get<number>('port', 4000);
  await app.listen(port);
  logger.log(`Backend service online at http://localhost:${port}/api/v1`);
  logger.log(`API Documentation available at http://localhost:${port}/api/docs`);
}
bootstrap();
