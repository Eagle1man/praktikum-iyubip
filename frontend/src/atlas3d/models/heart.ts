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

  // Материалы. Артериальные сосуды — тёплый красный, венозные — синий,
  // миокард камер — приглушённый красно-коричневый. Без текстур и сильных бликов,
  // чтобы схема читалась как учебная, а не как фотореалистичная визуализация.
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

  // Камеры. Ориентация: передний вид (смотрим с +Z), верх — +Y.
  // Анатомически правые отделы сердца расположены слева от наблюдателя,
  // но в учебной схеме важнее однозначная привязка подписей к объёмам,
  // поэтому размещаем отделы симметрично и подписываем явно.
  const rightAtrium = addMesh(
    new THREE.SphereGeometry(1, 28, 20),
    myocardiumMaterial,
    "ra",
    "right-atrium",
  );
  rightAtrium.scale.set(0.95, 0.85, 0.9);
  rightAtrium.position.set(-1.35, 1.55, 0.1);

  const leftAtrium = addMesh(
    new THREE.SphereGeometry(1, 28, 20),
    leftMyocardiumMaterial,
    "la",
    "left-atrium",
  );
  leftAtrium.scale.set(0.95, 0.8, 0.95);
  leftAtrium.position.set(1.35, 1.45, -0.15);

  const rightVentricle = addMesh(
    new THREE.SphereGeometry(1, 28, 24),
    myocardiumMaterial,
    "rv",
    "right-ventricle",
  );
  rightVentricle.scale.set(1.2, 1.75, 1.05);
  rightVentricle.position.set(-0.95, -1.15, 0.45);

  const leftVentricle = addMesh(
    new THREE.SphereGeometry(1, 28, 24),
    leftMyocardiumMaterial,
    "lv",
    "left-ventricle",
  );
  // Левый желудочек крупнее и образует верхушку — это ключевая визуальная подсказка.
  leftVentricle.scale.set(1.25, 2.0, 1.1);
  leftVentricle.position.set(0.95, -1.35, 0.1);

  // Верхушка сердца (небольшой конус) даёт узнаваемый силуэт без сложной скульптуры.
  const apex = addMesh(
    new THREE.ConeGeometry(0.95, 1.5, 24),
    leftMyocardiumMaterial,
    "lv",
    "left-ventricle-apex",
  );
  apex.position.set(0.55, -3.2, 0.15);
  apex.rotation.z = Math.PI;
  apex.rotation.x = 0.08;

  // Межжелудочковая перегородка — тонкая пластина между желудочками.
  const septum = addMesh(
    new THREE.BoxGeometry(0.16, 3.4, 1.8),
    septumMaterial,
    "septum",
    "interventricular-septum",
  );
  septum.position.set(0.0, -1.2, 0.2);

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
    const geometry = new THREE.TubeGeometry(curve, 48, radius, 16, false);
    return addMesh(geometry, material, anchorId, name);
  };

  // Аорта: выходит вверх из области левого желудочка, образует дугу и уходит вниз.
  addTube(
    [
      [0.55, 0.6, 0.25],
      [0.55, 2.1, 0.35],
      [0.2, 3.2, 0.2],
      [-0.7, 3.6, -0.1],
      [-1.4, 3.0, -0.4],
      [-1.6, 1.8, -0.7],
    ],
    0.34,
    arteryMaterial,
    "aorta",
    "aorta",
  );

  // Лёгочный ствол: выходит из правого желудочка вверх и слегка назад.
  addTube(
    [
      [-0.45, 0.7, 0.75],
      [-0.45, 2.0, 0.85],
      [-0.2, 2.9, 0.55],
      [0.2, 3.3, 0.1],
    ],
    0.3,
    arteryMaterial,
    "pulmonary",
    "pulmonary-trunk",
  );

  // Верхняя полая вена: входит в правое предсердие сверху.
  addTube(
    [
      [-1.55, 3.9, -0.1],
      [-1.5, 3.0, -0.05],
      [-1.45, 2.2, 0.0],
    ],
    0.28,
    veinMaterial,
    "vena_cava",
    "superior-vena-cava",
  );

  // Нижняя полая вена: входит в правое предсердие снизу.
  addTube(
    [
      [-1.45, -3.6, 0.0],
      [-1.45, -2.2, 0.05],
      [-1.45, -0.2, 0.05],
      [-1.4, 0.8, 0.05],
    ],
    0.3,
    veinMaterial,
    "vena_cava",
    "inferior-vena-cava",
  );

  // Лёгочные вены: по две с каждой стороны, входят в левое предсердие.
  addTube(
    [
      [2.9, 2.4, -0.9],
      [2.2, 2.0, -0.6],
      [1.8, 1.7, -0.35],
    ],
    0.16,
    veinMaterial,
    "pulmonary_veins",
    "left-pulmonary-vein-1",
  );
  addTube(
    [
      [2.9, 1.2, -1.0],
      [2.2, 1.1, -0.65],
      [1.8, 1.2, -0.35],
    ],
    0.16,
    veinMaterial,
    "pulmonary_veins",
    "left-pulmonary-vein-2",
  );
  addTube(
    [
      [2.6, 2.3, 0.8],
      [2.0, 2.0, 0.45],
      [1.7, 1.7, 0.15],
    ],
    0.14,
    veinMaterial,
    "pulmonary_veins",
    "right-pulmonary-vein-1",
  );
  addTube(
    [
      [2.6, 1.1, 0.85],
      [2.0, 1.1, 0.5],
      [1.7, 1.2, 0.15],
    ],
    0.14,
    veinMaterial,
    "pulmonary_veins",
    "right-pulmonary-vein-2",
  );

  // Небольшие "уши" предсердий как подсказка формы, без претензии на детализацию.
  const rightAuricle = addMesh(
    new THREE.SphereGeometry(0.35, 16, 14),
    myocardiumMaterial,
    "ra",
    "right-auricle",
  );
  rightAuricle.scale.set(1.1, 0.7, 1.0);
  rightAuricle.position.set(-0.55, 1.9, 0.75);

  const leftAuricle = addMesh(
    new THREE.SphereGeometry(0.32, 16, 14),
    leftMyocardiumMaterial,
    "la",
    "left-auricle",
  );
  leftAuricle.scale.set(1.2, 0.7, 0.9);
  leftAuricle.position.set(0.45, 1.8, 0.55);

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
