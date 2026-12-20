// Controlador da linha de montagem: fila FIFO e animações dos pedidos.
// Assembly-line controller: FIFO order queue and order animations.
import * as THREE from 'three'
import { INGREDIENTS, ingredientInfo, solveArmPose } from './assembly_line.js'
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

// Pose compacta usada só como passo intermédio ao rodar a torre: manter a forma ATUAL do braço durante a
// guinada não chega, porque poses como "home" têm um alcance grande e o antebraço varreria um arco largo.
// ATENÇÃO: o alcance não pode ser demasiado pequeno nem a ponta demasiado alta. Com alcance 0.15 e ponta a
// tipHeight + 0.35, a cinemática inversa inclinava o ombro ~40° para TRÁS e o cotovelo ia parar ~0.44 m do
// lado oposto ao alvo (o braço "aparecia" do lado esquerdo da base ao ir ao recipiente). Com alcance 0.42 e
// ponta a tipHeight + 0.10, o ombro fica inclinado para a frente (5° a 11° nos robôs com garra), o cotovelo
// fica sempre do lado do alvo e a ponta passa bem acima das paredes do recipiente.

// Compact pose used only as an intermediate step while turning the turret: holding the arm's CURRENT shape
// during the turn isn't enough, because poses like "home" have a large reach and the forearm would sweep a
// wide arc. NOTE: the reach must not be too small nor the tip too high. With reach 0.15 and the tip at
// tipHeight + 0.35, inverse kinematics tilted the shoulder ~40° BACKWARD and the elbow ended up ~0.44 m on the
// side opposite the target (the arm "appeared" on the left of the base when going to the bin). With reach 0.42
// and the tip at tipHeight + 0.10, the shoulder leans forward (5° to 11° on the gripper robots), the elbow
// always stays on the target's side and the tip clears the bin walls.
const RETRACTED_REACH = 0.42
const RETRACTED_TIP_OFFSET = 0.1

function retractedPose(arm) {
  const dims = { ...arm.dimensions, tool: arm.toolLength }
  return solveArmPose(dims, RETRACTED_REACH, arm.definition.tipHeight + RETRACTED_TIP_OFFSET)
}

// Para guinadas grandes (ex.: do tapete para o recipiente lateral): recolhe o braço para a pose compacta, roda
// a torre já recolhida, e só depois estica/dobra para a pose final. Para guinadas pequenas o resultado visual é
// o mesmo que um único animateArm, só que passando por um recolhimento breve.

// For large yaw turns (e.g. from the belt to the side bin): retract the arm into the compact pose, rotate the
// turret while retracted, and only then unfold into the final pose. For small yaw turns this looks the same as
// a single animateArm call, just with a brief retraction first.
function turnThenPose(line, arm, pose, turnDuration, poseDuration) {
  const retract = retractedPose(arm)
  const lifted = { yaw: arm.turret.rotation.y, shoulder: retract.shoulder, elbow: retract.elbow, wrist: retract.wrist }
  const turned = { yaw: pose.yaw, shoulder: retract.shoulder, elbow: retract.elbow, wrist: retract.wrist }
  return animateArm(line, arm, lifted, 70)
    .then(() => animateArm(line, arm, turned, turnDuration))
    .then(() => animateArm(line, arm, pose, poseDuration))
}

// Abre/fecha os dois dedos da garra (só os braços com `tool: "gripper"` têm `fingers`; para os outros, não faz nada).
// Closes/opens the two gripper fingers (only arms with `tool: "gripper"` have `fingers`; a no-op for the others).
function animateGripper(arm, closed, duration) {
  if (!arm.fingers.length) return Promise.resolve()
  const openGap = arm.gripperOpening / 2
  const closedGap = openGap * 0.3
  const starts = arm.fingers.map((finger) => finger.position.x)
  const targets = arm.fingers.map((finger, index) => (index === 0 ? -1 : 1) * (closed ? closedGap : openGap))
  return animate(duration, (progress) => {
    arm.fingers.forEach((finger, index) => {
      finger.position.x = THREE.MathUtils.lerp(starts[index], targets[index], progress)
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
    for (const arm of this.line.arms) {
      this.line.applyPose(arm, arm.home)
      arm.fingers.forEach((finger, index) => { finger.position.x = (index === 0 ? -1 : 1) * arm.gripperOpening / 2 })
    }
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
    if (ingredientInfo(arm.ingredient).layer === 'pieces') await this.#applyWithGripper(arm)
    else await this.#applyWithNozzle(arm)
  }

  // Molho e queijo: o bico doseador espalha uma camada contínua sobre a pizza.
  // Sauce and cheese: the dispensing nozzle spreads a continuous layer over the pizza.
  async #applyWithNozzle(arm) {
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

  // Pepperoni, cogumelo, azeitona e manjericão: a garra vai buscar peças ao recipiente e larga-as
  // sobre a pizza em pequenos lotes, em vez de fazer aparecer a camada toda de uma vez.

  // Pepperoni, mushroom, olive and basil: the gripper fetches pieces from the bin and drops them
  // onto the pizza in small batches, instead of making the whole layer appear at once.
  async #applyWithGripper(arm) {
    const { definition, ingredient, home } = arm
    const bin = definition.ingredientBin
    const tipHeight = definition.tipHeight
    const binHoverPose = this.line.armPose(arm, bin.x, bin.z, 0.26)
    const binPickPose = this.line.armPose(arm, bin.x, bin.z, 0.1)
    const pizzaHoverPose = this.line.armPose(arm, this.pizza.position.x, this.line.beltZ, tipHeight + 0.16)
    const pizzaPlacePose = this.line.armPose(arm, this.pizza.position.x, this.line.beltZ, tipHeight)

    const layer = this.line.addLayer(this.pizza, ingredient)
    layer.children.forEach((piece) => piece.scale.setScalar(0.01))

    const batchCount = 2
    const batchSize = Math.ceil(layer.children.length / batchCount)

    await turnThenPose(this.line, arm, binHoverPose, 190, 190)
    for (let batch = 0; batch < batchCount; batch++) {
      const pieces = layer.children.slice(batch * batchSize, (batch + 1) * batchSize)
      if (!pieces.length) break

      await animateArm(this.line, arm, binPickPose, 165)
      await animateGripper(arm, true, 150)
      await animateArm(this.line, arm, binHoverPose, 165)
      await turnThenPose(this.line, arm, pizzaHoverPose, 165, 165)
      await animateArm(this.line, arm, pizzaPlacePose, 165)
      await Promise.all([
        animateGripper(arm, false, 165),
        animate(190, (progress) => {
          pieces.forEach((piece) => piece.scale.setScalar(THREE.MathUtils.lerp(0.01, 1, progress)))
        }, easeOut),
      ])
      await animateArm(this.line, arm, pizzaHoverPose, 165)
      if (batch < batchCount - 1) await turnThenPose(this.line, arm, binHoverPose, 165, 165)
    }
    await animateArm(this.line, arm, home, 380)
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