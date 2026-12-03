import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Float,
  Lightformer,
  Sparkles,
  useGLTF,
  useProgress
} from "@react-three/drei";

/**
 * Generates procedural PBR normal/bump & roughness maps on offscreen canvases
 * so the GLB jacket surfaces display realistic wool twill weave and leather grain.
 */
function createFabricTextures() {
  // 1. Twill Wool Weave Bump/Roughness Map
  const woolCanvas = document.createElement("canvas");
  woolCanvas.width = 256;
  woolCanvas.height = 256;
  const wCtx = woolCanvas.getContext("2d");
  wCtx.fillStyle = "#808080";
  wCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const diag = ((x + y) / 4) % 4;
      const shade = diag < 2 ? 152 : 104;
      const jitter = ((x * 13 + y * 29) % 18) - 9;
      const v = Math.max(0, Math.min(255, shade + jitter));
      wCtx.fillStyle = `rgb(${v},${v},${v})`;
      wCtx.fillRect(x, y, 4, 4);
    }
  }

  const woolMap = new THREE.CanvasTexture(woolCanvas);
  woolMap.wrapS = THREE.RepeatWrapping;
  woolMap.wrapT = THREE.RepeatWrapping;
  woolMap.repeat.set(14, 14);

  // 2. Pebbled Full-Grain Leather Bump Map
  const leatherCanvas = document.createElement("canvas");
  leatherCanvas.width = 256;
  leatherCanvas.height = 256;
  const lCtx = leatherCanvas.getContext("2d");
  lCtx.fillStyle = "#7d7d7d";
  lCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 3600; i++) {
    const px = (i * 73) % 256;
    const py = (i * 137) % 256;
    const r = 1.2 + ((i * 17) % 10) * 0.16;
    const tone = i % 2 === 0 ? 156 : 102;
    lCtx.fillStyle = `rgba(${tone},${tone},${tone},0.55)`;
    lCtx.beginPath();
    lCtx.arc(px, py, r, 0, Math.PI * 2);
    lCtx.fill();
  }

  const leatherMap = new THREE.CanvasTexture(leatherCanvas);
  leatherMap.wrapS = THREE.RepeatWrapping;
  leatherMap.wrapT = THREE.RepeatWrapping;
  leatherMap.repeat.set(8, 8);

  // 3. Ribbed Knit Bump Map
  const ribCanvas = document.createElement("canvas");
  ribCanvas.width = 128;
  ribCanvas.height = 128;
  const rCtx = ribCanvas.getContext("2d");
  for (let x = 0; x < 128; x += 4) {
    rCtx.fillStyle = x % 8 === 0 ? "#b8b8b8" : "#5c5c5c";
    rCtx.fillRect(x, 0, 4, 128);
  }
  const ribMap = new THREE.CanvasTexture(ribCanvas);
  ribMap.wrapS = THREE.RepeatWrapping;
  ribMap.wrapT = THREE.RepeatWrapping;
  ribMap.repeat.set(10, 4);

  return { woolMap, leatherMap, ribMap };
}

