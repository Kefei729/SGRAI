// Linha de montagem automática: constrói a bancada, o dispensador, o tapete, as pizzas e os robôs, e guarda as partes animáveis como propriedades.

// Automated assembly line: builds the counter, dispenser, conveyor, pizzas and robots, and keeps the animatable parts as properties.
import * as THREE from 'three'
import { addAxle, addBox, addCylinder, addMesh, capsuleGeometry, cylinderGeometry, scaleUVs, seededRandom } from './mesh_helpers.js'

// Catálogo de ingredientes: cada robô refere-se a um ingrediente pelo nome (definition.ingredient).
// A chave 'material' tem de existir em `materials`. Para acrescentar um ingrediente basta uma entrada aqui + o material.
//   layer 'spread' = camada lisa (molho); 'cheese' = queijo com manchas; 'pieces' = peças soltas (pepperoni, cogumelo, ...)
//   bin   'bulk'   = recipiente cheio; 'pieces' = recipiente cheio + peças à superfície

// Ingredient catalogue: each robot refers to an ingredient by name (definition.ingredient).
// The 'material' key must exist in `materials`. To add an ingredient, add an entry here + the material.
//   layer 'spread' = flat layer (sauce); 'cheese' = cheese with clumps; 'pieces' = loose pieces (pepperoni, mushroom, ...)
//   bin   'bulk'   = filled pan; 'pieces' = filled pan + pieces on top
export const INGREDIENTS = {
  sauce: { material: 'sauce', layer: 'spread', bin: 'bulk' },
  cheese: { material: 'cheese', layer: 'cheese', bin: 'bulk' },
  pepperoni: { material: 'pepperoni', layer: 'pieces', bin: 'pieces', pieceRadius: 0.022, pizzaPieces: 9 },
  basil: { material: 'basil', layer: 'pieces', bin: 'pieces', pieceRadius: 0.018, pizzaPieces: 8 },
  // Novos / New (assumed - adjust to your design; each needs materials.mushroom / materials.olive)
  mushroom: { material: 'mushroom', layer: 'pieces', bin: 'pieces', pieceRadius: 0.02, pizzaPieces: 8 },
  olive: { material: 'olive', layer: 'pieces', bin: 'pieces', pieceRadius: 0.012, pizzaPieces: 12 },
}

const specialHighlightGeometry = new THREE.RingGeometry(0.16, 0.18, 48)
const specialHighlightMaterial = new THREE.MeshBasicMaterial({
  color: 0x3e6ba5,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
  toneMapped: false,
})

function setSpecialPizzaHighlight(pizza, visible) {
  let highlight = pizza.getObjectByName('special-order-highlight')
  if (!highlight && visible) {
    highlight = new THREE.Mesh(specialHighlightGeometry, specialHighlightMaterial)
    highlight.name = 'special-order-highlight'
    highlight.rotation.x = -Math.PI / 2
    highlight.position.y = 0.034
    highlight.renderOrder = 10
    pizza.add(highlight)
  }
  if (highlight) highlight.visible = visible
}

// Ingrediente desconhecido: tratado como peças soltas com o material do mesmo nome.

// Unknown ingredient: treated as loose pieces using the material of the same name.
export function ingredientInfo(name) {
  if (!INGREDIENTS[name]) {
    console.warn(`AssemblyLine: ingredient "${name}" is not in INGREDIENTS, using defaults`)
  }
  return INGREDIENTS[name] ?? { material: name, layer: 'pieces', bin: 'pieces', pieceRadius: 0.02, pizzaPieces: 8 }
}

// Semente estável por nome (para as peças ficarem sempre no mesmo sítio).

// Stable seed per name (so the pieces always land in the same spots).
function nameSeed(name) {
  return [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0)
}

// Camadas de uma pizza: lista de ingredientes já aplicados, por ordem.
// `stage` pode ser: número N (depois dos primeiros N robôs), lista de nomes, ou o texto antigo 'dough' | 'sauce' | 'cheese'.

// Layers of a pizza: list of ingredients already applied, in order.
// `stage` can be: a number N (after the first N robots), a list of names, or the legacy string 'dough' | 'sauce' | 'cheese'.
function resolveLayers(stage, robotDefinitions = []) {
  if (Array.isArray(stage)) return stage
  if (typeof stage === 'number') return robotDefinitions.slice(0, stage).map((definition) => definition.ingredient)
  if (stage === 'sauce') return ['sauce']
  if (stage === 'cheese') return ['sauce', 'cheese']
  return []
}

