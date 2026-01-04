import axios, { type AxiosInstance } from 'axios';
import { wrapper } from 'axios-cookiejar-support';
import { CookieJar } from 'tough-cookie';
import type {
  ShopifyProductsResponse,
  ShopifyCartResponse,
  ShopifyCartAddResponse,
} from './types.js';
import type { StoreConfig, MonitorConfig } from '../config/schema.js';

export class ShopifyClient {
  private client: AxiosInstance;
  private baseUrl: string;
  private endpoints: {
    products: string;
    cartAdd: string;
    cart: string;
  };

  constructor(
    storeConfig: StoreConfig,
    monitorConfig: MonitorConfig,
    cookieJar: CookieJar
  ) {
    this.baseUrl = storeConfig.baseUrl;
    this.endpoints = {
      products: storeConfig.productsEndpoint,
      cartAdd: storeConfig.cartAddEndpoint,
      cart: storeConfig.cartEndpoint,
    };

    // Create axios instance
    const axiosInstance = axios.create({
      baseURL: this.baseUrl,
      timeout: monitorConfig.timeout,
      withCredentials: true,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        Connection: 'keep-alive',
        'Cache-Control': 'no-cache',
      },
    });

    // Wrap with cookie jar support
    this.client = wrapper(axiosInstance);

    // Set the cookie jar on the instance defaults
    (this.client.defaults as any).jar = cookieJar;
  }

  /**
   * Fetch all products from the store
   */
  async getProducts(page: number = 1, limit: number = 250): Promise<ShopifyProductsResponse> {
    const response = await this.client.get<ShopifyProductsResponse>(
      this.endpoints.products,
      {
        params: {
          page,
          limit,
        },
      }
    );
    return response.data;
  }

  /**
   * Fetch all products with pagination
   */
  async getAllProducts(): Promise<ShopifyProductsResponse> {
    const allProducts: ShopifyProductsResponse = { products: [] };
    let page = 1;
    const limit = 250;

    while (true) {
      const response = await this.getProducts(page, limit);
      allProducts.products.push(...response.products);

      // If we got fewer products than the limit, we've reached the end
      if (response.products.length < limit) {
        break;
      }

      page++;
    }

    return allProducts;
  }

  /**
   * Add a variant to the cart
   */
  async addToCart(
    variantId: number,
    quantity: number = 1
  ): Promise<ShopifyCartAddResponse> {
    const formData = new URLSearchParams();
    formData.append('id', variantId.toString());
    formData.append('quantity', quantity.toString());

    const response = await this.client.post<ShopifyCartAddResponse>(
      this.endpoints.cartAdd,
      formData,
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      }
    );

    return response.data;
  }

  /**
   * Get current cart contents
   */
  async getCart(): Promise<ShopifyCartResponse> {
    const response = await this.client.get<ShopifyCartResponse>(
      this.endpoints.cart
    );
    return response.data;
  }

  /**
   * Initialize session by making a request to the store
   * This establishes cookies for the session
   */
  async initializeSession(): Promise<void> {
    // Make a request to the cart endpoint to establish session
    await this.getCart();
  }

  /**
   * Get the base URL
   */
  getBaseUrl(): string {
    return this.baseUrl;
  }
}
