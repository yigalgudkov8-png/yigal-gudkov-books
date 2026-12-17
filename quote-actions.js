// Copy or share a highlighted quotation, with a link back to the library.
function quoteWithSource(text) {
  const title = document.querySelector(".reader-running-title")?.textContent || "";
  return "״" + text + "״" + (title ? "\n— " + title + ", יגאל גודקוב" : "");
}

async function copyMarkedQuote(text, feedback) {
  if (!text) return;
  const value = quoteWithSource(text);
  try {
    await navigator.clipboard.writeText(value);
    feedback("הציטוט הועתק");
  } catch {
    const field = document.createElement("textarea");
    field.value = value;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    feedback(copied ? "הציטוט הועתק" : "ההעתקה נחסמה בדפדפן");
  }
}

async function shareMarkedQuote(text, feedback) {
  if (!text) return;
  const data = { text: quoteWithSource(text), url: location.href };
  if (navigator.share) {
    try {
      await navigator.share(data);
    } catch (error) {
      if (error.name !== "AbortError") copyMarkedQuote(text, feedback);
    }
  } else {
    copyMarkedQuote(text, feedback);
  }
}
