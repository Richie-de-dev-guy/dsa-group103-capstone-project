export async function charge({ decline = false } = {}) {
  return decline
    ? { success: false, code: "PAYMENT_DECLINED" }
    : { success: true };
}

export function createMockPaymentGateway() {
  return { charge };
}

export default createMockPaymentGateway;
