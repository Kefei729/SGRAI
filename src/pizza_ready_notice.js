import { INGREDIENT_LABELS } from './special_order.js'

export function mountPizzaReadyNotice(sceneShell) {
  const notice = document.createElement('div')
  notice.className = 'pizza-ready-notice'
  notice.setAttribute('role', 'status')
  notice.setAttribute('aria-live', 'polite')
  notice.setAttribute('aria-atomic', 'true')
  notice.hidden = true
  notice.innerHTML = `
    <img class="pizza-ready-notice__image" src="./public/pizza-ready.svg" alt="">
    <div>
      <p class="pizza-ready-notice__eyebrow">ORDER COMPLETE</p>
      <p class="pizza-ready-notice__message"></p>
    </div>
  `
  sceneShell.append(notice)

  const message = notice.querySelector('.pizza-ready-notice__message')
  let hideTimer = null

  return {
    show(order) {
      const toppings = order.ingredients.length
        ? order.ingredients.map((ingredient) => INGREDIENT_LABELS[ingredient] ?? ingredient).join(', ')
        : 'no toppings'
      const type = order.special ? 'The Special order' : `The pizza order #${order.id}`
      message.textContent = `${type} (${order.size}: ${toppings}) is ready!`
      notice.hidden = false
      notice.classList.add('is-visible')

      if (hideTimer !== null) window.clearTimeout(hideTimer)
      hideTimer = window.setTimeout(() => {
        notice.classList.remove('is-visible')
        notice.hidden = true
        hideTimer = null
      }, 3000)
    },
  }
}