// Bancada no estilo da referência: laje grossa de betão sobre pórticos de aço branco.

// Counter in the reference style: thick concrete slab on white steel portal frames.
function addSlabCounter(parent, materials, size, slabMaterial, frameMaterial, spacing) {
  const [width, height, depth] = size
  const slab = 0.1
  addBox(parent, slabMaterial, [0, height - slab / 2, 0], [width, slab, depth])
  const frames = Math.max(2, Math.round(width / spacing) + 1)
  for (let index = 0; index < frames; index++) {
    const x = -width / 2 + 0.12 + index * (width - 0.24) / (frames - 1)
    for (const z of [-depth / 2 + 0.12, depth / 2 - 0.12]) {
      addBox(parent, frameMaterial, [x, (height - slab) / 2, z], [0.05, height - slab, 0.05])
    }
    addBox(parent, frameMaterial, [x, height - slab - 0.03, 0], [0.05, 0.05, depth - 0.2])
  }
  for (const z of [-depth / 2 + 0.12, depth / 2 - 0.12]) {
    addBox(parent, frameMaterial, [0, 0.22, z], [width - 0.24, 0.04, 0.04])
  }
}

// Só a massa da pizza (sem ingredientes). O grupo devolvido guarda em userData a semente e os contadores de camadas,
// para que as camadas possam ser acrescentadas uma a uma durante a animação (ver addPizzaLayer).

// Dough only (no ingredients). The returned group keeps the seed and layer counters in userData,
// so layers can be added one at a time during the animation (see addPizzaLayer).
export function createDough(parent, materials, position, seed = Math.round(position[0] * 1000)) {
  const pizza = new THREE.Group()
  pizza.name = 'pizza'
  pizza.position.set(...position)
  pizza.rotation.y = position[0] * 1.7
  pizza.userData.seed = seed
  pizza.userData.layerCount = 0
  pizza.userData.pieceLayers = 0
  parent.add(pizza)
  const profile = [[0, 0], [0.14, 0], [0.151, 0.004], [0.155, 0.012], [0.151, 0.02], [0.14, 0.023], [0.13, 0.014], [0.0, 0.011]]
  const lathe = scaleUVs(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40), () => [0.97, 0.2])
  addMesh(pizza, lathe, materials.dough)
  return pizza
}

// Acrescenta UMA camada (molho, queijo, pepperoni, ...) por cima das que a pizza já tem.
// Cada camada é um grupo próprio (name = `layer-<ingrediente>`), para o Sprint 3 poder animar a camada inteira
// (ex.: scale 0 -> 1 no molho) ou as suas peças uma a uma (layer.children).

// Adds ONE layer (sauce, cheese, pepperoni, ...) on top of the ones the pizza already has.
// Each layer is its own group (name = `layer-<ingredient>`), so Sprint 3 can animate the whole layer
// (e.g. scale 0 -> 1 for the sauce) or its pieces one by one (layer.children).
export function addPizzaLayer(pizza, materials, name) {
  const info = ingredientInfo(name)
  const material = materials[info.material]
  if (!material) console.warn(`AssemblyLine: materials.${info.material} is missing (ingredient "${name}")`)
  const layerIndex = pizza.userData.layerCount
  pizza.userData.layerCount++
  const random = seededRandom(pizza.userData.seed + nameSeed(name) + layerIndex * 31)

  const layer = new THREE.Group()
  layer.name = `layer-${name}`
  layer.userData.ingredient = name
  pizza.add(layer)

  if (info.layer === 'spread') {
    addCylinder(layer, material, [0, 0.012, 0], 0.128, 0.128, 0.004, 40)
  } else if (info.layer === 'cheese') {
    addCylinder(layer, material, [0, 0.0145, 0], 0.112, 0.118, 0.004, 40)
    for (let index = 0; index < 9; index++) {
      const angle = random() * Math.PI * 2
      const radius = 0.03 + random() * 0.08
      addCylinder(layer, material, [Math.cos(angle) * radius, 0.017, Math.sin(angle) * radius], 0.02, 0.026, 0.006, 12)
    }
  } else {
    // Peças soltas: cada camada sobe um pouco para não haver z-fighting entre ingredientes.
    // Loose pieces: each layer sits slightly higher to avoid z-fighting between ingredients.
    const y = 0.019 + pizza.userData.pieceLayers * 0.002
    pizza.userData.pieceLayers++
    for (let index = 0; index < info.pizzaPieces; index++) {
      const angle = random() * Math.PI * 2
      const radius = 0.02 + random() * 0.09
      const pieceRadius = info.pieceRadius * 0.9 * (0.8 + random() * 0.4)
      const pieceHeight = 0.005 * (0.7 + random() * 0.6)
      addCylinder(layer, material, [Math.cos(angle) * radius, y, Math.sin(angle) * radius], pieceRadius, pieceRadius * (0.85 + random() * 0.3), pieceHeight, 14)
        .rotation.set((random() - 0.5) * 0.3, random() * Math.PI * 2, (random() - 0.5) * 0.3)
    }
  }
  return layer
}

