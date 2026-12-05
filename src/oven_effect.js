// Efeitos do forno de túnel (US8): faíscas/brasas em partículas, luz do fogo a tremeluzir e escurecimento da pizza ao cozer.
// Precisa de `oven.userData.tunnel`, preenchido por addTunnelOven() em ovens.js.

// Tunnel oven effects (US8): spark/ember particles, flickering fire light and the pizza darkening as it bakes.
// Needs `oven.userData.tunnel`, filled in by addTunnelOven() in ovens.js.
import * as THREE from 'three'

// Textura redonda e suave para as partículas (desenhada num canvas, sem ficheiros externos).

// Soft round texture for the particles (drawn on a canvas, no external files).
function makeSprite() {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.5)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const MAX_PARTICLES = 240

export class OvenEffects {
  constructor(oven) {
    this.tunnel = oven.userData.tunnel
    if (!this.tunnel) throw new Error('OvenEffects: oven.userData.tunnel is missing (see the ovens.js patch)')
    this.positions = new Float32Array(MAX_PARTICLES * 3)
    this.colors = new Float32Array(MAX_PARTICLES * 3)
    this.velocities = new Float32Array(MAX_PARTICLES * 3)
    this.life = new Float32Array(MAX_PARTICLES)
    this.maxLife = new Float32Array(MAX_PARTICLES)
    this.cursor = 0
    this.baking = false
    this.time = 0
    this.emitDebt = 0
    this.glow = 1

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage))
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage))
    const material = new THREE.PointsMaterial({
      size: 0.07,
      map: makeSprite(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.points = new THREE.Points(geometry, material)
    this.points.name = 'oven-particles'
    this.points.frustumCulled = false
    oven.add(this.points)

    // Intensidades originais das luzes das duas bocas (a animação multiplica-as).

    // Original intensities of the two mouth lights (the animation multiplies them).
    this.baseIntensity = this.tunnel.fires.map((fire) => fire.intensity)
  }

  // Liga/desliga o modo "a cozer": brasas contínuas e luz mais forte.

  // Turns "baking" mode on/off: continuous embers and a stronger light.
  setBaking(on) {
    this.baking = on
  }

  // Explosão de faíscas numa boca do forno. side = -1 (entrada) ou +1 (saída).

  // Burst of sparks at one oven mouth. side = -1 (entry) or +1 (exit).
  burst(side, count = 40) {
    for (let index = 0; index < count; index++) this.#emit(side, 0.5 + Math.random() * 1.2, 0.5 + Math.random() * 1.1, 0.5 + Math.random() * 0.6)
  }

  #emit(side, outward, up, life) {
    const t = this.tunnel
    const i = this.cursor
    this.cursor = (this.cursor + 1) % MAX_PARTICLES
    const mouthX = side < 0 ? t.entryX : t.exitX
    this.positions[i * 3] = mouthX + side * 0.04
    this.positions[i * 3 + 1] = t.beltY + 0.04 + Math.random() * 0.22
    this.positions[i * 3 + 2] = t.z + (Math.random() - 0.5) * t.archWidth * 0.7
    this.velocities[i * 3] = side * outward * 0.35
    this.velocities[i * 3 + 1] = up * 0.45
    this.velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.25
    this.life[i] = life
    this.maxLife[i] = life
  }

  // Chamar uma vez por frame no ciclo principal (dt em segundos).

  // Call once per frame in the main loop (dt in seconds).
  update(dt) {
    this.time += dt

    // Brasas contínuas nas duas bocas enquanto coze (~30 por segundo).

    // Continuous embers at both mouths while baking (~30 per second).
    if (this.baking) {
      this.emitDebt += dt * 30
      while (this.emitDebt >= 1) {
        this.emitDebt -= 1
        this.#emit(Math.random() < 0.5 ? -1 : 1, 0.2 + Math.random() * 0.4, 0.4 + Math.random() * 0.6, 0.6 + Math.random() * 0.6)
      }
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) {
        this.colors[i * 3] = this.colors[i * 3 + 1] = this.colors[i * 3 + 2] = 0
        continue
      }
      this.life[i] -= dt
      this.velocities[i * 3 + 1] -= 0.25 * dt
      this.positions[i * 3] += this.velocities[i * 3] * dt
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt

      // Laranja brilhante que escurece até desaparecer (mistura aditiva: preto = invisível).

      // Bright orange fading to nothing (additive blending: black = invisible).
      const fade = Math.max(this.life[i] / this.maxLife[i], 0)
      this.colors[i * 3] = fade
      this.colors[i * 3 + 1] = 0.45 * fade * fade
      this.colors[i * 3 + 2] = 0.08 * fade * fade * fade
    }
    this.points.geometry.attributes.position.needsUpdate = true
    this.points.geometry.attributes.color.needsUpdate = true

    // Luz do fogo: tremeluz sempre; fica mais forte (suavemente) quando está a cozer.

    // Fire light: always flickers; gets stronger (smoothly) while baking.
    this.glow += ((this.baking ? 1.7 : 1) - this.glow) * Math.min(dt * 4, 1)
    this.tunnel.fires.forEach((fire, index) => {
      const flicker = 0.88 + 0.08 * Math.sin(this.time * 23 + index * 1.7) + 0.06 * Math.sin(this.time * 37.3 + index * 4.1)
      fire.intensity = this.baseIntensity[index] * this.glow * flicker
    })
  }
}

// Prepara uma pizza para ser "cozida": clona os materiais (os originais são partilhados por todas as pizzas) e
// devolve setProgress(0..1), que escurece a pizza de forma gradual, e dispose(), a chamar quando a pizza for removida.

// Prepares a pizza for "baking": clones the materials (the originals are shared by every pizza) and
// returns setProgress(0..1), which gradually darkens the pizza, and dispose(), to call when the pizza is removed.
export function prepareBaking(pizza) {
  const owned = []

  // O destaque do pedido especial não escurece: ignora-se qualquer malha cujo nome (ou o de um ascendente) comece por "special-order-highlight".

  // The special-order highlight must not darken: skip any mesh whose name (or an ancestor's) starts with "special-order-highlight".
  const isHighlight = (object) => {
    for (let node = object; node && node !== pizza; node = node.parent) {
      if (node.name.startsWith('special-order-highlight')) return true
    }
    return false
  }
  pizza.traverse((object) => {
    if (!object.isMesh || isHighlight(object)) return
    object.material = object.material.clone()
    owned.push({ material: object.material, original: object.material.color.clone() })
  })
  const raw = new THREE.Color(1, 1, 1)
  const baked = new THREE.Color(0.62, 0.43, 0.3)
  const tint = new THREE.Color()
  return {
    setProgress(progress) {
      tint.copy(raw).lerp(baked, progress)
      owned.forEach(({ material, original }) => material.color.copy(original).multiply(tint))
    },
    dispose() {
      owned.forEach(({ material }) => material.dispose())
    },
  }
}
