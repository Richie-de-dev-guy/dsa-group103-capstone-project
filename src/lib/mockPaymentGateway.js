export async function charge({ decline = false } = {}) {
  return decline
    ? { success: false, code: "PAYMENT_DECLINED" }
    : { success: true };
}

export async function refund({ amountCents = 0 } = {}) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    return { success: false, code: "INVALID_REFUND_AMOUNT" };
  }
  return { success: true, refundedCents: amountCents };
}

export function createMockPaymentGateway() {
  return { charge, refund };
}

export default createMockPaymentGateway;
