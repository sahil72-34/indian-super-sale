import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Polyfill FileReader for Three.js GLTFExporter binary mode in Node.js
if (typeof globalThis.FileReader === "undefined") {
  globalThis.FileReader = class FileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (this.onloadend) this.onloadend({ target: this });
        if (this.onload) this.onload({ target: this });
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString("base64");
        this.result = `data:${blob.type || "application/octet-stream"};base64,${b64}`;
        if (this.onloadend) this.onloadend({ target: this });
        if (this.onload) this.onload({ target: this });
      });
    }
  };
}

/**
 * Generates an anatomical parametric torso shell with front zipper split,
 * chest contour, tapered waist, and sloped shoulders.
 */
function createTorsoGeometry() {
  const segU = 72;
  const segV = 44;
  const positions = [];
  const uvs = [];
  const indices = [];

  // u goes from 0.025 (right of front zipper) to 2*PI - 0.025 (left of front zipper)
  const gap = 0.024;
  const uStart = gap;
  const uEnd = Math.PI * 2 - gap;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = hem (-0.58), 1 = shoulder/neck (+0.60)
    const yBase = -0.58 + v * 1.18;

    // Anatomical width (rx) and depth (rz)
    const waistDip = Math.exp(-Math.pow((v - 0.34) / 0.24, 2));
    const chestFull = Math.exp(-Math.pow((v - 0.72) / 0.24, 2));
    const topTaper = v > 0.85 ? (v - 0.85) / 0.15 : 0;

    let rx = 0.39 - 0.045 * waistDip + 0.065 * chestFull - 0.17 * Math.pow(topTaper, 1.35);
    let rz = 0.21 - 0.02 * waistDip + 0.048 * chestFull - 0.08 * Math.pow(topTaper, 1.35);

    for (let iu = 0; iu <= segU; iu++) {
      const tu = iu / segU;
      const angle = uStart + tu * (uEnd - uStart); // 0 = +Z front center
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);

      // Slight squaring of chest/back vs circular sides
      const superFactor = 1 + 0.04 * Math.cos(4 * angle);
      let x = sinA * rx * superFactor;
      let z = cosA * rz * superFactor;

      // Subtle front chest projection & back shoulder-blade curve
      if (cosA > 0) {
        z += 0.024 * chestFull * Math.pow(cosA, 1.5);
      } else {
        z -= 0.015 * chestFull * Math.pow(-cosA, 1.4);
      }

      // Shoulder slope downward toward sides and neck scoop in front
      let y = yBase;
      if (v > 0.78) {
        const shoulderBlend = (v - 0.78) / 0.22;
        const sideDrop = Math.pow(Math.abs(sinA), 1.6) * 0.12 * shoulderBlend;
        const frontScoop = cosA > 0.3 ? Math.pow((cosA - 0.3) / 0.7, 1.5) * 0.11 * shoulderBlend : 0;
        y -= sideDrop + frontScoop;
      }

      // Subtle panel seam relief along front princess seams and back yoke
      const seamFront = Math.exp(-Math.pow((Math.abs(sinA) - 0.45) / 0.035, 2)) * (cosA > 0 ? 1 : 0);
      const backYoke = Math.exp(-Math.pow((v - 0.78) / 0.018, 2)) * (cosA < -0.2 ? 1 : 0);
      const relief = 0.004 * (seamFront + backYoke);
      x += sinA * relief;
      z += cosA * relief;

      positions.push(x, y, z);
      uvs.push(tu * 2.0, v * 1.5);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an inner shell/lining slightly inset from torso so front opening has thickness.
 */
function createInnerLiningGeometry() {
  const outer = createTorsoGeometry();
  const pos = outer.attributes.position;
  const norm = outer.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) - norm.getX(i) * 0.018,
      pos.getY(i) - norm.getY(i) * 0.006,
      pos.getZ(i) - norm.getZ(i) * 0.018
    );
  }
  // Flip winding for inside faces
  const idx = outer.getIndex();
  for (let i = 0; i < idx.count; i += 3) {
    const tmp = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, tmp);
  }
  outer.computeVertexNormals();
  return outer;
}

/**
 * Generates ribbed knit waist hem with vertical ridge corrugations.
 */
