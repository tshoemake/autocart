import notifier from 'node-notifier';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import type { Transporter } from 'nodemailer';
import type { NotificationConfig } from '../config/schema.js';
import type { ProductState, VariantState } from '../api/types.js';

export interface NotificationPayload {
  title: string;
  message: string;
  type: 'success' | 'error' | 'info';
  product?: ProductState;
  variant?: VariantState;
  storeBaseUrl?: string;
}

export class Notifier {
  private config: NotificationConfig;
  private emailTransporter: Transporter | null = null;
  private resend: Resend | null = null;
  private mode: 'test' | 'prod';

  constructor(config: NotificationConfig, mode: 'test' | 'prod' = 'test') {
    this.config = config;
    this.mode = mode;
    this.initializeEmail();
  }

  /**
   * Initialize email provider
   */
  private initializeEmail(): void {
    if (!this.config.email?.enabled) return;

    if (this.config.email.provider === 'resend' && this.config.email.resendApiKey) {
      this.resend = new Resend(this.config.email.resendApiKey);
    } else if (this.config.email.provider === 'smtp' && this.config.email.smtp) {
      this.emailTransporter = nodemailer.createTransport({
        host: this.config.email.smtp.host,
        port: this.config.email.smtp.port,
        secure: this.config.email.smtp.secure,
        auth: {
          user: this.config.email.smtp.auth.user,
          pass: this.config.email.smtp.auth.pass,
        },
      });
    }
  }

  /**
   * Send a notification via all enabled channels
   */
  async notify(payload: NotificationPayload): Promise<void> {
    const promises: Promise<void>[] = [];

    // Desktop notification
    if (this.config.desktop) {
      promises.push(this.sendDesktopNotification(payload));
    }

    // Sound notification
    if (this.config.sound) {
      this.playSound(payload.type);
    }

    // Email notification
    if (this.config.email?.enabled) {
      promises.push(this.sendEmailNotification(payload));
    }

    await Promise.allSettled(promises);
  }

  /**
   * Send a desktop notification
   */
  private async sendDesktopNotification(
    payload: NotificationPayload
  ): Promise<void> {
    return new Promise((resolve) => {
      const baseUrl = payload.storeBaseUrl || '';

      // Build add-to-cart URL if we have product info
      let addToCartUrl: string | undefined;
      if (payload.variant) {
        addToCartUrl = `${baseUrl}/cart/${payload.variant.id}:1`;
      }

      notifier.notify(
        {
          title: payload.title,
          message: payload.message,
          sound: false,
          wait: true, // Keep notification active for click
          timeout: 30, // 30 seconds before auto-dismiss
          open: addToCartUrl, // Open URL when clicked
        },
        () => {
          resolve();
        }
      );
    });
  }

  /**
   * Send an email notification
   */
  private async sendEmailNotification(
    payload: NotificationPayload
  ): Promise<void> {
    // Determine recipients based on mode
    let to: string[];
    if (this.mode === 'test' && this.config.email?.testUsers?.length) {
      to = this.config.email.testUsers;
    } else if (this.mode === 'prod' && this.config.email?.prodUsers?.length) {
      to = this.config.email.prodUsers;
    } else if (this.config.email?.to) {
      // Fallback to legacy 'to' field
      to = Array.isArray(this.config.email.to)
        ? this.config.email.to
        : [this.config.email.to];
    } else {
      return; // No recipients configured
    }

    const html = this.buildEmailHtml(payload);
    const from = this.config.email.from || 'AutoCart <notifications@resend.dev>';

    // Build subject with product/variant context if available
    let subject = `🛒 AutoCart: ${payload.title}`;
    if (payload.product && payload.variant) {
      const color = payload.variant.option1 || '';
      const size = payload.variant.option2 || '';
      const details = [color, size].filter(Boolean).join(' / ');
      subject = `🛒 AutoCart: ${payload.product.title} - ${details}`;
    }

    try {
      if (this.resend) {
        // Use Resend
        await this.resend.emails.send({
          from,
          to,
          subject,
          html,
          text: payload.message,
        });
      } else if (this.emailTransporter) {
        // Use SMTP
        await this.emailTransporter.sendMail({
          from,
          to: to.join(', '),
          subject,
          html,
          text: payload.message,
        });
      }
    } catch (error) {
      console.error('Failed to send email notification:', error);
    }
  }

