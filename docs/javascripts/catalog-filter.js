(function () {
  function initCatalogFilter() {
    var input = document.getElementById("xxCatalogFilter");
    if (!input) return;

    var status = document.getElementById("xxFilterStatus");
    var empty = document.getElementById("xxEmptyState");
    var sections = Array.prototype.slice.call(document.querySelectorAll(".xx-section"));

    function applyFilter() {
      var q = (input.value || "").trim().toLowerCase();
      var totalShown = 0;

      sections.forEach(function (sec) {
        var subcats = Array.prototype.slice.call(sec.querySelectorAll(".xx-subcat"));
        var secShown = 0;

        subcats.forEach(function (sub) {
          var books = Array.prototype.slice.call(sub.querySelectorAll(".xx-book"));
          var subShown = 0;

          books.forEach(function (book) {
            var label = (book.textContent || "").toLowerCase();
            var match = !q || label.indexOf(q) !== -1;
            book.classList.toggle("is-hidden", !match);
            if (match) subShown++;
          });

          sub.classList.toggle("is-hidden", subShown === 0);
          secShown += subShown;
        });

        sec.classList.toggle("is-hidden", secShown === 0);
        totalShown += secShown;
      });

      if (status) {
        if (q) {
          status.textContent = "筛选「" + input.value.trim() + "」：共匹配 " + totalShown + " 部典籍";
          status.classList.add("is-visible");
        } else {
          status.textContent = "";
          status.classList.remove("is-visible");
        }
      }

      if (empty) {
        empty.classList.toggle("is-visible", q.length > 0 && totalShown === 0);
      }
    }

    input.addEventListener("input", applyFilter);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        input.value = "";
        applyFilter();
        input.blur();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCatalogFilter);
  } else {
    initCatalogFilter();
  }
})();
