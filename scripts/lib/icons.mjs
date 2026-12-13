// Inline references to the shared icon sprite (/assets/icons/sprite.svg).
// The same markup is written by the browser scripts, so generated and
// client-rendered pages show identical icons.
//
//   icon("arrow-right")            -> <svg class="icon icon-arrow" ...>
//   icon("whatsapp", "icon-wa")    -> extra classes after the name
//
// Icons are decorative (aria-hidden): the link or button text names the action.
const CLASS_FOR = {
  "arrow-right": "icon-arrow",
  "arrow-left": "icon-arrow-left",
  "arrow-up-right": "icon-arrow-up-right",
  whatsapp: "icon-wa"
};

export function icon(name, extraClass = "") {
  const classes = ["icon", CLASS_FOR[name], extraClass].filter(Boolean).join(" ");
  return `<svg class="${classes}" aria-hidden="true" focusable="false"><use href="/assets/icons/sprite.svg#i-${name}"></use></svg>`;
}