function createWaistRibGeometry() {
  const segU = 96;
  const segV = 12;
  const positions = [];
  const uvs = [];
  const indices = [];
  const gap = 0.022;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const y = -0.71 + v * 0.14;
    const barrel = Math.sin(v * Math.PI) * 0.01;
    const rx = 0.376 + barrel;
    const rz = 0.204 + barrel;

    for (let iu = 0; iu <= segU; iu++) {
      const tu = iu / segU;
      const angle = gap + tu * (Math.PI * 2 - gap * 2);
      const rib = Math.sin(tu * Math.PI * 56) * 0.0045;
      const superFactor = 1 + 0.04 * Math.cos(4 * angle);
      const x = Math.sin(angle) * (rx * superFactor + rib);
      const z = Math.cos(angle) * (rz * superFactor + rib);
      positions.push(x, y, z);
      uvs.push(tu * 4, v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates contoured stand/bomber collar wrapping the neck opening.
 */
function createCollarGeometry() {
  const segU = 72;
  const segV = 14;
  const positions = [];
  const uvs = [];
  const indices = [];
  const gap = 0.04;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const flare = Math.sin(v * Math.PI * 0.85) * 0.016;
    const rx = 0.195 + flare;
    const rz = 0.155 + flare;

    for (let iu = 0; iu <= segU; iu++) {
      const tu = iu / segU;
      const angle = gap + tu * (Math.PI * 2 - gap * 2);
      const cosA = Math.cos(angle);
      const frontDrop = cosA > 0 ? cosA * 0.085 : 0;
      const rib = Math.sin(tu * Math.PI * 44) * 0.003;
      const y = 0.56 - frontDrop + v * (0.145 - frontDrop * 0.25);
      const x = Math.sin(angle) * (rx + rib);
      const z = cosA * (rz + rib);
      positions.push(x, y, z);
      uvs.push(tu * 3, v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a tailored, articulated sleeve (side = +1 right, -1 left) with natural elbow bend
 * and subtle fabric creases, plus matching ribbed wrist cuff.
 */
function createSleeveAndCuff(side) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.34, 0.44, -0.01),
    new THREE.Vector3(side * 0.48, 0.30, 0.01),
    new THREE.Vector3(side * 0.57, 0.03, 0.06),
    new THREE.Vector3(side * 0.62, -0.24, 0.15),
    new THREE.Vector3(side * 0.65, -0.44, 0.22)
  ]);

  const segT = 36;
  const segR = 32;
  const frames = curve.computeFrenetFrames(segT, false);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let it = 0; it <= segT; it++) {
    const t = it / segT;
    const center = curve.getPointAt(t);
    const N = frames.normals[it];
    const B = frames.binormals[it];

    // Radius tapers from shoulder cap to wrist, slight muscle fullness
    const shoulderCap = Math.exp(-Math.pow(t / 0.22, 2)) * 0.025;
    const baseR = 0.145 - 0.048 * t + shoulderCap;
    const elbowCrease = Math.exp(-Math.pow((t - 0.52) / 0.06, 2)) * 0.006;

    for (let ir = 0; ir <= segR; ir++) {
      const tr = ir / segR;
      const theta = tr * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Slight anatomical oval + subtle elbow wrinkle
      const r = baseR + elbowCrease * Math.sin(theta * 3 + t * 20);
      const nx = cosT * r * 1.04;
      const ny = sinT * r * 0.94;

      const px = center.x + N.x * nx + B.x * ny;
      const py = center.y + N.y * nx + B.y * ny;
      const pz = center.z + N.z * nx + B.z * ny;

      positions.push(px, py, pz);
      uvs.push(tr * 2, t * 2);
    }
  }

  const stride = segR + 1;
  for (let it = 0; it < segT; it++) {
    for (let ir = 0; ir < segR; ir++) {
      const a = it * stride + ir;
      const b = a + 1;
      const c = (it + 1) * stride + ir;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const sleeveGeo = new THREE.BufferGeometry();
  sleeveGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  sleeveGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  sleeveGeo.setIndex(indices);
  sleeveGeo.computeVertexNormals();

  // Ribbed Wrist Cuff extending from sleeve end
  const cuffCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.648, -0.43, 0.215),
    new THREE.Vector3(side * 0.672, -0.53, 0.255)
  ]);
  const cuffFrames = cuffCurve.computeFrenetFrames(10, false);
  const cPos = [];
  const cUvs = [];
  const cIdx = [];
  const cSegT = 10;
  const cSegR = 40;

  for (let it = 0; it <= cSegT; it++) {
    const t = it / cSegT;
    const center = cuffCurve.getPointAt(t);
    const N = cuffFrames.normals[it];
    const B = cuffFrames.binormals[it];
    const baseR = 0.095 - 0.008 * t + Math.sin(t * Math.PI) * 0.004;

    for (let ir = 0; ir <= cSegR; ir++) {
      const tr = ir / cSegR;
      const theta = tr * Math.PI * 2;
      const rib = Math.sin(tr * Math.PI * 36) * 0.003;
      const r = baseR + rib;
      const nx = Math.cos(theta) * r;
      const ny = Math.sin(theta) * r;
      cPos.push(
        center.x + N.x * nx + B.x * ny,
        center.y + N.y * nx + B.y * ny,
        center.z + N.z * nx + B.z * ny
      );
      cUvs.push(tr * 3, t);
    }
  }

  const cStride = cSegR + 1;
  for (let it = 0; it < cSegT; it++) {
    for (let ir = 0; ir < cSegR; ir++) {
      const a = it * cStride + ir;
      const b = a + 1;
      const c = (it + 1) * cStride + ir;
      const d = c + 1;
      cIdx.push(a, b, d, a, d, c);
    }
  }

  const cuffGeo = new THREE.BufferGeometry();
  cuffGeo.setAttribute("position", new THREE.Float32BufferAttribute(cPos, 3));
  cuffGeo.setAttribute("uv", new THREE.Float32BufferAttribute(cUvs, 2));
  cuffGeo.setIndex(cIdx);
  cuffGeo.computeVertexNormals();

  return { sleeveGeo, cuffGeo };
}

