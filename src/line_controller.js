// Controlador da linha de montagem: fila FIFO e animações dos pedidos.
// Assembly-line controller: FIFO order queue and order animations.
import * as THREE from 'three'
import { INGREDIENTS } from './assembly_line.js'
import { OvenEffects, prepareBaking } from './oven_effect.js'

// Tamanhos possíveis de pizza (ajustar aos que o projeto realmente tem).
// Possible pizza sizes (adjust to the ones the project actually has).
export const SIZES = ['small', 'medium', 'large']

const SIZE_SCALES = { small: 0.78, medium: 1, large: 1.2 }
const CONVEYOR_SPEED = 1.15

function linear(progress) {
  return progress
}

function easeInOut(progress) {
  return progress < 0.5
    ? 4 * progress ** 3
    : 1 - ((-2 * progress + 2) ** 3) / 2
}

function easeOut(progress) {
  return 1 - (1 - progress) ** 3
}

function animate(duration, update, easing = linear) {
  return new Promise((resolve, reject) => {
    const started = performance.now()
    const frame = (now) => {
      const progress = Math.min((now - started) / duration, 1)
      try {
        update(easing(progress))
      } catch (error) {
        reject(error)
        return
      }
      if (progress === 1) resolve()
      else requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
}

function animatePosition(object, target, duration, onTravel = null, easing = linear) {
  const start = object.position.clone()
  const end = start.clone()
  if (target.x !== undefined) end.x = target.x
  if (target.y !== undefined) end.y = target.y
  if (target.z !== undefined) end.z = target.z
  let previousProgress = 0

  return animate(duration, (progress) => {
    object.position.lerpVectors(start, end, progress)
    if (onTravel) onTravel((end.x - start.x) * (progress - previousProgress))
    previousProgress = progress
  }, easing)
}

function animateArm(line, arm, pose, duration) {
  const start = {
    yaw: arm.turret.rotation.y,
    shoulder: arm.shoulder.rotation.x,
    elbow: arm.elbow.rotation.x,
    wrist: arm.wrist.rotation.x,
  }
  return animate(duration, (progress) => {
    line.applyPose(arm, {
      yaw: THREE.MathUtils.lerp(start.yaw, pose.yaw, progress),
      shoulder: THREE.MathUtils.lerp(start.shoulder, pose.shoulder, progress),
      elbow: THREE.MathUtils.lerp(start.elbow, pose.elbow, progress),
      wrist: THREE.MathUtils.lerp(start.wrist, pose.wrist, progress),
    })
  }, easeInOut)
}

function disposePizza(pizza) {
  // Limpa também recursos específicos da cozedura, se existirem
  // Also clean up baking-specific resources if any
  pizza.userData?.bakingHandle?.dispose?.()
  pizza.traverse((object) => {
    if (object.isMesh && object.name !== 'special-order-highlight') object.geometry?.dispose()
  })
  pizza.removeFromParent()
}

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
  constructor(line, oven, ovenEffects = null) {
    const ovenBelt = oven?.userData?.ovenBelt
    if (!ovenBelt) throw new Error('The tunnel oven must expose its belt path.')

    this.line = line
    this.oven = oven
    this.ovenEffects = ovenEffects
    // Efeitos visuais e partículas do forno
    // Tunnel oven particles and visual effects

    this.ovenEntry = line.worldToLocal(
      oven.localToWorld(new THREE.Vector3(ovenBelt.startX, ovenBelt.y, ovenBelt.z)).clone(),
    )
    this.ovenExit = line.worldToLocal(
      oven.localToWorld(new THREE.Vector3(ovenBelt.endX - 0.20, ovenBelt.y, ovenBelt.z)).clone(),
    )
    this.queue = []
    this.running = false
    this.current = null
    this.pizza = null
    this.lastPizza = null
    this.crustCapacity = line.crusts.children.length
    this.listeners = {}
    this.line.setDemoVisible(false)
  }

  // ---- Interface pública / Public interface ----

  on(event, listener) {
    (this.listeners[event] ??= []).push(listener)
    return this
  }

  // Atualização dos efeitos por frame (chamado pelo loop principal)
  // Per-frame effects update (invoked by the render loop)
  update(dt) {
    this.ovenEffects?.update(dt)
  }

  // Põe um pedido no fim da fila (FIFO). Se a linha estiver parada, arranca.
  // Puts an order at the end of the queue (FIFO). If the line is idle, it starts.
  enqueue(order) {
    if (order.ingredients.length === 0) return null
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
      try {
        await this.#process(this.current)
      } catch (error) {
        const failedOrder = this.current
        this.#recoverFailedOrder()
        this.#emit('error', error, failedOrder)
      }
    }
    this.current = null
    this.running = false
    this.#emit('idle')
  }

  #recoverFailedOrder() {
    if (this.pizza) {
      disposePizza(this.pizza)
      this.pizza = null
    }
    this.ovenEffects?.setBaking(false)
    this.line.setCurrentOrderSpecial(false)
    for (const arm of this.line.arms) this.line.applyPose(arm, arm.home)
    while (this.line.crusts.children.length < this.crustCapacity) this.line.refillCrust()
  }

  async #process(order) {
    this.#emit('started', order)
    await this.#dropCrust(order)
    await this.#moveAlongBelt(order)
    await this.#bake(order)
    this.#emit('done', order)
  }

  async #dropCrust(order) {
    if (this.lastPizza) {
      disposePizza(this.lastPizza)
      this.lastPizza = null
    }

    let pizza = this.line.takeCrust()
    if (!pizza) {
      this.line.refillCrust()
      pizza = this.line.takeCrust()
    }
    if (!pizza) throw new Error('The crust dispenser is empty.')

    this.pizza = pizza
    pizza.userData.orderId = order.id
    pizza.userData.orderSize = order.size
    pizza.userData.ingredients = [...order.ingredients]
    pizza.userData.special = order.special

    const duration = 700
    const startScale = pizza.scale.x
    const sizeScale = SIZE_SCALES[order.size] ?? SIZE_SCALES.medium
    const stackMoves = this.line.crusts.children.map((crust) =>
      animatePosition(crust, { y: crust.position.y - this.line.crustSpacing }, duration, null, easeOut))

    await Promise.all([
      animatePosition(pizza, {
        x: this.line.platformX,
        y: this.line.platformY,
        z: this.line.platformZ,
      }, duration, null, easeInOut),
      animate(duration, (progress) => {
        pizza.scale.setScalar(THREE.MathUtils.lerp(startScale, sizeScale, progress))
      }, easeOut),
      ...stackMoves,
    ])
    this.line.refillCrust()
  }

  async #moveAlongBelt(order) {
    await this.#movePizzaTo(this.line.beltStartX)

    const ingredients = new Set(order.ingredients)
    for (const arm of this.line.arms) {
      const stationX = arm.definition.x
      if (stationX < this.pizza.position.x) continue
      await this.#movePizzaTo(stationX)
      if (ingredients.has(arm.ingredient)) await this.#applyIngredient(arm)
    }

    const distance = Math.abs(this.ovenEntry.x - this.pizza.position.x)
    await animatePosition(this.pizza, {
      x: this.ovenEntry.x,
      y: this.ovenEntry.y,
      z: this.ovenEntry.z,
    }, Math.max(200, distance / CONVEYOR_SPEED * 1000),
    (travelled) => this.line.scrollBelt(travelled))
  }

  async #applyIngredient(arm) {
    const { definition, ingredient, home } = arm
    const tipHeight = definition.tipHeight
    const hoverPose = this.line.armPose(arm, this.pizza.position.x, this.line.beltZ, tipHeight + 0.16)
    const applyPose = this.line.armPose(arm, this.pizza.position.x, this.line.beltZ, tipHeight)

    await animateArm(this.line, arm, hoverPose, 280)
    await animateArm(this.line, arm, applyPose, 180)

    const layer = this.line.addLayer(this.pizza, ingredient)
    layer.scale.y = 0.01
    await animate(280, (progress) => {
      layer.scale.y = THREE.MathUtils.lerp(0.01, 1, progress)
    }, easeOut)

    await animateArm(this.line, arm, hoverPose, 180)
    await animateArm(this.line, arm, home, 280)
  }

  async #movePizzaTo(x) {
    const distance = Math.abs(x - this.pizza.position.x)
    if (distance < 0.001) return
    await animatePosition(this.pizza, { x }, Math.max(200, distance / CONVEYOR_SPEED * 1000),
      (travelled) => this.line.scrollBelt(travelled))
  }

  async #bake() {
    // 1. Explosão de faíscas na entrada (-1) e início da cozedura
    // 1. Spark burst at entry (-1) and activate baking mode
    this.ovenEffects?.burst(-1, 35)
    this.ovenEffects?.setBaking(true)

    // 2. Prepara escurecimento dos materiais da pizza
    // 2. Prepare materials for progressive crust/topping browning
    const bakingHandle = prepareBaking(this.pizza)
    this.pizza.userData.bakingHandle = bakingHandle

    const bakeDuration = 5000
    const startPos = this.pizza.position.clone()
    const targetPos = new THREE.Vector3(this.ovenExit.x, this.ovenExit.y, this.ovenExit.z)

    await animate(bakeDuration, (progress) => {
      this.pizza.position.lerpVectors(startPos, targetPos, progress)
      bakingHandle.setProgress(progress)
    }, linear)

    // 3. Parar cozedura contínua e explosão de faíscas na saída (+1)
    // 3. Stop continuous embers and emit spark burst at exit (+1)
    this.ovenEffects?.setBaking(false)
    this.ovenEffects?.burst(1, 35)

    this.lastPizza = this.pizza
    this.pizza = null
  }
}