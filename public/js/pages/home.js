
import { listEvents, formatPrice } from "../api.js";
import { el } from "../ui.js";

const eventsContainer = document.querySelector("#events");
const status = document.querySelector("#status");

const searchInput = document.querySelector("#search");
const citySelect = document.querySelector("#city");
const maxPriceInput = document.querySelector("#maxPrice");
const sortSelect = document.querySelector("#sort");

function formatDate(date) {
  return new Date(date).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function renderEvent(event) {
  const lowestPrice = Math.min(...event.tiers.map(tier => tier.priceCents ?? tier.price));

  return el("article", { className: "event-card" }, [
    el("p", { className: "eyebrow", text: event.city }),
    el("h3", { text: event.title }),
    el("p", { text: event.description }),
    el("p", {
      className: "event-meta",
      text: `${event.venue} · ${formatDate(event.startsAt ?? event.date)}`
    }),
    el("p", {
      text: `From ${formatPrice(lowestPrice)}`
    }),
    el("a", {
      href: `./event.html?id=${encodeURIComponent(event.id)}`
    }, "View event →")
  ]);
}

async function loadEvents() {
  status.textContent = "Loading events...";
  eventsContainer.replaceChildren();

  try {
    const filters = {
      search: searchInput.value.trim(),
      city: citySelect.value,
      maxPrice: maxPriceInput.value,
      sort: sortSelect.value
    };

    const results = await listEvents(filters);

    if (results.length === 0) {
      status.textContent = "No events match your search.";
      return;
    }

    status.textContent = `${results.length} event(s) found.`;

    eventsContainer.replaceChildren(
      ...results.map(renderEvent)
    );
  } catch (error) {
    status.textContent = "Unable to load events. Please try again.";
    console.error(error);
  }
}

async function loadCities() {
  const allEvents = await listEvents();
  const cities = [...new Set(allEvents.map(event => event.city))].sort();

  for (const city of cities) {
    citySelect.appendChild(
      el("option", { value: city, text: city })
    );
  }
}

searchInput.addEventListener("input", loadEvents);
citySelect.addEventListener("change", loadEvents);
maxPriceInput.addEventListener("input", loadEvents);
sortSelect.addEventListener("change", loadEvents);

async function initialize() {
  try {
    await loadCities();
    await loadEvents();
  } catch (error) {
    status.textContent = "Unable to initialize the events page.";
    console.error(error);
  }
}

initialize();