/**
 * Helper to create a surface-hugging curve along the torso front/shoulders.
 */
function buildStitchAndTrim() {
  const stitchGeos = [];
  const metalGeos = [];

  // Zipper teeth along front center (+Z)
  for (let i = 0; i < 42; i++) {
    const t = i / 41;
    const y = -0.68 + t * 1.19;
    // Match torso surface z at angle=0
    const v = (y + 0.58) / 1.18;
    let z = 0.22;
    if (v >= 0 && v <= 1) {
      const waistDip = Math.exp(-Math.pow((v - 0.34) / 0.24, 2));
      const chestFull = Math.exp(-Math.pow((v - 0.72) / 0.24, 2));
      const topTaper = v > 0.85 ? (v - 0.85) / 0.15 : 0;
      const rz = 0.21 - 0.02 * waistDip + 0.048 * chestFull - 0.08 * Math.pow(topTaper, 1.35);
      z = rz * 1.04 + 0.024 * chestFull + 0.004;
    } else {
      z = 0.218;
    }

    const tooth = new THREE.BoxGeometry(0.016, 0.014, 0.014);
    tooth.translate(0, y, z);
    metalGeos.push(tooth);
  }

  // Zipper Slider & Pull Tab near upper chest
  const sliderBody = new THREE.BoxGeometry(0.028, 0.036, 0.022);
  sliderBody.translate(0, 0.33, 0.285);
  metalGeos.push(sliderBody);

  const pullTab = new THREE.BoxGeometry(0.016, 0.052, 0.008);
  pullTab.rotateX(0.28);
  pullTab.translate(0, 0.295, 0.304);
  metalGeos.push(pullTab);

  // Snap buttons on hem & collar placket
  const buttonY = [-0.63, 0.53];
  buttonY.forEach((by, idx) => {
    const bz = idx === 0 ? 0.218 : 0.205;
    [-0.032, 0.032].forEach((bx) => {
      const stud = new THREE.CylinderGeometry(0.013, 0.013, 0.01, 20);
      stud.rotateX(Math.PI / 2);
      stud.translate(bx, by, bz);
      metalGeos.push(stud);
    });
  });

  // Angled Welt Pocket Trims (Left & Right)
  [-1, 1].forEach((side) => {
    const welt = new THREE.BoxGeometry(0.022, 0.21, 0.018);
    welt.rotateZ(side * 0.22);
    welt.rotateY(side * 0.42);
    welt.translate(side * 0.22, -0.26, 0.185);
    stitchGeos.push(welt);

    // Metallic pocket zipper accent
    const pZip = new THREE.BoxGeometry(0.009, 0.17, 0.01);
    pZip.rotateZ(side * 0.22);
    pZip.rotateY(side * 0.42);
    pZip.translate(side * 0.224, -0.26, 0.193);
    metalGeos.push(pZip);

    // Shoulder seam piping
    const shoulderCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.15, 0.56, 0.01),
      new THREE.Vector3(side * 0.27, 0.52, 0.0),
      new THREE.Vector3(side * 0.37, 0.46, -0.01)
    ]);
    stitchGeos.push(new THREE.TubeGeometry(shoulderCurve, 16, 0.0055, 8, false));

    // Front vertical stitching lines beside zipper
    const placketCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.036, -0.68, 0.215),
      new THREE.Vector3(side * 0.036, -0.20, 0.205),
      new THREE.Vector3(side * 0.036, 0.24, 0.278),
      new THREE.Vector3(side * 0.042, 0.49, 0.205)
    ]);
    stitchGeos.push(new THREE.TubeGeometry(placketCurve, 24, 0.004, 8, false));
  });

  return {
    metalGeometry: mergeGeometries(metalGeos),
    trimGeometry: mergeGeometries(stitchGeos)
  };
}

