import { EventEmitter } from 'events';
import { AxiosError } from 'axios';
import type { ShopifyClient } from '../api/shopify-client.js';
import type {
  ProductState,
  VariantState,
  ProductSnapshot,
  ShopifyProduct,
  ShopifyVariant,
} from '../api/types.js';
import type { MonitorConfig } from '../config/schema.js';
import type { Logger } from '../utils/logger.js';

export interface MonitorEvents {
  newProduct: (product: ProductState) => void;
  variantAvailable: (data: { product: ProductState; variant: VariantState }) => void;
  poll: (data: { duration: number; productCount: number }) => void;
  error: (error: Error) => void;
  rateLimited: (data: { retryAfter: number }) => void;
}

export class ProductMonitor extends EventEmitter {
  private client: ShopifyClient;
  private config: MonitorConfig;
  private logger: Logger;
  private snapshot: ProductSnapshot | null = null;
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning = false;
  private currentInterval: number;
  private baseInterval: number;
  private rateLimitBackoff = 1;
  private consecutiveSuccesses = 0;

  constructor(client: ShopifyClient, config: MonitorConfig, logger: Logger) {
    super();
    this.client = client;
    this.config = config;
    this.logger = logger;
    this.baseInterval = config.pollingIntervalMs;
    this.currentInterval = config.pollingIntervalMs;
  }

  /**
   * Start monitoring for product changes
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn('Monitor is already running');
      return;
    }

    this.isRunning = true;
    this.logger.info('Starting product monitor...');

    // Initial fetch to establish baseline
    await this.poll(true);

    // Start polling loop (using setTimeout for dynamic intervals)
    this.scheduleNextPoll();

    this.logger.info(
      `Monitor started. Polling every ${this.currentInterval}ms`
    );
  }

  /**
   * Schedule the next poll with current interval
   */
  private scheduleNextPoll(): void {
    if (!this.isRunning) return;

    this.intervalId = setTimeout(async () => {
      try {
        await this.poll();
      } catch (error) {
        this.emit('error', error as Error);
      }
      this.scheduleNextPoll();
    }, this.currentInterval);
  }

