
import {
  getEvent,
  createBooking,
  pay,
  formatPrice,
  expireBooking
  , joinWaitlist,
  listWaitlistOffers,
  acceptWaitlistOffer
} from "../api.js";

import { el } from "../ui.js";

const params = new URLSearchParams(window.location.search);
const eventId = params.get("id");

const eventContent = document.querySelector("#event-content");
const eventStatus = document.querySelector("#event-status");
const checkout = document.querySelector("#checkout");
const paymentForm = document.querySelector("#payment-form");
const countdown = document.querySelector("#hold-countdown");
const paymentStatus = document.querySelector("#payment-status");
const payButton = document.querySelector("#pay-button");

let currentBooking = null;
let countdownInterval = null;

function formatDate(date) {
  return new Date(date).toLocaleString("en-NG", {
    dateStyle: "full",
    timeStyle: "short"
  });
}

function renderTier(event, tier) {
  const available = tier.seatsLeft ?? (tier.capacity - tier.sold);
  const soldOut = available <= 0;

  const quantity = el("input", {
    type: "number",
    min: "1",
    max: String(Math.min(10, available)),
    value: "1",
    required: "true",
    "aria-label": `Quantity for ${tier.name}`,
    disabled: soldOut
  });

  const button = el("button", {
    type: "button",
    disabled: false,
    text: soldOut ? "Join waitlist" : "Choose tickets",
    onClick: async () => {
      if (soldOut) {
        button.disabled = true;
        try {
          await joinWaitlist(tier.id);
          eventStatus.textContent = "You joined the waitlist.";
        } catch (error) {
          eventStatus.textContent = error.message || "Unable to join the waitlist.";
        } finally {
          button.disabled = false;
        }
        return;
      }
      const amount = Number(quantity.value);

      if (!Number.isInteger(amount) || amount < 1 ||
          amount > 10 || amount > available) {
        eventStatus.textContent =
          `Choose between 1 and ${Math.min(10, available)} tickets.`;
        return;
      }

      button.disabled = true;
      eventStatus.textContent = "Creating your booking...";

      try {
        currentBooking = await createBooking({
          eventId: event.id,
          tierId: tier.id,
          quantity: amount
        });

        eventStatus.textContent = "Your seats are being held.";
        checkout.hidden = false;
        paymentStatus.textContent = "";
        paymentForm.reset();
        startCountdown();
        checkout.scrollIntoView({ behavior: "smooth" });
      } catch (error) {
        eventStatus.textContent = error.message === "SOLD_OUT"
          ? "Sorry, those seats are no longer available."
          : "Unable to create booking. Please try again.";
      } finally {
        button.disabled = false;
      }
    }
  });

  return el("article", { className: "tier" }, [
    el("h3", { text: tier.name }),
    el("p", { text: formatPrice(tier.priceCents ?? tier.price) }),
    el("p", {
      className: soldOut ? "sold-out" : "event-meta",
      text: soldOut ? "Sold out" : `${available} seats available`
    }),
    el("div", { className: "field" }, [
      el("label", {}, `Quantity for ${tier.name}`),
      quantity
    ]),
    button
  ]);
}

function startCountdown() {
  clearInterval(countdownInterval);

  function update() {
    if (!currentBooking) return;

    const remaining = currentBooking.expiresAt - Date.now();

    if (remaining <= 0) {
      clearInterval(countdownInterval);
      expireBooking(currentBooking.id).catch(console.error);
      countdown.textContent = "Your seat hold has expired.";
      paymentStatus.textContent =
        "Your booking expired. Please select tickets again.";
      payButton.disabled = true;
      currentBooking = null;
      return;
    }

    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);

    countdown.textContent =
      `Seats held for ${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  payButton.disabled = false;
  update();
  countdownInterval = setInterval(update, 1000);
}

paymentForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentBooking) {
    paymentStatus.textContent = "No active booking. Please select tickets.";
    return;
  }

  payButton.disabled = true;
  paymentStatus.textContent = "Processing payment...";

  try {
    const result = await pay(currentBooking.id, {
      decline: document.querySelector("#decline-payment").checked
    });

    clearInterval(countdownInterval);
    paymentStatus.textContent =
      `Payment successful! Your booking ${result.id} is confirmed.`;
    countdown.textContent = "Booking confirmed.";
    currentBooking = null;
  } catch (error) {
    paymentStatus.textContent =
      error.message === "PAYMENT_DECLINED"
        ? "Payment declined. Please try again."
        : error.message === "HOLD_EXPIRED"
          ? "Your seat hold expired. Please book again."
          : "Payment failed. Please try again.";

    if (error.message === "HOLD_EXPIRED") {
      clearInterval(countdownInterval);
      countdown.textContent = "Your seat hold has expired.";
      currentBooking = null;
    }
  } finally {
    if (currentBooking) {
      payButton.disabled = false;
    }
  }
});

async function initialize() {
  if (!eventId) {
    eventStatus.textContent = "No event was selected.";
    return;
  }

  try {
    const event = await getEvent(eventId);

    eventStatus.textContent = "";
    eventContent.replaceChildren(
      el("p", { className: "eyebrow", text: event.city }),
      el("h1", { text: event.title }),
      el("p", { text: event.description }),
      el("p", {
        className: "event-meta",
        text: `${event.venue} · ${formatDate(event.date)}`
      }),
      el("h2", {}, "Choose your tickets"),
      ...event.tiers.map(tier => renderTier(event, tier))
    );
    const offerTimer = setInterval(async () => {
      try {
        const offers = await listWaitlistOffers();
        const offer = offers[0];
        if (!offer) return;
        const remaining = offer.expiresAt - Date.now();
        if (remaining <= 0) {
          eventStatus.textContent = "Your waitlist offer expired.";
          return;
        }
        const minutes = Math.floor(remaining / 60000);
        const seconds = Math.floor((remaining % 60000) / 1000);
        const acceptButton = el("button", {
          type: "button",
          text: "Accept",
          onClick: async () => {
            try {
              await acceptWaitlistOffer(offer.id);
              clearInterval(offerTimer);
              eventStatus.textContent = "Waitlist offer accepted.";
            } catch (error) {
              eventStatus.textContent = error.message || "Unable to accept the offer.";
            }
          },
        });
        eventStatus.replaceChildren(
          document.createTextNode(`Offer expires in ${minutes}:${String(seconds).padStart(2, "0")} `),
          acceptButton,
        );
      } catch (error) {
        eventStatus.textContent = error.message || "Unable to load waitlist offer.";
      }
    }, 1000);
  } catch (error) {
    eventStatus.textContent = "Event not found or unavailable.";
  }
}

initialize();
