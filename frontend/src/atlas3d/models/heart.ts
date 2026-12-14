import * as THREE from "three";
import type { Anchor3D, Model3D, Vec3 } from "../types";

/**
 * Процедурная стилизованная модель сердца.
 *
 * Почему такая форма: учебная схема показывает камеры и магистральные сосуды
 * как отдельные читаемые объёмы. Реальное сердце — единая мышечная полость со
 * сложной внутренней геометрией; для фронтенд-атласа без CSG и тяжёлой
 * скульптуры честнее собрать узнаваемую схему из примитивов, чем имитировать
 * анатомическую точность.
 */
function buildHeart(): THREE.Group {
  const group = new THREE.Group();
  group.name = "heart-model";

  // Материалы. Поверхности камер — тёмно-красные, левая половина — чуть темнее,
  // сосуды — контрастные. Матовые, чтобы учебная схема читалась без бликов.
  const myocardiumMaterial = new THREE.MeshStandardMaterial({
    color: 0x8f3a3a,
    roughness: 0.75,
    metalness: 0.05,
  });
  const leftMyocardiumMaterial = new THREE.MeshStandardMaterial({
    color: 0x7e2f33,
    roughness: 0.75,
    metalness: 0.05,
  });
  const arteryMaterial = new THREE.MeshStandardMaterial({
    color: 0xc44a45,
    roughness: 0.6,
    metalness: 0.08,
  });
  const veinMaterial = new THREE.MeshStandardMaterial({
    color: 0x4f79b8,
    roughness: 0.6,
    metalness: 0.08,
  });
  const septumMaterial = new THREE.MeshStandardMaterial({
    color: 0xa45a5a,
    roughness: 0.8,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });

  const addMesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    anchorId: string,
    name: string,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.userData.anchorId = anchorId;
    group.add(mesh);
    return mesh;
  };

  // Общий «корпус» сердца: связывает камеры в единый силуэт, чтобы они не читались
  // отдельными шарами. Две перекрывающиеся половины (правая/левая) с небольшим
  // смещением дают цельную массу и сохраняют цветовой смысл отделов.
  const bodyRight = addMesh(
    new THREE.SphereGeometry(1, 24, 18),
    myocardiumMaterial,
    "rv",
    "heart-body-right",
  );
  bodyRight.scale.set(1.55, 1.85, 1.35);
  bodyRight.position.set(-0.45, -0.15, 0.2);

  const bodyLeft = addMesh(
    new THREE.SphereGeometry(1, 24, 18),
    leftMyocardiumMaterial,
    "lv",
    "heart-body-left",
  );
  bodyLeft.scale.set(1.55, 1.95, 1.35);
  bodyLeft.position.set(0.5, -0.25, 0.05);

  // Перешеек предсердие-желудочек: мягко соединяет верхнюю и нижнюю части.
  const avJunction = addMesh(
    new THREE.SphereGeometry(1, 22, 16),
    myocardiumMaterial,
    "ra",
    "atrioventricular-junction",
  );
  avJunction.scale.set(1.75, 0.7, 1.15);
  avJunction.position.set(0.0, 0.45, 0.15);

  // Предсердия. Ориентация: передняя стенка (смотрит на +Z), верх — +Y.
  // Камеры сближены и частично утоплены в корпус, чтобы силуэт был цельным.
  const rightAtrium = addMesh(
    new THREE.SphereGeometry(1, 24, 18),
    myocardiumMaterial,
    "ra",
    "right-atrium",
  );
  rightAtrium.scale.set(1.0, 0.82, 0.95);
  rightAtrium.position.set(-1.05, 1.35, 0.15);

  const leftAtrium = addMesh(
    new THREE.SphereGeometry(1, 24, 18),
    leftMyocardiumMaterial,
    "la",
    "left-atrium",
  );
  leftAtrium.scale.set(1.0, 0.8, 1.0);
  leftAtrium.position.set(1.05, 1.25, -0.1);

  // Желудочки. Сближены к средней линии; форма вытянута вниз для конуса к верхушке.
  const rightVentricle = addMesh(
    new THREE.SphereGeometry(1, 24, 20),
    myocardiumMaterial,
    "rv",
    "right-ventricle",
  );
  rightVentricle.scale.set(1.1, 1.75, 1.05);
  rightVentricle.position.set(-0.7, -1.0, 0.38);

  const leftVentricle = addMesh(
    new THREE.SphereGeometry(1, 24, 20),
    leftMyocardiumMaterial,
    "lv",
    "left-ventricle",
  );
  // Левый желудочек крупнее и образует выраженную верхушку.
  leftVentricle.scale.set(1.15, 1.95, 1.1);
  leftVentricle.position.set(0.72, -1.2, 0.08);

  // Верхушка сердца (сужение к низу) — широкий конус, слитый с желудочками.
  const apex = addMesh(
    new THREE.ConeGeometry(1.15, 1.9, 24),
    leftMyocardiumMaterial,
    "lv",
    "left-ventricle-apex",
  );
  apex.position.set(0.35, -3.05, 0.12);
  apex.rotation.z = Math.PI;
  apex.rotation.x = 0.1;
  apex.rotation.y = -0.05;

  // Небольшой переход от правого желудочка к верхушке для цельного контура.
  const rightApexBlend = addMesh(
    new THREE.ConeGeometry(0.85, 1.3, 20),
    myocardiumMaterial,
    "rv",
    "right-ventricle-apex-blend",
  );
  rightApexBlend.position.set(-0.25, -2.75, 0.28);
  rightApexBlend.rotation.z = Math.PI;
  rightApexBlend.rotation.x = 0.08;

  // Межжелудочковая перегородка — тонкая пластина между желудочками.
  const septum = addMesh(
    new THREE.BoxGeometry(0.16, 3.5, 1.9),
    septumMaterial,
    "septum",
    "interventricular-septum",
  );
  septum.position.set(0.0, -1.15, 0.2);

  // Вспомогательная функция для сосудов-трубок по кривой.
  const addTube = (
    points: Vec3[],
    radius: number,
    material: THREE.Material,
    anchorId: string,
    name: string,
  ): THREE.Mesh => {
    const curve = new THREE.CatmullRomCurve3(
      points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      false,
      "catmullrom",
      0.5,
    );
    const geometry = new THREE.TubeGeometry(curve, 40, radius, 14, false);
    return addMesh(geometry, material, anchorId, name);
  };

  // Аорта: выходит вверх из левого желудочка, образует дугу и уходит вниз.
  addTube(
    [
      [0.45, 0.55, 0.2],
      [0.5, 2.0, 0.25],
      [0.15, 3.1, 0.1],
      [-0.75, 3.55, -0.15],
      [-1.45, 2.95, -0.45],
      [-1.7, 1.8, -0.7],
    ],
    0.36,
    arteryMaterial,
    "aorta",
    "aorta",
  );

  // Лёгочный ствол: выходит из правого желудочка вперёд и влево вверх.
  addTube(
    [
      [-0.35, 0.65, 0.7],
      [-0.35, 1.9, 0.85],
      [-0.1, 2.85, 0.55],
      [0.3, 3.3, 0.15],
    ],
    0.32,
    arteryMaterial,
    "pulmonary",
    "pulmonary-trunk",
  );

  // Верхняя полая вена: входит в правое предсердие сверху.
  addTube(
    [
      [-1.35, 3.95, -0.05],
      [-1.3, 3.0, 0.0],
      [-1.2, 2.15, 0.05],
    ],
    0.3,
    veinMaterial,
    "vena_cava",
    "superior-vena-cava",
  );

  // Нижняя полая вена: входит в правое предсердие снизу.
  addTube(
    [
      [-1.2, -3.55, 0.05],
      [-1.2, -2.2, 0.1],
      [-1.15, -0.2, 0.1],
      [-1.1, 0.75, 0.1],
    ],
    0.32,
    veinMaterial,
    "vena_cava",
    "inferior-vena-cava",
  );

  // Лёгочные вены: по две с каждой стороны, входят в левое предсердие.
  addTube(
    [
      [2.85, 2.35, -0.85],
      [2.15, 1.95, -0.55],
      [1.6, 1.6, -0.3],
    ],
    0.16,
    veinMaterial,
    "pulmonary_veins",
    "left-pulmonary-vein-1",
  );
  addTube(
    [
      [2.85, 1.15, -0.95],
      [2.15, 1.05, -0.6],
      [1.6, 1.1, -0.3],
    ],
    0.16,
    veinMaterial,
    "pulmonary_veins",
    "left-pulmonary-vein-2",
  );
  addTube(
    [
      [2.55, 2.25, 0.8],
      [1.95, 1.95, 0.45],
      [1.55, 1.6, 0.15],
    ],
    0.14,
    veinMaterial,
    "pulmonary_veins",
    "right-pulmonary-vein-1",
  );
  addTube(
    [
      [2.55, 1.05, 0.85],
      [1.95, 1.05, 0.5],
      [1.55, 1.15, 0.15],
    ],
    0.14,
    veinMaterial,
    "pulmonary_veins",
    "right-pulmonary-vein-2",
  );

  // Небольшие «ушки» предсердий для узнаваемости формы.
  const rightAuricle = addMesh(
    new THREE.SphereGeometry(0.35, 16, 14),
    myocardiumMaterial,
    "ra",
    "right-auricle",
  );
  rightAuricle.scale.set(1.2, 0.7, 1.0);
  rightAuricle.position.set(-0.35, 1.75, 0.75);

  const leftAuricle = addMesh(
    new THREE.SphereGeometry(0.32, 16, 14),
    leftMyocardiumMaterial,
    "la",
    "left-auricle",
  );
  leftAuricle.scale.set(1.25, 0.7, 0.9);
  leftAuricle.position.set(0.35, 1.7, 0.55);

  return group;
}

