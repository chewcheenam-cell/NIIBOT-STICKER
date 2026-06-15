const sourceText = document.querySelector("#sourceText");
const parseButton = document.querySelector("#parseButton");
const clearSourceButton = document.querySelector("#clearSourceButton");
const sampleButton = document.querySelector("#sampleButton");
const pdfInput = document.querySelector("#pdfInput");
const pdfInfo = document.querySelector("#pdfInfo");
const extractPdfButton = document.querySelector("#extractPdfButton");
const rowsBody = document.querySelector("#rowsBody");
const rowCount = document.querySelector("#rowCount");
const addRowButton = document.querySelector("#addRowButton");
const fileName = document.querySelector("#fileName");
const downloadButton = document.querySelector("#downloadButton");
const downloadCsvButton = document.querySelector("#downloadCsvButton");
const copyCsvButton = document.querySelector("#copyCsvButton");
const statusPill = document.querySelector("#statusPill");

let rows = [];

window.addEventListener("load", () => setStatus("Ready"));

sampleButton.addEventListener("click", () => {
  sourceText.value = `1. Aisyah - 4 meter
2. Kumar | 3.5m
3. Mei Ling, 4 meter
4. Cikgu Rosli 4m
5. Nurul`;
});

clearSourceButton.addEventListener("click", () => {
  sourceText.value = "";
});

parseButton.addEventListener("click", () => {
  const parsed = parseList(sourceText.value);
  if (!parsed.length) {
    setStatus("No names found", true);
    return;
  }
  rows = parsed;
  renderRows();
  setStatus(`${rows.length} names ready`);
});

pdfInput.addEventListener("change", () => {
  const file = pdfInput.files?.[0];
  pdfInfo.textContent = file ? `${file.name} · ${formatBytes(file.size)}` : "No PDF selected";
  extractPdfButton.disabled = !file;
});

