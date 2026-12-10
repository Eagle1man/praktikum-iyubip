# Источники и лицензии анатомических пластин

## Назначение

Этот документ фиксирует происхождение анатомических пластин, используемых в разделе атласа (`frontend/src/atlas/`). Он нужен для юридически значимого указания авторов, лицензий и условий использования.

Источник фактов для таблицы ниже — только `frontend/src/atlas/manifest.json`. Документ не добавляет авторов, лицензии, даты или иные сведения, отсутствующие в манифесте.

## Записи манифеста

Всего записей: **7** (по числу объектов в `frontend/src/atlas/manifest.json`).

| id | Пластина (title) | Автор | Лицензия | Требуется указание автора | ShareAlike | Подписей | Страница файла |
|---|---|---|---|---|---:|---:|---|
| `heart` | Сердце | Illustr | [CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File%3AHeart_diagram-ru.svg#licensing) | Да | Да | 20 | <https://commons.wikimedia.org/wiki/File%3AHeart_diagram-ru.svg> |
| `tooth` | Зуб | Afanasovich | [Public domain](https://commons.wikimedia.org/wiki/File%3ACross_sections_of_teeth_ru.svg#licensing) | Нет | Нет | 18 | <https://commons.wikimedia.org/wiki/File%3ACross_sections_of_teeth_ru.svg> |
| `larynx` | Гортань | Olek Remesz (wiki-pl: Orem, commons: Orem) | [CC BY 2.5](https://commons.wikimedia.org/wiki/File%3ALarynx_external_ru.svg#licensing) | Да | Нет | 16 | <https://commons.wikimedia.org/wiki/File%3ALarynx_external_ru.svg> |
| `brain` | Доли головного мозга | Lobes_of_the_brain_NL.svg: Mysid derivative work: Kurlovitsch (talk) | [Public domain](https://commons.wikimedia.org/wiki/File%3ALobes_of_the_brain_rus.svg#licensing) | Нет | Нет | 4 | <https://commons.wikimedia.org/wiki/File%3ALobes_of_the_brain_rus.svg> |
| `abdomen` | Органы брюшной полости | Henry Vandyke Carter | [Public domain](https://commons.wikimedia.org/wiki/File%3AGray1220-ru.svg#licensing) | Нет | Нет | 9 | <https://commons.wikimedia.org/wiki/File%3AGray1220-ru.svg> |
| `pelvis` | Таз | DataBase Center for Life Science (DBCLS) | [CC BY 4.0](https://commons.wikimedia.org/wiki/File%3A202202_Anterior_view_of_ligaments_of_pelvis.svg#licensing) | Да | Нет | 0 | <https://commons.wikimedia.org/wiki/File%3A202202_Anterior_view_of_ligaments_of_pelvis.svg> |
| `skeleton` | Скелет человека | Human_skeleton_front_en.svg: LadyofHats Mariana Ruiz Villarreal derivative work: Borrow-188 (talk) | [Public domain](https://commons.wikimedia.org/wiki/File%3AHuman_skeleton_front_ru.svg#licensing) | Нет | Нет | 0 | <https://commons.wikimedia.org/wiki/File%3AHuman_skeleton_front_ru.svg> |

### Дополнительные проекции записи `pelvis`

У записи `pelvis` в манифесте есть поле `views` (3 проекции). Это части одной записи манифеста, а не отдельные записи верхнего уровня.

| view id | Проекция | Файл | Автор (из манифеста) | Лицензия (из манифеста) | Страница файла |
|---|---|---|---|---|---|
| `pelvis` | Вид спереди | `pelvis.svg` | не указан в объекте view (указан у родительской записи: DataBase Center for Life Science (DBCLS)) | не указан в объекте view (указана у родительской записи: CC BY 4.0) | <https://commons.wikimedia.org/wiki/File%3A202202_Anterior_view_of_ligaments_of_pelvis.svg> |
| `pelvis-posterior` | Вид сзади | `pelvis-posterior.svg` | DataBase Center for Life Science (DBCLS) | CC BY 4.0 | <https://commons.wikimedia.org/wiki/File%3A202202_Posterior_view_of_ligaments_of_pelvis.svg> |
| `pelvis-lateral` | Вид сбоку | `pelvis-lateral.svg` | DataBase Center for Life Science (DBCLS) | CC BY 4.0 | <https://commons.wikimedia.org/wiki/File%3A202202_Lateral_view_of_ligaments_of_pelvis.svg> |

## Что изменено в файлах

Проверка выполнена по корневым тегам `<svg>` в `frontend/src/atlas/assets/` (состояние репозитория на момент составления документа).

| Файл | `viewBox` в корневом `<svg>` | `width`/`height` в корневом `<svg>` | Примечание |
|---|---|---|---|
| `abdomen.svg` | `0 0 434 550` | есть | состояние файла зафиксировано как есть |
| `brain.svg` | `0 0 1024 732` | есть | состояние файла зафиксировано как есть |
| `heart.svg` | `0 0 470 370` | есть | состояние файла зафиксировано как есть |
| `larynx.svg` | `0 0 1100 950` | есть | состояние файла зафиксировано как есть |
| `pelvis-lateral.svg` | `0 0 400 400` | нет | состояние файла зафиксировано как есть |
| `pelvis-posterior.svg` | `0 0 400 400` | нет | состояние файла зафиксировано как есть |
| `pelvis.svg` | `0 0 400 400` | нет | состояние файла зафиксировано как есть |
| `skeleton.svg` | `0 0 435.69 841.89` | есть | состояние файла зафиксировано как есть |
| `tooth.svg` | `-75.75 -12.528 745.433 648.249` | есть | состояние файла зафиксировано как есть |

Фактическое состояние по утверждению «двум файлам (`larynx.svg`, `skeleton.svg`) добавлен атрибут `viewBox` для корректного масштабирования»:

- У `larynx.svg` в корневом `<svg>` присутствует `viewBox="0 0 1100 950"`.
- У `skeleton.svg` в корневом `<svg>` присутствует `viewBox="0 0 435.69 841.89"`.
- У остальных SVG-файлов атласа в текущем состоянии также присутствует атрибут `viewBox`.
- Подтвердить по git-истории, что `viewBox` был именно добавлен проектом в эти два файла (а не присутствовал в исходнике или был добавлен в другие файлы тоже), невозможно: каталог `frontend/src/atlas/assets/` в текущей ветке находится в неотслеживаемом состоянии (`git status` показывает `?? frontend/src/atlas/`).

Содержимое изображений (графика, текстовые подписи внутри SVG) на предмет отличий от исходных файлов Wikimedia Commons автоматической проверкой не сравнивалось. Утверждение «содержимое не менялось» **ТРЕБУЕТ ПРОВЕРКИ** при приёмке (сравнение с файлами по `sourceUrl`/странице источника).

## Обязательства по лицензиям

Ниже — практические обязательства проекта, вытекающие из полей `license`, `attributionRequired`, `shareAlike` в манифесте. Это не юридическая консультация; при спорных случаях требуется проверка правообладателя/лицензии на странице источника.

| Лицензия | Встречается у записей | Обязательства для проекта |
|---|---|---|
| CC BY-SA 4.0 | `heart` | Указывать автора и лицензию; давать ссылку на лицензию/источник; указывать изменения, если они есть; производные материалы распространять на условиях ShareAlike (той же или совместимой лицензии). |
| Public domain | `tooth`, `brain`, `abdomen`, `skeleton` | Формальных обязательств по лицензии нет, но проект всё равно указывает источник, автора и страницу файла для прослеживаемости. |
| CC BY 2.5 | `larynx` | Указывать автора и лицензию; давать ссылку на лицензию/источник; указывать изменения, если они есть. ShareAlike для этой записи в манифесте не установлен (`shareAlike: false`). |
| CC BY 4.0 | `pelvis` (включая проекции в `views`) | Указывать автора и лицензию; давать ссылку на лицензию/источник; указывать изменения, если они есть. ShareAlike для этой записи в манифесте не установлен (`shareAlike: false`). |

Дополнительно:

- Для записей с `attributionRequired: true` (`heart`, `larynx`, `pelvis`) указание автора обязательно.
- Для записи с `shareAlike: true` (`heart`) при создании производного материала нужно соблюдать условие ShareAlike.
- Для записей с `attributionRequired: false` (Public domain) проект сохраняет атрибуцию как добрую практику и для проверяемости источника.

## Как проверить

1. Открыть манифест — единственный источник структурированных фактов:
   - `frontend/src/atlas/manifest.json`
2. Проверить, что в интерфейсе используются данные из манифеста (а не переписаны вручную):
   - `frontend/src/atlas/catalog.ts` (комментарий в файле: «Лицензия, автор и ссылка берутся только из manifest.json — не переписываются руками»).
3. Проверить файлы пластин:
   - каталог SVG: `frontend/src/atlas/assets/`
   - соответствие имён файлов полям `file` в манифесте и `file` в `views` (для `pelvis`).
4. Запустить скрипт валидации атласа (путь согласован; скрипт создаётся отдельной задачей):
   - `python scripts/validate_atlas.py`
5. Что должно совпадать при проверке:
   - каждая запись манифеста имеет существующий файл в `frontend/src/atlas/assets/`;
   - для записей с `views` каждый `views[].file` существует;
   - значения `id`, `title`, `author`, `license`, `licenseUrl`, `sourceUrl`, `pageUrl`, `attributionRequired`, `shareAlike`, `labelCount` в документе/интерфейсе соответствуют `manifest.json`;
   - количество записей в документе равно количеству объектов в `manifest.json` (сейчас 7).

## Ограничения

- Материалы атласа — учебные иллюстрации. Это не медицинское изделие, не диагностический инструмент и не руководство по лечению.
- Часть пластин — исторические анатомические изображения. В частности, `abdomen` (Gray1220, Henry Vandyke Carter) в каталоге интерфейса описан как «классическая гравюра 1918 года»; точная датировка в манифесте не указана — **ТРЕБУЕТ ПРОВЕРКИ методистом**.
- Клиническая точность каждой подписи и анатомического обозначения проектом не проверялась. **ТРЕБУЕТ ПРОВЕРКИ методистом**.
- Соответствие визуального содержимого SVG исходным файлам Wikimedia Commons после любых правок (включая технические) не подтверждено автоматическим сравнением. **ТРЕБУЕТ ПРОВЕРКИ** при приёмке.
- Поля, отсутствующие в манифесте, в этом документе не дополняются; при отсутствии значения указывается «не указан».
- Для записей с `shareAlike: true` и/или `attributionRequired: true` перед распространением производных материалов требуется отдельная проверка соблюдения условий конкретной лицензии.