// Pizza procedimental com as camadas indicadas: massa + (molho, queijo, pepperoni, cogumelo, ...) por ordem.

// Procedural pizza with the given layers: dough + (sauce, cheese, pepperoni, mushroom, ...) in order.
export function addPizzaBase(parent, materials, position, layers = []) {
  const pizza = createDough(parent, materials, position)
  layers.forEach((name) => addPizzaLayer(pizza, materials, name))
  return pizza
}

// Recipiente de inox ao lado de cada robô (qualquer ingrediente do catálogo).

// Stainless ingredient pan next to each robot (any ingredient from the catalogue).
function addIngredientBin(parent, materials, position, ingredient) {
  const info = ingredientInfo(ingredient)
  const material = materials[info.material]
  const bin = new THREE.Group()
  bin.name = `bin-${ingredient}`
  bin.userData.ingredient = ingredient
  bin.position.set(...position)
  parent.add(bin)
  addBox(bin, materials.steel, [0, 0.005, 0], [0.34, 0.01, 0.3])
  for (const [x, z, w, d] of [[-0.165, 0, 0.01, 0.3], [0.165, 0, 0.01, 0.3], [0, -0.145, 0.34, 0.01], [0, 0.145, 0.34, 0.01]]) {
    addBox(bin, materials.steel, [x, 0.06, z], [w, 0.12, d])
  }
  const random = seededRandom(nameSeed(ingredient) * 97)
  if (info.bin === 'pieces') {
    addBox(bin, material, [0, 0.05, 0], [0.31, 0.08, 0.27])
    for (let index = 0; index < 14; index++) {
      const x = (random() - 0.5) * 0.26
      const z = (random() - 0.5) * 0.22
      const pieceRadius = info.pieceRadius * (0.8 + random() * 0.4)
      const pieceHeight = 0.006 * (0.7 + random() * 0.6)
      addCylinder(bin, material, [x, 0.09 + pieceHeight / 2, z], pieceRadius, pieceRadius * (0.85 + random() * 0.3), pieceHeight, 14)
        .rotation.set((random() - 0.5) * 0.5, random() * Math.PI * 2, (random() - 0.5) * 0.5)
    }
  } else {
    addBox(bin, material, [0, 0.05, 0], [0.31, 0.09, 0.27])
  }
  return bin
}

// Cinemática inversa: calcula os ângulos do ombro, cotovelo e pulso para a ferramenta apontar para baixo em (alcance, altura da ponta).
// Se o ponto estiver fora do alcance do braço, a distância é limitada e é emitido um aviso.

// Inverse kinematics: finds the shoulder, elbow and wrist angles so the tool points straight down at (reach, tipHeight).
// If the point is outside the arm's reach, the distance is clamped and a warning is logged.
export function solveArmPose({ shoulderHeight, upperArm, forearm, tool }, reach, tipHeight) {
  const wristZ = reach
  const wristY = tipHeight + tool - shoulderHeight
  const rawDistance = Math.hypot(wristZ, wristY)
  const minDistance = Math.abs(upperArm - forearm) + 0.01
  const maxDistance = upperArm + forearm - 0.01
  if (rawDistance < minDistance || rawDistance > maxDistance) {
    console.warn(`AssemblyLine: target out of reach (reach=${reach.toFixed(3)}, tipHeight=${tipHeight.toFixed(3)}), clamping`)
  }
  const distance = THREE.MathUtils.clamp(rawDistance, minDistance, maxDistance)
  const phi = Math.atan2(wristY, wristZ)
  const alpha = Math.acos((upperArm ** 2 + distance ** 2 - forearm ** 2) / (2 * upperArm * distance))
  const elevation = phi + alpha
  const shoulder = Math.PI / 2 - elevation
  const elbowZ = upperArm * Math.cos(elevation)
  const elbowY = upperArm * Math.sin(elevation)
  let forearmAngle = Math.atan2(wristZ - elbowZ, wristY - elbowY)
  // O atan2 devolve valores em (-π, π]: quando o antebraço aponta para baixo e ligeiramente para trás (pulso
  // atrás do cotovelo, p. ex. ao descer ao recipiente), o ângulo saltava de ~+π para ~-π. A pose final era a
  // mesma, mas as animações interpolam os ângulos e o braço dava uma volta inteira por cima. Mantém-se o
  // ângulo contínuo no intervalo (-π/2, 3π/2].

  // atan2 returns values in (-π, π]: when the forearm points down and slightly backward (wrist behind the
  // elbow, e.g. when reaching down into the bin), the angle jumped from ~+π to ~-π. The final pose was the
  // same, but the animations interpolate the angles and the arm swung a full turn over the top. The angle
  // is kept continuous in (-π/2, 3π/2].
  if (forearmAngle <= -Math.PI / 2) forearmAngle += Math.PI * 2
  return { shoulder, elbow: forearmAngle - shoulder, wrist: Math.PI - forearmAngle }
}

