const main = document.querySelector("#main");
try { document.documentElement.classList.toggle("eink", localStorage.getItem("reader-eink") === "1"); } catch {}
if (window.self !== window.top) {
  document.documentElement.classList.add("reader-embedded");
  watchEmbeddedVisibleArea();
}

// When the reader is embedded (for example in Google Sites on a phone), the frame can be
// taller than the part of it on screen. Measure the hidden strip at the bottom so the page
// number and the scroll rail stay visible.
function watchEmbeddedVisibleArea() {
  if (!("IntersectionObserver" in window)) return;
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;inset:0;pointer-events:none;visibility:hidden;z-index:-1";
  document.documentElement.append(probe);
  let applied = null;
  let frame;
  const thresholds = Array.from({ length: 101 }, (_, i) => i / 100);
  const observer = new IntersectionObserver(entries => {
    const entry = entries.at(-1);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const rect = entry.intersectionRect;
      if (!entry.isIntersecting || !rect.height) return;
      const hidden = Math.max(0, Math.round(window.innerHeight - rect.bottom));
      // Ignore tiny changes so the page does not re-layout on every scroll step.
      if (applied !== null && Math.abs(hidden - applied) < 6) return;
      applied = hidden;
      document.documentElement.style.setProperty("--embed-bottom-clearance", Math.min(hidden, window.innerHeight * .45) + "px");
    });
  }, { threshold: thresholds });
  observer.observe(probe);
}
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let renderVersion = 0;
let disposeReader = () => {};
let chapterTurn;

// Choose paper by swipe direction, independently of the Hebrew keyboard navigation.
function paperSide(direction) {
  return direction > 0 ? "right" : "left";
}
const minFontSize = 12;
const maxFontSize = 36;
let size = 22;
try {
  size = Math.max(minFontSize, Math.min(maxFontSize, Number(localStorage.getItem("readerSize")) || 22));
} catch {}
document.documentElement.style.setProperty("--size", size + "px");

function el(tag, text, parent) {
  const element = document.createElement(tag);
  if (text !== null) element.textContent = text;
  parent.append(element);
  return element;
}

function link(text, href, parent) {
  const anchor = el("a", text, parent);
  anchor.href = href;
  anchor.className = "link";
  return anchor;
}

async function get(path) {
  const response = await fetch(path + ".json");
  if (!response.ok) throw new Error("טעינת הספרייה נכשלה");
  return response.json();
}

// Each rectangle encloses a spine in the photograph.
const photographWidth = 890;
const photographHeight = 1120;
const photographedSpines = [
  ["hamyutarim", 500, 137, 100, 253],
  ["cat", 430, 155, 72, 235],
  ["wanderer", 376, 188, 54, 203],
  ["israelharapad", 532, 458, 91, 242],
  ["portrait", 401, 437, 130, 263],
  ["mediterranean", 322, 468, 78, 232],
  ["mediaandwar", 532, 738, 90, 203],
];

function shelf(books) {
  const remaining = new Map(books.map(book => [book.id, book]));
  if (photographedSpines.every(([id]) => remaining.has(id))) {
    const display = el("section", null, main);
    display.className = "illustrated-catalog";
    display.setAttribute("aria-labelledby", "catalog-title");
    const photo = el("img", null, display);
    photo.className = "catalog-photograph";
    photo.alt = "";
    photo.width = photographWidth;
    photo.height = photographHeight;
    photo.addEventListener("error", () => {
      if (!display.isConnected) return;
      main.replaceChildren();
      catalogList(books, false);
    }, { once: true });
    photo.src = "/catalog-photograph-3.webp";
    const title = el("h1", "ספרים מאת יגאל גודקוב", display);
    title.id = "catalog-title";
    title.className = "catalog-accessible-text";
    el("p", "ספרים לקריאה חופשית", display).className = "catalog-accessible-text";

    for (const [id, left, top, width, height] of photographedSpines) {
      const book = remaining.get(id);
      const anchor = el("a", null, display);
      anchor.className = "catalog-spine";
      anchor.dataset.book = id;
      anchor.href = "#" + id + "/read";
      anchor.title = [book.title, readingEstimate(book)].filter(Boolean).join(" · ");
      anchor.style.left = left / photographWidth * 100 + "%";
      anchor.style.top = top / photographHeight * 100 + "%";
      anchor.style.width = width / photographWidth * 100 + "%";
      anchor.style.height = height / photographHeight * 100 + "%";
      el("span", book.title, anchor).className = "catalog-accessible-text";
      anchor.onclick = event => openShelfBook(event, anchor, book);
      remaining.delete(id);
    }
    if (remaining.size) catalogList(remaining.values(), true);
  } else {
    catalogList(books, false);
  }
}

function catalogList(books, additional) {
  const section = el("section", null, main);
  section.className = "catalog-additions";
  el(additional ? "h2" : "h1", additional ? "ספרים ומסות נוספים" : "ספרים מאת יגאל גודקוב", section);
  publicationShelf(books, section, additional ? "h3" : "h2");
}

async function openShelfBook(event, anchor, book) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (reducedMotion.matches || !Element.prototype.animate) return;
  event.preventDefault();
  if (main.querySelector(".shelf-opening")) return;

  const href = anchor.getAttribute("href");
  const initialHash = location.hash;
  try {
    await animateShelfBook(anchor, book);
  } finally {
    if (anchor.isConnected && location.hash === initialHash) location.hash = href;
  }
}

