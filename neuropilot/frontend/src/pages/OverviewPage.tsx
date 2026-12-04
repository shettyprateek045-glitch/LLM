import React, { useEffect, useRef, useState } from "react";

interface OverviewPageProps {
  onOpenAuth: () => void;
  onEnterGuest: () => void;
}

const NEUROPILOT_TAG_CHIPS = [
  "ALL",
  "GEMINI 3.5",
  "HYBRID RAG",
  "VOICE 10L",
  "AGENTS",
  "PRIVACY",
  "CINESAGE",
  "DIFF MATRIX",
  "CHARTS",
  "COUNCIL",
];

interface NeuroPilotCard {
  id: string;
  title: string;
  desc: string;
  tag: string;
  accent: string;
  badge: string;
  rows: Array<{ label: string; value: string; tone?: string }>;
}

const NEUROPILOT_CARDS: NeuroPilotCard[] = [
  {
    id: "gemini",
    title: "GEMINI 3.5 / FAILOVER",
    desc: "SSE streaming / 503 + 429 auto-fallback",
    tag: "GEMINI 3.5",
    accent: "#38bdf8",
    badge: "STREAMING ENGINE",
    rows: [
      { label: "PRIMARY", value: "gemini-3.5-flash-lite", tone: "#38bdf8" },
      { label: "FAILOVER", value: "3.5-flash -> 3.1-lite", tone: "#34d399" },
      { label: "ROUTER", value: "9-Intent Classifier", tone: "#c084fc" },
    ],
  },
  {
    id: "rag",
    title: "HYBRID RAG / RRF",
    desc: "Reciprocal rank fusion / ChromaDB + BM25",
    tag: "HYBRID RAG",
    accent: "#22d3ee",
    badge: "VECTOR + LEXICAL",
    rows: [
      { label: "DENSE", value: "ChromaDB Embeddings", tone: "#22d3ee" },
      { label: "SPARSE", value: "BM25 Keyword Index", tone: "#a78bfa" },
      { label: "FUSION", value: "RRF(d) = Sum 1/(60+r)", tone: "#34d399" },
    ],
  },
  {
    id: "privacy",
    title: "PRIVACY SHIELD / MASK",
    desc: "Ephemeral PII tokenization / Aadhaar + PAN",
    tag: "PRIVACY",
    accent: "#a855f7",
    badge: "IN-MEMORY VAULT",
    rows: [
      { label: "DETECT", value: "Email · Phone · Aadhaar · PAN", tone: "#f472b6" },
      { label: "MASK", value: "<AADHAAR_1> <EMAIL_1>", tone: "#c084fc" },
      { label: "RESTORE", value: "Ephemeral Local Unmask", tone: "#34d399" },
    ],
  },
  {
    id: "agents",
    title: "LANGGRAPH SWARM / NODES",
    desc: "5-agent state graph / autonomous pipeline",
    tag: "AGENTS",
    accent: "#818cf8",
    badge: "STATE GRAPH SSE",
    rows: [
      { label: "PLAN", value: "Coordinator -> Researcher", tone: "#818cf8" },
      { label: "BUILD", value: "Analyst -> Coder", tone: "#38bdf8" },
      { label: "AUDIT", value: "Verifier Claim Check", tone: "#34d399" },
    ],
  },
  {
    id: "voice",
    title: "VOICE 10L / MULTILINGUAL",
    desc: "10-language speech input + gTTS readout",
    tag: "VOICE 10L",
    accent: "#f472b6",
    badge: "SPEECH + TTS",
    rows: [
      { label: "INPUT", value: "EN · HI · KN · ES · FR · DE", tone: "#f472b6" },
      { label: "MORE", value: "JA · ZH · AR Speech-to-Text", tone: "#38bdf8" },
      { label: "OUTPUT", value: "/api/chat/tts Auto-Read", tone: "#34d399" },
    ],
  },
  {
    id: "cinesage",
    title: "CINESAGE / SCHEMA PARSER",
    desc: "Structured JSON extractor / Pydantic schemas",
    tag: "CINESAGE",
    accent: "#34d399",
    badge: "STRUCTURED JSON",
    rows: [
      { label: "MEDIA", value: "CineSage Movie Metadata", tone: "#34d399" },
      { label: "CORP", value: "Resume · Invoice · Meeting", tone: "#38bdf8" },
      { label: "ROUTE", value: "/api/research/extract-schema", tone: "#a78bfa" },
    ],
  },
  {
    id: "diff",
    title: "DIFF MATRIX / COMPARE",
    desc: "Cross-doc synthesis / conflict matrix",
    tag: "DIFF MATRIX",
    accent: "#fbbf24",
    badge: "DOCUMENT AUDIT",
    rows: [
      { label: "INPUT", value: "Doc A vs Doc B Chunks", tone: "#fbbf24" },
      { label: "OUTPUT", value: "Agreements & Divergences", tone: "#38bdf8" },
      { label: "ROUTE", value: "/api/knowledge/compare", tone: "#34d399" },
    ],
  },
  {
    id: "charts",
    title: "CHARTS & TELEMETRY / INR",
    desc: "Interactive json:chart + SQLite cost meter",
    tag: "CHARTS",
    accent: "#2dd4bf",
    badge: "LIVE METRICS",
    rows: [
      { label: "VISUAL", value: "Bar · Line · Pie SVG Charts", tone: "#2dd4bf" },
      { label: "COST", value: "Token & INR Cost Tracker", tone: "#34d399" },
      { label: "SANDBOX", value: "Python Subprocess Runner", tone: "#fbbf24" },
    ],
  },
  {
    id: "council",
    title: "MODEL COUNCIL / JUDGE",
    desc: "Concurrent multi-LLM consensus synthesis",
    tag: "COUNCIL",
    accent: "#c084fc",
    badge: "MULTI-LLM JUDGE",
    rows: [
      { label: "QUERY", value: "Parallel Multi-Model Runs", tone: "#c084fc" },
      { label: "JUDGE", value: "Agreement & Nuance Audit", tone: "#38bdf8" },
      { label: "ROUTE", value: "/api/chat/council", tone: "#34d399" },
    ],
  },
];