// Braço robótico articulado: base > torre > ombro > cotovelo > pulso > ferramenta. Cada articulação é um grupo para poder ser animada.

// Articulated robot arm: base > turret > shoulder > elbow > wrist > tool. Each joint is a group so it can be animated.
function addRobotArm(parent, materials, definition, dimensions, baseHeight) {
  const arm = new THREE.Group()
  arm.name = definition.id
  arm.userData.ingredient = definition.ingredient
  arm.position.set(definition.x, baseHeight, definition.z)
  parent.add(arm)
  const white = materials.robotWhite
  const dark = materials.blackPaint

  addCylinder(arm, dark, [0, 0.03, 0], 0.17, 0.18, 0.06, 32)
  addCylinder(arm, white, [0, 0.13, 0], 0.13, 0.15, 0.14, 32)

  // Torre: roda em Y para orientar o braço.

  // Turret: rotates around Y to aim the arm.
  const turret = new THREE.Group()
  turret.name = `${definition.id}-turret`
  turret.position.y = 0.2
  turret.rotation.y = definition.yaw ?? 0
  arm.add(turret)
  addCylinder(turret, white, [0, 0.05, 0], 0.12, 0.13, 0.1, 32)
  addBox(turret, white, [0, 0.11, -0.02], [0.2, 0.08, 0.2])

  // Articulação do ombro e braço superior.

  // Shoulder joint and upper arm.
  const shoulder = new THREE.Group()
  shoulder.name = `${definition.id}-shoulder`
  shoulder.position.y = dimensions.shoulderHeight - 0.2
  turret.add(shoulder)
  addAxle(shoulder, white, [0, 0, 0], 0.1, 0.22, 'x', 28)
  addAxle(shoulder, dark, [0, 0, 0], 0.062, 0.27, 'x', 24)
  addMesh(shoulder, capsuleGeometry(0.066, dimensions.upperArm - 0.13), white, [0, dimensions.upperArm / 2, 0])

  // Articulação do cotovelo e antebraço.

  // Elbow joint and forearm.
  const elbow = new THREE.Group()
  elbow.name = `${definition.id}-elbow`
  elbow.position.y = dimensions.upperArm
  shoulder.add(elbow)
  addAxle(elbow, white, [0, 0, 0], 0.078, 0.17, 'x', 28)
  addAxle(elbow, dark, [0, 0, 0], 0.046, 0.21, 'x', 20)
  addMesh(elbow, capsuleGeometry(0.052, dimensions.forearm - 0.1), white, [0, dimensions.forearm / 2, 0])

  // Articulação do pulso e flange da ferramenta.

  // Wrist joint and tool flange.
  const wrist = new THREE.Group()
  wrist.name = `${definition.id}-wrist`
  wrist.position.y = dimensions.forearm
  elbow.add(wrist)
  addAxle(wrist, dark, [0, 0, 0], 0.046, 0.12, 'x', 20)
  addCylinder(wrist, dark, [0, 0.045, 0], 0.036, 0.036, 0.07, 20)
  addCylinder(wrist, materials.steel, [0, 0.1, 0], 0.03, 0.03, 0.04, 20)

  // Ferramenta: bico doseador por defeito, ou garra de dois dedos que se afastam.

  // Tool: a dispensing nozzle by default, or a two-finger gripper whose fingers slide apart.
  let toolLength = dimensions.tool
  const fingers = []
  const gripperOpening = definition.gripperOpening ?? 0.03
  if (definition.tool === 'gripper') {
    toolLength = 0.2
    addBox(wrist, dark, [0, 0.13, 0], [0.13, 0.02, 0.05])
    for (const side of [-1, 1]) {
      const finger = new THREE.Group()
      finger.name = `${definition.id}-finger-${side < 0 ? 'left' : 'right'}`
      finger.position.set(side * gripperOpening / 2, 0.14, 0)
      wrist.add(finger)
      addBox(finger, materials.steel, [side * 0.006, 0.03, 0], [0.012, 0.06, 0.03])
      addBox(finger, dark, [0, 0.05, 0], [0.012, 0.02, 0.032])
      fingers.push(finger)
    }
  } else {
    addCylinder(wrist, materials.steel, [0, dimensions.tool - 0.015, 0], 0.008, 0.026, 0.05, 16)
  }

  // Aplica a pose calculada pela cinemática inversa.

  // Applies the pose computed by inverse kinematics.
  const pose = solveArmPose({ ...dimensions, tool: toolLength }, definition.reach, definition.tipHeight)
  shoulder.rotation.x = pose.shoulder
  elbow.rotation.x = pose.elbow
  wrist.rotation.x = pose.wrist

  // Além das articulações, guarda a definição, as dimensões, a pose inicial e a abertura da garra.
  // O Sprint 3 precisa disto para calcular novas poses (armPose) e voltar à posição de repouso.

  // Besides the joints, keeps the definition, dimensions, home pose and gripper opening.
  // Sprint 3 needs these to compute new poses (armPose) and to return to the rest position.
  return {
    arm,
    turret,
    shoulder,
    elbow,
    wrist,
    fingers,
    ingredient: definition.ingredient,
    definition,
    dimensions,
    toolLength,
    gripperOpening,
    home: { yaw: turret.rotation.y, shoulder: pose.shoulder, elbow: pose.elbow, wrist: pose.wrist },
  }
}

