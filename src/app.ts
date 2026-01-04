import type { AutoCartConfig } from './config/schema.js';
import { ShopifyClient } from './api/shopify-client.js';
import { SessionManager } from './core/session.js';
import { ProductMonitor } from './core/monitor.js';
import { CartManager } from './core/cart.js';
import { VariantMatcher } from './core/matcher.js';
import { Notifier } from './notifications/notifier.js';
import { createLogger, type Logger } from './utils/logger.js';
import type { ProductState, VariantState } from './api/types.js';

export class AutoCartApp {
  private config: AutoCartConfig;
  private logger: Logger;
  private session: SessionManager;
  private client!: ShopifyClient;
  private monitor!: ProductMonitor;
  private cart!: CartManager;
  private matcher: VariantMatcher;
  private notifier: Notifier;

  constructor(config: AutoCartConfig) {
    this.config = config;
    this.logger = createLogger(config.logging);
    this.session = new SessionManager(config.session);
    this.matcher = new VariantMatcher();
    this.notifier = new Notifier(config.notifications, config.mode);
  }

  /**
   * Initialize the application
   */
  async initialize(): Promise<void> {
    this.logger.info('Initializing AutoCart...');

    // Initialize session and get cookie jar
    const cookieJar = await this.session.initialize();

    // Create Shopify client
    this.client = new ShopifyClient(
      this.config.store,
      this.config.monitor,
      cookieJar
    );

    // Initialize session with Shopify
    this.logger.info('Establishing session with store...');
    await this.client.initializeSession();

    // Create monitor and cart manager
    this.monitor = new ProductMonitor(
      this.client,
      this.config.monitor,
      this.logger
    );
    this.cart = new CartManager(this.client, this.config.monitor, this.logger);

    // Set up event handlers
    this.setupEventHandlers();

    this.logger.info('AutoCart initialized successfully');
  }

  /**
   * Set up event handlers for the monitor
   */
  private setupEventHandlers(): void {
    // Handle new products
    this.monitor.on('newProduct', (product: ProductState) => {
      this.handleNewProduct(product);
    });

    // Handle variant availability changes
    this.monitor.on(
      'variantAvailable',
      (data: { product: ProductState; variant: VariantState }) => {
        this.handleVariantAvailable(data.product, data.variant);
      }
    );

    // Handle errors
    this.monitor.on('error', (error: Error) => {
      this.logger.error('Monitor error:', error);
    });

    // Log polling cycles
    this.monitor.on(
      'poll',
      (data: { duration: number; productCount: number }) => {
        this.logger.debug(
          `Poll: ${data.productCount} products in ${data.duration}ms`
        );
      }
    );
  }

  /**
   * Handle a new product being detected
   */
  private async handleNewProduct(product: ProductState): Promise<void> {
    this.logger.info(`New product: ${product.title}`);
    await this.processProduct(product);
  }

  /**
   * Handle a variant becoming available
   */
  private async handleVariantAvailable(
    product: ProductState,
    _variant: VariantState
  ): Promise<void> {
    await this.processProduct(product);
  }

  /**
   * Process a product against all enabled targets
   */
  private async processProduct(product: ProductState): Promise<void> {
    const enabledTargets = this.config.targets.filter((t) => t.enabled);

    for (const target of enabledTargets) {
      // Check if product matches target
      if (!this.matcher.matchesTarget(product, target)) {
        continue;
      }

      this.logger.info(`Product matches target: ${product.title}`);

      // Find best matching variant
      const variant = this.matcher.findBestMatch(
        product,
        target,
        this.config.sizePriority
      );

      if (!variant) {
        this.logger.debug(`No matching variant found for ${product.title}`);
        continue;
      }

      this.logger.info(
        `Found matching variant: ${variant.option1 || ''} ${variant.option2 || ''}`
      );

      // Add to cart
      const result = await this.cart.addToCart(
        variant,
        product,
        target.quantity,
        target.addOnce
      );

      if (result.success) {
        // Send notification
        await this.notifier.notifyItemCarted(product, variant, this.config.store.baseUrl);

        this.logger.info(
          `✓ Added to cart: ${product.title} - ${variant.option1 || ''} ${variant.option2 || ''}`
        );
      } else if (result.reason === 'already_added') {
        this.logger.debug(`Already added: ${product.title}`);
      } else {
        this.logger.error(
          `Failed to add: ${product.title} - ${result.reason}`
        );
        await this.notifier.notifyError(
          `Failed to add ${product.title}: ${result.reason}`
        );
      }
    }
  }

  /**
   * Start the application
   */
  async start(): Promise<void> {
    const enabledTargets = this.config.targets.filter((t) => t.enabled);

    this.logger.info('Starting AutoCart...');
    this.logger.info(`Mode: ${this.config.mode.toUpperCase()}`);
    this.logger.info(`Store: ${this.config.store.baseUrl}`);
    this.logger.info(`Polling interval: ${this.config.monitor.pollingIntervalMs}ms`);
    this.logger.info(`Watching ${enabledTargets.length} target(s)`);

    if (enabledTargets.length === 0) {
      this.logger.warn('No enabled targets configured. Add targets to config.');
    }

    // Log targets being watched
    for (const target of enabledTargets) {
      if (target.productHandle) {
        this.logger.info(`  - Product: ${target.productHandle}`);
      } else if (target.keywords) {
        this.logger.info(`  - Keywords: ${target.keywords.join(', ')}`);
      } else if (target.productId) {
        this.logger.info(`  - Product ID: ${target.productId}`);
      }
    }

    // Start monitoring
    await this.monitor.start();

    // Set up graceful shutdown
    const shutdown = async () => {
      this.logger.info('Shutting down...');
      await this.stop();
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

    this.logger.info('AutoCart is running. Press Ctrl+C to stop.');
  }

  /**
   * Stop the application
   */
  async stop(): Promise<void> {
    this.monitor.stop();
    await this.session.saveCookies();
    this.logger.info('AutoCart stopped');
  }

  /**
   * Get current cart contents
   */
  async getCart() {
    return this.cart.getCart();
  }

  /**
   * Get the monitor instance
   */
  getMonitor(): ProductMonitor {
    return this.monitor;
  }

  /**
   * Get the logger instance
   */
  getLogger(): Logger {
    return this.logger;
  }
}
