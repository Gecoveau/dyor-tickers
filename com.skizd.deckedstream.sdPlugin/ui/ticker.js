// Ticker search and alert previews. Lookups run in the plugin, which isn't bound
// by browser CORS.
(() => {
  const { streamDeckClient, useSettings } = window.SDPIComponents;
  const byId = (id) => document.getElementById(id);
  const type = byId("type");
  const input = byId("ticker");
  const list = byId("results");
  const hint = byId("hint");

  let saved = "";
  let items = [];
  let selected = -1;
  let request = 0;
  let timer;

  const assetType = () => (type.value === "crypto" ? "crypto" : "stock");

  const [, saveTicker] = useSettings(
    "ticker",
    (value) => {
      saved = value ?? "";
      if (document.activeElement !== input) input.value = saved;
    },
    0
  );

  function say(text, where = hint) {
    where.textContent = text;
    where.hidden = !text;
  }

  function close() {
    clearTimeout(timer);
    request++; // ignore replies still on their way
    items = [];
    selected = -1;
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function commit(value) {
    input.value = value;
    if (value !== saved) {
      saved = value;
      saveTicker(value);
    }
    close();
  }

  function pick(item) {
    commit(item.id);
    say(item.symbol === item.name ? item.name : `${item.name} (${item.symbol})`);
  }

  function select(index) {
    selected = index;
    [...list.children].forEach((li, i) => {
      li.setAttribute("aria-selected", String(i === index));
      if (i === index) li.scrollIntoView({ block: "nearest" });
    });
    input.setAttribute("aria-activedescendant", `result-${index}`);
  }

  function show(found) {
    items = found;
    selected = -1;
    list.replaceChildren(
      ...items.map((item, i) => {
        const li = document.createElement("li");
        li.id = `result-${i}`;
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", "false");
        for (const [tag, text] of [["b", item.symbol], ["span", item.name], ["small", item.detail]]) {
          const el = document.createElement(tag);
          el.textContent = text;
          li.append(el);
        }
        // mousedown would blur the input and save the half-typed text first.
        li.addEventListener("mousedown", (ev) => ev.preventDefault());
        li.addEventListener("click", () => pick(item));
        li.addEventListener("mousemove", () => selected !== i && select(i));
        return li;
      })
    );
    list.hidden = items.length === 0;
    input.setAttribute("aria-expanded", String(items.length > 0));
  }

  function onTypeChange() {
    const crypto = assetType() === "crypto";
    byId("currency").hidden = !crypto;
    input.placeholder = crypto ? "Search, e.g. bitcoin or BTC" : "Search, e.g. Nvidia or NVDA";
    close();
    say("");
  }

  input.addEventListener("input", () => {
    close();
    say("");
    const query = input.value.trim();
    if (!query) return;
    timer = setTimeout(() => {
      const id = ++request;
      streamDeckClient.send("sendToPlugin", { event: "search", id, type: assetType(), query });
    }, 350);
  });

  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      if (items[selected]) pick(items[selected]);
      else commit(input.value.trim());
    } else if (ev.key === "Escape") {
      close();
    } else if (items.length && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
      ev.preventDefault();
      const step = ev.key === "ArrowDown" ? 1 : -1;
      select(selected < 0 && step < 0 ? items.length - 1 : (selected + step + items.length) % items.length);
    }
  });

  input.addEventListener("blur", () => commit(input.value.trim()));

  for (const button of document.querySelectorAll("[data-preview]")) {
    button.addEventListener("click", () => {
      say("", byId("alert-hint"));
      streamDeckClient.send("sendToPlugin", {
        event: "preview",
        direction: button.dataset.preview,
        level: button.previousElementSibling.value ?? ""
      });
    });
  }

  streamDeckClient.sendToPropertyInspector.subscribe(({ payload }) => {
    if (payload?.event === "previewUnavailable") {
      say("Pick a ticker first, then preview.", byId("alert-hint"));
    }
    if (payload?.event !== "searchResults" || payload.id !== request) return;
    show(payload.items);
    if (payload.failed) say("Search is busy. Try again in a minute.");
    else if (!payload.items.length) say("No matches");
  });

  type.addEventListener("valuechange", onTypeChange);
  onTypeChange();
})();
