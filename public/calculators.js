// Recalculates the /ar/tools calculators in the browser. Same formulas and wording as
// netlify/functions/_tools.cjs (the server renders the first result).
(function () {
  var form = document.querySelector("form[data-calc]");
  if (!form) return;
  var fmt = function (v) { return new Intl.NumberFormat("en-US").format(Math.round(v)); };
  var tools = {
    "installment-calculator": function (v) {
      var down = v.price * (v.downPct / 100);
      var rest = v.price - down;
      var count = Math.max(1, Math.round(v.years * v.perYear));
      var each = rest / count;
      var kind = v.perYear === 12 ? "أقساط شهرية" : v.perYear === 4 ? "أقساط ربع سنوية" : v.perYear + " أقساط في السنة";
      return { rows: [fmt(down) + " جنيه", fmt(rest) + " جنيه", fmt(count), fmt(each) + " جنيه"],
        answer: "شقة بـ " + fmt(v.price) + " جنيه بمقدم " + v.downPct + "% وتقسيط " + v.years + " سنين على " + kind + ": المقدم " + fmt(down) + " جنيه، والقسط " + fmt(each) + " جنيه." };
    },
    "purchase-costs-calculator": function (v) {
      var maintenance = v.price * (v.maintenancePct / 100);
      var extra = maintenance + v.registration + v.other;
      var total = v.price + extra;
      var share = v.price ? (extra / v.price) * 100 : 0;
      return { rows: [fmt(maintenance) + " جنيه", fmt(extra) + " جنيه", fmt(total) + " جنيه", share.toFixed(1) + "%"],
        answer: "شقة بـ " + fmt(v.price) + " جنيه بوديعة صيانة " + v.maintenancePct + "%: الوديعة " + fmt(maintenance) + " جنيه، والإجمالي " + fmt(total) + " جنيه قبل التسجيل وأي مصاريف تانية." };
    },
    "rental-yield-calculator": function (v) {
      var gross = v.rent * v.months;
      var net = gross * (1 - v.costsPct / 100);
      var grossPct = v.price ? (gross / v.price) * 100 : 0;
      var netPct = v.price ? (net / v.price) * 100 : 0;
      var payback = net ? v.price / net : 0;
      return { rows: [fmt(gross) + " جنيه", grossPct.toFixed(1) + "%", netPct.toFixed(1) + "%", payback ? payback.toFixed(1) : "—"],
        answer: "شقة بـ " + fmt(v.price) + " جنيه بإيجار " + fmt(v.rent) + " جنيه في الشهر لمدة " + v.months + " شهر في السنة: العائد " + netPct.toFixed(1) + "% في السنة، وبتسترد تمنها في حوالي " + payback.toFixed(1) + " سنة." };
    },
  };
  var compute = tools[form.getAttribute("data-calc")];
  if (!compute) return;
  var update = function () {
    var values = {};
    Array.prototype.forEach.call(form.querySelectorAll("input[name]"), function (input) {
      var n = parseFloat(String(input.value).replace(/,/g, ""));
      values[input.name] = isFinite(n) && n >= 0 ? n : 0;
    });
    var result = compute(values);
    var answer = document.querySelector("[data-calc-answer]");
    if (answer) answer.textContent = result.answer;
    result.rows.forEach(function (text, i) {
      var cell = document.querySelector('[data-calc-row="' + i + '"]');
      if (cell) cell.textContent = text;
    });
  };
  form.addEventListener("input", update);
})();
