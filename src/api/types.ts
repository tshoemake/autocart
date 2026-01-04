// Shopify API response types

export interface ShopifyProduct {
  id: number;
  title: string;
  handle: string;
  body_html: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  vendor: string;
  product_type: string;
  tags: string[];
  variants: ShopifyVariant[];
  images: ShopifyImage[];
  options: ShopifyOption[];
}

export interface ShopifyVariant {
  id: number;
  product_id: number;
  title: string;
  sku: string;
  available: boolean;
  price: string;
  compare_at_price: string | null;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  requires_shipping: boolean;
  taxable: boolean;
  featured_image: ShopifyFeaturedImage | null;
  inventory_quantity?: number;
  inventory_policy?: string;
}

export interface ShopifyImage {
  id: number;
  product_id: number;
  position: number;
  created_at: string;
  updated_at: string;
  src: string;
  width: number;
  height: number;
  variant_ids: number[];
}

export interface ShopifyFeaturedImage {
  id: number;
  product_id: number;
  position: number;
  created_at: string;
  updated_at: string;
  src: string;
  width: number;
  height: number;
  variant_ids: number[];
}

export interface ShopifyOption {
  name: string;
  position: number;
  values: string[];
}

export interface ShopifyProductsResponse {
  products: ShopifyProduct[];
}

export interface ShopifyCartItem {
  id: number;
  quantity: number;
  variant_id: number;
  key: string;
  title: string;
  price: number;
  line_price: number;
  final_price: number;
  final_line_price: number;
  sku: string;
  grams: number;
  vendor: string;
  taxable: boolean;
  product_id: number;
  product_has_only_default_variant: boolean;
  gift_card: boolean;
  url: string;
  featured_image: {
    url: string;
    aspect_ratio: number;
    alt: string;
  };
  image: string;
  handle: string;
  requires_shipping: boolean;
  product_type: string;
  product_title: string;
  product_description: string;
  variant_title: string;
  variant_options: string[];
  options_with_values: Array<{
    name: string;
    value: string;
  }>;
}

export interface ShopifyCartResponse {
  token: string;
  note: string | null;
  attributes: Record<string, string>;
  original_total_price: number;
  total_price: number;
  total_discount: number;
  total_weight: number;
  item_count: number;
  items: ShopifyCartItem[];
  requires_shipping: boolean;
  currency: string;
  items_subtotal_price: number;
}

export interface ShopifyCartAddResponse {
  id: number;
  quantity: number;
  variant_id: number;
  key: string;
  title: string;
  price: number;
  line_price: number;
  final_price: number;
  final_line_price: number;
  sku: string;
  grams: number;
  vendor: string;
  taxable: boolean;
  product_id: number;
  gift_card: boolean;
  url: string;
  featured_image: {
    url: string;
    aspect_ratio: number;
    alt: string;
  } | null;
  image: string | null;
  handle: string;
  requires_shipping: boolean;
  product_type: string;
  product_title: string;
  product_description: string;
  variant_title: string | null;
  variant_options: string[];
  options_with_values: Array<{
    name: string;
    value: string;
  }>;
}

// Internal state types for monitoring
export interface ProductState {
  id: number;
  handle: string;
  title: string;
  tags: string[];
  variants: Map<number, VariantState>;
  updatedAt: string;
}

export interface VariantState {
  id: number;
  productId: number;
  title: string;
  available: boolean;
  price: string;
  option1: string | null; // Usually color
  option2: string | null; // Usually size
  option3: string | null;
  sku: string;
}

export interface ProductSnapshot {
  products: Map<number, ProductState>;
  lastFetch: Date;
}
