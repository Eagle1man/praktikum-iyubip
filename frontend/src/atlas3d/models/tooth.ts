import * as THREE from "three";
import type { Model3D } from "../types";

/**
 * Процедурная модель моляра (стилизованная схема) в разрезе.
 *
 * Почему так построено:
 * - LatheGeometry (тело вращения) даёт правдоподобный силуэт зуба без внешних
 *   файлов и зависимостей. Масштаб по Z (0.72) сплющивает «вазовую» симметрию,
 *   намекая на вестибуло-лингвальную сплюснутость коронки.
 * - Два корня моляра — два отдельных Lathe-меша, разведённых по X и слегка
 *   перекрывающих шейку. Это проще и устойчивее, чем пытаться раздвоить один
 *   профиль (Lathe не поддерживает бифуркацию). Упрощение зафиксировано честно.
 * - Дентин коронки сделан полым (профиль с внутренней стенкой), чтобы в разрезе
 *   была видна пульповая камера. Корни оставлены сплошными для простоты;
 *   каналы показаны отдельными цилиндрами внутри них.
 * - Кость и десна — простые боксы вокруг корней. На срезе (clipping plane)
 *   они читаются как «среда» вокруг зуба, как в учебной схеме разреза.
 * - Все размеры условные, модель не является анатомической или пациентской.
 */

function makeLathe(
  points: readonly (readonly [number, number])[],
  segments = 40,
): THREE.LatheGeometry {
  const vectors = points.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(vectors, segments);
}

function makeMaterial(
  color: number,
  options: Partial<THREE.MeshStandardMaterialParameters> = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.55,
    metalness: 0.05,
    ...options,
  });
}

function tagMesh(mesh: THREE.Mesh, anchorId: string, name: string): THREE.Mesh {
  mesh.name = name;
  mesh.userData.anchorId = anchorId;
  return mesh;
}

/**
 * Создаёт цилиндр между двумя точками.
 * Нужен для каналов: они идут вдоль оси корня и слегка смещены к центру
 * у входа, поэтому удобнее задавать отрезком, а не ручными поворотами.
 */
function makeCylinderBetween(
  from: THREE.Vector3,
  to: THREE.Vector3,
  radiusTop: number,
  radiusBottom: number,
  material: THREE.MeshStandardMaterial,
  radialSegments = 16,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const length = dir.length();
  // CylinderGeometry по умолчанию ориентирован вдоль Y.
  const geom = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, radialSegments);
  const mesh = new THREE.Mesh(geom, material);
  const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
  mesh.position.copy(mid);
  const yAxis = new THREE.Vector3(0, 1, 0);
  mesh.quaternion.setFromUnitVectors(yAxis, dir.clone().normalize());
  return mesh;
}

