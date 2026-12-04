// Controlador da linha de montagem (US8/US10/US12): fila FIFO de pedidos e orquestração das animações.
// ESTE FICHEIRO É UM ESQUELETO: a interface pública já é a final, mas cada passo da animação é um temporizador de teste.
// Quem faz as animações substitui apenas os métodos marcados com TODO; quem faz a GUI usa só a interface pública.

// Assembly line controller (US8/US10/US12): FIFO order queue and animation orchestration.
// THIS FILE IS A SKELETON: the public interface is already final, but each animation step is a test timer.
// Whoever builds the animations replaces only the methods marked TODO; whoever builds the GUI only uses the public interface.
import { INGREDIENTS } from './assembly_line.js'

// Tamanhos possíveis de pizza (ajustar aos que o projeto realmente tem).

// Possible pizza sizes (adjust to the ones the project actually has).
export const SIZES = ['small', 'medium', 'large']

// Pedido. `id` é um número para pedidos normais e null para o pedido especial (o PDF só exige ID nos normais).

// Order. `id` is a number for regular orders and null for the special order (the brief only requires an ID for regular ones).
let nextId = 1
export class Order {
  constructor({ size = 'medium', ingredients = [], special = false } = {}) {
    this.id = special ? null : nextId++
    this.size = size
    this.ingredients = [...ingredients]
    this.special = special
  }

  // Pedido aleatório (tecla "p"): tamanho e ingredientes escolhidos ao acaso.

  // Random order (the "p" key): size and ingredients picked at random.
  static random() {
    const names = Object.keys(INGREDIENTS)
    const ingredients = names.filter(() => Math.random() < 0.5)
    if (ingredients.length === 0) ingredients.push(names[Math.floor(Math.random() * names.length)])
    return new Order({ size: SIZES[Math.floor(Math.random() * SIZES.length)], ingredients })
  }
}

// Eventos emitidos (a GUI e as notificações subscrevem-nos com controller.on(nome, função)):
//   'enqueued' (order)  pedido entrou na fila
//   'started'  (order)  a pizza entrou na linha (a massa começou a cair): aqui destaca-se o pedido especial (US10)
//   'done'     (order)  a pizza saiu do forno: aqui mostra-se o aviso (US12) e repõe-se a GUI do pedido especial (US10)
//   'idle'     ()       a fila ficou vazia e a animação parou

// Events emitted (the GUI and the notifications subscribe with controller.on(name, fn)):
//   'enqueued' (order)  an order entered the queue
//   'started'  (order)  the pizza entered the line (the crust started to fall): highlight the special order here (US10)
//   'done'     (order)  the pizza left the oven: show the notice (US12) and reset the special-order GUI (US10) here
//   'idle'     ()       the queue became empty and the animation stopped
export default class LineController {
  constructor(line, oven = null) {
    this.line = line
    this.oven = oven
    this.queue = []
    this.running = false
    this.current = null
    this.listeners = {}
    this.line.setDemoVisible(false)
  }

  // ---- Interface pública / Public interface ----

  on(event, listener) {
    (this.listeners[event] ??= []).push(listener)
    return this
  }

  // Põe um pedido no fim da fila (FIFO). Se a linha estiver parada, arranca.

  // Puts an order at the end of the queue (FIFO). If the line is idle, it starts.
  enqueue(order) {
    this.queue.push(order)
    this.#emit('enqueued', order)
    if (!this.running) this.#run()
    return order
  }

  get pending() { return this.queue.length }

  get hasSpecialOrder() {
    return this.current?.special === true || this.queue.some((order) => order.special)
  }

  // ---- Interno / Internal ----

  #emit(event, ...args) {
    (this.listeners[event] ?? []).forEach((listener) => listener(...args))
  }

  async #run() {
    this.running = true
    while (this.queue.length > 0) {
      this.current = this.queue.shift()
      await this.#process(this.current)
    }
    this.current = null
    this.running = false
    this.#emit('idle')
  }

  async #process(order) {
    this.#emit('started', order)
    await this.#dropCrust(order)
    await this.#moveAlongBelt(order)
    await this.#bake(order)
    this.#emit('done', order)
  }

  // TODO (animações): cada passo devolve uma Promise que só resolve quando a animação acaba.
  // TODO (animations): each step returns a Promise that only resolves when the animation ends.
  #dropCrust(order) { return this.#placeholder(800) }
  #moveAlongBelt(order) { return this.#placeholder(3000) }
  #bake(order) { return this.#placeholder(5000) }

  #placeholder(ms) { return new Promise((resolve) => setTimeout(resolve, ms)) }
}