  /**
   * Build HTML email content
   */
  private buildEmailHtml(payload: NotificationPayload): string {
    const typeColors = {
      success: '#22c55e',
      error: '#ef4444',
      info: '#3b82f6',
    };

    const color = typeColors[payload.type];
    const baseUrl = payload.storeBaseUrl || '';

    let productInfo = '';
    let productUrl = '';
    let cartUrl = `${baseUrl}/cart`;

    if (payload.product && payload.variant) {
      // Build the direct product URL with variant
      productUrl = `${baseUrl}/products/${payload.product.handle}?variant=${payload.variant.id}`;

      // Build direct add-to-cart URL (Shopify cart permalink)
      const addToCartUrl = `${baseUrl}/cart/${payload.variant.id}:1`;

      // Extract color and size from options
      const colorOption = payload.variant.option1 || 'N/A';
      const sizeOption = payload.variant.option2 || 'N/A';

      productInfo = `
        <div style="background: #f3f4f6; padding: 16px; border-radius: 8px; margin-top: 16px;">
          <h3 style="margin: 0 0 8px 0; color: #1f2937;">${payload.product.title}</h3>
          <p style="margin: 0; color: #6b7280;">
            <strong>Color:</strong> ${colorOption}<br>
            <strong>Size:</strong> ${sizeOption}<br>
            <strong>Price:</strong> $${payload.variant.price}
          </p>
          <p style="margin: 12px 0 0 0;">
            <a href="${addToCartUrl}" style="display: inline-block; background: #22c55e; color: white; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-weight: 600; margin-right: 8px;">🛒 Add to Cart</a>
            <a href="${productUrl}" style="display: inline-block; background: #3b82f6; color: white; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-weight: 500;">View Product</a>
          </p>
        </div>
      `;
    }

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="border-left: 4px solid ${color}; padding-left: 16px;">
          <h2 style="margin: 0 0 8px 0; color: ${color};">${payload.title}</h2>
          <p style="margin: 0; color: #374151; white-space: pre-line;">${payload.message}</p>
        </div>
        ${productInfo}
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;">
        <p style="color: #9ca3af; font-size: 12px; margin: 0;">
          Sent by AutoCart • <a href="${cartUrl}" style="color: #3b82f6;">Go to Cart</a>${productUrl ? ` • <a href="${productUrl}" style="color: #3b82f6;">View Product</a>` : ''}
        </p>
      </body>
      </html>
    `;
  }

  /**
   * Play a notification sound
   */
  private playSound(type: 'success' | 'error' | 'info'): void {
    if (this.config.soundFile) {
      notifier.notify({
        title: '',
        message: '',
        sound: this.config.soundFile,
      });
      return;
    }

    notifier.notify({
      title: 'AutoCart',
      message: '',
      sound: true,
    });
  }

  /**
   * Send a success notification for a carted item
   */
  async notifyItemCarted(
    product: ProductState,
    variant: VariantState,
    storeBaseUrl?: string
  ): Promise<void> {
    const color = variant.option1 || 'N/A';
    const size = variant.option2 || 'N/A';

    await this.notify({
      title: 'Item Added to Cart!',
      message: `${product.title}\nColor: ${color}\nSize: ${size}\nPrice: $${variant.price}`,
      type: 'success',
      product,
      variant,
      storeBaseUrl,
    });
  }

  /**
   * Send an error notification
   */
  async notifyError(message: string): Promise<void> {
    await this.notify({
      title: 'AutoCart Error',
      message,
      type: 'error',
    });
  }

  /**
   * Send an info notification
   */
  async notifyInfo(title: string, message: string): Promise<void> {
    await this.notify({
      title,
      message,
      type: 'info',
    });
  }

  /**
   * Notify when a new product is detected
   */
  async notifyNewProduct(product: ProductState): Promise<void> {
    await this.notify({
      title: 'New Product Detected!',
      message: product.title,
      type: 'info',
      product,
    });
  }

  /**
   * Notify when a variant becomes available
   */
  async notifyVariantAvailable(
    product: ProductState,
    variant: VariantState
  ): Promise<void> {
    const variantDesc = [variant.option1, variant.option2, variant.option3]
      .filter(Boolean)
      .join(' / ');

    await this.notify({
      title: 'Variant Now Available!',
      message: `${product.title}\n${variantDesc}`,
      type: 'info',
      product,
      variant,
    });
  }

  /**
   * Test email configuration
   */
  async testEmail(): Promise<boolean> {
    if (!this.config.email?.to || (!this.resend && !this.emailTransporter)) {
      return false;
    }

    try {
      await this.notify({
        title: 'Test Notification',
        message: 'Email notifications are working correctly!',
        type: 'info',
      });
      return true;
    } catch {
      return false;
    }
  }
}
