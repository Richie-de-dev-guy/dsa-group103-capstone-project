
import {
  createEvent,
  addTicketTier,
  publishEvent,
  unpublishEvent,
  listMyOrganizerEvents,
} from "../api.js";

import { restoreSession, clearSession } from "../session.js";
import { el } from "../ui.js";

const eventForm = document.querySelector("#event-form");
const tierForm = document.querySelector("#tier-form");
const tierSection = document.querySelector("#tier-section");
const selectedEvent = document.querySelector("#selected-event");
const eventsContainer = document.querySelector("#events");
const status = document.querySelector("#status");
const welcomeMessage = document.querySelector("#welcome-message");
const logoutLink = document.querySelector("#logout-link");

let currentEvent = null;
let currentUser = null;

function showError(error) {
  status.textContent = error.message || "Something went wrong.";
}

async function loadEvents() {
  eventsContainer.replaceChildren();

  try {
    const userEvents = await listMyOrganizerEvents();

    if (userEvents.length === 0) {
      status.textContent = "You haven't created any events yet.";
      return;
    }

    status.textContent = "";

    for (const event of userEvents) {
      const card = el("article", { className: "event-card" });

      card.append(
        el("h3", { text: event.title }),
        el("p", { text: `${event.city} - ${event.venue}` }),
        el("p", { text: `Status: ${event.status}` }),
        el("p", { text: `Event date: ${event.startsAt}` }),
        el("p", { text: `Available tickets: ${event.seatsLeft}` }),
      );

      card.append(el("button", {
        text: "Add ticket tier",
        onClick: () => {
          currentEvent = event;
          selectedEvent.textContent = `Adding a tier to: ${event.title}`;
          tierSection.hidden = false;
          tierSection.scrollIntoView({ behavior: "smooth" });
        },
      }));

      if (event.status === "published") {
        card.append(el("button", {
          text: "Unpublish",
          onClick: async () => {
            try {
              await unpublishEvent(event.id);
              status.textContent = "Event unpublished.";
              await loadEvents();
            } catch (error) {
              showError(error);
            }
          },
        }));
      } else {
        card.append(el("button", {
          text: "Publish",
          onClick: async () => {
            try {
              await publishEvent(event.id);
              status.textContent = "Event published successfully.";
              await loadEvents();
            } catch (error) {
              showError(error);
            }
          },
        }));
      }

      eventsContainer.append(card);
    }
  } catch (error) {
    showError(error);
  }
}

eventForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const formData = new FormData(eventForm);
  const button = eventForm.querySelector("button");

  button.disabled = true;
  status.textContent = "Creating event...";

  try {
    const created = await createEvent({
      title: formData.get("title"),
      city: formData.get("city"),
      venue: formData.get("venue"),
      startsAt: new Date(formData.get("startsAt")).toISOString(),
    });

    currentEvent = created;
    selectedEvent.textContent = `Adding a tier to: ${created.title}`;
    tierSection.hidden = false;
    tierForm.reset();
    eventForm.reset();

    status.textContent =
      "Event created. Add at least one ticket tier before publishing.";

    await loadEvents();
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
  }
});

tierForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!currentEvent) return;

  const formData = new FormData(tierForm);
  const button = tierForm.querySelector("button");

  button.disabled = true;

  try {
    await addTicketTier(currentEvent.id, {
      name: formData.get("name"),
      priceCents: Math.round(Number(formData.get("price")) * 100),
      capacity: Number(formData.get("capacity")),
    });

    status.textContent = "Ticket tier added successfully.";
    tierForm.reset();

    await loadEvents();
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
  }
});

logoutLink.addEventListener("click", (event) => {
  event.preventDefault();
  clearSession();
  window.location.href = "./login.html";
});

async function initialize() {
  currentUser = await restoreSession();

  if (!currentUser) {
    window.location.href = "./login.html";
    return;
  }

  if (currentUser.role !== "organizer") {
    window.location.href = "./index.html";
    return;
  }

  welcomeMessage.textContent =
    `Welcome, ${currentUser.name}. Manage your events here.`;

  await loadEvents();
}

initialize();
