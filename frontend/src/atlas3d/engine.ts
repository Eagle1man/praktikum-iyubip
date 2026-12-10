import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import type { Model3D, ProjectedAnchor, SceneHandle, SceneOptions } from "./types";

/** Исходное состояние материала меша, чтобы снимать подсветку без потери цвета. */
interface MaterialSnapshot {
  color: THREE.Color;
  emissive: THREE.Color;
  emissiveIntensity: number;
}

/**
 * Создаёт WebGL-сцену для просмотра анатомической модели.
 *
 * Сцена не глобальная: все ресурсы принадлежат возвращённому handle и
 * освобождаются через dispose().
 */
export function createScene(
  canvas: HTMLCanvasElement,
  model: Model3D,
  options?: SceneOptions,
): SceneHandle {
  const reducedMotion = options?.reducedMotion === true;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (error) {
    // Не глотаем причину: на разных устройствах отказ бывает из-за разных вещей
    // (нет контекста, отключён GPU, драйвер). Без текста ошибки это не диагностировать.
    const reason = error instanceof Error ? error.message : String(error);
    console.error("WebGLRenderer не создан:", reason);
    throw new Error(`WebGL недоступен: ${reason}`);
  }

  if (!renderer.getContext()) {
    renderer.dispose();
    throw new Error("WebGL недоступен");
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // Прозрачный фон: подложку рисует контейнер сцены.
  renderer.setClearColor(0x000000, 0);
  // Глобальное отсечение по плоскости включается точечно в setCutaway().
  renderer.localClippingEnabled = false;

  const scene = new THREE.Scene();

  const aspect = canvas.clientWidth > 0 && canvas.clientHeight > 0
    ? canvas.clientWidth / canvas.clientHeight
    : 1;
  const camera = new THREE.PerspectiveCamera(
    45,
    aspect,
    model.near ?? 0.1,
    model.far ?? 1000,
  );

  // Начальное положение камеры: немного сверху, чтобы модель читалась объёмной
  // сразу, а не «в лоб». Длина вектора равна cameraDistance.
  const initialCameraPosition = new THREE.Vector3(0, 0.25, 1)
    .normalize()
    .multiplyScalar(model.cameraDistance);
  camera.position.copy(initialCameraPosition);
  camera.lookAt(0, 0, 0);

  // Освещение простое и без теней: для учебной схемы важна читаемость, а не фотореализм.
  // Тени отключены по умолчанию у рендерера и здесь не включаются (дорого на мобильных).
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.75);
  scene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
  keyLight.position.set(3, 4, 5);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xddeeff, 0.45);
  fillLight.position.set(-4, 1, 3);
  scene.add(fillLight);

  const modelGroup = model.build();
  scene.add(modelGroup);

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  // Демпфирование даёт плавность при обычном просмотре. В режиме reducedMotion
  // кадрового цикла нет, поэтому «хвост» демпфирования не анимируется — это
  // осознанный компромисс: движение минимально, а требование enableDamping соблюдено.
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  // Ограничения держат модель в кадре и не дают камере провалиться внутрь.
  controls.minDistance = model.cameraDistance * 0.45;
  controls.maxDistance = model.cameraDistance * 2.4;
  controls.target.set(0, 0, 0);
  // Автовращение по умолчанию выключено; при reducedMotion включать его запрещено.
  controls.autoRotate = false;
  controls.autoRotateSpeed = 1.5;
  controls.update();

  // Разрез делаем через renderer.clippingPlanes (глобально), а не через
  // material.clippingPlanes на каждом меше. Причина: модель собирается внешним
  // build() и может содержать любые материалы; глобальная плоскость гарантированно
  // режет всю группу и не требует обхода/мутации материалов. Плоскость задаётся
  // в координатах сцены; модель стоит в начале координат без трансформаций.
  const clipPlane = model.cutaway
    ? new THREE.Plane(
        new THREE.Vector3(model.cutaway.normal[0], model.cutaway.normal[1], model.cutaway.normal[2]).normalize(),
        model.cutaway.constant,
      )
    : null;
  let cutawayEnabled = false;

  const applyCutaway = (enabled: boolean): void => {
    cutawayEnabled = enabled && clipPlane !== null;
    // localClippingEnabled нужен рендереру для учёта clippingPlanes.
    renderer.localClippingEnabled = cutawayEnabled;
    renderer.clippingPlanes = cutawayEnabled && clipPlane ? [clipPlane] : [];
  };

  // Снимки исходных цветов материалов для корректного сброса подсветки.
  const materialSnapshots = new WeakMap<THREE.Material, MaterialSnapshot>();
  let activeAnchorId: string | null = null;

  const getSnapshot = (material: THREE.MeshStandardMaterial | THREE.MeshPhongMaterial): MaterialSnapshot => {
    const existing = materialSnapshots.get(material);
    if (existing) return existing;
    const snapshot: MaterialSnapshot = {
      color: material.color.clone(),
      emissive: material.emissive.clone(),
      emissiveIntensity: material.emissiveIntensity ?? 0,
    };
    materialSnapshots.set(material, snapshot);
    return snapshot;
  };

  const isHighlightable = (
    material: THREE.Material,
  ): material is THREE.MeshStandardMaterial | THREE.MeshPhongMaterial =>
    material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshPhongMaterial;

  const applyHighlight = (material: THREE.Material, active: boolean): void => {
    if (!isHighlightable(material)) return;
    const snapshot = getSnapshot(material);
    if (active) {
      // Подсветка через emissive: структура заметна, но базовый цвет не теряется.
      material.emissive.setHex(0x5aa9a2);
      material.emissiveIntensity = 0.65;
      material.color.copy(snapshot.color).lerp(new THREE.Color(0xffffff), 0.15);
    } else {
      material.color.copy(snapshot.color);
      material.emissive.copy(snapshot.emissive);
      material.emissiveIntensity = snapshot.emissiveIntensity;
    }
  };

  const updateAnchorHighlight = (): void => {
    modelGroup.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const meshAnchorId = typeof mesh.userData.anchorId === "string" ? mesh.userData.anchorId : null;
      const active = activeAnchorId !== null && meshAnchorId === activeAnchorId;

      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (material) applyHighlight(material, active);
      }
    });
  };

  const size = { width: 0, height: 0 };
  const updateSize = (): void => {
    const width = Math.max(1, Math.floor(canvas.clientWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight));
    if (width === size.width && height === size.height) return;
    size.width = width;
    size.height = height;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    // false: CSS-размером управляет вёрстка, рендерер меняет только буфер.
    renderer.setSize(width, height, false);
  };

  let disposed = false;
  let frameId: number | null = null;

  const renderFrame = (): void => {
    if (disposed) return;
    renderer.render(scene, camera);
  };

  const requestRender = (): void => {
    if (disposed) return;
    if (reducedMotion) {
      // В режиме reduced-motion рисуем один кадр на изменение, без постоянного цикла.
      renderFrame();
      return;
    }
    // В анимационном режиме кадр и так будет отрисован ближайшим rAF.
    // Если цикл уже остановлен (не должно происходить в обычной ветке), перезапускаем.
    if (frameId === null) {
      frameId = window.requestAnimationFrame(animationLoop);
    }
  };

  const animationLoop = (): void => {
    if (disposed) return;
    frameId = window.requestAnimationFrame(animationLoop);
    // update() нужен и для демпфирования, и для autoRotate.
    controls.update();
    renderFrame();
  };

  // Изменения OrbitControls (поворот, зум) должны давать кадр и в reduced-motion.
  const onControlsChange = (): void => {
    if (reducedMotion) renderFrame();
  };
  controls.addEventListener("change", onControlsChange);

  const resizeObserver = new ResizeObserver(() => {
    if (disposed) return;
    updateSize();
    // После ресайза нужен кадр в обоих режимах.
    renderFrame();
  });
  resizeObserver.observe(canvas);

  // Первый размер и первый кадр.
  updateSize();
  if (reducedMotion) {
    renderFrame();
  } else {
    frameId = window.requestAnimationFrame(animationLoop);
  }

  const disposeMaterial = (material: THREE.Material): void => {
    // Текстуры могли быть назначены на любые поля материала (map, normalMap и т.д.).
    for (const value of Object.values(material as unknown as Record<string, unknown>)) {
      if (value && typeof value === "object" && "isTexture" in value) {
        (value as THREE.Texture).dispose();
      }
    }
    material.dispose();
  };

  const handle: SceneHandle = {
    setCutaway(enabled: boolean): void {
      if (disposed) return;
      applyCutaway(enabled);
      requestRender();
    },

    setAutoRotate(enabled: boolean): void {
      if (disposed) return;
      // reducedMotion запрещает автовращение (настройка доступности важнее запроса).
      controls.autoRotate = enabled && !reducedMotion;
      requestRender();
    },

    resetView(): void {
      if (disposed) return;
      camera.position.copy(initialCameraPosition);
      controls.target.set(0, 0, 0);
      controls.update();
      requestRender();
    },

    projectAnchors(): ProjectedAnchor[] {
      // Проекция зависит от актуальных матриц камеры. Первый rAF компонента может
      // прийти раньше, чем сработает ResizeObserver/рендер, поэтому перед проекцией
      // синхронизируем размер и матрицы явно (дёшево и идемпотентно).
      if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
        const nextW = Math.max(1, Math.floor(canvas.clientWidth));
        const nextH = Math.max(1, Math.floor(canvas.clientHeight));
        if (nextW !== size.width || nextH !== size.height) {
          updateSize();
        }
      }
      const width = size.width > 0 ? size.width : Math.max(1, canvas.clientWidth);
      const height = size.height > 0 ? size.height : Math.max(1, canvas.clientHeight);

      // Гарантируем свежие матрицы даже если первый render ещё не случился.
      camera.updateMatrixWorld(true);
      modelGroup.updateWorldMatrix(true, false);
      camera.updateProjectionMatrix();
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

      return model.anchors.map((anchor) => {
        const worldPosition = new THREE.Vector3(anchor.position[0], anchor.position[1], anchor.position[2]);
        // Если в будущем у модели появится трансформация, проецируем в точке модели.
        modelGroup.localToWorld(worldPosition);

        const projected = worldPosition.clone().project(camera);
        // z в NDC: < 1 впереди (не за дальней плоскостью), > -1 — перед ближней.
        // Проверка на конечность отсекает NaN при вырожденных матрицах.
        const inFront =
          Number.isFinite(projected.x) &&
          Number.isFinite(projected.y) &&
          Number.isFinite(projected.z) &&
          projected.z > -1 &&
          projected.z < 1;
        const x = (projected.x * 0.5 + 0.5) * width;
        const y = (-projected.y * 0.5 + 0.5) * height;

        return {
          id: anchor.id,
          x,
          y,
          visible: inFront,
        };
      });
    },

    setActiveAnchor(id: string | null): void {
      if (disposed) return;
      if (activeAnchorId === id) return;
      activeAnchorId = id;
      updateAnchorHighlight();
      requestRender();
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;

      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }

      resizeObserver.disconnect();
      controls.removeEventListener("change", onControlsChange);
      controls.dispose();

      scene.remove(modelGroup);
      modelGroup.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          if (material) disposeMaterial(material);
        }
      });

      // Освобождаем геометрию/материалы сцены, если они когда-либо появятся отдельно.
      scene.clear();
      renderer.dispose();
      // forceContextLoss() здесь намеренно НЕ вызывается: он убивает контекст
      // для canvas навсегда, и повторное создание сцены на том же элементе
      // (например, при смене prefers-reduced-motion) падает с null-контекстом.
      // renderer.dispose() освобождает GPU-ресурсы; контекст соберёт GC.
    },
  };

  // Начальное состояние разреза — выключено.
  applyCutaway(false);
  // Явный первый кадр уже сделан выше; повторный рендер на случай, если вызывающий
  // сразу поменяет состояние до следующего кадра.
  renderFrame();

  return handle;
}