const anchors: readonly Anchor3D[] = [
  {
    id: "ra",
    label: "Правое предсердие",
    description:
      "Верхняя правая камера: принимает венозную кровь из полых вен и направляет её в правый желудочек.",
    position: [-1.35, 1.55, 0.1],
  },
  {
    id: "la",
    label: "Левое предсердие",
    description:
      "Верхняя левая камера: принимает кровь из лёгочных вен и направляет её в левый желудочек.",
    position: [1.35, 1.45, -0.15],
  },
  {
    id: "rv",
    label: "Правый желудочек",
    description:
      "Нижняя правая камера: перекачивает кровь в лёгочный ствол в сторону малого круга кровообращения.",
    position: [-0.95, -1.15, 0.45],
  },
  {
    id: "lv",
    label: "Левый желудочек",
    description:
      "Нижняя левая камера: формирует верхушку сердца и направляет кровь в аорту.",
    position: [0.95, -1.45, 0.1],
  },
  {
    id: "aorta",
    label: "Аорта",
    description:
      "Крупный артериальный сосуд: отходит от левого желудочка и образует дугу, по которой кровь идёт в большой круг.",
    position: [0.1, 3.25, 0.15],
  },
  {
    id: "pulmonary",
    label: "Лёгочный ствол",
    description:
      "Артериальный сосуд: отходит от правого желудочка и несёт кровь к лёгким.",
    position: [-0.25, 2.6, 0.7],
  },
  {
    id: "vena_cava",
    label: "Полые вены",
    description:
      "Верхняя и нижняя полые вены приносят венозную кровь в правое предсердие.",
    position: [-1.5, 3.2, -0.05],
  },
  {
    id: "pulmonary_veins",
    label: "Лёгочные вены",
    description:
      "Сосуды, по которым кровь из лёгких возвращается в левое предсердие (на схеме показаны несколькими ветвями).",
    position: [2.35, 1.75, -0.45],
  },
  {
    id: "septum",
    label: "Межжелудочковая перегородка",
    description:
      "Перегородка между правым и левым желудочками; на модели показана как условная пластина.",
    position: [0.0, -1.2, 0.2],
  },
];

export const heartModel: Model3D = {
  id: "heart",
  title: "Сердце",
  build: buildHeart,
  anchors,
  // Высота модели ~8 единиц (от верхушки сосудов до кончика верхушки сердца),
  // поэтому дистанция камеры чуть больше двойной высоты даёт устойчивый обзор.
  cameraDistance: 16,
  near: 0.1,
  far: 200,
  limitations: [
    "Стилизованная учебная 3D-схема: форма и пропорции упрощены для наглядности.",
    "Клапаны, внутренние полости и проводящая система не смоделированы; камеры показаны как отдельные объёмы.",
    "Не является медицинской визуализацией пациента и не подходит для клинических выводов.",
    "Перед использованием в обучении требуется проверка преподавателем или методистом.",
  ],
};