async function animateShelfBook(anchor, book, returning = false) {
  const spine = anchor.getBoundingClientRect();
  const photographed = anchor.classList.contains("catalog-spine");
  const overlay = el("div", null, main);
  overlay.className = "shelf-opening";
  overlay.setAttribute("aria-hidden", "true");
  overlay.classList.toggle("shelf-returning", returning);
  const card = el("div", null, overlay);
  card.className = "shelf-opening-book";
  card.dataset.book = book.id;
  const volume = el("div", null, card);
  volume.className = "shelf-book-volume";
  const binding = el("div", book.title, volume);
  binding.className = "shelf-book-spine";
  el("div", null, volume).className = "shelf-book-top";
  el("div", null, volume).className = "shelf-book-edge";
  el("div", book.title, volume).className = "shelf-opening-cover";

  const bounds = card.getBoundingClientRect();
  const x = spine.left + spine.width / 2 - (bounds.left + bounds.width / 2);
  const y = spine.top + spine.height / 2 - (bounds.top + bounds.height / 2);
  const spineWidth = photographed ? binding.offsetWidth : bounds.width;
  const scaleX = spine.width / spineWidth;
  const scaleY = spine.height / bounds.height;
  const lift = Math.min(42, spine.height * .28);
  const sideways = Math.sign(x) * Math.min(16, Math.abs(x) * .15);
  const shelfMotion = [
    { transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})`, opacity: photographed ? 0 : 1 },
    { transform: `translate(${x - sideways}px, ${y - lift}px) scale(${scaleX * 1.16}, ${scaleY * 1.10})`, opacity: 1, offset: .28 },
    { transform: `translate(${x * .30}px, ${(y - lift) * .30}px) scale(1.06)`, offset: .70 },
    { transform: "translate(0, 0) scale(1)" },
  ];
  const turn = photographed ? [
    { transform: "rotateY(-90deg)" },
    { transform: "rotateY(-85deg)", offset: .28 },
    { transform: "rotateY(9deg)", offset: .78 },
    { transform: "rotateY(0deg)" },
  ] : [{ transform: "rotateY(0deg)" }, { transform: "rotateY(0deg)" }];
  const readerMotion = [
    { transform: "scale(1)", opacity: 1 },
    { transform: "scale(1.55)", opacity: 0 },
  ];
  const direction = returning ? "reverse" : "normal";
  const shelfTiming = { duration: 1040, easing: "ease-in-out", fill: "forwards", direction };
  const readerTiming = { duration: 280, easing: "ease-in", fill: "forwards", direction };
  const slide = () => Promise.all([
    card.animate(shelfMotion, shelfTiming).finished,
    volume.animate(turn, shelfTiming).finished,
  ]);
  try {
    if (returning) {
      await card.animate(readerMotion, readerTiming).finished;
      await slide();
    } else {
      await slide();
      await card.animate(readerMotion, { ...readerTiming, delay: 350 }).finished;
    }
  } catch {
    // Navigation can cancel the effect by removing its elements.
  } finally {
    overlay.remove();
  }
}

// A reference page holds about 20 lines of 60 characters at the default reading size.
function estimatedPages(chapters) {
  return chapters.reduce((pages, chapter) => pages + Math.max(1, Math.ceil((chapter.length || 0) / 1200)), 0);
}

function readingEstimate(item) {
  if (!item.chapters.length) return "";
  const number = new Intl.NumberFormat("he");
  // Estimate 200 words per minute and about six characters per word, including spaces.
  const charactersPerMinute = 1200;
  if (item.kind === "essay") {
    const characters = item.chapters.reduce((total, chapter) => total + Math.max(0, chapter.length || 0), 0);
    const minutes = Math.max(1, Math.round(characters / charactersPerMinute));
    return minutes === 1 ? "כדקה לקריאה" : number.format(minutes) + " דקות קריאה בקירוב";
  }
  const pages = estimatedPages(item.chapters);
  return pages === 1 ? "עמוד אחד בקירוב" : number.format(pages) + " עמודים בקירוב";
}

function publicationShelf(items, parent, heading) {
  const grid = el("div", null, parent);
  grid.className = "shelf";
  for (const item of items) {
    const card = el("section", null, grid);
    card.className = "book";
    const href = "#" + item.id + "/read";
    if (item.kind !== "essay" || item.hasCover) {
      const anchor = el("a", null, card);
      anchor.href = href;
      anchor.dataset.book = item.id;
      const image = el("img", null, anchor);
      image.src = item.cover;
      image.alt = item.title;
    }
    el(heading, item.title, card);
    const estimate = readingEstimate(item);
    if (estimate) el("p", estimate, card).className = "publication-estimate";
    const readLink = link("לקריאה", href, card);
    if (!card.querySelector("[data-book]")) readLink.dataset.book = item.id;
  }
}

function markerKey(book, index, revision) {
  return "readerMarks:" + book.id + ":" + (index + 1) + ":" + (revision ?? 0);
}

let readingDatabase;

function readingStore(mode, operation) {
  readingDatabase ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("book-reader", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("reading");
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => reject(request.error);
  });
  return readingDatabase.then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction("reading", mode);
    const request = operation(transaction.objectStore("reading"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  }));
}

async function readReadingValue(key) {
  try {
    const value = localStorage.getItem(key);
    if (value !== null) return JSON.parse(value);
  } catch {}
  try { return await readingStore("readonly", store => store.get(key)); } catch {}
}

async function writeReadingValue(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return;
  } catch {}
  await readingStore("readwrite", store => store.put(value, key));
}

async function savedMarks(key, length) {
  const saved = await readReadingValue(key);
  return Array.isArray(saved) ? saved.filter(pair => Array.isArray(pair) && pair.length === 2 &&
    pair.every(Number.isSafeInteger) && pair[0] >= 0 && pair[1] <= length && pair[0] < pair[1]) : [];
}

function resumeKey(book) {
  return "readerPosition:" + book.id;
}

function validPlace(place, book) {
  return Number.isSafeInteger(place?.index) && place.index >= 0 && place.index < book.chapters.length &&
    Number.isSafeInteger(place.page) && place.page >= 0;
}

function bookmarkList(saved, book) {
  const places = Array.isArray(saved) ? saved : [saved];
  const unique = new Map();
  for (const place of places) {
    if (validPlace(place, book)) unique.set(place.index + ":" + place.page, place);
  }
  return [...unique.values()].sort((a, b) => a.index - b.index || a.page - b.page);
}

function bookBookmark(toolbar, viewport, book, index, saved, currentPage, goToPage) {
  const key = "readerBookmark:" + book.id;
  let bookmarks = bookmarkList(saved, book);
  const foldedCorner = el("button", null, main);
  foldedCorner.type = "button";
  foldedCorner.className = "bookmark-corner";
  foldedCorner.hidden = true;
  foldedCorner.setAttribute("aria-label", "הסרת הסימנייה מהעמוד הזה");
  const toggle = el("button", null, toolbar);
  toggle.type = "button";
  toggle.className = "reader-tool bookmark-toggle";
  toggle.setAttribute("aria-label", "סימנייה בעמוד הזה");
  el("span", null, toggle).setAttribute("aria-hidden", "true");
  const panel = el("section", null, main);
  panel.id = "book-bookmark";
  panel.setAttribute("popover", "auto");
  panel.setAttribute("aria-labelledby", "bookmark-panel-title");
  const cord = el("span", null, panel);
  cord.className = "bookmark-cord";
  cord.setAttribute("aria-hidden", "true");
  const heading = el("div", null, panel);
  heading.className = "reader-panel-heading";
  el("h2", "סימניות", heading).id = "bookmark-panel-title";
  const close = el("button", "×", heading);
  close.type = "button";
  close.setAttribute("aria-label", "סגירת סימניות");
  close.setAttribute("popovertarget", panel.id);
  close.setAttribute("popovertargetaction", "hide");
  const entries = el("div", null, panel);
  entries.className = "bookmark-entries";
  const empty = el("p", "אין סימניות בספר הזה.", entries);
  const list = el("ul", null, entries);
  const status = el("p", "", panel);
  status.setAttribute("role", "status");
  const saveError = el("p", "", main);
  saveError.className = "marker-status";
  saveError.setAttribute("role", "status");
  let pendingChange;
  let cornerFold;
  let rows = [];
  const matches = (a, b) => a.index === b.index && a.page === b.page;
  const isHere = place => place.index === index && place.page === currentPage();

  function update() {
    const here = pendingChange && isHere(pendingChange.place) ? pendingChange.add : bookmarks.some(isHere);
    toggle.title = (here ? "הסרת הסימנייה מכאן" : "שמירת סימנייה כאן") + " · לחיצה ממושכת לרשימה";
    toggle.setAttribute("aria-pressed", String(here));
    toggle.setAttribute("aria-disabled", String(Boolean(pendingChange)));
    toggle.classList.toggle("is-bookmarked-page", here);
    foldedCorner.hidden = !here;
    foldedCorner.disabled = Boolean(pendingChange);
    if (!here) cornerFold?.cancel();
    const pagination = getBookPagination(book, viewport).layout;
    for (const { place, name, open, remove } of rows) {
      const number = bookPageNumber(pagination, place.index, place.page);
      const label = number === undefined ? name : name + ", עמ׳ " + number;
      if (open.textContent !== label) open.textContent = label;
      remove.setAttribute("aria-label", "הסרת סימנייה, " + label);
      if (isHere(place)) open.setAttribute("aria-current", "location");
      else open.removeAttribute("aria-current");
      open.disabled = Boolean(pendingChange);
      remove.disabled = Boolean(pendingChange);
    }
  }

  function renderList() {
    list.replaceChildren();
    empty.hidden = bookmarks.length !== 0;
    rows = bookmarks.map(place => {
      const item = el("li", null, list);
      const chapter = book.chapters[place.index];
      const name = chapter.subtitle && chapter.subtitle !== chapter.name
        ? chapter.name + " · " + chapter.subtitle : chapter.name;
      const open = el("button", name, item);
      open.type = "button";
      open.onclick = () => {
        panel.hidePopover();
        if (place.index === index) goToPage(place.page);
        else location.hash = book.id + "/" + (place.index + 1) + "/page-" + place.page;
      };
      const remove = el("button", "×", item);
      remove.type = "button";
      remove.className = "bookmark-remove";
      remove.title = "הסרת סימנייה";
      remove.onclick = () => storeBookmark(place, false, true);
      return { place, name, open, remove };
    });
    update();
  }

  async function storeBookmark(place, add, fromList = false) {
    if (pendingChange) return;
    pendingChange = { place, add };
    saveError.textContent = "";
    update();
    if (add && !reducedMotion.matches) {
      cornerFold = foldedCorner.animate(
        [{ transform: "scale(0)" }, { transform: "scale(1)" }],
        { duration: 380, easing: "cubic-bezier(.2, .65, .3, 1)" }
      );
    }
    const rowIndex = bookmarks.findIndex(entry => matches(entry, place));
    try {
      const stored = bookmarkList(await readReadingValue(key), book);
      const remaining = stored.filter(entry => !matches(entry, place));
      const next = bookmarkList(add ? [...remaining, place] : remaining, book);
      await writeReadingValue(key, next);
      bookmarks = next;
      status.textContent = add ? "הסימנייה נשמרה" : "הסימנייה הוסרה";
    } catch {
      const feedback = fromList ? status : saveError;
      feedback.textContent = "השינוי לא נשמר. הדפדפן חוסם שמירה כאן.";
      if (!fromList) setTimeout(() => { saveError.textContent = ""; }, 4000);
    } finally {
      pendingChange = undefined;
      renderList();
      if (fromList && panel.matches(":popover-open")) {
        const row = rows[Math.min(rowIndex, rows.length - 1)];
        (row?.open ?? close).focus({ preventScroll: true });
      }
    }
  }

  let press;
  let openedByHold = false;
  const cancelHold = () => {
    clearTimeout(press?.timer);
    press = undefined;
  };
  function openBookmarks() {
    if (toggle.isConnected && !panel.matches(":popover-open")) panel.showPopover();
  }
  toggle.setAttribute("aria-keyshortcuts", "Shift+Enter");
  toggle.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    openedByHold = false;
    press = {
      x: event.clientX,
      y: event.clientY,
      timer: setTimeout(() => {
        openedByHold = true;
        openBookmarks();
      }, 500),
    };
  });
  toggle.addEventListener("pointermove", event => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancelHold();
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave", "blur"]) {
    toggle.addEventListener(type, cancelHold);
  }
  // A right-click opens the bookmarks list on a computer.
  toggle.addEventListener("contextmenu", event => {
    event.preventDefault();
    cancelHold();
    openedByHold = true;
    openBookmarks();
  });
  toggle.addEventListener("keydown", event => {
    if (event.key !== "Enter" || !event.shiftKey) return;
    event.preventDefault();
    openBookmarks();
  });
  toggle.onclick = event => {
    if (openedByHold && event.detail > 0) {
      openedByHold = false;
      return;
    }
    storeBookmark({ index, page: currentPage() }, !bookmarks.some(isHere));
  };
  foldedCorner.onclick = () => {
    if (main.querySelector(".page-turn")) return;
    if (foldedCorner.matches(":focus-visible")) viewport.focus({ preventScroll: true });
    storeBookmark({ index, page: currentPage() }, false);
  };
  panel.addEventListener("toggle", event => {
    if (event.newState === "open") {
      status.textContent = "";
      update();
    }
  });
  renderList();
  return update;
}

function greenMarker(toolbar, article, viewport, book, index, revision, initialMarks, onChange, onJump) {
  const key = markerKey(book, index, revision);
  let marks = initialMarks;
  const toggle = el("button", null, toolbar);
  const icon = el("span", null, toggle);
  icon.className = "marker-icon";
  icon.setAttribute("aria-hidden", "true");
  toggle.type = "button";
  toggle.className = "reader-tool";
  toggle.setAttribute("aria-label", "הדגשות בספר");
  toggle.setAttribute("title", "הדגשות בספר");
  toggle.setAttribute("popovertarget", "saved-marks");
  const panel = el("section", null, main);
  panel.id = "saved-marks";
  panel.setAttribute("popover", "auto");
  panel.setAttribute("aria-label", "הדגשות בספר");
  const heading = el("div", null, panel);
  heading.className = "reader-panel-heading";
  el("h2", "הדגשות בספר", heading);
  const closeHighlights = el("button", "×", heading);
  closeHighlights.type = "button";
  closeHighlights.setAttribute("aria-label", "סגירת הדגשות");
  closeHighlights.setAttribute("popovertarget", panel.id);
  closeHighlights.setAttribute("popovertargetaction", "hide");
  const list = el("div", null, panel);
  list.className = "saved-mark-entries";

  const controls = el("div", null, main);
  controls.className = "marker-controls";
  controls.hidden = true;
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", "פעולות לציטטה מודגשת");
  const copy = el("button", "העתק", controls);
  copy.type = "button";
  const share = el("button", "שתף", controls);
  share.type = "button";
  const remove = el("button", null, controls);
  remove.type = "button";
  remove.setAttribute("aria-label", "הסרת הדגשה");
  remove.title = "הסרת הדגשה";
  remove.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v6m4-6v6"/></svg>';
  const status = el("p", null, main);
  status.className = "marker-status";
  status.setAttribute("role", "status");
  let removal;
  let timer, statusTimer;
  let pointerDown = false;
  let touchDown = false;
  let touchSelection = false;
  let touchGesture;
  let touchTimer;
  const touchPreview = el("div", null, viewport.parentElement);
  touchPreview.className = "touch-marker-preview";
  touchPreview.setAttribute("aria-hidden", "true");
  let saving = false;
  const events = new AbortController();
  const listener = { signal: events.signal };

  function paint() {
    for (const mark of article.querySelectorAll("mark.reader-mark")) mark.replaceWith(...mark.childNodes);
    article.normalize();
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
    let offset = 0;
    for (const node of textNodes) {
      const end = offset + node.length;
      const spans = marks.filter(([start, stop]) => start < end && stop > offset);
      for (const [start, stop] of spans.reverse()) {
        const from = Math.max(0, start - offset);
        const to = Math.min(end, stop) - offset;
        const range = document.createRange();
        range.setStart(node, from);
        range.setEnd(node, to);
        const mark = document.createElement("mark");
        mark.className = "reader-mark";
        mark.dataset.markStart = start;
        range.surroundContents(mark);
      }
      offset = end;
    }
  }

  function readSelection() {
    const selected = window.getSelection();
    if (!selected?.rangeCount || selected.isCollapsed) return;
    return selectionFromRange(selected.getRangeAt(0));
  }

  function selectionFromRange(range) {
    if (!article.contains(range.startContainer) || !article.contains(range.endContainer) ||
        !range.toString().trim()) return;
    const prefix = document.createRange();
    prefix.selectNodeContents(article);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length;
    prefix.setEnd(range.endContainer, range.endOffset);
    return { start, end: prefix.toString().length, range };
  }

  function selectionOnPage({ start, end, range }) {
    const bounds = viewport.getBoundingClientRect();
    const onPage = rect => {
      const x = (rect.left + rect.right) / 2;
      const y = (rect.top + rect.bottom) / 2;
      return rect.width > 0 && x >= bounds.left && x < bounds.right &&
        y >= bounds.top && y < bounds.bottom;
    };
    const rects = Array.from(range.getClientRects()).filter(rect => rect.width > 0);
    if (!rects.some(onPage)) return;
    if (rects.every(onPage)) return { start, end, rects };

    // Selection handles can reach text in adjacent columns hidden by the viewport.
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
    const fragment = document.createRange();
    const visibleRects = [];
    let offset = 0;
    let visibleStart;
    let visibleEnd;

    function include(from, to, boxes) {
      visibleStart ??= offset + from;
      visibleEnd = offset + to;
      visibleRects.push(...boxes);
    }

    while (offset < end && walker.nextNode()) {
      const node = walker.currentNode;
      const from = Math.max(0, start - offset);
      const to = Math.min(node.length, end - offset);
      if (from < to) {
        fragment.setStart(node, from);
        fragment.setEnd(node, to);
        const boxes = Array.from(fragment.getClientRects()).filter(rect => rect.width > 0);
        if (boxes.length && boxes.every(onPage)) {
          include(from, to, boxes);
        } else if (boxes.some(onPage)) {
          for (let character = from; character < to; character++) {
            fragment.setStart(node, character);
            fragment.setEnd(node, character + 1);
            const visible = Array.from(fragment.getClientRects()).filter(onPage);
            if (visible.length) include(character, character + 1, visible);
          }
        }
      }
      offset += node.length;
    }

    if (visibleStart !== undefined && article.textContent.slice(visibleStart, visibleEnd).trim()) {
      return { start: visibleStart, end: visibleEnd, rects: visibleRects };
    }
  }

  function close(clear = false) {
    clearTimeout(timer);
    if (clear && readSelection()) window.getSelection().removeAllRanges();
    controls.hidden = true;
    removal = undefined;
  }

  function showRemoval(start, end, rects, fromSelection) {
    const bounds = viewport.getBoundingClientRect();
    const visible = Array.from(rects).filter(rect =>
      rect.width && rect.right > bounds.left && rect.left < bounds.right &&
      rect.bottom > bounds.top && rect.top < bounds.bottom);
    if (!visible.length) return close();
    removal = { start, end, fromSelection };
    controls.hidden = false;
    const { width, height } = controls.getBoundingClientRect();
    const first = visible[0];
    const last = visible.at(-1);
    const left = last.left + (last.width - width) / 2;
    const below = Math.min(last.bottom, bounds.bottom) + 12;
    const top = below + height < window.innerHeight - 8 ? below : first.top - height - 12;
    controls.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + "px";
    controls.style.top = Math.max(8, top) + "px";
  }

  function finishSelection(selected = readSelection(), native = true) {
    if (!selected || main.querySelector(":popover-open") || viewport.inert) return;
    const visible = selectionOnPage(selected);
    if (!visible) return;
    const { start, end, rects } = visible;
    if (marks.some(([left, right]) => left <= start && right >= end)) {
      showRemoval(start, end, rects, native);
    } else {
      save(start, end, false);
    }
  }

  function updateSelection() {
    clearTimeout(timer);
    if (saving) return;
    if (!readSelection()) {
      if (removal?.fromSelection) close();
      return;
    }
    close();
    if (pointerDown || touchDown) return;
    // Native touch handles can change the selection without dispatching pointer events.
    timer = setTimeout(finishSelection, touchSelection ? 1000 : 220);
  }

  function touchCaret(x, y) {
    const bounds = viewport.getBoundingClientRect();
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return;
    const caret = document.caretPositionFromPoint?.(x, y);
    const range = caret ? document.createRange() : document.caretRangeFromPoint?.(x, y);
    if (!range) return;
    if (caret) range.setStart(caret.offsetNode, caret.offset);
    range.collapse(true);
    const { startContainer: node, startOffset: offset } = range;
    if (node.nodeType !== Node.TEXT_NODE || !article.contains(node)) return;
    const rect = range.getClientRects()[0];
    if (!rect || rect.left < bounds.left - 2 || rect.right > bounds.right + 2 ||
        y < rect.top - 8 || y > rect.bottom + 8) return;
    return range;
  }

  function paintTouchPreview(range) {
    const bounds = viewport.parentElement.getBoundingClientRect();
    touchPreview.replaceChildren();
    for (const box of range.getClientRects()) {
      if (!box.width || box.right <= bounds.left || box.left >= bounds.right ||
          box.bottom <= bounds.top || box.top >= bounds.bottom) continue;
      const preview = el("span", null, touchPreview);
      preview.style.left = box.left - bounds.left + "px";
      preview.style.top = box.top - bounds.top + "px";
      preview.style.width = box.width + "px";
      preview.style.height = box.height + "px";
    }
  }

  function beginTouchMark() {
    const gesture = touchGesture;
    if (!gesture || saving || viewport.inert || main.querySelector(":popover-open")) return;
    const caret = touchCaret(gesture.x, gesture.y);
    if (!caret) return;
    const { startContainer: node, startOffset: offset } = caret;
    const word = Array.from(node.data.matchAll(/[\p{L}\p{M}\p{N}]+/gu)).find(match =>
      match.index <= offset && offset <= match.index + match[0].length);
    const start = caret.cloneRange();
    const end = caret.cloneRange();
    if (word) {
      start.setStart(node, word.index);
      end.setStart(node, word.index + word[0].length);
    }
    start.collapse(true);
    end.collapse(true);
    gesture.start = start;
    gesture.end = end;
    gesture.range = start.cloneRange();
    gesture.range.setEnd(end.startContainer, end.startOffset);
    close(true);
    paintTouchPreview(gesture.range);
  }

  function moveTouchMark(touch) {
    const gesture = touchGesture;
    if (!gesture || touch?.identifier !== gesture.id) return;
    if (!gesture.range) {
      if (Math.hypot(touch.clientX - gesture.x, touch.clientY - gesture.y) > 8) {
        clearTimeout(touchTimer);
        touchGesture = undefined;
      }
      return;
    }
    const caret = touchCaret(touch.clientX, touch.clientY);
    if (!caret) return;
    const first = caret.compareBoundaryPoints(Range.START_TO_START, gesture.start) < 0 ? caret : gesture.start;
    const last = caret.compareBoundaryPoints(Range.START_TO_START, gesture.end) > 0 ? caret : gesture.end;
    gesture.range.setStart(first.startContainer, first.startOffset);
    gesture.range.setEnd(last.startContainer, last.startOffset);
    paintTouchPreview(gesture.range);
  }

  function clearTouchMark() {
    clearTimeout(touchTimer);
    touchGesture = undefined;
    touchPreview.replaceChildren();
  }

  function jump(start) {
    const mark = article.querySelector('mark[data-mark-start="' + start + '"]');
    if (mark) onJump(mark);
  }

  let savedRows = [];
  let savedVersion = 0;

  function updateSavedPageNumbers() {
    if (!panel.matches(":popover-open")) return;
    const viewport = article.parentElement;
    const { layout } = getBookPagination(book, viewport);
    for (const row of savedRows) {
      const number = bookPageNumber(layout, row.chapterIndex, row.page);
      const label = number === undefined ? row.name : row.name + " · עמ׳ " + number;
      if (row.heading.textContent !== label) row.heading.textContent = label;
    }
  }

  function pageAtHighlight(viewport, start) {
    const pagination = chapterPagination(viewport);
    if (!pagination) return;
    const walker = document.createTreeWalker(viewport.firstElementChild, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let offset = start;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (offset < node.length) {
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        return pageAtPassage(viewport, range, pagination.stride);
      }
      offset -= node.length;
    }
  }

  async function showSaved() {
    const version = ++savedVersion;
    savedRows = [];
    list.replaceChildren();
    el("p", "טוען הדגשות…", list);
    const prefix = "readerMarks:" + book.id + ":";
    const chapters = new Set([index]);
    let keys = [];
    try { keys = Object.keys(localStorage); } catch {}
    try { keys.push(...await readingStore("readonly", store => store.getAllKeys())); } catch {}
    for (const stored of keys) {
      if (typeof stored !== "string" || !stored.startsWith(prefix)) continue;
      const chapterIndex = Number(stored.slice(prefix.length).split(":")[0]) - 1;
      if (Number.isInteger(chapterIndex) && chapterIndex >= 0 && chapterIndex < book.chapters.length &&
          (await savedMarks(stored, Infinity)).length) chapters.add(chapterIndex);
    }
    const entries = await Promise.allSettled([...chapters].sort((a, b) => a - b).map(async chapterIndex => {
      if (chapterIndex === index) return { chapterIndex, text: article.textContent, marks };
      const chapter = await get("/api/books/" + book.id + "/" + (chapterIndex + 1));
      const text = [chapter.part, chapter.name, chapter.subtitle, ...chapter.paragraphs].join("");
      return { chapterIndex, chapter, text, marks: await savedMarks(markerKey(book, chapterIndex, chapter.textEdition ?? chapter.revision), text.length) };
    }));
    if (version !== savedVersion || !panel.isConnected || !panel.matches(":popover-open")) return;
    list.replaceChildren();
    const viewport = article.parentElement;
    const sample = viewport.cloneNode(false);
    sample.classList.add("pagination-sample");
    sample.removeAttribute("tabindex");
    sample.inert = true;
    viewport.after(sample);
    for (const entry of entries) {
      if (entry.status !== "fulfilled") continue;
      const { chapterIndex, chapter, text, marks: chapterMarks } = entry.value;
      if (chapter && chapterMarks.length) {
        sample.replaceChildren();
        fillArticle(el("article", null, sample), chapter);
        sample.scrollLeft = 0;
      }
      for (const [start, end] of chapterMarks) {
        const row = el("div", null, list);
        row.className = "saved-mark-row";
        const item = el("button", null, row);
        item.type = "button";
        const removeMark = el("button", "×", row);
        removeMark.type = "button";
        removeMark.className = "saved-mark-remove";
        removeMark.title = "הסרת הדגשה";
        removeMark.setAttribute("aria-label", "הסרת הדגשה");
        removeMark.onclick = () => removeSaved(chapterIndex, chapter, start, end);
        const info = book.chapters[chapterIndex];
        const name = [info.name, info.subtitle !== info.name ? info.subtitle : ""].filter(Boolean).join(" · ");
        const heading = el("small", name, item);
        const page = pageAtHighlight(chapter ? sample : viewport, start);
        savedRows.push({ heading, name, chapterIndex, page });
        const excerpt = text.slice(start, Math.min(end, start + 180)).trim();
        el("mark", excerpt + (end - start > 180 ? "…" : ""), el("span", null, item));
        item.onclick = () => {
          panel.hidePopover();
          if (chapterIndex === index) jump(start);
          else location.hash = book.id + "/" + (chapterIndex + 1) + "/mark-" + start;
        };
      }
    }
    sample.remove();
    updateSavedPageNumbers();
    if (entries.some(entry => entry.status === "rejected")) el("p", "חלק מההדגשות לא נטענו. אפשר לפתוח שוב את הרשימה.", list);
    else if (!list.childElementCount) el("p", "עדיין אין הדגשות בספר הזה.", list);
  }

  async function removeSaved(chapterIndex, chapter, start, end) {
    if (saving) return;
    if (chapterIndex === index) {
      await save(start, end, true);
    } else {
      const otherKey = markerKey(book, chapterIndex, chapter.textEdition ?? chapter.revision);
      try {
        const stored = await savedMarks(otherKey, Infinity);
        await writeReadingValue(otherKey, stored.filter(([left, right]) => left !== start || right !== end));
      } catch {
        status.textContent = "הדפדפן חוסם שמירה כאן. אפשר לפתוח את אתר הקריאה בלשונית רגילה.";
      }
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { status.textContent = ""; }, 4500);
    }
    if (panel.matches(":popover-open")) showSaved();
  }

  async function save(start, end, erase) {
    if (saving) return;
    const previous = marks;
    saving = true;
    if (erase) {
      marks = marks.flatMap(([left, right]) => {
        if (right <= start || left >= end) return [[left, right]];
        const rest = [];
        if (left < start) rest.push([left, start]);
        if (right > end) rest.push([end, right]);
        return rest;
      });
    } else {
      const merged = [];
      for (const span of [...marks, [start, end]].sort((a, b) => a[0] - b[0])) {
        const last = merged.at(-1);
        if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
        else merged.push(span);
      }
      marks = merged;
    }
    try {
      await writeReadingValue(key, marks);
      close(true);
      paint();
      onChange();
      status.textContent = "";
    } catch {
      marks = previous;
      status.textContent = "הדפדפן חוסם שמירה כאן. אפשר לפתוח את אתר הקריאה בלשונית רגילה.";
    } finally {
      saving = false;
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { status.textContent = ""; }, 4500);
    }
  }

  function quoteText() {
    if (!removal) return "";
    const { start, end } = removal;
    const pieces = [];
    let offset = 0;
    for (const block of article.children) {
      const text = block.textContent;
      const blockEnd = offset + text.length;
      if (offset >= end) break;
      if (start < blockEnd) {
        pieces.push(text.slice(Math.max(0, start - offset), end - offset));
      }
      offset = blockEnd;
    }
    return pieces.join("\n").trim();
  }

  function quoteFeedback(message) {
    status.textContent = message;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { status.textContent = ""; }, 4500);
  }

  controls.addEventListener("pointerdown", event => event.preventDefault());
  copy.onclick = () => copyMarkedQuote(quoteText(), quoteFeedback);
  share.onclick = () => shareMarkedQuote(quoteText(), quoteFeedback);
  remove.onclick = () => {
    if (removal) save(removal.start, removal.end, true);
  };
  article.addEventListener("click", event => {
    if (readSelection() || saving) return;
    const mark = event.target.closest(".reader-mark");
    if (!mark) return;
    const span = marks.find(([start]) => start === Number(mark.dataset.markStart));
    if (!span) return;
    // A tap on saved text opens its actions without toggling the reader toolbar.
    event.stopPropagation();
    const rects = Array.from(mark.getClientRects());
    const tapped = rects.find(rect => event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom);
    showRemoval(...span, tapped ? [tapped] : rects, false);
  }, listener);
  document.addEventListener("click", event => {
    if (removal && !controls.contains(event.target) && !event.target.closest(".reader-mark")) close(true);
  }, listener);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && removal) close(true);
  }, listener);
  const capture = { ...listener, capture: true };
  document.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch" || controls.contains(event.target)) return;
    viewport.classList.remove("touch-marker-mode");
    pointerDown = true;
    touchSelection = false;
    clearTimeout(timer);
  }, capture);
  for (const name of ["pointerup", "pointercancel"]) {
    document.addEventListener(name, () => {
      if (!pointerDown) return;
      pointerDown = false;
      updateSelection();
    }, capture);
  }
  document.addEventListener("touchstart", event => {
    if (controls.contains(event.target)) return;
    touchDown = true;
    touchSelection = true;
    clearTimeout(timer);
    if (event.touches.length !== 1) {
      clearTouchMark();
      return;
    }
    if (!article.contains(event.target) || !event.target.closest("p, h2, h3") ||
        !(document.caretPositionFromPoint || document.caretRangeFromPoint)) return;
    const touch = event.changedTouches[0];
    viewport.classList.add("touch-marker-mode");
    touchGesture = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
    touchTimer = setTimeout(beginTouchMark, 420);
  }, capture);
  document.addEventListener("touchmove", event => {
    const touch = Array.from(event.changedTouches).find(point => point.identifier === touchGesture?.id);
    if (touch) moveTouchMark(touch);
    if (touchGesture?.range && event.cancelable) event.preventDefault();
  }, { ...capture, passive: false });
  for (const name of ["touchend", "touchcancel"]) {
    document.addEventListener(name, event => {
      if (!touchDown || event.touches.length) return;
      touchDown = false;
      if (touchGesture?.range && name === "touchend") {
        if (event.cancelable) event.preventDefault();
        moveTouchMark(event.changedTouches[0]);
        const selected = selectionFromRange(touchGesture.range);
        touchTimer = setTimeout(() => {
          clearTouchMark();
          if (article.isConnected && selected) finishSelection(selected, false);
        }, 0);
        return;
      }
      clearTouchMark();
      updateSelection();
    }, { ...capture, passive: false });
  }
  article.addEventListener("contextmenu", event => {
    if (touchGesture) event.preventDefault();
  }, listener);
  panel.addEventListener("toggle", event => {
    if (event.newState === "open") {
      close(true);
      showSaved();
    }
  });
  document.addEventListener("selectionchange", updateSelection, listener);
  window.addEventListener("resize", () => {
    clearTouchMark();
    if (removal) close(true);
  }, listener);
  paint();
  return {
    active: () => Boolean(touchGesture?.range || readSelection()),
    close: () => close(true),
    jump,
    updateSavedPageNumbers,
    dispose: () => {
      events.abort();
      clearTouchMark();
      clearTimeout(statusTimer);
      close(true);
    },
  };
}

function fillArticle(article, current) {
  if (current.titlePage) article.classList.add("essay-title-page");
  if (current.part) el("h2", current.part, article).className = "part-heading";
  el("h2", current.name, article);
  if (current.subtitle) el("h3", current.subtitle, article);
  const emphasis = new Map();
  for (const range of current.emphasis ?? []) {
    if (!emphasis.has(range.paragraph)) emphasis.set(range.paragraph, []);
    emphasis.get(range.paragraph).push(range);
  }
  current.paragraphs.forEach((paragraph, index) => {
    const ranges = emphasis.get(index);
    const p = el("p", ranges ? null : paragraph, article);
    if (!ranges) return;
    let from = 0;
    for (const { start, end } of ranges) {
      p.append(paragraph.slice(from, start));
      el("em", paragraph.slice(start, end), p);
      from = end;
    }
    p.append(paragraph.slice(from));
  });
  for (const illustration of current.illustrations ?? []) {
    const figure = el("figure", null, article);
    figure.className = "chapter-illustration";
    const image = el("img", null, figure);
    image.alt = illustration.alt;
    image.width = illustration.width;
    image.height = illustration.height;
    image.src = illustration.src;
  }
}

function chapterContents(toolbar, book, index, restartChapter) {
  const toggle = el("button", null, toolbar);
  toggle.type = "button";
  toggle.className = "reader-tool chapter-list-toggle";
  toggle.setAttribute("aria-label", "תוכן עניינים");
  toggle.title = "תוכן עניינים";
  toggle.setAttribute("popovertarget", "chapter-contents");
  const icon = el("span", null, toggle);
  icon.className = "chapter-list-icon";
  icon.setAttribute("aria-hidden", "true");

  const panel = el("nav", null, main);
  panel.id = "chapter-contents";
  panel.setAttribute("popover", "auto");
  panel.setAttribute("aria-labelledby", "chapter-contents-title");
  const heading = el("div", null, panel);
  heading.className = "reader-panel-heading";
  el("h2", "תוכן עניינים", heading).id = "chapter-contents-title";
  const close = el("button", "×", heading);
  close.type = "button";
  close.setAttribute("aria-label", "סגירת תוכן העניינים");
  close.setAttribute("popovertarget", panel.id);
  close.setAttribute("popovertargetaction", "hide");
  close.autofocus = true;

  const list = el("ol", null, panel);
  let currentLink;
  book.chapters.forEach(({ name, subtitle }, chapterIndex) => {
    const entry = el("li", null, list);
    const title = subtitle?.trim();
    const label = title && title !== name.trim() ? name + " · " + title : name;
    const anchor = el("a", label, entry);
    anchor.href = "#" + book.id + "/" + (chapterIndex + 1);
    if (chapterIndex === index) {
      anchor.setAttribute("aria-current", "location");
      currentLink = anchor;
    }
    anchor.addEventListener("click", event => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      panel.hidePopover();
      if (chapterIndex === index) {
        event.preventDefault();
        restartChapter();
      }
    });
  });
  panel.addEventListener("toggle", event => {
    if (event.newState === "open") currentLink?.scrollIntoView({ block: "nearest" });
  });
}

function normalizeSearchText(text, locate = false) {
  let value = "";
  const offsets = [];
  for (const { 0: segment, index } of text.matchAll(/\s+|\P{M}\p{M}*|\p{M}+/gu)) {
    const normalized = /\s/u.test(segment) ? " " : segment.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (locate) {
      for (let i = 0; i < normalized.length; i++) offsets.push([index, index + segment.length]);
    }
    value += normalized;
  }
  return { value, offsets };
}

function findBookMatches(chapters, query, limit) {
  const matches = [];
  for (const [chapterIndex, chapter] of chapters.entries()) {
    let offset = 0;
    for (const text of [chapter.part, chapter.name, chapter.subtitle, ...chapter.paragraphs]) {
      if (!text) continue;
      const { value, offsets } = normalizeSearchText(text, true);
      for (let match = value.indexOf(query); match !== -1; match = value.indexOf(query, match + query.length)) {
        const [start] = offsets[match];
        const [, end] = offsets[match + query.length - 1];
        matches.push({ chapterIndex, offset: offset + start, length: end - start, text, start, end });
        if (matches.length === limit) return matches;
      }
      offset += text.length;
    }
  }
  return matches;
}

let lastBookSearch;

function bookSearch(toolbar, book, viewport, openResult) {
  const toggle = el("button", null, toolbar);
  toggle.type = "button";
  toggle.className = "reader-tool";
  toggle.setAttribute("aria-label", "חיפוש בספר");
  toggle.title = "חיפוש בספר";
  toggle.setAttribute("popovertarget", "book-search");
  const icon = el("span", null, toggle);
  icon.className = "book-search-icon";
  icon.setAttribute("aria-hidden", "true");

  const panel = el("section", null, main);
  panel.id = "book-search";
  panel.classList.add("image-paper");
  panel.setAttribute("popover", "auto");
  panel.setAttribute("aria-labelledby", "book-search-title");
  const heading = el("div", null, panel);
  heading.className = "reader-panel-heading";
  el("h2", "חיפוש בספר", heading).id = "book-search-title";
  const close = el("button", "×", heading);
  close.type = "button";
  close.setAttribute("aria-label", "סגירת החיפוש");
  close.setAttribute("popovertarget", panel.id);
  close.setAttribute("popovertargetaction", "hide");

  const form = el("form", null, panel);
  form.setAttribute("role", "search");
  const field = el("input", null, form);
  field.type = "search";
  field.setAttribute("aria-label", "מילה או ביטוי לחיפוש");
  field.dir = "auto";
  field.autocomplete = "off";
  field.maxLength = 160;
  field.autofocus = true;
  const submit = el("button", "חפש", form);
  submit.type = "submit";

  const status = el("p", "", panel);
  status.setAttribute("role", "status");
  const list = el("ul", null, panel);
  list.className = "book-search-results";
  let request = 0;
  // Sizes measured before the on-screen keyboard shrinks the window.
  let restingHeight = window.innerHeight;
  let pageBox = { width: viewport.clientWidth, height: viewport.clientHeight };
  panel.addEventListener("beforetoggle", event => {
    if (event.newState !== "open") return;
    restingHeight = window.innerHeight;
    pageBox = { width: viewport.clientWidth, height: viewport.clientHeight };
  });

  function keyboardClosed() {
    return new Promise(resolve => {
      const started = performance.now();
      (function check() {
        if (window.innerHeight >= restingHeight - 2 || performance.now() - started > 900) resolve();
        else requestAnimationFrame(check);
      })();
    });
  }

  // Page numbers for results, laid out at the resting page size.
  function resultPages(chapters, matches) {
    const { layout } = getBookPagination(book, viewport);
    const numbers = new Map();
    const sample = viewport.cloneNode(false);
    sample.removeAttribute("tabindex");
    sample.inert = true;
    sample.classList.add("pagination-sample");
    Object.assign(sample.style, { width: pageBox.width + "px", height: pageBox.height + "px" });
    viewport.after(sample);
    try {
      const byChapter = new Map();
      for (const match of matches) {
        if (!byChapter.has(match.chapterIndex)) byChapter.set(match.chapterIndex, []);
        byChapter.get(match.chapterIndex).push(match);
      }
      for (const [chapterIndex, found] of byChapter) {
        const start = layout?.starts[chapterIndex];
        if (start === undefined || layout.counts[chapterIndex] === undefined) continue;
        sample.replaceChildren();
        const article = el("article", null, sample);
        fillArticle(article, chapters[chapterIndex]);
        sample.scrollLeft = 0;
        const pagination = chapterPagination(sample, pageBox.width);
        if (!pagination || pagination.pages !== layout.counts[chapterIndex]) continue;
        const nodes = [];
        const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) nodes.push(walker.currentNode);
        for (const match of found) {
          let position = match.offset;
          const node = nodes.find(text => {
            if (position < text.length) return true;
            position -= text.length;
            return false;
          });
          if (!node) continue;
          const range = document.createRange();
          range.setStart(node, position);
          range.setEnd(node, Math.min(node.length, position + 1));
          const page = pageAtPassage(sample, range, pagination.stride);
          if (page !== undefined) numbers.set(match, start + page + 1);
        }
      }
    } finally {
      sample.remove();
    }
    return numbers;
  }

  async function search(raw) {
    const serial = ++request;
    const query = normalizeSearchText(raw).value.trim();
    list.replaceChildren();
    if (!query) {
      status.textContent = "הקלד מילה או ביטוי לחיפוש.";
      return;
    }
    status.textContent = "מחפש בספר…";
    try {
      const chapters = await bookChapters(book, viewport);
      if (serial !== request || !panel.isConnected || !panel.matches(":popover-open")) return;
      const limit = 80;
      const matches = findBookMatches(chapters, query, limit + 1);
      let pageNumbers = new Map();
      try { pageNumbers = resultPages(chapters, matches.slice(0, limit)); } catch {}
      status.textContent = matches.length > limit ? "מוצגות 80 תוצאות ראשונות. אפשר למקד את החיפוש."
        : matches.length === 1 ? "נמצאה תוצאה אחת."
        : matches.length ? "נמצאו " + matches.length + " תוצאות." : "לא נמצאו תוצאות.";
      for (const match of matches.slice(0, limit)) {
        const { chapterIndex, offset, length, text, start, end } = match;
        const item = el("li", null, list);
        const button = el("button", null, item);
        button.type = "button";
        const chapter = chapters[chapterIndex];
        const where = [chapter.name, chapter.subtitle].filter(Boolean).join(" · ");
        const number = pageNumbers.get(match);
        el("small", number ? "עמוד " + number + " · " + where : where, button);
        const excerpt = el("span", null, button);
        excerpt.dir = "auto";
        const left = Math.max(0, start - 44);
        const right = Math.min(text.length, end + 55);
        excerpt.append((left ? "…" : "") + text.slice(left, start));
        el("mark", text.slice(start, end), excerpt);
        excerpt.append(text.slice(end, right) + (right < text.length ? "…" : ""));
        button.onclick = async () => {
          field.blur();
          document.activeElement?.blur?.();
          panel.hidePopover();
          // Jump only after the keyboard has closed and the page is full height again.
          await keyboardClosed();
          openResult(chapterIndex, offset, length);
        };
      }
    } catch {
      if (serial === request && panel.isConnected) status.textContent = "החיפוש לא נטען. אפשר לנסות שוב.";
    }
  }

  form.onsubmit = event => {
    event.preventDefault();
    field.blur();
    lastBookSearch = { book, query: field.value };
    search(field.value);
  };
  panel.addEventListener("toggle", event => {
    if (event.newState === "closed") {
      request++;
    } else if (lastBookSearch?.book === book) {
      field.value = lastBookSearch.query;
      search(field.value);
    }
  });
}

function chapterPagination(viewport, width = viewport.getBoundingClientRect().width) {
  if (!width) return;
  const gap = parseFloat(getComputedStyle(viewport.firstElementChild).columnGap);
  const stride = width + gap;
  return { stride, pages: Math.max(1, Math.round((viewport.scrollWidth + gap) / stride)) };
}

let bookPagination;

function getBookPagination(book, viewport) {
  if (bookPagination?.book !== book) bookPagination = { book };
  const cache = bookPagination;
  const { width, height } = viewport.getBoundingClientRect();
  const layoutKey = width + ":" + height + ":" + size;
  if (cache.layout?.key !== layoutKey) cache.layout = { key: layoutKey, starts: [0], counts: [] };
  return { cache, layout: cache.layout };
}

function pageAtPassage(viewport, passage, stride) {
  const bounds = viewport.getBoundingClientRect();
  const rect = Array.from(passage.getClientRects()).find(box => box.width > 0);
  if (!rect || !stride) return;
  return Math.max(0, Math.floor((bounds.right - rect.right - viewport.scrollLeft + stride - bounds.width) / stride));
}

function bookPageNumber(layout, chapterIndex, page) {
  const offset = layout?.starts[chapterIndex];
  if (offset === undefined || page === undefined) return;
  const count = layout.counts[chapterIndex];
  return offset + (count === undefined ? page : Math.min(page, count - 1)) + 1;
}

function bookChapters(book, viewport) {
  const { cache } = getBookPagination(book, viewport);
  return cache.chapters ??= get("/api/books/" + book.id + "/pagination").catch(error => {
    cache.chapters = undefined;
    throw error;
  });
}

let scrubOrigin;

function readingProgress(book, index, viewport, jump, returnToPage, updateBookmarkNumbers) {
  const footer = el("div", null, main);
  footer.className = "reading-progress";
  const pageNumber = el("output", "", footer);
  pageNumber.className = "page-number";
  pageNumber.setAttribute("aria-label", "מספר העמוד בספר");
  const label = el("span", "", footer);
  label.className = "progress-label";
  const preview = el("div", null, footer);
  preview.className = "progress-preview";
  preview.hidden = true;
  preview.setAttribute("aria-hidden", "true");
  const previewSheet = el("div", null, preview);
  previewSheet.className = "scrub-sheet";
  const back = el("button", null, footer);
  back.type = "button";
  back.className = "scrub-return";
  const backSheet = el("span", null, back);
  backSheet.className = "scrub-sheet";
  backSheet.setAttribute("aria-hidden", "true");
  const backLabel = el("span", "", back);
  back.hidden = true;
  const previewChapter = el("span", "", preview);
  previewChapter.className = "preview-chapter";
  const previewPage = el("strong", "", preview);
  const slider = el("input", null, footer);
  const origin = el("button", null, footer);
  origin.type = "button";
  origin.className = "rail-origin";
  origin.hidden = true;
  const originNumber = el("span", "", origin);
  const placeOrigin = () => {
    if (origin.hidden || !scrubOrigin) return;
    const box = footer.getBoundingClientRect();
    const track = slider.getBoundingClientRect();
    const thumb = 28;
    const max = parseFloat(slider.max) || 1;
    const along = Math.min(1, Math.max(0, 1 - scrubOrigin.value / max));
    origin.style.left = track.left - box.left + thumb / 2 + along * (track.width - thumb) + "px";
    origin.style.top = track.top - box.top + track.height / 2 + "px";
  };
  addEventListener("resize", placeOrigin);
  const current = el("span", "", footer);
  current.className = "rail-current";
  current.setAttribute("aria-hidden", "true");
  const placeCurrent = () => {
    const box = footer.getBoundingClientRect();
    const track = slider.getBoundingClientRect();
    if (!track.width) return;
    const max = parseFloat(slider.max) || 1;
    const along = Math.min(1, Math.max(0, 1 - slider.valueAsNumber / max));
    current.style.left = track.left - box.left + 14 + along * (track.width - 28) + "px";
    current.style.top = track.top - box.top + track.height / 2 + "px";
  };
  addEventListener("resize", placeCurrent);
  slider.type = "range";
  slider.min = "0";
  slider.step = "any";
  slider.setAttribute("aria-label", "מיקום בספר");

  const starts = [0];
  for (const chapter of book.chapters) {
    starts.push(starts.at(-1) + Math.max(2, chapter.length || 1));
  }
  slider.max = String(starts.at(-1) - 1);
  const span = target => starts[target + 1] - starts[target] - 1;
  const targetPage = (fraction, pages) => Math.round(fraction * (pages - 1));
  let currentPage = 0;
  let currentPages = 1;
  let previewing = false;
  let activeLayout;
  let failedLayout;
  let previewVersion = 0;
  let previewKey;

  function mountSheet(container, snapshot, width, height) {
    snapshot.className = "page-viewport scrub-sheet-text";
    snapshot.removeAttribute("tabindex");
    snapshot.inert = true;
    Object.assign(snapshot.style, { width: width + "px", height: height + "px" });
    const gutter = Math.max(width * .11, parseFloat(getComputedStyle(main).paddingLeft));
    const head = Math.max(height * .15, parseFloat(getComputedStyle(main).paddingTop));
    const foot = height * .09;
    const paperWidth = width + 2 * gutter;
    const paperHeight = height + head + foot;
    const paper = document.createElement("div");
    paper.className = "scrub-paper";
    paper.inert = true;
    const title = el("div", book.title, paper);
    title.className = "scrub-paper-title";
    title.style.top = head * .45 + "px";
    snapshot.style.left = gutter + "px";
    snapshot.style.top = head + "px";
    paper.append(snapshot);
    container.replaceChildren(paper);
    const scale = Math.min(container.clientWidth / paperWidth, container.clientHeight / paperHeight);
    Object.assign(paper.style, {
      width: paperWidth + "px",
      height: paperHeight + "px",
      left: (container.clientWidth - paperWidth * scale) / 2 + "px",
      top: (container === previewSheet ? 0 : (container.clientHeight - paperHeight * scale) / 2) + "px",
      transform: `scale(${scale})`,
    });
  }

  function showOrigin() {
    origin.hidden = !scrubOrigin;
    if (!scrubOrigin) return;
    const number = bookPageNumber(activeLayout, scrubOrigin.index, scrubOrigin.page) ?? scrubOrigin.number;
    originNumber.textContent = number ? String(number) : "";
    origin.setAttribute("aria-label", number ? "חזרה לעמוד " + number : "חזרה למקום הקריאה");
    requestAnimationFrame(placeOrigin);
  }

  origin.onclick = event => {
    event.stopPropagation();
    if (!scrubOrigin) return;
    const { index: chapterIndex, page } = scrubOrigin;
    scrubOrigin = undefined;
    showOrigin();
    closePreview();
    returnToPage(chapterIndex, page);
  };

  function enlargePreviewText(snapshot) {
    const article = snapshot.firstElementChild;
    if (!article || article.querySelector("figure")) return;
    const bounds = snapshot.getBoundingClientRect();
    const probe = document.createRange();
    const selection = document.createRange();
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
    let found = false;
    for (let node; (node = walker.nextNode());) {
      if (!node.length) continue;
      probe.selectNodeContents(node);
      const rects = Array.from(probe.getClientRects());
      if (!rects.some(rect => rect.left < bounds.right && rect.right > bounds.left)) continue;
      // The horizontal position decreases from one Hebrew page column to the next.
      const boundary = classify => {
        let low = 0;
        let high = node.length;
        while (low < high) {
          const mid = (low + high) >>> 1;
          probe.setStart(node, mid);
          probe.setEnd(node, mid + 1);
          const rect = probe.getBoundingClientRect();
          if (classify(rect)) low = mid + 1;
          else high = mid;
        }
        return low;
      };
      const start = boundary(rect => rect.left >= bounds.right - .5);
      const end = boundary(rect => rect.right > bounds.left + .5);
      if (end <= start) continue;
      if (!found) selection.setStart(node, start);
      selection.setEnd(node, end);
      found = true;
    }
    if (!found) return;

    const paper = document.createElement("div");
    paper.className = "scrub-enlarged-page";
    const title = el("div", book.title, paper);
    title.className = "scrub-enlarged-title";
    const content = el("article", null, paper);
    content.append(selection.cloneContents());
    paper.inert = true;
    previewSheet.append(paper);
    const originalSize = parseFloat(getComputedStyle(article).fontSize) * bounds.width / snapshot.clientWidth;
    const cap = Math.min(18, originalSize * 1.35);
    let low = Math.min(originalSize, cap);
    let high = cap;
    const fits = font => {
      content.style.fontSize = font + "px";
      return content.scrollHeight <= content.clientHeight + 1;
    };
    if (!fits(low)) {
      paper.remove();
      return;
    }
    for (let i = 0; i < 6; i++) {
      const mid = (low + high) / 2;
      if (fits(mid)) low = mid;
      else high = mid;
    }
    content.style.fontSize = low + "px";
    snapshot.parentElement.remove();
  }

  async function showPreviewPage(target, fraction, pages) {
    const key = target + ":" + (pages ? targetPage(fraction, pages) : fraction);
    if (key === previewKey) return;
    previewKey = key;
    const version = ++previewVersion;
    try {
      const snapshot = viewport.cloneNode(target === index);
      if (target !== index) {
        const chapters = await bookChapters(book, viewport);
        if (version !== previewVersion || !previewing || !footer.isConnected) return;
        fillArticle(el("article", null, snapshot), chapters[target]);
      }
      mountSheet(previewSheet, snapshot, viewport.clientWidth, viewport.clientHeight);
      const layout = chapterPagination(snapshot, snapshot.clientWidth);
      if (layout) {
        snapshot.scrollLeft = -layout.stride * targetPage(fraction, layout.pages);
        enlargePreviewText(snapshot);
      }
    } catch {
      if (version === previewVersion) {
        previewKey = undefined;
        previewSheet.replaceChildren();
      }
    }
  }
  showOrigin();

  function describe(target, fraction, pages) {
    const chapter = book.chapters[target];
    const bookPage = bookPageNumber(activeLayout, target, pages ? targetPage(fraction, pages) : undefined);
    const chapterLabel = chapter.subtitle && chapter.subtitle !== chapter.name
      ? chapter.name + " · " + chapter.subtitle : chapter.name;
    const total = activeLayout?.counts.length === book.chapters.length ? activeLayout.starts.at(-1) : 0;
    const position = bookPage
      ? "עמוד " + bookPage + (total ? " מתוך " + total : " בספר")
      : activeLayout && failedLayout === activeLayout ? "מספר העמוד אינו זמין" : "מחשב מספור בספר…";
    current.textContent = bookPage ? String(bookPage) : "";
    requestAnimationFrame(placeCurrent);
    label.replaceChildren();
    el("span", bookPage ? "עמוד " + bookPage : position, label);
    label.append(" · ");
    el("span", chapter.name, label).className = "progress-chapter";
    slider.setAttribute("aria-valuetext", chapterLabel + " · " + position);
    if (previewing) {
      previewChapter.textContent = chapterLabel;
      previewPage.textContent = bookPage ? "עמוד " + bookPage + (total ? " מתוך " + total : "") : position;
      preview.hidden = false;
      showPreviewPage(target, fraction, pages);
    }
  }

  function refreshPosition() {
    pageNumber.value = String(bookPageNumber(activeLayout, index, currentPage) ?? "…");
    updateBookmarkNumbers();
    if (scrubOrigin && !origin.hidden) showOrigin();
    const { target, fraction } = destination();
    describe(target, fraction, target === index ? currentPages : activeLayout?.counts[target]);
  }

  async function preparePagination() {
    const { layout } = getBookPagination(book, viewport);
    activeLayout = layout;
    if (layout.reader?.isConnected || layout.counts.length === book.chapters.length) return;
    layout.reader = footer;
    failedLayout = undefined;
    const sample = viewport.cloneNode(false);
    sample.removeAttribute("tabindex");
    sample.inert = true;
    sample.classList.add("pagination-sample");
    try {
      const chapters = await bookChapters(book, viewport);
      if (chapters.length !== book.chapters.length) throw new Error("Chapter count changed");
      if (!footer.isConnected || activeLayout !== layout) return;
      viewport.after(sample);
      while (layout.counts.length < chapters.length && footer.isConnected && activeLayout === layout) {
        const chapterIndex = layout.counts.length;
        let pages = currentPages;
        if (chapterIndex !== index) {
          sample.replaceChildren();
          fillArticle(el("article", null, sample), chapters[chapterIndex]);
          pages = chapterPagination(sample)?.pages;
          if (!pages) break;
        }
        layout.counts.push(pages);
        layout.starts.push(layout.starts.at(-1) + pages);
        if (chapterIndex + 1 >= Math.min(index, destination().target) || layout.counts.length === chapters.length) refreshPosition();
        if (layout.counts.length % 4 === 0) await new Promise(resolve => requestAnimationFrame(resolve));
      }
    } catch {
      failedLayout = layout;
      if (footer.isConnected && activeLayout === layout) refreshPosition();
    } finally {
      sample.remove();
      if (layout.reader === footer) layout.reader = undefined;
    }
  }

  function closePreview() {
    previewing = false;
    holdPreview(false);
    preview.hidden = true;
    previewVersion++;
    previewKey = undefined;
  }

  function destination() {
    const offset = slider.valueAsNumber;
    const target = starts.findIndex(start => start > offset) - 1;
    return { target, fraction: Math.min(1, (offset - starts[target]) / span(target)) };
  }

  function update(page, pages) {
    currentPage = page;
    currentPages = pages;
    // Back at the page where the scroll began: the return mark has nothing left to do.
    if (!previewing && scrubOrigin && scrubOrigin.index === index && scrubOrigin.page === page) {
      scrubOrigin = undefined;
      showOrigin();
    }
    if (!previewing) {
      const fraction = pages > 1 ? page / (pages - 1) : index === book.chapters.length - 1 && index > 0 ? 1 : 0;
      slider.value = String(starts[index] + fraction * span(index));
    }
    preparePagination();
    refreshPosition();
  }

  slider.addEventListener("pointerenter", preparePagination);
  slider.addEventListener("focus", preparePagination);
  slider.addEventListener("input", () => {
    if (!previewing && !scrubOrigin) {
      scrubOrigin = {
        index, page: currentPage, number: bookPageNumber(activeLayout, index, currentPage),
        snapshot: viewport.cloneNode(true), offset: viewport.scrollLeft, value: slider.valueAsNumber,
        width: viewport.clientWidth, height: viewport.clientHeight,
      };
      showOrigin();
    }
    previewing = true;
    preparePagination();
    refreshPosition();
  });
  // After the finger lifts, the preview stays until it is touched (go there) or the page is touched (stay).
  let held = false;
  function holdPreview(on) {
    held = on;
    preview.classList.toggle("held", on);
    if (on) {
      preview.removeAttribute("aria-hidden");
      preview.setAttribute("role", "button");
      preview.tabIndex = 0;
      document.addEventListener("click", outsideTap, true);
    } else {
      preview.setAttribute("aria-hidden", "true");
      preview.removeAttribute("role");
      preview.removeAttribute("tabindex");
      document.removeEventListener("click", outsideTap, true);
    }
  }
  function goToPreview() {
    if (!held) return;
    const { target, fraction } = destination();
    closePreview();
    jump(target, target === index ? targetPage(fraction, currentPages) : fraction);
  }
  function outsideTap(event) {
    if (!held || !footer.isConnected) { holdPreview(false); return; }
    if (preview.contains(event.target) || slider.contains(event.target) || origin.contains(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    scrubOrigin = undefined;
    showOrigin();
    closePreview();
    update(currentPage, currentPages);
  }
  preview.addEventListener("click", event => { event.stopPropagation(); goToPreview(); });
  preview.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); goToPreview(); }
  });
  slider.addEventListener("change", () => {
    if (!previewing) return;
    holdPreview(true);
  });
  slider.addEventListener("pointercancel", () => {
    scrubOrigin = undefined;
    showOrigin();
    closePreview();
    update(currentPage, currentPages);
  });
  return update;
}

function sharePublication(toolbar, book) {
  const toggle = el("button", null, toolbar);
  toggle.type = "button";
  toggle.className = "reader-tool";
  toggle.setAttribute("aria-label", "שיתוף");
  toggle.title = "שיתוף";
  toggle.setAttribute("popovertarget", "reader-share");
  const icon = el("span", "↑", toggle);
  icon.className = "share-icon";
  icon.setAttribute("aria-hidden", "true");

  const panel = el("section", null, main);
  panel.id = "reader-share";
  panel.className = "share-box";
  panel.setAttribute("popover", "auto");
  panel.setAttribute("aria-label", "שיתוף");
  el("h2", "שיתוף", panel);

  const url = new URL("/read/" + book.id, location.origin);
  const field = el("input", null, panel);
  field.type = "url";
  field.className = "share-url";
  field.dir = "ltr";
  field.readOnly = true;
  field.value = url.href;
  field.setAttribute("aria-label", "קישור לקריאה");

  const actions = el("div", null, panel);
  actions.className = "share-actions";
  const copy = el("button", null, actions);
  copy.type = "button";
  copy.className = "share-button share-copy";
  copy.setAttribute("aria-label", "העתקת הקישור");
  copy.title = "העתקת הקישור";
  copy.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7V5a2 2 0 0 1 2-2h5l4 4v9a2 2 0 0 1-2 2h-2"/><path d="M16 3v4h4"/><path d="M5 7h6l4 4v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><path d="M11 7v4h4"/></svg>';
  const openLink = el("a", null, actions);
  openLink.href = url.href;
  openLink.target = "_blank";
  openLink.rel = "noopener";
  openLink.className = "share-button share-open";
  openLink.setAttribute("aria-label", "פתיחה בחלון חדש");
  openLink.title = "פתיחה בחלון חדש";
  openLink.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>';
  const feedback = el("p", "", panel);
  feedback.className = "share-status";
  feedback.setAttribute("role", "status");
  let feedbackTimer;
  function say(message, lasting = 2000) {
    feedback.textContent = message;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { feedback.textContent = ""; }, lasting);
  }
  function selectLink() {
    field.focus();
    field.select();
  }
  copy.onclick = async () => {
    try {
      // The enclosing site can block the asynchronous clipboard API in an iframe.
      if (window.self !== window.top) {
        selectLink();
        if (document.execCommand("copy")) {
          field.blur();
          say("הקישור הועתק.");
          return;
        }
      }
      await navigator.clipboard.writeText(field.value);
      say("הקישור הועתק.");
    } catch {
      selectLink();
      say("הקישור מסומן. יש לבחור ״העתק״ בדפדפן.", 4000);
    }
  };
  panel.addEventListener("toggle", event => {
    if (event.newState === "closed") feedback.textContent = "";
  });
}

function chapter(book, index, current, position, marks, bookmark) {
  let atEnd = position === "end";
  const seek = /^progress-(\d{1,7})$/.exec(position);
  let initialProgress = seek ? Math.min(1, Number(seek[1]) / 1000000) : undefined;
  const toolbar = el("div", null, main);
  toolbar.className = "reader-tools";
  toolbar.setAttribute("role", "group");
  toolbar.setAttribute("aria-label", "כלי קריאה");
  const closeReader = el("button", null, main);
  const closeLabel = book.kind === "essay" ? "סגירת מסה" : "סגירת ספר";
  closeReader.type = "button";
  closeReader.className = "reader-tool reader-close";
  closeReader.setAttribute("aria-label", closeLabel);
  closeReader.title = closeLabel;
  el("span", "×", closeReader).setAttribute("aria-hidden", "true");
  closeReader.onclick = () => {
    if (location.pathname !== "/") history.replaceState(history.state, "", "/" + location.hash);
    location.hash = "";
  };
  el("div", book.title, main).className = "reader-running-title";
  const frame = el("div", null, main);
  frame.className = "page-frame";
  const viewport = el("div", null, frame);
  viewport.className = "page-viewport";
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "region");
  viewport.setAttribute("aria-label", "עמוד קריאה");
  viewport.setAttribute("aria-keyshortcuts", "Enter Space");
  const article = el("article", null, viewport);
  fillArticle(article, current);
  const updateProgress = readingProgress(book, index, viewport, (target, position) => {
    if (target === index) {
      fontReadingPosition = undefined;
      showPage(position);
    } else {
      location.hash = book.id + "/" + (target + 1) + "/progress-" + Math.round(position * 1000000);
    }
  }, (target, position) => {
    if (target === index) showPage(position);
    else location.hash = book.id + "/" + (target + 1) + "/page-" + position;
  }, () => {
    updateBookmark();
    marker.updateSavedPageNumbers();
  });
  const pageInBook = (chapterIndex, localPage) =>
    bookPageNumber(getBookPagination(book, viewport).layout, chapterIndex, localPage);
  let page = /^page-\d+$/.test(position) ? Number(position.slice(5)) : 0;
  let pages = 1;
  let stride = 0;
  let fontReadingPosition;
  let savedPage;
  const marker = greenMarker(toolbar, article, viewport, book, index, current.textEdition ?? current.revision, marks, () => {
    fontReadingPosition = undefined;
    measurePages();
  }, jumpToPassage);
  chapterContents(toolbar, book, index, () => {
    fontReadingPosition = undefined;
    showPage(0);
  });
  bookSearch(toolbar, book, viewport, (target, offset, length) => {
    if (target === index) {
      jumpToSearchResult(offset, length);
    } else {
      location.hash = book.id + "/" + (target + 1) + "/find-" + offset + "-" + length;
    }
  });
  const updateBookmark = bookBookmark(toolbar, viewport, book, index, bookmark, () => page, showPage);
  const font = el("button", null, toolbar);
  font.type = "button";
  font.className = "reader-tool font-toggle";
  font.setAttribute("aria-label", "גודל הכתב");
  font.setAttribute("popovertarget", "font-options");
  const fontIcon = el("span", null, font);
  fontIcon.setAttribute("aria-hidden", "true");
  el("span", "א", fontIcon);
  el("span", "א", fontIcon);
  sharePublication(toolbar, book);
  const options = el("div", null, main);
  options.id = "font-options";
  options.setAttribute("popover", "auto");
  options.setAttribute("role", "group");
  options.setAttribute("aria-label", "גודל הכתב");
  const smaller = el("button", "א", options);
  smaller.className = "font-size-smaller";
  smaller.type = "button";
  smaller.setAttribute("aria-label", "הקטנת כתב");
  const larger = el("button", "א", options);
  larger.className = "font-size-larger";
  larger.type = "button";
  larger.setAttribute("aria-label", "הגדלת כתב");
  const ink = el("button", "E-ink", options);
  ink.type = "button";
  ink.className = "eink-toggle";
  ink.title = "דף לבן וטקסט שחור";
  ink.setAttribute("aria-pressed", String(document.documentElement.classList.contains("eink")));
  ink.onclick = () => {
    const on = document.documentElement.classList.toggle("eink");
    ink.setAttribute("aria-pressed", String(on));
    try { localStorage.setItem("reader-eink", on ? "1" : "0"); } catch {}
  };

  function showPage(number) {
    const next = Math.max(0, Math.min(pages - 1, number));
    if (next !== page) {
      marker.close();
      CSS.highlights?.delete("book-search-match");
    }
    page = next;
    viewport.scrollLeft = -page * stride;
    updateBookmark();
    updateProgress(page, pages);
    if (savedPage !== page) {
      savedPage = page;
      writeReadingValue(resumeKey(book), { index, page }).catch(() => {});
    }
  }

  function jumpToPassage(passage) {
    const target = pageAtPassage(viewport, passage, stride);
    if (target === undefined) return;
    fontReadingPosition = undefined;
    showPage(target);
  }

  function jumpToSearchResult(offset, length) {
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const end = offset + length;
    let position = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const next = position + node.length;
      if (position <= offset && offset < next) range.setStart(node, offset - position);
      if (position < end && end <= next) {
        range.setEnd(node, end - position);
        jumpToPassage(range);
        if (CSS.highlights && typeof Highlight === "function") {
          CSS.highlights.set("book-search-match", new Highlight(range));
        }
        viewport.focus({ preventScroll: true });
        return;
      }
      position = next;
    }
  }

  function measurePages() {
    const pagination = chapterPagination(viewport);
    if (!pagination) return;
    ({ stride, pages } = pagination);
    if (initialProgress !== undefined) page = Math.round(initialProgress * (pages - 1));
    showPage(atEnd ? pages - 1 : page);
    atEnd = false;
    initialProgress = undefined;
  }

  function visiblePassage() {
    const bounds = viewport.getBoundingClientRect();
    for (const paragraph of article.children) {
      for (const rect of paragraph.getClientRects()) {
        if (rect.right <= bounds.left || rect.left >= bounds.right) continue;
        const x = Math.min(rect.right, bounds.right) - 8;
        const y = Math.max(rect.top, bounds.top) + Math.min(12, rect.height / 2);
        const position = document.caretPositionFromPoint?.(x, y);
        const range = position ? document.createRange() : document.caretRangeFromPoint?.(x, y);
        if (!range) return;
        if (position) range.setStart(position.offsetNode, position.offset);
        if (article.contains(range.startContainer)) {
          range.collapse(true);
          return range;
        }
      }
    }
  }

  function updateFontOptions() {
    smaller.disabled = size <= minFontSize;
    larger.disabled = size >= maxFontSize;
  }

  function changeFont(delta) {
    settling?.complete();
    main.querySelector(".page-turn")?.remove();
    fontReadingPosition ??= { passage: page > 0 ? visiblePassage() : undefined, progress: page / pages };
    const { passage, progress } = fontReadingPosition;
    size = Math.max(minFontSize, Math.min(maxFontSize, size + delta));
    document.documentElement.style.setProperty("--size", size + "px");
    try { localStorage.setItem("readerSize", size); } catch {}
    measurePages();
    const rect = passage?.getClientRects()[0];
    const bounds = viewport.getBoundingClientRect();
    const gap = stride - bounds.width;
    const offset = rect && bounds.right - rect.right - viewport.scrollLeft;
    showPage(rect ? Math.floor((offset + gap / 2) / stride) : Math.floor(progress * pages));
    updateFontOptions();
  }

  smaller.onclick = () => changeFont(-1);
  larger.onclick = () => changeFont(1);
  options.addEventListener("toggle", event => {
    if (event.newState === "closed") fontReadingPosition = undefined;
  });
  updateFontOptions();

  function turnPage(direction, gesture, side = paperSide(direction)) {
    if (viewport.inert) return;
    fontReadingPosition = undefined;
    const target = page + direction;
    const previousPageNumber = pageInBook(index, page);
    if (target >= 0 && target < pages) {
      const sheet = reducedMotion.matches ? null : viewport.cloneNode(true);
      const offset = viewport.scrollLeft;
      main.dataset.paperSide = side;
      showPage(target);
      if (sheet) turnSheet(sheet, viewport, direction, offset, previousPageNumber);
      return;
    }
    const chapterNumber = index + direction;
    if (chapterNumber < 0) return;
    if (chapterNumber >= book.chapters.length) {
      location.replace("#");
      return;
    }
    const hash = "#" + book.id + "/" + (chapterNumber + 1) + (direction < 0 ? "/end" : "");
    viewport.inert = true;
    chapterTurn = { hash, direction, side, viewport, previousPageNumber, data: gesture?.data, progress: gesture?.progress };
    location.replace(hash);
  }

  let pointer;
  let settling;
  const gestureEvents = new AbortController();
  const listen = { signal: gestureEvents.signal };

  function toggleReaderTools(clientY) {
    const opening = !main.classList.contains("reader-tools-visible");
    main.classList.remove("reader-mode-rail", "reader-mode-top");
    if (opening) {
      const { top, height } = main.getBoundingClientRect();
      const railZone = clientY !== undefined && clientY > top + height * .75;
      main.classList.add(railZone ? "reader-mode-rail" : "reader-mode-top");
    }
    if (main.classList.toggle("reader-tools-visible", opening)) updateProgress(page, pages);
  }

  let pageTap;
  const readingControl = "a, button, input, [popover], .marker-controls";

  function trackPageTap(event) {
    if (pageTap?.id === event.pointerId &&
        Math.hypot(event.clientX - pageTap.x, event.clientY - pageTap.y) > 8) pageTap = undefined;
  }

  main.addEventListener("pointerdown", event => {
    if (!event.isPrimary) {
      pageTap = undefined;
      return;
    }
    pageTap = !settling && !viewport.inert && event.button === 0 && !marker.active() &&
      !event.target.closest(readingControl) && !main.querySelector(":popover-open")
      ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp }
      : undefined;
  }, listen);
  main.addEventListener("pointermove", trackPageTap, listen);
  main.addEventListener("pointerup", event => {
    trackPageTap(event);
    if (pageTap && event.timeStamp - pageTap.time > 500) pageTap = undefined;
  }, listen);
  main.addEventListener("pointercancel", () => { pageTap = undefined; }, listen);
  main.addEventListener("click", event => {
    const tapped = Boolean(pageTap);
    pageTap = undefined;
    if (tapped && !settling && !viewport.inert && !marker.active() &&
        !event.target.closest(readingControl)) toggleReaderTools(event.clientY);
  }, listen);
  viewport.addEventListener("keydown", event => {
    if (event.target !== viewport || event.repeat || marker.active() || main.querySelector(":popover-open") ||
        (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    toggleReaderTools();
  }, listen);

  function moveDrag(event, point = event) {
    if (pointer?.id !== (point.identifier ?? event.pointerId)) return;
    const dx = point.clientX - pointer.x;
    const dy = point.clientY - pointer.y;
    const touchCorner = pointer.touch ? pointer.corner : 0;
    if (!pointer.direction) {
      if (touchCorner) {
        const inward = dx * touchCorner;
        if (inward < -8 || (inward < 7 && dy > -9)) return;
      } else if (Math.abs(dx) < 9 || Math.abs(dx) <= Math.abs(dy) * 1.4) {
        return;
      }
      if (marker.active()) {
        pointer = undefined;
        return;
      }
      const direction = touchCorner || (dx > 0 ? 1 : -1);
      if (pointer.corner && direction !== pointer.corner) return;
      settling?.complete();
      const target = page + direction;
      const inChapter = target >= 0 && target < pages;
      const adjacent = index + direction;
      if (!inChapter && (adjacent < 0 || adjacent >= book.chapters.length)) return;
      pointer.direction = direction;
      pointer.travelWidth = main.clientWidth * .82;
      pointer.target = inChapter ? target : undefined;
      if (event.type === "pointermove") main.setPointerCapture(event.pointerId);
      if (!reducedMotion.matches) {
        pointer.previousPaperSide = main.dataset.paperSide ?? "left";
        main.dataset.paperSide = paperSide(direction);
        pointer.fold = createSheetFold(viewport.cloneNode(true), viewport, direction, viewport.scrollLeft, pageInBook(index, page));
        if (inChapter) {
          viewport.scrollLeft = -target * stride;
          pointer.fold.setTarget(viewport);
          pointer.fold.showNextNumber(pageInBook(index, target));
        } else {
          const gesture = pointer;
          gesture.data = get("/api/books/" + book.id + "/" + (adjacent + 1)).catch(() => undefined);
          gesture.data.then(data => {
            if (data) gesture.fold.preview(data, direction < 0, localPage => pageInBook(adjacent, localPage));
          });
        }
      }
    }
    if (event.type === "touchmove" && event.cancelable) event.preventDefault();
    const inward = Math.max(0, dx * pointer.direction);
    const travel = touchCorner ? Math.hypot(inward, Math.max(0, -dy)) : inward;
    pointer.travel = travel;
    pointer.progress = Math.min(.92, travel / pointer.travelWidth);
    pointer.fold?.drag(pointer.progress);
  }

  function finishDrag(event, cancelled = false, point = event) {
    if (pointer?.id !== (point.identifier ?? event.pointerId)) return;
    if (!cancelled) moveDrag(event, point);
    const gesture = pointer;
    pointer = undefined;
    if (!gesture) return;
    if (!gesture.direction) {
      const dx = point.clientX - gesture.x;
      const dy = point.clientY - gesture.y;
      const direction = dx > 0 ? 1 : -1;
      if (!cancelled && !marker.active() && event.timeStamp - gesture.time < 400 &&
          (!gesture.corner || gesture.corner === direction) &&
          Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4) turnPage(direction);
      return;
    }
    const quick = event.timeStamp - gesture.time <= 360 && gesture.travel >= 46;
    const advance = !cancelled && (gesture.progress >= .32 || quick);
    if (!gesture.fold) {
      if (advance) turnPage(gesture.direction);
      return;
    }
    if (advance && gesture.target === undefined) {
      turnPage(gesture.direction, gesture);
      return;
    }
    settling = gesture.fold.settle(gesture.progress, advance ? 1 : 0, () => {
      settling = undefined;
      if (!advance) main.dataset.paperSide = gesture.previousPaperSide;
      showPage(advance ? gesture.target : page);
    });
  }

  function startDrag(event, point, id, corner = 0) {
    if (viewport.inert || main.querySelector(":popover-open") ||
        event.target.closest("button:not(.bookmark-corner), input, [popover], .marker-controls")) return;
    pointer = { id, x: point.clientX, y: point.clientY, time: event.timeStamp, corner, touch: event.type === "touchstart" };
  }

  function touchFoldCorner(touch) {
    const { left, right, bottom } = main.getBoundingClientRect();
    const { clientX: x, clientY: y } = touch;
    // Include the paper border and the small gutter immediately around it.
    if (y < bottom - 58 || y > bottom + 24) return 0;
    if (x >= left - 24 && x <= left + 48) return 1;
    if (x <= right + 24 && x >= right - 48) return -1;
    return 0;
  }

  main.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch" || !event.isPrimary || event.button !== 0) return;
    if (event.pointerType === "mouse" && event.target.closest("p, h2, h3")) return;
    const paper = main.getBoundingClientRect();
    let corner = 0;
    if (event.clientY > paper.bottom - 58) {
      if (event.clientX < paper.left + 54) corner = 1;
      else if (event.clientX > paper.right - 54) corner = -1;
    }
    startDrag(event, event, event.pointerId, corner);
  }, listen);
  main.addEventListener("pointermove", event => {
    if (event.pointerType !== "touch") moveDrag(event);
  }, listen);
  main.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch") finishDrag(event);
  }, listen);
  for (const name of ["pointercancel", "lostpointercapture"]) {
    main.addEventListener(name, event => {
      if (event.pointerType !== "touch") finishDrag(event, true);
    }, listen);
  }

  function activeTouch(touches) {
    return Array.from(touches).find(touch => touch.identifier === pointer?.id);
  }

  let pinch;
  function touchSpan(touches) {
    return Math.hypot(touches[0].clientX - touches[1].clientX,
      touches[0].clientY - touches[1].clientY);
  }

  document.addEventListener("touchstart", event => {
    if (pinch) {
      pinch.ended = true;
      return;
    }
    if (event.touches.length === 1) {
      const touch = event.changedTouches[0];
      const corner = touchFoldCorner(touch);
      if (corner || main.contains(event.target)) startDrag(event, touch, touch.identifier, corner);
      return;
    }
    const touch = activeTouch(event.touches);
    if (touch) finishDrag(event, true, touch);
    if (event.touches.length !== 2 || viewport.inert || marker.active() ||
        main.querySelector(":popover-open") ||
        !Array.from(event.touches).every(point => viewport.contains(point.target))) return;
    const distance = touchSpan(event.touches);
    if (distance < 12) return;
    settling?.complete();
    fontReadingPosition = undefined;
    pinch = { distance, size };
  }, listen);
  document.addEventListener("touchmove", event => {
    if (pinch) {
      if (event.cancelable) event.preventDefault();
      if (!pinch.ended && event.touches.length === 2) {
        const nextSize = Math.max(minFontSize, Math.min(maxFontSize,
          Math.round(pinch.size * touchSpan(event.touches) / pinch.distance)));
        if (size !== nextSize) changeFont(nextSize - size);
      }
      return;
    }
    const touch = activeTouch(event.changedTouches);
    if (touch) moveDrag(event, touch);
  }, { ...listen, passive: false });
  for (const name of ["touchend", "touchcancel"]) {
    document.addEventListener(name, event => {
      const touch = activeTouch(event.changedTouches);
      if (pinch) {
        pinch.ended = true;
        if (event.touches.length === 0) {
          pinch = undefined;
          fontReadingPosition = undefined;
        }
        return;
      }
      if (touch) finishDrag(event, name === "touchcancel", touch);
    }, listen);
  }
  function handleArrow(event) {
    if (marker.active()) {
      if (event.key === "Escape") marker.close();
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        main.querySelector(":popover-open") || (event.target instanceof HTMLElement && event.target.isContentEditable) ||
        event.target.closest?.("input, select, textarea")) return;
    event.preventDefault();
    if (!event.repeat && !pointer?.direction && !settling) {
      const left = event.key === "ArrowLeft";
      turnPage(left ? 1 : -1, undefined, left ? "left" : "right");
    }
  }
  document.addEventListener("keydown", handleArrow);
  const observer = new ResizeObserver(measurePages);
  observer.observe(viewport);
  measurePages();
  if (/^mark-\d+$/.test(position)) marker.jump(Number(position.slice(5)));
  const searchResult = /^find-(\d+)-(\d+)$/.exec(position);
  if (searchResult && Number(searchResult[2]) > 0) {
    jumpToSearchResult(Number(searchResult[1]), Number(searchResult[2]));
  }
  disposeReader = () => {
    CSS.highlights?.delete("book-search-match");
    settling?.dispose();
    gestureEvents.abort();
    marker.dispose();
    document.removeEventListener("keydown", handleArrow);
    observer.disconnect();
  };
  return viewport;
}

function turnSheet(previous, current, direction, previousOffset, previousPageNumber, progress = 0) {
  const fold = createSheetFold(previous, current, direction, previousOffset, previousPageNumber);
  fold.setTarget(current);
  fold.showNextNumber(main.querySelector(".reading-progress .page-number").value);
  fold.settle(progress, 1);
}

function createSheetFold(previous, current, direction, previousOffset, previousPageNumber) {
  const frame = current.parentElement;
  main.querySelector(".page-turn")?.remove();
  const effect = el("div", null, main);
  effect.className = "page-turn";
  effect.setAttribute("aria-hidden", "true");
  effect.inert = true;
  const nextNumber = el("span", "", effect);
  nextNumber.className = "page-number turn-page-number turn-next-number";
  const front = el("div", null, effect);
  front.className = "turn-front";
  const runningTitle = main.querySelector(":scope > .reader-running-title");
  front.append(previous, runningTitle.cloneNode(true));
  el("span", String(previousPageNumber ?? "…"), front).className = "page-number turn-page-number";
  const paperBounds = effect.getBoundingClientRect();
  const textBounds = frame.getBoundingClientRect();
  Object.assign(previous.style, {
    position: "absolute",
    left: textBounds.left - paperBounds.left + "px",
    top: textBounds.top - paperBounds.top + "px",
    width: textBounds.width + "px",
    height: textBounds.height + "px",
  });
  previous.scrollLeft = previousOffset;
  const shadow = el("div", null, effect);
  shadow.className = "turn-shadow";
  const back = el("div", null, effect);
  back.className = "turn-back";
  const backPrint = el("div", null, back);
  backPrint.className = "turn-back-print";
  function setTarget(target) {
    const snapshot = target.cloneNode(true);
    snapshot.classList.remove("turn-preview");
    Object.assign(snapshot.style, {
      position: "absolute",
      left: previous.style.left,
      top: previous.style.top,
      width: previous.style.width,
      height: previous.style.height,
    });
    backPrint.replaceChildren(snapshot);
    snapshot.scrollLeft = target.scrollLeft;
  }
  const { width, height } = paperBounds;
  const fromRight = direction < 0;
  const paper = [[0, 0], [width, 0], [width, height], [0, height]];
  const point = ([x, y]) => (fromRight ? width - x : x).toFixed(2) + "px " + (height - y).toFixed(2) + "px";
  const clip = (element, points) => {
    element.style.clipPath = points.length > 2 ? "polygon(" + points.map(point).join(",") + ")" : "inset(100%)";
  };
  function draw(progress) {
    const pullX = Math.max(.01, 2.08 * width * progress);
    const pullY = Math.min(width * .66, height * .42) * Math.sin(Math.PI * progress);
    const length = Math.hypot(pullX, pullY);
    const nx = pullX / length;
    const ny = pullY / length;
    // The crease bisects the original and lifted positions of the lower corner.
    const crease = length / 2;
    const signedDistance = ([x, y]) => x * nx + y * ny - crease;
    const flat = [];
    const folded = [];
    for (let i = 0; i < paper.length; i++) {
      const corner = paper[i];
      const adjacent = paper[(i + 1) % paper.length];
      const d = signedDistance(corner);
      const dn = signedDistance(adjacent);
      (d >= 0 ? flat : folded).push(corner);
      if ((d >= 0) !== (dn >= 0)) {
        const fraction = d / (d - dn);
        const intersection = corner.map((value, axis) => value + (adjacent[axis] - value) * fraction);
        flat.push(intersection);
        folded.push(intersection);
      }
    }
    clip(front, flat);
    clip(shadow, folded);
    clip(back, folded.map(([x, y]) => {
      const distance = signedDistance([x, y]);
      return [x - 2 * distance * nx, y - 2 * distance * ny];
    }));

    const angle = Math.atan2(fromRight ? -nx : nx, ny) * 180 / Math.PI;
    const fade = Math.sin(Math.PI * progress);
    // Rotate the print with the crease while keeping the lettering unmirrored.
    const side = fromRight ? -1 : 1;
    const printAngle = Math.atan2(-2 * side * nx * ny, 2 * nx * nx - 1);
    const printOffset = side * (pullX - width);
    backPrint.style.transformOrigin = fromRight ? "left bottom" : "right bottom";
    backPrint.style.transform = `translate(${printOffset}px, ${-pullY}px) rotate(${printAngle}rad) scaleX(${1 - .14 * fade})`;
    back.style.setProperty("--fold-shading", `linear-gradient(${angle}deg, #ae9874 ${crease}px, #e5d7ba ${crease + 8}px, #fff9e8 ${crease + 30}px, #ede1c8 ${crease + 115}px)`);
    shadow.style.backgroundImage = `linear-gradient(${angle}deg, transparent ${crease - 56}px, #4c39236e ${crease}px)`;
    shadow.style.opacity = Math.min(1, fade * 3);
  }

  let frameRequest;
  let dragProgress;
  function drag(progress) {
    dragProgress = progress;
    frameRequest ??= requestAnimationFrame(() => {
      frameRequest = undefined;
      draw(dragProgress);
    });
  }

  function settle(from, to, finish) {
    cancelAnimationFrame(frameRequest);
    const started = performance.now();
    const duration = to === 0 ? 230 : Math.max(160, 580 * (1 - from));
    let pending = true;
    function dispose() {
      pending = false;
      cancelAnimationFrame(frameRequest);
      effect.remove();
    }
    function complete() {
      if (!pending) return;
      dispose();
      finish?.();
    }
    function step(now) {
      const t = Math.min(1, (now - started) / duration);
      if (!effect.isConnected || t === 1) {
        complete();
        return;
      }
      const ease = from ? 1 - (1 - t) ** 3 : t * t * (3 - 2 * t);
      draw(from + (to - from) * ease);
      frameRequest = requestAnimationFrame(step);
    }
    draw(from);
    frameRequest = requestAnimationFrame(step);
    return { complete, dispose };
  }

  function preview(data, atEnd, getPageNumber) {
    if (!effect.isConnected) return;
    const under = previous.cloneNode(false);
    under.classList.add("turn-preview");
    effect.prepend(under, runningTitle.cloneNode(true));
    fillArticle(el("article", null, under), data);
    if (atEnd) under.scrollLeft = -(under.scrollWidth - under.clientWidth);
    setTarget(under);
    const lastPage = chapterPagination(under)?.pages;
    showNextNumber(getPageNumber(atEnd && lastPage ? lastPage - 1 : 0));
  }

  function showNextNumber(number) {
    nextNumber.textContent = number ?? "…";
  }

  draw(0);
  return { drag, settle, preview, setTarget, showNextNumber };
}

