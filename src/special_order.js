export const SPECIAL_ORDER_REQUEST_EVENT = 'laprizza:special-order-request'

const INGREDIENTS = [
  { id: 'sauce', label: 'Tomato sauce' },
  { id: 'cheese', label: 'Mozzarella' },
  { id: 'pepperoni', label: 'Pepperoni' },
  { id: 'mushroom', label: 'Mushrooms' },
  { id: 'olive', label: 'Olives' },
  { id: 'basil', label: 'Basil' },
]

export function mountSpecialOrderPanel(sceneShell) {
  const panel = document.createElement('aside')
  panel.className = 'special-order'
  panel.setAttribute('aria-labelledby', 'special-order-title')
  panel.innerHTML = `
    <p class="special-order__eyebrow">CUSTOM PIZZA</p>
    <h2 class="special-order__title" id="special-order-title">Build your pizza</h2>
    <div class="special-order__ingredients" role="group" aria-label="Pizza ingredients">
      ${INGREDIENTS.map(({ id, label }) => `
        <button class="special-order__ingredient" type="button" data-ingredient="${id}" aria-pressed="false">
          <span class="special-order__ingredient-dot" aria-hidden="true"></span>
          ${label}
        </button>
      `).join('')}
    </div>
    <button class="special-order__submit" type="button">
      Special Order!
      <span aria-hidden="true">→</span>
    </button>
    <p class="special-order__status" role="status" aria-live="polite">Choose your ingredients</p>
  `
  sceneShell.append(panel)

  const selectedIngredients = new Set()
  const status = panel.querySelector('.special-order__status')

  panel.querySelectorAll('.special-order__ingredient').forEach((button) => {
    button.addEventListener('click', () => {
      const { ingredient } = button.dataset
      const selected = button.getAttribute('aria-pressed') !== 'true'
      button.setAttribute('aria-pressed', String(selected))
      button.classList.toggle('is-selected', selected)

      if (selected) selectedIngredients.add(ingredient)
      else selectedIngredients.delete(ingredient)

      status.textContent = selectedIngredients.size
        ? `${selectedIngredients.size} ingredient${selectedIngredients.size === 1 ? '' : 's'} selected`
        : 'Choose your ingredients'
    })
  })

  panel.querySelector('.special-order__submit').addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent(SPECIAL_ORDER_REQUEST_EVENT, {
      detail: { ingredients: [...selectedIngredients] },
    }))
  })

  return panel
}