function JacketModel({ pointerRef, onReady }) {
  const { scene } = useGLTF("assets/jacket.glb");
  const groupRef = useRef();
  const spinYRef = useRef(0);
  const { viewport } = useThree();

  useEffect(() => {
    if (onReady) onReady();
  }, [onReady]);

  const textures = useMemo(() => createFabricTextures(), []);

  const jacketScene = useMemo(() => {
    const cloned = scene.clone(true);
    cloned.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;

      if (obj.material) {
        obj.material = obj.material.clone();
        const matName = obj.material.name || "";

        if (matName.includes("Wool")) {
          obj.material.bumpMap = textures.woolMap;
          obj.material.bumpScale = 0.014;
          obj.material.roughnessMap = textures.woolMap;
          obj.material.roughness = 0.78;
          obj.material.envMapIntensity = 0.9;
        } else if (matName.includes("Leather")) {
          obj.material.bumpMap = textures.leatherMap;
          obj.material.bumpScale = 0.012;
          obj.material.roughness = 0.32;
          obj.material.metalness = 0.14;
          obj.material.envMapIntensity = 1.35;
        } else if (matName.includes("RibKnit")) {
          obj.material.bumpMap = textures.ribMap;
          obj.material.bumpScale = 0.016;
          obj.material.roughness = 0.9;
        } else if (matName.includes("Brass")) {
          obj.material.roughness = 0.2;
          obj.material.metalness = 0.94;
          obj.material.envMapIntensity = 1.8;
        } else if (matName.includes("Trim")) {
          obj.material.roughness = 0.5;
          obj.material.metalness = 0.22;
        }
        obj.material.needsUpdate = true;
      }
    });
    return cloned;
  }, [scene, textures]);

  // Responsive scale so the centered jacket fits desktop, tablet & mobile cleanly
  const responsiveScale = useMemo(() => {
    if (viewport.width < 2.7) return 0.94;
    if (viewport.width < 3.6) return 1.08;
    if (viewport.width < 5.2) return 1.2;
    return 1.34;
  }, [viewport.width]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const clampedDelta = Math.min(delta, 0.05);
    // Smooth continuous 360-degree Y-axis rotation at 60 FPS
    spinYRef.current += clampedDelta * 0.45;

    const px = pointerRef.current.x;
    const py = pointerRef.current.y;

    // Gentle cursor-following tilt & subtle parallax offset
    const targetRotX = -py * 0.16;
    const targetRotZ = -px * 0.08;
    const targetPosX = px * 0.14;
    const floatY = Math.sin(state.clock.elapsedTime * 1.45) * 0.055;

    group.rotation.y = spinYRef.current + px * 0.22;
    group.rotation.x = THREE.MathUtils.lerp(group.rotation.x, targetRotX, 0.08);
    group.rotation.z = THREE.MathUtils.lerp(group.rotation.z, targetRotZ, 0.08);
    group.position.x = THREE.MathUtils.lerp(group.position.x, targetPosX, 0.08);
    group.position.y = floatY + 0.02;
  });

  return (
    <Float speed={1.2} rotationIntensity={0.05} floatIntensity={0.18}>
      <group ref={groupRef} scale={responsiveScale}>
        <primitive object={jacketScene} />
      </group>
    </Float>
  );
}

function StudioLighting() {
  return (
    <>
      <ambientLight intensity={0.38} color="#f5efe6" />
      <spotLight
        position={[3.2, 4.2, 4.5]}
        angle={0.42}
        penumbra={0.85}
        intensity={48}
        color="#fff4e4"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-3.5, 2.2, -2.5]} intensity={1.7} color="#d94e1f" />
      <directionalLight position={[2.8, 1.4, -3.2]} intensity={1.5} color="#c8922b" />
      <pointLight position={[0, 0.6, -2.1]} intensity={8} color="#f0b673" distance={6} />

      <Environment resolution={256}>
        <Lightformer
          form="rect"
          intensity={2.8}
          color="#fff7ea"
          position={[0, 4, 2]}
          rotation={[Math.PI / 2.6, 0, 0]}
          scale={[6, 3, 1]}
        />
        <Lightformer
          form="rect"
          intensity={2.1}
          color="#ffd7a3"
          position={[-4, 1.5, 2]}
          rotation={[0, Math.PI / 3, 0]}
          scale={[4, 4, 1]}
        />
        <Lightformer
          form="ring"
          intensity={2.4}
          color="#d94e1f"
          position={[0, 0.4, -4]}
          scale={[3.5, 3.5, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.5}
          color="#b8cce0"
          position={[4, 1, 2]}
          rotation={[0, -Math.PI / 3, 0]}
          scale={[4, 4, 1]}
        />
      </Environment>

      <ContactShadows
        position={[0, -1.08, 0]}
        opacity={0.68}
        scale={4.5}
        blur={2.4}
        far={2.2}
        color="#000000"
      />

      <Sparkles
        count={26}
        scale={[3.8, 2.8, 2.2]}
        size={1.6}
        speed={0.22}
        opacity={0.35}
        color="#e5b869"
      />
    </>
  );
}

