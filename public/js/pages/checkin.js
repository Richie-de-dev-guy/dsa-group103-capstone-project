import { checkInTicket } from "../api.js";
import { restoreSession } from "../session.js";

const form = document.querySelector("#checkin-form");
const status = document.querySelector("#status");
const submitButton = document.querySelector("#submit-button");

let authorized = false;

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!authorized) {
    status.textContent = "Only staff accounts can check in tickets.";
    return;
  }

  const formData = new FormData(form);
  submitButton.disabled = true;
  status.textContent = "Checking ticket...";
  try {
    const result = await checkInTicket({
      eventId: String(formData.get("eventId")).trim(),
      code: String(formData.get("code")).trim(),
    });
    status.textContent =
      `Admitted ${result.reference} at ${new Date(result.checkedInAt).toLocaleString()}.`;
    form.reset();
  } catch (error) {
    status.textContent = error.message || "Unable to check in this ticket.";
  } finally {
    submitButton.disabled = false;
  }
});

async function initialize() {
  const user = await restoreSession();
  if (!user) {
    window.location.href = "./login.html";
    return;
  }
  if (user.role !== "staff") {
    status.textContent = "Only staff accounts can check in tickets.";
    form.hidden = true;
    return;
  }
  authorized = true;
}

initialize();