  /**
   * Stop monitoring
   */
  stop(): void {
    if (this.intervalId) {
      clearTimeout(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    this.logger.info('Monitor stopped');
  }

  /**
   * Check if the monitor is running
   */
  isActive(): boolean {
    return this.isRunning;
  }

  /**
   * Get the current snapshot
   */
  getSnapshot(): ProductSnapshot | null {
    return this.snapshot;
  }

  /**
   * Get current polling interval
   */
  getCurrentInterval(): number {
    return this.currentInterval;
  }

  /**
   * Perform a single poll
   */
  async poll(isInitial = false): Promise<void> {
    const startTime = Date.now();

    try {
      const response = await this.withRetry(() => this.client.getAllProducts());
      const newSnapshot = this.buildSnapshot(response.products);

      // Detect changes if not initial poll
      if (!isInitial && this.snapshot) {
        this.detectChanges(this.snapshot, newSnapshot);
      }

      this.snapshot = newSnapshot;

      const duration = Date.now() - startTime;
      this.emit('poll', { duration, productCount: newSnapshot.products.size });

      this.logger.debug(
        `Poll completed in ${duration}ms. ${newSnapshot.products.size} products.`
      );

      // Gradually recover from rate limiting after successful polls
      this.handleSuccessfulPoll();
    } catch (error) {
      // Check if it's a rate limit error
      if (this.isRateLimitError(error)) {
        this.handleRateLimit(error as AxiosError);
      } else {
        this.logger.error('Poll failed:', error);
        this.emit('error', error as Error);
      }
    }
  }

  /**
   * Check if error is a 429 rate limit
   */
  private isRateLimitError(error: unknown): boolean {
    if (error instanceof AxiosError) {
      return error.response?.status === 429;
    }
    return false;
  }

  /**
   * Handle rate limit response
   */
  private handleRateLimit(error: AxiosError): void {
    // Get Retry-After header if present (in seconds)
    const retryAfterHeader = error.response?.headers?.['retry-after'];
    let retryAfterMs: number;

    if (retryAfterHeader) {
      retryAfterMs = parseInt(retryAfterHeader, 10) * 1000;
    } else {
      // Default exponential backoff: double the interval
      this.rateLimitBackoff = Math.min(this.rateLimitBackoff * 2, 16);
      retryAfterMs = this.baseInterval * this.rateLimitBackoff;
    }

    // Increase polling interval
    this.currentInterval = Math.min(retryAfterMs, 60000); // Max 60 seconds
    this.consecutiveSuccesses = 0;

    this.logger.warn(
      `Rate limited (429). Backing off to ${this.currentInterval}ms polling interval.`
    );

    this.emit('rateLimited', { retryAfter: this.currentInterval });
  }

  /**
   * Gradually recover polling speed after successful polls
   */
  private handleSuccessfulPoll(): void {
    this.consecutiveSuccesses++;

    // After 5 consecutive successes, try to reduce interval
    if (this.consecutiveSuccesses >= 5 && this.currentInterval > this.baseInterval) {
      this.currentInterval = Math.max(
        this.baseInterval,
        Math.floor(this.currentInterval * 0.75)
      );
      this.rateLimitBackoff = Math.max(1, this.rateLimitBackoff / 2);
      this.consecutiveSuccesses = 0;

      this.logger.info(
        `Recovering from rate limit. New interval: ${this.currentInterval}ms`
      );
    }
  }

  /**
   * Build a snapshot from Shopify products
   */
  private buildSnapshot(products: ShopifyProduct[]): ProductSnapshot {
    const productMap = new Map<number, ProductState>();

    for (const product of products) {
      const variantMap = new Map<number, VariantState>();

      for (const variant of product.variants) {
        variantMap.set(variant.id, this.mapVariant(variant, product.id));
      }

      productMap.set(product.id, {
        id: product.id,
        handle: product.handle,
        title: product.title,
        tags: product.tags,
        variants: variantMap,
        updatedAt: product.updated_at,
      });
    }

    return {
      products: productMap,
      lastFetch: new Date(),
    };
  }

  /**
   * Map a Shopify variant to internal state
   */
  private mapVariant(variant: ShopifyVariant, productId: number): VariantState {
    return {
      id: variant.id,
      productId,
      title: variant.title,
      available: variant.available,
      price: variant.price,
      option1: variant.option1,
      option2: variant.option2,
      option3: variant.option3,
      sku: variant.sku,
    };
  }

  /**
   * Detect changes between snapshots
   */
  private detectChanges(
    oldSnapshot: ProductSnapshot,
    newSnapshot: ProductSnapshot
  ): void {
    for (const [productId, product] of newSnapshot.products) {
      const oldProduct = oldSnapshot.products.get(productId);

      // New product detected
      if (!oldProduct) {
        this.logger.info(`New product detected: ${product.title}`);
        this.emit('newProduct', product);
        continue;
      }

      // Check for variant availability changes
      for (const [variantId, variant] of product.variants) {
        const oldVariant = oldProduct.variants.get(variantId);

        // Variant became available
        if (variant.available && (!oldVariant || !oldVariant.available)) {
          this.logger.info(
            `Variant now available: ${product.title} - ${variant.option1 || ''} ${variant.option2 || ''}`
          );
          this.emit('variantAvailable', { product, variant });
        }
      }
    }
  }

  /**
   * Execute a function with retry logic
   */
  private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < this.config.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error as Error;

        // Don't retry rate limits - let the main handler deal with it
        if (this.isRateLimitError(error)) {
          throw error;
        }

        this.logger.debug(
          `Retry attempt ${attempt + 1}/${this.config.maxRetries} failed:`,
          error
        );

        if (attempt < this.config.maxRetries - 1) {
          // Exponential backoff
          const delay = this.config.retryDelayMs * Math.pow(2, attempt);
          await this.sleep(delay);
        }
      }
    }

    throw lastError;
  }

  /**
   * Sleep for a given duration
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