export const OverviewPage: React.FC<OverviewPageProps> = ({ onOpenAuth, onEnterGuest }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeChip, setActiveChip] = useState("ALL");

  useEffect(() => {
    // Set title and meta tailored to NeuroPilot
    document.title = "NeuroPilot — Cognitive Workspace";
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement("meta");
      metaDesc.setAttribute("name", "description");
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute(
      "content",
      "NeuroPilot is a cognitive research workspace: real-time multi-model deliberation, hybrid RAG, in-memory privacy shield, and 10-language voice assistance."
    );

    let animationFrameId: number;
    let renderer: any = null;
    let isDisposed = false;

    const initWebGL = async () => {
      const getTHREE = (): any => (window as any).THREE;
      if (!getTHREE()) {
        await new Promise<void>((resolve) => {
          const check = setInterval(() => {
            if (getTHREE()) {
              clearInterval(check);
              resolve();
            }
          }, 50);
          setTimeout(() => {
            clearInterval(check);
            resolve();
          }, 3000);
        });
      }

      const THREE = getTHREE();
      if (!THREE || !canvasRef.current || isDisposed) return;

      const canvas = canvasRef.current;
      const isMobile = window.innerWidth <= 768;
      const simSize = isMobile ? 96 : 192;
      const pointCount = simSize * simSize;

      // Renderer
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
      });
      renderer.setClearColor(0x000000, 1.0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(window.innerWidth, window.innerHeight);

      // Camera
      const camera = new THREE.PerspectiveCamera(
        30,
        window.innerWidth / window.innerHeight,
        0.1,
        1000
      );
      const baseCamPos = new THREE.Vector3(-1.17, 0, 6);
      camera.position.copy(baseCamPos);
      camera.lookAt(0, 0, 0);

      const targetCamPos = baseCamPos.clone();

      // Scene
      const scene = new THREE.Scene();
      const simScene = new THREE.Scene();
      const simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const quadGeom = new THREE.PlaneGeometry(2, 2);

      // Particle Group
      const particleGroup = new THREE.Group();
      particleGroup.position.set(0.343, 0.16, -1);
      const degToRad = Math.PI / 180;
      particleGroup.rotation.set(-28.4 * degToRad, 390 * degToRad, 4.92 * degToRad);
      particleGroup.scale.set(5, 5, 6);
      scene.add(particleGroup);

      // Fluid Simulation Setup
      const fluidSimSize = 128;
      const fluidDyeSize = 256;
      const floatType = THREE.HalfFloatType || THREE.FloatType;

      const createFBO = (w: number, h: number) =>
        new THREE.WebGLRenderTarget(w, h, {
          type: floatType,
          format: THREE.RGBAFormat,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: false,
          stencilBuffer: false,
        });

      let velTargetA = createFBO(fluidSimSize, fluidSimSize);
      let velTargetB = createFBO(fluidSimSize, fluidSimSize);
      let densityTargetA = createFBO(fluidDyeSize, fluidDyeSize);
      let densityTargetB = createFBO(fluidDyeSize, fluidDyeSize);

      // Fluid Splat Shader Material
      const splatMaterial = new THREE.ShaderMaterial({
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uTarget;
          uniform vec2 uPoint;
          uniform vec3 uColor;
          uniform float uRadius;
          uniform float uAspect;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv - uPoint;
            p.x *= uAspect;
            vec3 splat = exp(-dot(p, p) / uRadius) * uColor;
            vec3 base = texture2D(uTarget, vUv).xyz;
            gl_FragColor = vec4(base + splat, 1.0);
          }
        `,
        uniforms: {
          uTarget: { value: null },
          uPoint: { value: new THREE.Vector2() },
          uColor: { value: new THREE.Vector3() },
          uRadius: { value: 0.002 },
          uAspect: { value: 1.0 },
        },
        depthTest: false,
        depthWrite: false,
      });

      // Fluid Advection / Dissipation Material
      const advectMaterial = new THREE.ShaderMaterial({
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uVelocity;
          uniform sampler2D uSource;
          uniform float uDt;
          uniform float uDissipation;
          varying vec2 vUv;
          void main() {
            vec2 coord = vUv - uDt * texture2D(uVelocity, vUv).xy;
            gl_FragColor = uDissipation * texture2D(uSource, coord);
          }
        `,
        uniforms: {
          uVelocity: { value: null },
          uSource: { value: null },
          uDt: { value: 1.0 / 60.0 },
          uDissipation: { value: 0.98 },
        },
        depthTest: false,
        depthWrite: false,
      });

      const fluidQuad = new THREE.Mesh(quadGeom, splatMaterial);
      simScene.add(fluidQuad);

      // Matcap texture generation (soft grey sphere shading)
      const matcapCanvas = document.createElement("canvas");
      matcapCanvas.width = 64;
      matcapCanvas.height = 64;
      const mctx = matcapCanvas.getContext("2d")!;
      const grad = mctx.createRadialGradient(24, 22, 2, 32, 32, 32);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.35, "#cfcfcf");
      grad.addColorStop(0.7, "#606060");
      grad.addColorStop(1, "#0a0a0a");
      mctx.fillStyle = grad;
      mctx.beginPath();
      mctx.arc(32, 32, 31, 0, Math.PI * 2);
      mctx.fill();
      const matcapTexture = new THREE.CanvasTexture(matcapCanvas);

      // Initialize Random and Origin Data
      const posData = new Float32Array(pointCount * 4);
      const randomAttribs = new Float32Array(pointCount * 4);
      const uvAttribs = new Float32Array(pointCount * 3);

      for (let i = 0; i < pointCount; i++) {
        posData[i * 4 + 0] = (Math.random() - 0.5) * 2.0;
        posData[i * 4 + 1] = (Math.random() - 0.5) * 2.0;
        posData[i * 4 + 2] = (Math.random() - 0.5) * 2.0;
        posData[i * 4 + 3] = 1.0;

        randomAttribs[i * 4 + 0] = Math.random();
        randomAttribs[i * 4 + 1] = Math.random();
        randomAttribs[i * 4 + 2] = Math.random();
        randomAttribs[i * 4 + 3] = Math.random();

        const x = (i % simSize) / simSize;
        const y = Math.floor(i / simSize) / simSize;
        uvAttribs[i * 3 + 0] = x;
        uvAttribs[i * 3 + 1] = y;
        uvAttribs[i * 3 + 2] = 0.0;
      }

      const originTexture = new THREE.DataTexture(
        posData,
        simSize,
        simSize,
        THREE.RGBAFormat,
        THREE.FloatType
      );
      originTexture.needsUpdate = true;

      // Ping-pong targets for positions
      let posTargetA = createFBO(simSize, simSize);
      let posTargetB = createFBO(simSize, simSize);

      // Seed initial position FBO
      const seedMaterial = new THREE.ShaderMaterial({
        vertexShader: `void main() { gl_Position = vec4(position, 1.0); }`,
        fragmentShader: `
          uniform sampler2D uTex;
          void main() { gl_FragColor = texture2D(uTex, gl_FragCoord.xy / ${simSize}.0); }
        `,
        uniforms: { uTex: { value: originTexture } },
      });
      const seedQuad = new THREE.Mesh(quadGeom, seedMaterial);
      simScene.add(seedQuad);
      renderer.setRenderTarget(posTargetA);
      renderer.render(simScene, simCamera);
      renderer.setRenderTarget(posTargetB);
      renderer.render(simScene, simCamera);
      simScene.remove(seedQuad);

      // Simulation Material
      const simMaterial = new THREE.ShaderMaterial({
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D currentPos;
          uniform sampler2D originPos;
          uniform float time;
          uniform float HZ;
          uniform sampler2D fluidVelocity;
          uniform sampler2D fluidDensity;
          uniform mat4 uProjectionMatrix;
          uniform mat4 uModelMatrix;
          uniform mat3 uNormalMatrix;
          uniform vec2 resolution;
          varying vec2 vUv;

          vec3 pot(vec3 p, float t) {
            return vec3(
              sin(p.y * 3.0 + t) + cos(p.z * 2.0 - t * 0.7),
              sin(p.z * 3.0 + t * 0.8) + cos(p.x * 2.0 + t),
              sin(p.x * 3.0 - t) + cos(p.y * 2.0 + t * 0.9)
            );
          }

          vec3 curlNoise(vec3 p) {
            float e = 0.01;
            float t = time * 0.5;
            vec3 dx = (pot(p + vec3(e, 0.0, 0.0), t) - pot(p - vec3(e, 0.0, 0.0), t)) / (2.0 * e);
            vec3 dy = (pot(p + vec3(0.0, e, 0.0), t) - pot(p - vec3(0.0, e, 0.0), t)) / (2.0 * e);
            vec3 dz = (pot(p + vec3(0.0, 0.0, e), t) - pot(p - vec3(0.0, 0.0, e), t)) / (2.0 * e);
            vec3 curl = vec3(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
            return normalize(curl + 1e-6);
          }

          vec3 rotateQuat(vec3 v, vec4 q) {
            return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
          }

          float sdfShape(vec3 p) {
            p.z = sqrt(p.z * p.z + 0.0215) - sqrt(0.012);
            p = rotateQuat(p, vec4(0.5, 0.5, 0.5, 0.5));
            float r = length(p);
            if (r > 0.8) return r - 0.7;

            float majorR = 0.42;
            float angle = atan(p.y, p.x);
            float minorR = 0.16 + 0.05 * sin(angle * 3.0 + p.z * 4.0);
            vec2 q = vec2(length(p.xy) - majorR, p.z);
            return length(q) - minorR;
          }

          vec3 sdfNormal(vec3 p) {
            float eps = 0.001;
            return normalize(vec3(
              sdfShape(p + vec3(eps, 0.0, 0.0)) - sdfShape(p - vec3(eps, 0.0, 0.0)),
              sdfShape(p + vec3(0.0, eps, 0.0)) - sdfShape(p - vec3(0.0, eps, 0.0)),
              sdfShape(p + vec3(0.0, 0.0, eps)) - sdfShape(p - vec3(0.0, 0.0, eps))
            ) + 1e-6);
          }

          void main() {
            vec3 pos = texture2D(currentPos, vUv).xyz;
            vec3 origin = texture2D(originPos, vUv).xyz;

            if (length(pos) > 0.7) pos /= 2.0;
            pos += curlNoise(pos * 0.1 + time * 0.05) * 1.0 * 0.0002 * HZ;

            vec3 gradient = sdfNormal(pos);
            float sdf = sdfShape(pos);
            pos += cross(normalize(pos + 1e-5), normalize(gradient + 1e-5)) * 0.0005;
            pos += -gradient * sdf * 0.5;
            pos += (origin - pos) * 0.0002 * HZ;

            vec4 worldPos = uModelMatrix * vec4(pos, 1.0);
            vec4 projPos = uProjectionMatrix * worldPos;
            vec2 screenUV = (projPos.xy / projPos.w) * 0.5 + 0.5;

            if (screenUV.x >= 0.0 && screenUV.x <= 1.0 && screenUV.y >= 0.0 && screenUV.y <= 1.0) {
              vec2 flow2D = texture2D(fluidVelocity, screenUV).xy;
              vec3 flow = uNormalMatrix * vec3(flow2D, 0.0);
              float density = texture2D(fluidDensity, screenUV).r;
              pos += flow * 0.0001 * HZ * 0.4 * density;
            }

            gl_FragColor = vec4(pos, 1.0);
          }
        `,
        uniforms: {
          currentPos: { value: null },
          originPos: { value: originTexture },
          time: { value: 0.0 },
          HZ: { value: 1.0 },
          fluidVelocity: { value: velTargetA.texture },
          fluidDensity: { value: densityTargetA.texture },
          uProjectionMatrix: { value: new THREE.Matrix4() },
          uModelMatrix: { value: new THREE.Matrix4() },
          uNormalMatrix: { value: new THREE.Matrix3() },
          resolution: { value: new THREE.Vector2(simSize, simSize) },
        },
        depthTest: false,
        depthWrite: false,
      });

      const simMesh = new THREE.Mesh(quadGeom, simMaterial);
      simScene.add(simMesh);

      // Points Geometry & Render Material
      const pointsGeom = new THREE.BufferGeometry();
      pointsGeom.setAttribute("position", new THREE.BufferAttribute(uvAttribs, 3));
      pointsGeom.setAttribute("random", new THREE.BufferAttribute(randomAttribs, 4));

      const pointsMaterial = new THREE.ShaderMaterial({
        vertexShader: `
          uniform sampler2D posTexture;
          uniform float DPR;
          uniform float time;
          attribute vec4 random;
          varying vec4 vRandom;
          varying float vScale;
          varying float vDist;

          void main() {
            vRandom = random;
            vec3 pos = texture2D(posTexture, position.xy).xyz;
            pos *= mix(1.0, 1.5, pow(random.y, 150.0));

            vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
            float distToCamera = length(mvPosition.xyz);
            vDist = distToCamera;

            float scale = smoothstep(3.0, 15.0, distToCamera) * mix(0.5, 1.0, random.z);
            vScale = scale;

            gl_PointSize = 0.04 * DPR * 2.0 * scale * (1000.0 / distToCamera);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform sampler2D matcap;
          uniform float time;
          varying vec4 vRandom;
          varying float vScale;
          varying float vDist;

          vec3 blendSoftLight(vec3 base, vec3 blend) {
            return mix(
              2.0 * base * blend + base * base * (1.0 - 2.0 * blend),
              sqrt(base) * (2.0 * blend - 1.0) + 2.0 * base * (1.0 - blend),
              step(0.5, blend)
            );
          }

          vec3 blendOverlay(vec3 base, vec3 blend) {
            return mix(
              2.0 * base * blend,
              1.0 - 2.0 * (1.0 - base) * (1.0 - blend),
              step(0.5, base)
            );
          }

          void main() {
            vec2 coord = gl_PointCoord - 0.5;
            if (length(coord) > 0.5) discard;
            if (vScale < 0.1) discard;

            vec3 grey = vec3(mix(0.0, 0.2, vRandom.x));
            vec3 lavender = vec3(0.6, 0.45, 1.0);
            vec3 baseCol = mix(grey, lavender, pow(vRandom.z, 100.0));

            float sparkle = 0.5 + (0.4 + sin(time * 4.0 + vRandom.y * 20.0)) * pow(vRandom.z, 10.0) * 2.5;
            baseCol *= sparkle;

            float angle = sin(time + vRandom.z * 20.0) * 0.5 + 1.0;
            mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
            vec2 matcapUV = rot * coord + 0.5;
            vec3 matcapCol = texture2D(matcap, matcapUV).rgb;

            vec3 col = blendSoftLight(baseCol, matcapCol) * 0.8 + blendOverlay(baseCol, matcapCol) * 0.2;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        uniforms: {
          posTexture: { value: null },
          DPR: { value: Math.min(window.devicePixelRatio || 1, 2) },
          time: { value: 0.0 },
          matcap: { value: matcapTexture },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: true,
        depthWrite: false,
      });

      const particlePoints = new THREE.Points(pointsGeom, pointsMaterial);
      particleGroup.add(particlePoints);

      // Mouse & Pointer Tracking
      const mouse = {
        x: window.innerWidth * 0.5,
        y: window.innerHeight * 0.5,
        prevX: window.innerWidth * 0.5,
        prevY: window.innerHeight * 0.5,
        normX: 0,
        normY: 0,
        lastTime: performance.now(),
      };

      const onPointerMove = (e: MouseEvent | Touch) => {
        const x = e.clientX;
        const y = e.clientY;
        const now = performance.now();
        const dt = now - mouse.lastTime;
        const dx = x - mouse.prevX;
        const dy = y - mouse.prevY;
        const len = Math.hypot(dx, dy);

        mouse.x = x;
        mouse.y = y;
        mouse.normX = (x / window.innerWidth) * 2 - 1;
        mouse.normY = -(y / window.innerHeight) * 2 + 1;

        if (len > 0.01 && dt > 0) {
          const radiusMap = Math.min(Math.max(len / 5.0, 0.0), 1.0) * 60.0;
          const radius = (radiusMap * 0.6) / 200.0;
          const forceMult = Math.min(Math.max(len / 15.0, 0.0), 1.0) * 10.0;

          fluidQuad.material = splatMaterial;
          splatMaterial.uniforms.uTarget.value = velTargetA.texture;
          splatMaterial.uniforms.uPoint.value.set(
            x / window.innerWidth,
            1.0 - y / window.innerHeight
          );
          splatMaterial.uniforms.uColor.value.set(
            dx * forceMult * 0.05,
            -dy * forceMult * 0.05,
            1.0
          );
          splatMaterial.uniforms.uRadius.value = radius * radius;
          splatMaterial.uniforms.uAspect.value = window.innerWidth / window.innerHeight;

          renderer.setRenderTarget(velTargetB);
          renderer.render(simScene, simCamera);

          let tmpV = velTargetA;
          velTargetA = velTargetB;
          velTargetB = tmpV;

          splatMaterial.uniforms.uTarget.value = densityTargetA.texture;
          splatMaterial.uniforms.uColor.value.set(1.0, 1.0, 1.0);

          renderer.setRenderTarget(densityTargetB);
          renderer.render(simScene, simCamera);

          let tmpD = densityTargetA;
          densityTargetA = densityTargetB;
          densityTargetB = tmpD;
        }

        mouse.prevX = x;
        mouse.prevY = y;
        mouse.lastTime = now;
      };

      const handleMouseMove = (e: MouseEvent) => onPointerMove(e);
      const handleTouchMove = (e: TouchEvent) => {
        if (e.touches.length > 0) onPointerMove(e.touches[0]);
      };

      window.addEventListener("mousemove", handleMouseMove, { passive: true });
      window.addEventListener("touchmove", handleTouchMove, { passive: true });

      const handleResize = () => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        pointsMaterial.uniforms.DPR.value = Math.min(window.devicePixelRatio || 1, 2);
      };
      window.addEventListener("resize", handleResize);

      // Main Loop
      let clock = new THREE.Clock();
      let lastTime = clock.getElapsedTime();

      const animate = () => {
        if (isDisposed) return;
        animationFrameId = requestAnimationFrame(animate);

        const currentTime = clock.getElapsedTime();
        const dt = Math.min(currentTime - lastTime, 0.1);
        lastTime = currentTime;
        const HZ = dt * 60.0;

        // Camera gaze lerp
        targetCamPos.x = baseCamPos.x + mouse.normX * -1.0;
        targetCamPos.y = baseCamPos.y + mouse.normY * 2.0;
        camera.position.lerp(targetCamPos, 0.05);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();

        // Fluid advection
        fluidQuad.material = advectMaterial;
        advectMaterial.uniforms.uDt.value = dt;

        advectMaterial.uniforms.uVelocity.value = velTargetA.texture;
        advectMaterial.uniforms.uSource.value = velTargetA.texture;
        advectMaterial.uniforms.uDissipation.value = 0.98;
        renderer.setRenderTarget(velTargetB);
        renderer.render(simScene, simCamera);
        let tmpV = velTargetA;
        velTargetA = velTargetB;
        velTargetB = tmpV;

        advectMaterial.uniforms.uSource.value = densityTargetA.texture;
        advectMaterial.uniforms.uDissipation.value = 0.97;
        renderer.setRenderTarget(densityTargetB);
        renderer.render(simScene, simCamera);
        let tmpD = densityTargetA;
        densityTargetA = densityTargetB;
        densityTargetB = tmpD;

        // Particle simulation pass
        fluidQuad.material = simMaterial;
        simMaterial.uniforms.currentPos.value = posTargetA.texture;
        simMaterial.uniforms.time.value = currentTime;
        simMaterial.uniforms.HZ.value = HZ;
        simMaterial.uniforms.fluidVelocity.value = velTargetA.texture;
        simMaterial.uniforms.fluidDensity.value = densityTargetA.texture;

        particleGroup.updateMatrixWorld();
        simMaterial.uniforms.uProjectionMatrix.value.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse
        );
        simMaterial.uniforms.uModelMatrix.value.copy(particleGroup.matrixWorld);
        simMaterial.uniforms.uNormalMatrix.value.getNormalMatrix(camera.matrixWorld);

        renderer.setRenderTarget(posTargetB);
        renderer.render(simScene, simCamera);

        let tmpPos = posTargetA;
        posTargetA = posTargetB;
        posTargetB = tmpPos;

        // Render particles
        pointsMaterial.uniforms.posTexture.value = posTargetA.texture;
        pointsMaterial.uniforms.time.value = currentTime;

        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      };

      animate();

      return () => {
        window.removeEventListener("mousemove", handleMouseMove);
        window.removeEventListener("touchmove", handleTouchMove);
        window.removeEventListener("resize", handleResize);
        cancelAnimationFrame(animationFrameId);
        renderer?.dispose();
      };
    };

    let cleanupPromise: Promise<(() => void) | undefined> | null = null;
    const bootTimer = requestAnimationFrame(() => {
      if (!isDisposed) {
        cleanupPromise = initWebGL();
      }
    });

    return () => {
      isDisposed = true;
      cancelAnimationFrame(bootTimer);
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      cleanupPromise?.then((cleanup) => cleanup && cleanup());
    };
  }, []);

  const filteredCards =
    activeChip === "ALL"
      ? NEUROPILOT_CARDS
      : NEUROPILOT_CARDS.filter((c) => c.tag === activeChip || activeChip === "ALL");

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
        backgroundColor: "#000000",
        position: "relative",
        fontFamily: '"SF Mono", "Menlo", "Consolas", "Liberation Mono", monospace',
        color: "#dddddd",
        fontSize: "13px",
        lineHeight: 1.35,
        letterSpacing: "0.02em",
        textTransform: "uppercase",
        userSelect: "none",
      }}
    >
      <style>{`
        :root {
          --accent: #aa88ff;
          --text: #dddddd;
          --muted: #8a8a8a;
          --chip: #1c1c1c;
          --line: #2a2a2a;
        }
        body, html {
          background-color: #000;
          height: 100%;
          overflow: hidden;
          margin: 0;
          padding: 0;
        }
        .ui-text-blend {
          mix-blend-mode: plus-lighter;
        }
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .hide-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .axon-link {
          display: block;
          text-decoration: underline;
          margin: 4px 0;
          color: #dddddd;
          transition: opacity 300ms ease;
          pointer-events: auto;
          cursor: pointer;
        }
        .axon-link:hover {
          opacity: 0.7;
        }
        .card-thumb video {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        @media (max-width: 1100px) {
          .axon-about {
            right: 24px !important;
            width: 320px !important;
          }
        }
        @media (max-width: 760px) {
          .axon-tags, .axon-list {
            display: none !important;
          }
          .axon-about {
            left: 24px !important;
            right: 24px !important;
            bottom: 24px !important;
            top: auto !important;
            transform: none !important;
            width: auto !important;
            text-align: left !important;
          }
          .axon-about p {
            text-align: left !important;
          }
        }
      `}</style>

      {/* Layer 1: Background WebGL Canvas (GPU Particle Cloud + Fluid Simulation) */}
      <canvas
        id="bg"
        ref={canvasRef}
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100vh",
          zIndex: 0,
          display: "block",
        }}
      />

      {/* Layer 2: Thin Monospace UI Layer */}
      <div
        className="ui"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1,
          pointerEvents: "none",
        }}
      >
        {/* Brand: Top 24 Left 24 */}
        <div
          className="brand ui-text-blend"
          style={{
            position: "absolute",
            top: "24px",
            left: "24px",
            display: "flex",
            alignItems: "center",
            gap: "14px",
            pointerEvents: "auto",
            cursor: "pointer",
          }}
          onClick={onEnterGuest}
          title="Click to launch NeuroPilot Instant Workspace"
        >
          {/* 40x40 SVG mark: 18.5px radius circle stroke white 1.6 + 8-point star polygon */}
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
            <circle cx="20" cy="20" r="18.5" stroke="#ffffff" strokeWidth="1.6" />
            <polygon
              points="20,6 23.5,15.5 33,12 25.5,18.5 34,24 24,24.5 24,34 18.5,25.5 12,33 15.5,23.5 6,20 15.5,16.5 12,7 18.5,14.5"
              fill="#ffffff"
            />
          </svg>
          <div>
            <div style={{ fontSize: "20px", fontWeight: "bold", color: "#ffffff", letterSpacing: "0.05em" }}>
              NEUROPILOT
            </div>
            <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "2px" }}>
              Cognitive Workspace // v2.0
            </div>
          </div>
        </div>

        {/* Top Right Action Area: LOGIN Button + Counter */}
        <div
          style={{
            position: "absolute",
            top: "24px",
            right: "24px",
            display: "flex",
            alignItems: "center",
            gap: "12px",
            pointerEvents: "auto",
            zIndex: 10,
          }}
        >
          <button
            onClick={onOpenAuth}
            style={{
              background: "transparent",
              border: "1px solid var(--accent)",
              color: "var(--accent)",
              padding: "9px 18px",
              fontSize: "12px",
              fontWeight: "bold",
              letterSpacing: "0.08em",
              borderRadius: "2px",
              cursor: "pointer",
              fontFamily: "inherit",
              textTransform: "uppercase",
              transition: "all 250ms ease",
              pointerEvents: "auto",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--accent)";
              e.currentTarget.style.color = "#000000";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = "var(--accent)";
            }}
            title="Sign in / Register"
          >
            LOGIN
          </button>

          <div
            className="counter"
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "50%",
              border: "1px solid var(--line)",
              backgroundColor: "#0a0a0a",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "13px",
              fontWeight: "bold",
              color: "#ffffff",
              cursor: "pointer",
            }}
            onClick={onOpenAuth}
            title="Sign in / Register Account"
          >
            09
          </div>
        </div>

        {/* Tags: Top 120 Left 24 Width 320 */}
        <div
          className="tags axon-tags"
          style={{
            position: "absolute",
            top: "120px",
            left: "24px",
            width: "320px",
            display: "flex",
            flexWrap: "wrap",
            gap: "6px",
            pointerEvents: "auto",
          }}
        >
          {NEUROPILOT_TAG_CHIPS.map((chip) => {
            const isActive = activeChip === chip;
            return (
              <button
                key={chip}
                onClick={() => setActiveChip(chip)}
                style={{
                  background: isActive ? "#e6e6e6" : "var(--chip)",
                  color: isActive ? "#000000" : "#cfcfcf",
                  padding: "5px 9px",
                  fontSize: "11px",
                  border: "none",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  textTransform: "uppercase",
                  letterSpacing: "0.02em",
                  borderRadius: "2px",
                  transition: "background 200ms ease, color 200ms ease",
                }}
              >
                {chip}
              </button>
            );
          })}
        </div>

        {/* Card List: Top 250 Left 24 Bottom 0 Width 320 */}
        <div
          className="list axon-list hide-scrollbar"
          style={{
            position: "absolute",
            top: "250px",
            left: "24px",
            bottom: "0px",
            width: "320px",
            overflowY: "auto",
            pointerEvents: "auto",
            paddingBottom: "40px",
          }}
        >
          {filteredCards.map((card) => (
            <div
              key={card.id}
              className="card"
              onClick={onEnterGuest}
              title={`Launch NeuroPilot Workspace — ${card.title}`}
              style={{
                padding: "18px 0",
                borderTop: "1px solid var(--line)",
                cursor: "pointer",
              }}
            >
              <div
                className="thumb card-thumb"
                style={{
                  height: "152px",
                  borderRadius: "4px",
                  background: "linear-gradient(145deg, rgba(11,15,28,0.95) 0%, rgba(18,22,38,0.92) 100%)",
                  border: `1px solid ${card.accent}44`,
                  padding: "12px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  boxSizing: "border-box",
                  overflow: "hidden",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span
                    style={{
                      fontSize: "9px",
                      fontWeight: "bold",
                      color: card.accent,
                      border: `1px solid ${card.accent}66`,
                      background: `${card.accent}18`,
                      padding: "2px 6px",
                      borderRadius: "2px",
                      letterSpacing: "0.06em",
                    }}
                  >
                    {card.badge}
                  </span>
                  <span style={{ fontSize: "9px", color: "#64748b" }}>NEUROPILOT // V2</span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {card.rows.map((r, rIdx) => (
                    <div
                      key={rIdx}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        background: "rgba(255,255,255,0.03)",
                        border: "1px solid rgba(255,255,255,0.06)",
                        borderRadius: "3px",
                        padding: "4px 8px",
                        fontSize: "10px",
                      }}
                    >
                      <span style={{ color: "#94a3b8" }}>{r.label}</span>
                      <span style={{ color: r.tone || "#e2e8f0", fontWeight: "bold", textTransform: "none" }}>
                        {r.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div
                className="meta"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "16px",
                  marginTop: "10px",
                  fontSize: "12px",
                }}
              >
                <div
                  style={{
                    color: "#ffffff",
                    whiteSpace: "pre-line",
                  }}
                >
                  {card.title}
                </div>
                <div
                  style={{
                    color: "var(--muted)",
                    textAlign: "right",
                    whiteSpace: "pre-line",
                  }}
                >
                  {card.desc}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Text column: Right 48 Top 92px Width 410 */}
        <div
          className="about axon-about hide-scrollbar"
          style={{
            position: "absolute",
            right: "48px",
            top: "92px",
            maxHeight: "calc(100vh - 116px)",
            overflowY: "auto",
            width: "410px",
            pointerEvents: "auto",
            background: "rgba(7, 9, 18, 0.84)",
            backdropFilter: "blur(10px)",
            border: "1px solid rgba(170, 136, 255, 0.24)",
            borderRadius: "6px",
            padding: "22px",
            boxSizing: "border-box",
          }}
        >
          {/* [info] */}
          <div style={{ marginBottom: "1.6em" }}>
            <h2
              style={{
                fontSize: "13px",
                color: "var(--accent)",
                marginBottom: "0.7em",
                fontWeight: "bold",
              }}
            >
              [PROJECT OVERVIEW]
            </h2>
            <p
              style={{
                textAlign: "left",
                marginBottom: "0.6em",
                color: "var(--text)",
              }}
            >
              NeuroPilot v2.0 is a FastAPI + React + TypeScript AI workspace built for grounded research, multi-agent execution, and private multi-model workflows.
            </p>
          </div>

          {/* [aims] */}
          <div style={{ marginBottom: "1.6em" }}>
            <h2
              style={{
                fontSize: "13px",
                color: "var(--accent)",
                marginBottom: "0.7em",
                fontWeight: "bold",
              }}
            >
              [CORE ARCHITECTURE]
            </h2>
            <p
              style={{
                textAlign: "left",
                marginBottom: "0.7em",
                color: "var(--text)",
              }}
            >
              Integrates Gemini 3.5 / 3.1 automatic model failover, 9-intent query routing, branching chat history with rewind, and real SQLite token &amp; INR cost telemetry.
            </p>
            <p
              style={{
                textAlign: "left",
                marginBottom: "0em",
                color: "var(--text)",
              }}
            >
              Includes a 10-second isolated Python code sandbox, auto-graded learning quizzes, human-approved task automation, and CineSage structured schema extraction.
            </p>
          </div>

          {/* [exploring] */}
          <div style={{ marginBottom: "1.6em" }}>
            <h2
              style={{
                fontSize: "13px",
                color: "var(--accent)",
                marginBottom: "0.7em",
                fontWeight: "bold",
              }}
            >
              [WORKSPACE MODULES]
            </h2>
            <ul
              style={{
                listStyle: "none",
                padding: 0,
                margin: 0,
                color: "var(--text)",
                lineHeight: "1.65",
              }}
            >
              <li>• Hybrid RAG (ChromaDB + BM25 RRF) &amp; Diff Matrix</li>
              <li>• 5-Agent LangGraph Pipeline &amp; Self-Verifier</li>
              <li>• 10-Language Voice Input + Model Council Judge</li>
              <li>• Ephemeral PII Privacy Shield &amp; Memory Cards</li>
            </ul>
          </div>

          {/* [connect] */}
          <div style={{ marginBottom: "0em", pointerEvents: "auto" }}>
            <h2
              style={{
                fontSize: "13px",
                color: "var(--accent)",
                marginBottom: "0.8em",
                fontWeight: "bold",
              }}
            >
              [LAUNCH WORKSPACE]
            </h2>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "12px" }}>
              <button
                onClick={onEnterGuest}
                style={{
                  background: "var(--accent)",
                  color: "#000000",
                  fontWeight: "bold",
                  padding: "10px 18px",
                  fontSize: "11px",
                  letterSpacing: "0.08em",
                  border: "none",
                  borderRadius: "2px",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  textTransform: "uppercase",
                  transition: "opacity 200ms ease",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.85")}
                onMouseLeave={(e) => (e.currentTarget.style.opacity = "1.0")}
                title="Enter NeuroPilot Demo Workspace"
              >
                ENTER WORKSPACE
              </button>
              <button
                onClick={onOpenAuth}
                style={{
                  background: "transparent",
                  color: "#ffffff",
                  fontWeight: "bold",
                  padding: "10px 16px",
                  fontSize: "11px",
                  letterSpacing: "0.08em",
                  border: "1px solid rgba(255,255,255,0.28)",
                  borderRadius: "2px",
                  cursor: "pointer",
                  fontFamily: "inherit",
                  textTransform: "uppercase",
                  transition: "border-color 200ms ease",
                }}
                title="Sign In or Create Account"
              >
                SIGN IN / SIGN UP
              </button>
            </div>
            <div style={{ fontSize: "11px", color: "var(--muted)" }}>
              FASTAPI :8000 · REACT VITE :5173 · 09 MODULES READY
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
