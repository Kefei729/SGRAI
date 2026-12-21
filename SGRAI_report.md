## LaPrizza Kitchen 3D Scene Report
### 1. Description of the Assignment
This project implements an interactive 3D digital twin of **LaPrizza Operations**, an automated robotic industrial kitchen. The entire scene is declaratively driven by a single layout file (`public/kitchen-layout.json`).
The application simulates a complete, synchronized pizza production cycle:
1) **Kitchen Environment:** A $16\,\text{m} \times 10\,\text{m} \times 4.2\,\text{m}$ facility with realistic PBR materials, dynamic area lighting, and functional kitchen equipment.
2) **Robotic Assembly Line:** An overhead dough dispenser, a motorized conveyor, 6 articulated robotic arms (handling sauce, cheese, pepperoni, mushrooms, olives, basil) guided by analytic 2-link Inverse Kinematics (IK), and a continuous wood-fired brick tunnel oven.
3) **Order Pipeline:** A FIFO-managed queue supporting both randomized orders (`P` key) and user-configured custom orders (*Special Order!* panel) with real-time visual tracking and ready notices.
4) **Dynamic Simulation:** Real-time spark/ember particle physics, fire flicker lighting, progressive crust/topping browning inside the oven, and automatic cut-away views.
### 2. Adopted Technologies & Libraries
1) **Core 3D Engine:** Three.js (`0.186.1`) with `PCFShadowMap` and ACES Filmic tone mapping.
2) **Three.js Add-ons:** `OrbitControls` (navigation), `GLTFLoader` (asset import), `HDRLoader` & `PMREMGenerator` (PBR metallic environment reflections), and `RectAreaLightUniformsLib` (photorealistic ceiling strip lights).
3) **2D Graphics & Architecture:** HTML5 Canvas (procedural alpha particle generation) and Vanilla ES Modules (zero external UI dependencies).
4) **Assets & Schemas:** Poly Haven (1K PBR textures, *Studio Small 09* HDRI), Kenney / Pocolov (pizza boxes, pizza models), and JSON Schema for scene layout.
5) **Artificial Intelligence (Anthropic Claude & OpenAI ChatGPT):** Heavily adopted across Sprint 2 & 3 for:
   1) Formulating the 2-link trigonometric IK equations (`solveArmPose`) for the robotic arms.
   2) Architecting the Promise-based async animation pipeline and FIFO state machine in `src/line_controller.js`.
   3) Designing the `OvenEffects` engine (typed-array particle loops, progressive browning via dynamic material cloning, and fixing mesh-clipping offsets).
   4) Debugging event-listener race conditions in UI modules and report synthesis.
### 3. Interaction & Peculiarities
#### 3.1 Interaction & Controls
| Control | Input | Action |
|---|---|---|
| **Pan / Orbit / Zoom** | `Left-drag` / `Right-drag` / `Wheel` | Smooth camera navigation; orbit and pan are clamped within room bounds. |
| **Random Order** | Key `<P>` | Enqueues a randomized order into the FIFO assembly pipeline. |
| **Custom Order** | *Special Order!* Panel | Interactive ingredients and pizza size picker with exactly `small`, `medium`, and `large`; `small` is the default. Selected size scales the pizza to `0.78`, `1`, or `1.2` and is shown in the queue and ready notice. Locks UI on submit and highlights pizza with a blue ring. |
| **2D Floor Plan** | Brand Menu → *View 2D* | Toggles between the real-time 3D canvas and an SVG top-down schematic. |
| **Reset View** | Brand Menu → *Reset view* | Returns camera and target to the default architectural framing. |
| **URL View State** | URL `#view=...` | Parses camera coordinates and target from URL hash for shareable viewpoints. |
#### 3.2 Technical Peculiarities
1) **Hybrid Geometry Pipeline:** Functional components (conveyor, robots, oven tunnel, counters) are procedural to ensure millimetric IK precision. Static decor items are rendered using `THREE.InstancedMesh` to optimize GPU draw calls.
2) **Tunnel Oven Baking Effects:** 
   1) **Particles & Fire:** `THREE.Points` with additive blending trigger spark bursts on entry/exit (`burst(-1)`, `burst(1)`), continuous embers, and dual sinusoidal fire flicker lights.
   2) **Dynamic Browning:** Mesh materials are cloned on entry via `prepareBaking()`, linearly interpolating (`lerp`) toward baked tones over 5 seconds while preserving UI highlight rings.
   3) **Stopping Alignment:** Exit offset is calibrated (`ovenBelt.endX - 0.20`) to prevent physical clipping against the tray stop.
3) **Adaptive Ceiling Culling:** The ceiling and lights automatically toggle visibility based on camera height ($y < \text{wallHeight}$), ensuring seamless cut-away overviews from above.
4) **Resilient Fallback:** Automatically degrades to an interactive SVG floor plan if WebGL initialization fails.

**Members:** 1980377 António Pina, 1260183 Kefei Tian, 1260185 Kinga Lebuda