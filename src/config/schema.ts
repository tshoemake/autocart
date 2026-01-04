import { z } from 'zod';

// Watch target schema - defines what products to monitor and cart
export const WatchTargetSchema = z.object({
  // Identification - at least one should be provided
  productHandle: z.string().optional(),
  keywords: z.array(z.string()).optional(),
  productId: z.number().optional(),

  // Filtering preferences
  colorPriority: z.array(z.string()).optional(),
  sizePriority: z.array(z.string()).optional(),
  excludeColors: z.array(z.string()).optional(),

  // Quantity to add
  quantity: z.number().min(1).default(1),

  // Behavior
  enabled: z.boolean().default(true),
  addOnce: z.boolean().default(true), // Only add once per session
});

export type WatchTarget = z.infer<typeof WatchTargetSchema>;

// Store configuration
export const StoreConfigSchema = z.object({
  baseUrl: z.string().url(),
  productsEndpoint: z.string().default('/products.json'),
  cartAddEndpoint: z.string().default('/cart/add.js'),
  cartEndpoint: z.string().default('/cart.js'),
});

export type StoreConfig = z.infer<typeof StoreConfigSchema>;

// Monitor configuration
export const MonitorConfigSchema = z.object({
  pollingIntervalMs: z.number().min(1000).max(60000).default(3000),
  maxRetries: z.number().min(1).max(10).default(3),
  retryDelayMs: z.number().min(100).max(10000).default(1000),
  timeout: z.number().min(1000).max(30000).default(10000),
});

export type MonitorConfig = z.infer<typeof MonitorConfigSchema>;

// Email configuration
export const EmailConfigSchema = z.object({
  enabled: z.boolean().default(false),
  provider: z.enum(['smtp', 'resend']).default('resend'),
  // Resend config
  resendApiKey: z.string().optional(),
  // SMTP config (legacy)
  smtp: z.object({
    host: z.string(),
    port: z.number().default(587),
    secure: z.boolean().default(false),
    auth: z.object({
      user: z.string(),
      pass: z.string(),
    }),
  }).optional(),
  from: z.string().optional(),
  to: z.string().or(z.array(z.string())).optional(),
  // Separate user lists for test vs prod
  testUsers: z.array(z.string()).optional(),
  prodUsers: z.array(z.string()).optional(),
});

export type EmailConfig = z.infer<typeof EmailConfigSchema>;

// Notification configuration
export const NotificationConfigSchema = z.object({
  desktop: z.boolean().default(true),
  sound: z.boolean().default(true),
  soundFile: z.string().optional(),
  email: EmailConfigSchema.default({ enabled: false }),
});

export type NotificationConfig = z.infer<typeof NotificationConfigSchema>;

// Session configuration
export const SessionConfigSchema = z.object({
  cookieFile: z.string().default('./data/cookies.json'),
  persistSession: z.boolean().default(true),
});

export type SessionConfig = z.infer<typeof SessionConfigSchema>;

// Logging configuration
export const LoggingConfigSchema = z.object({
  level: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  file: z.string().optional(),
});

export type LoggingConfig = z.infer<typeof LoggingConfigSchema>;

// Full configuration schema
export const AutoCartConfigSchema = z.object({
  store: StoreConfigSchema,
  monitor: MonitorConfigSchema.default({}),
  targets: z.array(WatchTargetSchema).default([]),
  sizePriority: z.array(z.string()).default(['M', 'S', 'L', 'XL', 'XS']),
  notifications: NotificationConfigSchema.default({}),
  session: SessionConfigSchema.default({}),
  logging: LoggingConfigSchema.default({}),
  // Mode: test uses testUsers, prod uses prodUsers
  mode: z.enum(['test', 'prod']).default('test'),
});

export type AutoCartConfig = z.infer<typeof AutoCartConfigSchema>;

// Validation helper
export function validateConfig(data: unknown): AutoCartConfig {
  return AutoCartConfigSchema.parse(data);
}

// Partial config for merging with defaults
export function parsePartialConfig(data: unknown): AutoCartConfig {
  // Parse with defaults applied
  return AutoCartConfigSchema.parse(data);
}
