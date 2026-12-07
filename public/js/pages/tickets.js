
import {
  listMyBookings,
  cancelBooking,
  getRefundPreview,
  getTicketCode,
} from "../api.js";
import { restoreSession, clearSession } from "../session.js";
import { el } from "../ui.js";

const status = document.querySelector("#status");
const bookingsContainer = document.querySelector("#bookings");
const welcomeMessage = document.querySelector("#welcome-message");
const logoutLink = document.querySelector("#logout-link");

function formatDate(value) {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-NG");
}

function renderBooking(booking) {
  const card = el("article", { className: "event-card" });

  card.append(
    el("h3", { text: booking.eventTitle ?? booking.eventName ?? "Event booking" }),
    el("p", { className: "event-meta", text: `Reference: ${booking.reference}` }),
    el("p", { text: `Quantity: ${booking.quantity}` }),
    el("p", { text: `Status: ${booking.status}` }),
  );

  if (booking.status === "paid") {
    const qrSection = el("section", { "aria-label": "Ticket QR code" });
    const qrStatus = el("p", { className: "event-meta", text: "Loading ticket code..." });
    const canvas = el("canvas", {
      width: "220",
      height: "220",
      "aria-label": `QR ticket code for booking ${booking.reference}`,
    });
    canvas.hidden = true;
    qrSection.append(qrStatus, canvas);
    card.append(qrSection);

    getTicketCode(booking.reference).then(({ code }) => {
      const encoder = window.QRCode;
      if (!encoder || typeof encoder.toCanvas !== "function") {
        throw new Error("The QR encoder is unavailable.");
      }
      encoder.toCanvas(canvas, code, { width: 220, margin: 2 }, (error) => {
        if (error) {
          qrStatus.textContent = "Unable to render the ticket QR code.";
          return;
        }
        canvas.hidden = false;
        qrStatus.textContent = "Show this QR code to staff at the event.";
      });
    }).catch((error) => {
      qrStatus.textContent = error.message || "Unable to load the ticket QR code.";
    });
  }

  if (booking.totalPrice !== undefined) {
    card.append(
      el("p", { text: `Total: ${formatPrice(booking.totalPrice)}` }),
    );
  }

  if (booking.status === "pending" || booking.status === "paid") {
    const cancelButton = el("button", {
      text: "Cancel booking",
      onClick: async () => {
        cancelButton.disabled = true;
        cancelButton.textContent = "Cancelling...";

        try {
          if (booking.status === "paid") {
            const preview = await getRefundPreview(booking.reference);
            const confirmed = window.confirm(
              `You will receive ${formatPrice(preview.refundCents)} as a refund. Confirm cancellation?`,
            );
            if (!confirmed) {
              cancelButton.disabled = false;
              cancelButton.textContent = "Cancel booking";
              return;
            }
          }
          await cancelBooking(booking.reference);
          await loadBookings();
        } catch (error) {
          status.textContent = error.message;
          cancelButton.disabled = false;
          cancelButton.textContent = "Cancel booking";
        }
      },
    });

    card.append(cancelButton);
  }

  return card;
}

function formatPrice(amount) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount / 100);
}

async function loadBookings() {
  status.textContent = "Loading bookings...";
  bookingsContainer.replaceChildren();

  try {
    const bookings = await listMyBookings();

    if (bookings.length === 0) {
      status.textContent = "You haven't made any bookings yet.";
      return;
    }

    status.textContent = `${bookings.length} booking(s) found.`;

    for (const booking of bookings) {
      bookingsContainer.append(renderBooking(booking));
    }
  } catch (error) {
    status.textContent = error.message || "Unable to load your bookings.";
  }
}

logoutLink.addEventListener("click", (event) => {
  event.preventDefault();
  clearSession();
  window.location.href = "./login.html";
});

async function initialize() {
  const user = await restoreSession();

  if (!user) {
    window.location.href = "./login.html";
    return;
  }

  welcomeMessage.textContent = `Welcome, ${user.name}. Here are your bookings.`;
  await loadBookings();
}

initialize();