function ModelLoaderOverlay({ visible }) {
  const { progress } = useProgress();
  if (!visible) return null;

  return (
    <div className="hero3d-loader" role="status" aria-label="Loading 3D Jacket">
      <div className="loader-ring">
        <div className="loader-ring-inner"></div>
      </div>
      <span className="loader-label">
        PREPARING 3D ATELIER MODEL &bull; {Math.round(progress || 40)}%
      </span>
    </div>
  );
}

class CanvasErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="hero3d-fallback">
          <span>Interactive 3D Atelier View requires WebGL</span>
        </div>
      );
    }
    return this.props.children;
  }
}

function FashionHero3D() {
  const pointerRef = useRef({ x: 0, y: 0 });
  const [modelLoaded, setModelLoaded] = useState(false);

  const handlePointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerRef.current.x = Math.max(-1, Math.min(1, nx));
    pointerRef.current.y = Math.max(-1, Math.min(1, ny));
  };

  const handlePointerLeave = () => {
    pointerRef.current.x = 0;
    pointerRef.current.y = 0;
  };

  const scrollToTarget = (selector, category) => {
    if (category && window.setStoreCategory) {
      window.setStoreCategory(category);
    }
    const target = document.querySelector(selector);
    if (target) {
      target.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div
      className="fashion-hero-3d"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {/* Subtle Glowing Halo Directly Behind the Centered 3D Jacket */}
      <div className="hero3d-backlight" aria-hidden="true"></div>
      <div className="hero3d-vignette" aria-hidden="true"></div>

      {/* Loading Indicator while GLB & Shaders Initialize */}
      <ModelLoaderOverlay visible={!modelLoaded} />

      {/* Centered 3D Three.js + React Three Fiber Canvas */}
      <div className="hero3d-canvas-wrap">
        <CanvasErrorBoundary>
          <Canvas
            shadows
            dpr={[1, 2]}
            camera={{ position: [0, 0.08, 3.35], fov: 38 }}
            gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
          >
            <StudioLighting />
            <Suspense fallback={null}>
              <JacketModel pointerRef={pointerRef} onReady={() => setModelLoaded(true)} />
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      </div>

      {/* Luxury Editorial Overlay Framing the Centered 3D Jacket */}
      <div className="container hero3d-overlay">
        <div className="hero3d-top-bar">
          <div className="hero3d-kicker">
            <span className="dot"></span>
            INDIAN SUPER SALE &bull; LUXURY OUTERWEAR &amp; LIFESTYLE
          </div>
          <div className="hero3d-specs" aria-hidden="true">
            <span>360° REAL-TIME 3D</span>
            <span>&bull;</span>
            <span>WOOL &amp; FULL-GRAIN TRIM</span>
          </div>
        </div>

        <div className="hero3d-center-copy">
          <h1 className="hero3d-headline">
            WEAR YOUR <span>STYLE</span>
          </h1>
          <p className="hero3d-subtitle">
            Discover the perfect blend of comfort, quality and style.
          </p>
        </div>

        <div className="hero3d-bottom-bar">
          <div className="hero3d-cta-group">
            <button
              type="button"
              className="btn-lux btn-lux-primary"
              onClick={() => scrollToTarget("#collectionsSpotlight", "all")}
            >
              EXPLORE COLLECTION <span aria-hidden="true">&rarr;</span>
            </button>
            <button
              type="button"
              className="btn-lux btn-lux-outline"
              onClick={() => scrollToTarget("#catalog", "all")}
            >
              SHOP NOW
            </button>
          </div>

          <div className="hero3d-stats">
            <div>
              <strong>50,000+</strong>
              <span>Happy Indian Homes</span>
            </div>
            <div>
              <strong>Up to 55%</strong>
              <span>Super Sale Savings</span>
            </div>
            <div>
              <strong>COD + UPI</strong>
              <span>Pan-India Express</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

useGLTF.preload("assets/jacket.glb");

const mountEl = document.getElementById("hero3dRoot");
if (mountEl) {
  createRoot(mountEl).render(<FashionHero3D />);
}
