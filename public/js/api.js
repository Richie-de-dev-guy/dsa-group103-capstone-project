
const API_BASE_URL = "";

function getToken() {
  return localStorage.getItem("authToken");
}

async function apiRequest(path, options = {}) {
  const headers = {
    ...(options.body !== undefined
      ? { "Content-Type": "application/json" }
      : {}),
    ...(options.headers ?? {}),
  };

  const token = getToken();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    body: options.body === undefined
      ? undefined
      : JSON.stringify(options.body),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = data?.error;
    const error = new Error(
      apiError?.message ?? data?.message ?? "Something went wrong",
    );

    error.status = response.status;
    error.code = apiError?.code ?? data?.code;
    throw error;
  }

  return data;
}

export function formatPrice(cents) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export async function listEvents(filters = {}) {
  const params = new URLSearchParams();

  if (filters.search) params.set("search", filters.search);
  if (filters.city) params.set("city", filters.city);
  if (filters.maxPrice !== undefined && filters.maxPrice !== "") {
    params.set("maxPrice", filters.maxPrice);
  }
  if (filters.sort) params.set("sort", filters.sort);

  const query = params.toString();
  const result = await apiRequest(`/api/events${query ? `?${query}` : ""}`);

  return Array.isArray(result) ? result : result.events ?? [];
}

export async function getEvent(eventId) {
  return apiRequest(`/api/events/${encodeURIComponent(eventId)}`);
}

export async function createBooking({ eventId, tierId, quantity }) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
    throw new Error("INVALID_QUANTITY");
  }

  return apiRequest("/api/bookings", {
    method: "POST",
    body: { eventId, tierId, quantity },
  });
}

export async function pay(bookingId) {
  return apiRequest(
    `/api/bookings/${encodeURIComponent(bookingId)}/pay`,
    { method: "POST", body: {} },
  );
}

export async function expireBooking(bookingId) {
  // The backend owns booking expiry. This function is retained
  // for compatibility with existing frontend imports.
  return apiRequest(
    `/api/bookings/${encodeURIComponent(bookingId)}`,
  );
}



export async function signup({ name, email, password }) {
  return apiRequest("/api/auth/signup", {
    method: "POST",
    body: { name, email, password },
  });
}

export async function login({ email, password }) {
  return apiRequest("/api/auth/login", {
    method: "POST",
    body: { email, password },
  });
}

export async function getCurrentUser() {
  return apiRequest("/api/auth/me");
}



export async function listMyBookings() {
  const result = await apiRequest("/api/bookings");
  return Array.isArray(result) ? result : result.bookings ?? [];
}

export async function getTicketCode(reference) {
  return apiRequest(
    `/api/bookings/${encodeURIComponent(reference)}/ticket-code`,
  );
}

export async function checkInTicket({ code, eventId }) {
  return apiRequest("/api/checkin", {
    method: "POST",
    body: { code, eventId },
  });
}

export async function getBooking(reference) {
  return apiRequest(`/api/bookings/${encodeURIComponent(reference)}`);
}

export async function cancelBooking(reference) {
  return apiRequest(
    `/api/bookings/${encodeURIComponent(reference)}/cancel`,
    { method: "POST", body: {} },
  );
}

export async function getRefundPreview(reference) {
  return apiRequest(
    `/api/bookings/${encodeURIComponent(reference)}/refund-preview`,
  );
}

export async function joinWaitlist(tierId) {
  return apiRequest("/api/waitlist", {
    method: "POST",
    body: { tierId },
  });
}

export async function acceptWaitlistOffer(offerId) {
  return apiRequest(
    `/api/waitlist/offers/${encodeURIComponent(offerId)}/accept`,
    { method: "POST", body: {} },
  );
}

export async function listWaitlistOffers() {
  return apiRequest("/api/waitlist/offers");
}


export async function createEvent(event) {
  return apiRequest("/api/events", {
    method: "POST",
    body: event,
  });
}

export async function addTicketTier(eventId, tier) {
  return apiRequest(
    `/api/events/${encodeURIComponent(eventId)}/tiers`,
    {
      method: "POST",
      body: tier,
    },
  );
}

export async function publishEvent(eventId) {
  return apiRequest(
    `/api/events/${encodeURIComponent(eventId)}/publish`,
    { method: "POST", body: {} },
  );
}

export async function unpublishEvent(eventId) {
  return apiRequest(
    `/api/events/${encodeURIComponent(eventId)}/unpublish`,
    { method: "POST", body: {} },
  );
}



export async function listMyOrganizerEvents() {
  return apiRequest("/api/organizer/events");
}
