import type { CartItem } from '../types/aura';

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'default';
}

/** Composite cart-line identity: same product in two sizes/colors is two lines. */
export function cartItemKey(item: Pick<CartItem, 'productId' | 'size' | 'color'>): string {
  return `${item.productId}__${slug(item.size)}__${slug(item.color)}`;
}