// Linha de montagem automática (US3): bancada, plataforma de receção, dispensador de massas, tapete, pizzas e robôs.

// Automated assembly line (US3): counter, receiving platform, crust dispenser, conveyor, pizzas and robots.
export default class AssemblyLine extends THREE.Group {
  constructor(materials, item) {
    super()
    this.name = item.id
    this.currentOrderSpecial = false
    this.currentOrderPizza = null
    this.position.set(...item.position)
    this.rotation.set(...item.rotation)
    this.scale.set(...item.scale)
    const [width, height, depth] = item.dimensions
    addSlabCounter(this, materials, item.dimensions, materials[item.materials.top], materials[item.materials.frame], item.frameSpacing)

    // Valores usados pelo controlador dos pedidos (todos em coordenadas locais da linha).
    //   counterY = altura do tampo; beltTop = altura do tapete acima do tampo; pizzaY = altura a que as pizzas assentam no tapete;
    //   platformY = altura a que as massas assentam na plataforma de receção.

    // Values used by the order controller (all in the line's local coordinates).
    //   counterY = counter top height; beltTop = belt height above the counter; pizzaY = height at which pizzas sit on the belt;
    //   platformY = height at which crusts sit on the receiving platform.
    this.materials = materials
    this.counterY = height
    this.beltTop = item.conveyor.height
    this.beltZ = item.conveyor.z
    this.beltStartX = item.conveyor.start
    this.beltEndX = item.conveyor.end
    this.pizzaY = height + item.conveyor.height
    this.platformX = item.receivingPlatform.x
    this.platformZ = item.receivingPlatform.z
    this.platformY = height + item.receivingPlatform.size[1]

    // Plataforma de receção por baixo do dispensador: fixa, integrada na linha, à altura do tapete e encostada a ele.

    // Receiving platform under the dispenser: static, integrated in the line, at belt height and touching the belt.
    const platformDef = item.receivingPlatform
    const [platformLength, platformHeight, platformWidth] = platformDef.size
    this.platform = new THREE.Group()
    this.platform.name = 'receiving-platform'
    this.platform.position.set(platformDef.x, height, platformDef.z)
    this.add(this.platform)
    addBox(this.platform, materials.darkSteel, [0, platformHeight / 2 - 0.02, 0], [platformLength, platformHeight - 0.04, platformWidth - 0.04])
    addBox(this.platform, materials[platformDef.material], [0, platformHeight - 0.006, 0], [platformLength, 0.012, platformWidth - 0.06])
    for (const side of [-1, 1]) {
      addBox(this.platform, materials.steel, [0, platformHeight - 0.01, side * (platformWidth / 2)], [platformLength, 0.07, 0.02])
      addBox(this.platform, materials.steel, [0, platformHeight + 0.035, side * (platformWidth / 2 + 0.005)], [platformLength, 0.02, 0.03])
    }

    // Batente na ponta esquerda; a ponta direita fica aberta para a massa passar para o tapete.

    // End stop on the left; the right end stays open so the crust can move onto the belt.
    addBox(this.platform, materials.steel, [-platformLength / 2 + 0.01, platformHeight - 0.01, 0], [0.02, 0.07, platformWidth])

    // Dispensador suspenso: tubo de vidro com massas, pendurado num pórtico e alimentado a partir do teto.

    // Overhead crust dispenser: glass magazine with crusts, hung from a gantry and fed from the ceiling.
    const dispenserDef = item.dispenser
    this.dispenser = new THREE.Group()
    this.dispenser.name = 'crust-dispenser'
    this.dispenser.position.set(dispenserDef.x, 0, dispenserDef.z)
    this.add(this.dispenser)
    const radius = dispenserDef.radius
    const bottom = dispenserDef.magazineBottom
    const magazineTop = bottom + dispenserDef.magazineHeight
    const gantryZ = -depth / 2 + 0.12 - dispenserDef.z
    for (const x of [-0.5, 0.5]) {
      addBox(this.dispenser, materials.whitePaint, [x, (height + dispenserDef.gantryHeight) / 2, gantryZ], [0.09, dispenserDef.gantryHeight - height, 0.09])
    }
    addBox(this.dispenser, materials.whitePaint, [0, dispenserDef.gantryHeight, gantryZ], [1.1, 0.1, 0.1])
    addBox(this.dispenser, materials.whitePaint, [0, dispenserDef.gantryHeight, gantryZ / 2], [0.1, 0.1, Math.abs(gantryZ) + 0.1])
    const magazine = addMesh(this.dispenser, cylinderGeometry(radius, radius, dispenserDef.magazineHeight, 32, true), materials.glass, [0, (bottom + magazineTop) / 2, 0], { castShadow: true, receiveShadow: true })
    magazine.renderOrder = 2
    addCylinder(this.dispenser, materials.steel, [0, magazineTop + 0.06, 0], radius + 0.03, radius + 0.03, 0.12, 32)
    addCylinder(this.dispenser, materials.steel, [0, bottom - 0.03, 0], radius + 0.03, radius + 0.03, 0.06, 32)
    for (let index = 0; index < 3; index++) {
      const angle = index * Math.PI * 2 / 3
      addBox(this.dispenser, materials.darkSteel, [Math.cos(angle) * (radius + 0.01), bottom - 0.07, Math.sin(angle) * (radius + 0.01)], [0.03, 0.06, 0.03])
    }
    for (let index = 0; index < 3; index++) {
      const angle = index * Math.PI * 2 / 3 + Math.PI / 3
      addBox(this.dispenser, materials.steel, [Math.cos(angle) * (radius + 0.005), (bottom + magazineTop) / 2, Math.sin(angle) * (radius + 0.005)], [0.018, dispenserDef.magazineHeight, 0.018])
    }
    addCylinder(this.dispenser, materials.steel, [0, magazineTop + 0.25, 0], 0.075, radius + 0.02, 0.26, 32)
    addCylinder(this.dispenser, materials.steel, [0, (magazineTop + 0.38 + dispenserDef.feedPipeTop) / 2, 0], 0.075, 0.075, dispenserDef.feedPipeTop - magazineTop - 0.38)

    // Pilha de massas dentro do tubo. A massa de índice 0 é a de baixo (a próxima a cair).

    // Stack of crusts inside the magazine. The crust at index 0 is the bottom one (the next to drop).
    this.crusts = new THREE.Group()
    this.crusts.name = 'crust-stack'
    this.dispenser.add(this.crusts)
    this.crustBottomY = bottom + 0.005
    this.crustSpacing = 0.026
    this.crustScale = (radius - 0.012) / 0.155
    for (let index = 0; index < dispenserDef.crustCount; index++) {
      addPizzaBase(this.crusts, materials, [0, this.crustBottomY + index * this.crustSpacing, 0], []).scale.setScalar(this.crustScale)
    }

    // Tapete rolante desde a plataforma de receção até ao forno.

    // Conveyor belt from the receiving platform to the oven.
    const beltDef = item.conveyor
    this.conveyor = new THREE.Group()
    this.conveyor.name = 'conveyor-belt'
    const beltLength = beltDef.end - beltDef.start
    this.conveyor.position.set((beltDef.start + beltDef.end) / 2, height, beltDef.z)
    this.add(this.conveyor)
    const beltTop = beltDef.height
    addBox(this.conveyor, materials.darkSteel, [0, beltTop / 2 - 0.02, 0], [beltLength, beltTop - 0.04, beltDef.width - 0.04])
    this.beltSurface = addBox(this.conveyor, materials[beltDef.material], [0, beltTop - 0.006, 0], [beltLength - 0.1, 0.012, beltDef.width - 0.06])
    this.beltSurface.name = 'belt-surface'

    // A superfície do tapete ganha o seu próprio material (e textura), para poder fazer scroll da textura
    // sem alterar outros objetos que partilhem o mesmo material.

    // The belt surface gets its own material (and texture), so the texture can scroll
    // without affecting other objects that share the same material.
    this.beltSurface.material = this.beltSurface.material.clone()
    if (this.beltSurface.material.map) {
      this.beltSurface.material.map = this.beltSurface.material.map.clone()
      this.beltSurface.material.map.wrapS = THREE.RepeatWrapping
      this.beltSurface.material.map.wrapT = THREE.RepeatWrapping
      this.beltSurface.material.map.needsUpdate = true
    }

    for (const side of [-1, 1]) {
      addBox(this.conveyor, materials.steel, [0, beltTop - 0.01, side * (beltDef.width / 2)], [beltLength, 0.07, 0.02])
      addBox(this.conveyor, materials.steel, [0, beltTop + 0.035, side * (beltDef.width / 2 + 0.005)], [beltLength, 0.02, 0.03])
    }
    for (const x of [-beltLength / 2 + 0.06, beltLength / 2 - 0.06]) {
      addAxle(this.conveyor, materials.steel, [x, beltTop - 0.04, 0], 0.045, beltDef.width - 0.04, 'z')
    }
    addBox(this.conveyor, materials.darkSteel, [beltLength / 2 - 0.72, beltTop / 2 - 0.02, -beltDef.width / 2 - 0.12], [0.3, beltTop - 0.04, 0.2])

    // Pizzas que mostram a progressão da montagem: massa, depois uma camada por cada robô (7 pizzas com 6 robôs).
    // `stage` = número de robôs já passados (0 = só massa), lista de ingredientes, ou o texto antigo.
    // Ficam guardadas em demoPizzas: a animação do Sprint 3 esconde-as com setDemoVisible(false) para o tapete começar vazio.

    // Pizzas showing the assembly progression: dough, then one more layer per robot (7 pizzas with 6 robots).
    // `stage` = number of robots already passed (0 = dough only), a list of ingredients, or the legacy string.
    // They are kept in demoPizzas: the Sprint 3 animation hides them with setDemoVisible(false) so the belt starts empty.
    this.demoPizzas = item.pizzaStages.map((stage) =>
      addPizzaBase(this, materials, [stage.x, height + beltTop, beltDef.z], resolveLayers(stage.stage, item.robotArms)))

    // Robôs com os seus recipientes; as partes animáveis ficam guardadas como propriedades deste objeto (como os ponteiros de um relógio) para o Sprint 3.

    // Robots with their ingredient pans; the animatable parts are kept as properties of this object (like the hands of a watch) for Sprint 3.
    this.bins = []
    this.arms = item.robotArms.map((definition) => {
      this.bins.push(addIngredientBin(this, materials, [definition.ingredientBin.x, height, definition.ingredientBin.z], definition.ingredient))
      return addRobotArm(this, materials, definition, item.armDimensions, height)
    })
  }

