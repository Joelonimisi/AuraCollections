import { aggregateQuantities } from '../../shared/pricing.js';
import { SERVER_TIMESTAMP, type Caller, type ServerDb } from './serverDb.js';
import { httpError } from './http.js';
import { requirePaystackSecret } from './paystack.js';

export interface CancelResult {
  orderId: string;
  status: string;
  alreadyCancelled: boolean;
  restocked: boolean;
  refundStatus: 'none' | 'pending' | 'refunded' | 'failed';
  refundMessage?: string;
}

/**
 * Cancel an order exactly once: restock + loyalty reversal in one
 * transaction (guarded by the restocked flag), then a Paystack refund
 * when the order was paid. Repeat cancels never double-restock; a
 * pending/failed refund is retried on repeat cancel.
 */
export async function cancelOrder(
  db: ServerDb,
  params: { caller: Caller; callerIsAdmin: boolean; orderId: string }
): Promise<CancelResult> {
  const { caller, orderId } = params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(orderId)) throw httpError(400, 'Invalid order id.');
  const orderPath = `orders/${orderId}`;

  const txResult = await db.runTransaction(async (tx) => {
    const order = await tx.get(orderPath);
    if (!order) throw httpError(404, 'Order not found.');
    const ownerId = String(order.userId || '');
    if (!params.callerIsAdmin && ownerId !== caller.uid) {
      throw httpError(403, 'This order does not belong to the signed-in account.');
    }
    const status = String(order.status || '');
    const refundStatus = (order.refundStatus as CancelResult['refundStatus']) || 'none';
    if (status === 'cancelled') {
      return {
        alreadyCancelled: true,
        restocked: Boolean(order.restocked),
        refundStatus,
        paymentReference: String(order.paymentReference || ''),
        paymentStatus: String(order.paymentStatus || ''),
      };
    }
    const cancellable = params.callerIsAdmin
      ? ['confirmed', 'preparing'].includes(status)
      : status === 'confirmed';
    if (!cancellable) {
      throw httpError(409, `Order in "${status}" status can no longer be cancelled online. Contact support.`);
    }

    const items = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : [];
    const lines = items.map((i) => ({
      productId: String(i.productId || ''),
      quantity: Math.max(0, Math.round(Number(i.quantity || 0))),
    })).filter((l) => l.productId && l.quantity > 0);
    const aggregated = aggregateQuantities(lines);

    const productSnaps = new Map<string, number>();
    for (const productId of aggregated.keys()) {
      const p = await tx.get(`products/${productId}`);
      if (p) productSnaps.set(productId, Number(p.stockCount || 0));
    }
    const profilePath = `users/${ownerId}`;
    const profile = await tx.get(profilePath);

    const now = SERVER_TIMESTAMP;
    const wasRestocked = Boolean(order.restocked);
    if (!wasRestocked) {
      for (const [productId, qty] of aggregated) {
        if (productSnaps.has(productId)) {
          tx.update(`products/${productId}`, {
            stockCount: productSnaps.get(productId)! + qty,
            updatedAt: now,
          });
        }
      }
      const earned = Number(order.earnedPoints || 0);
      if (profile && (earned > 0 || Number(order.total || 0) > 0)) {
        tx.update(profilePath, {
          points: Math.max(0, Number(profile.points || 0) - earned),
          annualSpend: Math.max(
            0,
            Math.round((Number(profile.annualSpend || 0) - Number(order.total || 0)) * 100) / 100
          ),
          updatedAt: now,
        });
      }
    }
    const paid = String(order.paymentStatus || '') === 'paid' && Boolean(order.paymentReference);
    tx.update(orderPath, {
      status: 'cancelled',
      restocked: true,
      refundStatus: paid ? 'pending' : 'none',
      updatedAt: now,
    });
    return {
      alreadyCancelled: false,
      restocked: true,
      refundStatus: (paid ? 'pending' : 'none') as CancelResult['refundStatus'],
      paymentReference: String(order.paymentReference || ''),
      paymentStatus: String(order.paymentStatus || ''),
    };
  });

  let refundStatus = txResult.refundStatus;
  let refundMessage: string | undefined;
  const needsRefund =
    txResult.paymentStatus === 'paid' &&
    txResult.paymentReference &&
    (refundStatus === 'pending' || refundStatus === 'failed');
  if (needsRefund) {
    try {
      const secret = requirePaystackSecret();
      const res = await fetch('https://api.paystack.co/refund', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ transaction: txResult.paymentReference }),
      });
      const data = (await res.json()) as { status?: boolean; message?: string };
      if (res.ok && data.status) {
        refundStatus = 'refunded';
      } else {
        refundStatus = 'failed';
        refundMessage = data.message || `Refund request failed (${res.status}).`;
      }
    } catch (err) {
      refundStatus = 'pending';
      refundMessage = err instanceof Error ? err.message : 'Refund request failed.';
    }
    await db.updateDoc(orderPath, { refundStatus, updatedAt: SERVER_TIMESTAMP });
  }

  return {
    orderId,
    status: 'cancelled',
    alreadyCancelled: txResult.alreadyCancelled,
    restocked: txResult.restocked,
    refundStatus,
    refundMessage,
  };
}
