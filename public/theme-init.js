try {
  document.documentElement.dataset.theme = localStorage.getItem("fileporter.theme") || "graphite";
} catch (error) {
  console.warn("Could not load the saved theme.", error);
}
