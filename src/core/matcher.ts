import type { ProductState, VariantState } from '../api/types.js';
import type { WatchTarget } from '../config/schema.js';

export class VariantMatcher {
  /**
   * Check if a product matches a target's criteria
   */
  matchesTarget(product: ProductState, target: WatchTarget): boolean {
    // Match by exact product handle
    if (target.productHandle) {
      return product.handle.toLowerCase() === target.productHandle.toLowerCase();
    }

    // Match by exact product ID
    if (target.productId) {
      return product.id === target.productId;
    }

    // Match by keywords in title, handle, or tags
    if (target.keywords && target.keywords.length > 0) {
      const searchText = `${product.title} ${product.handle} ${product.tags.join(' ')}`.toLowerCase();
      return target.keywords.some((keyword) =>
        searchText.includes(keyword.toLowerCase())
      );
    }

    // No matching criteria specified
    return false;
  }

  /**
   * Find the best matching variant for a target based on priority preferences
   * Strategy: Try each color in priority order, for each color try sizes smallest first
   * If no preferred color available, fall back to first available variant with best size
   */
  findBestMatch(
    product: ProductState,
    target: WatchTarget,
    globalSizePriority: string[]
  ): VariantState | null {
    // Get all available variants
    const available = Array.from(product.variants.values()).filter(
      (v) => v.available
    );

    if (available.length === 0) {
      return null;
    }

    const sizePriority = target.sizePriority || globalSizePriority;
    let candidates = available;

    // Try to find variants matching colors in priority order
    if (target.colorPriority && target.colorPriority.length > 0) {
      for (const color of target.colorPriority) {
        const colorMatches = candidates.filter((v) => this.matchesColor(v, color));
        if (colorMatches.length > 0) {
          // Found variants with this color, now find best size
          const sized = this.findBestSize(colorMatches, sizePriority);
          if (sized) return sized;
        }
      }
      // No preferred color matched - fall through to use all available
    }

    // Exclude unwanted colors
    if (target.excludeColors && target.excludeColors.length > 0) {
      candidates = candidates.filter(
        (v) => !target.excludeColors!.some((ec) => this.matchesColor(v, ec))
      );
    }

    if (candidates.length === 0) {
      return null;
    }

    // Fall back: find best size from remaining candidates (any color)
    return this.findBestSize(candidates, sizePriority);
  }

  /**
   * Find the best size match from a list of variants
   * Returns first match by size priority, or null if no size matches
   * (Will NOT fallback to sizes outside the priority list)
   */
  private findBestSize(
    variants: VariantState[],
    sizePriority: string[]
  ): VariantState | null {
    if (variants.length === 0) return null;

    // Try each size in priority order (smallest first)
    for (const size of sizePriority) {
      const match = variants.find((v) => this.matchesSize(v, size));
      if (match) {
        return match;
      }
    }

    // No size matched priority - do NOT fallback to other sizes
    return null;
  }

  /**
   * Check if a variant matches a color
   * Checks both option1 and option2 since some products swap order
   */
  private matchesColor(variant: VariantState, color: string): boolean {
    const colorLower = color.toLowerCase();
    const option1 = variant.option1?.toLowerCase() || '';
    const option2 = variant.option2?.toLowerCase() || '';

    // Check if color appears in either option
    // Use exact match or includes for compound colors like "White + Denim"
    return (
      option1 === colorLower ||
      option2 === colorLower ||
      option1.includes(colorLower) ||
      option2.includes(colorLower)
    );
  }

  /**
   * Check if a variant matches a size
   * Checks both option1 and option2 since some products have size first
   */
  private matchesSize(variant: VariantState, size: string): boolean {
    const sizeLower = size.toLowerCase();
    const option1 = variant.option1?.toLowerCase() || '';
    const option2 = variant.option2?.toLowerCase() || '';

    // Check both options for size match
    return this.sizeMatches(option1, sizeLower) || this.sizeMatches(option2, sizeLower);
  }

  /**
   * Check if an option value matches a target size
   */
  private sizeMatches(optionValue: string, targetSize: string): boolean {
    if (!optionValue) return false;

    // Exact match
    if (optionValue === targetSize) {
      return true;
    }

    // Handle combined sizes like "S/M" or "L/XL"
    // For "S/M", we want to match if user wants "S" or "M"
    const parts = optionValue.split('/').map((p) => p.trim());
    if (parts.some((p) => p === targetSize)) {
      return true;
    }

    // Handle size variations
    const sizeVariations: Record<string, string[]> = {
      xs: ['xs', 'x-small', 'extra small', 'extra-small'],
      s: ['s', 'small', 'sm'],
      m: ['m', 'medium', 'med'],
      l: ['l', 'large', 'lg'],
      xl: ['xl', 'x-large', 'extra large', 'extra-large'],
      xxl: ['xxl', '2xl', 'xx-large', '2x-large'],
      xxxl: ['xxxl', '3xl', 'xxx-large', '3x-large'],
    };

    const variations = sizeVariations[targetSize];
    if (variations) {
      // Check if any part matches any variation
      return parts.some((part) => variations.some((v) => part === v));
    }

    return false;
  }

  /**
   * Get a human-readable description of a variant
   */
  getVariantDescription(variant: VariantState): string {
    const parts: string[] = [];
    if (variant.option1) parts.push(variant.option1);
    if (variant.option2) parts.push(variant.option2);
    if (variant.option3) parts.push(variant.option3);
    return parts.join(' / ') || variant.title;
  }
}