let catalog;
let openBookId;
async function render(turn) {
  const version = ++renderVersion;
  disposeReader();
  disposeReader = () => {};
  const [id, number, explicitPosition] = location.hash.slice(1).split("/");
  const keepPage = id && id === openBookId && main.querySelector(":scope > .page-frame");
  main.classList.toggle("reading", Boolean(id));
  if (!turn && !keepPage) {
    main.replaceChildren();
    el("p", "טוען…", main).className = "intro";
  }
  try {
    const books = catalog ??= await get("/api/books");
    if (version !== renderVersion) return;
    const book = books.find(item => item.id === id);
    const returningBook = !id && books.find(item => item.id === openBookId);
    if (book?.id !== openBookId) {
      openBookId = book?.id;
      scrubOrigin = undefined;
      delete main.dataset.paperSide;
      main.classList.remove("reader-tools-visible", "reader-mode-rail", "reader-mode-top");
    }
    if (!book) {
      main.classList.remove("reading");
      main.replaceChildren();
      shelf(books);
      if (returningBook) {
        const target = main.querySelector(`[data-book="${CSS.escape(returningBook.id)}"]`);
        if (target) {
          target.scrollIntoView({ block: "nearest", behavior: "instant" });
          if (!reducedMotion.matches && Element.prototype.animate) {
            await animateShelfBook(target, returningBook, true);
          }
          if (target.isConnected) target.focus({ preventScroll: true });
        }
      }
      return;
    }
    const resume = number === "read" ? await readReadingValue(resumeKey(book)) : undefined;
    if (version !== renderVersion) return;
    const lastPlace = validPlace(resume, book) ? resume : undefined;
    const chapterIndex = lastPlace?.index ?? (parseInt(number, 10) || 1) - 1;
    const index = Math.max(0, Math.min(book.chapters.length - 1, chapterIndex));
    const position = lastPlace ? "page-" + lastPlace.page : explicitPosition;
    const [current, bookmark] = await Promise.all([
      turn?.data ? turn.data.then(data => data ?? get("/api/books/" + id + "/" + (index + 1)))
        : get("/api/books/" + id + "/" + (index + 1)),
      readReadingValue("readerBookmark:" + id),
      Promise.allSettled([document.fonts.load("400 22px Alef"), document.fonts.load("700 22px Alef")]),
    ]);
    if (version !== renderVersion) return;
    const textLength = [current.part, current.name, current.subtitle, ...current.paragraphs].join("").length;
    const marks = await savedMarks(markerKey(book, index, current.textEdition ?? current.revision), textLength);
    if (version !== renderVersion) return;
    const previousOffset = turn?.viewport.scrollLeft;
    main.replaceChildren();
    if (turn) main.dataset.paperSide = turn.side;
    const viewport = chapter(book, index, current, position, marks, bookmark);
    if (turn && !reducedMotion.matches) {
      turnSheet(turn.viewport, viewport, turn.direction, previousOffset, turn.previousPageNumber, turn.progress);
    }
  } catch {
    if (version !== renderVersion) return;
    catalog = undefined;
    main.replaceChildren();
    el("p", "טעינת הספרייה נכשלה.", main);
    el("button", "ניסיון חוזר", main).onclick = () => render();
  }
}

window.addEventListener("hashchange", () => {
  const turn = chapterTurn?.hash === location.hash ? chapterTurn : undefined;
  chapterTurn = undefined;
  window.scrollTo(0, 0);
  render(turn);
});
const sharedPath = location.pathname.match(/^\/read\/([a-z0-9]{1,36})\/?$/);
const sharedBook = sharedPath?.[1] ?? new URLSearchParams(location.search).get("read");
if (!location.hash && sharedBook && /^[a-z0-9]{1,36}$/.test(sharedBook)) {
  history.replaceState(history.state, "", location.pathname + "#" + sharedBook + "/1");
}
render();