extractPdfButton.addEventListener("click", async () => {
  const file = pdfInput.files?.[0];
  if (!file) return;

  setBusy(true, "Reading PDF...");
  try {
    const text = await extractPdfText(file);
    sourceText.value = text;
    rows = parseList(text);
    renderRows();
    setStatus(`${rows.length} names from PDF`);
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

addRowButton.addEventListener("click", () => {
  rows.push({ name: "", meter: "" });
  renderRows();
  rowsBody.querySelector("tr:last-child input")?.focus();
});

downloadButton.addEventListener("click", async () => {
  const validRows = prepareDownloadRows();
  if (!validRows.length) {
    return;
  }

  setBusy(true, "Creating Excel...");
  try {
    const blob = createExcelWorkbook(validRows);
    downloadBlob(blob, `${sanitizeFileName(fileName.value || "niimbot-name-list")}.xlsx`);
    setStatus("Excel downloaded");
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});

downloadCsvButton.addEventListener("click", () => {
  const validRows = prepareDownloadRows();
  if (!validRows.length) return;

  const csv = createCsv(validRows);
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  downloadBlob(blob, `${sanitizeFileName(fileName.value || "niimbot-name-list")}.csv`);
  setStatus("CSV downloaded");
});

copyCsvButton.addEventListener("click", async () => {
  const validRows = prepareDownloadRows();
  if (!validRows.length) return;

  const { headers, values } = getExportData(validRows);
  const tabText = [headers, ...values]
    .map((row) => row.join("\t"))
    .join("\n");

  try {
    await navigator.clipboard.writeText(tabText);
  } catch {
    const helper = document.createElement("textarea");
    helper.value = tabText;
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.append(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
  }
  setStatus("Copied — paste into Google Sheets or Excel");
});

function parseList(text) {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map(cleanLine)
    .filter(Boolean);

  const parsed = [];
  for (const line of lines) {
    if (looksLikeHeading(line)) continue;
    const row = parseLine(line);
    if (row.name) parsed.push(row);
  }
  return parsed;
}

function cleanLine(line) {
  return line
    .trim()
    .replace(/^[\s>*•●▪◦\-–—]+/, "")
    .replace(/^\(?\d{1,4}\)?[\s.)\-:]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function looksLikeHeading(line) {
  const normalized = line.toLowerCase().replace(/[^a-z]/g, "");
  return ["name", "names", "namelist", "senarainama", "nama", "no", "bil"].includes(normalized);
}

function parseLine(line) {
  let remaining = line;
  const meterMatch = remaining.match(/\b\d+(?:[.,]\d+)?\s*(?:m|meter|metre)\b/i);
  const meter = meterMatch
    ? meterMatch[0].replace(",", ".").replace(/\s*(?:m|meter|metre)$/i, "").trim()
    : "";
  if (meterMatch) remaining = remaining.replace(meterMatch[0], " ");

  const parts = remaining
    .split(/\s*(?:\||\t|,|;|\/|\s+-\s+)\s*/)
    .map((part) => part.trim().replace(/^[-–—]+|[-–—]+$/g, "").trim())
    .filter(Boolean);

  let name = parts.shift() || remaining.trim();
  return {
    name: titleCaseName(name.replace(/\s{2,}/g, " ").trim()),
    meter,
  };
}

function titleCaseName(value) {
  if (!value) return "";
  if (value === value.toUpperCase() && value.length > 3) {
    return value
      .toLowerCase()
      .replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
  }
  return value;
}

function renderRows() {
  if (!rows.length) {
    rowsBody.innerHTML = `<tr class="empty-row"><td colspan="4">Paste a list or upload a PDF to begin.</td></tr>`;
    rowCount.textContent = "0 rows";
    return;
  }

  rowsBody.innerHTML = "";
  rows.forEach((row, index) => {
    const tr = document.createElement("tr");
    tr.dataset.index = index;
    tr.innerHTML = `
      <td class="row-number">${index + 1}</td>
      <td><input data-field="name" value="${escapeHtml(row.name)}" aria-label="Name ${index + 1}"></td>
      <td><input data-field="meter" value="${escapeHtml(row.meter || "")}" aria-label="Meter ${index + 1}"></td>
      <td><button class="delete-button" type="button" title="Delete row" aria-label="Delete row ${index + 1}">×</button></td>
    `;
    tr.querySelector(".delete-button").addEventListener("click", () => {
      syncRowsFromTable();
      rows.splice(index, 1);
      renderRows();
    });
    rowsBody.append(tr);
  });

  rowCount.textContent = `${rows.length} ${rows.length === 1 ? "row" : "rows"}`;
  downloadButton.title = "Download Excel";
}

function syncRowsFromTable() {
  rows = [...rowsBody.querySelectorAll("tr[data-index]")].map((tr) => ({
    name: tr.querySelector('[data-field="name"]').value.trim(),
    meter: tr.querySelector('[data-field="meter"]').value.trim(),
  }));
}

function setBusy(isBusy, message) {
  parseButton.disabled = isBusy;
  extractPdfButton.disabled = isBusy || !pdfInput.files?.[0];
  downloadButton.disabled = isBusy;
  downloadCsvButton.disabled = isBusy;
  copyCsvButton.disabled = isBusy;
  if (message) setStatus(message);
}

function setStatus(message, isError = false) {
  statusPill.textContent = message;
  statusPill.style.background = isError ? "#fff0ed" : "var(--green-soft)";
  statusPill.style.color = isError ? "var(--danger)" : "var(--green)";
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function sanitizeFileName(value) {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function extractPdfText(file) {
  const pdfjsLib = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(groupPdfItems(content.items).join("\n"));
  }

  const text = pages.join("\n").trim();
  if (!text) {
    throw new Error("No text found. This may be a scanned PDF and needs OCR.");
  }
  return text;
}

function groupPdfItems(items) {
  const lines = new Map();
  items.forEach((item) => {
    const text = String(item.str || "").trim();
    if (!text) return;
    const y = Math.round((item.transform?.[5] || 0) / 3) * 3;
    if (!lines.has(y)) lines.set(y, []);
    lines.get(y).push({ x: item.transform?.[4] || 0, text });
  });

  return [...lines.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, line]) =>
      line
        .sort((a, b) => a.x - b.x)
        .map((item) => item.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
}

function getExportData(dataRows) {
  return {
    headers: ["NAMA", "BILANGAN METER"],
    values: dataRows.map((row) => [row.name, row.meter]),
  };
}

function createExcelWorkbook(dataRows) {
  const { headers, values } = getExportData(dataRows);
  const sheetRows = [headers, ...values]
    .map((row, rowIndex) => {
      const cells = row
        .map((value, columnIndex) => {
          const reference = `${columnIndex === 0 ? "A" : "B"}${rowIndex + 1}`;
          if (rowIndex > 0 && columnIndex === 1 && value !== "" && Number.isFinite(Number(value))) {
            return `<c r="${reference}" s="4" t="n"><v>${Number(value)}</v></c>`;
          }
          const style = rowIndex === 0 ? (columnIndex === 0 ? 1 : 2) : 3;
          return `<c r="${reference}" t="inlineStr" s="${style}"><is><t>${escapeXml(value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join("");

  const files = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Data Niimbot" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    "xl/styles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF176B48"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD9D9D9"/></left><right style="thin"><color rgb="FFD9D9D9"/></right><top style="thin"><color rgb="FFD9D9D9"/></top><bottom style="thin"><color rgb="FFD9D9D9"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf></cellXfs>
</styleSheet>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:B${values.length + 1}"/>
<sheetViews><sheetView showGridLines="1" workbookViewId="0"><selection activeCell="A1" sqref="A1"/></sheetView></sheetViews>
<sheetFormatPr baseColWidth="8" defaultRowHeight="15"/>
<cols><col min="1" max="1" width="21" customWidth="1"/><col min="2" max="2" width="17" customWidth="1"/></cols>
<sheetData>${sheetRows}</sheetData>
</worksheet>`,
  };

  return new Blob([createZip(files)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function createCsv(dataRows) {
  const { headers, values } = getExportData(dataRows);
  return [headers, ...values]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function prepareDownloadRows() {
  if (!rows.length && sourceText.value.trim()) {
    rows = parseList(sourceText.value);
    renderRows();
  }
  syncRowsFromTable();
  const validRows = rows.filter((row) => row.name.trim());
  if (!validRows.length) {
    setStatus("Paste at least one name first", true);
    sourceText.focus();
  }
  return validRows;
}

function downloadBlob(blob, downloadName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function createZip(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  Object.entries(files).forEach(([name, content]) => {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);
    const crc = crc32(data);
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  });

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, centralParts.length, true);
  endView.setUint16(10, centralParts.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, end]);
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
