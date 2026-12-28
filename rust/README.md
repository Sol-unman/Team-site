# Rust / WebAssembly: первая граница переноса

Это **PR 1, а не завершённая перепись игры**. Сюжет, сохранения и прежний интерфейс
остаются в `index.html`. Новая 3D-лаборатория работает в Rust: загрузка GLB и PNG,
материалы metallic-roughness (GGX), normal mapping, emissive-текстуры (sRGB),
световая карта, фонарь,
карта теней 1024² с PCF 3×3, камера и коллизии. `corridor/scene.js` — небольшой
адаптер DOM / Pointer Events / fetch / requestAnimationFrame, не второй 3D-движок.
Отдельной библиотеки JS-рендеринга и CDN для сцены нет.

## Сборка

Версия Rust закреплена в корневом `rust-toolchain.toml`, зависимости — в `Cargo.lock`.
Из корня репозитория:

```sh
rustup show # установит toolchain из rust-toolchain.toml
cargo install wasm-bindgen-cli --version 0.2.108 --locked
cargo test --locked --manifest-path rust/Cargo.toml
cargo clippy --locked --manifest-path rust/Cargo.toml --all-targets -- -D warnings
bash rust/build.sh
python3 -m http.server 8080
```

Открывайте `http://localhost:8080/`, не `file://`: браузеру нужен HTTP для модулей и
Wasm. Войти в архив → три нажатия на заголовок → PIN разработчика →
«Ночной коридор — войти в 3D». Ни одна текстура, модель или Wasm не загружается
раньше нажатия. Возврат открывает прежнюю DEV-панель, сохранения не меняются.
Весь звук игры заглушается на время сцены; настройка звука в localStorage не меняется.

`corridor/pkg/corridor.js` и `corridor/pkg/corridor_bg.wasm` **коммитятся**: GitHub
Pages публикует корень без сборщика. После изменения Rust всегда пересобирайте
Wasm. CI собирает заново и проверяет, что коммит не устарел.

## Android

```sh
bash rust/build.sh
cd android
./gradlew assembleDebug lintDebug testDebugUnitTest --console plain
cd ..
node --test android/tests/*.test.mjs
```

Нужны JDK 17 и Android SDK 35 (подробности в `android/README.md`).
`prepareGameAssets` добавляет весь `corridor/` и адаптер в APK; никаких загрузок
3D-контента из интернета приложению не нужно. Отладочный APK:
`android/app/build/outputs/apk/debug/app-debug.apk`, пакет `com.solunman.arhiv.debug`.
Это **не релизная подпись** и не обновление установленного release-приложения:
debug ставится рядом, с отдельными сохранениями. Ключ владельца не нужен.

## Управление и ограничения

- Телефон: левый круг — движение, палец по сцене — осмотр; можно двумя пальцами.
- Компьютер: WASD / стрелки, мышь (щелчок для захвата), F — фонарь, R — ко входу.
- Видимая кнопка «В игру» всегда доступна, в том числе при ошибке.
- `?` показывает управление и сброс ко входу. Есть русский экран ошибки WebGL2.
- На высоких DPI масштаб ограничен 1.5 и длинной стороной 1440 пикселей.
- Неподвижный свет и AO запечены; **фонарь и его тени считаются в реальном времени Rust**.
- Коллизии — плоские прямоугольники с радиусом игрока 0.23 м, не физический движок.
- Сцена намеренно отдельна от сюжета, без интерактивных дверей/предметов и сохранения позиции.
- WebGL2 и актуальный Android System WebView обязательны; аппаратное ускорение
  и производительность нужно проверять на настоящем телефоне, не по headless-скриншоту.

## Проверки

```sh
node --test android/tests/corridor.test.mjs
npm install --no-save playwright
npx playwright install chromium
node tests/corridor_browser.cjs
# На Linux можно CHROMIUM=/usr/bin/chromium ARTIFACT_DIR=/tmp/corridor-qa
```

Браузерная проверка проходит через настоящие кнопки игры и PIN, проверяет ленивую
загрузку, касания Chromium, фонарь, возврат/повторный вход, поворот экрана,
WASD/F/R и отсутствие WebGL2. Пиксельная регрессия проверяет, что окна
тёмные, а фонарь заметно освещает пол на паре кадров с одинаковой камерой. Headless Chromium использует программный GPU:
это функциональная проверка, не замер FPS на телефоне. Старые сюжетные browser-тесты
в `tests/` не заменяются этой проверкой.
