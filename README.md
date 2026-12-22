# Работен Календар — Мобилна PWA Апликација

Брза, лесна и 100% офлајн **Progressive Web App (PWA)** апликација за **Android**, **iPhone** и компјутер — наменета за евиденција на смени, 12-часовни и 8-часовни циклуси, двојни/повеќе смени, прекувремени часови, работа во недела, државни празници и пресметка на часови и заработка (МКД).

## Автори

- **Кирил Жежоски** — `kirepp@gmail.com`
- **Стефан Митаноски** — `stefanmitanoskiii@gmail.com`
- **ОД ОВР - ПРИЛЕП**

---

## Како да го качиш на GitHub и да работи онлајн (GitHub Pages)

Проектот **нема build чекор и нема надворешни зависности** — подготвен е за директно качување на GitHub!

### Начин 1: Брз upload директно преку прелистувач (без инсталиран Git)

1. Најави се на [GitHub](https://github.com) и кликни **`New repository`** (пр. име: `RabotenKalendar`, избери **Public**).
2. Во новиот репозиториум кликни **`uploading an existing file`** (или **Add file → Upload files**).
3. Качи ги следниве датотеки и папки од `E:\1.Proekti\RabotenKalendar`:
   - `index.html`
   - `manifest.webmanifest`
   - `sw.js`
   - `.nojekyll`
   - `.gitignore`
   - `README.md`
   - папките: `css/`, `js/`, `icons/`, `data/` *(од `data/` качи ги `shifts.json`, `templates.json` и `holidays.json`, а не го качувај `entries.json` ако не сакаш да се објават твоите лични внесени денови)*
   - *(и по желба `.github/`)*
4. Кликни **`Commit changes`**.
5. Вклучи **GitHub Pages**:
   - Оди во **Settings → Pages**
   - Под **Build and deployment → Source**:
     - Ако ја качи папката `.github/`: избери **`GitHub Actions`**.
     - Или избери **`Deploy from a branch`** → Branch **`main`** → Folder **`/ (root)`** → **Save**.
6. За ~30 секунди апликацијата ќе биде онлајн на:
   ```
   https://<твое-корисничко-име>.github.io/RabotenKalendar/
   ```

### Начин 2: Инсталација на телефон (Android и iPhone)

Откако ќе го отвориш твојот GitHub Pages HTTPS линк на телефон:
- **Android (Chrome):** Допри го копчето **„Инсталирај“** горе десно (или менито `⋮` → *Инсталирај апликација*).
- **iPhone (Safari):** Отвори во **Safari** → допри **Сподели (Share)** → **Додај на почетен екран (Add to Home Screen)**.

Онлајн верзијата на GitHub Pages автоматски работи **100% офлајн** и ги чува податоците приватно на уредот (со поддршка за JSON извоз/споделување/увоз на целата база, смени и циклуси).

---

## Локално стартување на компјутер (со снимање на диск `data/*.json`)

Кога ја стартуваш локално преку Node.js, апликацијата автоматски го препознава серверот и ги снима сите бази директно на дискот во `data/` (`shifts.json`, `templates.json`, `entries.json`, `holidays.json`, `meta.json`), без ништо да чува во меморијата на прелистувачот:

```bash
node server.mjs
```

Потоа отвори `http://localhost:4180`.
