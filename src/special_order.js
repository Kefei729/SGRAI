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
  const ingredientButtons = [...panel.querySelectorAll('.special-order__ingredient')]
  const submitButton = panel.querySelector('.special-order__submit')
  let enabled = true
  let orderPending = false

  // Update control states / Atualiza o estado dos controles
  function updateDisabledState() {
    ingredientButtons.forEach((button) => {
      button.disabled = !enabled || orderPending
    })
    // Disable submit button if pending, disabled, or no ingredients selected
    // Desabilita o botão de envio se estiver pendente, desativado ou sem ingredientes selecionados
    submitButton.disabled = !enabled || orderPending || selectedIngredients.size === 0
  }

  // Set order pending visual and state / Define o estado pendente visual do pedido
  function setOrderPending() {
    orderPending = true
    submitButton.classList.add('is-active')
    submitButton.setAttribute('aria-pressed', 'true')
    status.textContent = 'Special order added to queue'
    updateDisabledState()
  }

  // Handle ingredient toggle / Gerencia a seleção de ingredientes
  ingredientButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (!enabled || orderPending) return
      const { ingredient } = button.dataset
      const selected = button.getAttribute('aria-pressed') !== 'true'
      button.setAttribute('aria-pressed', String(selected))
      button.classList.toggle('is-selected', selected)

      if (selected) selectedIngredients.add(ingredient)
      else selectedIngredients.delete(ingredient)

      status.textContent = selectedIngredients.size
        ? `${selectedIngredients.size} ingredient${selectedIngredients.size === 1 ? '' : 's'} selected`
        : 'Choose your ingredients'

      updateDisabledState()
    })
  })

  // Submit order event listener / Ouvinte de envio do pedido
  submitButton.addEventListener('click', () => {
    if (!enabled || orderPending) return
    if (selectedIngredients.size === 0) {
      status.textContent = 'Select at least one ingredient'
      return
    }

    setOrderPending()
    window.dispatchEvent(new CustomEvent(SPECIAL_ORDER_REQUEST_EVENT, {
      detail: { 
        ingredients: [...selectedIngredients] 
      },
    }))
  })

  // Initial state check / Checagem inicial de estado
  updateDisabledState()

  return {
    element: panel,
    setEnabled(value) {
      enabled = value
      updateDisabledState()
      if (!orderPending) {
        status.textContent = enabled ? 'Choose your ingredients' : 'Preparing the kitchen'
      }
    },
    markPreparing() {
      if (orderPending) {
        status.textContent = 'Your special pizza is being prepared'
      }
    },
    reject(message) {
      orderPending = false
      submitButton.classList.remove('is-active')
      submitButton.setAttribute('aria-pressed', 'false')
      updateDisabledState()
      status.textContent = message
    },
    reset() {
      orderPending = false
      selectedIngredients.clear()
      ingredientButtons.forEach((button) => {
        button.disabled = !enabled
        button.setAttribute('aria-pressed', 'false')
        button.classList.remove('is-selected')
      })
      submitButton.classList.remove('is-active')
      submitButton.setAttribute('aria-pressed', 'false')
      updateDisabledState()
      status.textContent = enabled ? 'Choose your ingredients' : 'Preparing the kitchen'
    },
  }
}