  // Mostra ou esconde as pizzas de demonstração (as 7 estáticas do Sprint 2).

  // Shows or hides the demo pizzas (the 7 static ones from Sprint 2).
  setDemoVisible(visible) {
    this.demoPizzas.forEach((pizza) => { pizza.visible = visible })
  }

  // Retira a massa de baixo da pilha do dispensador e passa-a para a linha, mantendo a posição no mundo (sem "saltar").
  // Devolve a massa (ainda à escala reduzida do dispensador) ou null se a pilha estiver vazia.
  // As massas restantes ficam em this.crusts.children e devem descer this.crustSpacing (animar); depois chamar refillCrust().

  // Takes the bottom crust off the dispenser stack and moves it into the line, keeping its world position (no "jump").
  // Returns the crust (still at the dispenser's reduced scale) or null if the stack is empty.
  // The remaining crusts stay in this.crusts.children and should move down by this.crustSpacing (animate it); then call refillCrust().
  takeCrust() {
    const crust = this.crusts.children[0]
    if (!crust) return null
    this.updateWorldMatrix(true, true)
    this.attach(crust)
    this.currentOrderPizza = crust
    setSpecialPizzaHighlight(crust, this.currentOrderSpecial)
    return crust
  }

  // Põe uma massa nova no topo da pilha (pilha "infinita"). Chamar depois de as restantes terem descido.

