import type { ShopifyClient } from '../api/shopify-client.js';
import type { ProductState, VariantState, ShopifyCartAddResponse } from '../api/types.js';
import type { MonitorConfig } from '../config/schema.js';
import type { Logger } from '../utils/logger.js';

export interface CartAddResult {
  success: boolean;
  reason?: 'already_added' | 'request_failed' | 'variant_unavailable';
  result?: ShopifyCartAddResponse;
  product?: ProductState;
  variant?: VariantState;
  error?: Error;
}

export class CartManager {
  private client: ShopifyClient;
  private config: MonitorConfig;
  private logger: Logger;
  private addedVariants: Set<number> = new Set();

  constructor(client: ShopifyClient, config: MonitorConfig, logger: Logger) {
    this.client = client;
    this.config = config;
    this.logger = logger;
  }

  /**
   * Add a variant to the cart
   */
  async addToCart(
    variant: VariantState,
    product: ProductState,
    quantity: number,
    addOnce: boolean
  ): Promise<CartAddResult> {
    // Check if already added (for addOnce targets)
    if (addOnce && this.addedVariants.has(variant.id)) {
      this.logger.debug(
        `Variant ${variant.id} already added, skipping (addOnce=true)`
      );
      return { success: false, reason: 'already_added' };
    }

    // Check availability
    if (!variant.available) {
      this.logger.debug(`Variant ${variant.id} is not available`);
      return { success: false, reason: 'variant_unavailable' };
    }

    try {
      const result = await this.withRetry(() =>
        this.client.addToCart(variant.id, quantity)
      );

      // Mark as added if addOnce is enabled
      if (addOnce) {
        this.addedVariants.add(variant.id);
      }

      this.logger.info(
        `Successfully added to cart: ${product.title} - ${variant.option1 || ''} ${variant.option2 || ''} (x${quantity})`
      );

      return {
        success: true,
        result,
        product,
        variant,
      };
    } catch (error) {
      this.logger.error(`Failed to add to cart: ${product.title}`, error);
      return {
        success: false,
        reason: 'request_failed',
        error: error as Error,
        product,
        variant,
      };
    }
  }

  /**
   * Check if a variant has already been added
   */
  hasBeenAdded(variantId: number): boolean {
    return this.addedVariants.has(variantId);
  }

  /**
   * Reset the added variants tracking
   */
  resetAddedVariants(): void {
    this.addedVariants.clear();
    this.logger.debug('Reset added variants tracking');
  }

  /**
   * Get the count of added variants
   */
  getAddedCount(): number {
    return this.addedVariants.size;
  }

  /**
   * Get current cart contents
   */
  async getCart() {
    return this.client.getCart();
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
        this.logger.debug(
          `Retry attempt ${attempt + 1}/${this.config.maxRetries} failed:`,
          error
        );

        if (attempt < this.config.maxRetries - 1) {
          // Exponential backoff with smaller delays for cart operations
          const delay = Math.min(this.config.retryDelayMs * Math.pow(2, attempt), 2000);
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
