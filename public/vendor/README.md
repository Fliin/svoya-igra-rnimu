# Локальные библиотеки

`xlsx.mini.min.js` — SheetJS Community Edition 0.20.3, локальная браузерная сборка mini для импорта `.xlsx`.

- Официальный источник: https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.mini.min.js
- Документация: https://docs.sheetjs.com/docs/getting-started/installation/standalone/
- Лицензия Apache 2.0: [SHEETJS-LICENSE.txt](SHEETJS-LICENSE.txt), источник https://cdn.sheetjs.com/xlsx-0.20.3/package/LICENSE

Приложение не обращается к CDN при импорте. Содержимое книги обрабатывается локально в браузере.

Для экспорта PDF при первом скачивании загружаются два файла из [pdfmake 0.2.23](https://www.npmjs.com/package/pdfmake/v/0.2.23), поставляемые вместе с приложением.

- `build/pdfmake.min.js` выпускается под [лицензией MIT](PDFMAKE-LICENSE.txt). Также прилагается [лицензия SVG-to-PDFKit](SVG-TO-PDFKIT-LICENSE.txt).
- `build/vfs_fonts.js` содержит шрифты Roboto. Copyright 2011 The Roboto Project Authors. [SIL Open Font License 1.1](ROBOTO-OFL.txt).