  // Puts a new crust on top of the stack (an "infinite" stack). Call it after the remaining ones have moved down.
  refillCrust() {
    const crust = addPizzaBase(this.crusts, this.materials, [0, this.crustBottomY + this.crusts.children.length * this.crustSpacing, 0], [])
    crust.scale.setScalar(this.crustScale)
    return crust
  }

  // Cria uma pizza só com massa, à escala normal, em coordenadas locais da linha. `seed` fixa a posição das peças (use o id do pedido).

  // Creates a dough-only pizza at normal scale, in the line's local coordinates. `seed` fixes the pieces' positions (use the order id).
  createPizza(position, seed) {
    this.currentOrderPizza = createDough(this, this.materials, position, seed)
    setSpecialPizzaHighlight(this.currentOrderPizza, this.currentOrderSpecial)
    return this.currentOrderPizza
  }

  setCurrentOrderSpecial(special) {
    this.currentOrderSpecial = Boolean(special)
    if (this.currentOrderPizza) {
      setSpecialPizzaHighlight(this.currentOrderPizza, this.currentOrderSpecial)
      if (!this.currentOrderSpecial) this.currentOrderPizza = null
    }
  }

  // Acrescenta uma camada de ingrediente a uma pizza e devolve o grupo da camada.

  // Adds an ingredient layer to a pizza and returns the layer group.
  addLayer(pizza, ingredient) {
    return addPizzaLayer(pizza, this.materials, ingredient)
  }

