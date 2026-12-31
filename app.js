"use strict";

const icons = {
  route: '<circle cx="5" cy="18" r="2"/><circle cx="18" cy="5" r="2"/><path d="M7 18h7a4 4 0 0 0 0-8h-2a2.5 2.5 0 0 1 0-5h4"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  package: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3ZM4 7.5l8 4.5 8-4.5M12 12v9M8 5.3l8 4.5"/>',
  plane: '<path d="m17 21-5-4-5 4v-3l3-3V9L3 13v-3l7-5V4a2 2 0 0 1 4 0v1l7 5v3l-7-4v6l3 3v3Z"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/><circle cx="12" cy="12" r="10"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
};

const locations = [
  { id: "hub", name: "Kigali Dispatch Hub", mapLabel: "Kigali Hub", kind: "Distribution hub", district: "Kigali", x: 368, y: 164 },
  { id: "nyarugenge", name: "Nyarugenge Health Centre", mapLabel: "Nyarugenge", kind: "Health facility", district: "Nyarugenge", x: 227, y: 193 },
  { id: "masaka", name: "Masaka District Hospital", mapLabel: "Masaka", kind: "Health facility", district: "Kicukiro", x: 574, y: 206 },
  { id: "kacyiru", name: "Kacyiru Health Centre", mapLabel: "Kacyiru", kind: "Health facility", district: "Gasabo", x: 440, y: 107 },
  { id: "gahanga", name: "Gahanga Health Centre", mapLabel: "Gahanga", kind: "Health facility", district: "Kicukiro", x: 392, y: 258 },
];

const fleet = [
  { id: "AR-01", type: "Fixed-wing aircraft", available: true },
  { id: "AR-02", type: "Fixed-wing aircraft", available: true },
  { id: "AR-03", type: "Fixed-wing aircraft", available: true },
  { id: "AR-04", type: "Fixed-wing aircraft", available: true },
  { id: "AR-05", type: "Fixed-wing aircraft", available: false },
];

const initialDeliveries = [
  { id: "AR-1048", destination: "masaka", cargo: "Blood units", priority: "Urgent", status: "In flight", aircraft: "AR-01" },
  { id: "AR-1047", destination: "nyarugenge", cargo: "Lab supplies", priority: "Standard", status: "In flight", aircraft: "AR-02" },
  { id: "AR-1046", destination: "kacyiru", cargo: "Medical supplies", priority: "Standard", status: "Queued", aircraft: null },
  { id: "AR-1045", destination: "gahanga", cargo: "Diagnostic kits", priority: "Standard", status: "Delivered", aircraft: "AR-03" },
  { id: "AR-1044", destination: "masaka", cargo: "Medical supplies", priority: "Standard", status: "Delivered", aircraft: "AR-04" },
];

const storageKey = "airroute.deliveries.v1";
const locationNames = new Map(locations.map(({ id, name }) => [id, name]));
const pageNames = { overview: "Overview", deliveries: "Deliveries", fleet: "Fleet", facilities: "Facilities" };
const formDialog = document.querySelector("#delivery-form-dialog");
const detailDialog = document.querySelector("#detail-dialog");
const form = document.querySelector("#delivery-form");
const search = document.querySelector("#delivery-search");
const filter = document.querySelector("#status-filter");
const toast = document.querySelector("#toast");
let toastTimer;
let deliveries = loadDeliveries();
let selectedId = null;

function loadDeliveries() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved)) return saved;
  } catch {
    // The demo can run in memory when local storage is unavailable.
  }
  return initialDeliveries;
}

function saveDeliveries(next, message) {
  deliveries = next;
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    message += " Changes are available for this session only.";
  }
  render();
  announce(message);
}

function announce(message, tone = "success") {
  const notice = element("span", "toast-message");
  notice.dataset.tone = tone;
  notice.append(icon(tone === "success" ? "check" : "package"), message);
  toast.replaceChildren(notice);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.replaceChildren(); }, 4200);
}

function element(tag, className = "", content = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = content;
  return node;
}

function drawIcon(node, name) {
  node.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
  return node;
}

function icon(name, className) {
  const node = element("span", className);
  node.dataset.icon = name;
  return drawIcon(node, name);
}

function badge(status) {
  return element("span", "badge " + status.toLowerCase().replaceAll(" ", "-"), status);
}

