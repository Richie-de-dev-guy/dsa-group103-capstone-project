
import { login } from "../api.js";
import { saveSession } from "../session.js";

const form = document.querySelector("#login-form");
const status = document.querySelector("#status");
const submitButton = document.querySelector("#submit-button");

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  status.textContent = "";
  submitButton.disabled = true;
  submitButton.textContent = "Logging in...";

  const formData = new FormData(form);

  try {
    const result = await login({
      email: formData.get("email"),
      password: formData.get("password"),
    });

    saveSession(result);

    if (result.user.role === "organizer") {
      window.location.href = "./organizer.html";
    } else {
      window.location.href = "./tickets.html";
    }
  } catch (error) {
    status.textContent = error.message || "Unable to log in. Please try again.";
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Log in";
  }
});
