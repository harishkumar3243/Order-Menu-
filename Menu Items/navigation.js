const navigationToggle = document.querySelector(".nav-toggle");
const primaryNavigation = document.querySelector("#primary-navigation");

function closeNavigation() {
  primaryNavigation.dataset.open = "false";
  navigationToggle.setAttribute("aria-expanded", "false");
  navigationToggle.setAttribute("aria-label", "Open navigation");
}

navigationToggle.addEventListener("click", () => {
  const isOpen = primaryNavigation.dataset.open === "true";
  primaryNavigation.dataset.open = String(!isOpen);
  navigationToggle.setAttribute("aria-expanded", String(!isOpen));
  navigationToggle.setAttribute("aria-label", isOpen ? "Open navigation" : "Close navigation");
});

primaryNavigation.addEventListener("click", (event) => {
  if (event.target.closest("a")) closeNavigation();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeNavigation();
});

window.matchMedia("(min-width: 701px)").addEventListener("change", closeNavigation);