function button(text, className, action) {
  const node = element("button", className, text);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

function deliveryButton(id, text, className) {
  const control = button(text, className, () => openDelivery(id));
  control.dataset.deliveryId = id;
  return control;
}

function availableAircraft() {
  const assigned = new Set(deliveries.filter((delivery) => delivery.status === "In flight").map((delivery) => delivery.aircraft));
  return fleet.filter((aircraft) => aircraft.available && !assigned.has(aircraft.id));
}

function metrics(active) {
  const figures = [
    ["Deliveries", deliveries.length, "Requests in this workspace", "package"],
    ["In flight", active.length, "Aircraft on delivery routes", "plane"],
    ["Ready aircraft", availableAircraft().length, "Available for dispatch", "layers"],
    ["Delivered", deliveries.filter(({ status }) => status === "Delivered").length, "Completed requests", "check"],
  ];
  document.querySelector("#metrics").replaceChildren(...figures.map(([title, count, note, symbol]) => {
    const card = element("article", "metric");
    const heading = element("div", "metric-top");
    heading.append(icon(symbol, "metric-icon"), title);
    card.append(heading, element("p", "metric-value", count), element("p", "metric-note", note));
    return card;
  }));
}

function renderActivity(active) {
  const activity = deliveries.filter(({ status }) => status === "In flight" || status === "Queued");
  document.querySelector("#active-summary").textContent = active.length + " in flight · " + (activity.length - active.length) + " queued";
  const cards = activity.slice(0, 4).map((delivery) => {
    const card = deliveryButton(delivery.id, "", "delivery-card");
    const body = element("span");
    const top = element("span", "delivery-card-top");
    top.append(element("strong", "", delivery.id), badge(delivery.status));
    body.append(top, element("p", "", locationNames.get(delivery.destination)), element("p", "", delivery.cargo + " · " + delivery.priority));
    card.append(icon(delivery.aircraft ? "plane" : "package", "panel-symbol"), body);
    return card;
  });
  document.querySelector("#active-list").replaceChildren(...(cards.length ? cards : [element("p", "empty", "No deliveries are in flight or queued.")]));
}

function renderTable(container, records) {
  if (!records.length) {
    container.replaceChildren(element("p", "empty", "No deliveries match your search."));
    return;
  }
  const wrapper = element("div", "table-scroll");
  wrapper.tabIndex = 0;
  wrapper.setAttribute("role", "region");
  wrapper.setAttribute("aria-label", container.id === "recent-table" ? "Recent deliveries table" : "Deliveries table");
  const table = element("table");
  table.setAttribute("aria-label", container.id === "recent-table" ? "Recent deliveries" : "Deliveries");
  const titleRow = table.createTHead().insertRow();
  ["Delivery", "Destination", "Cargo", "Priority", "Status"].forEach((label) => {
    const title = element("th", "", label);
    title.scope = "col";
    titleRow.append(title);
  });
  const body = table.createTBody();
  records.forEach((delivery) => {
    const row = body.insertRow();
    row.insertCell().append(deliveryButton(delivery.id, delivery.id, "table-button"));
    row.insertCell().textContent = locationNames.get(delivery.destination);
    row.insertCell().textContent = delivery.cargo;
    const priorityCell = row.insertCell();
    priorityCell.textContent = delivery.priority;
    if (delivery.priority === "Urgent") priorityCell.className = "urgent";
    row.insertCell().append(badge(delivery.status));
  });
  wrapper.append(table);
  container.replaceChildren(wrapper);
}

function renderFiltered() {
  const term = search.value.trim().toLowerCase();
  const matching = deliveries.filter((delivery) => {
    const haystack = [delivery.id, locationNames.get(delivery.destination), delivery.cargo].join(" ").toLowerCase();
    return haystack.includes(term) && (!filter.value || delivery.status === filter.value);
  });
  renderTable(document.querySelector("#delivery-table"), matching);
}

function infoCard(title, status, summary, detail) {
  const card = element("article", "panel info-card");
  const header = element("header");
  header.append(element("h2", "", title), status);
  card.append(header, element("p", "", summary), element("p", "", detail));
  return card;
}

function render() {
  const active = deliveries.filter((delivery) => delivery.status === "In flight");
  metrics(active);
  renderActivity(active);
  routeMap.update(locations, deliveries);
  renderTable(document.querySelector("#recent-table"), deliveries.slice(0, 5));
  renderFiltered();
  document.querySelector("#fleet-list").replaceChildren(...fleet.map((aircraft) => {
    const assignment = active.find((delivery) => delivery.aircraft === aircraft.id);
    const status = assignment ? "In flight" : aircraft.available ? "Ready" : "Maintenance";
    const detail = assignment ? "Assigned to " + assignment.id : "Kigali Dispatch Hub";
    return infoCard(aircraft.id, badge(status), aircraft.type, detail);
  }));
  document.querySelector("#facility-list").replaceChildren(...locations.map((location) => {
    const count = deliveries.filter((delivery) => delivery.destination === location.id && delivery.status !== "Cancelled").length;
    const detail = location.kind === "Distribution hub" ? "Dispatch origin" : count + " delivery requests";
    return infoCard(location.name, icon("pin", "panel-symbol"), location.kind + " · " + location.district, detail);
  }));
}

function changeDelivery(id, status) {
  const record = deliveries.find((delivery) => delivery.id === id);
  if (!record) return;
  const valid = (record.status === "Queued" && ["In flight", "Cancelled"].includes(status)) ||
    (record.status === "In flight" && status === "Delivered");
  if (!valid) return;
  const aircraft = status === "In flight" ? availableAircraft()[0] : null;
  if (status === "In flight" && !aircraft) {
    announce("No aircraft available. Complete a simulated flight before dispatching.", "notice");
    return;
  }
  const updated = { ...record, status, aircraft: aircraft?.id ?? record.aircraft };
  const trigger = document.querySelector(":focus");
  const returnTarget = trigger && detailDialog.contains(trigger) ? id : null;
  detailDialog.close();
  saveDeliveries(deliveries.map((delivery) => delivery.id === id ? updated : delivery), id + " updated to " + status.toLowerCase() + ".");
  if (returnTarget) {
    const updatedControl = document.querySelector('.view:not([hidden]) [data-delivery-id="' + CSS.escape(returnTarget) + '"]');
    (updatedControl || (location.hash === "#deliveries" ? search : document.querySelector("#main-content"))).focus();
  }
}

function renderDetail(delivery) {
  document.querySelector("#detail-heading").textContent = delivery.id;
  const fields = [
    ["Destination", locationNames.get(delivery.destination)],
    ["Cargo", delivery.cargo],
    ["Priority", delivery.priority],
    ["Aircraft", delivery.aircraft || "Unassigned"],
    ["Status", badge(delivery.status)],
  ];
  const description = element("dl", "detail-grid");
  fields.forEach(([label, value]) => {
    const item = element("dd");
    item.append(value);
    description.append(element("dt", "", label), item);
  });
  document.querySelector("#detail-content").replaceChildren(description);
  const actions = [button("Close", "secondary", () => detailDialog.close())];
  if (delivery.status === "Queued") {
    actions.push(button("Cancel delivery", "secondary", () => changeDelivery(delivery.id, "Cancelled")));
    const dispatch = button("Dispatch", "primary", () => changeDelivery(delivery.id, "In flight"));
    dispatch.disabled = !availableAircraft().length;
    if (dispatch.disabled) description.after(element("p", "dialog-intro", "No aircraft are ready for dispatch."));
    actions.push(dispatch);
  }
  if (delivery.status === "In flight") actions.push(button("Mark delivered", "primary", () => changeDelivery(delivery.id, "Delivered")));
  document.querySelector("#detail-actions").replaceChildren(...actions);
}

function openDelivery(id) {
  const delivery = deliveries.find((record) => record.id === id);
  if (!delivery) return;
  selectedId = id;
  renderDetail(delivery);
  detailDialog.showModal();
}

function showPage() {
  const requested = location.hash.slice(1);
  const page = Object.hasOwn(pageNames, requested) ? requested : "overview";
  document.querySelectorAll(".view").forEach((view) => { view.hidden = view.id !== page; });
  document.querySelectorAll("[data-page]").forEach((link) => {
    if (link.dataset.page === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.querySelector("#breadcrumb").textContent = pageNames[page];
  document.title = "AirRoute | " + pageNames[page];
  window.scrollTo(0, 0);
}

document.querySelector(".skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  document.querySelector("#main-content").focus();
});
document.querySelectorAll("[data-icon]").forEach((node) => drawIcon(node, node.dataset.icon));
document.querySelector("#destination-options").replaceChildren(
  new Option("Choose a facility", ""),
  ...locations.filter((location) => location.kind === "Health facility").map(({ id, name }) => new Option(name, id)),
);
document.querySelector("#new-delivery").addEventListener("click", () => formDialog.showModal());
document.querySelectorAll(".close-dialog").forEach((control) => control.addEventListener("click", () => control.closest("dialog").close()));
detailDialog.addEventListener("close", () => { selectedId = null; });
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = new FormData(form);
  const cargo = fields.get("cargo").trim();
  if (!cargo) {
    form.elements.cargo.setCustomValidity("Enter a cargo description.");
    form.elements.cargo.reportValidity();
    return;
  }
  const number = 1 + Math.max(1048, ...deliveries.map(({ id }) => Number(id.slice(3))));
  const delivery = { id: "AR-" + number, destination: fields.get("destination"), cargo, priority: fields.get("priority"), status: "Queued", aircraft: null };
  form.reset();
  formDialog.close();
  saveDeliveries([delivery, ...deliveries], delivery.id + " added to the dispatch queue.");
});
form.elements.cargo.addEventListener("input", () => form.elements.cargo.setCustomValidity(""));
search.addEventListener("input", renderFiltered);
filter.addEventListener("change", renderFiltered);
window.addEventListener("hashchange", showPage);
window.addEventListener("storage", (event) => {
  if (event.key !== storageKey && event.key !== null) return;
  deliveries = loadDeliveries();
  render();
  const selected = deliveries.find((delivery) => delivery.id === selectedId);
  if (detailDialog.open && selected) renderDetail(selected);
  else if (detailDialog.open) detailDialog.close();
});

showPage();
render();