export const toothModel: Model3D = {
  id: "tooth-3d",
  title: "Строение зуба (3D, процедурная схема)",
  cameraDistance: 9,
  near: 0.1,
  far: 100,
  // Разрез пополам по X: плоскость с нормалью [1,0,0] отсекает половину,
  // открывая пульпу и каналы. Само включение делает движок по кнопке.
  cutaway: {
    normal: [1, 0, 0],
    constant: 0,
  },
  limitations: [
    "Стилизованная учебная 3D-схема: формы упрощены, пропорции условные.",
    "Два корня показаны схематично (разведённые тела вращения), без индивидуальной анатомии каналов.",
    "Модель не основана на данных пациента и не заменяет клиническое изображение.",
    "Перед использованием в обучении требуется проверка преподавателем/методистом.",
  ],
  anchors: [
    {
      id: "enamel",
      label: "Эмаль",
      description:
        "Наружный защитный слой коронки. Показан как отдельная полупрозрачная оболочка поверх дентина.",
      position: [0.95, 1.2, 0],
      requiresReview: true,
    },
    {
      id: "dentin",
      label: "Дентин",
      description:
        "Основная твёрдая ткань зуба под эмалью и цементом, формирует объём коронки и корней.",
      position: [0.65, 0.75, 0],
      requiresReview: true,
    },
    {
      id: "pulp",
      label: "Пульпа",
      description:
        "Мягкая ткань внутри зуба (сосудисто-нервный пучок). На схеме — полость в центре коронки.",
      position: [0.0, 1.0, 0],
      requiresReview: true,
    },
    {
      id: "canal",
      label: "Корневой канал",
      description:
        "Узкий ход внутри корня, соединяющий полость пульпы с областью верхушки корня.",
      position: [0.38, -0.8, 0],
      requiresReview: true,
    },
    {
      id: "cement",
      label: "Цемент корня",
      description:
        "Тонкий слой на поверхности корня, условно показан как внешняя оболочка корней.",
      position: [-0.46, -0.9, 0],
      requiresReview: true,
    },
    {
      id: "gum",
      label: "Десна",
      description:
        "Мягкая ткань вокруг шейки зуба. Показана схематичным контурным блоком.",
      position: [1.2, 0.05, 0],
      requiresReview: true,
    },
    {
      id: "bone",
      label: "Кость челюсти",
      description:
        "Костная ткань, окружающая корни. Показана условным блоком для контекста.",
      position: [1.2, -1.0, 0],
      requiresReview: true,
    },
    {
      id: "apical-foramen",
      label: "Апикальное отверстие",
      description:
        "Область у верхушки корня, где корневой канал сообщается с окружающими тканями (схематично).",
      position: [0.38, -1.98, 0],
      requiresReview: true,
    },
  ],
  build: () => {
    const group = new THREE.Group();
    group.name = "tooth-3d";

    // Общий масштаб по Z: сплющивает тело вращения, чтобы коронка не выглядела
    // идеальным цилиндром. Применяем к зубным мешам, а боксы десны/кости задаём
    // уже с учётом этой сплюснутости.
    const zScale = 0.72;

    // --- Дентин (коронка + шейка) ---
    // Профиль полый: внешняя поверхность вниз, затем внутренняя полость вверх.
    // Полость нужна, чтобы пульпа была видна на разрезе (иначе сплошной lathe
    // занял бы пространство камеры пульпы).
    const dentinCrownGeom = makeLathe([
      [0.0, 2.0],    // верхушка по оси
      [0.55, 1.9],   // внешний контур
      [0.85, 1.6],
      [0.95, 1.2],
      [0.88, 0.7],
      [0.72, 0.3],
      [0.55, 0.1],
      [0.38, 0.12],  // дно полости (широкое устье к каналам)
      [0.22, 0.35],  // внутренняя стенка полости
      [0.34, 0.6],
      [0.42, 0.95],
      [0.38, 1.25],
      [0.2, 1.52],
      [0.0, 1.6],    // верх полости по оси
      [0.0, 2.0],    // замыкание профиля по оси
    ]);
    const dentinMat = makeMaterial(0xe8d6b8, { roughness: 0.6 });
    const dentinCrown = tagMesh(
      new THREE.Mesh(dentinCrownGeom, dentinMat),
      "dentin",
      "dentin-crown",
    );
    dentinCrown.scale.set(1, 1, zScale);
    group.add(dentinCrown);

    // --- Эмаль (верхний слой коронки) ---
    // Чуть больший радиус и только верхняя часть профиля.
    // Полупрозрачность даёт ощущение слоя поверх дентина.
    const enamelGeom = makeLathe([
      [0.0, 2.04],
      [0.58, 1.94],
      [0.88, 1.64],
      [0.98, 1.22],
      [0.91, 0.72],
      [0.74, 0.34],
      [0.0, 0.34],
    ]);
    const enamelMat = makeMaterial(0xf3efe6, {
      transparent: true,
      opacity: 0.55,
      roughness: 0.25,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const enamel = tagMesh(new THREE.Mesh(enamelGeom, enamelMat), "enamel", "enamel");
    enamel.scale.set(1, 1, zScale);
    group.add(enamel);

    // --- Корни (два отдельных тела вращения) ---
    // Моляр: два корня, разведены по X. Профиль сплошной — для простоты.
    // Канал внутри показан отдельным цилиндром (на разрезе движок отсекает
    // геометрию плоскостью, поэтому внутренние меши становятся видимы).
    const rootProfile: readonly (readonly [number, number])[] = [
      [0.0, 0.25],
      [0.4, 0.2],
      [0.33, -0.2],
      [0.24, -0.7],
      [0.15, -1.2],
      [0.08, -1.7],
      [0.02, -2.0],
      [0.0, -2.0],
    ];
    const rootPositions: readonly (readonly [number, number, number])[] = [
      [-0.38, 0, 0],
      [0.38, 0, 0],
    ];

    rootPositions.forEach(([x, y, z], index) => {
      const rootGeom = makeLathe(rootProfile);
      const root = tagMesh(
        new THREE.Mesh(rootGeom, dentinMat),
        "dentin",
        `dentin-root-${index === 0 ? "left" : "right"}`,
      );
      root.position.set(x, y, z);
      root.scale.set(1, 1, zScale);
      group.add(root);
    });

    // --- Цемент корня ---
    // Тонкая внешняя оболочка на корнях (слегка больший радиус).
    // Отдельный меш, чтобы движок мог подсветить цемент по anchorId.
    const cementProfile: readonly (readonly [number, number])[] = [
      [0.0, 0.22],
      [0.43, 0.18],
      [0.36, -0.2],
      [0.27, -0.7],
      [0.18, -1.2],
      [0.1, -1.7],
      [0.035, -2.0],
      [0.0, -2.0],
    ];
    const cementMat = makeMaterial(0xd8c9a8, { roughness: 0.7 });
    rootPositions.forEach(([x, y, z], index) => {
      const cementGeom = makeLathe(cementProfile);
      const cement = tagMesh(
        new THREE.Mesh(cementGeom, cementMat),
        "cement",
        `cement-root-${index === 0 ? "left" : "right"}`,
      );
      cement.position.set(x, y, z);
      cement.scale.set(1, 1, zScale);
      group.add(cement);
    });

    // --- Пульпа (полость) ---
    // Уменьшенное тело вращения внутри коронки: камера пульпы.
    // Размеры меньше внутренней полости дентина, чтобы пульпа была видна внутри.
    const pulpGeom = makeLathe([
      [0.0, 1.52],
      [0.16, 1.44],
      [0.33, 1.18],
      [0.36, 0.88],
      [0.28, 0.55],
      [0.15, 0.3],
      [0.0, 0.22],
    ]);
    const pulpMat = makeMaterial(0xc86b6b, { roughness: 0.45 });
    const pulp = tagMesh(new THREE.Mesh(pulpGeom, pulpMat), "pulp", "pulp-chamber");
    pulp.scale.set(1, 1, zScale);
    group.add(pulp);

    // --- Корневые каналы ---
    // Вертикальные цилиндры внутри каждого корня + короткие соединители
    // от нижней части пульпы к входам в каналы. Вертикальные каналы выбраны
    // потому, что они просто совпадают с осью корня и читаются на разрезе.
    const canalMat = makeMaterial(0xb85a5a, { roughness: 0.4 });

    const canalSegments: readonly {
      name: string;
      from: THREE.Vector3;
      to: THREE.Vector3;
      radiusTop: number;
      radiusBottom: number;
    }[] = [
      // Левый канал внутри корня
      {
        name: "canal-left",
        from: new THREE.Vector3(-0.38, 0.2, 0),
        to: new THREE.Vector3(-0.38, -1.82, 0),
        radiusTop: 0.05,
        radiusBottom: 0.025,
      },
      // Правый канал внутри корня
      {
        name: "canal-right",
        from: new THREE.Vector3(0.38, 0.2, 0),
        to: new THREE.Vector3(0.38, -1.82, 0),
        radiusTop: 0.05,
        radiusBottom: 0.025,
      },
      // Соединитель от пульпы к левому каналу
      {
        name: "canal-connector-left",
        from: new THREE.Vector3(-0.1, 0.32, 0),
        to: new THREE.Vector3(-0.38, 0.18, 0),
        radiusTop: 0.05,
        radiusBottom: 0.05,
      },
      // Соединитель от пульпы к правому каналу
      {
        name: "canal-connector-right",
        from: new THREE.Vector3(0.1, 0.32, 0),
        to: new THREE.Vector3(0.38, 0.18, 0),
        radiusTop: 0.05,
        radiusBottom: 0.05,
      },
    ];

    canalSegments.forEach((spec) => {
      const canal = tagMesh(
        makeCylinderBetween(spec.from, spec.to, spec.radiusTop, spec.radiusBottom, canalMat),
        "canal",
        spec.name,
      );
      canal.scale.set(1, 1, zScale);
      group.add(canal);
    });

    // --- Десна (контекст) ---
    // Полупрозрачная тонкая пластина: она обозначает уровень десны, но не
    // закрывает корни. Плотный блок делал модель нечитаемой без разреза.
    const gumGeom = new THREE.BoxGeometry(2.8, 0.35, 1.5);
    const gumMat = makeMaterial(0xd9a3a3, {
      roughness: 0.8,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const gum = tagMesh(new THREE.Mesh(gumGeom, gumMat), "gum", "gum");
    gum.position.set(0, -0.05, 0);
    group.add(gum);

    // --- Кость челюсти (контекст) ---
    // Прозрачный блок: корни должны быть видны и без включения разреза,
    // иначе по умолчанию видна только коронка на «кубе».
    const boneGeom = new THREE.BoxGeometry(2.8, 1.5, 1.5);
    const boneMat = makeMaterial(0xe6dcc8, {
      roughness: 0.85,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const bone = tagMesh(new THREE.Mesh(boneGeom, boneMat), "bone", "bone");
    bone.position.set(0, -0.95, 0);
    group.add(bone);

    return group;
  },
};
