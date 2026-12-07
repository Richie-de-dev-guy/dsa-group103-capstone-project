
import { signup } from "../api.js";
import { saveSession } from "../session.js";

const form = document.querySelector("#signup-form");
const status = document.querySelector("#status");
const submitButton = document.querySelector("#submit-button");

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  status.textContent = "";
  submitButton.disabled = true;
  submitButton.textContent = "Creating account...";

  const formData = new FormData(form);

  try {
    const result = await signup({
      name: formData.get("name"),
      email: formData.get("email"),
      password: formData.get("password"),
    });

    saveSession(result);
    window.location.href = "./tickets.html";
  } catch (error) {
    status.textContent = error.message || "Unable to create your account.";
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Create account";
  }
});