  // Calcula a pose (guinada da torre + ombro, cotovelo, pulso) para a ponta da ferramenta ficar no ponto (x, z) da linha, a `tipY` acima do tampo.
  // A guinada é escolhida para ficar sempre o mais perto possível da atual (o braço nunca dá uma volta inteira).
  // ATENÇÃO: confirmar visualmente o sentido da guinada; se o braço apontar para o lado oposto, trocar o sinal de dx.

  // Computes the pose (turret yaw + shoulder, elbow, wrist) so the tool tip reaches the line point (x, z), `tipY` above the counter.
  // The yaw is chosen to stay as close as possible to the current one (the arm never spins a full turn).
  // NOTE: check the yaw direction visually; if the arm points the opposite way, flip the sign of dx.
  armPose(arm, x, z, tipY) {
    const dx = x - arm.definition.x
    const dz = z - arm.definition.z
    const target = Math.atan2(dx, dz)
    const current = arm.turret.rotation.y
    const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current))
    const reach = Math.hypot(dx, dz)
    return { yaw: current + delta, ...solveArmPose({ ...arm.dimensions, tool: arm.toolLength }, reach, tipY) }
  }

  // Aplica uma pose instantaneamente (as animações usam tween nas mesmas propriedades).

  // Applies a pose instantly (the animations tween the same properties).
  applyPose(arm, pose) {
    arm.turret.rotation.y = pose.yaw
    arm.shoulder.rotation.x = pose.shoulder
    arm.elbow.rotation.x = pose.elbow
    arm.wrist.rotation.x = pose.wrist
  }

  // Faz scroll da textura do tapete (mesma distância que as pizzas percorrem, para parecer que o tapete as transporta).
  // `distance` em unidades da linha; o sinal pode ter de ser trocado conforme a orientação da textura.

  // Scrolls the belt texture (same distance the pizzas travel, so the belt seems to carry them).
  // `distance` in line units; the sign may need flipping depending on the texture orientation.
  scrollBelt(distance) {
    const map = this.beltSurface.material.map
    if (map) map.offset.x -= distance / (this.beltEndX - this.beltStartX)
  }

  // Chamado uma vez por frame com os segundos decorridos desde o anterior.

  // Called once per frame with the seconds elapsed since the previous one.
  update(deltaT) {
  }
}