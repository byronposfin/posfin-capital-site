export const PORTFOLIO_CHOICES = [
  ["0", "0 - This is my first"],
  ["1", "1"],
  ["2", "2"],
  ["3", "3"],
  ["4", "4"],
  ["5", "5+"],
];

export function portfolioSelection(raw) {
  const value = raw == null ? "" : String(raw);
  const known = PORTFOLIO_CHOICES.some(([stored]) => stored === value);
  if (value && !known) return { value: "", preserve: value };
  return { value, preserve: "" };
}

export function createPropertyEditor(host) {
  const buttons = PORTFOLIO_CHOICES.map(([value, label]) => `<label class="choice-btn"><input type="radio" name="total_properties_owned__pick" value="${value}"><span>${label}</span></label>`).join("");
  host.innerHTML = `<h3>Your property portfolio</h3><p class="l" id="lbl_total_properties_owned">How many properties do you own in total?</p><input type="hidden" id="total_properties_owned"><div class="choice-row compact" role="radiogroup" aria-labelledby="lbl_total_properties_owned">${buttons}</div><div class="err" id="e_total_properties_owned"></div><p>This is a portfolio count, not a request to offer every property as security.</p>`;
  const hidden = host.querySelector("#total_properties_owned");
  const radios = () => [...host.querySelectorAll('input[name="total_properties_owned__pick"]')];
  const paint = () => radios().forEach((radio) => { radio.checked = radio.value === hidden.value; });
  radios().forEach((radio) => radio.addEventListener("change", () => {
    delete hidden.dataset.preserve;
    hidden.value = radio.value;
  }));
  return {
    collect: () => ({ total_properties_owned: hidden.dataset.preserve || hidden.value }),
    fill: (answers) => {
      const next = portfolioSelection(answers && answers.total_properties_owned);
      if (next.preserve) hidden.dataset.preserve = next.preserve;
      else delete hidden.dataset.preserve;
      hidden.value = next.value;
      paint();
    },
  };
}