async function generateJacketGLB() {
  const scene = new THREE.Scene();
  const jacketGroup = new THREE.Group();
  jacketGroup.name = "LuxuryBomberJacket";

  // Named PBR Materials (enhanced with micro-textures at runtime in Hero3D.jsx)
  const bodyMat = new THREE.MeshStandardMaterial({
    name: "JacketBodyWool",
    color: new THREE.Color("#16181d"),
    roughness: 0.72,
    metalness: 0.06
  });

  const sleeveMat = new THREE.MeshStandardMaterial({
    name: "JacketSleeveLeather",
    color: new THREE.Color("#101114"),
    roughness: 0.34,
    metalness: 0.12
  });

  const ribMat = new THREE.MeshStandardMaterial({
    name: "JacketRibKnit",
    color: new THREE.Color("#1c1a17"),
    roughness: 0.88,
    metalness: 0.02
  });

  const liningMat = new THREE.MeshStandardMaterial({
    name: "JacketInnerLining",
    color: new THREE.Color("#3b1e14"),
    roughness: 0.42,
    metalness: 0.15
  });

  const metalMat = new THREE.MeshStandardMaterial({
    name: "JacketBrassHardware",
    color: new THREE.Color("#d4a448"),
    roughness: 0.24,
    metalness: 0.92
  });

  const stitchMat = new THREE.MeshStandardMaterial({
    name: "JacketContrastTrim",
    color: new THREE.Color("#9e7a3a"),
    roughness: 0.55,
    metalness: 0.18
  });

  const torsoMesh = new THREE.Mesh(createTorsoGeometry(), bodyMat);
  torsoMesh.name = "TorsoShell";
  jacketGroup.add(torsoMesh);

  const liningMesh = new THREE.Mesh(createInnerLiningGeometry(), liningMat);
  liningMesh.name = "InnerLining";
  jacketGroup.add(liningMesh);

  const waistRibMesh = new THREE.Mesh(createWaistRibGeometry(), ribMat);
  waistRibMesh.name = "WaistRibbing";
  jacketGroup.add(waistRibMesh);

  const collarMesh = new THREE.Mesh(createCollarGeometry(), ribMat);
  collarMesh.name = "StandCollar";
  jacketGroup.add(collarMesh);

  [-1, 1].forEach((side) => {
    const { sleeveGeo, cuffGeo } = createSleeveAndCuff(side);
    const sleeveMesh = new THREE.Mesh(sleeveGeo, sleeveMat);
    sleeveMesh.name = side === -1 ? "LeftSleeve" : "RightSleeve";
    jacketGroup.add(sleeveMesh);

    const cuffMesh = new THREE.Mesh(cuffGeo, ribMat);
    cuffMesh.name = side === -1 ? "LeftCuff" : "RightCuff";
    jacketGroup.add(cuffMesh);
  });

  const { metalGeometry, trimGeometry } = buildStitchAndTrim();
  const metalMesh = new THREE.Mesh(metalGeometry, metalMat);
  metalMesh.name = "ZipperAndStuds";
  jacketGroup.add(metalMesh);

  const trimMesh = new THREE.Mesh(trimGeometry, stitchMat);
  trimMesh.name = "PocketAndStitchTrim";
  jacketGroup.add(trimMesh);

  scene.add(jacketGroup);

  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise((resolve, reject) => {
    exporter.parse(
      scene,
      (result) => resolve(result),
      (err) => reject(err),
      { binary: true }
    );
  });

  const outPath = path.resolve("assets/jacket.glb");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(glbBuffer));
  console.log(`Generated ${outPath} (${(glbBuffer.byteLength / 1024).toFixed(1)} KB)`);
}

generateJacketGLB().catch((err) => {
  console.error(err);
  process.exit(1);
});
